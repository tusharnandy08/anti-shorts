/* Paint the right colours on the first frame.

   chrome.storage.local is the source of truth for the theme, but it is async,
   and anything async here means the page paints once in the wrong palette and
   then corrects itself — a white flash on a dark interstitial, which is a poor
   greeting for a page whose whole job is to be calming.

   So the choice is mirrored into localStorage, which is synchronous, and read
   here by a classic (non-module, therefore render-blocking) script in <head>.
   MV3's CSP forbids inline scripts on extension pages, so this has to be its
   own file rather than three lines in the markup.

   localStorage is only ever a cache. If it is empty or stale, the page loads
   with the system preference and theme.js corrects it a moment later. */
(function () {
  try {
    var saved = localStorage.getItem("bp-theme");
    if (saved === "dark" || saved === "light") {
      document.documentElement.setAttribute("data-theme", saved);
    }
  } catch (e) {
    /* Storage can be unavailable. Falling back to the system preference is a
       perfectly good outcome, so there is nothing to do and nothing to report. */
  }
})();
