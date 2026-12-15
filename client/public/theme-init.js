// Set the theme before first paint so there's no flash (a file, not inline, so the CSP can stay strict).
try {
  var t = localStorage.getItem("lcb-theme");
  if (!t) t = matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  document.documentElement.dataset.theme = t;
} catch (e) {
  document.documentElement.dataset.theme = "dark";
}
