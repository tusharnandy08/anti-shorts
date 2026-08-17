import { VERSES } from "./verses.js";
import { streakDays, today } from "./settings.js";
import { applyTheme } from "./theme.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

// If the service worker is unreachable the page must still render — failing
// open here would mean a blank screen where the verse should be.
let state = null;
try {
  state = await chrome.runtime.sendMessage({ type: "get-state" });
} catch {}

const settings = state?.settings ?? { mode: "gauntlet", breatheSeconds: 15, passMinutes: 5 };
const stats = state?.stats ?? { blockedTotal: 0, byDay: {}, installDay: null, lastPassDay: null };

// theme-init.js has already painted from the synchronous mirror. This is the
// authoritative pass: it corrects a mirror that was never written (first block
// after choosing a theme) or cleared, and rewrites it for next time.
//
// Only when the worker actually answered, though. The fallback settings above
// carry no theme, and treating that silence as "system" would clear the mirror
// and quietly demote a deliberate Dark back to following the OS.
if (state?.settings) applyTheme(state.settings.theme);

// --- verse ------------------------------------------------------------------

const idx = Number(params.get("v"));
const verse = VERSES[Number.isInteger(idx) && VERSES[idx] ? idx : 0];

// --- why you are here -------------------------------------------------------

/* Shorts need no explanation: you asked for a Short and were refused, and the
   verse is the whole answer. A budget block does need one — "Netflix is gone"
   is only fair if it also says how much you spent, against what, and when it
   comes back. */
const reason = params.get("reason");

if (reason === "netflix") {
  const spent = Number(params.get("spent")) || 0;
  const budget = Number(params.get("budget")) || 25;
  const hours = Number(params.get("window")) || 48;
  const window = hours === 24 ? "day" : hours === 48 ? "two days" : `${hours} hours`;
  const measured = params.get("source") === "monmon"
    ? "measured across your whole machine"
    : "measured in this browser";

  const el = $("budget");
  el.hidden = false;
  el.textContent =
    `${spent} minutes of Netflix on weekdays in the last ${window}` +
    ` — your budget is ${budget}. It refills as that time ages out.` +
    ` (${measured}.)`;
}

$("ref").textContent = verse.ref;
$("sa").textContent = verse.sa;
$("tr").textContent = verse.tr;
$("en").textContent = verse.en;
$("note").textContent = verse.note;
document.title = `Gītā ${verse.ref}`;

// --- stats ------------------------------------------------------------------

$("total").textContent = stats.blockedTotal;
$("todayN").textContent = stats.byDay?.[today()] || 0;
$("streak").textContent = streakDays(stats);

// --- exits ------------------------------------------------------------------

$("leave").addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "close-tab" });
});

// On a budget block there is nowhere on Netflix to send you — every other
// surface is blocked too — so the second exit would only bounce you back here.
if (reason === "netflix") {
  $("home").hidden = true;
} else {
  $("home").addEventListener("click", () => {
    const back = params.get("home") || "https://www.youtube.com/feed/subscriptions";
    location.replace(back);
  });
}

// --- gauntlet ---------------------------------------------------------------

if (settings.mode === "gauntlet") {
  const g = $("gauntlet");
  g.hidden = false;

  const target = verse.tr.split("\n")[0];
  $("target").textContent = target;
  $("mins").textContent = `for ${settings.passMinutes} min`;

  let left = Math.max(0, settings.breatheSeconds | 0);
  const tick = () => {
    if (left > 0) {
      $("breathe").textContent =
        `Breathe. The way out opens in ${left}s — long enough for the urge to show you whether it was real.`;
      left--;
      return;
    }
    clearInterval(iv);
    $("breathe").textContent = "Still here?";
    $("typing").hidden = false;
    $("input").focus();
  };
  tick();
  const iv = setInterval(tick, 1000);

  const normalize = (s) =>
    s.normalize("NFD")
      .replace(/[̀-ͯ]/g, "") // drop diacritics — ā, ṁ, ṇ, ś all forgiven
      .toLowerCase()
      .replace(/[^a-z]+/g, "");

  const wanted = normalize(target);

  $("input").addEventListener("input", (e) => {
    const got = normalize(e.target.value);
    const ok = got === wanted;
    $("unlock").disabled = !ok;
    $("hint").textContent = ok
      ? "Fine. But you read it."
      : (got && !wanted.startsWith(got) ? "Not quite." : "");
  });

  $("unlock").addEventListener("click", async () => {
    const surface = reason === "netflix" ? "netflix" : "shorts";
    const res = await chrome.runtime.sendMessage({ type: "grant-pass", surface });
    if (!res?.ok) { $("hint").textContent = "Strict mode. There is no door."; return; }
    const from = params.get("from");
    location.replace(from ||
      (surface === "netflix" ? "https://www.netflix.com/" : "https://www.youtube.com/"));
  });
}
