/* The theme is three-state, and the third state is the one that breaks:
   "system" must be the *absence* of an attribute, not an attribute saying
   "system", or the CSS media query never gets to decide. */

import { readFileSync } from "node:fs";

let failures = 0;
function check(what, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { failures++; console.error(`FAIL  ${what}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`); }
}

// --- a DOM small enough to hold in one hand ---------------------------------

let attrs = {};
let store = {};
globalThis.document = {
  documentElement: {
    setAttribute: (k, v) => { attrs[k] = v; },
    removeAttribute: (k) => { delete attrs[k]; },
    getAttribute: (k) => (k in attrs ? attrs[k] : null)
  }
};
globalThis.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: (k) => { delete store[k]; }
};

function reset() { attrs = {}; store = {}; }

const { applyTheme, THEMES } = await import("../extension/src/theme.js");

// --- what each choice does --------------------------------------------------

reset();
check("dark sets the attribute", applyTheme("dark"), "dark");
check("  and the DOM agrees", attrs["data-theme"], "dark");
check("  and the mirror is written", store["bp-theme"], "dark");

check("light sets the attribute", applyTheme("light"), "light");
check("  and the DOM agrees", attrs["data-theme"], "light");
check("  and the mirror is written", store["bp-theme"], "light");

// The one that matters. An attribute of "system" would win over the media
// query and pin the page to the light :root palette forever.
check("system returns system", applyTheme("system"), "system");
check("  and removes the attribute", attrs["data-theme"], undefined);
check("  and clears the mirror", store["bp-theme"], undefined);

// --- junk in, sane out ------------------------------------------------------

reset();
applyTheme("dark");
check("an unknown theme falls back to system", applyTheme("chartreuse"), "system");
check("  and does not leave the old attribute behind", attrs["data-theme"], undefined);
check("undefined falls back to system", applyTheme(undefined), "system");
check("THEMES lists exactly the three", THEMES, ["system", "light", "dark"]);

// --- the mirror survives storage being unavailable --------------------------

reset();
globalThis.localStorage = {
  getItem: () => { throw new Error("denied"); },
  setItem: () => { throw new Error("denied"); },
  removeItem: () => { throw new Error("denied"); }
};
check("a dead localStorage does not stop the repaint", applyTheme("dark"), "dark");
check("  the attribute is still set", attrs["data-theme"], "dark");

// --- theme-init.js must stay synchronous and standalone ---------------------

const init = readFileSync(new URL("../extension/src/theme-init.js", import.meta.url), "utf8");
// Comments in this file discuss chrome.storage and modules at length; the
// assertions are about what it *does*, so strip them before looking.
const initCode = init.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
check("theme-init.js has no imports (must be a classic script)",
      /\bimport\s|\bexport\s/.test(initCode), false);
check("theme-init.js does not touch chrome.storage (it is async)",
      /chrome\.storage/.test(initCode), false);
check("theme-init.js reads the same key theme.js writes",
      init.includes("bp-theme"), true);

// theme-init only ever paints an explicit choice. If it wrote "system" as an
// attribute, or painted on a missing mirror, it would defeat the media query.
check("theme-init.js only acts on light or dark",
      /saved === "dark" \|\| saved === "light"/.test(init), true);

// --- every colour in the CSS comes from a token -----------------------------

const css = readFileSync(new URL("../extension/src/blocked.css", import.meta.url), "utf8");
const body = css.slice(css.indexOf("* { box-sizing"));   // past the palettes
const literals = body.match(/#[0-9a-fA-F]{3,8}\b/g) || [];
check("no hardcoded colours outside the palette blocks", literals, []);

// Both explicit themes must define every token the light :root does, or a
// switch to dark would inherit a light value for whatever was forgotten.
const tokensOf = (block) => (block.match(/--[a-z-]+(?=:)/g) || []).sort();
const rootBlock = css.slice(css.indexOf(":root {"), css.indexOf("}"));
const darkBlock = css.slice(css.indexOf(':root[data-theme="dark"］'.replace("］", "]")));
check("the dark override defines every token light does",
      tokensOf(darkBlock.slice(0, darkBlock.indexOf("}"))), tokensOf(rootBlock));

const mq = css.slice(css.indexOf('@media (prefers-color-scheme: dark)'));
const mqBlock = mq.slice(mq.indexOf('{', mq.indexOf(':root:not')), mq.indexOf('\n  }'));
check("the media query defines every token too", tokensOf(mqBlock), tokensOf(rootBlock));

console.log(failures ? `\n${failures} failed` : "all assertions passed");
process.exit(failures ? 1 : 0);
