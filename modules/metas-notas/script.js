(function () {
  "use strict";

  var METAS_KEY = "metas-pessoais-v1";
  var NOTAS_KEY = "notas-diarias-v1";
  var FOLDERS_KEY = "notas-pastas-v1";
  var DEFAULT_FOLDERS = ["Geral", "Trabalho", "Financeiro", "Saúde", "Estudos"];
  var FOLDER_COLORS = ["#0a7bd1", "#7c3aed", "#15803d", "#e11d48", "#d97706", "#0891b2", "#4f46e5", "#0d9488"];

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
        texto: "# Bem-vindo ao seu Segundo Cérebro\n\nAqui você conecta ideias usando `[[links]]` e `#tags`.\n\n- [ ] Revisar [[Plano da Semana]]\n- [ ] Acompanhar [[Rotina de Saúde]]\n- [x] Estruturar [[Controle Financeiro]]\n\n#sistema #foco"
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
  var activeFolder = "__all__";
  var activeNoteId = notas.length ? notas[0].id : null;
  var noteMode = window.innerWidth <= 860 ? "edit" : "split";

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
    tabMetas.setAttribute("aria-selected", String(isMetas));
    tabNotas.setAttribute("aria-selected", String(!isMetas));
    viewMetas.hidden = !isMetas;
    viewNotas.hidden = isMetas;
    mnTitle.textContent = isMetas ? "Metas Pessoais" : "Notas & Grafo";
    mnSub.textContent = isMetas
      ? "Organize seus objetivos de curto, médio e longo prazo com progresso claro."
      : "Pastas, links [[entre notas]], checklists e mapa visual de conexões.";
    updateSummary();
    if (!isMetas && noteMode === "graph") {
      requestAnimationFrame(initGraphSimulation);
    }
  }

  function updateSummary() {
    if (activeSub === "metas") {
      var ativas = metas.filter(function (m) { return m.progresso < 100; }).length;
      mnSummary.textContent = ativas + (ativas === 1 ? " meta ativa" : " metas ativas");
    } else {
      mnSummary.textContent = notas.length + (notas.length === 1 ? " nota no cofre" : " notas no cofre");
    }
  }

  tabMetas.addEventListener("click", function () { switchSub("metas"); });
  tabNotas.addEventListener("click", function () { switchSub("notas"); });

  /* ===== METAS PESSOAIS ===== */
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

  /* ===== NOTAS ESTILO OBSIDIAN ===== */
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

  function getActiveNote() {
    return notas.find(function (n) { return n.id === activeNoteId; }) || null;
  }

  function openOrCreateNoteByTitle(title) {
    var existing = findNoteByTitle(title);
    if (existing) {
      activeNoteId = existing.id;
    } else {
      var targetFolder = activeFolder !== "__all__" && activeFolder !== "__pinned__" ? activeFolder : "Geral";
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
      activeNoteId = newNote.id;
    }
    if (noteMode === "graph") setNoteMode(window.innerWidth <= 860 ? "read" : "split");
    renderVault();
  }

  function createNewNote(defaultTitle) {
    var targetFolder = activeFolder !== "__all__" && activeFolder !== "__pinned__" ? activeFolder : "Geral";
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
    activeNoteId = n.id;
    if (noteMode === "graph") setNoteMode(window.innerWidth <= 860 ? "edit" : "split");
    renderVault();
    document.getElementById("noteTitleInput").focus();
    document.getElementById("noteTitleInput").select();
  }

  function renderFolders() {
    var folderListEl = document.getElementById("folderList");
    var pinnedCount = notas.filter(function (n) { return n.fixada; }).length;
    var html =
      '<div class="folder-row">' +
        '<button type="button" class="folder-btn ' + (activeFolder === "__all__" ? "active" : "") + '" data-folder="__all__"><span>🗂️ Todas as notas</span><small>' + notas.length + "</small></button>" +
      "</div>" +
      '<div class="folder-row">' +
        '<button type="button" class="folder-btn ' + (activeFolder === "__pinned__" ? "active" : "") + '" data-folder="__pinned__"><span>📌 Fixadas</span><small>' + pinnedCount + "</small></button>" +
      "</div>";

    html += folders.map(function (f) {
      var count = notas.filter(function (n) { return n.folder === f; }).length;
      var canDelete = f !== "Geral";
      return (
        '<div class="folder-row">' +
          '<button type="button" class="folder-btn ' + (activeFolder === f ? "active" : "") + '" data-folder="' + esc(f) + '">' +
            '<span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:' + folderColor(f) + ';margin-right:6px"></span>' + esc(f) + "</span>" +
            "<small>" + count + "</small>" +
          "</button>" +
          (canDelete ? '<button type="button" class="folder-del" data-del-folder="' + esc(f) + '" title="Remover pasta">✕</button>' : "") +
        "</div>"
      );
    }).join("");

    folderListEl.innerHTML = html;

    var sel = document.getElementById("noteFolderSelect");
    sel.innerHTML = folders.map(function (f) {
      return '<option value="' + esc(f) + '">' + esc(f) + "</option>";
    }).join("");
  }

  function renderNoteItems() {
    var q = document.getElementById("notaBusca").value.trim().toLowerCase();
    var filtered = notas.filter(function (n) {
      if (activeFolder === "__pinned__" && !n.fixada) return false;
      if (activeFolder !== "__all__" && activeFolder !== "__pinned__" && n.folder !== activeFolder) return false;
      if (!q) return true;
      return (n.titulo + " " + n.texto + " " + n.folder).toLowerCase().indexOf(q) !== -1;
    }).sort(function (a, b) {
      if (!!b.fixada !== !!a.fixada) return b.fixada ? 1 : -1;
      return (b.atualizadoEm || b.criadoEm) - (a.atualizadoEm || a.criadoEm);
    });

    document.getElementById("notesListTitle").textContent =
      activeFolder === "__all__" ? "Todas (" + filtered.length + ")" :
      activeFolder === "__pinned__" ? "Fixadas (" + filtered.length + ")" :
      activeFolder + " (" + filtered.length + ")";

    var listEl = document.getElementById("noteItemsList");
    if (!filtered.length) {
      listEl.innerHTML = '<div class="sub" style="padding:10px 4px">Nenhuma nota aqui.</div>';
      return;
    }

    listEl.innerHTML = filtered.map(function (n) {
      var snippet = (n.texto || "").replace(/[#*\[\]`]/g, "").trim().slice(0, 48) || "Nota vazia";
      return (
        '<button type="button" class="note-item ' + (n.id === activeNoteId ? "active" : "") + '" data-note-id="' + esc(n.id) + '">' +
          "<b>" + (n.fixada ? "📌 " : "") + esc(n.titulo || "Sem título") + "</b>" +
          "<small>" + esc(n.folder) + " • " + esc(snippet) + "</small>" +
        "</button>"
      );
    }).join("");
  }

  function formatInlineMarkdown(raw) {
    var html = esc(raw);
    html = html.replace(/`([^`]+)`/g, "<code>$1</code>");
    html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    html = html.replace(/\*([^*]+)\*/g, "<em>$1</em>");
    html = html.replace(/\[\[([^\]]+)\]\]/g, function (_, inner) {
      var clean = inner.split("|")[0].trim();
      var exists = !!findNoteByTitle(clean);
      return '<button type="button" class="wikilink-btn ' + (exists ? "" : "missing") + '" data-wiki-target="' + esc(clean) + '">[[' + esc(clean) + "]]</button>";
    });
    html = html.replace(/(^|\s)#([a-zA-ZÀ-ÿ0-9_-]{2,30})/g, function (_, pre, tag) {
      return pre + '<button type="button" class="tag-pill" data-tag-filter="#' + esc(tag.toLowerCase()) + '">#' + esc(tag) + "</button>";
    });
    return html;
  }

  function renderMarkdownPreview(note) {
    var previewEl = document.getElementById("notePreview");
    var lines = String(note.texto || "").split(/\r?\n/);
    var out = [];
    var inUl = false;

    function closeUl() {
      if (inUl) { out.push("</ul>"); inUl = false; }
    }

    lines.forEach(function (line, lineIdx) {
      var trimmed = line.trim();
      if (!trimmed) { closeUl(); return; }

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

    previewEl.innerHTML = out.length ? out.join("") : '<div class="sub">Nada para pré-visualizar ainda.</div>';
  }

  function renderNoteLinksPanel(note) {
    var outgoing = extractWikiLinks(note.texto);
    var outEl = document.getElementById("outgoingLinks");
    outEl.innerHTML = outgoing.length
      ? outgoing.map(function (t) {
          var exists = !!findNoteByTitle(t);
          return '<button type="button" class="link-chip" data-wiki-target="' + esc(t) + '">' + (exists ? "🔗 " : "➕ ") + esc(t) + "</button>";
        }).join("")
      : '<span class="sub">Nenhum [[link]] nesta nota.</span>';

    var myKey = normTitle(note.titulo);
    var incoming = notas.filter(function (other) {
      if (other.id === note.id) return false;
      return extractWikiLinks(other.texto).some(function (t) { return normTitle(t) === myKey; });
    });

    var inEl = document.getElementById("incomingLinks");
    inEl.innerHTML = incoming.length
      ? incoming.map(function (other) {
          return '<button type="button" class="link-chip" data-jump-id="' + esc(other.id) + '">↩ ' + esc(other.titulo) + "</button>";
        }).join("")
      : '<span class="sub">Nenhuma outra nota cita esta ainda.</span>';
  }

  function renderActiveNote() {
    var note = getActiveNote();
    var emptyEl = document.getElementById("noteEmptyState");
    var activeWrap = document.getElementById("noteActiveWrap");

    if (!note) {
      emptyEl.hidden = false;
      activeWrap.hidden = true;
      return;
    }

    emptyEl.hidden = true;
    activeWrap.hidden = false;

    document.getElementById("noteTitleInput").value = note.titulo;
    document.getElementById("noteFolderSelect").value = note.folder;
    document.getElementById("noteEditor").value = note.texto;
    document.getElementById("btnPinNote").textContent = note.fixada ? "📌 Fixada" : "📌 Fixar";

    renderMarkdownPreview(note);
    renderNoteLinksPanel(note);
  }

  function renderVault() {
    renderFolders();
    renderNoteItems();
    renderActiveNote();
    updateSummary();
    if (noteMode === "graph") initGraphSimulation();
  }

  function setNoteMode(mode) {
    noteMode = mode;
    document.querySelectorAll("[data-nmode]").forEach(function (b) {
      b.setAttribute("aria-selected", String(b.dataset.nmode === mode));
    });
    var isGraph = mode === "graph";
    document.getElementById("noteWorkspace").hidden = isGraph;
    document.getElementById("graphWorkspace").hidden = !isGraph;
    if (!isGraph) {
      document.getElementById("editorGrid").setAttribute("data-mode", mode);
    } else {
      requestAnimationFrame(initGraphSimulation);
    }
  }

  /* Eventos da barra e lateral */
  document.getElementById("btnToggleVaultNav").addEventListener("click", function () {
    document.getElementById("vaultSidebar").classList.toggle("open");
  });

  document.getElementById("btnNewNote").addEventListener("click", function () { createNewNote(); });
  document.getElementById("btnEmptyNewNote").addEventListener("click", function () { createNewNote(); });

  document.querySelectorAll("[data-nmode]").forEach(function (b) {
    b.addEventListener("click", function () { setNoteMode(b.dataset.nmode); });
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
    activeFolder = name;
    renderVault();
  });

  document.getElementById("folderList").addEventListener("click", function (ev) {
    var delBtn = ev.target.closest("[data-del-folder]");
    if (delBtn) {
      var fname = delBtn.dataset.delFolder;
      if (!confirm('Remover a pasta "' + fname + '"? As notas dela irão para "Geral".')) return;
      notas.forEach(function (n) { if (n.folder === fname) n.folder = "Geral"; });
      folders = folders.filter(function (f) { return f !== fname; });
      if (activeFolder === fname) activeFolder = "__all__";
      saveJson(FOLDERS_KEY, folders);
      saveJson(NOTAS_KEY, notas);
      renderVault();
      return;
    }

    var btn = ev.target.closest("[data-folder]");
    if (!btn) return;
    activeFolder = btn.dataset.folder;
    renderFolders();
    renderNoteItems();
  });

  document.getElementById("notaBusca").addEventListener("input", renderNoteItems);

  document.getElementById("noteItemsList").addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-note-id]");
    if (!btn) return;
    activeNoteId = btn.dataset.noteId;
    if (noteMode === "graph") setNoteMode(window.innerWidth <= 860 ? "read" : "split");
    document.getElementById("vaultSidebar").classList.remove("open");
    renderNoteItems();
    renderActiveNote();
  });

  /* Editor, título, pasta, fixar, excluir */
  var noteTitleInput = document.getElementById("noteTitleInput");
  var noteEditor = document.getElementById("noteEditor");
  var wikiMenu = document.getElementById("wikiMenu");

  noteTitleInput.addEventListener("input", function () {
    var note = getActiveNote();
    if (!note) return;
    note.titulo = noteTitleInput.value;
    note.atualizadoEm = Date.now();
    saveJson(NOTAS_KEY, notas);
    renderNoteItems();
    renderNoteLinksPanel(note);
  });

  document.getElementById("noteFolderSelect").addEventListener("change", function (ev) {
    var note = getActiveNote();
    if (!note) return;
    note.folder = ev.target.value;
    note.atualizadoEm = Date.now();
    saveJson(NOTAS_KEY, notas);
    renderFolders();
    renderNoteItems();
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
    notas = notas.filter(function (n) { return n.id !== note.id; });
    activeNoteId = notas.length ? notas[0].id : null;
    saveJson(NOTAS_KEY, notas);
    renderVault();
  });

  function updateWikiAutocomplete() {
    var pos = noteEditor.selectionStart;
    var before = noteEditor.value.slice(0, pos);
    var match = before.match(/\[\[([^\]\n]{0,40})$/);
    if (!match) {
      wikiMenu.hidden = true;
      return;
    }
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

  noteEditor.addEventListener("input", function () {
    var note = getActiveNote();
    if (!note) return;
    note.texto = noteEditor.value;
    note.atualizadoEm = Date.now();
    saveJson(NOTAS_KEY, notas);
    renderMarkdownPreview(note);
    renderNoteLinksPanel(note);
    updateWikiAutocomplete();
  });

  wikiMenu.addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-insert-wiki]");
    if (!btn) return;
    var targetTitle = btn.dataset.insertWiki;
    var pos = noteEditor.selectionStart;
    var before = noteEditor.value.slice(0, pos);
    var after = noteEditor.value.slice(pos);
    var replaced = before.replace(/\[\[([^\]\n]*)$/, "[[" + targetTitle + "]]");
    noteEditor.value = replaced + after;
    wikiMenu.hidden = true;
    noteEditor.focus();
    noteEditor.dispatchEvent(new Event("input"));
  });

  /* Cliques no preview (checkboxes, wikilinks, tags) e backlinks */
  document.getElementById("notePreview").addEventListener("change", function (ev) {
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
      noteEditor.value = note.texto;
      saveJson(NOTAS_KEY, notas);
      renderMarkdownPreview(note);
    }
  });

  document.getElementById("noteWorkspace").addEventListener("click", function (ev) {
    var wikiBtn = ev.target.closest("[data-wiki-target]");
    if (wikiBtn) {
      openOrCreateNoteByTitle(wikiBtn.dataset.wikiTarget);
      return;
    }
    var jumpBtn = ev.target.closest("[data-jump-id]");
    if (jumpBtn) {
      activeNoteId = jumpBtn.dataset.jumpId;
      renderNoteItems();
      renderActiveNote();
      return;
    }
    var tagBtn = ev.target.closest("[data-tag-filter]");
    if (tagBtn) {
      document.getElementById("notaBusca").value = tagBtn.dataset.tagFilter;
      activeFolder = "__all__";
      document.getElementById("vaultSidebar").classList.add("open");
      renderFolders();
      renderNoteItems();
    }
  });

  /* ===== GRAFO INTERATIVO (CANVAS FORCE-DIRECTED) ===== */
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

    // Física simples (repulsão + mola + centro)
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

    // Desenho
    var ctx = graphCanvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    var isDark = window.CVTheme && window.CVTheme.resolved() === "dark";
    var textColor = isDark ? "#e8edf3" : "#1b2430";
    var lineBase = isDark ? "rgba(154,167,182,0.34)" : "rgba(95,107,122,0.32)";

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
      ctx.strokeStyle = activeEdge ? "#12a0f0" : lineBase;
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
        ctx.strokeStyle = textColor;
        ctx.stroke();
      }

      ctx.font = (n === hoverNode ? "700 " : "600 ") + "12px Segoe UI, system-ui, sans-serif";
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
      var dx = x - n.x;
      var dy = y - n.y;
      if (dx * dx + dy * dy <= r * r) return n;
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
      activeNoteId = dragNode.id;
      setNoteMode(window.innerWidth <= 860 ? "read" : "split");
      renderNoteItems();
      renderActiveNote();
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
  setNoteMode(noteMode);
  renderMetas();
  renderVault();
  switchSub("metas");
})();
