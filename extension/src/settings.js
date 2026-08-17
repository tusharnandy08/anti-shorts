export const DEFAULTS = {
  enabled: true,
  // "strict"   -> no way through, ever.
  // "gauntlet" -> breathe, then transcribe the verse to earn a timed pass.
  mode: "gauntlet",
  breatheSeconds: 15,
  passMinutes: 5,
  hideShelves: true,   // strip Shorts shelves/tabs out of home, search, subscriptions
  blockShortsFeeds: true, // also block /shorts (no id) and the shorts hashtag feed

  // "system" | "light" | "dark". System means "no opinion" — the OS decides,
  // and keeps deciding when it switches at dusk.
  theme: "system",

  // --- Netflix ---
  // Shorts are blocked outright; Netflix is blocked only once you are over
  // budget. Watching an episode is a choice; watching six is a slope.
  netflixEnabled: false,       // off until you have decided what your budget is
  netflixBudgetMinutes: 25,
  netflixWindowHours: 48,      // the budget is per rolling window, not per day
  netflixWeekdaysOnly: true,   // weekend viewing neither counts nor is blocked
  netflixBlockBrowse: true,    // block the grid too, not only the player

  // Where monmon is listening, if you run it. Empty means "do not ask".
  monmonUrl: "http://127.0.0.1:8788",
  monmonToken: ""
};

export const STATS_DEFAULTS = {
  blockedTotal: 0,
  passesTaken: 0,
  byDay: {},          // "YYYY-MM-DD" -> count
  lastVerseIndex: -1,
  installDay: null,   // "YYYY-MM-DD"
  lastPassDay: null,  // "YYYY-MM-DD" of the last time a pass was earned
  netflixBlocked: 0,  // times the budget turned Netflix away
  netflixBuckets: {}  // epoch-hour -> seconds watched, the local fallback ledger
};

// Days survived without buying a pass.
export function streakDays(stats) {
  const from = stats.lastPassDay || stats.installDay;
  if (!from) return 0;
  const ms = new Date(today()) - new Date(from);
  return Math.max(0, Math.round(ms / 86400000));
}

export async function getSettings() {
  const { settings } = await chrome.storage.local.get("settings");
  return { ...DEFAULTS, ...(settings || {}) };
}

export async function setSettings(patch) {
  const next = { ...(await getSettings()), ...patch };
  await chrome.storage.local.set({ settings: next });
  return next;
}

export async function getStats() {
  const { stats } = await chrome.storage.local.get("stats");
  return { ...STATS_DEFAULTS, ...(stats || {}) };
}

export async function setStats(patch) {
  const next = { ...(await getStats()), ...patch };
  await chrome.storage.local.set({ stats: next });
  return next;
}

export function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
