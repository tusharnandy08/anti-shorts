/* Netflix content script — the heartbeat behind the budget.

   Unlike the YouTube script, this one does not block anything itself. Netflix
   is not blocked for being Netflix; it is blocked for being over budget, and
   only the background worker knows the budget. All this does is say "a video
   is playing, and someone is here to watch it" every few seconds.

   That "someone is here" matters. A tab left playing in the background while
   you work is not television you watched, and charging it to your budget would
   make the number a lie — the sort of lie that makes people turn the tool off. */

(() => {
  const BEAT_MS = 10_000;

  function reallyWatching() {
    // Hidden tab: whatever is happening, you are not watching it.
    if (document.visibilityState !== "visible") return false;
    for (const video of document.querySelectorAll("video")) {
      if (!video.paused && !video.ended && video.readyState >= 2) {
        // Muted autoplay is Netflix's own trailer previews on the browse grid,
        // which play whether or not you asked. Not viewing.
        if (video.muted && video.volume === 0) continue;
        return true;
      }
    }
    return false;
  }

  function beat() {
    if (!reallyWatching()) return;
    try {
      chrome.runtime.sendMessage(
        { type: "netflix-watching", url: location.href },
        () => void chrome.runtime.lastError
      );
    } catch {
      // Extension context invalidated by a reload or update. Nothing to do:
      // the worst case is that a few seconds go uncounted.
    }
  }

  const timer = setInterval(beat, BEAT_MS);

  // Send one immediately when playback starts, rather than waiting out the
  // interval, so a block that is already due lands at the start of the episode
  // instead of ten seconds into it.
  addEventListener("play", (e) => {
    if (e.target instanceof HTMLMediaElement) beat();
  }, true);

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") beat();
  });

  addEventListener("pagehide", () => clearInterval(timer));
})();
