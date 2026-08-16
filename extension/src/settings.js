export const DEFAULTS = {
  enabled: true,
  // "strict"   -> no way through, ever.
  // "gauntlet" -> breathe, then transcribe the verse to earn a timed pass.
  mode: "gauntlet",
  breatheSeconds: 15,
  passMinutes: 5,
  hideShelves: true,   // strip Shorts shelves/tabs out of home, search, subscriptions
  blockShortsFeeds: true // also block /shorts (no id) and the shorts hashtag feed
};

export const STATS_DEFAULTS = {
  blockedTotal: 0,
  passesTaken: 0,
  byDay: {},          // "YYYY-MM-DD" -> count
  lastVerseIndex: -1,
  installDay: null,   // "YYYY-MM-DD"
  lastPassDay: null   // "YYYY-MM-DD" of the last time a pass was earned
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
