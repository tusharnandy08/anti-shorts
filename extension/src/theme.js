/* Applying the theme, once the real setting is known.

   Three states, not two. "system" is the absence of a choice, and it is
   represented as the absence of the attribute — that way the CSS media query
   is left to decide, and it keeps deciding as the OS switches at dusk without
   anything here having to listen for it. */

export const THEMES = ["system", "light", "dark"];

export function applyTheme(theme) {
  const value = THEMES.includes(theme) ? theme : "system";
  const root = document.documentElement;

  if (value === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", value);

  // Keep the synchronous mirror that theme-init.js reads in step. Written on
  // every apply rather than only on change, so a page that loads with a stale
  // or missing mirror quietly repairs it for next time.
  try {
    if (value === "system") localStorage.removeItem("bp-theme");
    else localStorage.setItem("bp-theme", value);
  } catch (e) {
    /* A mirror we cannot write costs a flash on the next load, nothing more. */
  }

  return value;
}
