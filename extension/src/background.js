import { VERSES, pickVerse } from "./verses.js";
import { getSettings, getStats, setStats, setSettings, today } from "./settings.js";
import { isNetflixUrl, credit, sumBuckets, verdict } from "./netflix.js";
import * as monmon from "./monmon.js";

const BLOCKED_PAGE = chrome.runtime.getURL("src/blocked.html");

// Passes are intentionally kept in memory only: restart the browser and they
// die. Shorts and Netflix hold separate ones — earning your way past a Short
// should not also buy you an episode.
let passUntil = 0;
let netflixPassUntil = 0;

// --- URL classification -----------------------------------------------------

function isYouTubeHost(host) {
  return host === "youtube.com" || host.endsWith(".youtube.com");
}

/**
 * True for anything that is a Shorts surface:
 *   https://www.youtube.com/shorts/y7jpheT35bU
 *   https://m.youtube.com/shorts/abc?feature=share
 *   https://youtube.com/shorts          (the feed itself)
 *   https://www.youtube.com/hashtag/shorts
 *   https://www.youtube.com/source/<id>/shorts
 *   any youtube URL carrying ?shorts= / &v=...&shorts_ui=
 */
function isShortsUrl(rawUrl, opts = { feeds: true }) {
  let u;
  try { u = new URL(rawUrl); } catch { return false; }
  if (!/^https?:$/.test(u.protocol)) return false;
  if (!isYouTubeHost(u.hostname)) return false;

  const path = u.pathname.replace(/\/+$/, "").toLowerCase();

  if (path === "/hashtag/shorts") return !!opts.feeds;    // a feed, not a single short
  if (path === "/shorts") return !!opts.feeds;
  if (path.startsWith("/shorts/")) return true;
  if (path.endsWith("/shorts")) return true;              // /source/<id>/shorts, /@handle/shorts
  if (u.searchParams.has("shorts_ui")) return true;

  return false;
}

// --- blocking ---------------------------------------------------------------

function passActive() {
  return Date.now() < passUntil;
}

async function recordBlock() {
  const stats = await getStats();
  const day = today();
  const byDay = { ...stats.byDay, [day]: (stats.byDay[day] || 0) + 1 };
  const verseIndex = pickVerse(stats.lastVerseIndex);
  await setStats({
    blockedTotal: stats.blockedTotal + 1,
    byDay,
    lastVerseIndex: verseIndex,
    installDay: stats.installDay || day
  });
  return verseIndex;
}

const recentlyBlocked = new Map(); // tabId -> timestamp

async function block(tabId, url, extra = {}) {
  const now = Date.now();
  const last = recentlyBlocked.get(tabId) || 0;
  if (now - last < 1200) return; // one navigation can fire several events
  recentlyBlocked.set(tabId, now);

  const verseIndex = await recordBlock();
  const params = new URLSearchParams({ v: String(verseIndex), from: url, ...extra });
  try {
    await chrome.tabs.update(tabId, { url: `${BLOCKED_PAGE}?${params}` });
  } catch {
    /* tab closed mid-flight */
  }
}

async function maybeBlock(tabId, url, frameId = 0) {
  if (frameId !== 0 || tabId == null || tabId < 0) return;
  const settings = await getSettings();
  if (!settings.enabled) return;
  if (passActive()) return;
  if (!isShortsUrl(url, { feeds: settings.blockShortsFeeds })) return;
  await block(tabId, url);
}

// --- Netflix ----------------------------------------------------------------

/* How much Netflix has been watched in the window, and where the number came
   from. monmon is asked first because it sees the whole machine; the local
   ledger is the fallback, and it only ever sees this browser. */
async function netflixSpent(settings, { force = false } = {}) {
  const fromMonmon = await monmon.fetchUsage({
    url: settings.monmonUrl,
    token: settings.monmonToken,
    hours: settings.netflixWindowHours,
    weekdaysOnly: settings.netflixWeekdaysOnly
  }, { force });

  if (fromMonmon) return { seconds: fromMonmon.seconds, source: "monmon" };

  const stats = await getStats();
  return {
    seconds: sumBuckets(stats.netflixBuckets, {
      hours: settings.netflixWindowHours,
      weekdaysOnly: settings.netflixWeekdaysOnly
    }),
    source: "local"
  };
}

