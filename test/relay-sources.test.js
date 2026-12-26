import assert from 'node:assert/strict'
import test from 'node:test'

import * as bootstrap from '@le-space/aleph-bootstrap'

import { bakedRelayAddresses, recallRelays, relayAddressesFrom, relayProbe, rememberRelays, startupRelays } from '../src/relay-sources.js'

/**
 * Where a relay address comes from.
 *
 * The discovery half talks to a public channel and is therefore not tested
 * here - a unit test that reached the network would fail on a train. What is
 * testable is the shape of what ships and the probe, which is the part that
 * decides whether a discovered address is worth anything.
 */

const multiaddr = address => ({ address })

test('the shipped addresses name a peer, or they cannot be dialled', async () => {
  // An address without `/p2p/<id>` is a place, not a peer. libp2p will not dial
  // one, and the failure arrives far from the typo that caused it.
  for (const address of bakedRelayAddresses()) {
    assert.match(address, /\/p2p\/12D3Koo\w+$/, address)
  }
})

test('and they are secure WebSocket, because this page is https', async () => {
  // A browser on an https page refuses a plain ws:// as mixed content. Shipping
  // one would look like a relay that is down.
  for (const address of bakedRelayAddresses()) {
    assert.match(address, /\/tls\/ws\//, address)
  }
})

test('both families ship, so a v6-only network is not stranded', async () => {
  const families = bakedRelayAddresses().map(address => address.split('/')[1])

  assert.ok(families.includes('dns4'))
  assert.ok(families.includes('dns6'))
})

test('the list handed out cannot be edited from outside', async () => {
  bakedRelayAddresses().push('/nonsense')

  assert.equal(bakedRelayAddresses().some(a => a === '/nonsense'), false)
})

/**
 * Which of the channel's posts count as this app's relay.
 *
 * Posts shaped like the channel's, made up here: the fetch is the part not
 * tested, the choice among what it returns is.
 */

const NOW = Date.parse('2026-12-26T09:00:00Z')

const post = (registrationId, address, { profile = 'orbitdb-relay', updatedAt = NOW - 60_000 } = {}) => ({
  content: { registrationId, profile, updatedAt, multiaddrs: [address] }
})

const LIVE = '/dns4/live.example.test/tcp/443/tls/ws/p2p/12D3KooWPzVBMBW3ZhzMMwFbRfQgwzsV2G5Qj6ySzxeBxi4ZMc8c'

test('a deployed relay is found under its instance suffix', async () => {
  // How every live relay has registered since deploys got an instance hash.
  // Compared exactly, this found nothing, and on 2026-12-26 the app and the
  // deploy both fell back to a relay that no longer existed.
  const posts = [post(`relay:orbitdb-relay:orbitdb-relay:${'38'.repeat(32)}`, LIVE)]

  assert.deepEqual(relayAddressesFrom(bootstrap, posts, { now: NOW }), [LIVE])
})

test('and the bare id still counts, as it did before the suffix', async () => {
  const posts = [post('relay:orbitdb-relay:orbitdb-relay', LIVE)]

  assert.deepEqual(relayAddressesFrom(bootstrap, posts, { now: NOW }), [LIVE])
})

test('a test rig under the same profile does not', async () => {
  // E2E relays register under the production profile and outlive their VMs.
  // A prefix match without the `:` would take `orbitdb-relay-e2e-1` for ours.
  const posts = [
    post(`relay:orbitdb-relay:orbitdb-relay-e2e-1:${'ab'.repeat(32)}`, '/dns4/e2e.example.test/tcp/443/tls/ws/p2p/12D3KooWMrTF8QB5tdtVvJ8ceAMs8N6yCzQy2p3Smhkr8TTrYdwX'),
    post('relay:orbitdb-relay:smoke-orbitdb-relay-1', '/dns4/smoke.example.test/tcp/443/tls/ws/p2p/12D3KooWMrTF8QB5tdtVvJ8ceAMs8N6yCzQy2p3Smhkr8TTrYdwX')
  ]

  assert.deepEqual(relayAddressesFrom(bootstrap, posts, { now: NOW }), [])
})

test('nor a registration that stopped refreshing', async () => {
  // Live relays republish every six hours. One that has not for a day is a
  // machine that is gone, whatever its id says.
  const posts = [post(`relay:orbitdb-relay:orbitdb-relay:${'38'.repeat(32)}`, LIVE, { updatedAt: NOW - 24 * 60 * 60 * 1000 })]

  assert.deepEqual(relayAddressesFrom(bootstrap, posts, { now: NOW }), [])
})

test('the probe reports the address that answered', async () => {
  const node = { dial: async () => ({}) }

  const answered = await relayProbe(node, multiaddr)(['/a', '/b'])

  assert.deepEqual(answered, ['/a'])
})

test('and stops at the first, rather than dialling them all', async () => {
  // This decides which relay to use. Dialling four when one would do spends
  // somebody's battery to learn nothing.
  const tried = []
  const node = { dial: async addr => { tried.push(addr.address); return {} } }

  await relayProbe(node, multiaddr)(['/a', '/b', '/c'])

  assert.deepEqual(tried, ['/a'])
})

test('an address that refuses is passed over, not reported', async () => {
  const node = { dial: async addr => { if (addr.address === '/dead') throw new Error('refused'); return {} } }

  assert.deepEqual(await relayProbe(node, multiaddr)(['/dead', '/live']), ['/live'])
})

test('and nothing answering is an empty answer, not a throw', async () => {
  // `findReachableRelays` reads this as "none of these" and moves on to
  // discovery. A throw here would take the whole check down with it.
  const node = { dial: async () => { throw new Error('nope') } }

  assert.deepEqual(await relayProbe(node, multiaddr)(['/a', '/b']), [])
})

test('the dial is given a deadline', async () => {
  // Without one, an address that accepts a connection and then says nothing
  // holds the check open for as long as the platform's default, which on a
  // phone is long enough to look like a hang.
  let seen = null
  const node = { dial: async (_addr, options) => { seen = options; return {} } }

  await relayProbe(node, multiaddr, { timeoutMs: 1234 })(['/a'])

  assert.ok(seen?.signal instanceof AbortSignal)
})

/**
 * Remembering which relay answered.
 *
 * The bug this exists for: `createPeer` fixes its bootstrap list when the node
 * is made, so an app that only remembers *whether* a relay was wanted starts
 * with an empty list - and an empty list means no discovery at all. Connected
 * to a relay, and alone.
 */

const store = (initial = {}) => {
  const held = { ...initial }

  return {
    getItem: key => held[key] ?? null,
    setItem: (key, value) => { held[key] = String(value) },
    held
  }
}

const RELAY = '/dns4/example.test/tcp/443/tls/ws/p2p/12D3KooWL9UKRwGWE6GGxANhDZpJNyDphQcfBSApuXE1qTW5pkVh'

test('what answered last time is what to try first', async () => {
  const remembered = startupRelays(store({ k: JSON.stringify([RELAY]) }), 'k')

  // Before the baked ones, not instead of them: this address answered a probe
  // on this device, the baked list is only where to look when it stops.
  assert.equal(remembered[0], RELAY)
  assert.ok(remembered.length > 1, 'die eingebauten Adressen bleiben dahinter')
})

test('with nothing remembered, the baked list is the whole answer', async () => {
  assert.deepEqual(startupRelays(store(), 'k'), bakedRelayAddresses())
})

test('a stored value that is not a list is nothing remembered, not a crash', async () => {
  // Another origin, an older version, a half-written value. All of them have to
  // land on "start from the baked list" rather than on a broken app.
  for (const junk of ['not json', '"a string"', '{"a":1}', '[1, 2]', 'null']) {
    assert.deepEqual(startupRelays(store({ k: junk }), 'k'), bakedRelayAddresses(), junk)
  }
})

test('a store the browser refuses is not remembered and not fatal', async () => {
  const refused = {
    getItem: () => { throw new Error('blocked') },
    setItem: () => { throw new Error('blocked') }
  }

  assert.deepEqual(startupRelays(refused, 'k'), bakedRelayAddresses())
  assert.doesNotThrow(() => rememberRelays(refused, 'k', [RELAY]))
})

test('an empty answer does not erase the address that worked', async () => {
  // A check that found nothing says nothing about the relay this device used
  // last week. Overwriting on failure would turn one bad minute into a device
  // that has to discover from scratch every time.
  const held = store({ k: JSON.stringify([RELAY]) })

  rememberRelays(held, 'k', [])
  assert.deepEqual(recallRelays(held, 'k'), [RELAY])
})

test('and the same relay is not listed twice', async () => {
  const baked = bakedRelayAddresses()[0]

  assert.equal(startupRelays(store({ k: JSON.stringify([baked]) }), 'k').filter(a => a === baked).length, 1)
})
