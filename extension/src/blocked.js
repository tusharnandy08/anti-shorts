import { VERSES } from "./verses.js";
import { streakDays, today } from "./settings.js";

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

// --- verse ------------------------------------------------------------------

const idx = Number(params.get("v"));
const verse = VERSES[Number.isInteger(idx) && VERSES[idx] ? idx : 0];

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

$("home").addEventListener("click", () => {
  const back = params.get("home") || "https://www.youtube.com/feed/subscriptions";
  location.replace(back);
});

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
    const res = await chrome.runtime.sendMessage({ type: "grant-pass" });
    if (!res?.ok) { $("hint").textContent = "Strict mode. There is no door."; return; }
    const from = params.get("from");
    location.replace(from || "https://www.youtube.com/");
  });
}
