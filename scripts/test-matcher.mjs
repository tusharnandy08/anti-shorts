// Pulls isShortsUrl() out of both background.js and content.js and asserts they
// agree on a table of real URLs. Run: node scripts/test-matcher.mjs
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "extension", "src");

function extract(file, name) {
  const text = readFileSync(join(SRC, file), "utf8");
  const start = text.indexOf(`function ${name}(`);
  if (start === -1) throw new Error(`${name} not found in ${file}`);

  // params: balance parentheses (default values may contain braces/parens)
  let i = text.indexOf("(", start), depth = 0, paramStart = i + 1;
  for (; i < text.length; i++) {
    if (text[i] === "(") depth++;
    else if (text[i] === ")" && --depth === 0) break;
  }
  const params = text.slice(paramStart, i);

  // body: balance braces from the first brace after the parameter list
  let open = text.indexOf("{", i);
  depth = 0;
  let j = open;
  for (; j < text.length; j++) {
    if (text[j] === "{") depth++;
    else if (text[j] === "}" && --depth === 0) break;
  }
  const body = text.slice(open, j + 1);

  const prelude = `
    const location = { href: "https://www.youtube.com/" };
    function isYouTubeHost(h) { return h === "youtube.com" || h.endsWith(".youtube.com"); }`;
  return new Function(`${prelude}\nreturn function(${params})${body}`)();
}

const bg = extract("background.js", "isShortsUrl");
const cs = extract("content.js", "isShortsUrl");

const CASES = [
  // [url, blocked-with-feeds-on]
  ["https://www.youtube.com/shorts/y7jpheT35bU", true],
  ["https://www.youtube.com/shorts/y7jpheT35bU?feature=share", true],
  ["https://youtube.com/shorts/abc123", true],
  ["https://m.youtube.com/shorts/abc123", true],
  ["https://music.youtube.com/shorts/abc", true],
  ["http://www.youtube.com/shorts/abc", true],
  ["https://www.youtube.com/shorts", true],
  ["https://www.youtube.com/shorts/", true],
  ["https://www.youtube.com/SHORTS/AbC", true],
  ["https://www.youtube.com/@someone/shorts", true],
  ["https://www.youtube.com/source/xyz/shorts", true],
  ["https://www.youtube.com/hashtag/shorts", true],
  ["https://www.youtube.com/watch?v=abc&shorts_ui=1", true],

  ["https://www.youtube.com/", false],
  ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", false],
  ["https://www.youtube.com/feed/subscriptions", false],
  ["https://www.youtube.com/results?search_query=shorts", false],
  ["https://www.youtube.com/playlist?list=PLshorts", false],
  ["https://notyoutube.com/shorts/abc", false],
  ["https://youtube.com.evil.example/shorts/abc", false],
  ["chrome-extension://abc/src/blocked.html?from=x", false],
  ["https://www.youtube.com/channel/UCshorts/videos", false]
];

let fails = 0;
for (const [url, want] of CASES) {
  for (const [label, fn, args] of [["background", bg, [url, { feeds: true }]], ["content", cs, [url, true]]]) {
    const got = fn(...args);
    if (got !== want) { fails++; console.error(`FAIL [${label}] ${url} → ${got}, want ${want}`); }
  }
}

// feeds:false must still block a real short, but let the bare feed through
const feedOff = [
  ["https://www.youtube.com/shorts/abc", true],
  ["https://www.youtube.com/hashtag/shorts", false]
];
for (const [url, want] of feedOff) {
  if (bg(url, { feeds: false }) !== want) { fails++; console.error(`FAIL [feeds off] ${url}`); }
  if (cs(url, false) !== want) { fails++; console.error(`FAIL [feeds off/content] ${url}`); }
}

const total = CASES.length * 2 + feedOff.length * 2;
console.log(fails ? `\n${fails}/${total} assertions failed` : `all ${total} assertions passed`);
process.exit(fails ? 1 : 0);
