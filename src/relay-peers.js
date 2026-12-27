/**
 * Telling a relay apart from a device, from what the node has heard about it.
 *
 * **Why a relay is heard of at all.** Two roads, and both end at
 * `peer:discovery` - which libp2p fires for every peer that is new to its peer
 * store, whoever put it there:
 *
 * - `bootstrap()` announces every address in the startup list, dialled or not.
 *   A baked relay that is dead is therefore "heard" on every start and never
 *   connected, so nothing is ever learned about what it speaks.
 * - orbitdb-relay runs pubsub peer discovery itself, `listenOnly: false` and
 *   `emitSelf: true`, on `todo._peer-discovery._p2p._pubsub` - the topic this
 *   app listens on. So the relay this device is connected to announces itself,
 *   and forwards the announcements of every relay it is connected to in turn.
 *
 * Seen on 2026-12-26 in a production build: two rows with a share button, one
 * for a relay whose WebSocket fails in the browser and one for a relay that was
 * no longer reachable at all.
 *
 * **What gives one away.** Either of two things:
 *
 * - it says it serves `/libp2p/circuit/relay/0.2.0/hop`. Only a relay server
 *   does: a browser runs the transport, which is `/stop`. That needs identify,
 *   so it only helps once something has connected.
 * - it has an address of its own on the internet - an IP or a DNS name with no
 *   `/p2p-circuit` in it. A browser cannot listen on anything, so every address
 *   a device announces goes through a relay. Both roads above carry the
 *   relay's own addresses, so this is the half that works for a peer nobody
 *   connected to.
 *
 * A QR connection's `/webrtc/p2p/<id>` has no host, so it is not one: that is
 * a device that was scanned, not a server.
 *
 * **And the ids the app dials as relays.** Measured in the same build: while
 * the search dialled a discovered relay, the peer store held it with no
 * address yet, and it stood in the list as a device for 2.5 seconds until
 * identify said `hop`. Every address the app dials as a relay - the startup
 * list, what the search and the introduction's check probe - names its peer
 * id, so the list is told before the dial starts (`relayIdsIn`).
 *
 * Those ids alone would not do: a relay heard on the topic is in no list the
 * app holds. Discovery is asked only when the baked relays are silent, and
 * only the one that answered is remembered.
 */

export const HOP_PROTOCOL = '/libp2p/circuit/relay/0.2.0/hop'

const HOSTS = new Set(['ip4', 'ip6', 'dns', 'dns4', 'dns6', 'dnsaddr'])

/**
 * An address somebody could dial without going through anybody else.
 *
 * @param {unknown} address a multiaddr or its string
 */
export function standsOnItsOwn (address) {
  const parts = String(address).split('/')

  return HOSTS.has(parts[1]) && !parts.includes('p2p-circuit')
}

/**
 * The relay each address leads to: its last `/p2p/<id>` before any circuit.
 *
 * @param {readonly unknown[] | null | undefined} addresses relay addresses
 * @returns {string[]}
 */
export function relayIdsIn (addresses) {
  const ids = (addresses ?? []).flatMap(address => {
    const [toRelay] = String(address).split('/p2p-circuit')
    const id = toRelay.match(/\/p2p\/([^/]+)\/?$/)?.[1]

    return id == null ? [] : [id]
  })

  return [...new Set(ids)]
}

/**
 * @param {{ protocols?: readonly string[] | null, addresses?: readonly unknown[] | null }} [heard]
 */
export function isRelay ({ protocols, addresses } = {}) {
  return (protocols ?? []).includes(HOP_PROTOCOL) || (addresses ?? []).some(standsOnItsOwn)
}
