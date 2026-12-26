/**
 * The interface. Everything it knows how to do is in the modules below it.
 *
 * The one wording decision worth stating: two devices that have never met are
 * **not connected yet**, never "out of sync" or "pending". They are not in
 * disagreement about anything. Saying otherwise makes the first support
 * question "why does it say pending", and it would be describing a stage as
 * though it were a fault.
 */
import { fetchable } from '../sync/fetchable.js'
import { askEach, askRegistry, withPeerFallback } from '../sync/ask-peers.js'
import { sendBulk } from '../sync/bulk.js'
import { FILE_GIVE, FILE_NONE, answer, asked } from '../sync/file-transfer.js'
import { INBOX_MESSAGE, inbox, received } from '../sync/inbox.js'
import { codecFor } from '../sync/framing.js'
import '@le-space/libp2p-webrtc-qr/elements'
import * as Y from 'yjs'

import { createContent } from '../content.js'
import { findARelay, searchLine } from '../find-a-relay.js'
import { keyFor } from '../device-key.js'
import { FIRST_SHARE, ONE_OFF_SHARE, scoped, shares } from './shares.js'
import { SYNC_PROTOCOL, SYNC_PROTOCOL_FRAMED, createPeer } from '../peer.js'
import { reconcile } from '../reconcile.js'
import { baseline } from '../sync/baseline.js'
import { fileIndex } from '../sync/file-index.js'
import { Provider } from '../sync/provider.js'
import { openStorage } from '../storage/index.js'
import { createKeepAlive, createWakeLock } from '@le-space/libp2p-webrtc-qr'
import { createIntroPolicy } from '@le-space/libp2p-webrtc-qr/elements'
import { elementStrings, initialLocale, locale, setLocale, t, translateDocument } from './i18n.js'
import { binIcon, fileIcon, folderIcon, mark, pencilIcon, qrGlyph } from './icons.js'
import { startDonate } from './donate.js'
import { startPageQr } from './page-qr.js'
import { looksLikeAudio, looksLikeImage, looksLikeMedia, looksLikeVideo, previews } from './previews.js'
import { soundWaveform } from './sound.js'
import { tree } from './tree.js'
import { applyMusicChoice, musicWanted } from './music.js'
import { multiaddr } from '@multiformats/multiaddr'
import { findReachableRelays, readRelayOptIn } from '@le-space/libp2p-webrtc-qr'

import { admission, decide } from '../sync/admission.js'
import { bakedRelayAddresses, discoverRelays, relayProbe, rememberRelays, startupRelays } from '../relay-sources.js'
import { peerSet } from '../sync/peer-set.js'
import { sharing } from '../sync/sharing.js'
import { folderIdentity } from '../storage/identity.js'
import { applyAwakeChoice, awakeWanted } from './awake.js'
import { applyViewMode, isSimple } from './view-mode.js'
import { askForFolder, canPickFolder, pickFolder } from '../storage/handle.js'
import { watchFolder } from '../storage/watch.js'

const $ = id => document.getElementById(id)
const decode = bytes => new TextDecoder().decode(bytes)

const inviteButton = $('invite')
const scanButton = $('scan')
const scanReplyButton = $('scan-reply')
const copyButton = $('copy')
const inviteBox = $('invite-box')
const inviteLink = $('invite-link')
const codeEl = $('code')
const scannerEl = $('scanner')
const replyText = $('reply-text')
const useReplyButton = $('use-reply')
const pasteFold = $('paste-fold')
const stateEl = $('link-state')
const networkEl = $('network')
const filesEl = $('files')
const emptyEl = $('files-empty')
const dropEl = $('drop')
const pickEl = $('pick')
const pickButton = $('pick-folder')
const folderEl = $('folder')
// Two flags and one button, in the header and again in the dialog. The dialog
// needs its own pair because the header sits behind its overlay, and that is
// the first thing anybody sees.
const localeButtons = { de: $('locale-de'), en: $('locale-en') }
const introLocaleButtons = { de: $('intro-locale-de'), en: $('intro-locale-en') }
const introEl = $('intro')
const viewModeEl = $('view-mode')
const compactEl = $('compact-payload')
const introViewEl = $('intro-view')
const awakeEl = $('awake')
const fetchableEl = $('fetchable')
const fetchableWhyEl = $('fetchable-why')
const reachableEl = $('reachable')
const linkFoldEl = $('link-fold')
const shareNameEl = $('share-name')
const sharesEl = $('shares')
const shareListEl = $('share-list')
const peersReloadEl = $('peers-reload')
const privacyEl = $('privacy')

/**
 * Whether the node that is *running* has a relay - not whether the box is
 * ticked.
 *
 * The two come apart for a whole page load, and that gap is what an empty
 * device list kept describing wrongly. Ticking the box reveals the list and
 * says "a relay will be used the next time this page is opened", while the list
 * underneath invited a wait that could not end: this node has no bootstrap
 * list, no discovery, and nothing will ever call out to it.
 */
let relayAtStart = false
const awakeWhyEl = $('awake-why')
const musicEl = $('music')
const musicNowEl = $('music-now')
const musicWhyEl = $('music-why')
const previewEl = $('preview')
const previewImageEl = $('preview-image')
const previewVideoEl = $('preview-video')
const previewSoundEl = $('preview-sound')
const previewAudioEl = $('preview-audio')
const previewWaveEl = $('preview-wave')
const previewNameEl = $('preview-name')
const folderDetailEl = $('folder-detail')
const folderNoteEl = $('folder-note')
const myPeerEl = $('my-peer')
const byCodeEl = $('by-code')
const byRelayEl = $('by-relay')
const peersEl = $('peers')
const inboxEl = $('inbox')
const inboxListEl = $('inbox-list')
const inboxClearEl = $('inbox-clear')
const peerListEl = $('peer-list')
const peersEmptyEl = $('peers-empty')
const peerFilterEl = $('peer-filter')
const peerNoneEl = $('peer-none')
const callAddressEl = $('call-address')
const admitEl = $('admit-ask')
const shareAskEl = $('share-ask')
const switchToldEl = $('switch-told')
const switchToldBodyEl = $('switch-told-body')
const markEl = $('mark')

/**
 * The store, or nothing, read once.
 *
 * Every module that takes a store already survives one that refuses - they all
 * catch around `getItem`. What none of them can help with is a browser where
 * *reaching* `localStorage` throws, which some privacy settings and some
 * private windows do: the property access happens at the call site, outside any
 * `try`, and the app then fails to start at all rather than starting without
 * its remembered choices.
 *
 * Read once and passed around, so there is one place this is handled instead of
 * seven that each have to remember.
 */
const localStore = (() => {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
})()

const book = shares(localStore)

/**
 * The share this start belongs to, fixed for its whole life.
 *
 * Read once and never re-read. The identity, the folder and the admission list
 * are all chosen from it before the node exists, and a value that could change
 * underneath them would mean a node running as one share while writing into
 * another's folder. Choosing a different share reloads the page, which is the
 * same seam the relay choice already needs.
 */
const shareId = book.currentId()

/** Where this share's folder is kept, in both of the two places a folder can be. */
/**
 * Whether this start remembers who it is.
 *
 * The one-off share stores no key and reads none, so libp2p makes a fresh one
 * and this device is a stranger to everybody - including to the device it
 * synced with an hour ago. That is what stops a relay recognising the same peer
 * id turning up from wherever you happen to be, and it is the behaviour every
 * start had before shares existed.
 */
const oneOff = shareId === ONE_OFF_SHARE

const folderKey = scoped('folder', shareId)
const privateName = shareId === FIRST_SHARE ? null : shareId

// Both are replaced when the folder changes: the index describes *a* folder,
// and after a switch it describes the wrong one. See `switchToFolder` below.
let doc = new Y.Doc()
let index = fileIndex(doc)
// What this device last agreed with the other one about - the third value
// that tells "I edited it" apart from "we both edited it".
const base = baseline({ key: scoped('ablage.baseline', shareId) })

let storage = null
let content = null
/** `content` with the peers as a second try - what `reconcile` reads through. */
let fetching
let peer = null
/**
 * One provider per connected peer, keyed by peer id.
 *
 * It was a single slot, which was wrong twice over. A second connection
 * replaced the first with no disconnect and no message - and worse, the first
 * stream's read loop went on calling the *module's* `provider`, so messages
 * arriving from one peer were fed into the channel talking to another.
 *
 * The `Provider` was already built for this: `origin === this` suppresses the
 * echo only back to the peer an update came from, so a change from A is
 * forwarded to B through this device and never returned to A.
 */
// The count is what decides whether the screen is held awake: a connection is
// the thing a dozing phone would drop. `syncWakeLock` is a declaration below,
// so it is in hand by the time anybody connects.
const peers = peerSet({ onCountChange: () => {
  syncWakeLock()
  foldTheSetupAway()
} })

/** What this device decided to send to whom. Per peer - see `sharing.js`. */
const shared = sharing({ key: scoped('ablage.sharing', shareId) })
const mayBeFetched = fetchable({ key: scoped('ablage.fetchable', shareId) })
const kept = inbox({ key: scoped('ablage.inbox', shareId) })
/** Content addresses this device is waiting on from a peer - see `askAll`. */
const asks = askRegistry()

/**
 * The end, because that is the part that differs.
 *
 * A peer id is 52 characters of base58 and nobody reads it as a name. Every id
 * of the same key type opens with `12D3KooW`, so a list shortened from the
 * front is a column of identical text - it looked tidy and told nobody which
 * device was which.
 *
 * The tail is where the entropy is, and it is also what the filter searches, so
 * what is on screen is what somebody can type.
 */
const shortId = id => `…${id.slice(-10)}`

/**
 * A search field is furniture over three rows and the only way through thirty.
 *
 * Ten because that is about where a list stops being something you read and
 * starts being something you scan - and a peer id is not a name, so scanning
 * does not work at all.
 */
const FILTER_FROM = 10

/** What the search field is holding back. */
let known = []

/** Everyone the meeting place has turned up, and what can be done about them. */
function showPeers (heard) {
  // Out goes anything known not to answer. The meeting place is shared with
  // other apps and carries the relay itself, and a row for something that does
  // not offer `/ablage/sync/1.0.0` is an offer to press a button nothing will
  // ever answer - which is how the relay came to be listed as a device out
  // there, named by the last ten characters of its own id.
  //
  // `speaks === null` stays: a peer heard on the meeting place has never been
  // connected to, so its protocols are unknown, and asking is what connects
  // them. Dropping those emptied the list of the very devices it exists for.
  //
  // Unless it is known to be a relay. That is how relays still got in: heard
  // from the startup list or announcing themselves on the topic, never
  // connected, so `speaks` stayed null - two of them on 2026-12-26, one long
  // dead. `relay-peers.js` says how one is told apart.
  const found = heard.filter(({ speaks, relay }) => speaks !== false && relay !== true)

  // Whether this device got anywhere at all. Anything connected means a relay
  // answered - it is the first thing this node connects to, and it is in this
  // list too, filtered out of the rows above because it does not speak the sync
  // protocol. So the same list that has nothing to show still knows *why*.
  const onRelay = heard.some(({ state }) => state === 'connected')

  known = found

  const needle = peerFilterEl.value.trim().toLowerCase()

  peerFilterEl.hidden = found.length < FILTER_FROM

  // Matched anywhere in the id, not only at the front. Ids of the same key type
  // open with the same characters, so a prefix search would return everything
  // until about the eighth letter - which is not a search.
  const shown = needle === '' ? found : found.filter(({ peerId }) => peerId.toLowerCase().includes(needle))

  peerNoneEl.hidden = !(found.length > 0 && shown.length === 0)

  drawPeers(shown, found, onRelay)
}

