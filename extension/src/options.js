import { streakDays, today, DEFAULTS, STATS_DEFAULTS } from "./settings.js";
import { applyTheme } from "./theme.js";

const $ = (id) => document.getElementById(id);
const BOOLS = ["enabled", "hideShelves", "blockShortsFeeds",
               "netflixEnabled", "netflixWeekdaysOnly", "netflixBlockBrowse"];
const NUMS = ["breatheSeconds", "passMinutes",
              "netflixBudgetMinutes", "netflixWindowHours"];
const TEXTS = ["monmonUrl", "monmonToken"];

function fmtMins(seconds) {
  const m = Math.round(seconds / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

/* The one line that tells you where you actually stand. Worth getting right:
   a budget you cannot see is one you can only discover by hitting it. */
function renderNetflix(netflix, settings) {
  const el = $("netflixStatus");
  if (!settings.netflixEnabled) {
    el.textContent = "Held to a budget rather than blocked outright.";
    return;
  }
  if (!netflix) { el.textContent = "Checking…"; return; }

  const via = netflix.source === "monmon" ? "via monmon" : "this browser only";
  if (netflix.weekend) {
    el.textContent = `Weekend — the budget is not in force. (${via})`;
  } else if (netflix.over) {
    el.textContent =
      `${fmtMins(netflix.seconds)} watched, ${fmtMins(netflix.budget)} allowed` +
      ` — over budget, Netflix is blocked. (${via})`;
  } else {
    el.textContent =
      `${fmtMins(netflix.seconds)} watched of ${fmtMins(netflix.budget)}` +
      ` — ${fmtMins(netflix.remaining)} left. (${via})`;
  }
}

let saveTimer;
function flashSaved() {
  $("saved").classList.add("on");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => $("saved").classList.remove("on"), 1200);
}

async function load() {
  // Render defaults rather than a blank panel if the worker is asleep or gone.
  let state = null;
  try { state = await chrome.runtime.sendMessage({ type: "get-state" }); } catch {}
  if (!state) {
    $("saved").textContent = "not connected — reload the extension";
    $("saved").classList.add("on");
  }
  const settings = { ...DEFAULTS, ...(state?.settings || {}) };
  const stats = { ...STATS_DEFAULTS, ...(state?.stats || {}) };
  for (const k of BOOLS) $(k).checked = !!settings[k];
  for (const k of NUMS) $(k).value = settings[k];
  for (const k of TEXTS) $(k).value = settings[k] ?? "";
  $("mode").value = settings.mode;
  // Same care as blocked.js: only let a real answer from the worker touch the
  // theme. Without a state we are showing DEFAULTS, and applying those would
  // overwrite the stored choice with "system" just because the worker slept.
  $("theme").value = state?.settings ? applyTheme(settings.theme) : settings.theme;

  $("total").textContent = stats.blockedTotal;
  $("todayN").textContent = stats.byDay?.[today()] || 0;
  $("streak").textContent = streakDays(stats);
  $("passes").textContent = stats.passesTaken;

  renderNetflix(state?.netflix, settings);
}

async function save(patch) {
  await chrome.runtime.sendMessage({ type: "save-settings", patch });
  flashSaved();
}

for (const k of BOOLS) $(k).addEventListener("change", async (e) => {
  await save({ [k]: e.target.checked });
  if (k.startsWith("netflix")) await load();
});
for (const k of NUMS) $(k).addEventListener("change", async (e) => {
  const v = Number(e.target.value);
  if (!Number.isFinite(v) || v < 0) return;
  await save({ [k]: v });
  if (k.startsWith("netflix")) await load();
});
for (const k of TEXTS) $(k).addEventListener("change", (e) => save({ [k]: e.target.value.trim() }));
$("mode").addEventListener("change", (e) => save({ mode: e.target.value }));

// Repaint before the round-trip: the setting is about how things look, so it
// should look different the instant you pick it, not once storage agrees.
$("theme").addEventListener("change", (e) => {
  applyTheme(e.target.value);
  save({ theme: e.target.value });
});

const MONMON_TROUBLE = {
  "no-url": "No address set.",
  "unreachable": "Nothing answering there — is `monmon serve` running?",
  "bad-token": "Reached monmon, but it refused the token.",
  "error": "monmon answered, but not with anything we could read."
};

$("testMonmon").addEventListener("click", async () => {
  const hint = $("monmonHint");
  hint.classList.remove("good");
  hint.textContent = "checking…";

  // Save first: testing the boxes rather than what is stored would be a way to
  // see a green light and still have the wrong thing configured.
  await save({ monmonUrl: $("monmonUrl").value.trim(),
               monmonToken: $("monmonToken").value.trim() });

  const res = await chrome.runtime.sendMessage({
    type: "test-monmon", url: $("monmonUrl").value.trim(),
    token: $("monmonToken").value.trim()
  });

  if (!res?.ok) {
    hint.textContent = MONMON_TROUBLE[res?.reason] || "Could not reach monmon.";
    return;
  }
  if (res.collectorAge != null && res.collectorAge > 900) {
    hint.textContent =
      `Connected, but monmon last recorded ${fmtMins(res.collectorAge)} ago —` +
      " the collector may be stopped.";
    return;
  }
  hint.classList.add("good");
  hint.textContent = `Connected — ${fmtMins(res.seconds)} of Netflix in the last 48h.`;
  await load();
});

$("endpass").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "end-pass" });
  await chrome.runtime.sendMessage({ type: "end-pass", surface: "netflix" });
  flashSaved();
});

$("reset").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "reset-stats" });
  await load();
  flashSaved();
});

load();
