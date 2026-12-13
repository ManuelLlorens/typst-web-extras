// Title bar colour of typst.app installed as an app. Chrome paints it with
// <meta name="theme-color">, which the page's HTML sets to the light colour;
// Typst's inline script sets <html data-theme> from its saved settings right
// away, but only changes the meta when React has mounted (and not when the
// "system" theme follows a change of the OS). So the bar started light with a
// dark theme. This keeps the meta in step with data-theme from the start, with
// Typst's own colours and rule (isLightTheme).
(() => {
  const dark = matchMedia("(prefers-color-scheme: dark)");

  function colorFor(theme) {
    if (theme === "light" || theme === "tub" || (theme === "system" && !dark.matches)) return "#eff0f3";
    if (theme === "start23") return "#2e2934";
    if (theme === "ubuntu") return "#060305";
    return "#2a2934";
  }

  function sync() {
    const theme = document.documentElement.getAttribute("data-theme");
    const meta = document.querySelector('meta[name="theme-color"]');
    if (!theme || !meta) return;
    const color = colorFor(theme);
    if (meta.getAttribute("content") !== color) meta.setAttribute("content", color);
  }

  // While React loads, the page shows a placeholder (.app-root-dummy) with
  // inline styles that darken :root and the placeholder for dark themes but
  // leave body{background:#eff0f3}: the 64px on the left and the 40px on top
  // (sidebar and menu bar) flashed white. Same colours as that inline style,
  // only while the placeholder is there.
  const DARK = '[data-theme="dark"], [data-theme="christmas"]';
  const style = document.createElement("style");
  style.textContent = `
:root:is(${DARK}) body:has(> #app-root > .app-root-dummy) { background: #2a2934 !important; }
:root[data-theme="start23"] body:has(> #app-root > .app-root-dummy) { background: #2e2934 !important; }
:root[data-theme="ubuntu"] body:has(> #app-root > .app-root-dummy) { background: #060305 !important; }
@media (prefers-color-scheme: dark) {
  :root[data-theme="system"] body:has(> #app-root > .app-root-dummy) { background: #2a2934 !important; }
}
`;
  document.documentElement.appendChild(style); // no <head> yet at document_start

  // Until the meta exists (the head is still being parsed), watch the whole
  // document; then only data-theme and the meta itself.
  const early = new MutationObserver(() => {
    sync();
    if (document.querySelector('meta[name="theme-color"]')) watch();
  });
  early.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-theme"] });

  let watching = false;
  function watch() {
    if (watching) return;
    watching = true;
    early.disconnect();
    const meta = document.querySelector('meta[name="theme-color"]');
    const later = new MutationObserver(sync);
    later.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    later.observe(meta, { attributes: true, attributeFilter: ["content"] });
    dark.addEventListener("change", sync);
    sync();
  }
  document.addEventListener("DOMContentLoaded", () => {
    if (document.querySelector('meta[name="theme-color"]')) watch();
    else early.disconnect(); // no meta: nothing to keep in step
  });
})();