function drawPeers (found, all = found, onRelay = false) {
  // Shown even when empty, because "nobody is out there yet" is an answer and a
  // missing panel is not. The line underneath says how long to wait.
  peersEl.hidden = false
  peersEmptyEl.hidden = all.length > 0
  // Two different empty lists. Without a relay there is nowhere to be found, so
  // the line has to say what to switch on - "devices appear a few seconds after
  // they reach a relay" is true and useless to somebody who has not turned one
  // on, which is everybody by default.
  // Three situations, and only one of them is worth waiting in.
  //
  // The one that caused this: ticking the box reveals this list immediately and
  // the node keeps running without a relay until the page is reloaded. "Devices
  // appear a few seconds after they connect to a relay" is then an invitation
  // to wait for something that cannot happen, and the reload button below is
  // the only thing that ends it.
  //
  // There is no branch for "no relay wanted". This panel lives inside
  // `#by-relay`, which the checkbox hides outright, so a line telling somebody
  // to switch a relay on could only be read by somebody who already had.
  peersEmptyEl.textContent = t(
    !relayAtStart ? 'peers.afterReload' : onRelay ? 'peers.aloneOnRelay' : 'peers.searching'
  )

  // Only where it is the answer. A reload button beside "nobody is here yet"
  // would be an invitation to throw away a working connection.
  peersReloadEl.hidden = relayAtStart || all.length > 0
  peerListEl.replaceChildren(...found.map(({ peerId, state }) => {
    const li = document.createElement('li')
    const name = document.createElement('code')
    const how = document.createElement('span')
    const ask = document.createElement('button')

    name.className = 'peer-name'
    name.textContent = shortId(peerId)
    name.title = peerId
    how.className = 'peer-how'
    how.textContent = t(state === 'connected' ? 'peers.connected' : 'peers.heard')
    ask.type = 'button'
    ask.textContent = t('peers.share')
    ask.addEventListener('click', () => askToShare(peerId))

    li.append(name, how, ask)
    return li
  }))
}

/** Who this device is syncing with, so the line can be redrawn as paths change. */
const syncing = new Set()

/**
 * Say *how* connected, not only that.
 *
 * The line read "changes travel directly between the two devices" for every
 * connection there was. Over a relay that is not true: the bytes cross somebody
 * else's machine - encrypted, and unreadable to it, but through it. Claiming
 * otherwise in the one sentence somebody reads about their connection makes the
 * privacy chapter worth less.
 *
 * Redrawn rather than written once. A hole punch arrives *after* the connection
 * does, so a line set at attach time stays wrong for the rest of the session.
 *
 * `onlyIfOurs` is the guard that matters. This shares one line with every other
 * message the app has, and it is called from a peer event - without it, an
 * unrelated device appearing on the relay would wipe "Taking the contents
 * once…" off the screen mid-answer.
 */
function sayHowConnected ({ onlyIfOurs = false } = {}) {
  const kinds = [...syncing].map(id => peer?.connectionKind(id)).filter(Boolean)

  if (kinds.length === 0) return
  if (onlyIfOurs && !/is-(connected|relayed)/.test(stateEl.className)) return

  // Direct if *any* of them is: this line is about what this device managed,
  // and one direct peer is a different sentence from none.
  const direct = kinds.includes('direct')

  setState(t(direct ? 'link.connected' : 'link.connectedRelayed'), direct ? 'connected' : 'relayed')
}

/**
 * Ask a device out there whether it will share this folder.
 *
 * Opening the sync stream *is* the request: on the other side it arrives at
 * `node.handle`, and a peer met through a relay lands in the admission dialog
 * rather than being attached. So the half that asks was already built - this is
 * only the half that calls.
 */
async function askToShare (peerId) {
  setState(t('peers.asking', { id: shortId(peerId) }), 'waiting')

  try {
    attachDialled(await peer.openSyncStream(peerId), peerId)
  } catch (error) {
    // The stream would not open at all - unreachable, or gone since the list
    // was drawn. Not a refusal: that one arrives as a message, because a stream
    // that merely ends is indistinguishable from a connection that dropped.
    setState(t('peers.unreachable', { id: shortId(peerId) }), 'idle')
    report(error)
  }
}

/**
 * Call somebody who is not in the list.
 *
 * Two things are accepted and they are not equally useful, which the hint
 * beside the field says rather than leaving somebody to find out:
 *
 * A **multiaddr** carries where to go, so it works for a device this app has
 * never heard of - which is the case the field exists for.
 *
 * A bare **peer id** carries only who, and libp2p has to already know an
 * address for them. That holds for somebody in the list a moment ago, and not
 * for a stranger: there is no DHT here to look one up in.
 */
async function callDirectly (text) {
  const typed = text.trim()

  if (typed === '') return

  const isAddress = typed.startsWith('/')
  const peerId = isAddress ? typed.split('/p2p/').pop()?.split('/')[0] : typed

  if (peerId == null || peerId === '') {
    setState(t('peers.notAnAddress'), 'idle')
    return
  }

  setState(t('peers.asking', { id: shortId(peerId) }), 'waiting')

  try {
    // Dialled first when an address was given, so the peer is reachable before
    // the stream is asked for. Without this, `openSyncStream` has only a peer
    // id and nowhere to send it.
    if (isAddress) await peer.node.dial(multiaddr(typed))

    attachDialled(await peer.openSyncStream(peerId), peerId)
  } catch (error) {
    setState(t('peers.unreachable', { id: shortId(peerId) }), 'idle')
    report(error)
  }
}

/**
 * This device's address, in the current language.
 *
 * Its own function because it is written from JavaScript and therefore invisible
 * to `data-i18n` - the same trap the folder line fell into once, and the reason
 * `language.test.js` checks that kind of text separately. Called from
 * `applyLocale`, so a switch reaches it too.
 */
/**
 * Whether this device can be called, and by how many roads.
 *
 * The reservation is the thing being reported, not the connection. A relay
 * answering is one step; agreeing to take calls on this device's behalf is the
 * next, and only the second produces a `/p2p-circuit` address for anybody to
 * dial. Somebody watching a peer list fill up while nothing works is looking at
 * the gap between them.
 */
function showReachable () {
  const addresses = peer?.relayAddresses() ?? []
  const wanted = readRelayOptIn(localStore, RELAY_OPT_IN_KEY)

  // Nothing to say without a relay: a device reached by scanning a code has no
  // address of this kind and does not need one.
  reachableEl.hidden = !wanted

  if (!wanted) return

  reachableEl.textContent = addresses.length > 0
    ? t('link.reachable', { count: addresses.length })
    : t('link.notReachable')
  reachableEl.className = addresses.length > 0 ? 'reachable is-reachable' : 'reachable is-waiting'
}

/**
 * `relayProbe`, after telling the device list that what it dials is a relay.
 *
 * A relay being dialled is in the peer store before identify has said what it
 * is, and it was drawn as a device with a share button for those seconds.
 * Measured at 2.5 s in a production build, while the search tried a relay it
 * had just discovered.
 */
function probeRelays () {
  const probe = relayProbe(peer.node, multiaddr)

  return addresses => {
    peer.noteRelays(addresses)
    return probe(addresses)
  }
}

function showMyPeer () {
  if (peer == null) return

  const id = peer.peerId()

  // Shortened the same way the rows out there are, and from the same end, so
  // the two can be compared by eye. The whole id is one hover away, and the
  // technical view prints it outright.
  myPeerEl.textContent = t('link.myPeer', { id: isSimple() ? shortId(id) : id })
  myPeerEl.title = id
}

/**
 * Where the relay choice is kept.
 *
 * Ours, not the library's: it takes a key rather than inventing one, so a
 * package cannot put its own namespace in somebody else's origin.
 */
const RELAY_OPT_IN_KEY = 'ablage.relay'

/** And which one, which is a separate question from whether. */
const RELAY_ADDRESSES_KEY = 'ablage.relay.addresses'

/**
 * The share this start belongs to.
 *
 * One for now, and named rather than implied: everything an identity, an
 * admission list and a folder hang off is about to be per-share, and a literal
 * `'default'` scattered through the file is the version of that which nobody
 * can find later. What exists today becomes this entry, so nobody's folder or
 * remembered devices go missing when the book arrives.
 */


/**
 * Peers this device let go of on purpose.
 *
 * Dropping one ends its read loop, and the loop's ending says "the connection
 * ended" - true, and it overwrites the sentence explaining *why* it ended.
 * Under load it won that race: "took 3 files" became "the connection ended",
 * and the answer somebody had just chosen left no trace.
 *
 * A deliberate ending is not news. Only a surprise is.
 */
const letGo = new Set()

/** Who may write into this folder. The QR scan is the only automatic yes. */
const admitted = admission({ key: scoped('ablage.admitted', shareId) })

/**
 * Who was let in during this session, remembered or not.
 *
 * Read by the guard in `peer.js`, which closes a *direct* connection to anyone
 * this device has no relationship with - see #43. Kept beside the stored set
 * rather than inside it: this one is deliberately forgotten on reload, because
 * a one-time yes was never meant to outlive the session.
 */
const letIn = new Set()

/** This folder's id and name, for the message a switch sends. */
let folder = { id: null, name: null }

/** Whether anybody is listening to the shared document right now. */
const connected = () => peers.size > 0
let pending = Promise.resolve()

/**
 * Serialised. Two passes at once would both see the same disagreement and both
 * act on it - and the second would be acting on a world that no longer exists.
 */
function pass () {
  pending = pending.then(() => reconcile({ index, storage, content: fetching, base })).then(render, report)
  return pending
}

function setState (text, kind) {
  stateEl.textContent = text
  stateEl.className = `state is-${kind}`
}

function report (error) {
  setState(error?.message ?? String(error), 'idle')
}

const thumbnails = previews()

/**
 * The picture of the recording, beside the player.
 *
 * The shape appears as soon as the file decodes; the cursor follows only while
 * it plays, which is why `pause` and `ended` stop the frames rather than leaving
 * one running against a recording that has finished. `seeking` redraws for a
 * drag on the native scrubber, which moves the cursor without playing anything.
 */
const wave = soundWaveform({ audio: previewAudioEl, canvas: previewWaveEl })

previewAudioEl.addEventListener('play', () => wave.start())
previewAudioEl.addEventListener('pause', () => wave.stop())
previewAudioEl.addEventListener('ended', () => wave.stop())
previewAudioEl.addEventListener('seeking', () => wave.stop())

/**
 * Press the picture to go there, and drag along it to scrub.
 *
 * `pointerdown` rather than `click`, with the pointer captured: a drag should
 * move while it is being dragged rather than once it is let go, and capturing
 * keeps it moving when the finger leaves the canvas.
 */
const seekFrom = event => wave.seekTo(event.clientX - previewWaveEl.getBoundingClientRect().left)

previewWaveEl.addEventListener('pointerdown', event => {
  previewWaveEl.setPointerCapture(event.pointerId)
  seekFrom(event)
})
previewWaveEl.addEventListener('pointermove', event => {
  if (previewWaveEl.hasPointerCapture(event.pointerId)) seekFrom(event)
})

/**
 * Read a thumbnail only once its row is on screen.
 *
 * `render()` runs on every index change, so drawing a folder of photos would
 * otherwise read and decode all of them each time. Waiting for the row to be
 * visible means an unscrolled list of two hundred files reads the handful
 * somebody is actually looking at.
 */
const whenVisible = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue

    whenVisible.unobserve(entry.target)
    entry.target.dispatchEvent(new CustomEvent('shown'))
  }
  //
  // **400px rather than 200.** The margin is how far below the fold a row may
  // sit and still have its picture read. At 200 it had four pixels of slack:
  // measured on a 1280x720 page with no relay, the first file row sat at 916
  // against a limit of 920 - so the next line of text anybody added anywhere
  // above the list broke six preview specs with "element not found", which is
  // what `the-first-file-is-on-screen.test.js` exists to translate. It has now
  // fired twice for that reason, in September and here.
  //
  // What the extra 200px costs: on a 720px viewport about four more rows are
  // decoded on an unscrolled page - twenty-five instead of twenty-one. The
  // argument above is about a folder of two hundred photos, and twenty-five of
  // them is not that folder.
  //
  // What it does not fix is the page being tall enough for this to be close -
  // that is #143, which has 322px of explanation above the list to account for.
}, { rootMargin: '400px' })

