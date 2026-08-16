<h1 align="center">Brain Protector</h1>

<p align="center">
  <em>A Chrome extension that stands between you and YouTube Shorts,<br>and answers with the Bhagavad Gītā instead.</em>
</p>

<p align="center">
  <img src="docs/blocked.png" width="680" alt="The interstitial: Gītā 2.67 in Devanagari, transliteration and translation, over a dark page">
</p>

Open a Short — `youtube.com/shorts/y7jpheT35bU`, the `/shorts` feed, a channel's Shorts tab, the `#shorts` page, the mobile host, or a swipe out of the home feed — and it never plays. You get a verse about the mind being carried off by the senses, and a question about what you were actually going to do today.

No build step. No dependencies. No network calls. Nothing leaves your machine.

---

## Install

1. Clone or [download](../../archive/refs/heads/main.zip) this repo.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and select the `extension/` folder.
4. Pin the flame icon — clicking it opens settings and your stats.

Chrome will keep it loaded across restarts. There is no Web Store listing; loading unpacked is deliberate, since an extension that can be uninstalled in two clicks from a store page is a weak commitment device either way.

## Why it works this way

Most blockers are a checkpoint: you hit a wall, you click through, nothing changes. This one is built on the assumption that **the wall is the weakest part of the design**. Two things matter more:

**Do not render the object.** Gītā 2.62 lays out the sequence — dwelling on an object breeds attachment, attachment breeds craving, craving breeds the rest. The cheapest intervention is at step one. So the Shorts shelf, the Shorts sidebar entry, the Shorts search chip and Shorts results in search are all removed from ordinary YouTube pages. You are never offered the choice, so you never have to win the argument.

**Make the exit cost more than the entrance.** Entering Shorts costs one thumb movement. So leaving must cost more than that: fifteen seconds of enforced stillness, and then transcribing a Sanskrit line character by character. The delay is not punishment — it is long enough for the urge to show you whether it was ever real. Most of the time it is not.

Interception is only the fallback for when both of those fail.

## What it catches

| URL | Blocked |
|---|---|
| `youtube.com/shorts/<id>` — any host (`www`, `m`, `music`), http or https | always |
| `youtube.com/@handle/shorts`, `/source/<id>/shorts` | always |
| anything carrying `?shorts_ui=` | always |
| `youtube.com/shorts` (the bare feed) | when *Block Shorts feeds* is on |
| `youtube.com/hashtag/shorts` | when *Block Shorts feeds* is on |
| `youtube.com/watch?v=…`, home, search, subscriptions, playlists | never |
| `notyoutube.com/shorts/…`, `youtube.com.evil.example/shorts/…` | never — not YouTube |

Detection runs in **two layers**, because YouTube is a single-page app and most Shorts entries never issue a page load at all:

- **`background.js`** (service worker) watches `webNavigation` — `onBeforeNavigate`, `onCommitted`, `onHistoryStateUpdated`, `onReferenceFragmentUpdated` — plus `tabs.onUpdated`, and owns the decision to redirect.
- **`content.js`** runs at `document_start`, patches `history.pushState`/`replaceState`, listens for YouTube's own `yt-navigate-*` events, and polls `location.href` every 250 ms as a backstop. The instant it sees a Shorts URL it pauses and mutes every media element on the page and drops an opaque curtain over it — so there is no flash of Short and no burst of audio while the redirect lands.

The URL classifier exists in both files and [a test](scripts/test-matcher.mjs) extracts both copies and runs them against the same table, so they cannot drift apart silently.

## The two modes

<img src="docs/gauntlet.png" width="520" align="right" alt="The gauntlet: transcribe the verse to unlock">

**Strict** — there is no way through. The interstitial has no unlock at all.

**Gauntlet** (default) — the unlock stays hidden for a breathing delay (15 s). If you are still there when it expires, you must transcribe the verse's first transliterated line to earn a timed pass (5 min). Diacritics, capitalisation and punctuation are forgiven; the words are not.

