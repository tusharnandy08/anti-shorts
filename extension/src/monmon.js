/* Client for monmon's local API — https://github.com/  (see README)

   monmon is a separate program that runs on your Mac and records which app is
   frontmost and which tab your browser is showing. If you have it, it can tell
   this extension how long you have spent on Netflix — across every browser and
   the desktop app, not just this one — and the budget gets to be honest.

   Everything here is optional. With no monmon configured, or with monmon down,
   `fetchUsage` returns null and the extension falls back to its own ledger. It
   never blocks *because* it could not reach monmon: a tool you cannot ask is
   not evidence that you are over budget. */

const TIMEOUT_MS = 2500;
const CACHE_MS = 45_000;

let cache = { at: 0, value: null };

/** Normalise whatever the user pasted into a base URL we can build on. */
export function normalizeBase(raw) {
  const trimmed = (raw || "").trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  if (!/^https?:\/\//i.test(trimmed)) return "http://" + trimmed;
  return trimmed;
}

async function getJson(url, token, signal) {
  const res = await fetch(url, {
    signal,
    // The token goes in a header rather than the query string: query strings
    // have a way of ending up in logs and history, and this one is a key.
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    cache: "no-store",
    credentials: "omit"
  });
  if (!res.ok) {
    const err = new Error(`monmon returned ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

/** Is monmon reachable at all? Used by the options page's "Test" button. */
export async function ping({ url, token }) {
  const base = normalizeBase(url);
  if (!base) return { ok: false, reason: "no-url" };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    await getJson(`${base}/api/ping`, null, ctrl.signal);
  } catch {
    return { ok: false, reason: "unreachable" };
  } finally {
    clearTimeout(timer);
  }

  // Reachable. Now find out whether the token actually opens anything — a
  // green light that only proves the port is listening would be a lie.
  const ctrl2 = new AbortController();
  const timer2 = setTimeout(() => ctrl2.abort(), TIMEOUT_MS);
  try {
    const body = await getJson(
      `${base}/api/usage?domain=netflix.com&hours=48`, token, ctrl2.signal);
    return { ok: true, seconds: body.seconds, collectorAge: body.collector_age };
  } catch (e) {
    if (e.status === 401) return { ok: false, reason: "bad-token" };
    return { ok: false, reason: "error" };
  } finally {
    clearTimeout(timer2);
  }
}

/**
 * Seconds spent on Netflix in the window, or null if monmon cannot say.
 *
 * Cached briefly: navigation events arrive in bursts, and asking a local
 * server the same question five times in one second helps nobody.
 */
export async function fetchUsage({ url, token, hours = 48, weekdaysOnly = true },
                                 { force = false, now = Date.now() } = {}) {
  const base = normalizeBase(url);
  if (!base || !token) return null;
  if (!force && now - cache.at < CACHE_MS) return cache.value;

  const params = new URLSearchParams({
    domain: "netflix.com",
    app: "Netflix",
    hours: String(hours),
    weekdays: weekdaysOnly ? "1" : "0"
  });

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let body;
  try {
    body = await getJson(`${base}/api/usage?${params}`, token, ctrl.signal);
  } catch {
    // Do not cache a failure as a zero — that would silently hand back the
    // whole budget every time monmon hiccups. Cache the *absence* instead, so
    // callers fall through to the local ledger.
    cache = { at: now, value: null };
    return null;
  } finally {
    clearTimeout(timer);
  }

  // The collector can be stopped while the API keeps answering. Time nobody
  // recorded looks exactly like time nobody spent, so treat a long silence as
  // "monmon cannot say" rather than as a zero.
  const stale = body.collector_age != null && body.collector_age > 900;
  const value = stale ? null : {
    seconds: body.seconds,
    collectorAge: body.collector_age
  };
  cache = { at: now, value };
  return value;
}

export function clearCache() {
  cache = { at: 0, value: null };
}