/**
 * Show it big.
 *
 * Opened by a tap, and by a hover that lasted long enough to be meant - without
 * the delay, crossing the list on the way to something else would flash a full
 * screen picture at every row. Closed by anything: Escape and the backdrop come
 * with `<dialog>`, and moving the pointer away from the row that opened it ends
 * a peek that was never asked to stay.
 */
/**
 * The pictures in this folder, in the order the list draws them.
 *
 * Read when the preview opens rather than held: files arrive and leave while
 * somebody is looking, and a list captured once would send them to a picture
 * that is no longer there.
 */
const picturesHere = () =>
  index.paths().sort().filter(path => looksLikeMedia(path) && index.get(path)?.cid != null)

/** Which picture is open, so left and right have somewhere to go from. */
let openPicture = -1

/**
 * Show the picture at this position, without closing what is already open.
 *
 * Reached by tapping a thumbnail, by an arrow key, and by a swipe. Out of range
 * does nothing at all: the ends of a folder are the ends, and wrapping around
 * would leave somebody swiping forever without knowing they had passed the last
 * one.
 */
async function showPreviewAt (position) {
  const pictures = picturesHere()

  if (position < 0 || position >= pictures.length) return

  const path = pictures[position]
  const url = await thumbnails.urlFor(path, index.get(path)?.cid, storage)

  if (url == null) return

  openPicture = position

  // One element is shown and the others are emptied. Leaving a `src` on a
  // hidden one means a video that goes on downloading behind a photo, and a
  // playing one that goes on talking after the page has turned.
  const kind = looksLikeVideo(path) ? 'video' : looksLikeAudio(path) ? 'sound' : 'picture'

  // Whichever element is about to be hidden must not be the one holding the
  // keyboard, or focus lands on `<body>` and the modal stops being modal.
  for (const element of [previewImageEl, previewVideoEl, previewSoundEl]) {
    const keeps =
      (kind === 'picture' && element === previewImageEl) ||
      (kind === 'video' && element === previewVideoEl) ||
      (kind === 'sound' && element === previewSoundEl)

    if (keeps) continue
    if (element.contains(document.activeElement) || element === document.activeElement) previewEl.focus()
  }

  previewImageEl.hidden = kind !== 'picture'
  previewVideoEl.hidden = kind !== 'video'
  previewSoundEl.hidden = kind !== 'sound'

  if (kind !== 'picture') previewImageEl.removeAttribute('src')
  if (kind !== 'video') {
    previewVideoEl.pause()
    previewVideoEl.removeAttribute('src')
  }
  if (kind !== 'sound') quietSound()

  if (kind === 'video') {
    previewVideoEl.src = url
  } else if (kind === 'sound') {
    previewAudioEl.src = url
    wave.show(url)
  } else {
    previewImageEl.src = url
    previewImageEl.alt = path
  }

  previewNameEl.textContent = pictures.length > 1
    ? t('preview.counted', { name: path.split('/').pop(), at: position + 1, of: pictures.length })
    : path.split('/').pop()

  if (!previewEl.open) previewEl.showModal()
}

/** @param {string} path the picture a thumbnail belongs to */
const showPreviewOf = path => showPreviewAt(picturesHere().indexOf(path))

/**
 * Put it away and let go of the picture.
 *
 * The clearing happens here rather than in a `close` listener because
 * **`dialog.close()` fires no `close` event in this Chromium** - the same trap
 * `<qr-intro>` hit, where a dialog that had visibly shut went on reporting
 * itself as open. `cancel` does fire, and that is the Escape path.
 */
function hidePreview () {
  previewEl.close()
  previewImageEl.removeAttribute('src')
  // Paused as well as emptied: a video whose element merely lost its source can
  // still be heard for as long as it takes the browser to notice.
  previewVideoEl.pause()
  previewVideoEl.removeAttribute('src')
  quietSound()
  openPicture = -1
}

/**
 * Stop the recording and the bars with it.
 *
 * Paused *and* emptied, for the same reason as the video: an element that has
 * merely lost its source can still be heard for as long as it takes the browser
 * to notice. The meter is told separately because it runs on its own frames,
 * which do not stop just because the sound did.
 */
function quietSound () {
  previewAudioEl.pause()
  previewAudioEl.removeAttribute('src')
  wave.clear()
}

/**
 * A tap closes; a swipe moves. They arrive as the same click, so the two are
 * told apart by what the pointer did before it.
 *
 * **A fraction of the dialog, not a count of pixels.** This was 40px, which was
 * measured on whichever device was to hand: the same flick is a long way across
 * a phone and a short way across a laptop.
 *
 * Vertical movement disqualifies it. Somebody scrolling a tall picture is not
 * asking for the next one, and treating that as a swipe is how a viewer starts
 * skipping ahead while you are looking at something.
 */
const SWIPE_FRACTION = 0.18
const SWIPE_MAX_SLOPE = 0.6

let dragFrom = null
let swiped = false

/**
 * How tall a browser's own video controls are, near enough.
 *
 * There is no way to ask. They live in a closed shadow root, so every pointer
 * event on them arrives with the `<video>` itself as its target - which is why
 * this is a region and not a selector.
 *
 * Chrome draws them around 40px; 56 leaves room and matches the smallest touch
 * target worth aiming at. Erring high costs a strip of the picture that cannot
 * start a swipe; erring low costs somebody the ability to seek.
 */
const VIDEO_CONTROLS = 56

previewEl.addEventListener('pointerdown', event => {
  // **Only the controls, not the whole video.**
  //
  // This used to ignore any press that landed on a `<video>` at all, to keep a
  // drag on the scrubber from turning the page. But a video fills most of the
  // dialog, so it made swiping past one impossible: the viewer stopped dead at
  // every video and the only way on was to close it. Reported from a phone.
  //
  // The controls sit along the bottom, so that is the strip that is spared.
  if (event.target.closest?.('video, audio, .preview-sound') != null) {
    const box = event.target.getBoundingClientRect()

    // Never more than a share of the element. A fixed 56px swallowed a video
    // shorter than that whole - `bottom - 56` sat above its own top, so every
    // press counted as the controls and the swipe was dead again, which the
    // test caught before this line existed.
    const strip = Math.min(VIDEO_CONTROLS, box.height * 0.4)

    if (event.clientY > box.bottom - strip) return
  }

  dragFrom = { x: event.clientX, y: event.clientY }
  swiped = false
})

// The browser taking the gesture over, which is what happens without
// `touch-action` on the picture. Left unhandled, `dragFrom` stayed set and the
// next unrelated pointerup was measured from a stale starting point.
previewEl.addEventListener('pointercancel', () => {
  dragFrom = null
})

previewEl.addEventListener('pointerup', event => {
  if (dragFrom == null) return

  const dx = event.clientX - dragFrom.x
  const dy = event.clientY - dragFrom.y

  dragFrom = null

  if (Math.abs(dx) < previewEl.clientWidth * SWIPE_FRACTION) return
  if (Math.abs(dy) > Math.abs(dx) * SWIPE_MAX_SLOPE) return

  swiped = true
  showPreviewAt(openPicture + (dx < 0 ? 1 : -1))
})

previewEl.addEventListener('click', event => {
  // Pressing play is not asking to leave. Every control a video has is a click
  // inside the element, and closing on it would make a video unplayable.
  // The whole sound block, not only the player: a press on the waveform is a
  // seek, and closing the viewer on it would make the picture untouchable.
  if (event.target.closest?.('video, audio, .preview-sound') != null) return

  // The click that ends a swipe is not a tap. Without this, every swipe would
  // also close the picture it had just turned to.
  if (swiped) {
    swiped = false
    return
  }

  hidePreview()
})

/**
 * On the document, not on the dialog, and that is not tidiness.
 *
 * A `<dialog>` hands focus to its first focusable descendant, which since
 * videos arrived is the `<video>` - even while a picture is the thing on
 * screen. Turning to a picture hides that element, focus falls out to `<body>`,
 * and a listener on the dialog stops being reached: the first arrow key worked
 * and every one after it did nothing.
 *
 * Measured, not reasoned about - `document.activeElement` read `preview-video`
 * on open and `BODY` one key later.
 *
 * `previewEl.open` is the guard. The dialog is modal, so nothing else on the
 * page can have the keyboard while it is up.
 */
document.addEventListener('keydown', event => {
  if (!previewEl.open) return
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return

  // Otherwise the dialog scrolls under the picture on a narrow window.
  event.preventDefault()
  showPreviewAt(openPicture + (event.key === 'ArrowRight' ? 1 : -1))
})

/**
 * Escape closes it, and closing it has to mean all of it.
 *
 * This cleared the picture and nothing else, which was invisible for as long as
 * a picture was all the viewer held: a photo that keeps a `src` costs memory and
 * says nothing. A video does not go quiet when its dialog does, and nor does a
 * recording - the viewer disappears and the sound carries on, which on a phone
 * is a file playing with nothing on screen to stop it.
 *
 * `hidePreview` is the one closing path, and this is now a way into it rather
 * than a second, shorter version of it. Found by the sound specs; the video has
 * had it all along.
 */
previewEl.addEventListener('cancel', () => hidePreview())

/** Folders the person collapsed. Open is the default; closing is the choice. */
const collapsed = new Set()

/**
 * Swap the generic icon for the picture itself, once the row is on screen.
 *
 * The icon stays until then rather than an empty box appearing: a row that
 * changes height when its picture arrives makes the list jump under whoever is
 * reading it.
 */
function attachThumbnail (li, node) {
  const cid = index.get(node.path)?.cid

  if (cid == null) return

  li.addEventListener('shown', async () => {
    const url = await thumbnails.urlFor(node.path, cid, storage)

    if (url == null) return

    const img = document.createElement('img')

    img.className = 'thumb'
    img.src = url
    img.alt = ''
    img.loading = 'lazy'

    let peek = null

    // A tap is unambiguous; a hover has to wait to be sure it was meant.
    img.addEventListener('click', event => {
      event.stopPropagation()
      showPreviewOf(node.path)
    })

    img.addEventListener('pointerenter', event => {
      if (event.pointerType !== 'mouse') return

      peek = setTimeout(() => showPreviewOf(node.path), 400)
    })

    const stop = () => {
      clearTimeout(peek)
      peek = null
    }

    img.addEventListener('pointerleave', stop)
    img.addEventListener('pointercancel', stop)

    li.querySelector('svg')?.replaceWith(img)
  }, { once: true })

  whenVisible.observe(li)
}

/**
 * Something to tap on a video row.
 *
 * Deliberately not a poster frame: reading and decoding every video in a folder
 * to draw a list is how an app becomes the reason a phone gets warm. The mark
 * costs nothing and says the same thing - there is something to open here.
 */
function attachPlayMark (li, node, glyph = '\u25B6') {
  if (index.get(node.path)?.cid == null) return

  const mark = document.createElement('button')

  mark.type = 'button'
  mark.className = 'thumb play-mark'
  mark.textContent = glyph
  mark.title = node.name
  mark.addEventListener('click', event => {
    event.stopPropagation()
    showPreviewOf(node.path)
  })

  li.querySelector('svg')?.replaceWith(mark)
}

function fileRow (node) {
  const li = document.createElement('li')
  const name = document.createElement('span')
  const size = document.createElement('span')
  const remove = document.createElement('button')

  li.className = 'file'
  li.insertAdjacentHTML('afterbegin', fileIcon())

  if (looksLikeImage(node.path)) attachThumbnail(li, node)
  // A video has no thumbnail without decoding a frame, which is a lot of work
  // for a list. It gets a mark that says "this opens" instead - without it a
  // video is a row of text with no way into the viewer at all.
  if (looksLikeVideo(node.path)) attachPlayMark(li, node)
  // The same reasoning, and sound has even less to draw: a recording has no
  // frame to decode at all. Without the mark an mp3 is a row of text with no
  // way into the viewer - which is how it was until somebody tapped one and
  // nothing happened.
  if (looksLikeAudio(node.path)) attachPlayMark(li, node, '\u266A')
  name.className = 'name'
  name.textContent = node.name
  size.className = 'size'
  size.textContent = t('files.size', { bytes: node.size ?? 0 })
  remove.type = 'button'
  remove.textContent = t('files.remove')
  remove.addEventListener('click', async () => {
    await storage.remove(node.path)
    index.remove(node.path)
    await pass()
  })

  li.append(name, size, remove)
  return li
}

