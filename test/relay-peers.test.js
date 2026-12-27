import assert from 'node:assert/strict'
import test from 'node:test'

import { watchPeerList } from '../src/peer.js'
import { HOP_PROTOCOL, isRelay, relayIdsIn, standsOnItsOwn } from '../src/relay-peers.js'

/**
 * A relay is not a device out there.
 *
 * Reported on 2026-12-26 from a production build with the relay switched on:
 * under "devices out there", two rows with a share button - `…kr8TTrYdwX`, the
 * relay at venture-bleak-artwork-spoon.2n6.me, and `…E1qTW5pkVh`, the relay
 * that used to be baked in and that no browser reaches any more. Neither was
 * ever connected, so identify never said what they speak and the filter on
 * `speaks` let them through.
 */

/** The relay that was baked in until 2026-12, as the startup list names it. */
const OLD_RELAY = '12D3KooWL9UKRwGWE6GGxANhDZpJNyDphQcfBSApuXE1qTW5pkVh'
const OLD_RELAY_ADDRESS = `/dns4/improve-empty-grass-tent.2n6.me/tcp/443/tls/ws/p2p/${OLD_RELAY}`

/** A relay announcing itself on the topic, the way orbitdb-relay does. */
const RELAY = '12D3KooWRelayRelayRelayRelayRelayRelayRelaykr8TTrYdwX'
const RELAY_ANNOUNCES = [
  `/dns4/venture-bleak-artwork-spoon.2n6.me/tcp/443/tls/ws/p2p/${RELAY}`,
  '/ip4/203.0.113.7/tcp/4001',
  '/ip4/203.0.113.7/udp/4002/webrtc-direct/certhash/uEiAkH5a4DPGKUuOBjYw0CgwjvcJCJMD2K_1aluKR_tpevQ',
  '/ip6/2001:db8::7/udp/4003/quic-v1'
]

/** A browser on that relay: every address it has goes through it. */
const DEVICE = '12D3KooWDeviceDeviceDeviceDeviceDeviceDeviceDevi4kx6nXTA'
const DEVICE_ANNOUNCES = [
  `/dns4/venture-bleak-artwork-spoon.2n6.me/tcp/443/tls/ws/p2p/${RELAY}/p2p-circuit/p2p/${DEVICE}`,
  `/dns4/venture-bleak-artwork-spoon.2n6.me/tcp/443/tls/ws/p2p/${RELAY}/p2p-circuit/webrtc/p2p/${DEVICE}`
]

test('an address of its own gives a relay away', () => {
  assert.equal(standsOnItsOwn(OLD_RELAY_ADDRESS), true)

  for (const address of RELAY_ANNOUNCES) assert.equal(standsOnItsOwn(address), true, address)
})

test('and a device has none: everything it announces goes through a relay', () => {
  for (const address of DEVICE_ANNOUNCES) assert.equal(standsOnItsOwn(address), false, address)

  // A scanned device. No host in it - the QR session carried the rest - and it
  // is a device, not a server.
  assert.equal(standsOnItsOwn(`/webrtc/p2p/${DEVICE}`), false)
})

test('serving hop is a relay; running the transport is not', () => {
  assert.equal(isRelay({ protocols: ['/ipfs/id/1.0.0', HOP_PROTOCOL] }), true)
  // What a browser on a relay offers: the other half of the circuit protocol.
  assert.equal(isRelay({ protocols: ['/libp2p/circuit/relay/0.2.0/stop', '/ablage/sync/1.1.0'] }), false)
})

test('knowing nothing is not knowing it is a relay', () => {
  // A device heard before its reservation landed announces no address yet.
  // Hiding it would empty the list of the devices it exists for.
  assert.equal(isRelay({}), false)
  assert.equal(isRelay({ addresses: [], protocols: null }), false)
})

/** Just enough of a libp2p node for `watchPeerList`. */
function fakeNode () {
  const node = new EventTarget()

  node.getConnections = () => []
  node.peerStore = { get: async () => { throw new Error('not found') } }
  node.emit = (type, detail) => node.dispatchEvent(new CustomEvent(type, { detail }))

  return node
}

const id = text => ({ toString: () => text })
const latest = calls => calls.at(-1) ?? []
const entry = (calls, peerId) => latest(calls).find(peer => peer.peerId === peerId)

