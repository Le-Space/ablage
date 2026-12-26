import assert from 'node:assert/strict'
import test from 'node:test'

import de from '../src/app/locales/de.js'
import en from '../src/app/locales/en.js'
import { findARelay, searchLine } from '../src/find-a-relay.js'

/**
 * Looking again when the relay we started with turns out to be dead.
 *
 * The failure this exists for cost most of a day: the baked address pointed at
 * a name whose route had been withdrawn, so DNS resolved, TCP answered and TLS
 * never completed. Every start dialled it, every start failed, and nothing ever
 * tried anything else.
 */

const never = async () => { throw new Error('should not have been called') }

test('a node that got a relay address is left alone', async () => {
  // The ordinary path worked. Asking the discovery channel anyway would be an
  // outbound call nobody needed.
  const out = await findARelay({
    relayAddresses: () => 2,
    find: never,
    dial: never,
    wait: async () => {}
  })

  assert.equal(out, 'already')
})

test('and one that got none looks, and dials what it is told', async () => {
  const dialled = []

  const out = await findARelay({
    relayAddresses: () => 0,
    find: async () => ({ addresses: ['/dns4/one.example/tcp/443/tls/ws/p2p/12D3KooWA'] }),
    dial: async address => { dialled.push(address) },
    wait: async () => {}
  })

  assert.equal(out, 'dialled')
  assert.deepEqual(dialled, ['/dns4/one.example/tcp/443/tls/ws/p2p/12D3KooWA'])
})

test('the address that answered is remembered for next time', async () => {
  // So the next start begins with something that worked rather than with the
  // same dead name.
  let kept = null

  await findARelay({
    relayAddresses: () => 0,
    find: async () => ({ addresses: ['/dns4/one.example/tcp/443/tls/ws/p2p/12D3KooWA'] }),
    dial: async () => {},
    remember: addresses => { kept = addresses },
    wait: async () => {}
  })

  assert.deepEqual(kept, ['/dns4/one.example/tcp/443/tls/ws/p2p/12D3KooWA'])
})

test('a candidate that will not answer is not the end of the list', async () => {
  // Addresses from a discovery channel are candidates, not promises.
  const tried = []

  const out = await findARelay({
    relayAddresses: () => 0,
    find: async () => ({ addresses: ['/dns4/dead.example/tcp/443/tls/ws/p2p/12D3KooWA', '/dns4/live.example/tcp/443/tls/ws/p2p/12D3KooWB'] }),
    dial: async address => {
      tried.push(address)
      if (address.includes('dead')) throw new Error('no')
    },
    wait: async () => {}
  })

  assert.equal(out, 'dialled')
  assert.equal(tried.length, 2)
})

test('a channel that cannot be reached does not take the app down', async () => {
  // It is somebody else's machine too.
  const out = await findARelay({
    relayAddresses: () => 0,
    find: async () => { throw new Error('offline') },
    dial: never,
    wait: async () => {}
  })

  assert.equal(out, 'no-answer')
})

test('and neither does a channel that names nobody', async () => {
  const out = await findARelay({
    relayAddresses: () => 0,
    find: async () => ({ addresses: [] }),
    dial: never,
    wait: async () => {}
  })

  assert.equal(out, 'none')
})

test('every candidate failing is reported rather than thrown', async () => {
  const out = await findARelay({
    relayAddresses: () => 0,
    find: async () => ({ addresses: ['/dns4/a.example/tcp/443/tls/ws/p2p/12D3KooWA'] }),
    dial: async () => { throw new Error('no') },
    wait: async () => {}
  })

  assert.equal(out, 'unreachable')
})

test('the wait comes first, because a reservation takes time', async () => {
  // Checked after the wait, not before: a node asked about immediately has no
  // address yet and would send everybody looking for no reason.
  const order = []

  await findARelay({
    relayAddresses: () => { order.push('asked'); return 1 },
    find: never,
    dial: never,
    wait: async () => { order.push('waited') }
  })

  assert.deepEqual(order, ['waited', 'asked'])
})

test('what it is doing is said out loud', async () => {
  const said = []

  await findARelay({
    relayAddresses: () => 0,
    find: async () => ({ addresses: ['/dns4/a.example/tcp/443/tls/ws/p2p/12D3KooWA'] }),
    dial: async () => {},
    report: state => said.push(state),
    wait: async () => {}
  })

  assert.deepEqual(said, ['looking', 'found'])
})

/**
 * The state line, and the reservation it was not listening for.
 *
 * Seen on 2026-12-26: "the relay this build knows did not answer - looking for
 * another one…" stayed on screen after the reservation landed, right above
 * "the relay takes calls for this device - 2 addresses…". `found` was
 * reported, and only `looking` and `gave-up` had anybody listening.
 */

test('a relay that answered is said, while its reservation is still on the way', () => {
  assert.deepEqual(searchLine('found', false), { key: 'relay.answered', kind: 'waiting' })
})

test('and once it takes calls, the line stops looking', () => {
  assert.deepEqual(searchLine('found', true), { key: 'relay.reachable', kind: 'idle' })
})

test('a reservation that lands mid-search ends the search on screen too', () => {
  // The relay this started with was only slow. The channel is still being
  // asked, and the line has nothing left to look for.
  assert.deepEqual(searchLine('looking', true), { key: 'relay.reachable', kind: 'idle' })
})

test('and so does one that lands after the search gave up', () => {
  // "No relay answered" is false the moment one has.
  assert.deepEqual(searchLine('gave-up', true), { key: 'relay.reachable', kind: 'idle' })
  assert.deepEqual(searchLine('gave-up', false), { key: 'relay.noneFound', kind: 'idle' })
})

test('every line it can choose has words in both languages', () => {
  // The keys are chosen here rather than written beside a `t(`, so the source
  // scan in i18n.test.js cannot see them. This is the check it would have made.
  const lookup = (catalogue, key) => key.split('.').reduce((node, part) => node?.[part], catalogue)
  const keys = new Set(['looking', 'found', 'gave-up'].flatMap(state =>
    [false, true].map(reachable => searchLine(state, reachable).key)))

  assert.equal(keys.size, 4)

  for (const key of keys) {
    for (const [locale, catalogue] of [['en', en], ['de', de]]) {
      assert.equal(typeof lookup(catalogue, key), 'string', `${locale}: ${key}`)
    }
  }
})