function folderRow (node) {
  const li = document.createElement('li')
  const head = document.createElement('button')
  const shut = collapsed.has(node.path)

  li.className = 'folder'
  head.type = 'button'
  head.className = 'folder-head'
  head.setAttribute('aria-expanded', String(!shut))
  // The chevron says open or shut; the folder mark says what kind of thing this
  // is. Two different questions, so two different marks rather than one glyph
  // doing both jobs badly.
  // Built, not templated. `node.name` comes from the index, and the index is
  // the shared document - a peer's text, never markup. The icon is ours and
  // stays an HTML string; the name goes in through `textContent`, the same way
  // a file row's always has (see `row()` above) and the inbox's does.
  const chev = document.createElement('span')

  chev.className = 'chev'
  chev.textContent = shut ? '▸' : '▾'

  const label = document.createElement('span')

  label.textContent = node.name
  head.replaceChildren(chev)
  head.insertAdjacentHTML('beforeend', folderIcon())
  head.append(label)
  head.addEventListener('click', () => {
    // Toggling is a view, not a change: no reconciliation, no network.
    if (shut) collapsed.delete(node.path)
    else collapsed.add(node.path)
    render()
  })

  li.append(head)

  if (!shut) {
    li.append(list(node.children))
  }

  return li
}

function list (nodes) {
  const ul = document.createElement('ul')

  ul.className = 'files'
  ul.append(...nodes.map(node => node.kind === 'folder' ? folderRow(node) : fileRow(node)))

  return ul
}

async function render () {
  const entries = index.paths().sort().map(path => ({ path, size: index.get(path)?.size }))

  filesEl.replaceChildren(...list(tree(entries)).childNodes)
  emptyEl.hidden = entries.length > 0

  // Everything the list no longer holds. A blob stays alive until it is
  // revoked, whether or not anything still points at it.
  thumbnails.keepOnly(index.paths().map(path => index.get(path)?.cid).filter(Boolean))
}

/**
 * Both halves of a connection end here, whichever side dialled.
 *
 * @param {string} peerId who is on the other end. Keyed by it so a reconnection
 *   replaces that peer's provider rather than accumulating one per attempt.
 */
/**
 * For a stream this device opened: the negotiated protocol is on the stream.
 *
 * Three call sites would have to remember to pass it and one of them
 * eventually would not - which is how this file and the harness drifted twice
 * before.
 */
function attachDialled (stream, peerId) {
  return attach(stream, peerId, stream.protocol ?? SYNC_PROTOCOL)
}

function attach (stream, peerId, protocol = SYNC_PROTOCOL) {
  // **Admitted for this session, whether or not the box was ticked.**
  //
  // `admitted.remembered()` only knows the peers somebody chose to keep. A
  // one-time yes is just as much a yes, and the guard in `peer.js` has to hear
  // about it - otherwise the direct connection to somebody who was let in a
  // moment ago gets closed as a stranger's.
  letIn.add(String(peerId))

  // Which protocol was negotiated decides whether a message carries its own
  // length. Both halves come from one place so they cannot disagree.
  const codec = codecFor(protocol, SYNC_PROTOCOL_FRAMED)
  const send = message => stream.send(codec.encode(message))

  // Its own binding, read by its own loop below. Reading the shared one was
  // how a second peer took over the first one's messages.
  const provider = new Provider(doc, send)

  // The channel is kept beside the provider, not only inside it. A folder
  // switch replaces the provider - it has to, the document underneath is a new
  // one - and the stream it talks over is the same stream. Without this the
  // only way to rebuild would be to drop the connection and hand somebody a QR
  // code again.
  peers.add(peerId, provider, send)
  syncing.add(peerId)

  // **Both sides ask, and that is the whole of this fix.**
  //
  // Only the dialling side used to. `sync-request` carries a state vector and
  // is answered with what the *sender* is missing - so one request moves a
  // folder in one direction, and the side that was asked never learned what the
  // asker already had.
  //
  // It looked like it worked, because a file written after the two met travels
  // on the document's own change event. What never arrived was everything from
  // before: somebody let a device in and watched an empty folder stay empty.
  //
  // Here rather than at the call sites, because every one of them wants it and
  // the two that did not were the bug.
  provider.requestSync()

  sayHowConnected()

  // Both sides pass through here, which is why it belongs here rather than in
  // either handler. The scanning side closes its own box the moment it scans;
  // the *answering* side has no such moment - it puts its reply on screen and
  // then nothing happens to it, because the connection is established by the
  // other device dialling in. Its code sat there after the two were already
  // syncing, which reads as a handshake that did not finish.
  //
  // Closing a dialog that is not open is a no-op, so the scanning side is
  // unaffected. The `close` listener above stops the waiting music, which is
  // the other thing that should end here.
  inviteBox.close()

  ;(async () => {
    for await (const data of stream) {
      // Several messages may share one chunk, and one may span several. Under
      // 1.0.0 this yields exactly the one message a chunk was assumed to be;
      // under 1.1.0 it is the length prefix that makes the difference.
      for (const message of codec.decode(data.subarray?.() ?? data)) {
        // The application's own message, on the sync stream. The provider's
        // switch has no default, so an unknown type would be dropped in
        // silence - which is why it is taken out here rather than added there:
        // the CRDT has no opinion about folders.
        if (message.type === 'folder-switch') {
          toldAboutSwitch(peerId, message)
          continue
        }

        // The other side said no. Reported as an answer rather than as the
        // disconnection that follows it, which is the only thing this used to
        // look like.
        // Somebody wants a file we have. Answered over this same stream - the
        // one path measured to cross a circuit - and in bulk, because a file
        // is the payload `sendBulk` exists for. The read is our own
        // blockstore; a short deadline so a file we cannot read ourselves
        // becomes a "not here" rather than a silence on their side.
        if (asked(message) != null) {
          answer(message, cid => content.get(cid, { signal: AbortSignal.timeout(10_000) }).catch(() => null))
            .then(reply => reply != null && sendBulk(stream, codec.encode(reply)))
            .catch(report)
          continue
        }

        // The answer to something we asked. `settle` verifies it against the
        // address before anybody gets to see the bytes.
        if (message?.type === FILE_GIVE || message?.type === FILE_NONE) {
          asks.settle(message, bytes => content.add(bytes))
          continue
        }

        // Somebody who is not syncing with us. Read through the shared
        // function rather than trusted: everything in it is a stranger's
        // input, arriving on a stream anyone who reaches us may open.
        if (message.type === INBOX_MESSAGE) {
          const said = received(message, peerId)

          if (said != null) takeIn(said)
          continue
        }

        if (message.type === 'sync-refused') {
          setState(t('peers.refused', { id: shortId(peerId) }), 'idle')
          letGo.add(peerId)
          syncing.delete(peerId)
          peers.drop(peerId)
          return
        }

        provider.receive(message)
        // A remote change is a reason to look at storage again.
        pass()
      }
    }
  })()
    .catch(report)
    .finally(() => {
      // Only this peer's, and only if it is still the current one - a
      // reconnection may have put a newer provider under the same key while
      // this loop was ending.
      syncing.delete(peerId)
      syncing.delete(peerId)
      peers.dropIfCurrent(peerId, provider)

      // The others are still there; saying "gone" while two peers remain would
      // be describing this stream rather than the state of the folder. And a
      // peer this device let go of on purpose has already been explained -
      // repeating it as an ending replaces the reason with the effect.
      if (!connected() && !letGo.delete(peerId)) setState(t('link.gone'), 'idle')
    })

  return provider
}

async function start () {
  const opened = await openStorage({ folderKey, privateName })

  storage = opened.store
  showFolder(opened)
  // Both halves of what `createPeer` is about to decide, so the interface can
  // say which of the three situations somebody is actually in.
  relayAtStart = readRelayOptIn(localStore, RELAY_OPT_IN_KEY) &&
    startupRelays(localStore, RELAY_ADDRESSES_KEY).length > 0

  peer = await createPeer({
    // **The same identity as last time.** Every start used to make a new key
    // pair, so this device's peer id changed on every reload, the other one saw
    // somebody it had never met, and the admission dialog asked again. Pairing
    // was something people redid rather than something they had.
    // Nothing passed for the one-off share, so libp2p makes its own and
    // nothing is written down. `keyFor` would store one, which is the whole
    // difference between the two.
    ...(oneOff ? {} : { privateKey: await keyFor(localStore, shareId) }),

    // Read here and nowhere else. `relayOptIn` decides the bootstrap list,
    // whether a `/p2p-circuit` is announced, and what the gater refuses - all
    // of them fixed when the node is created, so the choice takes effect at the
    // next start rather than at once.
    //
    // Nothing writes this key yet. `<qr-intro>` grows the checkbox that would,
    // but it wants a `relay.check` and only the app knows its addresses -
    // ablage ships none. This is the half of the seam that does not need one:
    // without it, a choice made later would reach the interface and stop there.
    relayOptIn: readRelayOptIn(localStore, RELAY_OPT_IN_KEY),

    // Without these the choice does nothing. `relayBootstrapList` needs both an
    // opt-in *and* an address, and with an empty list `peerDiscovery` is `[]` -
    // no bootstrap, no pubsub discovery. The app then connected to a relay
    // during the introduction's check and heard nobody for ever, which is what
    // "connected, and no peers anywhere" turned out to mean.
    relayBootstrapAddrs: startupRelays(localStore, RELAY_ADDRESSES_KEY),

    // Both halves of "does this peer have a relationship with us": the ones
    // somebody chose to keep, and the ones let in since this page loaded.
    admitted: id => letIn.has(String(id)) || admitted.remembered(String(id)),
    onSyncStream: (stream, peerId, address, protocol) => {
      // `peer.arrivedByScan`, not the address. A peer that hole-punched out of
      // the relay has a `/webrtc/p2p/<id>` address with no circuit in it -
      // character for character what a scan produces - and reading consent off
      // that let strangers in without a question.
      if (decide({ scanned: peer.arrivedByScan(peerId), peerId, admitted }) === 'admit') {
        attach(stream, peerId, protocol)
        return
      }

      askToAdmit(stream, peerId, protocol)
    }
  })
  // **The one place the share's answer is applied.** `overCircuits` is
  // `runOnLimitedConnections` on bitswap, and #72 called it unsafe because the
  // flag is node-wide. True about the flag; in this app the node is per share
  // (`blockstore-scope.test.js`), so node-wide *is* share-wide.
  content = await createContent(peer.node, { overCircuits: mayBeFetched.get() })
  // **#72, in the app.** bitswap first; when it fails - and on a relayed
  // connection it always does, ipfs/helia#1124 - each peer we are syncing
  // with is asked over the sync stream, in turn, until one hands over bytes
  // that hash to the address. `reconcile` is given this and never learns the
  // difference.
  fetching = withPeerFallback(content, {
    askAll: cid => askEach(cid, [...syncing].map(id => ({ id, send: peers.get(id)?.send ?? (() => { throw new Error('not connected') }) })), asks)
  })

  // The index changing is the other trigger - a local write is the first.
  index.observe(() => render())

  // The node is up, so the two controls that need it become pressable. Before
  // this line they are not, and that is the point: they call `peer` directly.
  inviteButton.disabled = false
  scanButton.disabled = false
  pickEl.disabled = false

  // Only once the node exists - before that there is no address to show.
  showMyPeer()
  myPeerEl.hidden = false

  // The reservation arrives after the connection does, so this is told rather
  // than asked - `self:peer:update` is libp2p's own event for it.
  //
  // The wake lock follows it for the same reason the line does: a reservation
  // is the moment this device becomes callable, and being callable is one of
  // the three things worth keeping a screen on for. Without this the lock
  // would wait for the next tick of something else.
  peer.watchOwnAddresses(() => {
    showReachable()
    syncWakeLock()
  })

  // A reply that will not connect. The answering device kept showing it, and the
  // status line kept saying to show it, after the device it was for had gone.
  // Taken down only while it is the reply on screen, and said only when nothing
  // else is connected - a failure here is not news to somebody already syncing.
  peer.onAnswerFailed(error => {
    if (inviteBox.open && scanReplyButton.hidden) inviteBox.close()
    if (!connected()) report(error)
  })

  /**
   * If the relay we started with turns out to be dead, look for another.
   *
   * **This is the day the baked address cost.** It pointed at a name whose
   * route had been withdrawn - DNS resolved, TCP answered, TLS never
   * completed - so it looked alive right up to the handshake. Every start
   * dialled it, every start failed, and nothing ever tried anything else,
   * because the discovery channel was only ever consulted from the
   * introduction's check, which somebody has to open by hand.
   *
   * No restart needed: a bootstrap list is a convenience for the first dial,
   * and the `/p2p-circuit` listen address is already there whenever a relay was
   * asked for at all. So this dials, and the interface says what came of it.
   *
   * Only with a relay asked for. Without one this makes no call, which is the
   * promise in `AGENTS.md`.
   */
  if (readRelayOptIn(localStore, RELAY_OPT_IN_KEY)) {
    /** What the search last reported; null once the line has nothing more to say. */
    let searched = null
    /** The words the search put on the line, so a reservation replaces only those. */
    let said = null

    const saySearch = ({ ours = true } = {}) => {
      if (searched == null) return
      // A reservation is not news to somebody mid-pairing. Once the line says
      // something else, it is no longer the search's to change.
      if (!ours && stateEl.textContent !== said) return

      const { key, kind } = searchLine(searched, peer.relayAddresses().length > 0)

      said = t(key)
      setState(said, kind)

      // Said once. After that the line belongs to everything else again.
      if (key === 'relay.reachable') searched = null
    }

    // The reservation is told, not asked - the same event `showReachable` uses.
    peer.watchOwnAddresses(() => saySearch({ ours: false }))

    findARelay({
      relayAddresses: () => peer.relayAddresses().length,
      find: () => findReachableRelays({
        baked: bakedRelayAddresses(),
        probe: probeRelays(),
        discover: discoverRelays
      }),
      dial: address => {
        peer.noteRelays([address])
        return peer.node.dial(multiaddr(address), { signal: AbortSignal.timeout(20_000) })
      },
      remember: addresses => rememberRelays(localStore, RELAY_ADDRESSES_KEY, addresses),
      // Every state, `found` included - it was the one left out, and the line
      // said "looking" from then on.
      report: state => {
        searched = state
        saySearch()
      }
    }).catch(() => {})
  }

  peer.watchPeers(found => {
    showPeers(found)
    // A hole punch arrives as a second connection to a peer already known,
    // which is the moment the line below stops being wrong.
    sayHowConnected({ onlyIfOurs: true })
  })

  // Redrawn as they type, from the list already held - a filter that waited for
  // the next discovery event would feel broken for five seconds at a time.
  peerFilterEl.addEventListener('input', () => showPeers(known))

  // The one thing a test cannot arrange: twelve devices on a relay. Everything
  // else about the list is the app's own code, and this hands it a cast.
  window.__showPeersForTest = showPeers
  showPeers([])


  networkEl.hidden = false
  networkEl.probe?.()

  await pass()
}