A pass lives in the service worker's memory only. It expires on its own, it dies when Chrome restarts, and switching to Strict kills it instantly. Every pass is counted and resets your streak.

<br clear="right">

## The verses

Fourteen passages, all on one theme — the mind pulled outward by the senses, and the discipline of pulling it back:

| | |
|---|---|
| **2.62–63** | attachment → craving → anger → the ruin of discernment |
| **2.67** | the wandering senses carry off judgment "as a gale carries a boat" |
| **6.26** | wherever the restless mind wanders, bring it back |
| **6.35** | the mind *is* hard to restrain — by practice and dispassion it is held |
| **2.60** | even the discerning striver gets carried away; being smart was never the defense |
| **2.47** | you have a right to the work, never to its fruits |
| **5.22** | pleasures born of sense-contact have a beginning and an end |
| **18.37 / 18.39** | the happiness that is poison first and nectar after — and its opposite |
| **3.42** | the senses, then the mind, then discernment, then the Self |
| **6.5** | lift yourself by yourself; the self is its own friend and its own enemy |
| **2.14** | heat and cold, pleasure and pain — they come and go; endure them |
| **2.70** | rivers pour into the ocean and it stays unmoved |
| **3.35** | better your own dharma done badly than another's done well |
| **6.16** | not for one who sleeps too much, nor one who stays awake too long |

Each shows Devanagari, IAST transliteration, a plain-English rendering, and one line aimed squarely at the moment you are in. A verse is chosen at random per block, never the same one twice in a row.

## Settings

<img src="docs/options.png" width="420" alt="Settings panel showing mode, breathing delay, pass length and shelf-hiding toggles">

Click the flame icon. Everything is per-machine and stored in `chrome.storage.local`.

The panel also shows total refusals, refusals today, days since your last pass, and passes taken.

## Privacy

There is no server, no analytics, no telemetry and no network request of any kind. The extension asks for `storage`, `tabs` and `webNavigation`, and host access to `*.youtube.com` — nothing else. Your counters live in `chrome.storage.local` on this machine and are readable and erasable from the settings panel.

## Layout

```
extension/
  manifest.json            MV3
  src/
    background.js          service worker — URL classification, blocking, stats, passes
    content.js             document_start — SPA detection, media kill, shelf CSS
    verses.js              the fourteen verses
    settings.js            defaults, storage helpers, streak maths
    blocked.html/.css/.js  the interstitial
    options.html/.js       settings + stats (also the toolbar popup)
  icons/                   generated — see scripts/
scripts/
  make-icons.mjs           writes the PNG icons from scratch (node:zlib only, no deps)
  test-matcher.mjs         extracts isShortsUrl() from both files and asserts they agree
```

## Development

```sh
npm test          # 48 assertions over real URLs, against both implementations
npm run icons     # regenerate extension/icons/ from the flame rasteriser
```

After editing anything, hit reload on the extension card in `chrome://extensions`. Content-script and CSS changes also need a YouTube tab reload; service-worker changes do not.

To add a verse, append to `extension/src/verses.js` — Devanagari (`sa`), IAST (`tr`), translation (`en`), and a `note` written for the person who is about to read it at 1 a.m. The gauntlet transcription target is the first line of `tr`, so keep that line a reasonable length.

## Roadmap

1. **Instagram Reels and TikTok** — same interception, same interstitial; the classifier is the only new part.
2. **Time-of-day rules** — automatic Strict mode after 22:00, since 6.16 is right about sleep.
3. **A ledger** — log what you did instead in the ten seconds after a block, so the streak counter has something behind it.
4. **`chrome.storage.sync`** — so a second machine cannot quietly be the loophole.

## License

MIT — see [LICENSE](LICENSE). The verses are from the Bhagavad Gītā and are in the public domain; the English renderings here are the author's own.
