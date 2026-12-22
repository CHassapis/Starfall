// The saved theme before the first paint (mirrors normalizeTheme in src/lib/themes.ts), so a Midnight or Slate page
// never flashes Porcelain while the app loads. A file, not an inline script, so the Content-Security-Policy needs no
// 'unsafe-inline' or hash for scripts. Loaded without defer/async from <head>: it runs before the body is painted.
(function () {
  var t = null;
  try { t = localStorage.getItem("starlights-ui-theme"); } catch (e) { /* storage unavailable */ }
  if (t === "dark") t = "midnight";
  if (t === "light") t = "porcelain";
  if (t === "system") t = window.matchMedia("(prefers-color-scheme: dark)").matches ? "midnight" : "porcelain";
  if (t !== "midnight" && t !== "slate") t = "porcelain";
  var root = document.documentElement, dark = t !== "porcelain";
  root.dataset.theme = t;
  root.classList.add(dark ? "dark" : "light");
  root.style.colorScheme = dark ? "dark" : "light";
  // the browser bar / installed app's title bar in the theme's background (lib/themes.ts THEMES[].colors[0])
  var bar = document.querySelector('meta[name="theme-color"]');
  if (bar) bar.setAttribute("content", t === "midnight" ? "#0c1628" : t === "slate" ? "#2d3e51" : "#f4f0e8");
})();