// ---- language --------------------------------------------------------------

/**
 * Put the whole page in one language.
 *
 * The elements are handed their tables rather than reaching for a locale
 * themselves: `strings` is the seam the library offers, and a library that read
 * a global would be a library with an opinion about how an app stores one.
 */
function applyLocale (next) {
  setLocale(next)

  const strings = elementStrings()
  codeEl.strings = strings.invite
  scannerEl.strings = strings.scanner
  networkEl.strings = strings.status
  introEl.strings = strings.intro

  donate.redraw()

  document.documentElement.lang = locale()
  // `aria-pressed` rather than a class, because that is what a screen reader
  // reads out; the dimming in the stylesheet follows from it.
  for (const buttons of [localeButtons, introLocaleButtons]) {
    for (const [code, button] of Object.entries(buttons)) {
      button.setAttribute('aria-pressed', String(code === locale()))
    }
  }
  // The dialog carries its own pair because the header is behind the overlay
  // while it is open. Written from here rather than by listening to the header,
  // so neither select is the master and there is no loop to break.
  translateDocument()

  // The button names where it goes, not where it is: a control labelled with
  // its current state reads as a claim rather than an offer.
  for (const button of [viewModeEl, introViewEl]) {
    button.textContent = isSimple() ? t('view.technical') : t('view.simple')
    button.title = isSimple() ? t('view.switchToTechnical') : t('view.switchToSimple')
    button.setAttribute('aria-pressed', String(!isSimple()))
  }

  // Written from JavaScript rather than marked in the markup, so `data-i18n`
  // never reaches them.
  showFolder()
  showMyPeer()
  showReachable()
  showShares()

  // Rows carry their own text and are not repainted by anything else.
  render()
}

for (const buttons of [localeButtons, introLocaleButtons]) {
  for (const [code, button] of Object.entries(buttons)) {
    button.addEventListener('click', () => applyLocale(code))
  }
}

// ---- how much detail -------------------------------------------------------

/**
 * One control for two things: what this page shows, and whether the library's
 * introduction carries its own caveats. Two switches for the same question
 * would be one too many.
 */
function applyView (next) {
  applyViewMode(next)
  introEl.technical = !isSimple()
}

// A toggle takes no value from its event - it flips whatever is current.
const viewChanged = () => {
  applyView(!isSimple())
  // The button's own label is one of the app's words, so the pass that writes
  // the language writes it too. A second code path for it would drift.
  applyLocale(locale())
}

viewModeEl.addEventListener('click', viewChanged)
introViewEl.addEventListener('click', viewChanged)

markEl.innerHTML = mark()

// This page as a code, for carrying it to a device that has not got it yet. The
// drawing happens when it is asked for - `page-qr.js` says why the pairing
// halves of the fragment are taken out of it first.
const pageQrButton = $('page-qr-button')

/**
 * Four ways to support this, in the footer.
 *
 * Wired here with the rest of the page rather than inside its own module
 * because the dialog's contents are written from JavaScript and therefore
 * invisible to `data-i18n` - `applyLocale` has to be able to reach it, which
 * is what `redraw` is for.
 */
const donate = startDonate({
  button: $('donate-open'),
  box: $('donate'),
  list: $('donate-list'),
  close: $('donate-close')
})

pageQrButton.innerHTML = qrGlyph()
startPageQr({
  button: pageQrButton,
  box: $('page-qr-box'),
  code: $('page-qr-code'),
  address: $('page-qr-url')
})

// ---- the introduction ------------------------------------------------------

/**
 * The second way in, offered in the introduction as a choice.
 *
 * The element owns the checkbox, the wording and the remembering; what it does
 * not own is where the addresses come from or how to ping one, which is why
 * `check` is ours. It writes the answer under our key, and `createPeer` reads
 * that same key at the next start - which is the whole seam.
 *
 * `peer` is read when `check` runs rather than captured now: the introduction
 * can be open before the node exists, and the check only happens if somebody
 * ticks the box.
 */
/**
 * What the relay check is doing, while it does it.
 *
 * Three stages, and on a phone they take seconds: probe the addresses this
 * build ships with, ask Aleph for more, probe those. Saying which one is
 * running is the difference between a wait and a hang - and the way out is
 * disabled meanwhile, because closing the introduction mid-check lands
 * somebody on a card that says a relay will be used *next* time, having just
 * watched it look for one.
 */
function checking (stage) {
  const running = stage != null

  $('intro-progress').hidden = !running
  $('intro-start').disabled = running

  if (running) $('intro-progress-text').textContent = t(`intro.checking.${stage}`)
}

introEl.relay = {
  storageKey: RELAY_OPT_IN_KEY,
  check: () => {
    checking('baked')

    // The gate is shut on a node that started without a relay, and it would
    // refuse this very check - which is what made a live relay report itself as
    // silent. Opened for the probe; using one still waits for the next start.
    peer?.allowRelayDials(true)

    const probe = probeRelays()
    let asked = false

    return findReachableRelays({
      baked: bakedRelayAddresses(),
      // Which stage this is depends on whether Aleph has been asked yet -
      // `findReachableRelays` probes the baked list first and only reaches for
      // more if none of them answered.
      probe: addresses => {
        checking(asked ? 'probing' : 'baked')
        return probe(addresses)
      },
      discover: () => {
        asked = true
        checking('asking')
        return discoverRelays()
      }
    }).then(found => {
      // Kept, because the next start needs an address and this one answered a
      // probe from this device. Discovery can take a while and the baked list
      // ages; a relay that replied a minute ago is the better first guess.
      rememberRelays(localStore, RELAY_ADDRESSES_KEY, found.addresses)
      return found
    }).finally(() => checking(null))
  }
}

// A choice made now takes effect at the next start: the bootstrap list, the
// `/p2p-circuit` announcement and the gater are all fixed when the node is
// created. Said out loud rather than left for somebody to notice that ticking
// the box changed nothing today.
/**
 * Which story the introduction tells.
 *
 * Somebody who has just asked to be reached without a code should not then read
 * about holding one up to a camera. The paragraph follows the box, and so does
 * the pairing block behind the dialog - the introduction and the card underneath
 * would otherwise disagree about how this works.
 */
function tellHow (viaRelay) {
  $('intro-how-code').hidden = viaRelay
  $('intro-how-relay').hidden = !viaRelay

  // The technical half needs the same either-or, and did not have it: with a
  // relay on it went on explaining what a scanned code carries and which
  // encrypter a QR connection uses, neither of which is the connection about to
  // be made.
  for (const el of document.querySelectorAll('.how-code')) el.hidden = viaRelay
  for (const el of document.querySelectorAll('.how-relay')) el.hidden = !viaRelay

  // And the first sentence on the page. "Nothing in between" is the whole
  // promise of the QR path, and a relay is something in between - said in the
  // opening line, an untrue claim makes everything after it worth less.
  $('lede-code').hidden = viaRelay
  $('lede-relay').hidden = !viaRelay

  // And the card behind the dialog, so the two never describe different apps.
  // One world or the other: with a relay a code is not how anybody gets in, and
  // without one an empty device list is furniture for somebody who never asked
  // to be found.
  byCodeEl.hidden = viaRelay
  byRelayEl.hidden = !viaRelay
}

tellHow(readRelayOptIn(localStore, RELAY_OPT_IN_KEY))

introEl.addEventListener('relay-opt-in', event => {
  tellHow(event.detail.optIn)
  setState(t(event.detail.optIn ? 'relay.onNextStart' : 'relay.off'), 'idle')
})

const introPolicy = createIntroPolicy({ storageKey: 'ablage.introSeen' })

/**
 * The way to say "I have read this".
 *
 * Closed through the element's own `close`, so the "do not show again" box is
 * read the same way it is when the × is used. A second path that forgot to
 * check it would remember nothing, and nobody would find out until the dialog
 * came back.
 */
$('intro-start').addEventListener('click', () => introEl.close())

introEl.addEventListener('close', event => {
  if (event.detail.remember) introPolicy.remember()
})

// ---- which folder ----------------------------------------------------------

let unwatch = null
// The folder line carries its own text and is not repainted by anything else,
// so a language change has to be told - the same shape as the copy button in
// libp2p-webrtc-qr's demo, and the same trap.
let folderState = { kind: 'private', pending: null }

/**
 * Say which folder this is, and offer a real one where that is possible.
 *
 * Three states, and the middle one is the reason this is not a single button:
 * a handle restored from a previous visit is remembered but its **permission is
 * not**, and asking for it again needs a user gesture. A page that demanded it
 * on load would be asking before it had said why.
 */
