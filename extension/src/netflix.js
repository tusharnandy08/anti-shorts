/* Netflix: what counts as watching, and how much of it you have left.

   Shorts blocking needs no memory -- a Shorts URL is always a Shorts URL. A
   Netflix budget does: the same /watch/ URL is fine at minute 20 and not at
   minute 26, so something has to be keeping score.

   Two things can keep it. monmon, if it is running, is the honest one: it
   watches the whole machine, so it sees Netflix in Safari and in the desktop
   app, and it knows when you walked away from a playing episode. When monmon
   is not there this file keeps a rougher count of its own, from heartbeats the
   content script sends while a video is actually playing in a visible tab.
   That count only sees this browser, which is why monmon wins when both have
   an answer. */

const HOUR_MS = 3600_000;

// --- what to block ----------------------------------------------------------

/* Account pages are never blocked, whatever the budget says. Locking someone
   out of the page where they cancel their subscription would be a strange way
   to help them watch less television. */
const ALWAYS_ALLOWED = [
  "/login", "/logout", "/signout", "/loginhelp", "/password",
  "/account", "/youraccount", "/cancelplan", "/simplemember",
  "/managesubscription", "/signup"
];

export function isNetflixHost(host) {
  return host === "netflix.com" || host.endsWith(".netflix.com");
}

/**
 * Is this a Netflix surface the budget applies to?
 *
 *   https://www.netflix.com/watch/81234567          the player
 *   https://www.netflix.com/browse                  the endless grid
 *   https://www.netflix.com/title/81234567          a show's page
 *   https://www.netflix.com/account                 never
 *
 * `browse: false` narrows it to the player alone -- for people who want the
 * budget to govern watching rather than deciding what to watch.
 */
export function isNetflixUrl(rawUrl, opts = { browse: true }) {
  let u;
  try { u = new URL(rawUrl); } catch { return false; }
  if (!/^https?:$/.test(u.protocol)) return false;
  if (!isNetflixHost(u.hostname)) return false;

  const path = u.pathname.replace(/\/+$/, "").toLowerCase();
  // Netflix prefixes many paths with a locale: /in/browse, /en-gb/title/123,
  // and /in on its own. The $ matters -- without it "/in" stays "/in" and
  // fails to match the home page it actually is.
  const bare = path.replace(/^\/[a-z]{2}(-[a-z]{2})?(?=\/|$)/, "");

  for (const allowed of ALWAYS_ALLOWED) {
    if (bare === allowed || bare.startsWith(allowed + "/")) return false;
  }

  if (bare.startsWith("/watch/") || bare === "/watch") return true;
  if (!opts.browse) return false;

  return bare === "" || bare === "/browse" || bare.startsWith("/browse/") ||
         bare.startsWith("/title/") || bare.startsWith("/search") ||
         bare.startsWith("/latest") || bare.startsWith("/genre/");
}

// --- the local fallback ledger ----------------------------------------------

/* Time is filed into hour-wide buckets keyed by the hour's start in epoch ms.
   Hours rather than days because the window rolls: at 21:00 on Tuesday the
   question is what happened since 21:00 on Sunday, and day-sized buckets
   cannot answer that without rounding a whole evening in or out. */

/**
 * The start of the local hour containing `ms`.
 *
 * Local, not UTC. Flooring the epoch to a multiple of an hour would align
 * buckets to UTC hours, which in a timezone offset by a half hour (IST, and
 * several others) do not line up with the hours on your clock — a bucket
 * covering Monday 00:00–01:00 would be stamped Sunday 23:30, and `isWeekday`
 * would then quietly refuse to count Monday's first hour.
 */
export function hourKey(ms) {
  const d = new Date(ms);
  d.setMinutes(0, 0, 0);
  return String(d.getTime());
}

export function isWeekday(ms) {
  const day = new Date(Number(ms)).getDay(); // 0 Sun .. 6 Sat, local time
  return day >= 1 && day <= 5;
}

/** Sum the buckets inside the window, optionally skipping Sat and Sun. */
export function sumBuckets(buckets, { hours = 48, weekdaysOnly = true, now = Date.now() } = {}) {
  const cutoff = now - hours * HOUR_MS;
  let total = 0;
  for (const [key, seconds] of Object.entries(buckets || {})) {
    const start = Number(key);
    // A bucket is counted if any of it falls inside the window. Erring towards
    // counting keeps the ledger from under-reporting at the window's edge,
    // which is the direction that would quietly hand back budget.
    if (start + HOUR_MS <= cutoff) continue;
    if (weekdaysOnly && !isWeekday(start)) continue;
    total += seconds;
  }
  return total;
}

/** Drop buckets that have aged out, so storage does not grow without bound. */
export function pruneBuckets(buckets, { hours = 48, now = Date.now() } = {}) {
  const cutoff = now - (hours + 24) * HOUR_MS;
  const kept = {};
  for (const [key, seconds] of Object.entries(buckets || {})) {
    if (Number(key) + HOUR_MS > cutoff) kept[key] = seconds;
  }
  return kept;
}

/** Credit `seconds` of watching at time `now`. Returns the new bucket map. */
export function credit(buckets, seconds, now = Date.now()) {
  if (!(seconds > 0)) return buckets || {};
  const next = { ...(buckets || {}) };
  const key = hourKey(now);
  next[key] = (next[key] || 0) + seconds;
  return pruneBuckets(next, { now });
}

// --- the verdict ------------------------------------------------------------

/**
 * Decide whether Netflix is over budget, given seconds already spent.
 *
 * Returned as an object rather than a bare boolean because the blocked page
 * says *why*, and "you have 4 minutes left" is a different sentence from
 * "you are 20 minutes over".
 */
export function verdict({ seconds, budgetMinutes, now = Date.now(), weekendsFree = true }) {
  const budget = budgetMinutes * 60;
  if (weekendsFree && !isWeekday(now)) {
    return { over: false, weekend: true, seconds, budget, remaining: Infinity };
  }
  return {
    over: seconds > budget,
    weekend: false,
    seconds,
    budget,
    remaining: Math.max(0, budget - seconds)
  };
}
