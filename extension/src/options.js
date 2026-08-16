import { streakDays, today, DEFAULTS, STATS_DEFAULTS } from "./settings.js";

const $ = (id) => document.getElementById(id);
const BOOLS = ["enabled", "hideShelves", "blockShortsFeeds"];
const NUMS = ["breatheSeconds", "passMinutes"];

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
  $("mode").value = settings.mode;

  $("total").textContent = stats.blockedTotal;
  $("todayN").textContent = stats.byDay?.[today()] || 0;
  $("streak").textContent = streakDays(stats);
  $("passes").textContent = stats.passesTaken;
}

async function save(patch) {
  await chrome.runtime.sendMessage({ type: "save-settings", patch });
  flashSaved();
}

for (const k of BOOLS) $(k).addEventListener("change", (e) => save({ [k]: e.target.checked }));
for (const k of NUMS) $(k).addEventListener("change", (e) => {
  const v = Number(e.target.value);
  if (Number.isFinite(v) && v >= 0) save({ [k]: v });
});
$("mode").addEventListener("change", (e) => save({ mode: e.target.value }));

$("endpass").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "end-pass" });
  flashSaved();
});

$("reset").addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ type: "reset-stats" });
  await load();
  flashSaved();
});

load();