function showFolder (state = folderState) {
  const { kind, handle, pending } = state

  folderState = state
  unwatch?.()
  unwatch = null

  // What this browser can do at all, before the control that does it.
  folderNoteEl.textContent = canPickFolder() ? t('folder.grant') : t('folder.noPicker')

  if (kind === 'picked') {
    // Named for what it is rather than for what the app is doing with it:
    // "Syncing Documents" says nothing about whose Documents, or where.
    folderEl.textContent = t('folder.onDisk', { name: handle.name })
    folderEl.dataset.place = 'disk'
    folderDetailEl.textContent = t('folder.onDiskDetail')
    pickButton.textContent = t('folder.another')

    // Only a picked folder can change behind the app's back. Nothing outside it
    // can write to the origin's private one.
    unwatch = watchFolder(handle, () => pass())
    return
  }

  folderEl.textContent = pending != null
    ? t('folder.remembered', { name: pending.name })
    : t('folder.inBrowser')
  folderEl.dataset.place = 'browser'
  folderDetailEl.textContent = t('folder.inBrowserDetail')

  pickButton.textContent = pending != null ? t('folder.resume', { name: pending.name }) : t('folder.choose')
  pickButton.dataset.resume = pending != null ? 'yes' : ''
}

pickButton.hidden = !canPickFolder()

/**
 * Start again, describing the folder this device is now working in.
 *
 * The index describes *a* folder. After a switch it describes the wrong one,
 * and the reconciler acts on it: every entry it holds is missing from the new
 * folder, so it fetches the bytes by address and **writes them there**. A
 * folder chosen because it was empty does not stay empty - measured, not
 * feared: switching to a fresh directory copied the previous folder's file into
 * it.
 *
 * A fresh document rather than emptying this one. `index.remove` writes a
 * tombstone, which is right for a deleted file and catastrophic here: with a
 * peer attached, emptying the index would send a deletion for every path and
 * the other device would act on it. The bug being fixed would become a worse
 * one pointed at somebody else's disk.
 *
 * The baseline goes too. What this device last agreed about `notes/todo.md`
 * says nothing once that path means a different file.
 */
function startFreshIndex () {
  doc = new Y.Doc()
  index = fileIndex(doc)
  index.observe(() => render())
  base.clear()
}

/**
 * Ask once, and record it per peer.
 *
 * @param {string} name the folder being switched to
 * @returns {Promise<boolean>} whether the connected peers may be sent it
 */
function askAboutSharing (name) {
  return new Promise(resolve => {
    $('share-ask-body').textContent = t('share.askBody', { count: peers.size, name })

    const answer = allowed => {
      shareAskEl.close()
      // Recorded against the peers connected *at the moment of the question*.
      // One that joins afterwards is a device nobody was asked about, and
      // inheriting this answer is exactly what per-peer storage prevents.
      // `ids()`, not `keys()`. The peer map became a `peerSet` in #19 and this
      // call was left behind - it threw inside the click, so the promise never
      // settled and the whole switch stopped at the question. Nothing noticed,
      // because no test had ever driven §2 from one interface to the other.
      shared.set(peers.ids(), allowed)
      resolve(allowed)
    }

    $('share-yes').onclick = () => answer(true)
    $('share-no').onclick = () => answer(false)
    shareAskEl.showModal()
  })
}

/**
 * Tell the peers, then start again on the new folder.
 *
 * The message goes first and on the *old* providers, because they are the ones
 * still holding the document the other side is synced against. A moment later
 * they are replaced: a provider built on the old document would go on
 * describing a folder this device no longer has, which is what happens today
 * when nothing is sent at all - measured, the peer keeps the old listing for
 * ever and nobody tells it why.
 */
function announceSwitch (name, id) {
  const tell = shared.allowed(peers.ids())

  // `startFreshIndex` between the two, because `rebuild` below has to build on
  // the *new* document and the message has to leave over the old one.
  const message = { type: 'folder-switch', id, name }

  peers.switchFolder({
    tell,
    message,
    // Between the message and the rebuild: sent from the document the peer is
    // synced against, rebuilt on the one that replaces it.
    beforeRebuild: startFreshIndex,
    rebuild: send => {
      const provider = new Provider(doc, send)

      provider.requestSync()
      return provider
    }
  })
}

/**
 * Somebody reached this device without scanning anything.
 *
 * The stream is already open - that is how this dialog can say who is asking -
 * but nothing is attached, so nothing they send reaches the document and
 * nothing is written to disk. A refusal closes the stream, which is the only
 * way the other side learns the answer at all.
 *
 * @param {string} protocol the one negotiated for this stream, as `attach` takes it
 */
function askToAdmit (stream, peerId, protocol) {
  $('admit-who').textContent = peerId
  $('admit-remember').checked = false

  const answer = admit => {
    admitEl.close()

    if (!admit) {
      // Said, then closed. A stream that simply ends looks exactly like a
      // connection that dropped, and the device on the other end is left
      // waiting for an answer it already got.
      //
      // Written through the same codec as every other message on this stream.
      // It used to be written raw, so on a framed stream it was one message
      // without a length: the asking side could not read it, and went on
      // saying it was connected.
      try {
        stream.send(codecFor(protocol, SYNC_PROTOCOL_FRAMED).encode({ type: 'sync-refused' }))
      } catch {
        // Already gone. Then the close below is redundant and harmless.
      }

      // Closed straight away. There was a delay here, on the theory that a
      // refusal would race its own close - and the control says otherwise:
      // closing immediately, the message still arrived three times out of
      // three, because `close()` flushes what is written before it ends the
      // stream. A pause with no reason behind it is a pause somebody has to
      // work out later.
      stream.close?.().catch?.(() => {})
      setState(t('admit.refused'), 'idle')
      return
    }

    if ($('admit-remember').checked) admitted.remember(peerId)

    attach(stream, peerId, protocol)
    setState(t('admit.admitted'), 'connected')
  }

  $('admit-yes').onclick = () => answer(true)
  $('admit-no').onclick = () => answer(false)
  admitEl.showModal()
}

/**
 * Somebody on the other end is now working in a different folder.
 *
 * Two answers of the four the issue names. "Follow it here" and "keep mine" are
 * the ends of the range; using a folder you already have, and taking the
 * contents once without syncing, are refinements between them and are not built
 * - which the dialog says rather than leaving somebody to guess why their case
 * is missing.
 */
/**
 * Start again on nothing and ask them for everything.
 *
 * The fresh document is what stops the old folder's entries being merged with
 * theirs - the union of two folders is the "merged view" §1 forbids. Shared by
 * three of the four answers, which differ in *where* the files land and in
 * whether anything arrives after the first exchange.
 */
function followPeer (peerId) {
  startFreshIndex()

  return peers.follow(peerId, send => {
    const provider = new Provider(doc, send)

    provider.requestSync()
    return provider
  })
}

/**
 * Put a stranger's message on screen.
 *
 * Newest first, and it never interrupts - see the card's own note in
 * `index.html` for why this is not a dialog.
 *
 * Every field goes in through `textContent`. The text is a stranger's, and
 * `innerHTML` here would be an invitation: not a decision anybody should have
 * to remember, so the DOM is built rather than a string.
 */
/**
 * Remember it, then show it - in that order, so a page that dies between the
 * two has the message and not only the drawing of it.
 */
function takeIn (said) {
  kept.add(said)
  showMessage(said)
}

/**
 * What was here before this page loaded.
 *
 * Oldest first on purpose: `showMessage` prepends, so walking the newest-first
 * list backwards ends with the newest on top - the order somebody left it in.
 */
/**
 * Empty it - on disk first, then on screen, in that order for the same
 * reason `takeIn` keeps before it draws: a page that dies between the two
 * should not come back with messages the person had already dismissed.
 */
function clearInbox () {
  kept.clear()
  inboxListEl.replaceChildren()
  inboxEl.hidden = true
}

function restoreInbox () {
  for (const said of kept.all().reverse()) showMessage(said)
}

function showMessage (said) {
  const item = document.createElement('li')

  const who = document.createElement('p')

  who.className = 'inbox-who'
  // A name is optional, so this falls back to the one thing that is always
  // there. The peer id is shortened the way it is everywhere else.
  who.textContent = said.name === ''
    ? t('inbox.anonymous', { id: shortId(said.from) })
    : t('inbox.from', { name: said.name, id: shortId(said.from) })

  const body = document.createElement('p')

  body.className = 'inbox-text'
  body.textContent = said.text

  item.append(who, body)
  inboxListEl.prepend(item)
  inboxEl.hidden = false
}

function toldAboutSwitch (peerId, message) {
  switchToldBodyEl.textContent = t('switched.body', { name: message.name })
  $('switch-select').hidden = !canPickFolder()

  const close = () => switchToldEl.close()

  $('switch-keep').onclick = () => {
    close()
    // Their folder is not this one. Stop describing this folder to them, keep
    // the connection: a dropped connection would read as a fault rather than
    // as an answer.
    letGo.add(peerId)
    syncing.delete(peerId)
    peers.drop(peerId)
    setState(t('switched.kept'), 'idle')
  }

  $('switch-follow').onclick = () => {
    close()
    followPeer(peerId)
    setState(t('switched.followed', { name: message.name }), 'waiting')
  }

  /**
   * The same, into a folder of this person's choosing.
   *
   * Their `xyz` is a name, not a place - and on this device it may already
   * exist somewhere else entirely, which is the whole reason this answer is one
   * of the four. The picker must be opened from the click that asked for it:
   * doing the storage work first would spend the gesture.
   */
  $('switch-select').onclick = async () => {
    close()

    try {
      const handle = await pickFolder(folderKey)

      storage = (await openStorage({ folderKey, privateName })).store
      folder = { id: (await folderIdentity(storage)).id, name: handle.name }

      followPeer(peerId)
      showFolder({ kind: 'picked', handle })
      setState(t('switched.selected', { name: handle.name }), 'waiting')
      await pass()
    } catch (error) {
      if (error?.name !== 'AbortError') report(error)
    }
  }

  /**
   * Take what is there now, and nothing after it.
   *
   * "Once" needs a moment to mean, and this is the honest one: the first
   * exchange is what they have, so when the reconciler has finished acting on
   * it, the copying is done. Waiting for anything later would be waiting for
   * ongoing sync, which is the answer this is not.
   */
  $('switch-once').onclick = async () => {
    close()
    followPeer(peerId)
    setState(t('switched.taking'), 'waiting')

    // Their state vector comes back as one response, and `pass()` is queued
    // behind whatever the read loop started - so waiting for it is waiting for
    // that response to have been acted on.
    await new Promise(resolve => setTimeout(resolve, 1500))
    await pass()

    const count = index.paths().length

    // Dropped, not disconnected: the copying is finished, the acquaintance is
    // not. `drop` leaves the connection and stops describing this folder.
    letGo.add(peerId)
    syncing.delete(peerId)
    peers.drop(peerId)
    setState(t('switched.took', { count }), 'idle')
  }

  switchToldEl.showModal()
}

pickButton.addEventListener('click', async () => {
  try {
    // Both paths need the gesture this handler is: picking opens a dialog, and
    // re-granting permission on a remembered handle does too.
    const restored = pickButton.dataset.resume === 'yes' ? (await openStorage()).pending : null
    const handle = restored != null && await askForFolder(restored) ? restored : await pickFolder(folderKey)

    // Asked before anything changes, so "keep it to this device" leaves the
    // folder as it was rather than half-switched.
    const share = connected() ? await askAboutSharing(handle.name) : false

    storage = (await openStorage()).store
    const identity = await folderIdentity(storage)

    folder = { id: identity.id, name: handle.name }

    if (connected()) {
      announceSwitch(handle.name, identity.id)
      if (!share) setState(t('share.stopped'), 'idle')
    } else {
      startFreshIndex()
    }

    showFolder({ kind: 'picked', handle })
    await pass()
  } catch (error) {
    // The picker throws AbortError when somebody closes it, which is an answer
    // rather than a failure.
    if (error?.name !== 'AbortError') report(error)
  }
})

$('call').addEventListener('click', () => callDirectly(callAddressEl.value))