test('a relay announcing itself on the topic is marked as one from its first row', () => {
  const node = fakeNode()
  const calls = []

  watchPeerList(node, peers => calls.push(peers))
  node.emit('peer:discovery', { id: id(RELAY), multiaddrs: RELAY_ANNOUNCES })
  node.emit('peer:discovery', { id: id(DEVICE), multiaddrs: DEVICE_ANNOUNCES })

  // Never published as anything else, so no frame ever draws it as a device.
  assert.ok(calls.every(peers => peers.every(peer => peer.peerId !== RELAY || peer.relay === true)))
  assert.deepEqual(entry(calls, RELAY), { peerId: RELAY, state: 'heard', speaks: null, relay: true })
  assert.deepEqual(entry(calls, DEVICE), { peerId: DEVICE, state: 'heard', speaks: null, relay: false })
})

test('so is a dead relay from the startup list, which nothing ever connects to', () => {
  const node = fakeNode()
  const calls = []

  watchPeerList(node, peers => calls.push(peers))
  // What `bootstrap()` does with every address it is given, dialled or not.
  node.emit('peer:discovery', { id: id(OLD_RELAY), multiaddrs: [OLD_RELAY_ADDRESS] })

  assert.deepEqual(entry(calls, OLD_RELAY), { peerId: OLD_RELAY, state: 'heard', speaks: null, relay: true })
})

test('a peer heard with no address is marked once its addresses arrive', () => {
  // `peer:discovery` fires once, with whatever the store held at that moment.
  const node = fakeNode()
  const calls = []

  watchPeerList(node, peers => calls.push(peers))
  node.emit('peer:discovery', { id: id(RELAY), multiaddrs: [] })

  assert.equal(entry(calls, RELAY).relay, false)

  node.emit('peer:update', {
    peer: { id: id(RELAY), addresses: RELAY_ANNOUNCES.map(multiaddr => ({ multiaddr })), protocols: [] }
  })

  assert.equal(entry(calls, RELAY).relay, true)
})

test('and a relay that was connected says so through identify', () => {
  const node = fakeNode()
  const calls = []

  watchPeerList(node, peers => calls.push(peers))
  node.emit('peer:connect', id(RELAY))
  node.emit('peer:identify', { peerId: id(RELAY), protocols: [HOP_PROTOCOL], listenAddrs: [] })

  assert.deepEqual(entry(calls, RELAY), { peerId: RELAY, state: 'connected', speaks: false, relay: true })
})

test('a device that was scanned is not mistaken for one', () => {
  const node = fakeNode()
  const calls = []

  watchPeerList(node, peers => calls.push(peers))
  node.emit('peer:connect', id(DEVICE))
  node.emit('peer:update', {
    peer: { id: id(DEVICE), addresses: [{ multiaddr: `/webrtc/p2p/${DEVICE}` }], protocols: ['/ablage/sync/1.1.0'] }
  })
  node.emit('peer:identify', { peerId: id(DEVICE), protocols: ['/ablage/sync/1.1.0'], listenAddrs: [] })

  assert.deepEqual(entry(calls, DEVICE), { peerId: DEVICE, state: 'connected', speaks: true, relay: false })
})

test('every address the app dials as a relay names the relay', () => {
  // Three addresses for one machine are one relay.
  assert.deepEqual(relayIdsIn([
    OLD_RELAY_ADDRESS,
    `/dns6/improve-empty-grass-tent.2n6.me/tcp/443/tls/ws/p2p/${OLD_RELAY}`,
    RELAY_ANNOUNCES[0]
  ]), [OLD_RELAY, RELAY])
  // Through a circuit, the relay is the hop, not the device behind it.
  assert.deepEqual(relayIdsIn([DEVICE_ANNOUNCES[0]]), [RELAY])
  // An address without an id names nobody.
  assert.deepEqual(relayIdsIn(['/ip4/203.0.113.7/tcp/4001', null]), [])
})

test('a relay being dialled is one before identify has said anything', () => {
  // Measured in a production build: dialled by the search, the relay sat in
  // the peer store with no address, and stood in the list as a device for
  // 2.5 seconds until identify said `hop`.
  const node = fakeNode()
  const calls = []

  watchPeerList(node, peers => calls.push(peers), { knownRelays: [OLD_RELAY] })
  node.emit('peer:discovery', { id: id(OLD_RELAY), multiaddrs: [] })

  assert.equal(entry(calls, OLD_RELAY).relay, true)
})

test('and one noted after its row was drawn is redrawn as a relay', () => {
  const node = fakeNode()
  const calls = []
  const list = watchPeerList(node, peers => calls.push(peers))

  node.emit('peer:discovery', { id: id(RELAY), multiaddrs: [] })
  assert.equal(entry(calls, RELAY).relay, false)

  const before = calls.length

  list.noteRelays([RELAY])
  assert.equal(entry(calls, RELAY).relay, true)

  // Noting it again changes nothing, so nothing is redrawn.
  list.noteRelays([RELAY])
  assert.equal(calls.length, before + 1)
})