/** The whole Netflix decision, in one place, so the popup and the blocker agree. */
export async function netflixState({ force = false } = {}) {
  const settings = await getSettings();
  const { seconds, source } = await netflixSpent(settings, { force });
  const v = verdict({
    seconds,
    budgetMinutes: settings.netflixBudgetMinutes,
    weekendsFree: settings.netflixWeekdaysOnly
  });
  return { ...v, source, passRemainingMs: Math.max(0, netflixPassUntil - Date.now()) };
}

async function maybeBlockNetflix(tabId, url, frameId = 0) {
  if (frameId !== 0 || tabId == null || tabId < 0) return;
  const settings = await getSettings();
  if (!settings.enabled || !settings.netflixEnabled) return;
  if (Date.now() < netflixPassUntil) return;
  if (!isNetflixUrl(url, { browse: settings.netflixBlockBrowse })) return;

  const state = await netflixState();
  if (!state.over) return;

  const stats = await getStats();
  await setStats({ netflixBlocked: stats.netflixBlocked + 1 });
  await block(tabId, url, {
    reason: "netflix",
    spent: String(Math.round(state.seconds / 60)),
    budget: String(settings.netflixBudgetMinutes),
    window: String(settings.netflixWindowHours),
    source: state.source
  });
}

/* The content script reports every few seconds while a video is genuinely
   playing in a visible tab. Two jobs: keep the local ledger fed, and notice
   when an episode crosses the line partway through. A budget you can only
   cross at a page load is a budget you cross once and then ignore. */
let lastBeat = new Map(); // tabId -> timestamp

async function onWatching(tabId, url) {
  const now = Date.now();
  const previous = lastBeat.get(tabId) || 0;
  lastBeat.set(tabId, now);

  const settings = await getSettings();
  if (!settings.netflixEnabled) return;

  // Only credit time when we have a recent previous beat to measure against,
  // and cap it: a laptop that slept for six hours between two beats did not
  // spend six hours watching.
  const elapsed = (now - previous) / 1000;
  if (previous && elapsed > 0 && elapsed <= 60) {
    const stats = await getStats();
    await setStats({ netflixBuckets: credit(stats.netflixBuckets, elapsed, now) });
  }

  await maybeBlockNetflix(tabId, url);
}

// --- navigation listeners ---------------------------------------------------

const yt = { url: [{ hostSuffix: "youtube.com" }] };

chrome.webNavigation.onBeforeNavigate.addListener(
  (d) => maybeBlock(d.tabId, d.url, d.frameId), yt);

chrome.webNavigation.onCommitted.addListener(
  (d) => maybeBlock(d.tabId, d.url, d.frameId), yt);

// YouTube is a single-page app: most Shorts entries are history pushes, not loads.
chrome.webNavigation.onHistoryStateUpdated.addListener(
  (d) => maybeBlock(d.tabId, d.url, d.frameId), yt);

chrome.webNavigation.onReferenceFragmentUpdated.addListener(
  (d) => maybeBlock(d.tabId, d.url, d.frameId), yt);

// Netflix is a single-page app too: picking a title from the grid is a history
// push, and the player mounts without a load.
const nf = { url: [{ hostSuffix: "netflix.com" }] };

for (const event of ["onBeforeNavigate", "onCommitted", "onHistoryStateUpdated",
                     "onReferenceFragmentUpdated"]) {
  chrome.webNavigation[event].addListener(
    (d) => maybeBlockNetflix(d.tabId, d.url, d.frameId), nf);
}

chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (!info.url) return;
  maybeBlock(tabId, info.url);
  maybeBlockNetflix(tabId, info.url);
});

chrome.tabs.onRemoved.addListener((tabId) => {
  recentlyBlocked.delete(tabId);
  lastBeat.delete(tabId);
});

