(function () {
  "use strict";

  var METAS_KEY = "metas-pessoais-v1";
  var NOTAS_KEY = "notas-diarias-v1";
  var FOLDERS_KEY = "notas-pastas-v1";
  var DEFAULT_FOLDERS = ["Geral", "Trabalho", "Financeiro", "Saúde", "Estudos"];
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

  /* ===== ESTADO ===== */
  var metas = loadJson(METAS_KEY, []);
  var folders = loadJson(FOLDERS_KEY, null);
  if (!folders || !folders.length) {
    folders = DEFAULT_FOLDERS.slice();
    saveJson(FOLDERS_KEY, folders);
  }

  var notas = loadJson(NOTAS_KEY, null);
  if (!notas) {
    var now = Date.now();
    notas = [
      {
        id: "n_welcome",
        titulo: "Mapa Central",
        folder: "Geral",
        fixada: true,
        criadoEm: now - 3000,
        atualizadoEm: now - 3000,
        texto: "# Bem-vindo ao seu Segundo Cérebro\n\n> [!tip] Dica rápida: use `Ctrl+K` para alternar entre notas ou digite `[[` para conectar ideias.\n\nAqui você organiza conhecimento com ==destaques==, **negrito**, `código` e `#tags`.\n\n## Próximos passos\n- [ ] Revisar [[Plano da Semana]]\n- [ ] Acompanhar [[Rotina de Saúde]]\n- [x] Estruturar [[Controle Financeiro]]\n\n#sistema #foco"
      },
      {
        id: "n_semana",
        titulo: "Plano da Semana",
        folder: "Trabalho",
        fixada: false,
        criadoEm: now - 2000,
        atualizadoEm: now - 2000,
        texto: "## Prioridades de Trabalho\n\n- [ ] Revisar metas de eficiência\n- [ ] Organizar retornos pendentes\n\nConectado com [[Mapa Central]] e [[Controle Financeiro]].\n\n#foco #trabalho"
      },
      {
        id: "n_saude",
        titulo: "Rotina de Saúde",
        folder: "Saúde",
        fixada: false,
        criadoEm: now - 1000,
        atualizadoEm: now - 1000,
        texto: "## Hábitos Diários\n\n- [ ] Bater meta de água\n- [ ] Registrar refeições no diário\n\nVeja também [[Mapa Central]].\n\n#saude #rotina"
      },
      {
        id: "n_fin",
        titulo: "Controle Financeiro",
        folder: "Financeiro",
        fixada: false,
        criadoEm: now,
        atualizadoEm: now,
        texto: "## Aportes & Orçamento\n\n- [ ] Conferir previsão dia a dia\n- [ ] Separar aporte mensal\n\nLigado ao [[Mapa Central]] e [[Plano da Semana]].\n\n#financas #foco"
      }
    ];
    saveJson(NOTAS_KEY, notas);
  } else {
    notas.forEach(function (n) {
      if (!n.folder) n.folder = n.tag && folders.indexOf(n.tag) !== -1 ? n.tag : "Geral";
      if (folders.indexOf(n.folder) === -1) folders.push(n.folder);
    });
    saveJson(FOLDERS_KEY, folders);
  }

  var activeSub = "metas";
  var activeFolder = "Geral";
  var activeNoteId = notas.length ? notas[0].id : null;
  var openTabIds = activeNoteId ? [activeNoteId] : [];
  var navHistory = activeNoteId ? [activeNoteId] : [];
  var navIndex = activeNoteId ? 0 : -1;
  var collapsedFolders = {};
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

  /* ===== NOTAS ESTILO OBSIDIAN × V22 ===== */
  function folderColor(name) {
    var idx = folders.indexOf(name);
    if (idx < 0) idx = 0;
    return FOLDER_COLORS[idx % FOLDER_COLORS.length];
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
    if (window.innerWidth < 820) {
      document.getElementById("vaultSidebar").classList.remove("open");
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
    var targetFolder = folderOverride || activeFolder || "Geral";
    if (folders.indexOf(targetFolder) === -1) {
      folders.push(targetFolder);
      saveJson(FOLDERS_KEY, folders);
    }
    var newNote = {
      id: uid("n_"),
      titulo: title.trim(),
      folder: targetFolder,
      fixada: false,
      criadoEm: Date.now(),
      atualizadoEm: Date.now(),
      texto: "# " + title.trim() + "\n\n"
    };
    notas.unshift(newNote);
    saveJson(NOTAS_KEY, notas);
    collapsedFolders[targetFolder] = false;
    openNoteById(newNote.id);
  }

  function createNewNote(defaultTitle, folderOverride) {
    var targetFolder = folderOverride || activeFolder || "Geral";
    if (folders.indexOf(targetFolder) === -1) {
      folders.push(targetFolder);
      saveJson(FOLDERS_KEY, folders);
    }
    var baseTitle = defaultTitle || ("Nova Nota " + (notas.length + 1));
    var n = {
      id: uid("n_"),
      titulo: baseTitle,
      folder: targetFolder,
      fixada: false,
      criadoEm: Date.now(),
      atualizadoEm: Date.now(),
      texto: ""
    };
    notas.unshift(n);
    saveJson(NOTAS_KEY, notas);
    collapsedFolders[targetFolder] = false;
    openNoteById(n.id);
    if (noteMode !== "edit") setNoteMode("edit");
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
    if (folders.indexOf("Diário") === -1) {
      folders.push("Diário");
      saveJson(FOLDERS_KEY, folders);
    }
    var n = {
      id: uid("n_"),
      titulo: title,
      folder: "Diário",
      fixada: false,
      criadoEm: Date.now(),
      atualizadoEm: Date.now(),
      texto: "# Diário — " + dd + "/" + mm + "/" + yyyy + "\n\n## Prioridades de hoje\n- [ ] \n\n## Notas rápidas\n- \n\n#diario"
    };
    notas.unshift(n);
    saveJson(NOTAS_KEY, notas);
    collapsedFolders["Diário"] = false;
    openNoteById(n.id);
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
      sel.innerHTML = folders.map(function (f) {
        return '<option value="' + esc(f) + '">' + esc(f) + "</option>";
      }).join("");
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

    /* Pastas expansíveis com notas aninhadas (ordem manual preservada para Drag & Drop) */
    html += folders.map(function (folderName) {
      var children = notas.filter(function (n) { return (n.folder || "Geral") === folderName; });
      var isCollapsed = !!collapsedFolders[folderName];
      var canDel = folderName !== "Geral";

      return (
        '<div class="obs-folder-node ' + (isCollapsed ? "collapsed" : "") + '" data-folder-node="' + esc(folderName) + '">' +
          '<div class="obs-folder-row" draggable="true" data-drag-folder="' + esc(folderName) + '">' +
            '<button type="button" class="obs-folder-toggle" data-toggle-folder="' + esc(folderName) + '">' +
              '<span class="obs-chev">' + (isCollapsed ? "▸" : "▾") + "</span>" +
              '<span class="obs-fdot" style="background:' + folderColor(folderName) + '"></span>' +
              '<span class="obs-fname">' + esc(folderName) + "</span>" +
              '<span class="obs-fcnt">' + children.length + "</span>" +
            "</button>" +
            '<div class="obs-folder-acts">' +
              '<button type="button" class="obs-fmini" data-new-in-folder="' + esc(folderName) + '" title="Nova nota em ' + esc(folderName) + '">+</button>' +
              (canDel ? '<button type="button" class="obs-fmini del" data-del-folder="' + esc(folderName) + '" title="Excluir pasta">×</button>' : "") +
            "</div>" +
          "</div>" +
          (isCollapsed ? "" :
            '<div class="obs-folder-children" data-drop-folder="' + esc(folderName) + '">' +
              (children.length
                ? children.map(function (n) {
                    return (
                      '<button type="button" draggable="true" class="obs-tree-file ' + (n.id === activeNoteId ? "active" : "") + '" data-note-id="' + esc(n.id) + '" data-file-folder="' + esc(folderName) + '">' +
                        '<span class="obs-file-ico">' + (n.fixada ? "📌" : "📄") + "</span>" +
                        '<span class="obs-file-name">' + esc(n.titulo || "Sem título") + "</span>" +
                      "</button>"
                    );
                  }).join("")
                : '<div class="obs-tree-empty">Pasta vazia — arraste arquivos aqui</div>') +
            "</div>") +
        "</div>"
      );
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

  function formatInlineEditorHtml(raw) {
    var html = esc(raw);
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
      crumbEl.innerHTML =
        '<span class="obs-crumb-folder">' + esc(note.folder || "Geral") + "</span>" +
        '<span class="obs-crumb-sep">›</span>' +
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
      renderNoteInspectorAndStatus(null);
      return;
    }

    emptyEl.hidden = true;
    activeWrap.hidden = false;

    document.getElementById("noteTitleInput").value = note.titulo;
    document.getElementById("noteFolderSelect").value = note.folder || "Geral";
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
  document.getElementById("btnToggleVaultNav").addEventListener("click", function () {
    if (window.innerWidth < 820) {
      document.getElementById("vaultSidebar").classList.toggle("open");
    } else {
      explorerOpen = !explorerOpen;
      applyPanelLayout();
      requestAnimationFrame(renderLocalGraph);
    }
  });

  document.getElementById("btnMobExplorer").addEventListener("click", function () {
    document.getElementById("vaultSidebar").classList.toggle("open");
  });

  document.getElementById("btnToggleInspector").addEventListener("click", function () {
    inspectorOpen = !inspectorOpen;
    applyPanelLayout();
    if (inspectorOpen) requestAnimationFrame(renderLocalGraph);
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
    var name = prompt("Nome da nova pasta:");
    if (!name) return;
    name = name.trim();
    if (!name) return;
    if (folders.indexOf(name) === -1) {
      folders.push(name);
      saveJson(FOLDERS_KEY, folders);
    }
    collapsedFolders[name] = false;
    activeFolder = name;
    renderVault();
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
      if (!confirm('Remover a pasta "' + fname + '"? As notas irão para "Geral".')) return;
      notas.forEach(function (n) { if (n.folder === fname) n.folder = "Geral"; });
      folders = folders.filter(function (f) { return f !== fname; });
      if (activeFolder === fname) activeFolder = "Geral";
      saveJson(FOLDERS_KEY, folders);
      saveJson(NOTAS_KEY, notas);
      renderVault();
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
      saveJson(FOLDERS_KEY, folders);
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
        var targetFolderName = targetFile.dataset.fileFolder || "Geral";
        var r = targetFile.getBoundingClientRect();
        var after = ev.clientY > r.top + r.height / 2;
        clearTreeDropIndicators();

        movedNote.folder = targetFolderName;
        notas.splice(movedIdx, 1);
        var tIdx = notas.findIndex(function (n) { return n.id === targetId; });
        if (tIdx === -1) tIdx = notas.length;
        notas.splice(after ? tIdx + 1 : tIdx, 0, movedNote);
        collapsedFolders[targetFolderName] = false;
        saveJson(NOTAS_KEY, notas);
        renderVault();
        return;
      }

      var dropFolderNode = ev.target.closest(".obs-folder-node[data-folder-node]");
      clearTreeDropIndicators();
      if (dropFolderNode) {
        var destFolder = dropFolderNode.dataset.folderNode;
        if (destFolder) {
          movedNote.folder = destFolder;
          collapsedFolders[destFolder] = false;
          saveJson(NOTAS_KEY, notas);
          renderVault();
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
    saveJson(NOTAS_KEY, notas);
    renderFileTree();
    renderOpenTabs();
    renderNoteInspectorAndStatus(note);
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
    saveJson(NOTAS_KEY, notas);
    renderFileTree();
    renderNoteInspectorAndStatus(note);
  });

  document.getElementById("btnPinNote").addEventListener("click", function () {
    var note = getActiveNote();
    if (!note) return;
    note.fixada = !note.fixada;
    saveJson(NOTAS_KEY, notas);
    renderVault();
  });

  document.getElementById("btnDelNote").addEventListener("click", function () {
    var note = getActiveNote();
    if (!note) return;
    if (!confirm('Excluir a nota "' + (note.titulo || "Sem título") + '"?')) return;
    var delId = note.id;
    notas = notas.filter(function (n) { return n.id !== delId; });
    openTabIds = openTabIds.filter(function (id) { return id !== delId; });
    activeNoteId = openTabIds[0] || (notas.length ? notas[0].id : null);
    if (activeNoteId && openTabIds.indexOf(activeNoteId) === -1) openTabIds.push(activeNoteId);
    saveJson(NOTAS_KEY, notas);
    renderVault();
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
    saveJson(NOTAS_KEY, notas);
    renderMarkdownPreview(note);
    renderNoteInspectorAndStatus(note);
    updateWikiAutocomplete();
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
      saveJson(NOTAS_KEY, notas);
      renderLiveEditor(note);
      renderMarkdownPreview(note);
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

  /* ===== GRAFO GLOBAL INTERATIVO (CANVAS FORCE-DIRECTED) ===== */
  var graphCanvas = document.getElementById("graphCanvas");
  var graphNodes = [];
  var graphEdges = [];
  var graphRaf = null;
  var hoverNode = null;
  var dragNode = null;
  var dragMoved = false;
  var dragStartX = 0;
  var dragStartY = 0;

  function buildGraphData() {
    var includeTags = document.getElementById("chkGraphTags").checked;
    var rect = graphCanvas.parentElement.getBoundingClientRect();
    var w = Math.max(300, rect.width || 600);
    var h = Math.max(300, rect.height || 420);

    var oldPos = {};
    graphNodes.forEach(function (n) { oldPos[n.id] = { x: n.x, y: n.y }; });

    graphNodes = notas.map(function (n, idx) {
      var angle = (idx / Math.max(1, notas.length)) * Math.PI * 2;
      var r = Math.min(w, h) * 0.28;
      var prev = oldPos[n.id];
      return {
        id: n.id,
        title: n.titulo || "Sem título",
        folder: n.folder || "Geral",
        color: folderColor(n.folder || "Geral"),
        tags: extractTags(n.texto),
        x: prev ? prev.x : w / 2 + Math.cos(angle) * r,
        y: prev ? prev.y : h / 2 + Math.sin(angle) * r,
        vx: 0,
        vy: 0,
        degree: 0
      };
    });

    var byTitle = {};
    graphNodes.forEach(function (gn) { byTitle[normTitle(gn.title)] = gn; });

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

    var nodeMap = {};
    graphNodes.forEach(function (n) { nodeMap[n.id] = n; });
    graphEdges.forEach(function (e) {
      if (nodeMap[e.source]) nodeMap[e.source].degree++;
      if (nodeMap[e.target]) nodeMap[e.target].degree++;
    });

    document.getElementById("graphStats").textContent =
      graphNodes.length + " nós • " + graphEdges.length + " conexões";

    var usedFolders = [];
    graphNodes.forEach(function (n) {
      if (usedFolders.indexOf(n.folder) === -1) usedFolders.push(n.folder);
    });
    document.getElementById("graphLegend").innerHTML = usedFolders.map(function (f) {
      return '<span class="legend-item"><i class="legend-dot" style="background:' + folderColor(f) + '"></i>' + esc(f) + "</span>";
    }).join("");
  }

  function stepGraph() {
    if (noteMode !== "graph" || activeSub !== "notas") {
      graphRaf = null;
      return;
    }

    var wrap = graphCanvas.parentElement;
    var w = wrap.clientWidth || 600;
    var h = wrap.clientHeight || 420;
    var dpr = window.devicePixelRatio || 1;
    if (graphCanvas.width !== Math.round(w * dpr) || graphCanvas.height !== Math.round(h * dpr)) {
      graphCanvas.width = Math.round(w * dpr);
      graphCanvas.height = Math.round(h * dpr);
    }

    var nodeMap = {};
    graphNodes.forEach(function (n) { nodeMap[n.id] = n; });

    for (var i = 0; i < graphNodes.length; i++) {
      var a = graphNodes[i];
      a.vx += (w / 2 - a.x) * 0.004;
      a.vy += (h / 2 - a.y) * 0.004;

      for (var j = i + 1; j < graphNodes.length; j++) {
        var b = graphNodes[j];
        var dx = b.x - a.x;
        var dy = b.y - a.y;
        var dist2 = dx * dx + dy * dy + 1;
        var dist = Math.sqrt(dist2);
        var rep = 2200 / dist2;
        var fx = (dx / dist) * rep;
        var fy = (dy / dist) * rep;
        a.vx -= fx;
        a.vy -= fy;
        b.vx += fx;
        b.vy += fy;
      }
    }

    graphEdges.forEach(function (e) {
      var s = nodeMap[e.source];
      var t = nodeMap[e.target];
      if (!s || !t) return;
      var dx = t.x - s.x;
      var dy = t.y - s.y;
      var dist = Math.sqrt(dx * dx + dy * dy) || 1;
      var targetDist = e.kind === "link" ? 115 : 145;
      var force = (dist - targetDist) * (e.kind === "link" ? 0.018 : 0.008);
      var fx = (dx / dist) * force;
      var fy = (dy / dist) * force;
      s.vx += fx;
      s.vy += fy;
      t.vx -= fx;
      t.vy -= fy;
    });

    graphNodes.forEach(function (n) {
      if (n === dragNode) return;
      n.vx *= 0.85;
      n.vy *= 0.85;
      n.x = Math.max(28, Math.min(w - 28, n.x + n.vx));
      n.y = Math.max(28, Math.min(h - 28, n.y + n.vy));
    });

    var ctx = graphCanvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    var isDark = window.CVTheme && window.CVTheme.resolved() === "dark";
    var textColor = isDark ? "#ECF3EF" : "#111827";
    var lineBase = isDark ? "rgba(151,174,163,0.34)" : "rgba(107,114,128,0.32)";
    var activeStroke = isDark ? "#6EE7B7" : "#2A5C43";

    var neighbors = {};
    if (hoverNode) {
      neighbors[hoverNode.id] = true;
      graphEdges.forEach(function (e) {
        if (e.source === hoverNode.id) neighbors[e.target] = true;
        if (e.target === hoverNode.id) neighbors[e.source] = true;
      });
    }

    graphEdges.forEach(function (e) {
      var s = nodeMap[e.source];
      var t = nodeMap[e.target];
      if (!s || !t) return;
      var activeEdge = hoverNode && (s.id === hoverNode.id || t.id === hoverNode.id);
      ctx.beginPath();
      if (e.kind === "tag") ctx.setLineDash([4, 4]);
      else ctx.setLineDash([]);
      ctx.strokeStyle = activeEdge ? activeStroke : lineBase;
      ctx.lineWidth = activeEdge ? 2.2 : 1.2;
      ctx.globalAlpha = hoverNode && !activeEdge ? 0.2 : 1;
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(t.x, t.y);
      ctx.stroke();
    });
    ctx.setLineDash([]);

    graphNodes.forEach(function (n) {
      var radius = 7 + Math.min(7, n.degree * 1.4);
      var dimmed = hoverNode && !neighbors[n.id];
      ctx.globalAlpha = dimmed ? 0.25 : 1;

      ctx.beginPath();
      ctx.arc(n.x, n.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = n.color;
      ctx.fill();

      if (n.id === activeNoteId || n === hoverNode) {
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = activeStroke;
        ctx.stroke();
      }

      ctx.font = (n === hoverNode ? "700 " : "600 ") + "12px 'Plus Jakarta Sans', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = textColor;
      ctx.fillText(n.title.slice(0, 24), n.x, n.y + radius + 14);
    });
    ctx.globalAlpha = 1;

    graphRaf = requestAnimationFrame(stepGraph);
  }

  function initGraphSimulation() {
    buildGraphData();
    if (graphRaf) cancelAnimationFrame(graphRaf);
    graphRaf = requestAnimationFrame(stepGraph);
  }

  function canvasCoords(ev) {
    var rect = graphCanvas.getBoundingClientRect();
    return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
  }

  function hitNode(x, y) {
    for (var i = graphNodes.length - 1; i >= 0; i--) {
      var n = graphNodes[i];
      var r = 14 + Math.min(7, n.degree * 1.4);
      if (Math.hypot(x - n.x, y - n.y) <= r) return n;
    }
    return null;
  }

  graphCanvas.addEventListener("pointerdown", function (ev) {
    var pt = canvasCoords(ev);
    dragStartX = pt.x;
    dragStartY = pt.y;
    dragMoved = false;
    dragNode = hitNode(pt.x, pt.y);
    if (dragNode) graphCanvas.setPointerCapture(ev.pointerId);
  });

  graphCanvas.addEventListener("pointermove", function (ev) {
    var pt = canvasCoords(ev);
    if (dragNode) {
      if (Math.hypot(pt.x - dragStartX, pt.y - dragStartY) > 4) dragMoved = true;
      dragNode.x = pt.x;
      dragNode.y = pt.y;
      dragNode.vx = 0;
      dragNode.vy = 0;
    } else {
      hoverNode = hitNode(pt.x, pt.y);
      graphCanvas.style.cursor = hoverNode ? "pointer" : "grab";
    }
  });

  graphCanvas.addEventListener("pointerup", function (ev) {
    if (dragNode && !dragMoved) {
      openNoteById(dragNode.id);
      setNoteMode("edit");
    }
    dragNode = null;
    try { graphCanvas.releasePointerCapture(ev.pointerId); } catch (e) {}
  });

  graphCanvas.addEventListener("pointerleave", function () {
    if (!dragNode) hoverNode = null;
  });

  document.getElementById("chkGraphTags").addEventListener("change", initGraphSimulation);
  document.getElementById("btnResetGraph").addEventListener("click", function () {
    graphNodes = [];
    initGraphSimulation();
  });

  window.addEventListener("resize", function () {
    if (activeSub === "notas") {
      if (noteMode === "graph") buildGraphData();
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
  setNoteMode(noteMode);
  renderMetas();
  renderVault();
  switchSub(forcedView === "notas" ? "notas" : "metas");
})();
