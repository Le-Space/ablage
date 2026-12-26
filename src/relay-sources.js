/**
 * Where a relay address comes from, and which of them answer.
 *
 * `findReachableRelays` in the library is the *rule* - baked-in addresses
 * first, discovery only if none of them answers, and everything probed before
 * it is handed back. What it deliberately does not know is where this app's
 * addresses live or how it pings one. That is here.
 *
 * ## Why both, and not one
 *
 * Measured on 2026-08-22, and the measurement is the argument. simple-todo's
 * baked production address - `pill-execute-neither-suspect.2n6.me` - still
 * resolved and still had something listening on 443, and its TLS handshake
 * broke. A baked address goes stale **silently**: nothing about the app changes,
 * the machine behind the name is simply gone.
 *
 * On the same day the Aleph channel named a live one, whose certificate
 * verified and whose port answered. So discovery is what keeps the app working
 * when the shipped address dies - and the shipped address is what keeps it from
 * contacting a third party on every start while it still works.
 *
 * ## What the channel holds
 *
 * Of ten fresh registrations that day, eight were `simple-todo-e2e-*`: test
 * VMs that were deleted without their registration being withdrawn, because
 * guests self-publish with generated keys and nobody holds the key to FORGET
 * them. The `registrationId` filter is what separates the one real relay from
 * its own project's corpses, and dropping it would hand a probe wave eight dead
 * addresses to work through before reaching the live one.
 */

const BAKED = [
  // Read from the Aleph registration on 2026-12-26 and measured from a browser
  // before being written down: `decade-village-toilet-crack.2n6.me`, the relay
  // deployed on 2026-12-20. Three cold starts with nothing remembered got a
  // reservation after **7, 10 and 68 seconds**. The slow one's first dial
  // failed, and the app found the same relay again through `discoverRelays` -
  // which is the path that had been broken (see `relayAddressesFrom`).
  //
  // The registration names a second relay, `venture-bleak-artwork-spoon.2n6.me`.
  // Its WebSocket failed in the browser on every try that day, so it is not
  // baked; discovery still offers it, after this one.
  //
  // **What it replaces.** `improve-empty-grass-tent.2n6.me` (peer
  // `…E1qTW5pkVh`), measured here on 2026-10-12 with reservations in one to two
  // seconds, was gone: the TLS handshake through the proxy broke, its own port
  // refused, and it no longer appeared in the registration. Nobody noticed for
  // weeks, because discovery could not find its successor either.
  //
  // Port 443 first: `relayProbe` stops at the first address that answers, and
  // 443 is the one that survives a restrictive mobile network.
  //
  // **What the list before that cost** (October). Its machine -
  // `65-108-233-158…libp2p.direct`, peer `12D3KooWSEfBQ6yJ…` - had been deleted.
  // A dial to it does not hang, it fails immediately, but `relayProbe` waits
  // eight seconds per address before deciding that, and it works through them
  // in order. So a cold start spent **sixteen seconds on two corpses** before
  // `discoverRelays` was even asked - and during those sixteen seconds the app
  // looks exactly like an app whose relay is down. Two devices that cannot find
  // each other for a quarter of a minute are two devices nobody waits for.
  //
  // **The `:443` route is in the list, and the reason it once was not is worth
  // keeping.** In August the 2n6 proxy name resolved to the proxy rather than to
  // the relay and presented `no peer certificate available` on 443, so baking it
  // meant baking a TLS handshake that fails. By October the same shape of
  // address completed: the 2n6 name resolves to the proxy (46.247.131.199, not
  // the relay's own address), the handshake succeeds, and the reservation
  // landed in 1.5 s. The proxy forwards to the relay's
  // websocket port now - which is what `aleph-bootstrap` 0.9.7 and 0.9.8 were
  // about, "the relay's websocket address points at a port that is open".
  //
  // **This list dies with the machine, by design.** Every VM deploy mints a new
  // peer id and a new 2n6 name, so re-read it from the registration after one
  // rather than trusting what is written here. `discoverRelays` is what keeps
  // the app working in between; this list is only what keeps it from asking a
  // third party on every start while the machine is still there.
  '/dns4/decade-village-toilet-crack.2n6.me/tcp/443/tls/ws/p2p/12D3KooWPzVBMBW3ZhzMMwFbRfQgwzsV2G5Qj6ySzxeBxi4ZMc8c',
  '/dns6/decade-village-toilet-crack.2n6.me/tcp/443/tls/ws/p2p/12D3KooWPzVBMBW3ZhzMMwFbRfQgwzsV2G5Qj6ySzxeBxi4ZMc8c'
]

/** The production registration, not the test rigs that share its profile. */
const REGISTRATION_ID = 'relay:orbitdb-relay:orbitdb-relay'

/**
 * Live relays republish every six hours, so two cadences is generous and still
 * excludes anything that stopped. An orphan never refreshes, which is the only
 * signal there is that it is one.
 */
const MAX_AGE_MS = 13 * 60 * 60 * 1000

/**
 * Which relays this build ships with.
 *
 * `VITE_RELAY_ADDRESSES` replaces the list rather than adding to it, comma
 * separated. Two uses, and the second is why it exists at all:
 *
 * - somebody running their own ablage against their own relay should not have
 *   to edit this file to do it
 * - the browser tests start a relay next to themselves and point the build at
 *   it, so that a machine nobody here administers cannot decide whether this
 *   repository's tests pass. It replaces rather than adds because a test that
 *   also dialled the public relay would still be waiting on it.
 */
