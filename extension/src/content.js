/* Brain Protector content script — runs at document_start on every YouTube page.
   Two jobs:
     1. Catch client-side (SPA) transitions into Shorts before a single frame plays.
     2. Optionally strip Shorts shelves out of the ordinary YouTube surfaces. */

(() => {
  const DEFAULTS = { enabled: true, hideShelves: true, blockShortsFeeds: true };
  let settings = { ...DEFAULTS };

  // Keep in sync with isShortsUrl() in background.js.
  function isShortsUrl(rawUrl, feeds) {
    let u;
    try { u = new URL(rawUrl, location.href); } catch { return false; }
    const host = u.hostname;
    if (host !== "youtube.com" && !host.endsWith(".youtube.com")) return false;
    const path = u.pathname.replace(/\/+$/, "").toLowerCase();
    if (path === "/hashtag/shorts") return !!feeds;
    if (path === "/shorts") return !!feeds;
    if (path.startsWith("/shorts/")) return true;
    if (path.endsWith("/shorts")) return true;
    if (u.searchParams.has("shorts_ui")) return true;
    return false;
  }

  // --- immediate suppression ------------------------------------------------

  let curtain = null;

  function silence() {
    for (const media of document.querySelectorAll("video, audio")) {
      try { media.pause(); media.muted = true; media.currentTime = 0; } catch {}
    }
  }

  function drawCurtain() {
    if (curtain) return;
    curtain = document.createElement("div");
    curtain.id = "__brain_protector_curtain";
    curtain.textContent = "…";
    /* The curtain hands off to the interstitial a moment later, and since that
       page can now be light, a hard-dark curtain would flash. It has to be
       drawn synchronously to cover the Short, which rules out asking the
       worker or reading the extension's storage — a content script sees
       YouTube's localStorage, not ours. matchMedia is the one answer available
       on this line, and it is the right one whenever the theme is "system",
       which is the default. */
    const dark = !window.matchMedia
      || window.matchMedia("(prefers-color-scheme: dark)").matches;
    Object.assign(curtain.style, {
      position: "fixed", inset: "0", zIndex: "2147483647",
      background: dark ? "#0b0a09" : "#f7f2e8",
      color: dark ? "#8a7f72" : "#8a7f70",
      display: "flex", alignItems: "center", justifyContent: "center",
      font: "16px/1.4 ui-sans-serif, system-ui, sans-serif", letterSpacing: "0.3em"
    });
    (document.documentElement || document).appendChild(curtain);
    // The audio element can be created after we draw; keep muting briefly.
    let ticks = 0;
    const iv = setInterval(() => { silence(); if (++ticks > 40) clearInterval(iv); }, 100);
  }

  let lastReported = "";
  function check() {
    if (!settings.enabled) return;
    const url = location.href;
    if (!isShortsUrl(url, settings.blockShortsFeeds)) return;
    silence();
    drawCurtain();
    if (url === lastReported) return;
    lastReported = url;
    try {
      chrome.runtime.sendMessage({ type: "shorts-detected", url }, () => void chrome.runtime.lastError);
    } catch {
      // Extension context invalidated (reload/update). Fail closed: leave the curtain up.
    }
  }

  // --- SPA navigation hooks -------------------------------------------------

  for (const fn of ["pushState", "replaceState"]) {
    const orig = history[fn];
    history[fn] = function (...args) {
      const r = orig.apply(this, args);
      queueMicrotask(check);
      return r;
    };
  }
  addEventListener("popstate", check, true);
  addEventListener("yt-navigate-start", check, true);
  addEventListener("yt-navigate-finish", check, true);

  // Belt and braces: YouTube sometimes swaps the URL without any of the above.
  let lastHref = location.href;
  setInterval(() => {
    if (location.href !== lastHref) { lastHref = location.href; check(); }
  }, 250);

  // A Shorts player can also be injected in place (miniplayer / shelf autoplay).
  addEventListener("play", (e) => {
    if (e.target instanceof HTMLMediaElement) check();
  }, true);

  // --- shelf removal --------------------------------------------------------

  const SHELF_CSS = `
    ytd-reel-shelf-renderer,
    ytd-rich-shelf-renderer[is-shorts],
    ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[is-shorts]),
    ytm-reel-shelf-renderer,
    grid-shelf-view-model,
    ytd-guide-entry-renderer:has(a[title="Shorts"]),
    ytd-mini-guide-entry-renderer[aria-label="Shorts"],
    ytd-video-renderer:has(a[href^="/shorts/"]),
    ytd-grid-video-renderer:has(a[href^="/shorts/"]),
    yt-chip-cloud-chip-renderer:has(yt-formatted-string[title="Shorts"]),
    ytd-reel-item-renderer {
      display: none !important;
    }`;

  function applyShelfCss() {
    const existing = document.getElementById("__brain_protector_css");
    if (settings.hideShelves) {
      if (existing) return;
      const style = document.createElement("style");
      style.id = "__brain_protector_css";
      style.textContent = SHELF_CSS;
      (document.head || document.documentElement).appendChild(style);
    } else if (existing) {
      existing.remove();
    }
  }

  // --- boot -----------------------------------------------------------------

  check(); // synchronous first pass, before settings load, using safe defaults

  chrome.storage.local.get("settings", ({ settings: s }) => {
    settings = { ...DEFAULTS, ...(s || {}) };
    applyShelfCss();
    check();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes.settings) return;
    settings = { ...DEFAULTS, ...(changes.settings.newValue || {}) };
    applyShelfCss();
    check();
  });

  applyShelfCss();
})();
