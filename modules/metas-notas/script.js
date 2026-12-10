(function () {
  "use strict";

  var METAS_KEY = "metas-pessoais-v1";
  var NOTAS_KEY = "notas-diarias-v1";
  var FOLDERS_KEY = "notas-pastas-v1";
  var DRIVE_IMG_KEY = "notas-drive-images-v1";
  var DRIVE_CFG_KEY = "notas-drive-sync-cfg-v1";
  var DRIVE_ROOT_FOLDER_ID = "1Zt7yi8W7zl4sHOEoj4OEUKEZZ0gpQpGY";
  var FOLDER_COLORS = ["#2A5C43", "#7C5CFA", "#E08A2E", "#0a5ad6", "#DC4C4C", "#0D9488", "#6D28D9", "#122B22"];

  function loadJson(key, fallback) {
    try {
      var parsed = JSON.parse(localStorage.getItem(key) || "null");
      return Array.isArray(parsed) ? parsed : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }

  function uid(prefix) {
    return (prefix || "") + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function esc(str) {
    return String(str || "").replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function normTitle(str) {
    return String(str || "").trim().toLowerCase();
  }

  function fmtDate(iso) {
    if (!iso) return "Sem prazo";
    var parts = iso.split("-");
    return parts.length === 3 ? parts[2] + "/" + parts[1] + "/" + parts[0] : iso;
  }

  function fmtRelativeTime(ts) {
    if (!ts) return "";
    var d = new Date(ts);
    var dd = String(d.getDate()).padStart(2, "0");
    var mm = String(d.getMonth() + 1).padStart(2, "0");
    var hh = String(d.getHours()).padStart(2, "0");
    var mi = String(d.getMinutes()).padStart(2, "0");
    return "Atualizado " + dd + "/" + mm + " " + hh + ":" + mi;
  }

  /* ===== ESTADO (Local-First em localStorage + atualização direta dos arquivos no Google Drive) ===== */
  var metas = loadJson(METAS_KEY, []);
  var folders = loadJson(FOLDERS_KEY, []);
  var notas = loadJson(NOTAS_KEY, []);
  var driveImages = {};
  try {
    var savedImgs = JSON.parse(localStorage.getItem(DRIVE_IMG_KEY) || "null");
    if (savedImgs && typeof savedImgs === "object") driveImages = savedImgs;
  } catch (e) {}

  function saveVaultCache() {
    saveJson(NOTAS_KEY, notas);
    saveJson(FOLDERS_KEY, folders);
    try { localStorage.setItem(DRIVE_IMG_KEY, JSON.stringify(driveImages)); } catch (e) {}
  }

  var driveCfg = { url: "", token: "", lastSync: 0 };
  try {
    var savedDr = JSON.parse(localStorage.getItem(DRIVE_CFG_KEY) || "null");
    if (savedDr && typeof savedDr === "object") {
      driveCfg = {
        url: String(savedDr.url || ""),
        token: String(savedDr.token || ""),
        lastSync: Number(savedDr.lastSync) || 0
      };
    }
  } catch (e) {}

  function saveDriveCfg() {
    try { localStorage.setItem(DRIVE_CFG_KEY, JSON.stringify(driveCfg)); } catch (e) {}
  }

  var activeSub = "metas";
  var activeFolder = "";
  var activeNoteId = notas.length ? notas[0].id : null;
  var openTabIds = activeNoteId ? [activeNoteId] : [];
  var navHistory = activeNoteId ? [activeNoteId] : [];
  var navIndex = activeNoteId ? 0 : -1;
  var collapsedFolders = {};
  folders.forEach(function (f) {
    if (f.split("/").length > 1) collapsedFolders[f] = true;
  });
  var expTab = "files";
  var noteMode = "edit";
  var activeLineIdx = -1;
  var inspectorOpen = window.innerWidth >= 1120;
  var explorerOpen = window.innerWidth >= 820;

  /* ===== ABAS PRINCIPAIS DO MÓDULO ===== */
  var tabMetas = document.getElementById("tabMetas");
  var tabNotas = document.getElementById("tabNotas");
  var viewMetas = document.getElementById("viewMetas");
  var viewNotas = document.getElementById("viewNotas");
  var mnTitle = document.getElementById("mnTitle");
  var mnSub = document.getElementById("mnSub");
  var mnSummary = document.getElementById("mnSummary");

  function switchSub(sub) {
    activeSub = sub;
    var isMetas = sub === "metas";
    document.body.classList.toggle("view-notas", !isMetas);
    tabMetas.setAttribute("aria-selected", String(isMetas));
    tabNotas.setAttribute("aria-selected", String(!isMetas));
    viewMetas.hidden = !isMetas;
    viewNotas.hidden = isMetas;
    mnTitle.textContent = isMetas ? "Metas Pessoais" : "Notas & Grafo";
    mnSub.textContent = isMetas
      ? "Organize seus objetivos de curto, médio e longo prazo com progresso claro."
      : "Pastas, links [[entre notas]], checklists e mapa visual de conexões.";
    updateSummary();
    if (!isMetas) {
      applyPanelLayout();
      if (noteMode === "graph") {
        requestAnimationFrame(initGraphSimulation);
      } else {
        requestAnimationFrame(renderLocalGraph);
      }
    }
  }

  function updateSummary() {
    if (activeSub === "metas") {
      var ativas = metas.filter(function (m) { return m.progresso < 100; }).length;
      mnSummary.textContent = ativas + (ativas === 1 ? " meta ativa" : " metas ativas");
    } else {
      mnSummary.textContent = notas.length + (notas.length === 1 ? " nota no cofre" : " notas no cofre");
      var vc = document.getElementById("obsVaultCount");
      if (vc) vc.textContent = "Cofre (" + notas.length + ")";
    }
  }

  tabMetas.addEventListener("click", function () { switchSub("metas"); });
  tabNotas.addEventListener("click", function () { switchSub("notas"); });

  /* ===== METAS PESSOAIS (100% PRESERVADO) ===== */
  var metasList = document.getElementById("metasList");
  var metaFilter = document.getElementById("metaFilter");

  function renderMetas() {
    var filter = metaFilter.value;
    var items = metas.filter(function (m) {
      if (filter === "ativas") return m.progresso < 100;
      if (filter === "concluidas") return m.progresso >= 100;
      return true;
    });

    if (!items.length) {
      metasList.innerHTML = '<div class="empty">Nenhuma meta encontrada nesta visualização.</div>';
      updateSummary();
      return;
    }

    metasList.innerHTML = items.map(function (m) {
      var done = m.progresso >= 100;
      return (
        '<article class="goal-card ' + (done ? "done" : "") + '" data-id="' + esc(m.id) + '">' +
          '<div class="card-top">' +
            '<h3 class="card-title">' + esc(m.titulo) + "</h3>" +
            '<span class="tag">' + esc(m.categoria) + "</span>" +
          "</div>" +
          '<div class="goal-meta">' +
            "<span>Prazo: " + esc(fmtDate(m.prazo)) + "</span>" +
            "<strong>" + m.progresso + "%</strong>" +
          "</div>" +
          '<div class="bar"><i style="width:' + m.progresso + '%"></i></div>' +
          '<div class="card-acts">' +
            '<div class="step-btns">' +
              '<button type="button" class="btn sm" data-act="dec">-10%</button>' +
              '<button type="button" class="btn sm" data-act="inc">+10%</button>' +
              (done
                ? '<button type="button" class="btn sm" data-act="reopen">Reabrir</button>'
                : '<button type="button" class="btn sm ok" data-act="done">Concluir</button>') +
            "</div>" +
            '<button type="button" class="btn sm danger" data-act="del" aria-label="Excluir meta">Excluir</button>' +
          "</div>" +
        "</article>"
      );
    }).join("");

    updateSummary();
  }

  document.getElementById("formMeta").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var titulo = document.getElementById("metaTitulo").value.trim();
    if (!titulo) return;
    metas.unshift({
      id: uid("m_"),
      titulo: titulo,
      categoria: document.getElementById("metaCat").value,
      prazo: document.getElementById("metaPrazo").value,
      progresso: 0,
      criadoEm: Date.now()
    });
    saveJson(METAS_KEY, metas);
    ev.target.reset();
    renderMetas();
  });

  metaFilter.addEventListener("change", renderMetas);

  metasList.addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-act]");
    if (!btn) return;
    var card = btn.closest("[data-id]");
    var id = card && card.dataset.id;
    var idx = metas.findIndex(function (m) { return m.id === id; });
    if (idx < 0) return;

    var act = btn.dataset.act;
    if (act === "inc") metas[idx].progresso = Math.min(100, metas[idx].progresso + 10);
    else if (act === "dec") metas[idx].progresso = Math.max(0, metas[idx].progresso - 10);
    else if (act === "done") metas[idx].progresso = 100;
    else if (act === "reopen") metas[idx].progresso = 50;
    else if (act === "del") metas.splice(idx, 1);

    saveJson(METAS_KEY, metas);
    renderMetas();
  });

  /* ===== NOTAS ESTILO OBSIDIAN × V22 (COM SUBPASTAS ANINHADAS + GOOGLE DRIVE) ===== */
  function rootFolderName(path) {
    if (!path) return "";
    return String(path).split("/")[0];
  }

  function folderColor(name) {
    var root = rootFolderName(name);
    if (!root) return FOLDER_COLORS[0];
    var roots = [];
    folders.forEach(function (f) {
      var r = rootFolderName(f);
      if (r && roots.indexOf(r) === -1) roots.push(r);
    });
    var idx = roots.indexOf(root);
    if (idx < 0) idx = 0;
    return FOLDER_COLORS[idx % FOLDER_COLORS.length];
  }

  function ensureFolderInList(path) {
    var clean = String(path || "").replace(/^\/+|\/+$/g, "");
    if (!clean) return "";
    var parts = clean.split("/");
    var acc = "";
    parts.forEach(function (p) {
      acc = acc ? acc + "/" + p : p;
      if (folders.indexOf(acc) === -1) folders.push(acc);
    });
    return clean;
  }

  function expandFolderAncestors(path) {
    if (!path) return;
    var parts = String(path).split("/");
    var acc = "";
    parts.forEach(function (p) {
      acc = acc ? acc + "/" + p : p;
      collapsedFolders[acc] = false;
    });
  }

  function extractWikiLinks(text) {
    var out = [];
    var seen = {};
    String(text || "").replace(/\[\[([^\]]+)\]\]/g, function (_, inner) {
      var clean = inner.split("|")[0].trim();
      var key = normTitle(clean);
      if (clean && !seen[key]) {
        seen[key] = true;
        out.push(clean);
      }
    });
    return out;
  }

  function extractTags(text) {
    var out = [];
    var seen = {};
    String(text || "").replace(/(^|\s)#([a-zA-ZÀ-ÿ0-9_-]{2,30})/g, function (_, __, tag) {
      var low = tag.toLowerCase();
      if (!seen[low]) {
        seen[low] = true;
        out.push("#" + low);
      }
    });
    return out;
  }

  function findNoteByTitle(title) {
    var key = normTitle(title);
    return notas.find(function (n) { return normTitle(n.titulo) === key; }) || null;
  }

  function findNoteById(id) {
    return notas.find(function (n) { return n.id === id; }) || null;
  }

  function getActiveNote() {
    return findNoteById(activeNoteId);
  }

  function getBacklinks(note) {
    if (!note) return [];
    var myKey = normTitle(note.titulo);
    return notas.filter(function (other) {
      if (other.id === note.id) return false;
      return extractWikiLinks(other.texto).some(function (t) { return normTitle(t) === myKey; });
    });
  }

  function openNoteById(id, skipHistory) {
    var note = findNoteById(id);
    if (!note) return;
    activeNoteId = note.id;
    activeFolder = note.folder || "Geral";
    activeLineIdx = -1;
    if (openTabIds.indexOf(note.id) === -1) {
      openTabIds.push(note.id);
    }
    if (!skipHistory) {
      if (navHistory[navIndex] !== note.id) {
        navHistory = navHistory.slice(0, navIndex + 1);
        navHistory.push(note.id);
        navIndex = navHistory.length - 1;
      }
    }
    if (noteMode === "graph") setNoteMode("edit");
    if (window.innerWidth <= 1120) {
      closeMobileDrawers();
    }
    renderVault();
  }

  function closeTab(id) {
    var idx = openTabIds.indexOf(id);
    if (idx === -1) return;
    openTabIds.splice(idx, 1);
    if (activeNoteId === id) {
      var nextId = openTabIds[idx] || openTabIds[idx - 1] || null;
      activeNoteId = nextId;
      activeLineIdx = -1;
    }
    renderVault();
  }

  function openOrCreateNoteByTitle(title, folderOverride) {
    var existing = findNoteByTitle(title);
    if (existing) {
      openNoteById(existing.id);
      return;
    }
    var targetFolder = folderOverride !== undefined ? ensureFolderInList(folderOverride) : ensureFolderInList(activeFolder);
    var newNote = {
      id: uid("n_"),
      driveId: "",
      titulo: title.trim(),
      folder: targetFolder,
      fixada: false,
      criadoEm: Date.now(),
      atualizadoEm: Date.now(),
      texto: "# " + title.trim() + "\n\n"
    };
    notas.unshift(newNote);
    saveVaultCache();
    expandFolderAncestors(targetFolder);
    openNoteById(newNote.id);
    driveSaveNote(newNote);
  }

  function createNewNote(defaultTitle, folderOverride) {
    var targetFolder = folderOverride !== undefined ? ensureFolderInList(folderOverride) : ensureFolderInList(activeFolder);
    var baseTitle = defaultTitle || ("Nova Nota " + (notas.length + 1));
    var n = {
      id: uid("n_"),
      driveId: "",
      titulo: baseTitle,
      folder: targetFolder,
      fixada: false,
      criadoEm: Date.now(),
      atualizadoEm: Date.now(),
      texto: ""
    };
    notas.unshift(n);
    saveVaultCache();
    expandFolderAncestors(targetFolder);
    openNoteById(n.id);
    if (noteMode !== "edit") setNoteMode("edit");
    scheduleDriveSave(n);
    var titleEl = document.getElementById("noteTitleInput");
    if (titleEl) {
      titleEl.focus();
      titleEl.select();
    }
  }

  function openDailyNote() {
    var now = new Date();
    var yyyy = now.getFullYear();
    var mm = String(now.getMonth() + 1).padStart(2, "0");
    var dd = String(now.getDate()).padStart(2, "0");
    var title = yyyy + "-" + mm + "-" + dd;
    var existing = findNoteByTitle(title);
    if (existing) {
      openNoteById(existing.id);
      return;
    }
    ensureFolderInList("Diário");
    var n = {
      id: uid("n_"),
      driveId: "",
      titulo: title,
      folder: "Diário",
      fixada: false,
      criadoEm: Date.now(),
      atualizadoEm: Date.now(),
      texto: "# Diário — " + dd + "/" + mm + "/" + yyyy + "\n\n## Prioridades de hoje\n- [ ] \n\n## Notas rápidas\n- \n\n#diario"
    };
    notas.unshift(n);
    saveVaultCache();
    expandFolderAncestors("Diário");
    openNoteById(n.id);
    driveSaveNote(n);
  }

  function applyPanelLayout() {
    var appEl = document.getElementById("obsApp");
    if (!appEl) return;
    appEl.classList.toggle("explorer-hidden", !explorerOpen);
    appEl.classList.toggle("inspector-hidden", !inspectorOpen);
    var bExp = document.getElementById("btnToggleVaultNav");
    var bInsp = document.getElementById("btnToggleInspector");
    if (bExp) bExp.classList.toggle("active", explorerOpen);
    if (bInsp) bInsp.classList.toggle("active", inspectorOpen);
  }

  /* ===== EXPLORADOR ESQUERDO (ÁRVORE / BUSCA / TAGS) ===== */
  function setExplorerTab(tab) {
    expTab = tab;
    document.querySelectorAll("[data-exptab]").forEach(function (b) {
      b.classList.toggle("active", b.dataset.exptab === tab);
    });
    document.getElementById("expPaneFiles").hidden = tab !== "files";
    document.getElementById("expPaneSearch").hidden = tab !== "search";
    document.getElementById("expPaneTags").hidden = tab !== "tags";
    if (tab === "search") {
      renderSearchResults();
      document.getElementById("notaBusca").focus();
    } else if (tab === "tags") {
      renderTagsExplorer();
    }
  }

  function renderFileTree() {
    var treeEl = document.getElementById("obsTree");
    if (!treeEl) return;

    var sel = document.getElementById("noteFolderSelect");
    if (sel) {
      var opts = '<option value="">Raiz (Notas)</option>';
      opts += folders.map(function (f) {
        return '<option value="' + esc(f) + '">' + esc(f) + "</option>";
      }).join("");
      sel.innerHTML = opts;
    }

    if (!notas.length && !folders.length) {
      treeEl.innerHTML =
        '<div class="obs-tree-empty" style="padding:14px 10px">' +
        (driveCfg.url
          ? "Nenhuma nota encontrada na pasta do Drive."
          : "Conecte o Google Drive no topo para carregar suas pastas e arquivos.") +
        "</div>";
      return;
    }

    var html = "";

    /* Seção Fixadas no topo da árvore */
    var pinned = notas.filter(function (n) { return n.fixada; });
    if (pinned.length) {
      html += '<div class="obs-tree-group">';
      html += '<div class="obs-tree-label">📌 Fixadas</div>';
      html += pinned.map(function (n) {
        return (
          '<button type="button" class="obs-tree-file ' + (n.id === activeNoteId ? "active" : "") + '" data-note-id="' + esc(n.id) + '">' +
            '<span class="obs-file-ico">📄</span>' +
            '<span class="obs-file-name">' + esc(n.titulo || "Sem título") + "</span>" +
          "</button>"
        );
      }).join("");
      html += "</div>";
    }

    /* Constrói árvore recursiva de subpastas aninhadas */
    var rootNode = { name: "", path: "", childrenMap: {}, childrenOrder: [], notes: [] };

    function ensureTreeNode(path) {
      if (!path) return rootNode;
      var parts = String(path).split("/");
      var cur = rootNode;
      var acc = "";
      parts.forEach(function (part) {
        acc = acc ? acc + "/" + part : part;
        if (!cur.childrenMap[part]) {
          var next = { name: part, path: acc, childrenMap: {}, childrenOrder: [], notes: [] };
          cur.childrenMap[part] = next;
          cur.childrenOrder.push(next);
        }
        cur = cur.childrenMap[part];
      });
      return cur;
    }

    folders.forEach(function (f) { ensureTreeNode(f); });
    notas.forEach(function (n) {
      var node = ensureTreeNode(n.folder || "");
      node.notes.push(n);
    });

    function countRecursiveNotes(node) {
      var total = node.notes.length;
      node.childrenOrder.forEach(function (c) { total += countRecursiveNotes(c); });
      return total;
    }

    function renderFileButton(n, folderPath) {
      return (
        '<button type="button" draggable="true" class="obs-tree-file ' + (n.id === activeNoteId ? "active" : "") + '" data-note-id="' + esc(n.id) + '" data-file-folder="' + esc(folderPath) + '">' +
          '<span class="obs-file-ico">' + (n.fixada ? "📌" : "📄") + "</span>" +
          '<span class="obs-file-name">' + esc(n.titulo || "Sem título") + "</span>" +
        "</button>"
      );
    }

    function renderFolderBranch(node, depth) {
      var isCollapsed = !!collapsedFolders[node.path];
      var totalCount = countRecursiveNotes(node);
      var hasChildren = node.childrenOrder.length > 0 || node.notes.length > 0;
      return (
        '<div class="obs-folder-node depth-' + Math.min(depth, 4) + (isCollapsed ? " collapsed" : "") + '" data-folder-node="' + esc(node.path) + '">' +
          '<div class="obs-folder-row" draggable="true" data-drag-folder="' + esc(node.path) + '">' +
            '<button type="button" class="obs-folder-toggle" data-toggle-folder="' + esc(node.path) + '">' +
              '<span class="obs-chev">' + (isCollapsed ? "▸" : "▾") + "</span>" +
              '<span class="obs-fdot" style="background:' + folderColor(node.path) + '"></span>' +
              '<span class="obs-fname" title="' + esc(node.path) + '">' + esc(node.name) + "</span>" +
              '<span class="obs-fcnt">' + totalCount + "</span>" +
            "</button>" +
            '<div class="obs-folder-acts">' +
              '<button type="button" class="obs-fmini" data-new-in-folder="' + esc(node.path) + '" title="Nova nota em ' + esc(node.name) + '">+</button>' +
              '<button type="button" class="obs-fmini del" data-del-folder="' + esc(node.path) + '" title="Enviar pasta para lixeira">×</button>' +
            "</div>" +
          "</div>" +
          (isCollapsed ? "" :
            '<div class="obs-folder-children" data-drop-folder="' + esc(node.path) + '">' +
              node.childrenOrder.map(function (sub) { return renderFolderBranch(sub, depth + 1); }).join("") +
              node.notes.map(function (n) { return renderFileButton(n, node.path); }).join("") +
              (!hasChildren ? '<div class="obs-tree-empty">Pasta vazia</div>' : "") +
            "</div>") +
        "</div>"
      );
    }

    /* Arquivos na raiz (se houver) */
    if (rootNode.notes.length) {
      html += '<div class="obs-root-files" data-drop-folder="">';
      html += rootNode.notes.map(function (n) { return renderFileButton(n, ""); }).join("");
      html += "</div>";
    }

    html += rootNode.childrenOrder.map(function (child) {
      return renderFolderBranch(child, 0);
    }).join("");

    treeEl.innerHTML = html;
  }

  function renderSearchResults() {
    var q = (document.getElementById("notaBusca").value || "").trim().toLowerCase();
    var resEl = document.getElementById("obsSearchResults");
    if (!resEl) return;

    var matches = notas.filter(function (n) {
      if (!q) return true;
      return (n.titulo + " " + n.texto + " " + n.folder).toLowerCase().indexOf(q) !== -1;
    }).sort(function (a, b) {
      return (b.atualizadoEm || b.criadoEm) - (a.atualizadoEm || a.criadoEm);
    });

    if (!matches.length) {
      resEl.innerHTML = '<div class="obs-tree-empty" style="padding:14px">Nenhum resultado encontrado.</div>';
      return;
    }

    resEl.innerHTML = matches.map(function (n) {
      var snippet = (n.texto || "").replace(/[#*\[\]`=>~]/g, "").trim().slice(0, 74) || "Nota vazia";
      return (
        '<button type="button" class="obs-search-item ' + (n.id === activeNoteId ? "active" : "") + '" data-note-id="' + esc(n.id) + '">' +
          "<b>" + esc(n.titulo || "Sem título") + "</b>" +
          "<small>" + esc(n.folder) + " • " + esc(snippet) + "</small>" +
        "</button>"
      );
    }).join("");
  }

  function renderTagsExplorer() {
    var listEl = document.getElementById("obsTagsList");
    if (!listEl) return;
    var counts = {};
    notas.forEach(function (n) {
      extractTags(n.texto).forEach(function (t) {
        counts[t] = (counts[t] || 0) + 1;
      });
    });
    var keys = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; });
    if (!keys.length) {
      listEl.innerHTML = '<div class="obs-tree-empty" style="padding:14px">Nenhuma #tag usada ainda.</div>';
      return;
    }
    listEl.innerHTML = keys.map(function (t) {
      return (
        '<button type="button" class="obs-tag-row" data-tag-filter="' + esc(t) + '">' +
          "<span>" + esc(t) + "</span>" +
          "<small>" + counts[t] + "</small>" +
        "</button>"
      );
    }).join("");
  }

  /* ===== ABAS ABERTAS (OBSIDIAN TABS) ===== */
  function renderOpenTabs() {
    var tabsEl = document.getElementById("obsOpenTabs");
    if (!tabsEl) return;
    openTabIds = openTabIds.filter(function (id) { return !!findNoteById(id); });
    if (activeNoteId && openTabIds.indexOf(activeNoteId) === -1 && findNoteById(activeNoteId)) {
      openTabIds.push(activeNoteId);
    }

    tabsEl.innerHTML = openTabIds.map(function (id) {
      var n = findNoteById(id);
      if (!n) return "";
      var isActive = n.id === activeNoteId && noteMode !== "graph";
      return (
        '<div class="obs-tab ' + (isActive ? "active" : "") + '" role="tab" aria-selected="' + isActive + '" data-tab-note="' + esc(n.id) + '">' +
          '<span class="obs-tab-ico">📄</span>' +
          '<span class="obs-tab-title">' + esc(n.titulo || "Sem título") + "</span>" +
          '<button type="button" class="obs-tab-close" data-close-tab="' + esc(n.id) + '" aria-label="Fechar aba">×</button>' +
        "</div>"
      );
    }).join("");
  }

  /* ===== MARKDOWN FORMATTER (COM CALLOUTS, DESTAQUE ==, RISCADO ~~) ===== */
  function formatInlineMarkdown(raw) {
    var html = esc(raw);
    html = html.replace(/!\[\[([^\]]+)\]\]/g, function (_, inner) {
      var fname = inner.split("|")[0].trim();
      var src = resolveDriveImgUrl(fname);
      if (src) {
        return '<span class="obs-img-embed"><img src="' + esc(src) + '" alt="' + esc(fname) + '" loading="lazy"></span>';
      }
      return '<span class="obs-img-missing">🖼️ ' + esc(fname) + "</span>";
    });
    html = html.replace(/`([^`]+)`/g, "<code>$1</code>");
    html = html.replace(/==([^=]+)==/g, "<mark>$1</mark>");
    html = html.replace(/~~([^~]+)~~/g, "<del>$1</del>");
    html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    html = html.replace(/\*([^*]+)\*/g, "<em>$1</em>");
    html = html.replace(/\[\[([^\]]+)\]\]/g, function (_, inner) {
      var clean = inner.split("|")[0].trim();
      var exists = !!findNoteByTitle(clean);
      return '<button type="button" class="wikilink-btn ' + (exists ? "" : "missing") + '" data-wiki-target="' + esc(clean) + '">' + esc(clean) + "</button>";
    });
    html = html.replace(/(^|\s)#([a-zA-ZÀ-ÿ0-9_-]{2,30})/g, function (_, pre, tag) {
      return pre + '<button type="button" class="tag-pill" data-tag-filter="#' + esc(tag.toLowerCase()) + '">#' + esc(tag) + "</button>";
    });
    return html;
  }

  function renderCalloutHtml(trimmed) {
    var m = trimmed.match(/^>\s*\[!(tip|info|warn|warning|note)\]\s*(.*)$/i);
    if (!m) return null;
    var kind = m[1].toLowerCase();
    var tone = kind === "warn" || kind === "warning" ? "warn" : kind === "tip" ? "tip" : "info";
    var icon = tone === "warn" ? "⚠️" : tone === "tip" ? "💡" : "ℹ️";
    return '<div class="obs-callout ' + tone + '"><span class="obs-callout-ico">' + icon + "</span><span>" + formatInlineMarkdown(m[2] || kind.toUpperCase()) + "</span></div>";
  }

  function renderMarkdownPreview(note) {
    var previewEl = document.getElementById("notePreview");
    if (!previewEl) return;
    var lines = String((note && note.texto) || "").split(/\r?\n/);
    var out = [];
    var inUl = false;

    function closeUl() {
      if (inUl) { out.push("</ul>"); inUl = false; }
    }

    lines.forEach(function (line, lineIdx) {
      var trimmed = line.trim();
      if (!trimmed) { closeUl(); return; }

      var callout = renderCalloutHtml(trimmed);
      if (callout) { closeUl(); out.push(callout); return; }

      var chkMatch = line.match(/^\s*-\s*\[([ xX])\]\s+(.*)$/);
      if (chkMatch) {
        closeUl();
        var checked = chkMatch[1].toLowerCase() === "x";
        out.push(
          '<label class="md-check ' + (checked ? "done" : "") + '">' +
            '<input type="checkbox" data-check-line="' + lineIdx + '" ' + (checked ? "checked" : "") + ">" +
            "<span>" + formatInlineMarkdown(chkMatch[2]) + "</span>" +
          "</label>"
        );
        return;
      }

      if (/^###\s+/.test(trimmed)) { closeUl(); out.push("<h3>" + formatInlineMarkdown(trimmed.slice(4)) + "</h3>"); return; }
      if (/^##\s+/.test(trimmed)) { closeUl(); out.push("<h2>" + formatInlineMarkdown(trimmed.slice(3)) + "</h2>"); return; }
      if (/^#\s+/.test(trimmed)) { closeUl(); out.push("<h1>" + formatInlineMarkdown(trimmed.slice(2)) + "</h1>"); return; }
      if (/^>\s+/.test(trimmed)) { closeUl(); out.push("<blockquote>" + formatInlineMarkdown(trimmed.slice(2)) + "</blockquote>"); return; }
      if (/^---+$/.test(trimmed)) { closeUl(); out.push("<hr>"); return; }

      var bulletMatch = trimmed.match(/^[-*]\s+(.*)$/);
      if (bulletMatch) {
        if (!inUl) { out.push("<ul>"); inUl = true; }
        out.push("<li>" + formatInlineMarkdown(bulletMatch[1]) + "</li>");
        return;
      }

      closeUl();
      out.push("<p>" + formatInlineMarkdown(trimmed) + "</p>");
    });
    closeUl();

    previewEl.innerHTML = out.length ? out.join("") : '<div class="sub">Nota vazia.</div>';
  }

  /* ===== EDITOR OBSIDIAN WYSIWYG (CONVERSÃO VISUAL INSTANTÂNEA DE MARKDOWN) ===== */
  var obsEditor = document.getElementById("obsEditor");

  function resolveDriveImgUrl(filename) {
    var clean = String(filename || "").trim();
    var id = driveImages[clean] || driveImages[clean.toLowerCase()];
    if (!id) return "";
    return "https://drive.google.com/thumbnail?id=" + encodeURIComponent(id) + "&sz=w1200";
  }

  function formatInlineEditorHtml(raw) {
    var html = esc(raw);
    html = html.replace(/!\[\[([^\]]+)\]\]/g, function (_, inner) {
      var fname = inner.split("|")[0].trim();
      var src = resolveDriveImgUrl(fname);
      if (src) {
        return '<span class="obs-img-embed" data-img-name="' + esc(fname) + '" contenteditable="false"><img src="' + esc(src) + '" alt="' + esc(fname) + '" loading="lazy"></span>';
      }
      return '<span class="obs-img-missing" data-img-name="' + esc(fname) + '" contenteditable="false">🖼️ ' + esc(fname) + "</span>";
    });
    html = html.replace(/`([^`]+)`/g, "<code>$1</code>");
    html = html.replace(/==([^=]+)==/g, "<mark>$1</mark>");
    html = html.replace(/~~([^~]+)~~/g, "<del>$1</del>");
    html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    html = html.replace(/\*([^*]+)\*/g, "<em>$1</em>");
    html = html.replace(/\[\[([^\]]+)\]\]/g, function (_, inner) {
      var clean = inner.split("|")[0].trim();
      var exists = !!findNoteByTitle(clean);
      return '<a class="obs-wikilink ' + (exists ? "" : "missing") + '" data-wiki-target="' + esc(clean) + '" contenteditable="false">' + esc(clean) + "</a>";
    });
    html = html.replace(/(^|\s)#([a-zA-ZÀ-ÿ0-9_-]{2,30})/g, function (_, pre, tag) {
      return pre + '<span class="obs-tag" data-tag-filter="#' + esc(tag.toLowerCase()) + '" contenteditable="false">#' + esc(tag) + "</span>";
    });
    return html;
  }

  function makeTodoBlockHtml(checked, innerHtml) {
    return (
      '<div class="obs-todo ' + (checked ? "done" : "") + '">' +
        '<input type="checkbox" contenteditable="false"' + (checked ? " checked" : "") + ">" +
        '<span class="obs-todo-txt">' + (innerHtml || "<br>") + "</span>" +
      "</div>"
    );
  }

  function makeCalloutBlockHtml(kind, innerHtml) {
    var tone = kind === "warn" || kind === "warning" ? "warn" : kind === "tip" ? "tip" : "info";
    var icon = tone === "warn" ? "⚠️" : tone === "tip" ? "💡" : "ℹ️";
    return (
      '<div class="obs-callout ' + tone + '" data-callout="' + tone + '">' +
        '<span class="obs-callout-ico" contenteditable="false">' + icon + "</span>" +
        '<span class="obs-callout-body">' + (innerHtml || "<br>") + "</span>" +
      "</div>"
    );
  }

  function markdownToEditorHtml(md) {
    var raw = String(md || "");
    if (!raw.trim()) return "<p><br></p>";
    var lines = raw.split(/\r?\n/);
    var out = [];
    var inUl = false;

    function closeUl() {
      if (inUl) { out.push("</ul>"); inUl = false; }
    }

    lines.forEach(function (line) {
      var trimmed = line.trim();
      if (!trimmed) {
        closeUl();
        out.push("<p><br></p>");
        return;
      }

      var cm = trimmed.match(/^>\s*\[!(tip|info|warn|warning|note)\]\s*(.*)$/i);
      if (cm) {
        closeUl();
        out.push(makeCalloutBlockHtml(cm[1].toLowerCase(), formatInlineEditorHtml(cm[2])));
        return;
      }

      var chk = line.match(/^\s*-\s*\[([ xX])\]\s*(.*)$/);
      if (chk) {
        closeUl();
        out.push(makeTodoBlockHtml(chk[1].toLowerCase() === "x", formatInlineEditorHtml(chk[2])));
        return;
      }

      if (/^###\s+/.test(trimmed)) { closeUl(); out.push("<h3>" + formatInlineEditorHtml(trimmed.slice(4)) + "</h3>"); return; }
      if (/^##\s+/.test(trimmed)) { closeUl(); out.push("<h2>" + formatInlineEditorHtml(trimmed.slice(3)) + "</h2>"); return; }
      if (/^#\s+/.test(trimmed)) { closeUl(); out.push("<h1>" + formatInlineEditorHtml(trimmed.slice(2)) + "</h1>"); return; }
      if (/^>\s+/.test(trimmed)) { closeUl(); out.push("<blockquote>" + formatInlineEditorHtml(trimmed.slice(2)) + "</blockquote>"); return; }
      if (/^---+$/.test(trimmed)) { closeUl(); out.push("<hr>"); return; }

      var bul = trimmed.match(/^[-*]\s+(.*)$/);
      if (bul) {
        if (!inUl) { out.push("<ul>"); inUl = true; }
        out.push("<li>" + formatInlineEditorHtml(bul[1]) + "</li>");
        return;
      }

      closeUl();
      out.push("<p>" + formatInlineEditorHtml(line) + "</p>");
    });
    closeUl();
    return out.join("") || "<p><br></p>";
  }

  function serializeInlineNode(node) {
    if (!node) return "";
    if (node.nodeType === 3) {
      return node.nodeValue.replace(/\u200B/g, "").replace(/\u00A0/g, " ");
    }
    if (node.nodeType !== 1) return "";
    var tag = node.tagName;
    if (tag === "BR") return "";
    if (node.classList.contains("obs-img-embed") || node.classList.contains("obs-img-missing")) {
      return "![[" + (node.dataset.imgName || "").trim() + "]]";
    }
    if (node.classList.contains("obs-wikilink")) {
      return "[[" + (node.dataset.wikiTarget || node.textContent || "").trim() + "]]";
    }
    if (node.classList.contains("obs-tag")) {
      return (node.textContent || "").trim();
    }
    var inner = "";
    for (var i = 0; i < node.childNodes.length; i++) {
      inner += serializeInlineNode(node.childNodes[i]);
    }
    if (!inner) return "";
    if (tag === "STRONG" || tag === "B") return "**" + inner + "**";
    if (tag === "EM" || tag === "I") return "*" + inner + "*";
    if (tag === "DEL" || tag === "S" || tag === "STRIKE") return "~~" + inner + "~~";
    if (tag === "MARK") return "==" + inner + "==";
    if (tag === "CODE") return "`" + inner + "`";
    return inner;
  }

  function editorDomToMarkdown(root) {
    if (!root) return "";
    var lines = [];
    for (var i = 0; i < root.childNodes.length; i++) {
      var child = root.childNodes[i];
      if (child.nodeType === 3) {
        var txt = child.nodeValue.replace(/\u200B/g, "").replace(/\u00A0/g, " ");
        if (txt.trim()) lines.push(txt);
        continue;
      }
      if (child.nodeType !== 1) continue;
      var tag = child.tagName;
      if (tag === "HR") { lines.push("---"); continue; }
      if (tag === "H1") { lines.push("# " + serializeInlineNode(child)); continue; }
      if (tag === "H2") { lines.push("## " + serializeInlineNode(child)); continue; }
      if (tag === "H3") { lines.push("### " + serializeInlineNode(child)); continue; }
      if (tag === "BLOCKQUOTE") { lines.push("> " + serializeInlineNode(child)); continue; }
      if (child.classList.contains("obs-callout")) {
        var kind = child.dataset.callout || "tip";
        var bodyEl = child.querySelector(".obs-callout-body");
        lines.push("> [!" + kind + "] " + serializeInlineNode(bodyEl || child));
        continue;
      }
      if (child.classList.contains("obs-todo")) {
        var cb = child.querySelector('input[type="checkbox"]');
        var txtEl = child.querySelector(".obs-todo-txt");
        lines.push("- [" + (cb && cb.checked ? "x" : " ") + "] " + serializeInlineNode(txtEl || child));
        continue;
      }
      if (tag === "UL" || tag === "OL") {
        var lis = child.querySelectorAll(":scope > li");
        lis.forEach(function (li) {
          lines.push("- " + serializeInlineNode(li));
        });
        continue;
      }
      var pText = serializeInlineNode(child);
      lines.push(pText);
    }
    return lines.join("\n").replace(/\n{3,}/g, "\n\n").replace(/\s+$/, "");
  }

  function getNoteLines(note) {
    var raw = String((note && note.texto) || "");
    return raw.length ? raw.split(/\r?\n/) : [""];
  }

  function renderLiveEditor(note) {
    if (!obsEditor) return;
    obsEditor.innerHTML = markdownToEditorHtml(note ? note.texto : "");
  }

  /* ===== PAINEL DIREITO: GRAFO LOCAL, SUMÁRIO (OUTLINE), BACKLINKS & STATUS ===== */
  var localGraphNodes = [];

  function renderLocalGraph() {
    var canvas = document.getElementById("localGraphCanvas");
    if (!canvas || !inspectorOpen) return;
    var note = getActiveNote();
    var wrap = canvas.parentElement;
    var w = wrap.clientWidth || 228;
    var h = wrap.clientHeight || 168;
    var dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    localGraphNodes = [];
    if (!note) return;

    var isDark = window.CVTheme && window.CVTheme.resolved() === "dark";
    var textColor = isDark ? "#ECF3EF" : "#111827";
    var lineColor = isDark ? "rgba(163,230,197,0.34)" : "rgba(42,92,67,0.28)";

    var linkedMap = {};
    extractWikiLinks(note.texto).forEach(function (t) {
      var found = findNoteByTitle(t);
      if (found && found.id !== note.id) linkedMap[found.id] = found;
    });
    getBacklinks(note).forEach(function (b) {
      linkedMap[b.id] = b;
    });
    var neighbors = Object.keys(linkedMap).map(function (k) { return linkedMap[k]; });

    var cx = w / 2;
    var cy = h / 2;
    var rx = Math.min(w * 0.34, 82);
    var ry = Math.min(h * 0.34, 54);

    neighbors.forEach(function (nb, i) {
      var angle = (i / Math.max(1, neighbors.length)) * Math.PI * 2 - Math.PI / 2;
      var nx = cx + Math.cos(angle) * rx;
      var ny = cy + Math.sin(angle) * ry;
      localGraphNodes.push({ id: nb.id, title: nb.titulo, x: nx, y: ny, r: 6, color: folderColor(nb.folder) });

      ctx.beginPath();
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 1.4;
      ctx.moveTo(cx, cy);
      ctx.lineTo(nx, ny);
      ctx.stroke();
    });

    /* Nó central (nota atual) */
    ctx.beginPath();
    ctx.arc(cx, cy, 13, 0, Math.PI * 2);
    ctx.fillStyle = isDark ? "rgba(110,231,183,0.18)" : "rgba(163,230,197,0.55)";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, 7.5, 0, Math.PI * 2);
    ctx.fillStyle = isDark ? "#6EE7B7" : "#122B22";
    ctx.fill();

    ctx.font = "700 11px 'Plus Jakarta Sans', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = textColor;
    ctx.fillText((note.titulo || "Sem título").slice(0, 18), cx, cy + 20);

    /* Nós vizinhos */
    localGraphNodes.forEach(function (gn) {
      ctx.beginPath();
      ctx.arc(gn.x, gn.y, gn.r, 0, Math.PI * 2);
      ctx.fillStyle = gn.color;
      ctx.fill();
      ctx.font = "600 10.5px 'Plus Jakarta Sans', system-ui, sans-serif";
      ctx.fillStyle = textColor;
      ctx.fillText((gn.title || "").slice(0, 15), gn.x, gn.y + 15);
    });

    if (!neighbors.length) {
      ctx.font = "500 11px 'Plus Jakarta Sans', system-ui, sans-serif";
      ctx.fillStyle = isDark ? "#97AEA3" : "#6B7280";
      ctx.fillText("Conecte com [[Outra Nota]]", cx, h - 12);
    }
  }

  function renderOutline(note) {
    var el = document.getElementById("obsOutline");
    var cnt = document.getElementById("outlineCount");
    if (!el) return;
    if (!note) {
      el.innerHTML = "";
      if (cnt) cnt.textContent = "0";
      return;
    }
    var headings = [];
    getNoteLines(note).forEach(function (line, idx) {
      var m = line.trim().match(/^(#{1,3})\s+(.+)$/);
      if (m) headings.push({ level: m[1].length, text: m[2].replace(/[*`=~]/g, ""), idx: idx });
    });
    if (cnt) cnt.textContent = String(headings.length);
    if (!headings.length) {
      el.innerHTML = '<div class="obs-insp-empty">Adicione títulos com <code>#</code> ou <code>##</code>.</div>';
      return;
    }
    el.innerHTML = headings.map(function (h) {
      return '<button type="button" class="obs-outline-item lvl-' + h.level + '" data-outline-line="' + h.idx + '">' + esc(h.text) + "</button>";
    }).join("");
  }

  function renderNoteInspectorAndStatus(note) {
    var outEl = document.getElementById("outgoingLinks");
    var inEl = document.getElementById("incomingLinks");
    var outCnt = document.getElementById("outgoingCount");
    var inCnt = document.getElementById("incomingCount");
    var propTagsEl = document.getElementById("obsPropTags");
    var updatedEl = document.getElementById("obsUpdatedAt");
    var crumbEl = document.getElementById("obsBreadcrumb");

    if (!note) {
      if (outEl) outEl.innerHTML = "";
      if (inEl) inEl.innerHTML = "";
      if (outCnt) outCnt.textContent = "0";
      if (inCnt) inCnt.textContent = "0";
      renderOutline(null);
      renderLocalGraph();
      return;
    }

    if (crumbEl) {
      var folderParts = note.folder ? String(note.folder).split("/") : ["Notas"];
      crumbEl.innerHTML =
        folderParts.map(function (seg) {
          return '<span class="obs-crumb-folder">' + esc(seg) + '</span><span class="obs-crumb-sep">›</span>';
        }).join("") +
        '<span class="obs-crumb-file">' + esc(note.titulo || "Sem título") + "</span>";
    }

    if (propTagsEl) {
      var tags = extractTags(note.texto);
      propTagsEl.innerHTML = tags.map(function (t) {
        return '<button type="button" class="tag-pill" data-tag-filter="' + esc(t) + '">' + esc(t) + "</button>";
      }).join("");
    }

    if (updatedEl) {
      updatedEl.textContent = fmtRelativeTime(note.atualizadoEm || note.criadoEm);
    }

    var outgoing = extractWikiLinks(note.texto);
    if (outCnt) outCnt.textContent = String(outgoing.length);
    if (outEl) {
      outEl.innerHTML = outgoing.length
        ? outgoing.map(function (t) {
            var exists = !!findNoteByTitle(t);
            return '<button type="button" class="obs-link-row ' + (exists ? "" : "missing") + '" data-wiki-target="' + esc(t) + '"><span>' + (exists ? "🔗" : "➕") + "</span><span>" + esc(t) + "</span></button>";
          }).join("")
        : '<div class="obs-insp-empty">Nenhum [[link]] nesta nota.</div>';
    }

    var incoming = getBacklinks(note);
    if (inCnt) inCnt.textContent = String(incoming.length);
    if (inEl) {
      inEl.innerHTML = incoming.length
        ? incoming.map(function (other) {
            return '<button type="button" class="obs-link-row" data-jump-id="' + esc(other.id) + '"><span>↩</span><span>' + esc(other.titulo || "Sem título") + "</span></button>";
          }).join("")
        : '<div class="obs-insp-empty">Nenhuma nota cita esta ainda.</div>';
    }

    /* Status bar counts */
    var rawText = String(note.texto || "");
    var words = rawText.trim() ? rawText.trim().split(/\s+/).length : 0;
    document.getElementById("obsStatusMode").textContent =
      noteMode === "graph" ? "Grafo Global" : noteMode === "read" ? "Modo Leitura" : "Live Preview (Ctrl+E)";
    document.getElementById("obsStatusLinks").textContent =
      incoming.length + (incoming.length === 1 ? " backlink" : " backlinks");
    document.getElementById("obsStatusWords").textContent =
      words + (words === 1 ? " palavra" : " palavras");
    document.getElementById("obsStatusChars").textContent = rawText.length + " caracteres";

    document.getElementById("btnHistBack").disabled = navIndex <= 0;
    document.getElementById("btnHistFwd").disabled = navIndex >= navHistory.length - 1;

    renderOutline(note);
    renderLocalGraph();
  }

  function renderActiveNote() {
    var note = getActiveNote();
    var emptyEl = document.getElementById("noteEmptyState");
    var activeWrap = document.getElementById("noteActiveWrap");

    if (!note) {
      emptyEl.hidden = false;
      activeWrap.hidden = true;
      var tEl = document.getElementById("obsEmptyTitle");
      var dEl = document.getElementById("obsEmptyDesc");
      var cBtn = document.getElementById("btnEmptyConnect");
      if (driveCfg.url) {
        if (tEl) tEl.textContent = "Nenhuma nota aberta";
        if (dEl) dEl.innerHTML = "Selecione um arquivo na árvore à esquerda, use <code>Ctrl+K</code> para buscar ou crie uma nova nota no Drive.";
        if (cBtn) cBtn.hidden = true;
      } else {
        if (tEl) tEl.textContent = "Conecte sua pasta do Google Drive";
        if (dEl) dEl.innerHTML = "Suas notas vivem diretamente na pasta <b>Notas</b> do Google Drive (sem usar <code>localStorage</code>). Conecte o Apps Script para carregar todas as pastas e arquivos <code>.md</code>.";
        if (cBtn) cBtn.hidden = false;
      }
      renderNoteInspectorAndStatus(null);
      return;
    }

    emptyEl.hidden = true;
    activeWrap.hidden = false;

    document.getElementById("noteTitleInput").value = note.titulo;
    document.getElementById("noteFolderSelect").value = note.folder || "";
    var pinBtn = document.getElementById("btnPinNote");
    if (pinBtn) {
      pinBtn.classList.toggle("active", !!note.fixada);
      pinBtn.title = note.fixada ? "Desafixar nota" : "Fixar nota";
    }
    var mdBar = document.getElementById("obsMdBar");
    if (mdBar) mdBar.hidden = noteMode !== "edit";

    renderLiveEditor(note);
    renderMarkdownPreview(note);
    renderNoteInspectorAndStatus(note);
  }

  function renderVault() {
    renderFileTree();
    if (expTab === "search") renderSearchResults();
    if (expTab === "tags") renderTagsExplorer();
    renderOpenTabs();
    renderActiveNote();
    updateSummary();
    if (noteMode === "graph") initGraphSimulation();
  }

  function setNoteMode(mode) {
    if (mode === "split") mode = "edit";
    noteMode = mode;
    document.querySelectorAll("[data-nmode]").forEach(function (b) {
      var isSel = b.dataset.nmode === mode;
      b.setAttribute("aria-selected", String(isSel));
      b.classList.toggle("active", isSel);
    });
    var isGraph = mode === "graph";
    document.getElementById("noteWorkspace").hidden = isGraph;
    document.getElementById("graphWorkspace").hidden = !isGraph;
    renderOpenTabs();
    if (!isGraph) {
      document.getElementById("editorGrid").setAttribute("data-mode", mode);
      var mdBar = document.getElementById("obsMdBar");
      if (mdBar) mdBar.hidden = mode !== "edit";
      var note = getActiveNote();
      if (note) {
        if (mode === "read") {
          activeLineIdx = -1;
          renderMarkdownPreview(note);
        } else {
          renderLiveEditor(note);
        }
        renderNoteInspectorAndStatus(note);
      }
    } else {
      activeLineIdx = -1;
      document.getElementById("obsStatusMode").textContent = "Grafo Global";
      requestAnimationFrame(initGraphSimulation);
    }
  }

  /* ===== EVENTOS DA INTERFACE OBSIDIAN ===== */
  var drawerBackdrop = document.getElementById("obsDrawerBackdrop");
  var vaultSidebarEl = document.getElementById("vaultSidebar");
  var obsInspectorEl = document.getElementById("obsInspector");

  function closeMobileDrawers() {
    if (vaultSidebarEl) vaultSidebarEl.classList.remove("open");
    if (obsInspectorEl) obsInspectorEl.classList.remove("open");
    if (drawerBackdrop) drawerBackdrop.hidden = true;
  }

  function syncDrawerBackdrop() {
    if (!drawerBackdrop) return;
    var anyOpen = (vaultSidebarEl && vaultSidebarEl.classList.contains("open")) ||
                  (obsInspectorEl && obsInspectorEl.classList.contains("open"));
    drawerBackdrop.hidden = !anyOpen;
  }

  if (drawerBackdrop) {
    drawerBackdrop.addEventListener("click", closeMobileDrawers);
  }

  document.getElementById("btnToggleVaultNav").addEventListener("click", function () {
    if (window.innerWidth <= 820) {
      if (obsInspectorEl) obsInspectorEl.classList.remove("open");
      vaultSidebarEl.classList.toggle("open");
      syncDrawerBackdrop();
    } else {
      explorerOpen = !explorerOpen;
      applyPanelLayout();
      requestAnimationFrame(renderLocalGraph);
    }
  });

  document.getElementById("btnMobExplorer").addEventListener("click", function () {
    if (obsInspectorEl) obsInspectorEl.classList.remove("open");
    vaultSidebarEl.classList.toggle("open");
    syncDrawerBackdrop();
  });

  var btnMobInspector = document.getElementById("btnMobInspector");
  if (btnMobInspector) {
    btnMobInspector.addEventListener("click", function () {
      if (window.innerWidth <= 1120) {
        if (vaultSidebarEl) vaultSidebarEl.classList.remove("open");
        obsInspectorEl.classList.toggle("open");
        syncDrawerBackdrop();
        if (obsInspectorEl.classList.contains("open")) {
          inspectorOpen = true;
          requestAnimationFrame(renderLocalGraph);
        }
      } else {
        inspectorOpen = !inspectorOpen;
        applyPanelLayout();
        if (inspectorOpen) requestAnimationFrame(renderLocalGraph);
      }
    });
  }

  var btnMobQuickSearch = document.getElementById("btnMobQuickSearch");
  if (btnMobQuickSearch) {
    btnMobQuickSearch.addEventListener("click", function () {
      closeMobileDrawers();
      openQuickSwitcher();
    });
  }

  var btnMobDaily = document.getElementById("btnMobDaily");
  if (btnMobDaily) {
    btnMobDaily.addEventListener("click", function () {
      closeMobileDrawers();
      openDailyNote();
    });
  }

  var btnMobGraph = document.getElementById("btnMobGraph");
  if (btnMobGraph) {
    btnMobGraph.addEventListener("click", function () {
      closeMobileDrawers();
      setNoteMode("graph");
    });
  }

  document.getElementById("btnToggleInspector").addEventListener("click", function () {
    if (window.innerWidth <= 1120) {
      if (vaultSidebarEl) vaultSidebarEl.classList.remove("open");
      obsInspectorEl.classList.toggle("open");
      syncDrawerBackdrop();
      if (obsInspectorEl.classList.contains("open")) {
        inspectorOpen = true;
        requestAnimationFrame(renderLocalGraph);
      }
    } else {
      inspectorOpen = !inspectorOpen;
      applyPanelLayout();
      if (inspectorOpen) requestAnimationFrame(renderLocalGraph);
    }
  });

  document.getElementById("btnNewNote").addEventListener("click", function () { createNewNote(); });
  document.getElementById("btnTreeNewNote").addEventListener("click", function () { createNewNote(); });
  document.getElementById("btnTabNewNote").addEventListener("click", function () { createNewNote(); });
  document.getElementById("btnEmptyNewNote").addEventListener("click", function () { createNewNote(); });
  document.getElementById("btnDailyNote").addEventListener("click", openDailyNote);
  document.getElementById("btnEmptyDaily").addEventListener("click", openDailyNote);

  document.querySelectorAll("[data-nmode]").forEach(function (b) {
    b.addEventListener("click", function () {
      if (b.dataset.nmode === "graph" && noteMode === "graph") {
        setNoteMode("edit");
      } else {
        setNoteMode(b.dataset.nmode);
      }
    });
  });

  document.getElementById("btnCloseGraph").addEventListener("click", function () { setNoteMode("edit"); });
  document.getElementById("btnOpenGlobalFromLocal").addEventListener("click", function () { setNoteMode("graph"); });

  document.querySelectorAll("[data-exptab]").forEach(function (b) {
    b.addEventListener("click", function () { setExplorerTab(b.dataset.exptab); });
  });

  document.getElementById("btnNewFolder").addEventListener("click", function () {
    var hint = activeFolder ? ' (ex.: "' + activeFolder + '/Subpasta")' : "";
    var name = prompt("Nome da nova pasta no Google Drive" + hint + ":", activeFolder ? activeFolder + "/" : "");
    if (!name) return;
    name = ensureFolderInList(name.trim());
    if (!name) return;
    expandFolderAncestors(name);
    activeFolder = name;
    saveVaultCache();
    renderVault();
    driveCreateFolder(name);
  });

  document.getElementById("btnToggleAllFolders").addEventListener("click", function () {
    var anyOpen = folders.some(function (f) { return !collapsedFolders[f]; });
    folders.forEach(function (f) { collapsedFolders[f] = anyOpen; });
    renderFileTree();
  });

  /* Cliques na árvore de pastas e arquivos */
  document.getElementById("obsTree").addEventListener("click", function (ev) {
    var newIn = ev.target.closest("[data-new-in-folder]");
    if (newIn) {
      createNewNote(null, newIn.dataset.newInFolder);
      return;
    }
    var delFolder = ev.target.closest("[data-del-folder]");
    if (delFolder) {
      var fname = delFolder.dataset.delFolder;
      if (!confirm('Enviar a pasta "' + fname + '" e seu conteúdo para a lixeira do Google Drive?')) return;
      notas = notas.filter(function (n) {
        return n.folder !== fname && (n.folder || "").indexOf(fname + "/") !== 0;
      });
      folders = folders.filter(function (f) {
        return f !== fname && f.indexOf(fname + "/") !== 0;
      });
      if (activeFolder === fname || activeFolder.indexOf(fname + "/") === 0) activeFolder = "";
      openTabIds = openTabIds.filter(function (id) { return !!findNoteById(id); });
      if (activeNoteId && !findNoteById(activeNoteId)) activeNoteId = openTabIds[0] || null;
      saveVaultCache();
      renderVault();
      driveDeleteFolder(fname);
      return;
    }
    var toggle = ev.target.closest("[data-toggle-folder]");
    if (toggle) {
      var f = toggle.dataset.toggleFolder;
      collapsedFolders[f] = !collapsedFolders[f];
      activeFolder = f;
      renderFileTree();
      return;
    }
    var fileBtn = ev.target.closest("[data-note-id]");
    if (fileBtn) {
      openNoteById(fileBtn.dataset.noteId);
    }
  });

  /* ===== DRAG & DROP DE PASTAS E ARQUIVOS NA ÁRVORE (#obsTree) ===== */
  var obsTreeEl = document.getElementById("obsTree");
  var treeDrag = null;

  function clearTreeDropIndicators() {
    obsTreeEl.querySelectorAll(".dragging, .drop-before, .drop-after, .drop-inside").forEach(function (el) {
      el.classList.remove("dragging", "drop-before", "drop-after", "drop-inside");
    });
  }

  obsTreeEl.addEventListener("dragstart", function (ev) {
    var fileEl = ev.target.closest(".obs-tree-file[data-note-id]");
    if (fileEl) {
      treeDrag = { type: "file", id: fileEl.dataset.noteId };
      fileEl.classList.add("dragging");
      ev.dataTransfer.effectAllowed = "move";
      try { ev.dataTransfer.setData("text/plain", "file:" + fileEl.dataset.noteId); } catch (e) {}
      return;
    }
    var folderRow = ev.target.closest(".obs-folder-row[data-drag-folder]");
    if (folderRow) {
      treeDrag = { type: "folder", name: folderRow.dataset.dragFolder };
      var node = folderRow.closest(".obs-folder-node");
      if (node) node.classList.add("dragging");
      ev.dataTransfer.effectAllowed = "move";
      try { ev.dataTransfer.setData("text/plain", "folder:" + folderRow.dataset.dragFolder); } catch (e) {}
    }
  });

  obsTreeEl.addEventListener("dragover", function (ev) {
    if (!treeDrag) return;
    ev.preventDefault();
    ev.dataTransfer.dropEffect = "move";

    obsTreeEl.querySelectorAll(".drop-before, .drop-after, .drop-inside").forEach(function (el) {
      el.classList.remove("drop-before", "drop-after", "drop-inside");
    });

    if (treeDrag.type === "folder") {
      var targetFolderNode = ev.target.closest(".obs-folder-node[data-folder-node]");
      if (!targetFolderNode || targetFolderNode.dataset.folderNode === treeDrag.name) return;
      var fRect = targetFolderNode.getBoundingClientRect();
      var placeAfter = ev.clientY > fRect.top + fRect.height / 2;
      targetFolderNode.classList.add(placeAfter ? "drop-after" : "drop-before");
      return;
    }

    if (treeDrag.type === "file") {
      var targetFile = ev.target.closest(".obs-tree-file[data-note-id][data-file-folder]");
      if (targetFile && targetFile.dataset.noteId !== treeDrag.id) {
        var r = targetFile.getBoundingClientRect();
        var after = ev.clientY > r.top + r.height / 2;
        targetFile.classList.add(after ? "drop-after" : "drop-before");
        return;
      }
      var targetFolder = ev.target.closest(".obs-folder-node[data-folder-node]");
      if (targetFolder) {
        targetFolder.classList.add("drop-inside");
      }
    }
  });

  obsTreeEl.addEventListener("drop", function (ev) {
    if (!treeDrag) return;
    ev.preventDefault();
    var drag = treeDrag;
    treeDrag = null;

    if (drag.type === "folder") {
      var targetFolderNode = ev.target.closest(".obs-folder-node[data-folder-node]");
      clearTreeDropIndicators();
      if (!targetFolderNode) return;
      var targetName = targetFolderNode.dataset.folderNode;
      if (!targetName || targetName === drag.name) return;

      var fromIdx = folders.indexOf(drag.name);
      if (fromIdx === -1) return;
      var fRect = targetFolderNode.getBoundingClientRect();
      var placeAfter = ev.clientY > fRect.top + fRect.height / 2;

      folders.splice(fromIdx, 1);
      var toIdx = folders.indexOf(targetName);
      if (toIdx === -1) toIdx = folders.length;
      folders.splice(placeAfter ? toIdx + 1 : toIdx, 0, drag.name);
      saveVaultCache();
      renderVault();
      return;
    }

    if (drag.type === "file") {
      var movedIdx = notas.findIndex(function (n) { return n.id === drag.id; });
      if (movedIdx === -1) { clearTreeDropIndicators(); return; }
      var movedNote = notas[movedIdx];

      var targetFile = ev.target.closest(".obs-tree-file[data-note-id][data-file-folder]");
      if (targetFile && targetFile.dataset.noteId !== drag.id) {
        var targetId = targetFile.dataset.noteId;
        var targetFolderName = targetFile.dataset.fileFolder || "";
        var r = targetFile.getBoundingClientRect();
        var after = ev.clientY > r.top + r.height / 2;
        clearTreeDropIndicators();

        var folderChanged = movedNote.folder !== targetFolderName;
        movedNote.folder = targetFolderName;
        notas.splice(movedIdx, 1);
        var tIdx = notas.findIndex(function (n) { return n.id === targetId; });
        if (tIdx === -1) tIdx = notas.length;
        notas.splice(after ? tIdx + 1 : tIdx, 0, movedNote);
        expandFolderAncestors(targetFolderName);
        saveVaultCache();
        renderVault();
        if (folderChanged) driveSaveNote(movedNote);
        return;
      }

      var dropFolderNode = ev.target.closest(".obs-folder-node[data-folder-node]");
      clearTreeDropIndicators();
      if (dropFolderNode) {
        var destFolder = dropFolderNode.dataset.folderNode;
        if (destFolder !== undefined && movedNote.folder !== destFolder) {
          movedNote.folder = destFolder;
          expandFolderAncestors(destFolder);
          saveVaultCache();
          renderVault();
          driveSaveNote(movedNote);
        }
      }
    }
  });

  obsTreeEl.addEventListener("dragend", function () {
    treeDrag = null;
    clearTreeDropIndicators();
  });

  document.getElementById("notaBusca").addEventListener("input", renderSearchResults);

  document.getElementById("obsSearchResults").addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-note-id]");
    if (btn) openNoteById(btn.dataset.noteId);
  });

  document.getElementById("obsTagsList").addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-tag-filter]");
    if (!btn) return;
    document.getElementById("notaBusca").value = btn.dataset.tagFilter;
    setExplorerTab("search");
  });

  /* Cliques nas abas abertas */
  document.getElementById("obsOpenTabs").addEventListener("click", function (ev) {
    var closeBtn = ev.target.closest("[data-close-tab]");
    if (closeBtn) {
      ev.stopPropagation();
      closeTab(closeBtn.dataset.closeTab);
      return;
    }
    var tabEl = ev.target.closest("[data-tab-note]");
    if (tabEl) {
      openNoteById(tabEl.dataset.tabNote);
    }
  });

  /* Histórico Voltar / Avançar */
  document.getElementById("btnHistBack").addEventListener("click", function () {
    if (navIndex > 0) {
      navIndex--;
      openNoteById(navHistory[navIndex], true);
    }
  });

  document.getElementById("btnHistFwd").addEventListener("click", function () {
    if (navIndex < navHistory.length - 1) {
      navIndex++;
      openNoteById(navHistory[navIndex], true);
    }
  });

  /* Título inline, pasta, fixar, excluir */
  var noteTitleInput = document.getElementById("noteTitleInput");
  var wikiMenu = document.getElementById("wikiMenu");

  noteTitleInput.addEventListener("input", function () {
    var note = getActiveNote();
    if (!note) return;
    note.titulo = noteTitleInput.value;
    note.atualizadoEm = Date.now();
    saveVaultCache();
    renderFileTree();
    renderOpenTabs();
    renderNoteInspectorAndStatus(note);
    scheduleDriveSave(note);
  });

  noteTitleInput.addEventListener("keydown", function (ev) {
    if (ev.key === "Enter") {
      ev.preventDefault();
      if (obsEditor) {
        obsEditor.focus();
        placeCaretAtEnd(obsEditor.firstElementChild || obsEditor);
      }
    }
  });

  document.getElementById("noteFolderSelect").addEventListener("change", function (ev) {
    var note = getActiveNote();
    if (!note) return;
    note.folder = ev.target.value;
    activeFolder = note.folder;
    note.atualizadoEm = Date.now();
    saveVaultCache();
    renderFileTree();
    renderNoteInspectorAndStatus(note);
    driveSaveNote(note);
  });

  document.getElementById("btnPinNote").addEventListener("click", function () {
    var note = getActiveNote();
    if (!note) return;
    note.fixada = !note.fixada;
    saveVaultCache();
    renderVault();
  });

  document.getElementById("btnDelNote").addEventListener("click", function () {
    var note = getActiveNote();
    if (!note) return;
    if (!confirm('Enviar a nota "' + (note.titulo || "Sem título") + '" para a lixeira do Google Drive?')) return;
    var delNote = note;
    var delId = note.id;
    notas = notas.filter(function (n) { return n.id !== delId; });
    openTabIds = openTabIds.filter(function (id) { return id !== delId; });
    activeNoteId = openTabIds[0] || (notas.length ? notas[0].id : null);
    if (activeNoteId && openTabIds.indexOf(activeNoteId) === -1) openTabIds.push(activeNoteId);
    saveVaultCache();
    renderVault();
    driveDeleteNote(delNote);
  });

  /* ===== UTILITÁRIOS DE CARET & REGRAS INSTANTÂNEAS DO OBSIDIAN ===== */
  function placeCaretAtStart(el) {
    if (!el) return;
    var range = document.createRange();
    var sel = window.getSelection();
    range.selectNodeContents(el);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function placeCaretAtEnd(el) {
    if (!el) return;
    var range = document.createRange();
    var sel = window.getSelection();
    range.selectNodeContents(el);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function placeCaretAfterNode(node) {
    var anchor = document.createTextNode("\u200B");
    node.parentNode.insertBefore(anchor, node.nextSibling);
    var range = document.createRange();
    var sel = window.getSelection();
    range.setStart(anchor, 1);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function getCurrentBlock() {
    var sel = window.getSelection();
    if (!sel || !sel.rangeCount || !obsEditor) return null;
    var node = sel.anchorNode;
    if (!obsEditor.contains(node)) return null;
    var cur = node.nodeType === 3 ? node.parentNode : node;
    while (cur && cur.parentNode !== obsEditor) {
      if (cur.tagName === "LI") return cur;
      cur = cur.parentNode;
    }
    return cur === obsEditor ? null : cur;
  }

  function replaceBlockWith(oldBlock, newEl, focusTarget) {
    if (!oldBlock || !oldBlock.parentNode) return;
    oldBlock.parentNode.replaceChild(newEl, oldBlock);
    placeCaretAtStart(focusTarget || newEl);
  }

  function applyInstantBlockRules() {
    var block = getCurrentBlock();
    if (!block) return false;
    var tag = block.tagName;
    if (tag !== "P" && tag !== "DIV") return false;
    if (block.classList.contains("obs-todo") || block.classList.contains("obs-callout")) return false;

    var raw = (block.textContent || "").replace(/\u200B/g, "").replace(/\u00A0/g, " ");
    var m;

    if ((m = raw.match(/^(#{1,3})\s(.*)$/))) {
      var h = document.createElement("h" + m[1].length);
      if (m[2]) h.textContent = m[2];
      else h.innerHTML = "<br>";
      replaceBlockWith(block, h, h);
      if (m[2]) placeCaretAtEnd(h);
      return true;
    }

    if ((m = raw.match(/^-\s*\[([ xX])\]\s(.*)$/))) {
      var tmp = document.createElement("div");
      tmp.innerHTML = makeTodoBlockHtml(m[1].toLowerCase() === "x", m[2] ? esc(m[2]) : "");
      var todo = tmp.firstElementChild;
      var txtSpan = todo.querySelector(".obs-todo-txt");
      replaceBlockWith(block, todo, txtSpan);
      if (m[2]) placeCaretAtEnd(txtSpan);
      return true;
    }

    if ((m = raw.match(/^[-*]\s(.*)$/))) {
      var ul = document.createElement("ul");
      var li = document.createElement("li");
      if (m[1]) li.textContent = m[1];
      else li.innerHTML = "<br>";
      ul.appendChild(li);
      replaceBlockWith(block, ul, li);
      if (m[1]) placeCaretAtEnd(li);
      return true;
    }

    if ((m = raw.match(/^>\s*\[!(tip|info|warn|warning|note)\]\s(.*)$/i))) {
      var tmpC = document.createElement("div");
      tmpC.innerHTML = makeCalloutBlockHtml(m[1].toLowerCase(), m[2] ? esc(m[2]) : "");
      var callEl = tmpC.firstElementChild;
      var bodySpan = callEl.querySelector(".obs-callout-body");
      replaceBlockWith(block, callEl, bodySpan);
      if (m[2]) placeCaretAtEnd(bodySpan);
      return true;
    }

    if ((m = raw.match(/^>\s(.*)$/))) {
      var bq = document.createElement("blockquote");
      if (m[1]) bq.textContent = m[1];
      else bq.innerHTML = "<br>";
      replaceBlockWith(block, bq, bq);
      if (m[1]) placeCaretAtEnd(bq);
      return true;
    }

    if (/^---+\s$/.test(raw)) {
      var hr = document.createElement("hr");
      var nextP = document.createElement("p");
      nextP.innerHTML = "<br>";
      block.parentNode.insertBefore(hr, block);
      block.parentNode.replaceChild(nextP, block);
      placeCaretAtStart(nextP);
      return true;
    }

    return false;
  }

  function applyInstantInlineRules() {
    var sel = window.getSelection();
    if (!sel || !sel.rangeCount || !sel.isCollapsed) return false;
    var node = sel.anchorNode;
    if (!node || node.nodeType !== 3 || !obsEditor.contains(node)) return false;

    var offset = sel.anchorOffset;
    var before = node.nodeValue.slice(0, offset);
    var after = node.nodeValue.slice(offset);

    function swapMatch(matchLen, el, trailingText) {
      var prefix = before.slice(0, before.length - matchLen);
      var parent = node.parentNode;
      if (prefix) parent.insertBefore(document.createTextNode(prefix), node);
      parent.insertBefore(el, node);
      var restText = (trailingText || "\u200B") + after;
      var restNode = document.createTextNode(restText);
      parent.insertBefore(restNode, node);
      parent.removeChild(node);
      var range = document.createRange();
      range.setStart(restNode, trailingText ? trailingText.length : 1);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      return true;
    }

    var m;
    /* [[Wikilink]] -> link sublinhado clicável instantâneo */
    if ((m = before.match(/\[\[([^\]\n]+)\]\]$/))) {
      var target = m[1].split("|")[0].trim();
      if (target) {
        var a = document.createElement("a");
        a.className = "obs-wikilink" + (findNoteByTitle(target) ? "" : " missing");
        a.dataset.wikiTarget = target;
        a.setAttribute("contenteditable", "false");
        a.textContent = target;
        return swapMatch(m[0].length, a, "\u200B");
      }
    }

    /* **negrito** */
    if ((m = before.match(/\*\*([^*\n]+)\*\*$/))) {
      var strong = document.createElement("strong");
      strong.textContent = m[1];
      return swapMatch(m[0].length, strong);
    }

    /* *itálico* (sem colidir com **) */
    if ((m = before.match(/(^|[^*])\*([^*\n]+)\*$/))) {
      var em = document.createElement("em");
      em.textContent = m[2];
      return swapMatch(m[2].length + 2, em);
    }

    /* ==destaque== */
    if ((m = before.match(/==([^=\n]+)==$/))) {
      var mk = document.createElement("mark");
      mk.textContent = m[1];
      return swapMatch(m[0].length, mk);
    }

    /* ~~riscado~~ */
    if ((m = before.match(/~~([^~\n]+)~~$/))) {
      var del = document.createElement("del");
      del.textContent = m[1];
      return swapMatch(m[0].length, del);
    }

    /* `código` */
    if ((m = before.match(/`([^`\n]+)`$/))) {
      var code = document.createElement("code");
      code.textContent = m[1];
      return swapMatch(m[0].length, code);
    }

    /* #tag + espaço -> pílula de tag */
    if ((m = before.match(/(^|[\s\u00A0])#([a-zA-ZÀ-ÿ0-9_-]{2,30})[\s\u00A0]$/))) {
      var tagTxt = "#" + m[2];
      var span = document.createElement("span");
      span.className = "obs-tag";
      span.dataset.tagFilter = tagTxt.toLowerCase();
      span.setAttribute("contenteditable", "false");
      span.textContent = tagTxt;
      return swapMatch(tagTxt.length + 1, span, " ");
    }

    return false;
  }

  function saveEditorDom(note) {
    if (!note || !obsEditor) return;
    note.texto = editorDomToMarkdown(obsEditor);
    note.atualizadoEm = Date.now();
    saveVaultCache();
    renderMarkdownPreview(note);
    renderNoteInspectorAndStatus(note);
    updateWikiAutocomplete();
    scheduleDriveSave(note);
  }

  /* Barra de Comandos Markdown Rápidos (aplica visualmente na hora!) */
  document.getElementById("obsMdBar").addEventListener("mousedown", function (ev) {
    if (ev.target.closest("[data-md-cmd]")) ev.preventDefault();
  });

  document.getElementById("obsMdBar").addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-md-cmd]");
    if (!btn || !obsEditor) return;
    var note = getActiveNote();
    if (!note) return;
    obsEditor.focus();
    var cmd = btn.dataset.mdCmd;
    var block = getCurrentBlock();
    if (!block) {
      var p = document.createElement("p");
      p.innerHTML = "<br>";
      obsEditor.appendChild(p);
      block = p;
      placeCaretAtStart(p);
    }

    if (cmd === "h1" || cmd === "h2") {
      var h = document.createElement(cmd);
      h.innerHTML = block.innerHTML || "<br>";
      replaceBlockWith(block, h, h);
      placeCaretAtEnd(h);
    } else if (cmd === "bold") {
      document.execCommand("bold");
    } else if (cmd === "italic") {
      document.execCommand("italic");
    } else if (cmd === "highlight") {
      var sel = window.getSelection();
      if (sel && sel.rangeCount) {
        var r = sel.getRangeAt(0);
        var mk = document.createElement("mark");
        mk.textContent = r.toString() || "destaque";
        r.deleteContents();
        r.insertNode(mk);
        placeCaretAfterNode(mk);
      }
    } else if (cmd === "check") {
      var tmp = document.createElement("div");
      tmp.innerHTML = makeTodoBlockHtml(false, block.innerHTML === "<br>" ? "" : block.innerHTML);
      var todo = tmp.firstElementChild;
      var tspan = todo.querySelector(".obs-todo-txt");
      replaceBlockWith(block, todo, tspan);
      placeCaretAtEnd(tspan);
    } else if (cmd === "bullet") {
      document.execCommand("insertUnorderedList");
    } else if (cmd === "quote") {
      var bq = document.createElement("blockquote");
      bq.innerHTML = block.innerHTML || "<br>";
      replaceBlockWith(block, bq, bq);
      placeCaretAtEnd(bq);
    } else if (cmd === "callout") {
      var tmpC = document.createElement("div");
      tmpC.innerHTML = makeCalloutBlockHtml("tip", block.innerHTML === "<br>" ? "Dica importante" : block.innerHTML);
      var callEl = tmpC.firstElementChild;
      var bSpan = callEl.querySelector(".obs-callout-body");
      replaceBlockWith(block, callEl, bSpan);
      placeCaretAtEnd(bSpan);
    } else if (cmd === "wiki") {
      document.execCommand("insertText", false, "[[");
    }

    saveEditorDom(note);
  });

  /* Autocomplete de [[Wikilinks]] dentro do editor WYSIWYG */
  var wikiAnchorNode = null;
  var wikiAnchorOffset = 0;

  function updateWikiAutocomplete() {
    var sel = window.getSelection();
    if (!sel || !sel.rangeCount || !sel.isCollapsed || !obsEditor) {
      wikiMenu.hidden = true;
      return;
    }
    var node = sel.anchorNode;
    if (!node || node.nodeType !== 3 || !obsEditor.contains(node)) {
      wikiMenu.hidden = true;
      return;
    }
    var pos = sel.anchorOffset;
    var before = node.nodeValue.slice(0, pos);
    var match = before.match(/\[\[([^\]\n]{0,40})$/);
    if (!match) {
      wikiMenu.hidden = true;
      return;
    }
    wikiAnchorNode = node;
    wikiAnchorOffset = pos;

    var q = match[1].toLowerCase();
    var note = getActiveNote();
    var candidates = notas.filter(function (n) {
      return (!note || n.id !== note.id) && n.titulo.toLowerCase().indexOf(q) !== -1;
    }).slice(0, 6);

    if (!candidates.length) {
      wikiMenu.hidden = true;
      return;
    }

    wikiMenu.innerHTML = candidates.map(function (c) {
      return '<button type="button" class="wiki-opt" data-insert-wiki="' + esc(c.titulo) + '"><span>[[' + esc(c.titulo) + "]]</span><small>" + esc(c.folder) + "</small></button>";
    }).join("");
    wikiMenu.hidden = false;
  }

  /* Eventos do Editor Obsidian WYSIWYG */
  obsEditor.addEventListener("input", function () {
    var note = getActiveNote();
    if (!note) return;
    if (!obsEditor.firstChild) {
      obsEditor.innerHTML = "<p><br></p>";
      placeCaretAtStart(obsEditor.firstChild);
    }
    if (!applyInstantBlockRules()) {
      applyInstantInlineRules();
    }
    saveEditorDom(note);
  });

  obsEditor.addEventListener("keydown", function (ev) {
    var note = getActiveNote();
    if (!note) return;

    if (ev.key === "Escape") {
      wikiMenu.hidden = true;
      return;
    }

    var block = getCurrentBlock();

    /* Enter inteligente em H1/H2/H3, Callout e Checklist */
    if (ev.key === "Enter" && !ev.shiftKey && block) {
      if (block.tagName === "H1" || block.tagName === "H2" || block.tagName === "H3" || block.classList.contains("obs-callout")) {
        ev.preventDefault();
        var nextP = document.createElement("p");
        nextP.innerHTML = "<br>";
        block.parentNode.insertBefore(nextP, block.nextSibling);
        placeCaretAtStart(nextP);
        saveEditorDom(note);
        return;
      }

      if (block.classList.contains("obs-todo")) {
        ev.preventDefault();
        var txtSpan = block.querySelector(".obs-todo-txt");
        var txt = (txtSpan ? txtSpan.textContent : "").replace(/\u200B/g, "").trim();
        if (!txt) {
          var pExit = document.createElement("p");
          pExit.innerHTML = "<br>";
          replaceBlockWith(block, pExit, pExit);
        } else {
          var tmp = document.createElement("div");
          tmp.innerHTML = makeTodoBlockHtml(false, "");
          var newTodo = tmp.firstElementChild;
          block.parentNode.insertBefore(newTodo, block.nextSibling);
          placeCaretAtStart(newTodo.querySelector(".obs-todo-txt"));
        }
        saveEditorDom(note);
        return;
      }
    }

    /* Backspace no início de título, citação, callout ou checklist reverte para parágrafo normal */
    if (ev.key === "Backspace" && block) {
      var sel = window.getSelection();
      if (sel && sel.isCollapsed && sel.anchorOffset === 0) {
        var special = block.tagName === "H1" || block.tagName === "H2" || block.tagName === "H3" || block.tagName === "BLOCKQUOTE" || block.classList.contains("obs-todo") || block.classList.contains("obs-callout");
        if (special) {
          var innerHost = block.querySelector(".obs-todo-txt, .obs-callout-body") || block;
          var rTest = document.createRange();
          rTest.selectNodeContents(innerHost);
          rTest.setEnd(sel.anchorNode, sel.anchorOffset);
          if (rTest.toString().replace(/\u200B/g, "").length === 0) {
            ev.preventDefault();
            var pRev = document.createElement("p");
            pRev.innerHTML = innerHost.innerHTML || "<br>";
            replaceBlockWith(block, pRev, pRev);
            saveEditorDom(note);
          }
        }
      }
    }
  });

  /* Colar Markdown já renderizado instantaneamente */
  obsEditor.addEventListener("paste", function (ev) {
    var note = getActiveNote();
    if (!note) return;
    var text = (ev.clipboardData || window.clipboardData).getData("text/plain");
    if (!text) return;
    if (text.indexOf("\n") !== -1 || /[#*`=\[\]]/.test(text)) {
      ev.preventDefault();
      var html = markdownToEditorHtml(text);
      document.execCommand("insertHTML", false, html);
      saveEditorDom(note);
    }
  });

  obsEditor.addEventListener("change", function (ev) {
    var cb = ev.target.closest('input[type="checkbox"]');
    if (!cb) return;
    var todo = cb.closest(".obs-todo");
    if (todo) todo.classList.toggle("done", cb.checked);
    var note = getActiveNote();
    if (note) saveEditorDom(note);
  });

  obsEditor.addEventListener("blur", function () {
    setTimeout(function () { wikiMenu.hidden = true; }, 120);
  });

  wikiMenu.addEventListener("mousedown", function (ev) { ev.preventDefault(); });

  wikiMenu.addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-insert-wiki]");
    if (!btn || !wikiAnchorNode || !wikiAnchorNode.parentNode) return;
    var note = getActiveNote();
    if (!note) return;
    var targetTitle = btn.dataset.insertWiki;
    var before = wikiAnchorNode.nodeValue.slice(0, wikiAnchorOffset);
    var after = wikiAnchorNode.nodeValue.slice(wikiAnchorOffset);
    var cleaned = before.replace(/\[\[([^\]\n]*)$/, "");
    var parent = wikiAnchorNode.parentNode;

    if (cleaned) parent.insertBefore(document.createTextNode(cleaned), wikiAnchorNode);
    var a = document.createElement("a");
    a.className = "obs-wikilink";
    a.dataset.wikiTarget = targetTitle;
    a.setAttribute("contenteditable", "false");
    a.textContent = targetTitle;
    parent.insertBefore(a, wikiAnchorNode);

    var restNode = document.createTextNode(" " + after);
    parent.insertBefore(restNode, wikiAnchorNode);
    parent.removeChild(wikiAnchorNode);

    var range = document.createRange();
    var sel = window.getSelection();
    range.setStart(restNode, 1);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);

    wikiMenu.hidden = true;
    saveEditorDom(note);
  });

  function handleCheckToggle(ev) {
    var cb = ev.target.closest("[data-check-line]");
    if (!cb) return;
    var note = getActiveNote();
    if (!note) return;
    var idx = Number(cb.dataset.checkLine);
    var lines = note.texto.split(/\r?\n/);
    if (lines[idx] !== undefined) {
      lines[idx] = lines[idx].replace(/^(\s*-\s*\[)[ xX](\]\s+)/, "$1" + (cb.checked ? "x" : " ") + "$2");
      note.texto = lines.join("\n");
      note.atualizadoEm = Date.now();
      saveVaultCache();
      renderLiveEditor(note);
      renderMarkdownPreview(note);
      scheduleDriveSave(note);
    }
  }

  document.getElementById("notePreview").addEventListener("change", handleCheckToggle);

  /* Cliques em links, backlinks, tags e sumário */
  document.getElementById("obsApp").addEventListener("click", function (ev) {
    var wikiBtn = ev.target.closest("[data-wiki-target]");
    if (wikiBtn) {
      ev.preventDefault();
      openOrCreateNoteByTitle(wikiBtn.dataset.wikiTarget);
      return;
    }
    var jumpBtn = ev.target.closest("[data-jump-id]");
    if (jumpBtn) {
      openNoteById(jumpBtn.dataset.jumpId);
      return;
    }
    var outlineBtn = ev.target.closest("[data-outline-line]");
    if (outlineBtn) {
      var note = getActiveNote();
      if (!note || !obsEditor) return;
      var headingText = outlineBtn.textContent.trim();
      if (noteMode !== "edit") setNoteMode("edit");
      var headings = obsEditor.querySelectorAll("h1, h2, h3");
      for (var i = 0; i < headings.length; i++) {
        if (headings[i].textContent.trim() === headingText) {
          headings[i].scrollIntoView({ behavior: "smooth", block: "center" });
          placeCaretAtEnd(headings[i]);
          return;
        }
      }
      return;
    }
    var tagBtn = ev.target.closest("[data-tag-filter]");
    if (tagBtn && !ev.target.closest("#obsTagsList")) {
      explorerOpen = true;
      applyPanelLayout();
      document.getElementById("notaBusca").value = tagBtn.dataset.tagFilter;
      setExplorerTab("search");
      document.getElementById("vaultSidebar").classList.add("open");
    }
  });

  /* Clique nos nós do Grafo Local */
  var localCanvas = document.getElementById("localGraphCanvas");
  if (localCanvas) {
    localCanvas.addEventListener("click", function (ev) {
      var rect = localCanvas.getBoundingClientRect();
      var x = ev.clientX - rect.left;
      var y = ev.clientY - rect.top;
      for (var i = 0; i < localGraphNodes.length; i++) {
        var gn = localGraphNodes[i];
        if (Math.hypot(x - gn.x, y - gn.y) <= 16) {
          openNoteById(gn.id);
          return;
        }
      }
    });
    localCanvas.addEventListener("mousemove", function (ev) {
      var rect = localCanvas.getBoundingClientRect();
      var x = ev.clientX - rect.left;
      var y = ev.clientY - rect.top;
      var hit = localGraphNodes.some(function (gn) { return Math.hypot(x - gn.x, y - gn.y) <= 16; });
      localCanvas.style.cursor = hit ? "pointer" : "default";
    });
  }

  /* ===== QUICK SWITCHER (CTRL+K ESTILO OBSIDIAN) ===== */
  var qsModal = document.getElementById("obsQuickModal");
  var qsInput = document.getElementById("obsQuickInput");
  var qsList = document.getElementById("obsQuickList");

  function renderQuickList() {
    var q = (qsInput.value || "").trim();
    var low = q.toLowerCase();
    var matches = notas.filter(function (n) {
      return !low || (n.titulo + " " + n.folder).toLowerCase().indexOf(low) !== -1;
    }).slice(0, 8);

    var html = matches.map(function (n, idx) {
      return (
        '<button type="button" class="obs-qs-item ' + (idx === 0 ? "first" : "") + '" data-qs-id="' + esc(n.id) + '">' +
          "<span>📄 " + esc(n.titulo || "Sem título") + "</span>" +
          "<small>" + esc(n.folder) + "</small>" +
        "</button>"
      );
    }).join("");

    if (q && !findNoteByTitle(q)) {
      html +=
        '<button type="button" class="obs-qs-item create" data-qs-create="' + esc(q) + '">' +
          '<span>➕ Criar nova nota "' + esc(q) + '"</span>' +
          "<small>" + esc(activeFolder || "Geral") + "</small>" +
        "</button>";
    }

    qsList.innerHTML = html || '<div class="obs-insp-empty" style="padding:14px">Digite para buscar ou criar uma nota.</div>';
  }

  function openQuickSwitcher() {
    qsModal.hidden = false;
    qsInput.value = "";
    renderQuickList();
    qsInput.focus();
  }

  function closeQuickSwitcher() {
    qsModal.hidden = true;
  }

  document.getElementById("btnQuickSwitcher").addEventListener("click", openQuickSwitcher);
  qsModal.addEventListener("click", function (ev) {
    if (ev.target === qsModal) closeQuickSwitcher();
  });
  qsInput.addEventListener("input", renderQuickList);
  qsInput.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape") {
      ev.preventDefault();
      closeQuickSwitcher();
      return;
    }
    if (ev.key === "Enter") {
      ev.preventDefault();
      var first = qsList.querySelector(".obs-qs-item");
      if (first) first.click();
    }
  });
  qsList.addEventListener("click", function (ev) {
    var item = ev.target.closest(".obs-qs-item");
    if (!item) return;
    closeQuickSwitcher();
    if (item.dataset.qsId) openNoteById(item.dataset.qsId);
    else if (item.dataset.qsCreate) openOrCreateNoteByTitle(item.dataset.qsCreate);
  });

  document.addEventListener("keydown", function (ev) {
    if (activeSub !== "notas") return;
    if ((ev.ctrlKey || ev.metaKey) && (ev.key.toLowerCase() === "k" || ev.key.toLowerCase() === "o")) {
      ev.preventDefault();
      if (qsModal.hidden) openQuickSwitcher();
      else closeQuickSwitcher();
      return;
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "e") {
      ev.preventDefault();
      setNoteMode(noteMode === "read" ? "edit" : "read");
    }
  });

  /* ===== GRAFO GLOBAL RESPONSIVO ESTILO OBSIDIAN (PAN, ZOOM, ALPHA COOLING, ZERO FLICKER) ===== */
  var graphCanvas = document.getElementById("graphCanvas");
  var graphNodes = [];
  var graphEdges = [];
  var graphNodeMap = {};
  var graphRaf = null;
  var graphAlpha = 0;
  var graphCam = { x: 0, y: 0, zoom: 1 };
  var hoverNode = null;
  var dragNode = null;
  var panActive = false;
  var panStartX = 0;
  var panStartY = 0;
  var panCamStartX = 0;
  var panCamStartY = 0;
  var dragMoved = false;
  var dragStartX = 0;
  var dragStartY = 0;
  var activePointers = {};
  var pinchStartDist = 0;
  var pinchStartZoom = 1;

  function screenToWorld(sx, sy) {
    var wrap = graphCanvas.parentElement;
    var w = (wrap && wrap.clientWidth) || 600;
    var h = (wrap && wrap.clientHeight) || 420;
    return {
      x: (sx - w / 2) / graphCam.zoom + graphCam.x,
      y: (sy - h / 2) / graphCam.zoom + graphCam.y
    };
  }

  function fitGraphToView() {
    var wrap = graphCanvas.parentElement;
    var w = (wrap && wrap.clientWidth) || 600;
    var h = (wrap && wrap.clientHeight) || 420;
    if (!graphNodes.length) {
      graphCam = { x: 0, y: 0, zoom: 1 };
      return;
    }
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    graphNodes.forEach(function (n) {
      if (n.x < minX) minX = n.x;
      if (n.x > maxX) maxX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.y > maxY) maxY = n.y;
    });
    var spanX = Math.max(160, maxX - minX + 140);
    var spanY = Math.max(160, maxY - minY + 140);
    graphCam.x = (minX + maxX) / 2;
    graphCam.y = (minY + maxY) / 2;
    graphCam.zoom = Math.max(0.26, Math.min(1.35, Math.min(w / spanX, h / spanY) * 0.92));
  }

  function buildGraphData(preservePos) {
    var includeTags = document.getElementById("chkGraphTags").checked;

    var oldPos = {};
    if (preservePos) {
      graphNodes.forEach(function (n) { oldPos[n.id] = { x: n.x, y: n.y }; });
    }

    /* Agrupa posições iniciais por pasta raiz para clusters limpos desde o 1º frame */
    var rootGroups = [];
    notas.forEach(function (n) {
      var r = rootFolderName(n.folder) || "Notas";
      if (rootGroups.indexOf(r) === -1) rootGroups.push(r);
    });
    var groupRadius = Math.max(140, Math.sqrt(Math.max(1, notas.length)) * 38);
    var groupCounters = {};

    graphNodes = notas.map(function (n, idx) {
      var rName = rootFolderName(n.folder) || "Notas";
      var gIdx = Math.max(0, rootGroups.indexOf(rName));
      var gAngle = (gIdx / Math.max(1, rootGroups.length)) * Math.PI * 2;
      var cx = rootGroups.length > 1 ? Math.cos(gAngle) * groupRadius : 0;
      var cy = rootGroups.length > 1 ? Math.sin(gAngle) * groupRadius : 0;
      var localIdx = groupCounters[rName] || 0;
      groupCounters[rName] = localIdx + 1;

      var golden = localIdx * 2.399963229728653;
      var localR = 26 * Math.sqrt(localIdx + 1);
      var prev = oldPos[n.id];

      return {
        id: n.id,
        title: n.titulo || "Sem título",
        folder: n.folder || "",
        rootFolder: rName,
        color: folderColor(n.folder || ""),
        tags: extractTags(n.texto),
        x: prev ? prev.x : cx + Math.cos(golden) * localR,
        y: prev ? prev.y : cy + Math.sin(golden) * localR,
        vx: 0,
        vy: 0,
        degree: 0
      };
    });

    graphNodeMap = {};
    var byTitle = {};
    graphNodes.forEach(function (gn) {
      graphNodeMap[gn.id] = gn;
      byTitle[normTitle(gn.title)] = gn;
    });

    var edgeSet = {};
    graphEdges = [];

    function addEdge(aId, bId, kind) {
      if (aId === bId) return;
      var key = aId < bId ? aId + "|" + bId + "|" + kind : bId + "|" + aId + "|" + kind;
      if (edgeSet[key]) return;
      edgeSet[key] = true;
      graphEdges.push({ source: aId, target: bId, kind: kind });
    }

    notas.forEach(function (n) {
      extractWikiLinks(n.texto).forEach(function (targetTitle) {
        var target = byTitle[normTitle(targetTitle)];
        if (target) addEdge(n.id, target.id, "link");
      });
    });

    if (includeTags) {
      for (var i = 0; i < graphNodes.length; i++) {
        for (var j = i + 1; j < graphNodes.length; j++) {
          var shared = graphNodes[i].tags.some(function (t) { return graphNodes[j].tags.indexOf(t) !== -1; });
          if (shared) addEdge(graphNodes[i].id, graphNodes[j].id, "tag");
        }
      }
    }

    graphEdges.forEach(function (e) {
      if (graphNodeMap[e.source]) graphNodeMap[e.source].degree++;
      if (graphNodeMap[e.target]) graphNodeMap[e.target].degree++;
    });

    document.getElementById("graphStats").textContent =
      graphNodes.length + " nós • " + graphEdges.length + " conexões";

    document.getElementById("graphLegend").innerHTML = rootGroups.map(function (f) {
      return '<span class="legend-item"><i class="legend-dot" style="background:' + folderColor(f) + '"></i>' + esc(f) + "</span>";
    }).join("");
  }

  function tickGraphPhysics(alpha) {
    var count = graphNodes.length;
    if (!count) return;

    var repStrength = 3400;
    var minDistSq = 36 * 36;
    var maxForce = 18;
    var gravity = 0.014;

    for (var i = 0; i < count; i++) {
      var a = graphNodes[i];
      a.vx += -a.x * gravity * alpha;
      a.vy += -a.y * gravity * alpha;

      for (var j = i + 1; j < count; j++) {
        var b = graphNodes[j];
        var dx = b.x - a.x;
        var dy = b.y - a.y;
        var d2 = dx * dx + dy * dy;
        if (d2 > 680 * 680) continue;
        if (d2 < 0.01) {
          dx = (i % 2 === 0 ? 1 : -1) * 0.5;
          dy = (j % 2 === 0 ? 1 : -1) * 0.5;
          d2 = 0.5;
        }
        var dist = Math.sqrt(d2);
        var rep = Math.min(maxForce, (repStrength / Math.max(minDistSq, d2))) * alpha;
        var fx = (dx / dist) * rep;
        var fy = (dy / dist) * rep;
        a.vx -= fx;
        a.vy -= fy;
        b.vx += fx;
        b.vy += fy;
      }
    }

    for (var eIdx = 0; eIdx < graphEdges.length; eIdx++) {
      var e = graphEdges[eIdx];
      var s = graphNodeMap[e.source];
      var t = graphNodeMap[e.target];
      if (!s || !t) continue;
      var edx = t.x - s.x;
      var edy = t.y - s.y;
      var edist = Math.sqrt(edx * edx + edy * edy) || 1;
      var targetDist = e.kind === "link" ? 95 : 155;
      var k = (e.kind === "link" ? 0.045 : 0.012) * alpha;
      var force = (edist - targetDist) * k;
      var efx = (edx / edist) * force;
      var efy = (edy / edist) * force;
      s.vx += efx;
      s.vy += efy;
      t.vx -= efx;
      t.vy -= efy;
    }

    var damping = 0.78;
    var maxSpeed = 14;
    for (var kIdx = 0; kIdx < count; kIdx++) {
      var n = graphNodes[kIdx];
      if (n === dragNode) {
        n.vx = 0;
        n.vy = 0;
        continue;
      }
      n.vx *= damping;
      n.vy *= damping;
      var spd = Math.hypot(n.vx, n.vy);
      if (spd > maxSpeed) {
        n.vx = (n.vx / spd) * maxSpeed;
        n.vy = (n.vy / spd) * maxSpeed;
      }
      n.x += n.vx;
      n.y += n.vy;
    }
  }

  function drawGraphFrame() {
    var wrap = graphCanvas.parentElement;
    if (!wrap) return;
    var w = wrap.clientWidth || 600;
    var h = wrap.clientHeight || 420;
    if (w < 10 || h < 10) return;

    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var targetW = Math.round(w * dpr);
    var targetH = Math.round(h * dpr);
    if (graphCanvas.width !== targetW || graphCanvas.height !== targetH) {
      graphCanvas.width = targetW;
      graphCanvas.height = targetH;
    }

    var ctx = graphCanvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    var isDark = window.CVTheme && window.CVTheme.resolved() === "dark";
    var bgColor = isDark ? "#0B1713" : "#F3F5F4";
    var textColor = isDark ? "#ECF3EF" : "#111827";
    var lineBase = isDark ? "rgba(151,174,163,0.26)" : "rgba(107,114,128,0.28)";
    var activeStroke = isDark ? "#6EE7B7" : "#2A5C43";

    var neighbors = {};
    if (hoverNode) {
      neighbors[hoverNode.id] = true;
      graphEdges.forEach(function (e) {
        if (e.source === hoverNode.id) neighbors[e.target] = true;
        if (e.target === hoverNode.id) neighbors[e.source] = true;
      });
    }

    /* Aplica transformação de câmera (pan + zoom) */
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(graphCam.zoom, graphCam.zoom);
    ctx.translate(-graphCam.x, -graphCam.y);

    /* Arestas */
    for (var i = 0; i < graphEdges.length; i++) {
      var e = graphEdges[i];
      var s = graphNodeMap[e.source];
      var t = graphNodeMap[e.target];
      if (!s || !t) continue;
      var activeEdge = hoverNode && (s.id === hoverNode.id || t.id === hoverNode.id);
      ctx.beginPath();
      if (e.kind === "tag") ctx.setLineDash([4 / graphCam.zoom, 4 / graphCam.zoom]);
      else ctx.setLineDash([]);
      ctx.strokeStyle = activeEdge ? activeStroke : lineBase;
      ctx.lineWidth = (activeEdge ? 2 : 1) / graphCam.zoom;
      ctx.globalAlpha = hoverNode && !activeEdge ? 0.12 : 1;
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(t.x, t.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    /* Nós */
    for (var j = 0; j < graphNodes.length; j++) {
      var n = graphNodes[j];
      var radius = 5.5 + Math.min(9, Math.sqrt(n.degree) * 2.6);
      var dimmed = hoverNode && !neighbors[n.id];
      ctx.globalAlpha = dimmed ? 0.18 : 1;

      if (n.id === activeNoteId || n === hoverNode) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, radius + 4.5 / graphCam.zoom, 0, Math.PI * 2);
        ctx.fillStyle = isDark ? "rgba(110,231,183,0.22)" : "rgba(42,92,67,0.18)";
        ctx.fill();
      }

      ctx.beginPath();
      ctx.arc(n.x, n.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = n.color;
      ctx.fill();

      if (n.id === activeNoteId || n === hoverNode) {
        ctx.lineWidth = 2 / graphCam.zoom;
        ctx.strokeStyle = activeStroke;
        ctx.stroke();
      }
    }

    /* Rótulo limpo exibido SOMENTE ao passar o mouse sobre o nó */
    if (hoverNode) {
      var rHov = 5.5 + Math.min(9, Math.sqrt(hoverNode.degree) * 2.6);
      var fontPx = 12 / graphCam.zoom;
      var label = hoverNode.title || "Sem título";
      ctx.font = "700 " + fontPx + "px 'Plus Jakarta Sans', system-ui, sans-serif";
      var tw = ctx.measureText(label).width;
      var padX = 9 / graphCam.zoom;
      var padY = 5 / graphCam.zoom;
      var boxW = tw + padX * 2;
      var boxH = fontPx + padY * 2;
      var bx = hoverNode.x - boxW / 2;
      var by = hoverNode.y + rHov + 6 / graphCam.zoom;
      var rad = 8 / graphCam.zoom;

      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, rad);
      ctx.fillStyle = isDark ? "rgba(18, 35, 28, 0.94)" : "rgba(255, 255, 255, 0.96)";
      ctx.fill();
      ctx.lineWidth = 1.2 / graphCam.zoom;
      ctx.strokeStyle = activeStroke;
      ctx.stroke();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = textColor;
      ctx.fillText(label, hoverNode.x, by + boxH / 2);
    }

    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function stepGraph() {
    if (noteMode !== "graph" || activeSub !== "notas") {
      graphRaf = null;
      return;
    }

    if (graphAlpha > 0.003 || dragNode) {
      tickGraphPhysics(Math.max(graphAlpha, dragNode ? 0.14 : 0));
      if (!dragNode) graphAlpha *= 0.96;
      drawGraphFrame();
      graphRaf = requestAnimationFrame(stepGraph);
    } else {
      graphAlpha = 0;
      drawGraphFrame();
      graphRaf = null;
    }
  }

  function wakeGraph(energy) {
    if (energy !== undefined) graphAlpha = Math.max(graphAlpha, energy);
    if (!graphRaf && noteMode === "graph" && activeSub === "notas") {
      graphRaf = requestAnimationFrame(stepGraph);
    } else if (noteMode === "graph" && activeSub === "notas") {
      drawGraphFrame();
    }
  }

  function initGraphSimulation(forceReheat) {
    buildGraphData(!forceReheat && graphNodes.length === notas.length);
    /* Pré-aquecimento síncrono para abrir já organizado e sem explosão/flicker */
    if (forceReheat || graphAlpha === 0) {
      var warmAlpha = 1;
      for (var t = 0; t < 130; t++) {
        tickGraphPhysics(warmAlpha);
        warmAlpha *= 0.97;
      }
      fitGraphToView();
      graphAlpha = 0.08;
    }
    if (graphRaf) {
      cancelAnimationFrame(graphRaf);
      graphRaf = null;
    }
    wakeGraph(graphAlpha);
  }

  function canvasCoords(ev) {
    var rect = graphCanvas.getBoundingClientRect();
    return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
  }

  function hitNode(sx, sy) {
    var pt = screenToWorld(sx, sy);
    var pad = 8 / graphCam.zoom;
    for (var i = graphNodes.length - 1; i >= 0; i--) {
      var n = graphNodes[i];
      var r = 5.5 + Math.min(9, Math.sqrt(n.degree) * 2.6) + pad;
      if (Math.hypot(pt.x - n.x, pt.y - n.y) <= r) return n;
    }
    return null;
  }

  function zoomAt(sx, sy, factor) {
    var before = screenToWorld(sx, sy);
    graphCam.zoom = Math.max(0.22, Math.min(3.2, graphCam.zoom * factor));
    var after = screenToWorld(sx, sy);
    graphCam.x += before.x - after.x;
    graphCam.y += before.y - after.y;
    drawGraphFrame();
  }

  graphCanvas.addEventListener("wheel", function (ev) {
    ev.preventDefault();
    var pt = canvasCoords(ev);
    var factor = ev.deltaY < 0 ? 1.14 : 1 / 1.14;
    zoomAt(pt.x, pt.y, factor);
  }, { passive: false });

  graphCanvas.addEventListener("pointerdown", function (ev) {
    var pt = canvasCoords(ev);
    activePointers[ev.pointerId] = pt;
    var ids = Object.keys(activePointers);
    if (ids.length === 2) {
      var p1 = activePointers[ids[0]], p2 = activePointers[ids[1]];
      pinchStartDist = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
      pinchStartZoom = graphCam.zoom;
      dragNode = null;
      panActive = false;
      return;
    }

    dragStartX = pt.x;
    dragStartY = pt.y;
    dragMoved = false;
    dragNode = hitNode(pt.x, pt.y);
    if (dragNode) {
      panActive = false;
      graphCanvas.setPointerCapture(ev.pointerId);
      wakeGraph(0.22);
    } else {
      panActive = true;
      panStartX = pt.x;
      panStartY = pt.y;
      panCamStartX = graphCam.x;
      panCamStartY = graphCam.y;
      graphCanvas.setPointerCapture(ev.pointerId);
      graphCanvas.style.cursor = "grabbing";
    }
  });

  graphCanvas.addEventListener("pointermove", function (ev) {
    var pt = canvasCoords(ev);
    if (activePointers[ev.pointerId]) activePointers[ev.pointerId] = pt;
    var ids = Object.keys(activePointers);
    if (ids.length === 2 && pinchStartDist > 0) {
      var p1 = activePointers[ids[0]], p2 = activePointers[ids[1]];
      var dist = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
      graphCam.zoom = Math.max(0.22, Math.min(3.2, pinchStartZoom * (dist / pinchStartDist)));
      drawGraphFrame();
      return;
    }

    if (dragNode) {
      if (Math.hypot(pt.x - dragStartX, pt.y - dragStartY) > 4) dragMoved = true;
      var wpt = screenToWorld(pt.x, pt.y);
      dragNode.x = wpt.x;
      dragNode.y = wpt.y;
      dragNode.vx = 0;
      dragNode.vy = 0;
      wakeGraph(0.18);
    } else if (panActive) {
      if (Math.hypot(pt.x - panStartX, pt.y - panStartY) > 3) dragMoved = true;
      graphCam.x = panCamStartX - (pt.x - panStartX) / graphCam.zoom;
      graphCam.y = panCamStartY - (pt.y - panStartY) / graphCam.zoom;
      drawGraphFrame();
    } else {
      var nextHover = hitNode(pt.x, pt.y);
      if (nextHover !== hoverNode) {
        hoverNode = nextHover;
        graphCanvas.style.cursor = hoverNode ? "pointer" : "grab";
        drawGraphFrame();
      }
    }
  });

  graphCanvas.addEventListener("pointerup", function (ev) {
    delete activePointers[ev.pointerId];
    if (dragNode && !dragMoved) {
      openNoteById(dragNode.id);
      setNoteMode("edit");
    }
    dragNode = null;
    panActive = false;
    graphCanvas.style.cursor = hoverNode ? "pointer" : "grab";
    try { graphCanvas.releasePointerCapture(ev.pointerId); } catch (e) {}
  });

  graphCanvas.addEventListener("pointercancel", function (ev) {
    delete activePointers[ev.pointerId];
    dragNode = null;
    panActive = false;
  });

  graphCanvas.addEventListener("pointerleave", function () {
    if (!dragNode && !panActive && hoverNode) {
      hoverNode = null;
      drawGraphFrame();
    }
  });

  document.getElementById("chkGraphTags").addEventListener("change", function () { initGraphSimulation(true); });
  document.getElementById("btnResetGraph").addEventListener("click", function () {
    graphNodes = [];
    initGraphSimulation(true);
  });

  function doFitGraph() {
    fitGraphToView();
    drawGraphFrame();
  }
  document.getElementById("btnFitGraph").addEventListener("click", doFitGraph);
  document.getElementById("btnGraphFitFab").addEventListener("click", doFitGraph);
  document.getElementById("btnGraphZoomIn").addEventListener("click", function () {
    var wrap = graphCanvas.parentElement;
    zoomAt((wrap.clientWidth || 600) / 2, (wrap.clientHeight || 420) / 2, 1.25);
  });
  document.getElementById("btnGraphZoomOut").addEventListener("click", function () {
    var wrap = graphCanvas.parentElement;
    zoomAt((wrap.clientWidth || 600) / 2, (wrap.clientHeight || 420) / 2, 1 / 1.25);
  });

  if (typeof ResizeObserver !== "undefined" && graphCanvas && graphCanvas.parentElement) {
    new ResizeObserver(function () {
      if (activeSub === "notas" && noteMode === "graph") {
        drawGraphFrame();
      }
    }).observe(graphCanvas.parentElement);
  }

  window.addEventListener("resize", function () {
    if (activeSub === "notas") {
      if (noteMode === "graph") drawGraphFrame();
      else renderLocalGraph();
    }
  });

  var syncToastTimer = null;
  var btnSync = document.getElementById("btnSync");
  if (btnSync) {
    btnSync.addEventListener("click", function () {
      var toast = document.getElementById("syncToast");
      if (!toast) return;
      toast.textContent = "Sincronização com Google Sheets em breve nesta seção.";
      toast.hidden = false;
      clearTimeout(syncToastTimer);
      syncToastTimer = setTimeout(function () { toast.hidden = true; }, 2400);
    });
  }

  /* ===== SINCRONIZAÇÃO DIRETA COM GOOGLE DRIVE (BANCO DE DADOS SEM LOCALSTORAGE) ===== */
  function buildDriveAppsScript(customToken) {
    var tk = (customToken && customToken.trim().length >= 8) ? customToken.trim() : "TROQUE_ESTE_TOKEN_SECRETO";
    return [
      "/**",
      " * Backend Google Apps Script — Cofre de Notas no Google Drive (Controle Vida)",
      " * Pasta alvo: https://drive.google.com/drive/folders/" + DRIVE_ROOT_FOLDER_ID,
      " * Como usar:",
      " * 1. Acesse script.google.com > Novo projeto.",
      " * 2. Apague o código padrão e cole todo este arquivo.",
      " * 3. Confira o API_TOKEN (8+ caracteres) e clique em Salvar.",
      " * 4. Implantar > Nova implantação > Tipo: App da Web",
      " *    - Executar como: Eu",
      " *    - Quem pode acessar: Qualquer pessoa",
      " * 5. Copie a URL (/exec) gerada e cole no modal 'Conectar Drive' da aba Notas.",
      " */",
      "",
      'const ROOT_FOLDER_ID = "' + DRIVE_ROOT_FOLDER_ID + '";',
      'const API_TOKEN = "' + tk.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '";',
      'const IGNORED_FOLDERS = [".obsidian", ".trash", "gemini-scribe"];',
      "",
      "function isAuthorized(token) {",
      '  const expected = String(API_TOKEN || "").trim();',
      '  const provided = String(token || "").trim();',
      '  if (!expected || expected === "TROQUE_ESTE_TOKEN_SECRETO" || expected.length < 8) return false;',
      "  if (provided.length !== expected.length) return false;",
      "  let diff = 0;",
      "  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i);",
      "  return diff === 0;",
      "}",
      "",
      "function jsonRes(obj) {",
      "  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);",
      "}",
      "",
      "function doGet() {",
      '  return jsonRes({ ok: false, error: "Método GET desativado por segurança. Use POST." });',
      "}",
      "",
      "function doPost(e) {",
      "  let lock = null;",
      "  try {",
      '    const raw = (e && e.postData && e.postData.contents) || "{}";',
      "    const body = JSON.parse(raw);",
      "    if (!isAuthorized(body.token)) {",
      '      return jsonRes({ ok: false, error: "Token inválido ou não configurado no Code.gs (8+ caracteres)." });',
      "    }",
      "    const root = DriveApp.getFolderById(ROOT_FOLDER_ID);",
      '    const action = body.action || "pull";',
      "",
      '    /* Leitura (pull) não precisa de Lock — evita erro de tempo limite ao recarregar */',
      '    if (action === "pull") {',
      "      const folders = [];",
      "      const notes = [];",
      "      const images = {};",
      '      scanFolder(root, "", folders, notes, images);',
      "      return jsonRes({ ok: true, serverTime: Date.now(), folders: folders, notes: notes, images: images });",
      "    }",
      "",
      "    /* Apenas operações de escrita usam LockService */",
      "    lock = LockService.getScriptLock();",
      "    lock.waitLock(25000);",
      "",
      '    if (action === "saveNote" && body.note) {',
      "      return jsonRes(handleSaveNote(root, body.note));",
      "    }",
      "",
      '    if (action === "deleteNote" && body.driveId) {',
      "      DriveApp.getFileById(body.driveId).setTrashed(true);",
      "      return jsonRes({ ok: true, serverTime: Date.now() });",
      "    }",
      "",
      '    if (action === "createFolder" && body.path) {',
      "      ensureFolderPath(root, body.path);",
      "      return jsonRes({ ok: true, serverTime: Date.now() });",
      "    }",
      "",
      '    if (action === "deleteFolder" && body.path) {',
      "      const dir = findFolderByPath(root, body.path);",
      "      if (dir && dir.getId() !== root.getId()) dir.setTrashed(true);",
      "      return jsonRes({ ok: true, serverTime: Date.now() });",
      "    }",
      "",
      '    return jsonRes({ ok: false, error: "Ação desconhecida: " + action });',
      "  } catch (err) {",
      "    return jsonRes({ ok: false, error: String(err && err.message ? err.message : err) });",
      "  } finally {",
      "    if (lock) { try { lock.releaseLock(); } catch (_) {} }",
      "  }",
      "}",
      "",
      "function scanFolder(dir, relPath, folders, notes, images) {",
      "  const files = dir.getFiles();",
      "  while (files.hasNext()) {",
      "    const f = files.next();",
      "    if (f.isTrashed()) continue;",
      "    const name = f.getName();",
      "    if (/\\.md$/i.test(name)) {",
      '      const title = name.replace(/\\.md$/i, "");',
      '      let text = "";',
      '      try { text = f.getBlob().getDataAsString("UTF-8"); } catch (_) {}',
      "      const upd = f.getLastUpdated() ? f.getLastUpdated().getTime() : Date.now();",
      "      notes.push({",
      "        id: f.getId(),",
      "        driveId: f.getId(),",
      "        titulo: title,",
      "        folder: relPath,",
      "        fixada: false,",
      "        criadoEm: upd,",
      "        atualizadoEm: upd,",
      "        texto: text",
      "      });",
      "    } else if (/\\.(png|jpe?g|webp|gif)$/i.test(name)) {",
      "      images[name] = f.getId();",
      "      images[name.toLowerCase()] = f.getId();",
      "    }",
      "  }",
      "",
      "  const subs = [];",
      "  const it = dir.getFolders();",
      "  while (it.hasNext()) {",
      "    const sub = it.next();",
      "    if (sub.isTrashed()) continue;",
      "    const sName = sub.getName();",
      "    if (IGNORED_FOLDERS.indexOf(sName) !== -1 || sName.startsWith(\".\")) continue;",
      "    subs.push(sub);",
      "  }",
      '  subs.sort((a, b) => a.getName().localeCompare(b.getName(), "pt-BR", { numeric: true }));',
      "  subs.forEach(sub => {",
      '    const nextPath = relPath ? relPath + "/" + sub.getName() : sub.getName();',
      "    folders.push(nextPath);",
      "    scanFolder(sub, nextPath, folders, notes, images);",
      "  });",
      "}",
      "",
      "function ensureFolderPath(root, relPath) {",
      '  const clean = String(relPath || "").replace(/^\\/+|\\/+$/g, "");',
      "  if (!clean) return root;",
      '  const parts = clean.split("/").filter(Boolean);',
      "  let cur = root;",
      "  parts.forEach(part => {",
      "    const it = cur.getFoldersByName(part);",
      "    let found = null;",
      "    while (it.hasNext()) { const cand = it.next(); if (!cand.isTrashed()) { found = cand; break; } }",
      "    cur = found || cur.createFolder(part);",
      "  });",
      "  return cur;",
      "}",
      "",
      "function findFolderByPath(root, relPath) {",
      '  const clean = String(relPath || "").replace(/^\\/+|\\/+$/g, "");',
      "  if (!clean) return root;",
      '  const parts = clean.split("/").filter(Boolean);',
      "  let cur = root;",
      "  for (let i = 0; i < parts.length; i++) {",
      "    const it = cur.getFoldersByName(parts[i]);",
      "    let found = null;",
      "    while (it.hasNext()) { const cand = it.next(); if (!cand.isTrashed()) { found = cand; break; } }",
      "    if (!found) return null;",
      "    cur = found;",
      "  }",
      "  return cur;",
      "}",
      "",
      "function handleSaveNote(root, note) {",
      "  const targetDir = ensureFolderPath(root, note.folder || \"\");",
      '  const safeTitle = String(note.titulo || "Sem título").trim().replace(/[\\\\/:*?\"<>|]/g, "-") || "Sem título";',
      '  const fileName = safeTitle + ".md";',
      '  const content = String(note.texto || "");',
      "",
      "  let file = null;",
      "  if (note.driveId) {",
      "    try { file = DriveApp.getFileById(note.driveId); if (file.isTrashed()) file = null; } catch (_) { file = null; }",
      "  }",
      "",
      "  if (file) {",
      "    file.setContent(content);",
      "    if (file.getName() !== fileName) file.setName(fileName);",
      "    const parents = file.getParents();",
      "    let curParentId = parents.hasNext() ? parents.next().getId() : null;",
      "    if (curParentId !== targetDir.getId()) {",
      "      file.moveTo(targetDir);",
      "    }",
      "  } else {",
      "    file = targetDir.createFile(fileName, content, MimeType.PLAIN_TEXT);",
      "  }",
      "",
      "  return { ok: true, driveId: file.getId(), serverTime: Date.now() };",
      "}"
    ].join("\n");
  }

  var driveBusy = false;
  var driveSaveTimers = {};
  var driveStatusMsg = "Nenhuma pasta do Google Drive conectada.";

  function setDriveSyncUI(kind, lbl, detail) {
    if (detail) driveStatusMsg = detail;
    var btn = document.getElementById("btnDriveSync");
    var txt = document.getElementById("driveSyncLbl");
    var stat = document.getElementById("drStat");
    if (btn) {
      btn.className = "obs-drive-btn" + (kind ? " " + kind : "");
      btn.title = "Sincronização: " + lbl;
      btn.setAttribute("aria-label", "Sincronização: " + lbl);
    }
    if (txt) txt.textContent = lbl;
    if (stat) {
      stat.textContent = driveStatusMsg;
      stat.className = "sy-stat" + (kind === "ok" ? " ok" : kind === "err" ? " err" : "");
    }
  }

  function refreshDriveSyncBadge() {
    if (!driveCfg.url) {
      setDriveSyncUI("", "Conectar Drive", "Nenhuma pasta do Google Drive conectada.");
      return;
    }
    if (driveCfg.lastSync) {
      var hm = new Date(driveCfg.lastSync).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
      setDriveSyncUI("ok", "Sincronizado • " + hm, "Última sincronização às " + hm + " (" + notas.length + " notas).");
    } else {
      setDriveSyncUI("", "Drive configurado", "Pronto para sincronizar com o Google Drive.");
    }
  }

  function validateDriveConfig(u, tk) {
    var parsed;
    try { parsed = new URL(u); } catch (e) { return "URL inválida. Cole o link completo https://script.google.com/macros/s/.../exec"; }
    if (parsed.protocol !== "https:") return "Por segurança, apenas URLs HTTPS são permitidas.";
    if (!tk || tk.length < 8 || tk === "TROQUE_ESTE_TOKEN_SECRETO") return "Defina um token forte com pelo menos 8 caracteres (igual ao API_TOKEN do Code.gs).";
    return null;
  }

  function genDriveToken() {
    var arr = new Uint8Array(18);
    (window.crypto || window.msCrypto).getRandomValues(arr);
    return Array.from(arr, function (b) { return b.toString(16).padStart(2, "0"); }).join("");
  }

  async function driveApiCall(payload) {
    if (!driveCfg.url) return null;
    var err = validateDriveConfig(driveCfg.url, driveCfg.token);
    if (err) {
      setDriveSyncUI("err", "Configuração inválida", err);
      return null;
    }
    var body = Object.assign({ token: driveCfg.token }, payload);
    var res = await fetch(driveCfg.url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    var json = await res.json();
    if (!json || !json.ok) throw new Error((json && json.error) || "Resposta inválida do Apps Script.");
    return json;
  }

  async function drivePull() {
    if (!driveCfg.url || driveBusy) return false;
    driveBusy = true;
    setDriveSyncUI("busy", "Sincronizando...", "Buscando dados mais recentes no Google Drive...");
    try {
      var json = await driveApiCall({ action: "pull" });
      if (!json) return false;

      var pinnedMap = {};
      notas.forEach(function (old) { if (old.fixada) pinnedMap[old.driveId || old.id] = true; });

      folders = Array.isArray(json.folders) ? json.folders.slice() : [];
      driveImages = (json.images && typeof json.images === "object") ? json.images : {};
      notas = (Array.isArray(json.notes) ? json.notes : []).map(function (n) {
        var did = n.driveId || n.id || uid("n_");
        return {
          id: did,
          driveId: n.driveId || n.id || "",
          titulo: n.titulo || "Sem título",
          folder: n.folder || "",
          fixada: !!pinnedMap[did],
          criadoEm: Number(n.criadoEm) || Date.now(),
          atualizadoEm: Number(n.atualizadoEm) || Date.now(),
          texto: String(n.texto || "")
        };
      }).sort(function (a, b) {
        return a.titulo.localeCompare(b.titulo, "pt-BR", { numeric: true });
      });

      /* Recolhe subpastas mais profundas na abertura inicial para manter a árvore limpa */
      folders.forEach(function (f) {
        if (collapsedFolders[f] === undefined) {
          collapsedFolders[f] = f.split("/").length > 1;
        }
      });

      openTabIds = openTabIds.filter(function (id) { return !!findNoteById(id); });
      if (!activeNoteId || !findNoteById(activeNoteId)) {
        activeNoteId = notas.length ? notas[0].id : null;
      }
      if (activeNoteId && openTabIds.indexOf(activeNoteId) === -1) {
        openTabIds.push(activeNoteId);
      }

      saveVaultCache();
      driveCfg.lastSync = Date.now();
      saveDriveCfg();
      renderVault();
      var hm = new Date(driveCfg.lastSync).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
      setDriveSyncUI("ok", "Sincronizado • " + hm, "Sincronizado com sucesso às " + hm + " (" + notas.length + " notas).");
      return true;
    } catch (err) {
      setDriveSyncUI("err", "Erro na sync", "Falha ao ler do Google Drive: " + (err && err.message ? err.message : err));
      return false;
    } finally {
      driveBusy = false;
    }
  }

  async function driveSaveNote(note) {
    if (!note || !driveCfg.url) return false;
    if (driveSaveTimers[note.id]) {
      clearTimeout(driveSaveTimers[note.id]);
      delete driveSaveTimers[note.id];
    }
    setDriveSyncUI("busy", "Salvando na nuvem...", 'Enviando "' + (note.titulo || "Sem título") + '.md" para o Google Drive...');
    try {
      var json = await driveApiCall({
        action: "saveNote",
        note: {
          driveId: note.driveId || "",
          titulo: note.titulo || "Sem título",
          folder: note.folder || "",
          texto: note.texto || ""
        }
      });
      if (!json) return false;
      if (json.driveId && !note.driveId) {
        var oldId = note.id;
        note.driveId = json.driveId;
        note.id = json.driveId;
        if (activeNoteId === oldId) activeNoteId = note.id;
        openTabIds = openTabIds.map(function (id) { return id === oldId ? note.id : id; });
        navHistory = navHistory.map(function (id) { return id === oldId ? note.id : id; });
        saveVaultCache();
        renderFileTree();
        renderOpenTabs();
      }
      driveCfg.lastSync = Date.now();
      saveDriveCfg();
      var hm = new Date(driveCfg.lastSync).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
      setDriveSyncUI("ok", "Sincronizado • " + hm, "Alterações salvas no Google Drive às " + hm + ".");
      return true;
    } catch (err) {
      setDriveSyncUI("err", "Erro ao salvar", "Falha ao enviar ao Drive: " + (err && err.message ? err.message : err));
      return false;
    }
  }

  function scheduleDriveSave(note) {
    if (!note || !driveCfg.url) return;
    setDriveSyncUI("dirty", "Salvando...", "Alterações pendentes para envio ao Google Drive...");
    if (driveSaveTimers[note.id]) clearTimeout(driveSaveTimers[note.id]);
    driveSaveTimers[note.id] = setTimeout(function () {
      delete driveSaveTimers[note.id];
      driveSaveNote(note);
    }, 1200);
  }

  async function driveDeleteNote(note) {
    if (!note || !note.driveId || !driveCfg.url) return;
    setDriveSyncUI("busy", "Salvando na nuvem...", "Enviando nota para a lixeira do Google Drive...");
    try {
      await driveApiCall({ action: "deleteNote", driveId: note.driveId });
      driveCfg.lastSync = Date.now();
      saveDriveCfg();
      refreshDriveSyncBadge();
    } catch (err) {
      setDriveSyncUI("err", "Erro ao salvar", "Falha ao excluir no Drive: " + (err && err.message ? err.message : err));
    }
  }

  async function driveCreateFolder(path) {
    if (!path || !driveCfg.url) return;
    setDriveSyncUI("busy", "Salvando na nuvem...", 'Criando pasta "' + path + '" no Google Drive...');
    try {
      await driveApiCall({ action: "createFolder", path: path });
      driveCfg.lastSync = Date.now();
      saveDriveCfg();
      refreshDriveSyncBadge();
    } catch (err) {
      setDriveSyncUI("err", "Erro ao salvar", "Falha ao criar pasta no Drive: " + (err && err.message ? err.message : err));
    }
  }

  async function driveDeleteFolder(path) {
    if (!path || !driveCfg.url) return;
    setDriveSyncUI("busy", "Salvando na nuvem...", 'Enviando pasta "' + path + '" para a lixeira do Drive...');
    try {
      await driveApiCall({ action: "deleteFolder", path: path });
      driveCfg.lastSync = Date.now();
      saveDriveCfg();
      refreshDriveSyncBadge();
    } catch (err) {
      setDriveSyncUI("err", "Erro ao salvar", "Falha ao excluir pasta no Drive: " + (err && err.message ? err.message : err));
    }
  }

  /* Modal Sincronização Google Drive */
  var mdDriveSync = document.getElementById("mdDriveSync");
  function openDriveSyncModal() {
    document.getElementById("drUrl").value = driveCfg.url || "";
    document.getElementById("drToken").value = driveCfg.token || "";
    document.getElementById("drToken").type = "password";
    var st = document.getElementById("drStat");
    if (st) st.textContent = driveStatusMsg;
    mdDriveSync.hidden = false;
  }
  function closeDriveSyncModal() { mdDriveSync.hidden = true; }

  document.getElementById("btnDriveSync").addEventListener("click", openDriveSyncModal);
  document.getElementById("btnEmptyConnect").addEventListener("click", openDriveSyncModal);
  document.getElementById("drCancel").addEventListener("click", closeDriveSyncModal);
  mdDriveSync.addEventListener("click", function (ev) { if (ev.target === mdDriveSync) closeDriveSyncModal(); });

  document.getElementById("drToggleTk").addEventListener("click", function () {
    var inp = document.getElementById("drToken");
    inp.type = inp.type === "password" ? "text" : "password";
  });

  document.getElementById("drGenTk").addEventListener("click", function () {
    var inp = document.getElementById("drToken");
    inp.value = genDriveToken();
    inp.type = "text";
    setDriveSyncUI("", "Token gerado", "Token gerado! Clique em 'Copiar código Apps Script' (ele já vai preenchido com este token).");
  });

  document.getElementById("drCopyCode").addEventListener("click", function () {
    var tk = document.getElementById("drToken").value.trim();
    var code = buildDriveAppsScript(tk);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(function () {
        setDriveSyncUI("ok", "Código copiado", "Código Apps Script copiado! Cole em script.google.com e implante como App da Web.");
      }).catch(function () {
        window.prompt("Copie o código abaixo:", code);
      });
    } else {
      window.prompt("Copie o código abaixo:", code);
    }
  });

  document.getElementById("drPull").addEventListener("click", function () {
    var u = document.getElementById("drUrl").value.trim();
    var tk = document.getElementById("drToken").value.trim();
    var err = validateDriveConfig(u, tk);
    if (err) { setDriveSyncUI("err", "Config inválida", err); return; }
    driveCfg.url = u;
    driveCfg.token = tk;
    saveDriveCfg();
    drivePull();
  });

  document.getElementById("drOff").addEventListener("click", function () {
    driveCfg = { url: "", token: "", lastSync: 0 };
    saveDriveCfg();
    refreshDriveSyncBadge();
    renderVault();
  });

  document.getElementById("fDriveSync").addEventListener("submit", async function (ev) {
    ev.preventDefault();
    var u = document.getElementById("drUrl").value.trim();
    var tk = document.getElementById("drToken").value.trim();
    var err = validateDriveConfig(u, tk);
    if (err) { setDriveSyncUI("err", "Config inválida", err); return; }
    driveCfg.url = u;
    driveCfg.token = tk;
    saveDriveCfg();
    var ok = await drivePull();
    if (ok) closeDriveSyncModal();
  });

  /* Boot */
  var params = new URLSearchParams(window.location.search);
  var forcedView = params.get("view");
  if (forcedView === "metas") {
    tabNotas.hidden = true;
    document.title = "Metas • Controle Vida";
  } else if (forcedView === "notas") {
    tabMetas.hidden = true;
    document.title = "Notas • Controle Vida";
  }
  refreshDriveSyncBadge();
  setNoteMode(noteMode);
  renderMetas();
  renderVault();
  switchSub(forcedView === "notas" ? "notas" : "metas");
  /* Abre instantâneo do localStorage e sincroniza automaticamente em segundo plano com o Drive */
  if (forcedView === "notas" && driveCfg.url && driveCfg.token) {
    setTimeout(function () {
      if (!driveBusy && Object.keys(driveSaveTimers).length === 0) {
        drivePull();
      }
    }, 350);
  }

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && activeSub === "notas" && driveCfg.url && driveCfg.token) {
      if (!driveBusy && Object.keys(driveSaveTimers).length === 0 && Date.now() - (driveCfg.lastSync || 0) > 60000) {
        drivePull();
      }
    }
  });
})();
