(function () {
  "use strict";

  var THEME_KEY = "controle-vida-theme";
  var VALID = { auto: true, light: true, dark: true };

  function readTheme() {
    try {
      var val = localStorage.getItem(THEME_KEY);
      return VALID[val] ? val : "auto";
    } catch (e) {
      return "auto";
    }
  }

  function applyTheme(theme) {
    var mode = VALID[theme] ? theme : "auto";
    var root = document.documentElement;
    if (mode === "auto") {
      root.removeAttribute("data-theme");
    } else {
      root.setAttribute("data-theme", mode);
    }
    return mode;
  }

  function setTheme(theme) {
    var mode = applyTheme(theme);
    try {
      localStorage.setItem(THEME_KEY, mode);
    } catch (e) {}
    return mode;
  }

  function resolvedTheme() {
    var cur = readTheme();
    if (cur === "light" || cur === "dark") return cur;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }

  applyTheme(readTheme());

  window.addEventListener("storage", function (ev) {
    if (ev.key === THEME_KEY) {
      applyTheme(ev.newValue || "auto");
    }
  });

  window.addEventListener("message", function (ev) {
    if (ev.origin !== window.location.origin && window.location.protocol !== "file:") return;
    if (ev.data && ev.data.type === "cv-theme") {
      applyTheme(ev.data.theme);
    }
  });

  window.CVTheme = {
    KEY: THEME_KEY,
    get: readTheme,
    set: setTheme,
    apply: applyTheme,
    resolved: resolvedTheme
  };
})();