callAddressEl.addEventListener('keydown', event => {
  // Enter, because a field with a button beside it is a field somebody will
  // press Enter in.
  if (event.key === 'Enter') callDirectly(callAddressEl.value)
})

// ---- adding files ----------------------------------------------------------

/**
 * Resolves when the parts a dropped file needs are there.
 *
 * `start()` opens storage first and builds the node after it, so there is a
 * window where a file can be written and then handed to a reconciler with no
 * `content` to address it with. Adding an encrypter and a muxer widened that
 * window enough for CI to land in it, and the file simply never appeared -
 * `report()` put the error in the state line, where nobody adding a file is
 * looking.
 */
let ready = null

async function addFiles (fileList) {
  // Awaited rather than refused: somebody who dropped a file meant it, and the
  // wait is the app starting, not a fault.
  await ready

  for (const file of fileList) {
    // `webkitRelativePath` is what a chosen *folder* fills in - without it a
    // whole directory would arrive as a heap of files at the top level, and the
    // nesting the index was built for would never occur.
    await storage.write(file.webkitRelativePath || file.name, new Uint8Array(await file.arrayBuffer()))
  }

  await pass()
}

pickEl.addEventListener('change', () => addFiles(pickEl.files))
dropEl.addEventListener('click', () => pickEl.click())

for (const type of ['dragenter', 'dragover']) {
  dropEl.addEventListener(type, event => {
    event.preventDefault()
    dropEl.classList.add('is-over')
  })
}

for (const type of ['dragleave', 'drop']) {
  dropEl.addEventListener(type, event => {
    event.preventDefault()
    dropEl.classList.remove('is-over')
  })
}

/**
 * A dropped folder is not in `files` - it is an entry in `items`, and walking it
 * is the only way to reach what is inside. Without this, dragging a folder in
 * silently does nothing at all, which reads as the app being broken.
 */
async function walkEntry (entry, prefix = '') {
  if (entry.isFile) {
    const file = await new Promise((resolve, reject) => entry.file(resolve, reject))
    const path = prefix ? `${prefix}/${file.name}` : file.name

    await storage.write(path, new Uint8Array(await file.arrayBuffer()))
    return
  }

  const reader = entry.createReader()

  // `readEntries` returns a page at a time and signals the end with an empty
  // batch. Reading it once gives the first hundred and quietly loses the rest.
  for (;;) {
    const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject))

    if (batch.length === 0) break

    for (const child of batch) {
      await walkEntry(child, prefix ? `${prefix}/${entry.name}` : entry.name)
    }
  }
}

dropEl.addEventListener('drop', async event => {
  const entries = [...event.dataTransfer.items]
    .map(item => item.webkitGetAsEntry?.())
    .filter(Boolean)

  if (entries.some(entry => entry.isDirectory)) {
    for (const entry of entries) await walkEntry(entry)
    await pass()
    return
  }

  await addFiles(event.dataTransfer.files)
})

// ---- keeping this page alive while somebody sends the link ------------------

/**
 * Audible on purpose, and the reason is the whole point of it.
 *
 * Sending an invite means leaving this app for a messenger, and a backgrounded
 * page has its connection closed out from under it seconds later
 * (libp2p-webrtc-qr#65). A page playing audible audio is one a phone will not
 * suspend - and silence does not work, because a stream the browser judges
 * inaudible stops counting as playback at all.
 *
 * The recording is a 1903 phonogram, chosen so that every layer is free rather
 * than only the tune: `public/audio/README.md` works through composition,
 * performance and phonogram rights, and why the obvious Beethoven choice failed
 * on the third one.
 *
 * Whether this actually survives an app switch on Android is still unsettled -
 * it is the experiment in AGENTS.md, and this is what makes it answerable.
 */
/**
 * Keep the screen awake, on request.
 *
 * The other half of `keepAlive` below and not a substitute for it: that one
 * holds the *page* through an app switch with audio, this one holds the
 * *screen* while the page is the thing being looked at. A phone left untouched
 * dozes off and takes the connection with it, and a transfer in progress simply
 * stops.
 *
 * Off unless asked - see `awake.js` for why the default is the other way round
 * from the music.
 */
const wakeLock = createWakeLock()

/**
 * Held while it would change something, not while the box is ticked.
 *
 * The box is a permission rather than a state: somebody granting it means "keep
 * the screen on when it matters", and what matters is named in the sentence
 * beside it. Three things do:
 *
 * - **a code on display**, because somebody is about to point a camera at it
 * - **a device connected**, because that is the connection a dozing phone drops
 * - **a relay taking calls for this device**, because then an invitation can
 *   arrive at any moment and the screen going dark is what loses it
 *
 * The third one was missing, and it is the half that matters most on a phone.
 * The device being *asked* is the one with nothing on screen and nobody
 * connected yet - so it dozed off precisely while it waited, and the question
 * arrived at a page that was no longer there. Reported from a phone, twice.
 *
 * A page left open on a folder with no relay is still none of the three, which
 * is what `awake.test.js` pins: a ticked box on a quiet page holds nothing.
 * With a relay the quiet page *is* reachable, and holding the screen is what
 * the box was ticked for.
 *
 * Both halves still have to be true, so unticking the box releases it at once -
 * see `awake.js` for the remembered choice.
 */
function awakeNeeded () {
  return awakeWanted() && (inviteBox.open || connected() || waitingOnRelay())
}

/**
 * Callable, and nobody has called yet.
 *
 * The reservation rather than the opt-in: a relay that was asked and has not
 * answered leaves this device with no address anybody could dial, so there is
 * nothing to stay awake for. `relayAddresses` is the same list the line under
 * the peer id counts.
 */
function waitingOnRelay () {
  return readRelayOptIn(localStore, RELAY_OPT_IN_KEY) && (peer?.relayAddresses() ?? []).length > 0
}

function syncWakeLock () {
  wakeLock.sync(awakeNeeded()).catch(() => {})
}

/**
 * Once two devices are talking, everything about getting them to talk folds up.
 *
 * **On the edges, not on every change.** Closed when the first device connects
 * and opened when the last one leaves; a second device arriving does not close
 * a fold somebody has just opened to add a third. In between the fold is
 * theirs, which is the difference between an accordion and a thing that keeps
 * shutting itself.
 *
 * Measured before it existed: connected, on a phone, this card was 710px and
 * the file list began 1545px down - nearly two screens of answered questions
 * between somebody and their folder.
 */
let wasConnected = false

function foldTheSetupAway () {
  const now = connected()

  if (now !== wasConnected) linkFoldEl.open = !now

  wasConnected = now
}

// A `<dialog>` fires `close` and has no `open` event, so the attribute is what
// there is to watch - and watching it means this follows the dialog however it
// was opened, including from a test that has no second device to pair with.
new MutationObserver(syncWakeLock).observe(inviteBox, { attributeFilter: ['open'] })

/**
 * Both outcomes get a sentence, and only one of them is an offer.
 *
 * A browser without the API is told about rather than left with a checkbox that
 * does nothing - the same reasoning as the music's blocked line: a control that
 * silently fails is worse than one that says it cannot.
 */
/**
 * Show this share's answer, and record a change.
 *
 * **It does not apply the change.** `overCircuits` is decided once, when
 * `createContent` builds the node, so switching it here without saying so would
 * leave somebody looking at a ticked box that means nothing until they happen
 * to reload. The hint says when it takes effect; a forced reload would be worse
 * on a phone mid-transfer.
 */
function startFetchable () {
  fetchableEl.checked = mayBeFetched.get()

  fetchableEl.addEventListener('change', event => {
    mayBeFetched.set(event.target.checked === true)
    // Read back rather than trusted: a storage that refuses the write leaves
    // the box lying about what the next start will do.
    fetchableEl.checked = mayBeFetched.get()
    fetchableWhyEl.textContent = t('fetchable.why')
  })
}

function startAwake () {
  awakeEl.checked = applyAwakeChoice()
  awakeEl.disabled = !wakeLock.supported
  awakeWhyEl.dataset.i18n = wakeLock.supported ? 'awake.why' : 'awake.unsupported'
  awakeWhyEl.textContent = t(awakeWhyEl.dataset.i18n)

  syncWakeLock()

  startFetchable()
  restoreInbox()
  inboxClearEl.addEventListener('click', clearInbox)
}

awakeEl.addEventListener('change', event => {
  applyAwakeChoice(event.target.checked)
  syncWakeLock()
})

// The browser drops the lock whenever the page stops being visible, so coming
// back has to ask again. Without this the toggle stays on and the screen sleeps
// anyway, which is the worst of the three possible states.
document.addEventListener('visibilitychange', syncWakeLock)

// `wanted` rather than `held`: a headless browser exposes the API and refuses
// every request, having no screen, so asserting on `held` would be asserting on
// the platform rather than on this code.
// The wire this arrives on is measured over a real circuit in
// `a-message-from-a-stranger.test.js`; what is left to check here is the
// drawing, and a spec that had to pair two devices to reach it would be paying
// two minutes for a `textContent`.
// The real path, not only the drawing: a spec that reloads has to find it again.
window.__inboxForTest = takeIn

window.__wakeLockForTest = wakeLock

/**
 * What leaves this device, on request.
 *
 * A dialog rather than a page: this app is one page, and sending somebody to a
 * hosted document to read about not needing a host would be a strange thing to
 * do. The answers live in the locale files with everything else, so they are
 * translated by the same switch and cannot drift out of step with the interface
 * they describe.
 */
peersReloadEl.addEventListener('click', () => globalThis.location.reload())

$('privacy-open').addEventListener('click', () => privacyEl.showModal())
$('privacy-close').addEventListener('click', () => privacyEl.close())

/**
 * The book, drawn.
 *
 * Rebuilt from scratch on every change rather than patched. The list is a
 * handful of rows read once in a while, and a patched list is where a stale
 * `open` marker or a button still wired to a deleted share comes from.
 */
function showShares () {
  const named = entry => entry.oneOff ? t('shares.oneOff') : entry.name ?? t('shares.unnamed')

  shareNameEl.textContent = named(book.current())
  shareNameEl.title = named(book.current())

  // Shown once there is a second one. The element keeps its text either way -
  // the admission dialog and the shares dialog both read from the same place,
  // and a name that is only computed when it is visible is a name that is wrong
  // the moment somebody opens the dialog.
  $('share-now').hidden = book.all().filter(entry => !entry.oneOff).length < 2

  shareListEl.replaceChildren(...book.all().map(entry => {
    const li = document.createElement('li')
    const name = document.createElement('strong')
    const about = document.createElement('span')
    const actions = document.createElement('div')

    li.className = entry.id === shareId ? 'share open' : 'share'
    name.textContent = named(entry)
    about.className = 'share-about'
    // Read from `admission.js`, which is the one list of who a share lets in
    // without asking - the book keeps no copy, so the two cannot disagree.
    const says = entry.oneOff
      ? t('shares.oneOffAbout')
      : t('shares.members', { count: admission({ key: scoped('ablage.admitted', entry.id) }).snapshot().length })

    about.textContent = entry.id === shareId ? `${t('shares.current')} · ${says}` : says

    actions.className = 'share-actions'

    if (entry.id !== shareId) {
      const open = document.createElement('button')

      open.type = 'button'
      // Not `primary`. In a list of three, three accent buttons compete with
      // each other and with the dialog's own action - and the colour is more
      // use marking which share is *open* than repeating "you could open this"
      // on every row that is not.
      open.className = 'share-open'
      open.textContent = t('shares.openNow')
      open.addEventListener('click', () => {
        book.choose(entry.id)
        setState(t('shares.switching'), 'waiting')
        // Reloaded rather than rebuilt in place: the identity, the folder and
        // the admission list are all read once, before the node exists.
        globalThis.location.reload()
      })

      actions.append(open)
    }

    // Nothing to rename and nothing to remove: the one-off share is built in,
    // has no name of its own and stores nothing. Drawing the buttons anyway
    // would be two controls that quietly do nothing, which is worse than two
    // that are not there.
    if (entry.oneOff) {
      const only = document.createElement('div')

      only.className = 'share-who'
      only.append(name, about)
      li.append(only, actions)
      return li
    }

    // A picture, with the word still attached where it counts: `aria-label`
    // for a screen reader, `title` for a pointer that hovers. An icon button
    // with no name is a button nobody can ask about.
    const rename = document.createElement('button')

    rename.type = 'button'
    rename.className = 'icon-button'
    rename.innerHTML = pencilIcon()
    rename.title = t('shares.rename')
    rename.setAttribute('aria-label', t('shares.rename'))
    rename.addEventListener('click', () => {
      const asked = globalThis.prompt(t('shares.namePlaceholder'), entry.name ?? '')

      if (asked == null) return

      book.rename(entry.id, asked.trim())
      showShares()
    })

    actions.append(rename)

    if (book.all().length > 1) {
      const remove = document.createElement('button')

      remove.type = 'button'
      remove.className = 'icon-button'
      remove.innerHTML = binIcon()
      remove.title = t('shares.remove')
      remove.setAttribute('aria-label', t('shares.remove'))
      remove.addEventListener('click', () => {
        book.remove(entry.id)
        // Said out loud, because "remove" beside a folder reads like a
        // threat to the files and is not one.
        setState(t('shares.keptFiles'), 'idle')
        showShares()
      })

      actions.append(remove)
    }

    const who = document.createElement('div')

    who.className = 'share-who'
    who.append(name, about)
    li.append(who, actions)
    return li
  }))
}