/* A service worker is evicted when idle, taking `netflixPassUntil` and the
   monmon cache with it. That is fine — both are meant to be short-lived — but
   an alarm keeps us checking open Netflix tabs even when nothing navigates,
   so crossing the budget while an episode plays is noticed within the minute. */
chrome.alarms.create("netflix-recheck", { periodInMinutes: 1 });

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== "netflix-recheck") return;
  const settings = await getSettings();
  if (!settings.enabled || !settings.netflixEnabled) return;
  const tabs = await chrome.tabs.query({ url: "*://*.netflix.com/*" });
  if (!tabs.length) return;
  monmon.clearCache(); // a scheduled check should ask, not remember
  for (const tab of tabs) {
    if (tab.id != null && tab.url) await maybeBlockNetflix(tab.id, tab.url);
  }
});

// --- messaging --------------------------------------------------------------

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    switch (msg?.type) {
      // The content script saw a client-side transition into Shorts.
      case "shorts-detected": {
        const tabId = sender.tab?.id;
        if (tabId != null) await maybeBlock(tabId, msg.url);
        sendResponse({ ok: true, blocked: !passActive() });
        break;
      }

      // Netflix heartbeat: a video is playing in a visible tab.
      case "netflix-watching": {
        const tabId = sender.tab?.id;
        if (tabId != null) await onWatching(tabId, msg.url);
        sendResponse({ ok: true });
        break;
      }

      case "get-state": {
        const [settings, stats] = await Promise.all([getSettings(), getStats()]);
        sendResponse({
          settings,
          stats,
          verses: VERSES,
          passRemainingMs: Math.max(0, passUntil - Date.now()),
          netflix: settings.netflixEnabled ? await netflixState() : null
        });
        break;
      }

      case "netflix-state": {
        sendResponse(await netflixState({ force: true }));
        break;
      }

      case "test-monmon": {
        monmon.clearCache();
        sendResponse(await monmon.ping({ url: msg.url, token: msg.token }));
        break;
      }

      case "grant-pass": {
        const settings = await getSettings();
        if (settings.mode === "strict") { sendResponse({ ok: false, reason: "strict" }); break; }

        if (msg.surface === "netflix") {
          // A Netflix pass is the budget's overtime, so it is shorter than a
          // Shorts pass and it does not stop the clock: the time you watch on
          // it is still counted, and still puts you further over.
          netflixPassUntil = Date.now() + settings.passMinutes * 60_000;
          const stats = await getStats();
          await setStats({ passesTaken: stats.passesTaken + 1, lastPassDay: today() });
          sendResponse({ ok: true, until: netflixPassUntil });
          break;
        }

        const stats = await getStats();
        passUntil = Date.now() + settings.passMinutes * 60_000;
        await setStats({ passesTaken: stats.passesTaken + 1, lastPassDay: today() });
        sendResponse({ ok: true, until: passUntil });
        break;
      }

      case "end-pass": {
        if (msg.surface === "netflix") netflixPassUntil = 0;
        else passUntil = 0;
        sendResponse({ ok: true });
        break;
      }

      case "save-settings": {
        const next = await setSettings(msg.patch || {});
        if (next.mode === "strict") { passUntil = 0; netflixPassUntil = 0; }
        monmon.clearCache(); // the URL or token may have just changed
        sendResponse({ ok: true, settings: next });
        break;
      }

      case "reset-stats": {
        await chrome.storage.local.set({
          stats: { blockedTotal: 0, passesTaken: 0, byDay: {}, lastVerseIndex: -1,
                   installDay: today(), lastPassDay: null,
                   netflixBlocked: 0, netflixBuckets: {} }
        });
        sendResponse({ ok: true });
        break;
      }

      case "close-tab": {
        const tabId = sender.tab?.id;
        if (tabId != null) chrome.tabs.remove(tabId);
        sendResponse({ ok: true });
        break;
      }

      default:
        sendResponse({ ok: false, reason: "unknown" });
    }
  })();
  return true; // async response
});

chrome.runtime.onInstalled.addListener(async () => {
  const stats = await getStats();
  if (!stats.installDay) await setStats({ installDay: today() });
});
