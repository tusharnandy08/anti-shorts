// The Netflix budget: which URLs it governs, and how the rolling ledger adds up.
// Run: node scripts/test-netflix.mjs
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "extension", "src");
const { isNetflixUrl, sumBuckets, pruneBuckets, credit, hourKey, isWeekday, verdict } =
  await import(join(SRC, "netflix.js"));
const { normalizeBase } = await import(join(SRC, "monmon.js"));

let fails = 0;
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { fails++; console.error(`FAIL ${label}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`); }
  return ok;
}

// --- what the budget governs ------------------------------------------------

const URLS = [
  // the player, in every shape Netflix uses
  ["https://www.netflix.com/watch/81234567", true],
  ["https://www.netflix.com/watch/81234567?trackId=123", true],
  ["https://netflix.com/watch", true],
  ["https://www.netflix.com/in/watch/81234567", true],       // locale prefix
  ["https://www.netflix.com/en-gb/watch/81234567", true],

  // the grid, which is where the evening actually goes
  ["https://www.netflix.com/browse", true],
  ["https://www.netflix.com/browse/my-list", true],
  ["https://www.netflix.com/title/81234567", true],
  ["https://www.netflix.com/search?q=the+wire", true],
  ["https://www.netflix.com/latest", true],
  ["https://www.netflix.com/genre/83", true],
  ["https://www.netflix.com/", true],
  ["https://www.netflix.com/in/", true],

  // never blocked: you must always be able to log in, or to cancel
  ["https://www.netflix.com/login", false],
  ["https://www.netflix.com/account", false],
  ["https://www.netflix.com/account/security", false],
  ["https://www.netflix.com/YourAccount", false],
  ["https://www.netflix.com/cancelplan", false],
  ["https://www.netflix.com/password", false],
  ["https://www.netflix.com/in/login", false],
  ["https://www.netflix.com/loginhelp", false],

  // not Netflix
  ["https://www.youtube.com/watch?v=abc", false],
  ["https://notnetflix.com/watch/1", false],
  ["https://netflix.com.evil.example/watch/1", false],
  ["chrome://settings", false],

  // a subdomain still is
  ["https://help.netflix.com/browse", true]
];

for (const [url, want] of URLS) {
  check(`isNetflixUrl ${url}`, isNetflixUrl(url, { browse: true }), want);
}

// browse:false narrows it to actual playing
check("browse off still blocks the player",
      isNetflixUrl("https://www.netflix.com/watch/1", { browse: false }), true);
check("browse off lets the grid through",
      isNetflixUrl("https://www.netflix.com/browse", { browse: false }), false);
check("browse off lets a title page through",
      isNetflixUrl("https://www.netflix.com/title/1", { browse: false }), false);

// --- the ledger -------------------------------------------------------------

const HOUR = 3600_000;
const MON = new Date(2026, 7, 17, 20, 0, 0).getTime();  // Monday 20:00 local
const SAT = new Date(2026, 7, 15, 21, 0, 0).getTime();  // Saturday 21:00 local

check("Monday is a weekday", isWeekday(MON), true);
check("Saturday is not", isWeekday(SAT), false);

// The half-hour-offset trap: in IST a UTC-aligned bucket for Monday 00:15
// would be stamped Sunday 23:30 and dropped as weekend time. Run this suite
// under TZ=Asia/Kolkata (npm test does) and this is the assertion that catches
// it. The first quarter-hour of a Monday must count as Monday.
const MON_MIDNIGHT = new Date(2026, 7, 17, 0, 15, 0).getTime();
check("the first hour of a weekday is a weekday",
      isWeekday(Number(hourKey(MON_MIDNIGHT))), true);
check("and the last hour of the weekend is not",
      isWeekday(Number(hourKey(new Date(2026, 7, 16, 23, 45, 0).getTime()))), false);

check("hourKey floors to the hour",
      hourKey(new Date(2026, 7, 17, 20, 47, 30).getTime()),
      String(new Date(2026, 7, 17, 20, 0, 0).getTime()));

// 25 minutes on Monday evening
const ledger = credit({}, 1500, MON);
check("credit files the seconds under its hour", ledger[hourKey(MON)], 1500);

check("right after, the whole budget is spent",
      sumBuckets(ledger, { hours: 48, now: MON + HOUR }), 1500);
check("a day later it is still spent",
      sumBuckets(ledger, { hours: 48, now: MON + 25 * HOUR }), 1500);
check("48 hours later it has aged out",
      sumBuckets(ledger, { hours: 48, now: MON + 50 * HOUR }), 0);

// weekend time neither counts nor is counted against you
const withWeekend = credit(ledger, 3600, SAT);
check("weekend viewing is skipped when weekdaysOnly",
      sumBuckets(withWeekend, { hours: 96, now: MON + HOUR, weekdaysOnly: true }), 1500);
check("and included when it is not",
      sumBuckets(withWeekend, { hours: 96, now: MON + HOUR, weekdaysOnly: false }), 5100);

// two sittings in the same hour accumulate
const twice = credit(credit({}, 600, MON), 600, MON + 60_000);
check("two credits in one hour add up", twice[hourKey(MON)], 1200);

// zero and nonsense credits are ignored rather than poisoning the ledger
check("a zero credit changes nothing", credit({ a: 1 }, 0), { a: 1 });
check("a negative credit changes nothing", credit({ a: 1 }, -50), { a: 1 });
check("NaN changes nothing", credit({ a: 1 }, NaN), { a: 1 });

// pruning keeps storage bounded but never drops anything still in the window
const old = { [hourKey(MON - 200 * HOUR)]: 999, [hourKey(MON)]: 1500 };
const pruned = pruneBuckets(old, { hours: 48, now: MON + HOUR });
check("ancient buckets are dropped", pruned[hourKey(MON - 200 * HOUR)], undefined);
check("in-window buckets survive pruning", pruned[hourKey(MON)], 1500);

// --- the verdict ------------------------------------------------------------

const under = verdict({ seconds: 600, budgetMinutes: 25, now: MON });
check("under budget is not over", under.over, false);
check("under budget reports what is left", under.remaining, 900);

const over = verdict({ seconds: 1600, budgetMinutes: 25, now: MON });
check("over budget is over", over.over, true);
check("over budget has nothing left", over.remaining, 0);

check("exactly at the budget is not yet over",
      verdict({ seconds: 1500, budgetMinutes: 25, now: MON }).over, false);
check("one second past it is",
      verdict({ seconds: 1501, budgetMinutes: 25, now: MON }).over, true);

const weekend = verdict({ seconds: 99999, budgetMinutes: 25, now: SAT });
check("the weekend is free when weekdaysOnly", weekend.over, false);
check("and says so", weekend.weekend, true);
check("but not when the budget runs every day",
      verdict({ seconds: 99999, budgetMinutes: 25, now: SAT, weekendsFree: false }).over, true);

// --- the monmon address -----------------------------------------------------

check("a bare host gets a scheme", normalizeBase("127.0.0.1:8788"), "http://127.0.0.1:8788");
check("a trailing slash is dropped", normalizeBase("http://127.0.0.1:8788/"), "http://127.0.0.1:8788");
check("whitespace is forgiven", normalizeBase("  http://127.0.0.1:8788  "), "http://127.0.0.1:8788");
check("empty stays empty", normalizeBase(""), "");
check("undefined stays empty", normalizeBase(undefined), "");
check("https is left alone", normalizeBase("https://host:1/"), "https://host:1");

console.log(fails ? `\n${fails} assertions failed` : "all assertions passed");
process.exit(fails ? 1 : 0);