$('shares-open').addEventListener('click', () => {
  showShares()
  sharesEl.showModal()
})

$('shares-close').addEventListener('click', () => sharesEl.close())

$('share-new').addEventListener('submit', event => {
  event.preventDefault()

  const field = $('share-new-name')

  book.create(field.value.trim())
  field.value = ''
  showShares()
})

const keepAlive = createKeepAlive({
  track: 'audio/zauberfloete-dies-bildnis-cossira-1903.mp3',
  metadata: {
    title: 'Waiting for the other device',
    artist: 'Mozart, Die Zauberflöte - Emile Cossira, 1903'
  }
})

/**
 * Must be called from inside the gesture and before any await: an `AudioContext`
 * starts suspended under the autoplay policy, and resuming one outside a gesture
 * is refused. By the time an offer has gathered its candidates there is no
 * gesture left to spend.
 */
/**
 * Both outcomes are worth a sentence; only one of them is good news.
 *
 * The same paragraph either way, because an element appearing inside a centred
 * `<dialog>` moves everything above it - see the note in the markup.
 */
function sayWhatTheSoundIs (playing) {
  musicWhyEl.dataset.i18n = playing ? 'music.why' : 'music.blocked'
  musicWhyEl.textContent = t(playing ? 'music.why' : 'music.blocked')
  musicWhyEl.classList.toggle('blocked', !playing)
}

function startKeepAlive () {
  if (!musicWanted()) return

  // Reported on what actually happened rather than on what was asked for.
  // Whether audio can play is a question about the device's audio stack - and
  // a browser that refused leaves this page with nothing keeping it awake,
  // which is exactly the failure the feature exists to prevent and therefore
  // the last thing to stay quiet about.
  keepAlive.start()
    .then(sayWhatTheSoundIs)
    .catch(() => sayWhatTheSoundIs(false))
}

musicEl.addEventListener('change', event => {
  applyMusicChoice(event.target.checked)

  if (!event.target.checked) {
    keepAlive.stop().catch(() => {})
    musicNowEl.hidden = true
    return
  }

  musicNowEl.hidden = false

  // Ticking the box is itself a gesture, which is the only moment the autoplay
  // policy allows audio to start - so a code already on screen gets its music
  // now rather than on the next invite.
  if (inviteBox.open) startKeepAlive()
})

/**
 * The answering side never gets the gesture the offering side does - opening an
 * invite link renders the reply without anybody pressing anything, and that
 * person has the harder job, because they are the one who has to leave twice.
 * So take the next touch they make, whatever it was for.
 */
document.addEventListener('pointerdown', () => {
  if (keepAlive.running || !inviteBox.open) return

  startKeepAlive()
}, { capture: true, passive: true })

// Both endings at once: the code is off the screen, so audio still playing
// would hold the CPU awake for nothing and say we are working on something that
// finished.
inviteBox.addEventListener('close', () => {
  keepAlive.stop().catch(() => {})
})

// ---- pairing ---------------------------------------------------------------

inviteButton.addEventListener('click', async () => {
  try {
    // First, and before the await below: this is the gesture, and there is not
    // another one coming.
    startKeepAlive()
    setState(t('link.making'), 'waiting')
    // Read per invite rather than held in a variable: the box can be ticked
    // between two codes, and whoever ticks it means the next one.
    const offer = await peer.createOffer({ compact: compactEl.checked })

    // The code carries the *link*, so the other device's camera app can open it
    // without this page being open there first.
    const url = new URL(window.location.href)
    url.hash = `i=${encodeURIComponent(offer)}`
    inviteLink.value = url.toString()
    codeEl.value = url.toString()

    // Back on, for a device that answered somebody earlier: `scan-reply` is
    // hidden while showing a *reply*, and without this it stayed hidden for the
    // rest of the session - so the second pairing had no way to finish.
    scanReplyButton.hidden = false
    pasteFold.hidden = false
    inviteBox.showModal()
    setState(t('link.waiting'), 'waiting')
  } catch (error) {
    report(error)
  }
})

/**
 * A reply, however it reached this device - a camera, or the field in the
 * dialog. One function, because there is one thing to do with it and two ways
 * in, and the second was written months after the first everywhere it is two.
 */
async function acceptReply (text) {
  inviteBox.close()

  try {
    const peerId = await peer.acceptAnswer(payloadOf(text))
    attachDialled(await peer.openSyncStream(peerId), peerId)
  } catch (error) {
    report(error)
  }
}

// What the scanner does with the text it reads next. One at a time; see `scanFor`.
let onScan = null

/**
 * Open the scanner for one purpose.
 *
 * What it lets through and what happens to the text are both set here, on every
 * opening. They used to be set by the button that opened it and to outlive that
 * opening: after looking for a reply, the check for a reply stayed on and turned
 * every invite away, and a scanner closed without reading anything kept the
 * reply's handler for the next scan, which then took an invite as a reply first.
 *
 * @param {((text: string) => { ok: boolean }) | null} validate
 * @param {(text: string) => void} handle
 */
function scanFor (validate, handle) {
  scannerEl.removeEventListener('scan', onScan)

  onScan = event => {
    scannerEl.removeEventListener('scan', onScan)
    scannerEl.close()
    handle(event.detail.text)
  }

  scannerEl.validate = validate
  scannerEl.addEventListener('scan', onScan)

  // The element says what went wrong - no camera, a refusal - in its own dialog,
  // and also throws it for a host that wants to know. Nothing here does, and
  // left unhandled it reached the console as an error on every such opening.
  scannerEl.open().catch(() => {})
}

scanReplyButton.addEventListener('click', () => {
  scanFor(text => ({ ok: text.includes('r=') || text.startsWith('q') }), acceptReply)
})

useReplyButton.addEventListener('click', () => {
  const text = replyText.value.trim()

  if (text === '') return

  // Said here rather than left to `acceptAnswer` to fail: pasting the *invite*
  // back instead of the reply is the easy mistake, and the error from down there
  // would be about a payload rather than about which of two links this is.
  if (!text.includes('r=') && !text.startsWith('q')) {
    setState(t('link.pasteBad'), 'idle')
    return
  }

  replyText.value = ''
  acceptReply(text)
})

scanButton.addEventListener('click', () => {
  // No check here, as before the reply's check leaked into it: an invite is
  // whatever `acceptOffer` can read, and it says so when it cannot.
  scanFor(null, async text => {
    try {
      setState(t('link.answering'), 'waiting')
      const answer = await peer.acceptOffer(payloadOf(text))
      const url = new URL(window.location.href)
      url.hash = `r=${encodeURIComponent(answer)}`

      inviteLink.value = url.toString()
      codeEl.value = url.toString()
      scanReplyButton.hidden = true
      pasteFold.hidden = true
      inviteBox.showModal()
      setState(t('link.showBack'), 'waiting')
    } catch (error) {
      report(error)
    }
  })
})

copyButton.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(inviteLink.value)
    copyButton.textContent = t('link.copied')
    setTimeout(() => { copyButton.textContent = t('link.copy') }, 2000)
  } catch {
    // Refused - insecure origin, a permission policy, some mobile browsers. The
    // field beside the button is the answer, so point at it.
    inviteLink.focus()
    inviteLink.select()
  }
})

inviteLink.addEventListener('focus', () => inviteLink.select())

for (const element of document.querySelectorAll('[data-close]')) {
  element.addEventListener('click', () => element.closest('dialog').close())
}

/** Accept a whole link or a bare payload - people paste both. */
function payloadOf (text) {
  try {
    const params = new URLSearchParams(new URL(text.trim()).hash.replace(/^#/, ''))
    return (params.get('i') ?? params.get('r') ?? text).replace(/\s+/g, '')
  } catch {
    return text.trim().replace(/\s+/g, '')
  }
}

/** Somebody arrived by link: answer it without making them press anything. */
async function consumeLink () {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const invite = params.get('i')

  if (invite == null) return

  try {
    setState(t('link.fromLink'), 'waiting')
    const answer = await peer.acceptOffer(decodeURIComponent(invite))
    const url = new URL(window.location.href)
    url.hash = `r=${encodeURIComponent(answer)}`

    inviteLink.value = url.toString()
    codeEl.value = url.toString()
    scanReplyButton.hidden = true
    pasteFold.hidden = true
    inviteBox.showModal()
    setState(t('link.showBack'), 'waiting')
  } catch (error) {
    report(error)
  }
}

/**
 * Somebody who arrived by invite does not get the introduction: they came to
 * accept something, and a dialog stands in front of the only thing they came
 * for. They see it on their next plain visit.
 */
function maybeIntroduce () {
  // `?intro=off` keeps it shut. A modal blocks every click behind it, which is
  // right for a person and fatal for a suite: every spec that clicks anything
  // would wait on a dialog it never asked for. It is in the URL because that is
  // the handle every way of opening a page shares - a fixture reaches one of
  // them. The same trap, and the same answer, as in libp2p-webrtc-qr.
  //
  // Not only a test flag: a screen being shared, or an embedded demo, wants it
  // too.
  if (new URLSearchParams(location.search).get('intro') === 'off') return

  const arrivedViaInvite = window.location.hash.length > 1

  if (introPolicy.shouldOpen({ arrivedViaInvite })) {
    introEl.open().catch(() => {})
  }
}

/**
 * Serve the app itself without a network.
 *
 * Registered on a built site always, and on the dev server only when asked.
 * The worker calls `skipWaiting()` and `clients.claim()`, so leaving it on in
 * development would put it in control partway through any run - and a reload
 * served from a cache of unhashed dev modules is a stale app that looks like a
 * failing test. `?sw=on` is how the offline spec turns it on deliberately.
 *
 * Relative, and it matters: this page is also served from an IPFS gateway under
 * `/ipfs/<cid>/`, where `/sw.js` is the gateway's root and not ours.
 */
if ('serviceWorker' in navigator) {
  const asked = new URLSearchParams(window.location.search).get('sw')

  if (import.meta.env.PROD || asked === 'on') {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // No offline shell, and nothing else changes. Not worth a message: this
      // fails on an insecure origin, which is a way of running the app rather
      // than a fault in it.
    })
  }
}

applyView()
startAwake()
musicEl.checked = applyMusicChoice()
// Hidden only when the music is off, and decided before the first paint so the
// dialog is never seen resizing itself.
musicNowEl.hidden = !musicEl.checked
applyLocale(initialLocale())
// Held so anything that needs the whole app - a dropped file, most of all -
// can wait for it rather than act on half of it.
ready = start()

ready.then(consumeLink).then(maybeIntroduce).catch(report)
