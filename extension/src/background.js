import { VERSES, pickVerse } from "./verses.js";
import { getSettings, getStats, setStats, setSettings, today } from "./settings.js";

const BLOCKED_PAGE = chrome.runtime.getURL("src/blocked.html");

// A pass is intentionally kept in memory only: restart the browser and it dies.
let passUntil = 0;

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

async function block(tabId, url) {
  const now = Date.now();
  const last = recentlyBlocked.get(tabId) || 0;
  if (now - last < 1200) return; // one navigation can fire several events
  recentlyBlocked.set(tabId, now);

  const verseIndex = await recordBlock();
  const target = `${BLOCKED_PAGE}?v=${verseIndex}&from=${encodeURIComponent(url)}`;
  try {
    await chrome.tabs.update(tabId, { url: target });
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

chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.url) maybeBlock(tabId, info.url);
});

chrome.tabs.onRemoved.addListener((tabId) => recentlyBlocked.delete(tabId));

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

      case "get-state": {
        const [settings, stats] = await Promise.all([getSettings(), getStats()]);
        sendResponse({
          settings,
          stats,
          verses: VERSES,
          passRemainingMs: Math.max(0, passUntil - Date.now())
        });
        break;
      }

      case "grant-pass": {
        const settings = await getSettings();
        if (settings.mode === "strict") { sendResponse({ ok: false, reason: "strict" }); break; }
        const stats = await getStats();
        passUntil = Date.now() + settings.passMinutes * 60_000;
        await setStats({ passesTaken: stats.passesTaken + 1, lastPassDay: today() });
        sendResponse({ ok: true, until: passUntil });
        break;
      }

      case "end-pass": {
        passUntil = 0;
        sendResponse({ ok: true });
        break;
      }

      case "save-settings": {
        const next = await setSettings(msg.patch || {});
        if (next.mode === "strict") passUntil = 0;
        sendResponse({ ok: true, settings: next });
        break;
      }

      case "reset-stats": {
        await chrome.storage.local.set({
          stats: { blockedTotal: 0, passesTaken: 0, byDay: {}, lastVerseIndex: -1,
                   installDay: today(), lastPassDay: null }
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