export const bakedRelayAddresses = () => {
  const configured = import.meta.env?.VITE_RELAY_ADDRESSES

  if (typeof configured === 'string' && configured.trim() !== '') {
    return configured.split(',').map(address => address.trim()).filter(Boolean)
  }

  return [...BAKED]
}

/**
 * Ask the public channel, scoped hard before anything is dialled.
 *
 * @param {{ pagination?: number }} [options]
 * @returns {Promise<string[]>}
 */
export async function discoverRelays ({ pagination = 100 } = {}) {
  const bootstrap = await import('@le-space/aleph-bootstrap')

  return relayAddressesFrom(bootstrap, await bootstrap.fetchAlephBootstrapPosts({ pagination }))
}

/**
 * Which of the channel's posts are this app's relay, and their addresses.
 *
 * **The registration is matched by the library, not compared here.** A
 * deployed relay registers as `relay:orbitdb-relay:orbitdb-relay:<instance
 * hash>`, a new hash with every deploy. This used to keep only posts whose id
 * was exactly `relay:orbitdb-relay:orbitdb-relay`, which no live relay has
 * published since the suffix arrived - so on 2026-12-26 discovery returned
 * nothing, the deploy baked nothing (`scripts/current-relays.mjs` prints what
 * this returns), and the app fell back to a hand-written relay that was gone.
 * `filterRelayBootstrapPostsByRegistration` takes the id and the id followed
 * by `:<suffix>`, and still never an `orbitdb-relay-e2e-*` registration.
 *
 * Separate from the fetch so a test can hand it posts: the network half is not
 * tested, the decision about what counts as ours is.
 *
 * @param {Pick<typeof import('@le-space/aleph-bootstrap'), 'selectCurrentRelayBootstrapPosts' | 'filterRelayBootstrapPostsByProfile' | 'filterRelayBootstrapPostsByRegistration'>} bootstrap
 * @param {import('@le-space/aleph-bootstrap').RelayBootstrapPostRecord[]} posts
 * @param {{ now?: number }} [options]
 * @returns {string[]}
 */
export function relayAddressesFrom (bootstrap, posts, { now } = {}) {
  const current = bootstrap.selectCurrentRelayBootstrapPosts(posts, { maxAgeMs: MAX_AGE_MS, now })
  const profiled = bootstrap.filterRelayBootstrapPostsByProfile(current, 'orbitdb-relay')
  const ours = bootstrap.filterRelayBootstrapPostsByRegistration(profiled, REGISTRATION_ID)

  const addresses = ours.flatMap(post => post.content?.browserMultiaddrs?.length
    ? post.content.browserMultiaddrs
    : (post.content?.multiaddrs ?? []))

  return [...new Set(addresses)]
}

/**
 * Which of these a browser could actually open.
 *
 * A dial, not a fetch: a relay's port speaks libp2p, and asking it for a web
 * page gets a 400 that says nothing about whether it would carry a connection.
 * The node is the one thing only the app has, which is why this takes it.
 *
 * @param {{ dial(address: unknown, options?: object): Promise<unknown> }} node
 * @param {(address: string) => unknown} toMultiaddr
 * @param {{ timeoutMs?: number }} [options]
 */
export function relayProbe (node, toMultiaddr, { timeoutMs = 8000 } = {}) {
  return async addresses => {
    const answered = []

    // In order, and stopping at the first: this decides which relay to use, and
    // dialling four when one would do spends somebody's battery to learn
    // nothing.
    for (const address of addresses) {
      try {
        await node.dial(toMultiaddr(address), { signal: AbortSignal.timeout(timeoutMs) })
        answered.push(address)
        break
      } catch {
        // Unreachable, wrong certificate, gone. All the same answer here.
      }
    }

    return answered
  }
}

/**
 * Which relay to start with, and why the answer has to be remembered.
 *
 * `createPeer` fixes the bootstrap list when the node is made, so the addresses
 * have to exist *before* the first line of networking runs. The introduction's
 * check finds a reachable relay and used to throw the answer away, which left
 * the next start knowing that a relay was wanted and not which one - and an
 * empty list is `peerDiscovery: []`, so the app connected to nothing and heard
 * nobody while looking entirely healthy.
 *
 * Remembered first, baked second. The remembered one answered a probe on this
 * device; the baked ones are only where to look when it stops.
 *
 * @param {Pick<Storage, 'getItem'> | null | undefined} storage
 * @param {string} key
 * @returns {string[]}
 */
export function startupRelays (storage, key) {
  const seen = new Set()

  return [...recallRelays(storage, key), ...bakedRelayAddresses()]
    .filter(address => address && !seen.has(address) && seen.add(address))
}

/**
 * @param {Pick<Storage, 'getItem'> | null | undefined} storage
 * @param {string} key
 * @returns {string[]}
 */
export function recallRelays (storage, key) {
  try {
    const stored = JSON.parse(storage?.getItem(key) ?? '[]')

    return Array.isArray(stored) ? stored.filter(a => typeof a === 'string' && a !== '') : []
  } catch {
    // Absent, unparsable, or a storage the browser refused. All of them mean
    // the same thing here: nothing remembered, fall back to the baked list.
    return []
  }
}

/**
 * @param {Pick<Storage, 'setItem'> | null | undefined} storage
 * @param {string} key
 * @param {readonly string[]} addresses
 */
export function rememberRelays (storage, key, addresses) {
  const keep = [...(addresses ?? [])].filter(a => typeof a === 'string' && a !== '')

  if (keep.length === 0) return

  try {
    storage?.setItem(key, JSON.stringify(keep))
  } catch {
    // A full or blocked store. The app works without the memory - it just
    // starts from the baked list next time.
  }
}
