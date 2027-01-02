/**
 * The one switch of the restyle (docs/restyle.md): Original v1, off unless the
 * build had NEXT_PUBLIC_ENIGMIC_UI_THEME=v1. Nothing a visitor does turns it on.
 *
 * It ends up as data-enigmic-theme="v1" on <html>. Styles read that (`v1:`
 * classes, app/restyle.css); code asks restyled().
 */

/** Exactly "v1": anything else, a typo included, is off. */
export function themeFor(value: string | undefined): "v1" | undefined {
  return value === "v1" ? "v1" : undefined;
}

// Written out in full: Next puts the value into the code in place of this name,
// the browser's included, so both sides draw the same page.
export const BUILD_THEME = themeFor(process.env.NEXT_PUBLIC_ENIGMIC_UI_THEME);

/** Is the new look on? In the browser the page says; on the server, the build. */
export function restyled(): boolean {
  if (typeof document === "undefined") return BUILD_THEME === "v1";
  return document.documentElement.dataset.enigmicTheme === "v1";
}
