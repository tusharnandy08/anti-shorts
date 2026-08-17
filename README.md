<h1 align="center">Brain Protector</h1>

<p align="center">
  <em>A Chrome extension that stands between you and YouTube Shorts,<br>and answers with the Bhagavad Gītā instead.</em>
</p>

<p align="center">
  <em>Shorts are blocked for being Shorts. Netflix is held to a budget.</em>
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

<img src="docs/options.png" width="440" alt="Settings panel in the light theme: refusal counters, protection toggle, mode, breathing delay">

Click the flame icon. Everything is per-machine and stored in `chrome.storage.local`.

The panel also shows total refusals, refusals today, days since your last pass, and passes taken.

**Theme** — light, dark, or follow the system, covering both the settings panel and the interstitial. System is the default and stays live, so the page turns over when macOS does at dusk. The choice is mirrored into `localStorage` purely so a render-blocking script can read it synchronously and paint the first frame correctly; `chrome.storage.local` remains the source of truth.

## Netflix

Shorts and Netflix are different problems, so they get different answers.

A Short is never worth the swipe, so it is blocked for being a Short. An episode of television usually is — the failure is the fourth one, at midnight, on a Tuesday. Blocking Netflix outright would be a rule nobody keeps. So Netflix gets a budget instead: **25 minutes of weekday viewing per rolling 48 hours**, by default. Under it, Netflix behaves exactly as normal. Over it, you get the verse.

The window rolls, which is the point. Spend the whole budget on Monday evening and Netflix is shut on Tuesday; by Wednesday evening Monday's time has aged out and the budget is back. Nothing resets at a stroke of midnight, so there is no moment where it pays to wait fifteen minutes and start again.

Weekends are outside it entirely — neither counted nor blocked. That is what "weekday usage" means, and it also keeps the rule honest: a budget that governs your Saturday is one you will turn off by February.

The player is blocked, and so is the grid — `/browse`, `/title/…`, search. Deciding what to watch is most of where the evening goes. You can narrow it to the player alone in settings. Account pages are never blocked, whatever the budget says: locking someone out of the page where they cancel their subscription would be a strange way to help them watch less television.

Turn it on in settings; it is off until you have decided what your budget is.

<img src="docs/options-netflix.png" width="440" alt="The Netflix section of settings, showing minutes watched against the budget and where the number came from">

The line under the heading is the whole point of having a budget you can see: how much you have spent, how much is left, and which source said so. A budget you can only discover by hitting it is not a budget, it is an ambush.

### Where the number comes from

The extension can time Netflix itself, from the content script, while a video is genuinely playing in a visible tab. That count is honest as far as it goes, but it only ever sees this browser — Netflix in Safari, or the desktop app, is invisible to it.

[**monmon**](https://github.com/tusharnandy08/monmon) is the other half. It is a local-only session monitor for macOS that samples which app is frontmost and which tab your browser is showing, and it knows when you have walked away from a playing episode. Pointed at it, the budget covers the whole machine rather than one browser.

```sh
git clone https://github.com/tusharnandy08/monmon && cd monmon
./monmon-cli install       # collect at login
./monmon-cli install-api   # open the local API — prints an address and a token
```

Paste the address and token into Brain Protector's settings and press **Test connection**. It stays local: monmon binds `127.0.0.1`, the token gates every request, and the extension asks it exactly one question — how many seconds of Netflix in the last 48 hours.

monmon is optional and the extension degrades cleanly without it. If monmon is not configured, is unreachable, or has not recorded anything in fifteen minutes, the extension falls back to its own count and says which one it used. It never blocks *because* it could not reach monmon — a tool you cannot ask is not evidence that you are over budget.

## Privacy

There is no server, no analytics and no telemetry. The extension asks for `storage`, `tabs`, `webNavigation` and `alarms`, and host access to `*.youtube.com`, `*.netflix.com` and `127.0.0.1` — nothing else. Your counters live in `chrome.storage.local` on this machine and are readable and erasable from the settings panel.

The single network request it can make is to the monmon address you type in yourself, on loopback, and only if you have configured one. Nothing leaves your machine.

## Layout

```
extension/
  manifest.json            MV3
  src/
    background.js          service worker — URL classification, blocking, stats, passes
    content.js             document_start — SPA detection, media kill, shelf CSS
    netflix.js             what the budget governs, and the rolling ledger
    netflix-content.js     heartbeat while a video is really playing
    monmon.js              client for monmon's local API
    verses.js              the fourteen verses
    theme.js               light / dark / system, applied
    theme-init.js          classic script — paints before first frame
    settings.js            defaults, storage helpers, streak maths
    blocked.html/.css/.js  the interstitial
    options.html/.js       settings + stats (also the toolbar popup)
  icons/                   generated — see scripts/
scripts/
  make-icons.mjs           writes the PNG icons from scratch (node:zlib only, no deps)
  test-matcher.mjs         extracts isShortsUrl() from both files and asserts they agree
  test-netflix.mjs         URL classification, the rolling ledger, the verdict
  test-theme.mjs           the three states, and that every colour is a token
```

## Development

```sh
npm test              # both suites
npm run test:shorts   # 48 assertions over real Shorts URLs, against both implementations
npm run test:netflix  # the budget, run again under IST and UTC
npm run test:theme    # light/dark/system, and the palette's token parity
npm run icons         # regenerate extension/icons/ from the flame rasteriser
```

The Netflix suite runs three times over, in three timezones, on purpose. The ledger files time into hour-wide buckets and then asks whether each bucket was a weekday — and if those buckets are aligned to UTC hours rather than local ones, then in a timezone offset by a half hour the first hour of Monday is stamped as Sunday and silently not counted. That bug was live until the IST run caught it.

After editing anything, hit reload on the extension card in `chrome://extensions`. Content-script and CSS changes also need a tab reload; service-worker changes do not.

To add a verse, append to `extension/src/verses.js` — Devanagari (`sa`), IAST (`tr`), translation (`en`), and a `note` written for the person who is about to read it at 1 a.m. The gauntlet transcription target is the first line of `tr`, so keep that line a reasonable length.

## Roadmap

1. **Instagram Reels and TikTok** — same interception, same interstitial; the classifier is the only new part.
2. **Budgets for anything** — the Netflix machinery is not Netflix-specific; a domain and a number is all it needs.
3. **Time-of-day rules** — automatic Strict mode after 22:00, since 6.16 is right about sleep.
4. **A ledger** — log what you did instead in the ten seconds after a block, so the streak counter has something behind it.
5. **`chrome.storage.sync`** — so a second machine cannot quietly be the loophole.

## License

MIT — see [LICENSE](LICENSE). The verses are from the Bhagavad Gītā and are in the public domain; the English renderings here are the author's own.
