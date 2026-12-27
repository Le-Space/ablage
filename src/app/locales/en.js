/**
 * This app's own text, English.
 *
 * The elements' text is not here - the library carries it in both languages.
 * What belongs here is what this app says in its own voice.
 */
export default {
  page: {
    title: 'ablage',
    lede: 'A folder that stays in sync on two devices. No account, no server, nothing in the middle. A QR code connects the two devices.',
    ledeRelay: 'A folder that stays in sync on two devices. No account, and no server that keeps your files. When the devices are somewhere out on the internet, a relay helps them find each other. The relay cannot read what they send.'
  },
  compact: {
    label: 'Short code — one code instead of a sequence. Experimental.',
    detail: 'Packed <a href="https://magarcia.github.io/qwbp/spec.html" target="_blank" rel="noreferrer">QWBP</a>-style, but signed rather than bare — so it is not wire-compatible with QWBP itself.'
  },
    music: {
      toggle: 'Play waiting music',
      piece: 'Mozart, Die Zauberflöte — “Dies Bildnis ist bezaubernd schön”, sung by Emile Cossira in 1903. Public domain in every layer: the composition, the performance and the recording.',
      blocked: 'This browser would not start the audio, so this page has nothing keeping it awake — leaving the app to send the link may end the invite before the other device answers.',
      why: 'It is not decoration. A phone suspends a silent page within seconds of you leaving for a messenger, and that would close the connection you are setting up — audible playback is what keeps this page running while you send the link.'
    },
  brand: { home: 'Le-Space — who made this (opens a new tab, so this page keeps its connections)' },
  awake: {
    toggle: 'Keep the screen awake',
    why: 'A sleeping phone drops the connection. Costs battery, so only while this device can be reached or is connected.',
    unsupported: 'This browser cannot hold the screen awake. Leaving the page open and the screen lit by hand is the only thing that keeps a long transfer going here.'
  },
  pageQr: {
    open: 'This page as a QR code',
    dialog: 'QR code of this page',
    hint: 'Scan it with your phone — it opens exactly this page.'
  },
  lang: { label: 'Language' },
  view: {
    switchToTechnical: 'Show the technical detail',
    switchToSimple: 'Hide the technical detail', label: 'View', simple: 'Simple', technical: 'Technical' },
  language: { label: 'Language' },
  link: {
    heading: 'This device and the other one',
    idle: 'Not connected yet.',
    pairSummary: 'Pair by code, with nothing in between',
    invite: 'Show my code',
    scan: 'Scan their code',
    fold: 'Or send it as a link',
    copy: 'Copy',
    copied: 'Copied',
    making: 'Making a code…',
    waiting: 'Waiting for the other device to answer.',
    answering: 'Answering…',
    showBack: 'Show this back to the other device.',
    connected: 'Connected. Changes travel directly between the two devices.',
    connectedRelayed: 'Connected. Changes travel through a relay, which cannot read them.',
    gone: 'The other device went away. Show a code to reconnect.',
    fromLink: 'Answering the invite you opened…',
    modalTitle: 'Show this to the other device',
    pasteSummary: 'They sent the reply as text',
    pasteLabel: 'Paste their reply here',
    pasteUse: 'Use this reply',
    pasteBad: 'That does not look like a reply. A reply link contains #r=.',
    myPeer: ({ id }) => `This device: ${id}`,
    reachable: ({ count }) => count === 1
      ? 'The relay accepts calls for this device — one address to reach it at.'
      : `The relay accepts calls for this device — ${count} addresses to reach it at.`,
    notReachable: 'Not reachable yet — this device has no address anybody could dial. That arrives when a relay agrees to take calls for it.',
    scanReply: 'Scan their reply',
    cameraHint: 'Their camera opens the same link — or send it to them.'
  },
  files: {
    heading: 'Files',
    drop: 'Drop files or a folder here, or ',
    choose: 'choose them',
    empty: 'Nothing here yet.',
    remove: 'Remove',
    size: ({ bytes }) => `${bytes} bytes`
  },
  admit: {
    title: 'A device wants to sync with this folder',
    body: 'It reached you through a relay rather than by scanning your code, so nobody has agreed to this yet. Letting it sync means it can add, change and delete files in the folder this device is working in.',
    remember: 'Remember this device',
    yes: 'Let it sync',
    no: 'Refuse',
    refused: 'Refused — that device was not let into this folder.',
    admitted: 'Syncing with a device that reached you through a relay.'
  },
  privacy: {
    title: 'What leaves this device',
    sub: 'Answered honestly, including the part that is not solved yet.',
    close: 'Close',

    leaves: {
      q: 'What actually leaves this device?',
      a: `<p>Two things, and only to a device you agreed to sync with: <strong>the list of files</strong> — names, sizes and a content address for each — and <strong>the file contents themselves</strong>.</p>
<p>There is no account, no server holding your folder and no copy kept anywhere for you. This page is a static bundle; it has nowhere to send your files to.</p>
<p>One request does leave it, and it is not about your files. To learn how this device can be reached from another network, the app asks two STUN servers, Cloudflare's and Google's, for its public address: when it starts, and each time a code is made or answered. They see that address and when it asked, and nothing else: no file, no name, nothing about the folder.</p>
<p>Everything travels inside an encrypted connection, and the two devices are the only ones holding the keys. Which cipher does the work depends on the path: WebRTC's own DTLS when they are connected directly, Noise when everything goes through a relay. It is never both — one layer per connection.</p>`
    },

    relay: {
      q: 'If I switch the relay on, what can it see?',
      a: `<p><strong>Not your files.</strong> A relay forwards bytes it cannot decrypt — that is what makes it safe to use somebody else's.</p>
<p>It does see <em>that you are there</em>, which is not nothing: your device's public key, the addresses it announces, which other device you talk to, when, for how long, and roughly how much. That is a record of your habits even without a single filename in it.</p>
<p>Whenever the two devices can reach each other directly, they stop using the relay for the transfer and it drops out of the path. If they cannot, everything keeps working through it.</p>
<p>With the relay switched off, none of this exists. With it on, the same two STUN servers also help the devices find a direct path to each other.</p>`
    },

    reading: {
      q: 'Could somebody read or copy my files without permission?',
      a: `<p><strong>Today, with the relay on: yes, in one narrow case — and we measured it rather than guessed.</strong></p>
<p>A device that wants to sync has to be let in: it appears in a dialog and you answer it. That gate covers the syncing itself. It does <em>not</em> cover the separate channel the file contents travel on, which will hand a block to any device that asks for it by its content address.</p>
<p>A content address is a hash of the file. So somebody would need either to have been let in once before, or to already have a copy of the exact file and be checking whether you have it too. They cannot browse, list or search your folder, and no address is published anywhere — this app deliberately leaves out the public gateways and lookup network that would make one findable.</p>
<p>It is still a hole, it is ours, and it is tracked as <a href="https://github.com/Le-Space/ablage/issues/43" target="_blank" rel="noopener noreferrer">issue #43</a>.</p>`
    },

    meeting: {
      q: 'How do two devices find each other, and who else is listening?',
      a: `<p>Devices announce themselves on shared public channels — the same ones other apps built on this relay use. An announcement carries a public key and network addresses; it carries nothing about you, your folder or your files.</p>
<p>Anyone on those channels can see who is present. That is how the device list you see is built, and everyone else on it can build the same list.</p>
<p>Pairing by scanning a code uses none of this.</p>`
    },

    rest: {
      q: 'Where do the files sit on my device?',
      a: `<p>In the folder you picked, as ordinary files. If your browser cannot open a folder, they sit in the browser's own storage instead — and clearing your browser data deletes them, which the file card says out loud.</p>
<p><strong>They are not encrypted at rest.</strong> Anyone with your unlocked device has them, exactly as with any other folder. Full-disk encryption is the thing that helps here, and it is your operating system's job rather than this app's.</p>
<p>A few small settings live in the browser too: which devices you chose to remember, which relay answered last, and your language and view choices.</p>`
    },

    remember: {
      q: 'What does "remember this device" do?',
      a: `<p>It skips the question next time. The device is written down in this browser and is let in without asking again, for as long as the entry is there.</p>
<p>The box is unticked on purpose — the safer answer is the one you get by not reading carefully.</p>
<p>There is currently <strong>no screen that shows the list or takes a device back off it</strong>. Clearing the browser's data for this site clears it. That gap is part of <a href="https://github.com/Le-Space/ablage/issues/43" target="_blank" rel="noopener noreferrer">issue #43</a>.</p>`
    }
  },
  foot: { legal: 'Imprint', privacy: 'Privacy' },
  folder: {
    // The distinction the code deliberately cannot make. Both are a
    // `FileSystemDirectoryHandle`, so the interface has to say which one this
    // is - a person who thinks their files are in ~/Documents when they are in
    // the browser profile finds out when they clear the browser.
    onDisk: ({ name }) => `On your disk: ${name}`,
    onDiskDetail: 'These are your real files. What appears here appears in your file manager, and what you delete there disappears here.',
    inBrowser: 'Inside this browser — not a folder on your disk',
    inBrowserDetail: 'No file manager can see these files, and clearing this browser\u2019s data deletes them. Choose a folder to work in your own files instead.',
    grant: 'Choosing a folder lets ablage read and write in that folder and nowhere else. You can withdraw it in the browser\u2019s settings for this site, and the browser may ask again after a restart.',
    noPicker: 'Only Chromium-based browsers can open a folder on your disk. Here, ablage works in its own storage inside the browser.',
    syncing: ({ name }) => `Syncing ${name}`,
    private: "Working in this browser's private storage",
    remembered: ({ name }) => `${name} is remembered, but this browser dropped the permission — give it back to continue there`,
    notWhileConnected: 'Disconnect first — changing folders while a device is connected would need that device asked what the change means for it, and that is not built yet.',
    choose: 'Choose a folder',
    another: 'Choose another folder',
    resume: ({ name }) => `Use ${name} again`
  },
  preview: {
    counted: ({ name, at, of }) => `${name} — ${at} of ${of}`,
    sound: 'Play this recording'
  },
  shares: {
    label: 'Share',
    manage: 'Shares…',
    title: 'Shares',
    blurb: 'A share is a folder, the devices allowed into it, and an identity of its own. Two shares look like two unrelated devices to everybody else — which is why choosing one starts the app again.',
    unnamed: 'This folder',
    oneOff: 'One-off',
    oneOffAbout: 'a new identity every start — nothing to recognise',
    namePlaceholder: 'Name for a new share',
    add: 'Add a share',
    close: 'Close',
    open: 'Open',
    openNow: 'Open now',
    current: 'open',
    rename: 'Rename',
    remove: 'Remove',
    members: ({ count }) => count === 0 ? 'no devices yet' : count === 1 ? 'one device' : `${count} devices`,
    switching: 'Starting again with that share…',
    removeLast: 'The only share cannot be removed.',
    keptFiles: 'Removed from the list. The folder and its files are untouched.'
  },
  peers: {
    heading: 'Devices out there',
    filter: 'Filter by peer id',
    noMatch: 'No device here matches that.',
    heard: 'found on the relay',
    connected: 'reachable',
    share: 'Ask to share',
    asking: ({ id }) => `Asked ${id} — waiting for an answer`,
    afterReload: 'The relay is switched on but not in use yet — which relay to reach is decided when the app starts. Load the page again and devices appear here within a few seconds.',
    reload: 'Reload to use it',
    searching: 'Looking for a relay. Devices appear here a few seconds after this one gets through.',
    aloneOnRelay: 'A relay answered and nobody else is here yet. Open ablage on your other device and it appears within a few seconds.',
    empty: 'Nobody has called out yet. Devices appear here a few seconds after they connect to a relay.',
    unreachable: ({ id }) => `${id} could not be reached`,
    notAnAddress: 'That is neither a peer id nor an address.',
    callSummary: 'Call a device that is not listed',
    callPlaceholder: 'Peer id or multiaddress',
    call: 'Call',
    callHint: 'An address beginning with / works for a device this app has never heard of. A bare peer id only works for one it already knows an address for.',
    refused: ({ id }) => `${id} did not accept`
  },
  relay: {
    lookingAgain: 'The relay this build knows did not answer — looking for another one…',
    answered: 'A relay answered. Waiting for it to agree to take calls…',
    reachable: 'A relay agreed. This device can be reached now.',
    noneFound: 'No relay answered. Devices can still find each other by scanning a code.',
    onNextStart: 'A relay will be used the next time this page is opened — the connection settings are fixed when the app starts.',
    off: 'No relay. This device can only be reached by somebody scanning its code.'
  },
  share: {
    askTitle: 'Send this folder to the connected devices?',
    askBody: ({ count, name }) => `${count === 1 ? 'One device is' : `${count} devices are`} connected. Sending means the contents of ${name} appear there; keeping it means this device works on its own until it disconnects.`,
    yes: 'Send it',
    no: 'Keep it to this device',
    stopped: 'Working on this device alone — the connected devices were not sent this folder.'
  },
  inbox: {
    heading: 'Messages',
    about: 'From people who are not syncing with this folder. Nothing here can reach your files on its own.',
    from: ({ name, id }) => `${name} — ${id}`,
    // A name is optional on purpose, and somebody who withheld one should read
    // as anonymous rather than as broken.
    anonymous: ({ id }) => `Someone — ${id}`,
    clear: 'Clear'
  },
  fetchable: {
    toggle: 'Let this share be fetched over a relay',
    why: 'Off by default. With it on, a device that reaches this one through a relay can fetch this share\u2019s files by address, without being admitted to sync first. It applies to this share only, and takes effect when the page is loaded again.'
  },
  switched: {
    title: 'The other device switched folders',
    body: ({ name }) => `It is now working in a folder called ${name}, which is not the one you were sharing.`,
    follow: 'Follow it here',
    keep: 'Keep my folder',
    select: 'Use a folder I already have',
    selected: ({ name }) => `Working in ${name}, kept in step with the other device`,
    once: 'Take the contents once',
    taking: 'Taking the contents once. Nothing after this arrives on its own.',
    took: ({ count }) => `Took ${count === 1 ? 'one file' : `${count} files`}. This folder is no longer kept in step with that device.`,
    followed: ({ name }) => `Following ${name}`,
    kept: 'Kept this folder — the other device is working somewhere else now.'
  },
  intro: {
    start: "Let's go",
    checking: {
      baked: 'Trying the relays this build ships with…',
      asking: 'Asking Aleph which relays are up…',
      probing: 'Trying the ones it named…'
    },
    experimental: '<strong>Highly experimental. Do not put anything here that you cannot lose.</strong> It works, but it is not a backup: the format may change, and a folder here does not replace a copy.',
    what: 'This is a folder that stays in sync on two of your devices. There is no account, and no server that keeps your files.',
    how: 'Show the QR code on this screen to the other device, or send it the link. Once the two are connected, every file sits in both folders.',
    howRelay: 'When the devices are somewhere out on the internet, a relay helps them find each other. Both check in with the same relay. Each then shows up in the other\u2019s list, and one asks the other. If the two can reach each other directly, the relay drops out of the way. If they cannot, it carries everything. It still cannot read any of it.',
    secure: 'The connection is encrypted end to end. Nobody in between can read it: not your internet provider, not a server along the way, and not us.',
    who: 'Both devices have to be open at the same time. If the other one is closed, nothing travels. The app cannot catch up later yet, and it says so rather than pretending.'
  },
  give: {
    open: 'Support this',
    title: 'Support this work',
    why: 'Behind it are man-years of work, not evenings: laptops and phones to test on, servers, travel to conferences, years of design and debugging. None of it is funded and none of it is for sale — the code is open and stays that way.',
    copy: 'Copy',
    copied: 'Copied',
    close: 'Close',
    sponsor: 'Sponsor on GitHub',
    bank: 'Le Space UG (Nico Krause) · GLS Bank Bochum',
    checked: 'Each address was checked against its own checksum: bech32 for Bitcoin, EIP-55 for Ethereum, Keccak-256 for Monero, mod-97 for the IBAN.'
  },
  how: {
    heading: 'How that holds up',
    dtls: 'The encryption is DTLS, the same layer a browser uses for any WebRTC connection. It is not something added on top and it cannot be switched off.',
    identity: 'A named share keeps a key pair of its own, so this device turns up as the same peer id next time and the other one recognises it instead of asking again. One key per share, so two shares of yours look like two unrelated devices to everybody else.',
    identityOnce: 'The one-off share stores nothing: a new key pair on every start, so the peer id is different each time and no relay can tell that two visits were the same device. The other device cannot tell either, and will ask again \u2014 that is the trade, and it is how every start worked before shares existed.',
    identityLimit: 'What separate identities do not buy: they do not hide a shared IP address. A relay sees whichever peer id you arrive as, from wherever you are, and two shares open at the same moment are trivially linked. The property is real against other peers on the meeting place and much weaker against the relay.',
    signed: 'What the QR code carries is signed with this device\u2019s own key, and the signature covers the certificate fingerprint of the connection. So the encrypted channel is bound to the device you scanned — swapping in another one invalidates the signature before anything is dialled.',
    relay: `Through a relay, the two devices negotiate Noise between themselves and the relay forwards bytes it cannot decrypt. Multiplexing sits above that encryption, so it cannot see the protocol names either — it cannot tell a file transfer from a list update. What it does see is who talks to whom, when, for how long and roughly how much.`,
    layers: `Not doubly encrypted: libp2p picks one layer per connection. On WebRTC it passes skipEncryption and leaves Noise out, because DTLS already did the work — a connection reports its encryption as 'native' there and '/noise' over a relayed WebSocket. The TLS to the relay itself is a third, separate thing: it hides the traffic from the network between you and the relay, and the relay terminates it.`,
    gap: `The dialog that lets a device in gates the syncing, and not the channel the bytes travel on: bitswap will hand a block to any connected peer that names its content address. Measured, not assumed, and open as <a href="https://github.com/Le-Space/ablage/issues/43" target="_blank" rel="noopener noreferrer">issue #43</a>.`,
    bytes: 'The file contents travel over bitswap on that same connection, addressed by their content hash. Only the list of paths and hashes is shared as a document; the bytes are never inside it.',
    music: 'When you show a code, a 1903 recording of Mozart starts playing. It is not decoration: a page playing audible audio is one a phone will not suspend, and sending the link means leaving this app. Silence would not do — a stream the browser judges inaudible stops counting as playback.',
    awake: 'The box is the permission, not a permanent state: the screen is held while a code is on display, a device is connected, or a relay is taking calls for this device, and released in between. The third case is the one a phone needs: the device being asked shows no code and is connected to nobody, so it dozed off exactly while it waited. Underneath it is a wake lock, which the browser grants only while this page is the one being looked at and drops the moment it is not - so coming back has to ask for it again. It does not cover somebody deliberately locking their phone, and it should not pretend to. The waiting music is the other half: a page playing audible audio is one a phone will not suspend when you leave for another app.',
    open: 'None of this is ours to be trusted about: it is libp2p, WebRTC and Helia, and the parts specific to this handshake are in the open at NiKrause/libp2p-webrtc-qr.'
  }
}
