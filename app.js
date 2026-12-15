(function () {
  "use strict";

  var TAB_KEY = "controle-vida-tab";
  var SIDEBAR_KEY = "controle-vida-sidebar-collapsed";

  var MODULES = [
    {
      id: "inicio",
      label: "Início",
      shortLabel: "Início",
      subtitle: "Painel com widgets",
      src: "modules/inicio/index.html",
      eager: true,
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/></svg>'
    },
    {
      id: "trabalho",
      label: "Trabalho",
      shortLabel: "Trabalho",
      subtitle: "Metas, RV & Retornos",
      src: "modules/trabalho/index.html",
      eager: false,
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/><path d="M2 13h20"/></svg>'
    },
    {
      id: "financeiro",
      label: "Financeiro",
      shortLabel: "Finanças",
      subtitle: "Receitas, gastos & saldo",
      src: "modules/financeiro/index.html",
      eager: false,
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>'
    },
    {
      id: "saude",
      label: "Saúde",
      shortLabel: "Saúde",
      subtitle: "Diário, exercícios & água",
      src: "modules/saude/index.html",
      eager: false,
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.5-1.4 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.1 3 5.5l7 7Z"/></svg>'
    },
    {
      id: "metas",
      label: "Metas",
      shortLabel: "Metas",
      subtitle: "Objetivos & progresso",
      src: "modules/metas-notas/index.html?view=metas",
      eager: false,
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>'
    },
    {
      id: "notas",
      label: "Notas",
      shortLabel: "Notas",
      subtitle: "Cofre, pastas & grafo",
      src: "modules/metas-notas/index.html?view=notas",
      eager: false,
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>'
    }
  ];

  var mainNav = document.getElementById("mainNav");
  var bottomNav = document.getElementById("bottomNav");
  var stage = document.getElementById("stage");
  var mobileTitle = document.getElementById("mobileTitle");

  var frames = {};
  var activeId = resolveInitialTab();

  function resolveInitialTab() {
    var hash = (window.location.hash || "").replace(/^#/, "");
    if (hash === "metas-notas") hash = "metas";
    if (MODULES.some(function (m) { return m.id === hash; })) return hash;
    try {
      var saved = localStorage.getItem(TAB_KEY);
      if (saved === "metas-notas") saved = "metas";
      if (MODULES.some(function (m) { return m.id === saved; })) return saved;
    } catch (e) {}
    return "inicio";
  }

  function ensureFrame(mod) {
    if (frames[mod.id]) return frames[mod.id];
    var iframe = document.createElement("iframe");
    iframe.className = "module-frame";
    iframe.src = mod.src;
    iframe.title = mod.label;
    iframe.hidden = mod.id !== activeId;
    iframe.addEventListener("load", function () {
      broadcastTheme(window.CVTheme ? window.CVTheme.get() : "auto");
    });
    stage.appendChild(iframe);
    frames[mod.id] = iframe;
    return iframe;
  }

  function buildNav() {
    MODULES.forEach(function (mod) {
      var sideBtn = document.createElement("button");
      sideBtn.type = "button";
      sideBtn.className = "nav-item";
      sideBtn.setAttribute("role", "tab");
      sideBtn.dataset.tab = mod.id;
      sideBtn.title = mod.label;
      sideBtn.innerHTML =
        '<span class="nav-ico" aria-hidden="true">' + mod.icon + "</span>" +
        '<span class="nav-txt"><b>' + mod.label + "</b><small>" + mod.subtitle + "</small></span>";
      sideBtn.addEventListener("click", function () { selectTab(mod.id); });
      mainNav.appendChild(sideBtn);

      var botBtn = document.createElement("button");
      botBtn.type = "button";
      botBtn.className = "bnav-item";
      botBtn.setAttribute("role", "tab");
      botBtn.dataset.tab = mod.id;
      botBtn.innerHTML =
        '<span class="nav-ico" aria-hidden="true">' + mod.icon + "</span>" +
        "<span>" + mod.shortLabel + "</span>";
      botBtn.addEventListener("click", function () { selectTab(mod.id); });
      bottomNav.appendChild(botBtn);
    });
  }

  function selectTab(id) {
    var mod = MODULES.find(function (m) { return m.id === id; }) || MODULES[0];
    activeId = mod.id;

    try { localStorage.setItem(TAB_KEY, activeId); } catch (e) {}
    if (window.location.hash !== "#" + activeId) {
      history.replaceState(null, "", "#" + activeId);
    }

    ensureFrame(mod);

    Object.keys(frames).forEach(function (key) {
      frames[key].hidden = key !== activeId;
    });

    document.querySelectorAll("[data-tab]").forEach(function (el) {
      el.setAttribute("aria-selected", el.dataset.tab === activeId ? "true" : "false");
    });

    mobileTitle.textContent = mod.label;
    document.title = mod.label + " • Controle Vida";

    if (activeId === "inicio" && frames.inicio) {
      try { frames.inicio.contentWindow.postMessage({ type: "cv-refresh" }, "*"); } catch (e) {}
    }
  }

  /* Tema */
  var THEME_CYCLE = ["auto", "light", "dark"];
  var THEME_META = {
    auto: { ico: "🌓", lbl: "Tema: Auto" },
    light: { ico: "☀️", lbl: "Tema: Claro" },
    dark: { ico: "🌙", lbl: "Tema: Escuro" }
  };

  function broadcastTheme(theme) {
    Object.keys(frames).forEach(function (k) {
      try {
        frames[k].contentWindow.postMessage({ type: "cv-theme", theme: theme }, "*");
      } catch (e) {}
    });
  }

  function refreshThemeUI() {
    var cur = window.CVTheme ? window.CVTheme.get() : "auto";
    var meta = THEME_META[cur] || THEME_META.auto;
    var btnTheme = document.getElementById("btnTheme");
    var btnThemeMob = document.getElementById("btnThemeMob");
    document.getElementById("themeIco").textContent = meta.ico;
    document.getElementById("themeLbl").textContent = meta.lbl;
    if (btnThemeMob) btnThemeMob.textContent = meta.ico;
    if (btnTheme) {
      btnTheme.setAttribute("aria-label", meta.lbl);
      btnTheme.title = meta.lbl;
    }
  }

  /* Barra lateral retrátil */
  var appShell = document.getElementById("appShell");
  var btnToggleSidebar = document.getElementById("btnToggleSidebar");

  function applySidebarState(collapsed) {
    if (!appShell || !btnToggleSidebar) return;
    appShell.classList.toggle("sidebar-collapsed", collapsed);
    btnToggleSidebar.setAttribute("aria-expanded", String(!collapsed));
    var label = collapsed ? "Expandir barra lateral" : "Recolher barra lateral";
    btnToggleSidebar.setAttribute("aria-label", label);
    btnToggleSidebar.title = label;
  }

  function initSidebar() {
    var collapsed = false;
    try {
      collapsed = localStorage.getItem(SIDEBAR_KEY) === "1";
    } catch (e) {}
    applySidebarState(collapsed);
    if (btnToggleSidebar) {
      btnToggleSidebar.addEventListener("click", function () {
        var next = !appShell.classList.contains("sidebar-collapsed");
        applySidebarState(next);
        try {
          localStorage.setItem(SIDEBAR_KEY, next ? "1" : "0");
        } catch (e) {}
      });
    }
  }

  function cycleTheme() {
    if (!window.CVTheme) return;
    var cur = window.CVTheme.get();
    var next = THEME_CYCLE[(THEME_CYCLE.indexOf(cur) + 1) % THEME_CYCLE.length];
    window.CVTheme.set(next);
    refreshThemeUI();
    broadcastTheme(next);
  }

  document.getElementById("btnTheme").addEventListener("click", cycleTheme);
  document.getElementById("btnThemeMob").addEventListener("click", cycleTheme);

  /* Modal Backup */
  var mdBackup = document.getElementById("mdBackup");
  var bkMsg = document.getElementById("bkMsg");

  function openBackup() {
    bkMsg.hidden = true;
    mdBackup.hidden = false;
  }

  function closeBackup() {
    mdBackup.hidden = true;
  }

  function showBkMsg(kind, text) {
    bkMsg.className = "modal-msg " + kind;
    bkMsg.textContent = text;
    bkMsg.hidden = false;
  }

  document.getElementById("btnBackup").addEventListener("click", openBackup);
  document.getElementById("btnBackupMob").addEventListener("click", openBackup);
  document.getElementById("bkClose").addEventListener("click", closeBackup);
  mdBackup.addEventListener("click", function (ev) {
    if (ev.target === mdBackup) closeBackup();
  });

  document.getElementById("bkExport").addEventListener("click", function () {
    try {
      var incEl = document.getElementById("bkIncludeSecrets");
      var incSecrets = !!(incEl && incEl.checked);
      var n = window.CVBackup.exportJson(incSecrets);
      showBkMsg("ok", "Backup exportado com sucesso (" + n + " registros" + (incSecrets ? ", incluindo chaves/tokens" : ", sem chaves/tokens privados") + ").");
    } catch (e) {
      showBkMsg("err", "Erro ao exportar backup: " + e.message);
    }
  });

  document.getElementById("bkFile").addEventListener("change", function (ev) {
    var file = ev.target.files && ev.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var count = window.CVBackup.importJsonText(String(reader.result || ""));
        showBkMsg("ok", "Backup importado (" + count + " chaves). Recarregando módulos...");
        Object.keys(frames).forEach(function (k) {
          try { frames[k].contentWindow.location.reload(); } catch (e) {}
        });
      } catch (err) {
        showBkMsg("err", err.message || "Falha ao importar arquivo JSON.");
      }
    };
    reader.readAsText(file);
    ev.target.value = "";
  });

  /* Atalhos Alt+1..4 e Esc */
  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape" && !mdBackup.hidden) {
      closeBackup();
      return;
    }
    if (ev.altKey && !ev.ctrlKey && !ev.metaKey) {
      var idx = Number(ev.key) - 1;
      if (idx >= 0 && idx < MODULES.length) {
        ev.preventDefault();
        selectTab(MODULES[idx].id);
      }
    }
  });

  window.addEventListener("hashchange", function () {
    var h = (window.location.hash || "").replace(/^#/, "");
    if (MODULES.some(function (m) { return m.id === h; }) && h !== activeId) {
      selectTab(h);
    }
  });

  window.addEventListener("message", function (ev) {
    if (window.location.origin !== "null" && ev.origin !== window.location.origin) return;
    if (!ev || !ev.data || ev.data.type !== "cv-nav") return;
    var target = String(ev.data.tab || "");
    if (MODULES.some(function (m) { return m.id === target; })) {
      selectTab(target);
    }
  });

  /* Boot */
  initSidebar();
  buildNav();
  var saudeWaterReminderActive = false;
  try {
    var rawSaude = JSON.parse(localStorage.getItem("saude_controle_v1") || "null");
    saudeWaterReminderActive = !!(rawSaude && rawSaude.waterReminder && rawSaude.waterReminder.enabled);
  } catch (e) {}
  MODULES.forEach(function (mod) {
    if (mod.eager || (mod.id === "saude" && saudeWaterReminderActive)) ensureFrame(mod);
  });
  selectTab(activeId);
  refreshThemeUI();

  var isNativeShell = (navigator.userAgent && navigator.userAgent.indexOf("Electron") !== -1) || !!window.Capacitor;
  if (!isNativeShell && "serviceWorker" in navigator && (window.location.protocol === "https:" || window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")) {
    var hadController = !!navigator.serviceWorker.controller;
    var swReloading = false;
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (!hadController || swReloading) return;
      swReloading = true;
      window.location.reload();
    });
    navigator.serviceWorker.register("sw.js").catch(function () {});
  }
})();
