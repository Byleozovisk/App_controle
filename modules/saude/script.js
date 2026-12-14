(function () {
  "use strict";

  var STORAGE_KEY = "saude_controle_v1";
  var LEGACY_KEY = "segue_a_nutri_v2";
  var GEMINI_CFG_KEY = "saude_gemini_cfg_v1";

  var MEAL_META = [
    { key: "cafe", label: "Café da Manhã" },
    { key: "almoco", label: "Almoço" },
    { key: "lanche", label: "Lanches" },
    { key: "jantar", label: "Jantar" }
  ];

  function todayISO() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function shiftISO(iso, delta) {
    var p = iso.split("-").map(Number);
    var dt = new Date(p[0], p[1] - 1, p[2] + delta);
    return dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0");
  }

  function fmtDate(iso) {
    var t = todayISO();
    if (iso === t) return "Hoje";
    if (iso === shiftISO(t, -1)) return "Ontem";
    if (iso === shiftISO(t, 1)) return "Amanhã";
    var p = iso.split("-");
    return p[2] + "/" + p[1];
  }

  function esc(str) {
    return String(str || "").replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function uid(prefix) {
    return (prefix || "id_") + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function emptyDay() {
    return { water: 0, meals: { cafe: [], almoco: [], lanche: [], jantar: [] } };
  }

  function defaultWaterReminder() {
    return {
      enabled: false,
      start: "08:00",
      end: "22:00",
      bottleMl: 1000,
      refills: 3,
      mode: "half",
      firedDate: "",
      firedSlots: []
    };
  }

  function normalizeWaterReminder(raw) {
    var d = defaultWaterReminder();
    if (!raw || typeof raw !== "object") return d;
    var mode = ["bottle", "half", "cup"].includes(raw.mode) ? raw.mode : d.mode;
    return {
      enabled: !!raw.enabled,
      start: /^\d{2}:\d{2}$/.test(String(raw.start || "")) ? String(raw.start) : d.start,
      end: /^\d{2}:\d{2}$/.test(String(raw.end || "")) ? String(raw.end) : d.end,
      bottleMl: Math.max(250, Math.min(3000, Number(raw.bottleMl) || d.bottleMl)),
      refills: Math.max(1, Math.min(12, Math.round(Number(raw.refills) || d.refills))),
      mode: mode,
      firedDate: String(raw.firedDate || ""),
      firedSlots: Array.isArray(raw.firedSlots) ? raw.firedSlots.slice() : []
    };
  }

  function createSeedState() {
    var t = todayISO();
    var days = {};
    days[t] = {
      water: 1000,
      meals: {
        cafe: [
          { id: "s1", name: "Ovo de galinha mexido (2 unid)", grams: 100, kcal: 154, protein: 11.2, carbs: 1.4, fat: 11.5 },
          { id: "s2", name: "Pão francês (1 unidade)", grams: 50, kcal: 150, protein: 4.0, carbs: 29.3, fat: 1.5 }
        ],
        almoco: [],
        lanche: [],
        jantar: []
      }
    };
    return {
      selectedDate: t,
      activeTab: "diary",
      profile: { sex: "male", age: 28, weight: 74, height: 175, activity: 1.375, goal: "maintain" },
      targets: { kcal: 2100, protein: 145, carbs: 220, fat: 65, water: 3000 },
      days: days,
      weightHistory: [{ date: shiftISO(t, -7), weight: 74.6 }, { date: t, weight: 74.0 }],
      customFoods: [],
      dietPlan: null,
      dietChecks: {},
      waterReminder: defaultWaterReminder()
    };
  }

  function createCleanState() {
    var t = todayISO();
    return {
      selectedDate: t,
      activeTab: "diary",
      profile: state ? state.profile : { sex: "male", age: 28, weight: 74, height: 175, activity: 1.375, goal: "maintain" },
      targets: state ? state.targets : { kcal: 2000, protein: 140, carbs: 210, fat: 60, water: 3000 },
      days: (function () { var d = {}; d[t] = emptyDay(); return d; })(),
      weightHistory: [],
      customFoods: state ? state.customFoods : [],
      dietPlan: state ? state.dietPlan : null,
      dietChecks: {},
      waterReminder: state && state.waterReminder ? normalizeWaterReminder(state.waterReminder) : defaultWaterReminder()
    };
  }

  function loadState() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.targets && parsed.days) {
          parsed.selectedDate = todayISO();
          if (!parsed.days[parsed.selectedDate]) parsed.days[parsed.selectedDate] = emptyDay();
          if (!["diary", "progress", "dieta", "profile"].includes(parsed.activeTab)) parsed.activeTab = "diary";
          if (!Array.isArray(parsed.weightHistory)) parsed.weightHistory = [];
          if (!Array.isArray(parsed.customFoods)) parsed.customFoods = [];
          if (!parsed.dietChecks) parsed.dietChecks = {};
          parsed.waterReminder = normalizeWaterReminder(parsed.waterReminder);
          return parsed;
        }
      }
    } catch (e) {}
    var seed = createSeedState();
    saveState(seed);
    return seed;
  }

  var state = loadState();
  var selectedFoodForPortion = null;
  var activeDietSub = "meals";
  var toastTimer = null;

  function saveState(obj) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(obj || state));
    } catch (e) {
      showToast("Erro ao salvar dados.");
    }
  }

  function curDay() {
    if (!state.days[state.selectedDate]) state.days[state.selectedDate] = emptyDay();
    return state.days[state.selectedDate];
  }

  function dayTotals(day) {
    var tot = { kcal: 0, protein: 0, carbs: 0, fat: 0, count: 0 };
    MEAL_META.forEach(function (m) {
      var items = (day.meals && day.meals[m.key]) || [];
      items.forEach(function (it) {
        tot.kcal += Number(it.kcal) || 0;
        tot.protein += Number(it.protein) || 0;
        tot.carbs += Number(it.carbs) || 0;
        tot.fat += Number(it.fat) || 0;
        tot.count++;
      });
    });
    return tot;
  }

  function showToast(msg) {
    var el = document.getElementById("saudeToast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 2400);
  }

  /* Navegação */
  var TAB_INFO = {
    diary: { title: "Diário", sub: "Acompanhe calorias, macronutrientes, água e refeições do dia." },
    progress: { title: "Progresso", sub: "Veja sua consistência semanal de calorias e evolução de peso." },
    dieta: { title: "Plano Alimentar", sub: "Organize as refeições do seu plano para registrar no diário." },
    profile: { title: "Ajustes", sub: "Calcule suas metas nutricionais e gerencie seus dados." }
  };

  function switchTab(tab) {
    state.activeTab = tab;
    saveState();
    Object.keys(TAB_INFO).forEach(function (k) {
      document.getElementById("view-" + k).hidden = k !== tab;
    });
    document.querySelectorAll("#saudeTabs .tab").forEach(function (b) {
      b.setAttribute("aria-selected", String(b.dataset.tab === tab));
    });
    document.getElementById("saudeTitle").textContent = TAB_INFO[tab].title;
    document.getElementById("saudeSub").textContent = TAB_INFO[tab].sub;
    document.getElementById("dateControls").hidden = tab !== "diary";

    if (tab === "diary") renderDiary();
    else if (tab === "progress") renderProgress();
    else if (tab === "dieta") renderDiet();
    else if (tab === "profile") renderProfile();
  }

  document.getElementById("saudeTabs").addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-tab]");
    if (btn) switchTab(btn.dataset.tab);
  });

  /* Diário */
  function setBar(id, value, target) {
    var pct = target > 0 ? Math.min(100, Math.round((value / target) * 100)) : 0;
    document.getElementById(id).style.width = pct + "%";
    return pct;
  }

  function renderDiary() {
    var day = curDay();
    var tot = dayTotals(day);
    var t = state.targets;

    document.getElementById("lblDate").textContent = fmtDate(state.selectedDate);
    document.getElementById("kcalConsumed").textContent = Math.round(tot.kcal) + " kcal";
    var rem = Math.round(t.kcal - tot.kcal);
    document.getElementById("kcalRemaining").textContent = rem >= 0
      ? "Meta: " + t.kcal + " kcal • Restam " + rem + " kcal"
      : "Meta: " + t.kcal + " kcal • Excedeu " + Math.abs(rem) + " kcal";
    setBar("barKcal", tot.kcal, t.kcal);

    document.getElementById("valProt").textContent = Math.round(tot.protein) + " / " + t.protein + " g";
    document.getElementById("valCarb").textContent = Math.round(tot.carbs) + " / " + t.carbs + " g";
    document.getElementById("valFat").textContent = Math.round(tot.fat) + " / " + t.fat + " g";
    setBar("barProt", tot.protein, t.protein);
    setBar("barCarb", tot.carbs, t.carbs);
    setBar("barFat", tot.fat, t.fat);

    var rem = normalizeWaterReminder(state.waterReminder);
    var bottleMl = rem.bottleMl || 1000;
    var bottleLbl = bottleMl >= 1000 ? (bottleMl / 1000).toString().replace(".", ",") + "L" : bottleMl + "ml";
    var bottlesDone = Math.round((day.water / bottleMl) * 10) / 10;
    var bottlesGoal = Math.max(1, Math.round((t.water / bottleMl) * 10) / 10);
    var wPct = setBar("barWater", day.water, t.water);
    document.getElementById("waterConsumed").textContent = day.water + " ml";
    document.getElementById("waterMetaLbl").textContent =
      "Meta: " + t.water + " ml (" + wPct + "%) • " +
      String(bottlesDone).replace(".", ",") + "/" + String(bottlesGoal).replace(".", ",") +
      " garrafas de " + bottleLbl;
    var btnBottle = document.getElementById("btnWaterBottle");
    if (btnBottle) {
      btnBottle.dataset.water = String(bottleMl);
      btnBottle.textContent = "+1 Garrafa (" + bottleLbl + ")";
    }

    document.getElementById("mealsSummary").textContent = tot.count + (tot.count === 1 ? " item registrado" : " itens registrados");

    var container = document.getElementById("mealsContainer");
    container.innerHTML = MEAL_META.map(function (m) {
      var list = day.meals[m.key] || [];
      var mkcal = list.reduce(function (s, x) { return s + (Number(x.kcal) || 0); }, 0);
      var rowsHtml = list.length
        ? list.map(function (it) {
            return (
              '<div class="food-row">' +
                '<div class="food-info">' +
                  "<b>" + esc(it.name) + "</b>" +
                  "<small>" + Math.round(it.grams) + "g • " + Math.round(it.kcal) + " kcal • P " + it.protein + "g</small>" +
                "</div>" +
                '<button type="button" class="btn sm danger" data-del-meal="' + m.key + '" data-del-id="' + esc(it.id) + '" aria-label="Remover item">✕</button>' +
              "</div>"
            );
          }).join("")
        : '<div class="sub">Nenhum alimento registrado.</div>';

      return (
        '<article class="meal-card">' +
          '<div class="meal-head">' +
            "<h3>" + m.label + " (" + Math.round(mkcal) + " kcal)</h3>" +
            '<button type="button" class="btn sm" data-open-meal="' + m.key + '">+ Adicionar</button>' +
          "</div>" +
          '<div class="meal-list">' + rowsHtml + "</div>" +
        "</article>"
      );
    }).join("");
  }

  document.getElementById("btnPrevDay").addEventListener("click", function () {
    state.selectedDate = shiftISO(state.selectedDate, -1);
    saveState();
    renderDiary();
  });
  document.getElementById("btnNextDay").addEventListener("click", function () {
    state.selectedDate = shiftISO(state.selectedDate, 1);
    saveState();
    renderDiary();
  });
  document.getElementById("btnToday").addEventListener("click", function () {
    state.selectedDate = todayISO();
    saveState();
    renderDiary();
  });

  document.querySelector(".water-btns").addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-water]");
    if (!btn) return;
    var delta = Number(btn.dataset.water);
    var day = curDay();
    day.water = Math.max(0, (day.water || 0) + delta);
    saveState();
    renderDiary();
  });

  document.getElementById("mealsContainer").addEventListener("click", function (ev) {
    var openBtn = ev.target.closest("[data-open-meal]");
    if (openBtn) {
      openFoodModal(openBtn.dataset.openMeal);
      return;
    }
    var delBtn = ev.target.closest("[data-del-id]");
    if (delBtn) {
      var mealKey = delBtn.dataset.delMeal;
      var id = delBtn.dataset.delId;
      var day = curDay();
      day.meals[mealKey] = (day.meals[mealKey] || []).filter(function (x) { return x.id !== id; });
      saveState();
      renderDiary();
    }
  });

  /* Progresso */
  function renderProgress() {
    var t = todayISO();
    var targetKcal = state.targets.kcal;
    var weekDays = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
    var last7 = [];
    for (var i = 6; i >= 0; i--) {
      var iso = shiftISO(t, -i);
      var tot = dayTotals(state.days[iso] || emptyDay());
      var p = iso.split("-").map(Number);
      var dt = new Date(p[0], p[1] - 1, p[2]);
      last7.push({ label: i === 0 ? "Hoje" : weekDays[dt.getDay()], kcal: Math.round(tot.kcal), isToday: i === 0 });
    }

    var active = last7.filter(function (x) { return x.kcal > 0; });
    var avg = active.length ? Math.round(active.reduce(function (s, x) { return s + x.kcal; }, 0) / active.length) : 0;
    var onGoal = last7.filter(function (x) { return x.kcal > 0 && x.kcal <= targetKcal * 1.08; }).length;

    document.getElementById("progTargetTag").textContent = "Meta: " + targetKcal;
    document.getElementById("progAvgKcal").textContent = avg + " kcal";
    document.getElementById("progDaysGoal").textContent = onGoal + "/7";

    var maxK = Math.max.apply(null, [targetKcal * 1.2, 1800].concat(last7.map(function (x) { return x.kcal; })));
    document.getElementById("weekChart").innerHTML = last7.map(function (d) {
      var h = d.kcal > 0 ? Math.max(6, Math.min(100, Math.round((d.kcal / maxK) * 100))) : 0;
      var cls = d.kcal === 0 ? "wbar empty" : (d.kcal <= targetKcal * 1.05 ? "wbar" : "wbar over");
      return (
        '<div class="wcol ' + (d.isToday ? "today" : "") + '">' +
          "<small>" + (d.kcal > 0 ? d.kcal : "-") + "</small>" +
          '<div class="wbar-wrap"><div class="' + cls + '" style="height:' + h + '%"></div></div>' +
          "<span>" + d.label + "</span>" +
        "</div>"
      );
    }).join("");

    var weights = state.weightHistory.slice().sort(function (a, b) { return a.date.localeCompare(b.date); });
    var latest = weights.length ? weights[weights.length - 1].weight : state.profile.weight;
    var first = weights.length ? weights[0].weight : latest;
    var diff = latest - first;
    var hMeters = (state.profile.height || 170) / 100;
    var bmi = latest / (hMeters * hMeters);

    document.getElementById("progCurWeight").textContent = latest.toFixed(1) + " kg";
    document.getElementById("progDiffWeight").textContent = (diff > 0 ? "+" : "") + diff.toFixed(1) + " kg";
    document.getElementById("progBmiTag").textContent = "IMC: " + bmi.toFixed(1);

    var chartEl = document.getElementById("weightChart");
    if (weights.length < 2) {
      chartEl.innerHTML = '<div class="sub">Registre ao menos 2 pesagens para ver o gráfico.</div>';
    } else {
      var recent = weights.slice(-8);
      var minW = Math.min.apply(null, recent.map(function (w) { return w.weight; })) - 0.8;
      var maxW = Math.max.apply(null, recent.map(function (w) { return w.weight; })) + 0.8;
      var span = Math.max(1, maxW - minW);
      var pts = recent.map(function (w, idx) {
        return {
          x: 18 + (idx / (recent.length - 1)) * 264,
          y: 74 - ((w.weight - minW) / span) * 52,
          val: w.weight
        };
      });
      var poly = pts.map(function (p) { return p.x + "," + p.y; }).join(" ");
      chartEl.innerHTML =
        '<svg viewBox="0 0 300 90" style="width:100%;height:96px;overflow:visible">' +
          '<polyline fill="none" stroke="var(--green)" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" points="' + poly + '" />' +
          pts.map(function (p) {
            return '<circle cx="' + p.x + '" cy="' + p.y + '" r="4" fill="var(--surface)" stroke="var(--green)" stroke-width="2.5" />' +
              '<text x="' + p.x + '" y="' + (p.y - 8) + '" text-anchor="middle" font-size="9" font-weight="700" fill="var(--ink)">' + p.val + "</text>";
          }).join("") +
        "</svg>";
    }

    document.getElementById("weightHistory").innerHTML = weights.slice().reverse().map(function (w) {
      return (
        '<div class="weight-item">' +
          "<span>" + esc(fmtDate(w.date)) + " (" + esc(w.date) + ")</span>" +
          '<div style="display:flex;align-items:center;gap:8px">' +
            "<strong>" + w.weight.toFixed(1) + " kg</strong>" +
            '<button type="button" class="btn sm danger" data-del-weight="' + esc(w.date) + '">✕</button>' +
          "</div>" +
        "</div>"
      );
    }).join("");
  }

  document.getElementById("formWeight").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var val = parseFloat(document.getElementById("inWeight").value);
    if (isNaN(val) || val < 30 || val > 300) return;
    var t = todayISO();
    var idx = state.weightHistory.findIndex(function (w) { return w.date === t; });
    if (idx >= 0) state.weightHistory[idx].weight = val;
    else state.weightHistory.push({ date: t, weight: val });
    state.profile.weight = val;
    document.getElementById("inWeight").value = "";
    saveState();
    renderProgress();
    showToast("Peso salvo!");
  });

  document.getElementById("weightHistory").addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-del-weight]");
    if (!btn) return;
    state.weightHistory = state.weightHistory.filter(function (w) { return w.date !== btn.dataset.delWeight; });
    saveState();
    renderProgress();
  });

  /* Plano Alimentar Simplificado */
  function guessMealKey(title) {
    var low = title.toLowerCase();
    if (low.indexOf("café") !== -1 || low.indexOf("cafe") !== -1 || low.indexOf("manhã") !== -1) return "cafe";
    if (low.indexOf("almoço") !== -1 || low.indexOf("almoco") !== -1) return "almoco";
    if (low.indexOf("jantar") !== -1 || low.indexOf("ceia") !== -1 || low.indexOf("noite") !== -1) return "jantar";
    return "lanche";
  }

  function parseSimpleDietText(text) {
    var lines = text.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    var meals = [];
    var supplements = [];
    var notes = [];
    var curMeal = null;
    var section = "meals";

    lines.forEach(function (line) {
      var low = line.toLowerCase();
      if (/^suplement/i.test(low)) { section = "supps"; return; }
      if (/^(orienta|observa|recomenda)/i.test(low)) { section = "notes"; return; }

      if (section === "supps") { supplements.push(line.replace(/^[-•*]\s*/, "")); return; }
      if (section === "notes") { notes.push(line.replace(/^[-•*]\s*/, "")); return; }

      var isHeader = /^(caf[eé]|desjejum|lanche|almo[cç]o|jantar|ceia|p[oó]s[-\s]?treino|pr[eé][-\s]?treino)/i.test(line);
      if (isHeader) {
        var parts = line.split(/[-–:]/);
        var title = parts[0].trim();
        curMeal = { id: uid("dm_"), title: title, targetMealKey: guessMealKey(title), items: [] };
        meals.push(curMeal);
        if (parts.length > 1 && parts.slice(1).join(" ").trim()) {
          parts.slice(1).join(" ").split(/,|;/).forEach(function (itemStr) {
            var clean = itemStr.trim();
            if (clean) curMeal.items.push(clean);
          });
        }
      } else {
        if (!curMeal) {
          curMeal = { id: uid("dm_"), title: "Refeição 1", targetMealKey: "cafe", items: [] };
          meals.push(curMeal);
        }
        curMeal.items.push(line.replace(/^[-•*]\s*/, ""));
      }
    });

    return { title: "Plano Alimentar", createdAt: todayISO(), meals: meals, supplements: supplements, notes: notes };
  }

  function renderDiet() {
    var plan = state.dietPlan;
    document.getElementById("dietEmptyCard").hidden = !!plan;
    document.getElementById("dietActiveWrap").hidden = !plan;
    if (!plan) return;

    document.getElementById("dietTitle").textContent = plan.title || "Plano Alimentar";
    document.getElementById("dietMeta").textContent = (plan.meals || []).length + " refeições organizadas";

    ["meals", "supps", "notes"].forEach(function (k) {
      document.getElementById("dsub-" + k).hidden = k !== activeDietSub;
    });
    document.querySelectorAll("#dietSubTabs .tab").forEach(function (b) {
      b.setAttribute("aria-selected", String(b.dataset.dsub === activeDietSub));
    });

    var mealsEl = document.getElementById("dsub-meals");
    mealsEl.innerHTML = (plan.meals || []).length
      ? plan.meals.map(function (m) {
          return (
            '<article class="meal-card">' +
              '<div class="meal-head">' +
                "<h3>" + esc(m.title) + "</h3>" +
                '<button type="button" class="btn sm primary" data-log-dmeal="' + esc(m.id) + '">+ Registrar</button>' +
              "</div>" +
              '<div class="meal-list">' +
                m.items.map(function (it) { return '<div class="food-row"><span>' + esc(it) + "</span></div>"; }).join("") +
              "</div>" +
            "</article>"
          );
        }).join("")
      : '<div class="panel">Nenhuma refeição encontrada no plano.</div>';

    var t = todayISO();
    var checks = state.dietChecks[t] || {};
    var suppsEl = document.getElementById("dsub-supps");
    suppsEl.innerHTML = (plan.supplements || []).length
      ? plan.supplements.map(function (s, idx) {
          var checked = !!checks["s_" + idx];
          return (
            '<label class="supp-row">' +
              "<span>" + esc(s) + "</span>" +
              '<input type="checkbox" data-supp-idx="' + idx + '" ' + (checked ? "checked" : "") + ">" +
            "</label>"
          );
        }).join("")
      : '<div class="sub">Nenhum suplemento listado no plano.</div>';

    var notesEl = document.getElementById("dsub-notes");
    notesEl.innerHTML = (plan.notes || []).length
      ? "<ul style='margin:0;padding-left:18px'>" + plan.notes.map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("") + "</ul>"
      : '<div class="sub">Nenhuma orientação extra listada.</div>';
  }

  document.getElementById("dietSubTabs").addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-dsub]");
    if (!b) return;
    activeDietSub = b.dataset.dsub;
    renderDiet();
  });

  document.getElementById("btnParseDietText").addEventListener("click", function () {
    var txt = document.getElementById("dietPasteText").value.trim();
    if (!txt) return;
    state.dietPlan = parseSimpleDietText(txt);
    saveState();
    renderDiet();
    showToast("Plano alimentar organizado!");
  });

  document.getElementById("dietTxtFile").addEventListener("change", function (ev) {
    var file = ev.target.files && ev.target.files[0];
    if (!file) return;
    var r = new FileReader();
    r.onload = function () {
      document.getElementById("dietPasteText").value = String(r.result || "");
      state.dietPlan = parseSimpleDietText(String(r.result || ""));
      saveState();
      renderDiet();
      showToast("Plano importado!");
    };
    r.readAsText(file);
    ev.target.value = "";
  });

  document.getElementById("btnReplaceDiet").addEventListener("click", function () {
    state.dietPlan = null;
    saveState();
    renderDiet();
  });

  document.getElementById("btnClearDiet").addEventListener("click", function () {
    if (!confirm("Remover o plano alimentar salvo?")) return;
    state.dietPlan = null;
    saveState();
    renderDiet();
  });

  document.getElementById("dsub-meals").addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-log-dmeal]");
    if (!btn || !state.dietPlan) return;
    var meal = state.dietPlan.meals.find(function (m) { return m.id === btn.dataset.logDmeal; });
    if (!meal) return;
    var parsedItems = parseFoodText(meal.items.join(", "));
    var day = curDay();
    parsedItems.forEach(function (it) { day.meals[meal.targetMealKey].push(it); });
    saveState();
    showToast("Refeição lançada no Diário!");
  });

  document.getElementById("dsub-supps").addEventListener("change", function (ev) {
    var cb = ev.target.closest("[data-supp-idx]");
    if (!cb) return;
    var t = todayISO();
    if (!state.dietChecks[t]) state.dietChecks[t] = {};
    state.dietChecks[t]["s_" + cb.dataset.suppIdx] = cb.checked;
    saveState();
  });

  /* Ajustes & Backup */
  function renderProfile() {
    var p = state.profile;
    var t = state.targets;
    document.getElementById("calcSex").value = p.sex;
    document.getElementById("calcAge").value = p.age;
    document.getElementById("calcWeight").value = p.weight;
    document.getElementById("calcHeight").value = p.height;
    document.getElementById("calcActivity").value = String(p.activity);
    document.getElementById("calcGoal").value = p.goal;

    document.getElementById("goalKcal").value = t.kcal;
    document.getElementById("goalWater").value = t.water;
    document.getElementById("goalProt").value = t.protein;
    document.getElementById("goalCarb").value = t.carbs;
    document.getElementById("goalFat").value = t.fat;
    renderWaterReminderUI();
    renderGeminiCfgUI();
  }

  document.getElementById("formCalcGoals").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var sex = document.getElementById("calcSex").value;
    var age = Number(document.getElementById("calcAge").value) || 28;
    var weight = Number(document.getElementById("calcWeight").value) || 70;
    var height = Number(document.getElementById("calcHeight").value) || 170;
    var activity = Number(document.getElementById("calcActivity").value) || 1.375;
    var goal = document.getElementById("calcGoal").value;

    var bmr = (10 * weight) + (6.25 * height) - (5 * age) + (sex === "male" ? 5 : -161);
    var tdee = bmr * activity;
    if (goal === "lose") tdee *= 0.80;
    else if (goal === "gain") tdee *= 1.15;

    var kcal = Math.max(1200, Math.round(tdee));
    var protein = Math.round(weight * (goal === "lose" ? 2.0 : 1.8));
    var fat = Math.round((kcal * 0.28) / 9);
    var carbs = Math.max(50, Math.round((kcal - protein * 4 - fat * 9) / 4));
    var water = Math.round((weight * 35) / 50) * 50;

    state.profile = { sex: sex, age: age, weight: weight, height: height, activity: activity, goal: goal };
    state.targets = { kcal: kcal, protein: protein, carbs: carbs, fat: fat, water: water };
    saveState();
    renderProfile();
    showToast("Metas calculadas: " + kcal + " kcal/dia");
  });

  document.getElementById("formManualGoals").addEventListener("submit", function (ev) {
    ev.preventDefault();
    state.targets = {
      kcal: Math.max(800, Number(document.getElementById("goalKcal").value) || 2000),
      water: Math.max(500, Number(document.getElementById("goalWater").value) || 3000),
      protein: Math.max(20, Number(document.getElementById("goalProt").value) || 140),
      carbs: Math.max(20, Number(document.getElementById("goalCarb").value) || 200),
      fat: Math.max(15, Number(document.getElementById("goalFat").value) || 60)
    };
    saveState();
    renderWaterReminderUI();
    showToast("Metas salvas!");
  });

  document.getElementById("btnExportSaude").addEventListener("click", function () {
    var blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "saude-backup-" + todayISO() + ".json";
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById("inImportSaude").addEventListener("change", function (ev) {
    var file = ev.target.files && ev.target.files[0];
    if (!file) return;
    var r = new FileReader();
    r.onload = function () {
      try {
        var parsed = JSON.parse(String(r.result || ""));
        if (!parsed.targets || !parsed.days) throw new Error();
        state = parsed;
        saveState();
        switchTab(state.activeTab || "diary");
        showToast("Backup de Saúde restaurado!");
      } catch (e) {
        showToast("Arquivo JSON inválido.");
      }
    };
    r.readAsText(file);
    ev.target.value = "";
  });

  document.getElementById("btnSeedSaude").addEventListener("click", function () {
    state = createSeedState();
    saveState();
    switchTab("diary");
    showToast("Exemplo restaurado.");
  });

  document.getElementById("btnZeroSaude").addEventListener("click", function () {
    if (!confirm("Zerar os registros de Saúde e começar com seus dados limpos?")) return;
    state = createCleanState();
    saveState();
    switchTab("diary");
    showToast("Registros de Saúde zerados!");
  });

  /* ==========================================================================
     INTELIGÊNCIA ARTIFICIAL (GEMINI) — TEXTO & FOTO DO PRATO / CÂMERA
     ========================================================================== */
  var geminiCfg = { apiKey: "", model: "gemini-2.5-flash" };
  try {
    var savedAi = JSON.parse(localStorage.getItem(GEMINI_CFG_KEY) || "null");
    if (savedAi && typeof savedAi === "object") {
      geminiCfg.apiKey = String(savedAi.apiKey || "").trim();
      geminiCfg.model = String(savedAi.model || "gemini-2.5-flash").trim() || "gemini-2.5-flash";
    }
  } catch (e) {}

  function saveGeminiCfg() {
    try { localStorage.setItem(GEMINI_CFG_KEY, JSON.stringify(geminiCfg)); } catch (e) {}
  }

  function renderGeminiCfgUI(msgText, msgKind) {
    var keyIn = document.getElementById("inGeminiKey");
    var modSel = document.getElementById("selGeminiModel");
    var tag = document.getElementById("aiStatusTag");
    var msg = document.getElementById("aiCfgMsg");
    var banner = document.getElementById("aiKeyBanner");
    var hasKey = !!(geminiCfg.apiKey && geminiCfg.apiKey.length >= 10);

    if (keyIn && document.activeElement !== keyIn) keyIn.value = geminiCfg.apiKey;
    if (modSel) modSel.value = geminiCfg.model || "gemini-2.5-flash";
    if (tag) {
      tag.textContent = hasKey ? "Conectado" : "Não configurada";
      tag.className = "tag " + (hasKey ? "green" : "");
    }
    if (banner) banner.hidden = hasKey;
    if (msg) {
      if (msgText) {
        msg.className = "ai-cfg-msg" + (msgKind ? " " + msgKind : "");
        msg.textContent = msgText;
      } else {
        msg.className = "ai-cfg-msg" + (hasKey ? " ok" : "");
        msg.innerHTML = hasKey
          ? "Chave ativa neste aparelho (" + esc(geminiCfg.model) + ")."
          : 'Gere sua chave gratuita em <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">aistudio.google.com/apikey</a>.';
      }
    }
  }

  function extractJsonFromText(raw) {
    var clean = String(raw || "").trim();
    clean = clean.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    try {
      return JSON.parse(clean);
    } catch (e) {
      var m = clean.match(/\{[\s\S]*\}/);
      if (m) return JSON.parse(m[0]);
      throw new Error("Não foi possível interpretar a resposta da IA.");
    }
  }

  async function callGeminiNutrition(parts, isPhoto) {
    if (!geminiCfg.apiKey || geminiCfg.apiKey.length < 10) {
      throw new Error("Configure sua chave da API Gemini na aba Ajustes.");
    }
    var prompt = isPhoto
      ? "Você é um nutricionista brasileiro especialista em porções reais (Tabela TACO). Analise a foto do prato (e eventual observação do usuário), identifique CADA alimento visível e estime porção em gramas (ou ml), calorias (kcal), proteína (g), carboidratos (g) e gorduras (g). Responda APENAS um JSON válido neste formato exato: {\"items\":[{\"name\":\"Nome em português\",\"grams\":120,\"kcal\":180,\"protein\":25.0,\"carbs\":10.0,\"fat\":4.5}]}. Use números positivos realistas e nomes claros em português."
      : "Você é um nutricionista brasileiro especialista em Tabela TACO. Analise o texto com o que o usuário comeu, separe CADA alimento com a quantidade mencionada (ou porção padrão brasileira se omitida) e estime gramas (ou ml), calorias (kcal), proteína (g), carboidratos (g) e gorduras (g). Responda APENAS um JSON válido neste formato exato: {\"items\":[{\"name\":\"Nome em português\",\"grams\":100,\"kcal\":150,\"protein\":10.0,\"carbs\":20.0,\"fat\":5.0}]}.";

    var modelsToTry = [geminiCfg.model || "gemini-2.5-flash"];
    if (modelsToTry.indexOf("gemini-2.0-flash") === -1) modelsToTry.push("gemini-2.0-flash");

    var lastErr = null;
    for (var i = 0; i < modelsToTry.length; i++) {
      var model = modelsToTry[i];
      var url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent?key=" + encodeURIComponent(geminiCfg.apiKey);
      var res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }].concat(parts) }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: "application/json"
          }
        })
      });

      var json = await res.json().catch(function () { return null; });
      if (!res.ok) {
        var apiMsg = (json && json.error && json.error.message) ? json.error.message : ("HTTP " + res.status);
        lastErr = new Error(apiMsg);
        if (res.status === 404 && i + 1 < modelsToTry.length) continue;
        throw lastErr;
      }

      var textOut = json && json.candidates && json.candidates[0] &&
        json.candidates[0].content && json.candidates[0].content.parts &&
        json.candidates[0].content.parts.map(function (p) { return p.text || ""; }).join("");

      if (!textOut) throw new Error("A IA não retornou itens para esta entrada.");
      var parsed = extractJsonFromText(textOut);
      var rawItems = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.items) ? parsed.items : []);
      if (!rawItems.length) throw new Error("Nenhum alimento foi identificado.");

      return rawItems.map(function (it) {
        return {
          id: uid("ai_"),
          name: String(it.name || "Alimento").trim().slice(0, 72),
          grams: Math.max(1, Math.round(Number(it.grams) || 100)),
          kcal: Math.max(0, Math.round(Number(it.kcal) || 0)),
          protein: Math.max(0, Math.round((Number(it.protein) || 0) * 10) / 10),
          carbs: Math.max(0, Math.round((Number(it.carbs) || 0) * 10) / 10),
          fat: Math.max(0, Math.round((Number(it.fat) || 0) * 10) / 10)
        };
      });
    }
    throw lastErr || new Error("Falha ao consultar Gemini.");
  }

  document.getElementById("btnToggleAiKey").addEventListener("click", function () {
    var inp = document.getElementById("inGeminiKey");
    inp.type = inp.type === "password" ? "text" : "password";
  });

  document.getElementById("formGeminiCfg").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var k = document.getElementById("inGeminiKey").value.trim();
    var m = document.getElementById("selGeminiModel").value || "gemini-2.5-flash";
    if (!k || k.length < 10) {
      renderGeminiCfgUI("Informe uma chave válida da API Gemini (começa com AIza...).", "err");
      return;
    }
    geminiCfg.apiKey = k;
    geminiCfg.model = m;
    saveGeminiCfg();
    renderGeminiCfgUI("Chave salva com sucesso! Já pronta para texto e foto do prato.", "ok");
    showToast("Chave Gemini salva!");
  });

  document.getElementById("btnClearGemini").addEventListener("click", function () {
    geminiCfg.apiKey = "";
    saveGeminiCfg();
    document.getElementById("inGeminiKey").value = "";
    renderGeminiCfgUI("Chave removida deste aparelho.");
    showToast("Chave Gemini removida.");
  });

  document.getElementById("btnTestGemini").addEventListener("click", async function () {
    var btn = this;
    var k = document.getElementById("inGeminiKey").value.trim();
    var m = document.getElementById("selGeminiModel").value || "gemini-2.5-flash";
    if (!k || k.length < 10) {
      renderGeminiCfgUI("Cole sua chave da API Gemini antes de testar.", "err");
      return;
    }
    geminiCfg.apiKey = k;
    geminiCfg.model = m;
    saveGeminiCfg();
    btn.disabled = true;
    btn.textContent = "Testando...";
    renderGeminiCfgUI("Testando conexão com " + m + "...");
    try {
      var items = await callGeminiNutrition([{ text: "1 banana prata média" }], false);
      renderGeminiCfgUI("✓ Conectado! Teste: " + items[0].name + " (" + items[0].kcal + " kcal).", "ok");
      showToast("Gemini conectado com sucesso!");
    } catch (err) {
      renderGeminiCfgUI("Erro ao conectar: " + (err && err.message ? err.message : err), "err");
    } finally {
      btn.disabled = false;
      btn.textContent = "Testar conexão";
    }
  });

  /* Modal Registrar Alimento */
  var mdFood = document.getElementById("mdFood");
  var pendingAiItems = [];
  var selectedPhoto = null;
  var camStream = null;

  function setTargetMeal(mealKey) {
    var valid = ["cafe", "almoco", "lanche", "jantar"].includes(mealKey) ? mealKey : "cafe";
    var hiddenIn = document.getElementById("selTargetMeal");
    if (hiddenIn) hiddenIn.value = valid;
    document.querySelectorAll("#mealPickerBtns .meal-pick-btn").forEach(function (btn) {
      btn.setAttribute("aria-pressed", String(btn.dataset.meal === valid));
    });
  }

  document.getElementById("mealPickerBtns").addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-meal]");
    if (btn) setTargetMeal(btn.dataset.meal);
  });

  function stopCamera() {
    if (camStream) {
      try { camStream.getTracks().forEach(function (tr) { tr.stop(); }); } catch (e) {}
      camStream = null;
    }
    var vid = document.getElementById("camVideo");
    if (vid) vid.srcObject = null;
    var box = document.getElementById("camLiveBox");
    if (box) box.hidden = true;
  }

  function clearSelectedPhoto() {
    selectedPhoto = null;
    var prevBox = document.getElementById("photoPreviewBox");
    var prevImg = document.getElementById("photoPreviewImg");
    var analyzeBtn = document.getElementById("btnAnalyzePhoto");
    if (prevBox) prevBox.hidden = true;
    if (prevImg) prevImg.removeAttribute("src");
    if (analyzeBtn) analyzeBtn.disabled = true;
  }

  function clearAiPreview() {
    pendingAiItems = [];
    var box = document.getElementById("aiResultBox");
    if (box) box.hidden = true;
  }

  function renderAiPreview(sourceLabel) {
    var box = document.getElementById("aiResultBox");
    var listEl = document.getElementById("aiResultList");
    var titleEl = document.getElementById("aiResultTitle");
    var totalEl = document.getElementById("aiResultTotal");
    if (!pendingAiItems.length) {
      box.hidden = true;
      return;
    }
    var totKcal = pendingAiItems.reduce(function (s, x) { return s + (x.kcal || 0); }, 0);
    var totProt = Math.round(pendingAiItems.reduce(function (s, x) { return s + (x.protein || 0); }, 0) * 10) / 10;
    titleEl.textContent = sourceLabel || "✨ Estimativa do Gemini";
    totalEl.textContent = totKcal + " kcal • P " + totProt + "g";
    listEl.innerHTML = pendingAiItems.map(function (it, idx) {
      return (
        '<div class="food-row">' +
          '<div class="food-info">' +
            "<b>" + esc(it.name) + "</b>" +
            "<small>" + it.grams + "g • " + it.kcal + " kcal • P " + it.protein + "g • C " + it.carbs + "g • G " + it.fat + "g</small>" +
          "</div>" +
          '<button type="button" class="btn sm danger" data-rm-ai="' + idx + '" aria-label="Remover item estimado">✕</button>' +
        "</div>"
      );
    }).join("");
    box.hidden = false;
  }

  function prepareImageFromSource(imgEl) {
    var maxSide = 1024;
    var w = imgEl.naturalWidth || imgEl.videoWidth || 800;
    var h = imgEl.naturalHeight || imgEl.videoHeight || 600;
    var scale = Math.min(1, maxSide / Math.max(w, h));
    var cw = Math.max(1, Math.round(w * scale));
    var ch = Math.max(1, Math.round(h * scale));
    var cv = document.createElement("canvas");
    cv.width = cw;
    cv.height = ch;
    var ctx = cv.getContext("2d");
    ctx.drawImage(imgEl, 0, 0, cw, ch);
    var dataUrl = cv.toDataURL("image/jpeg", 0.82);
    return {
      dataUrl: dataUrl,
      mimeType: "image/jpeg",
      base64: dataUrl.split(",")[1] || ""
    };
  }

  function loadPhotoFile(file) {
    if (!file) return;
    stopCamera();
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        selectedPhoto = prepareImageFromSource(img);
        document.getElementById("photoPreviewImg").src = selectedPhoto.dataUrl;
        document.getElementById("photoPreviewBox").hidden = false;
        document.getElementById("btnAnalyzePhoto").disabled = false;
        clearAiPreview();
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  }

  function openFoodModal(mealKey) {
    setTargetMeal(mealKey || "cafe");
    clearAiPreview();
    stopCamera();
    renderGeminiCfgUI();
    switchFoodTab("ai-text");
    mdFood.hidden = false;
    setTimeout(function () {
      var inp = document.getElementById("inQuickFoodText");
      if (inp) inp.focus();
    }, 30);
  }

  function closeFoodModal() {
    stopCamera();
    mdFood.hidden = true;
  }

  function switchFoodTab(tab) {
    if (tab !== "ai-photo") stopCamera();
    ["ai-text", "ai-photo", "custom"].forEach(function (k) {
      var el = document.getElementById("ftab-" + k);
      if (el) el.hidden = k !== tab;
    });
    document.querySelectorAll("[data-ftab]").forEach(function (b) {
      b.setAttribute("aria-selected", String(b.dataset.ftab === tab));
    });
    if (tab === "custom") clearAiPreview();
  }

  /* Fallback local simples (usado no Plano Alimentar e no modo offline sem chave Gemini) */
  function parseFoodText(text) {
    var segs = text.split(/,|\be\b|\bcom\b|\bmais\b/i).map(function (s) { return s.trim(); }).filter(Boolean);
    var keys = [
      { k: ["ovo", "ovos"], base: { name: "Ovo cozido/mexido (1 unid)", grams: 50, kcal: 77, protein: 5.6, carbs: 0.7, fat: 5.8 } },
      { k: ["pão", "pao"], base: { name: "Pão francês (1 unid)", grams: 50, kcal: 150, protein: 4.0, carbs: 29.3, fat: 1.5 } },
      { k: ["café", "cafe"], base: { name: "Café preto sem açúcar", grams: 150, kcal: 3, protein: 0.2, carbs: 0.5, fat: 0 } },
      { k: ["arroz"], base: { name: "Arroz branco cozido", grams: 100, kcal: 128, protein: 2.5, carbs: 28.1, fat: 0.2 } },
      { k: ["feijão", "feijao"], base: { name: "Feijão carioca cozido", grams: 100, kcal: 76, protein: 4.8, carbs: 13.6, fat: 0.5 } },
      { k: ["frango"], base: { name: "Peito de frango grelhado", grams: 100, kcal: 165, protein: 31.0, carbs: 0, fat: 3.6 } },
      { k: ["carne", "bife", "patinho"], base: { name: "Carne magra grelhada", grams: 100, kcal: 219, protein: 35.9, carbs: 0, fat: 7.3 } },
      { k: ["banana"], base: { name: "Banana prata (1 unid)", grams: 70, kcal: 69, protein: 0.9, carbs: 18.2, fat: 0.1 } },
      { k: ["tapioca"], base: { name: "Tapioca simples", grams: 80, kcal: 192, protein: 0.2, carbs: 47.2, fat: 0 } },
      { k: ["whey"], base: { name: "Whey Protein (1 scoop)", grams: 30, kcal: 120, protein: 24.0, carbs: 3.0, fat: 1.5 } },
      { k: ["aveia"], base: { name: "Aveia em flocos", grams: 30, kcal: 118, protein: 4.2, carbs: 20.0, fat: 2.5 } }
    ];

    var out = [];
    segs.forEach(function (seg) {
      var low = seg.toLowerCase();
      var qtyM = low.match(/^(\d+(?:[.,]\d+)?)\s*(?!g\b|ml\b)/);
      var gM = low.match(/(\d+)\s*g\b/);
      var qty = qtyM ? parseFloat(qtyM[1].replace(",", ".")) : 1;
      var found = keys.find(function (entry) { return entry.k.some(function (w) { return low.indexOf(w) !== -1; }); });
      if (found) {
        var factor = gM ? (Number(gM[1]) / found.base.grams) : qty;
        out.push({
          id: uid("f_"),
          name: found.base.name,
          grams: Math.round(found.base.grams * factor),
          kcal: Math.round(found.base.kcal * factor),
          protein: Math.round(found.base.protein * factor * 10) / 10,
          carbs: Math.round(found.base.carbs * factor * 10) / 10,
          fat: Math.round(found.base.fat * factor * 10) / 10
        });
      }
    });

    if (!out.length) {
      out.push({ id: uid("f_"), name: text.slice(0, 48), grams: 150, kcal: 220, protein: 12, carbs: 26, fat: 7 });
    }
    return out;
  }

  document.getElementById("btnAddFoodTop").addEventListener("click", function () { openFoodModal("cafe"); });
  document.getElementById("btnCloseFood").addEventListener("click", closeFoodModal);
  mdFood.addEventListener("click", function (ev) { if (ev.target === mdFood) closeFoodModal(); });
  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape" && !mdFood.hidden) closeFoodModal();
  });
  document.querySelectorAll("[data-ftab]").forEach(function (b) {
    b.addEventListener("click", function () { switchFoodTab(b.dataset.ftab); });
  });

  document.getElementById("btnGoGeminiCfg").addEventListener("click", function () {
    closeFoodModal();
    switchTab("profile");
    setTimeout(function () {
      var card = document.getElementById("cardGeminiCfg");
      if (card && card.scrollIntoView) card.scrollIntoView({ behavior: "smooth", block: "center" });
      var inp = document.getElementById("inGeminiKey");
      if (inp) inp.focus();
    }, 80);
  });

  document.getElementById("btnEstimateText").addEventListener("click", async function () {
    var txt = document.getElementById("inQuickFoodText").value.trim();
    if (!txt) {
      showToast("Escreva o que você comeu primeiro.");
      return;
    }
    var btn = this;
    if (!geminiCfg.apiKey || geminiCfg.apiKey.length < 10) {
      pendingAiItems = parseFoodText(txt);
      renderAiPreview("Estimativa rápida offline (configure o Gemini para precisão IA)");
      return;
    }
    btn.disabled = true;
    btn.innerHTML = '<span class="ai-loading-dot"></span> Estimando...';
    try {
      pendingAiItems = await callGeminiNutrition([{ text: "Alimentos consumidos: " + txt }], false);
      renderAiPreview("✨ Estimativa do Gemini");
    } catch (err) {
      showToast("Erro Gemini: " + (err && err.message ? err.message : err));
    } finally {
      btn.disabled = false;
      btn.textContent = "✨ Estimar com Gemini";
    }
  });

  document.getElementById("btnOpenCamera").addEventListener("click", async function () {
    clearAiPreview();
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        camStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false
        });
        var vid = document.getElementById("camVideo");
        vid.srcObject = camStream;
        document.getElementById("camLiveBox").hidden = false;
        return;
      } catch (e) {
        stopCamera();
      }
    }
    document.getElementById("inCameraCapture").click();
  });

  document.getElementById("btnCamSnap").addEventListener("click", function () {
    var vid = document.getElementById("camVideo");
    if (!vid || !vid.videoWidth) return;
    selectedPhoto = prepareImageFromSource(vid);
    stopCamera();
    document.getElementById("photoPreviewImg").src = selectedPhoto.dataUrl;
    document.getElementById("photoPreviewBox").hidden = false;
    document.getElementById("btnAnalyzePhoto").disabled = false;
    clearAiPreview();
  });

  document.getElementById("btnCamClose").addEventListener("click", stopCamera);

  document.getElementById("inPlateFile").addEventListener("change", function (ev) {
    loadPhotoFile(ev.target.files && ev.target.files[0]);
    ev.target.value = "";
  });

  document.getElementById("inCameraCapture").addEventListener("change", function (ev) {
    loadPhotoFile(ev.target.files && ev.target.files[0]);
    ev.target.value = "";
  });

  document.getElementById("btnClearPhoto").addEventListener("click", function () {
    clearSelectedPhoto();
    clearAiPreview();
  });

  document.getElementById("btnAnalyzePhoto").addEventListener("click", async function () {
    if (!selectedPhoto || !selectedPhoto.base64) {
      showToast("Tire ou envie uma foto do prato primeiro.");
      return;
    }
    if (!geminiCfg.apiKey || geminiCfg.apiKey.length < 10) {
      showToast("Configure sua chave gratuita do Gemini em Ajustes para analisar fotos.");
      return;
    }
    var btn = this;
    var hint = document.getElementById("inPhotoHint").value.trim();
    var parts = [
      { inlineData: { mimeType: selectedPhoto.mimeType, data: selectedPhoto.base64 } }
    ];
    if (hint) parts.push({ text: "Observação do usuário sobre o prato: " + hint });

    btn.disabled = true;
    btn.innerHTML = '<span class="ai-loading-dot"></span> Analisando prato...';
    try {
      pendingAiItems = await callGeminiNutrition(parts, true);
      renderAiPreview("📷 Prato identificado pelo Gemini");
    } catch (err) {
      showToast("Erro ao analisar foto: " + (err && err.message ? err.message : err));
    } finally {
      btn.disabled = false;
      btn.textContent = "✨ Analisar Prato com Gemini";
    }
  });

  document.getElementById("aiResultList").addEventListener("click", function (ev) {
    var rm = ev.target.closest("[data-rm-ai]");
    if (!rm) return;
    var idx = Number(rm.dataset.rmAi);
    if (!isNaN(idx)) {
      pendingAiItems.splice(idx, 1);
      renderAiPreview(document.getElementById("aiResultTitle").textContent);
    }
  });

  document.getElementById("btnAiDiscard").addEventListener("click", clearAiPreview);

  document.getElementById("btnAiConfirm").addEventListener("click", function () {
    if (!pendingAiItems.length) return;
    var mealKey = document.getElementById("selTargetMeal").value;
    var day = curDay();
    pendingAiItems.forEach(function (it) { day.meals[mealKey].push(it); });
    var count = pendingAiItems.length;
    document.getElementById("inQuickFoodText").value = "";
    document.getElementById("inPhotoHint").value = "";
    clearAiPreview();
    clearSelectedPhoto();
    saveState();
    closeFoodModal();
    renderDiary();
    showToast(count + (count === 1 ? " alimento registrado!" : " alimentos registrados!"));
  });

  document.getElementById("ftab-custom").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var name = document.getElementById("custName").value.trim();
    if (!name) return;
    var mealKey = document.getElementById("selTargetMeal").value;
    curDay().meals[mealKey].push({
      id: uid("item_"),
      name: name,
      grams: Math.max(1, Number(document.getElementById("custGrams").value) || 100),
      kcal: Math.max(0, Number(document.getElementById("custKcal").value) || 0),
      protein: Math.max(0, Number(document.getElementById("custProt").value) || 0),
      carbs: Math.max(0, Number(document.getElementById("custCarb").value) || 0),
      fat: Math.max(0, Number(document.getElementById("custFat").value) || 0)
    });
    saveState();
    ev.target.reset();
    closeFoodModal();
    renderDiary();
    showToast("Alimento registrado!");
  });

  /* ==========================================================================
     SISTEMA INTELIGENTE DE NOTIFICAÇÕES DE HIDRATAÇÃO (GARRAFA DE 1L / 3× DIA)
     ========================================================================== */
  var wrAlertDose = 500;

  function parseHM(str) {
    var m = /^(\d{2}):(\d{2})$/.exec(String(str || ""));
    if (!m) return null;
    return Number(m[1]) * 60 + Number(m[2]);
  }

  function fmtHM(totalMin) {
    var clamped = Math.max(0, Math.min(1439, Math.round(totalMin)));
    var hh = String(Math.floor(clamped / 60)).padStart(2, "0");
    var mm = String(clamped % 60).padStart(2, "0");
    return hh + ":" + mm;
  }

  function fmtInterval(min) {
    if (min <= 0) return "horário único";
    var h = Math.floor(min / 60);
    var m = min % 60;
    if (h > 0 && m > 0) return h + "h " + m + "min";
    if (h > 0) return h + "h";
    return m + " min";
  }

  function fmtBottleShort(ml) {
    return ml >= 1000 ? (ml / 1000).toString().replace(".", ",") + "L" : ml + "ml";
  }

  function computeWaterSchedule(rem) {
    var startMin = parseHM(rem.start);
    var endMin = parseHM(rem.end);
    if (startMin === null || endMin === null || endMin <= startMin) {
      return { valid: false, error: "O horário de fim precisa ser depois do horário de início.", slots: [] };
    }

    var bottleMl = Math.max(250, Number(rem.bottleMl) || 1000);
    var refills = Math.max(1, Math.min(12, Math.round(Number(rem.refills) || 3)));
    var totalMl = bottleMl * refills;
    var stepsPerBottle = rem.mode === "bottle" ? 1 : rem.mode === "cup" ? Math.max(1, Math.round(bottleMl / 250)) : 2;
    var count = Math.max(1, Math.min(24, refills * stepsPerBottle));
    var doseMl = Math.max(50, Math.round((totalMl / count) / 10) * 10);

    var span = endMin - startMin;
    /* Divide em blocos iguais para que a última garrafa/dose tenha tempo de ser bebida antes do horário de fim */
    var stepMin = span / count;
    var intervalMin = Math.round(stepMin);

    var now = new Date();
    var nowMin = now.getHours() * 60 + now.getMinutes();
    var slots = [];
    var nextSlot = null;

    for (var i = 0; i < count; i++) {
      var min = startMin + Math.round(i * stepMin);
      var key = fmtHM(min);
      var bottleNum = Math.min(refills, Math.floor(i / stepsPerBottle) + 1);
      var isRefill = (i % stepsPerBottle) === 0;
      var passed = min < nowMin;
      var slot = {
        key: key,
        min: min,
        doseMl: doseMl,
        bottleNum: bottleNum,
        refills: refills,
        bottleMl: bottleMl,
        isRefill: isRefill,
        passed: passed,
        isNext: false
      };
      if (!passed && !nextSlot) {
        slot.isNext = true;
        nextSlot = slot;
      }
      slots.push(slot);
    }

    return {
      valid: true,
      bottleMl: bottleMl,
      refills: refills,
      totalMl: totalMl,
      stepsPerBottle: stepsPerBottle,
      count: count,
      doseMl: doseMl,
      intervalMin: intervalMin,
      slots: slots,
      nextSlot: nextSlot
    };
  }

  function renderWaterReminderUI() {
    state.waterReminder = normalizeWaterReminder(state.waterReminder);
    var rem = state.waterReminder;
    var plan = computeWaterSchedule(rem);
    var bottleLbl = fmtBottleShort(rem.bottleMl);

    var statusTag = document.getElementById("wrStatusTag");
    var enEl = document.getElementById("wrEnabled");
    var stEl = document.getElementById("wrStart");
    var endEl = document.getElementById("wrEnd");
    var refillsVal = document.getElementById("wrRefillsVal");
    var applyBtn = document.getElementById("btnWrApplyMeta");
    var planEl = document.getElementById("wrPlanInfo");
    var chipsEl = document.getElementById("wrScheduleChips");
    var permLbl = document.getElementById("wrPermStatus");
    var permBtn = document.getElementById("btnWrPerm");

    if (statusTag) {
      statusTag.textContent = rem.enabled ? "Ativo" : "Desativado";
      statusTag.className = "tag " + (rem.enabled ? "green" : "");
    }
    if (enEl) enEl.checked = rem.enabled;
    if (stEl && document.activeElement !== stEl) stEl.value = rem.start;
    if (endEl && document.activeElement !== endEl) endEl.value = rem.end;

    document.querySelectorAll("#wrBottleBtns .wr-cup-btn").forEach(function (btn) {
      btn.setAttribute("aria-pressed", String(Number(btn.dataset.bottle) === rem.bottleMl));
    });

    if (refillsVal) {
      refillsVal.textContent = rem.refills + "× (" + (rem.bottleMl * rem.refills).toLocaleString("pt-BR") + " ml)";
    }

    var modeBottleBtn = document.querySelector('#wrModeBtns [data-wmode="bottle"]');
    var modeHalfBtn = document.querySelector('#wrModeBtns [data-wmode="half"]');
    var modeCupBtn = document.querySelector('#wrModeBtns [data-wmode="cup"]');
    if (modeBottleBtn) modeBottleBtn.textContent = "🧴 Por garrafa (" + rem.refills + "×)";
    if (modeHalfBtn) modeHalfBtn.textContent = "💧 Meia garrafa (" + Math.round(rem.bottleMl / 2) + " ml)";
    if (modeCupBtn) modeCupBtn.textContent = "🥛 Copo (250 ml)";

    document.querySelectorAll("#wrModeBtns .wr-cup-btn").forEach(function (btn) {
      btn.setAttribute("aria-pressed", String(btn.dataset.wmode === rem.mode));
    });

    var plannedTotal = rem.bottleMl * rem.refills;
    if (applyBtn) {
      if (state.targets.water === plannedTotal) {
        applyBtn.hidden = true;
      } else {
        applyBtn.hidden = false;
        applyBtn.textContent = "Aplicar meta de " + plannedTotal.toLocaleString("pt-BR") + " ml";
      }
    }

    if (permLbl && permBtn) {
      if (!("Notification" in window)) {
        permLbl.textContent = "Avisos na tela ativos (este navegador não suporta notificação do sistema)";
        permBtn.hidden = true;
      } else if (Notification.permission === "granted") {
        permLbl.textContent = "Notificações do navegador permitidas • alertas ativos no horário";
        permBtn.hidden = true;
      } else if (Notification.permission === "denied") {
        permLbl.textContent = "Notificações bloqueadas no navegador — alertas aparecerão aqui na tela";
        permBtn.hidden = true;
      } else {
        permLbl.textContent = "Divide " + rem.refills + " garrafas de " + bottleLbl + " (" + plannedTotal.toLocaleString("pt-BR") + " ml) no intervalo escolhido";
        permBtn.hidden = !rem.enabled;
      }
    }

    if (planEl && chipsEl) {
      if (!plan.valid) {
        planEl.className = "wr-plan-info err";
        planEl.textContent = plan.error;
        chipsEl.innerHTML = "";
      } else {
        planEl.className = "wr-plan-info";
        planEl.textContent =
          plan.refills + "× garrafa de " + bottleLbl + " (" + plan.totalMl.toLocaleString("pt-BR") + " ml) • " +
          plan.count + (plan.count === 1 ? " lembrete" : " lembretes") +
          " de " + plan.doseMl + " ml a cada " + fmtInterval(plan.intervalMin);
        chipsEl.innerHTML = plan.slots.map(function (s) {
          var cls = "wr-chip" + (s.isNext ? " next" : s.passed ? " passed" : "") + (s.isRefill ? " refill" : "");
          var lbl = s.isRefill ? ("🧴 " + s.key + " G" + s.bottleNum) : s.key;
          return '<span class="' + cls + '" title="' + (s.isRefill ? "Encher garrafa " + s.bottleNum + "/" + s.refills : "Beber +" + s.doseMl + " ml") + '">' + lbl + "</span>";
        }).join("");
      }
    }
  }

  function showWaterAlertBar(slot, isTest) {
    wrAlertDose = slot.doseMl;
    var bar = document.getElementById("wrAlertBar");
    var title = document.getElementById("wrAlertTitle");
    var desc = document.getElementById("wrAlertDesc");
    var drinkBtn = document.getElementById("btnWrDrinkNow");
    if (!bar) return;

    var todayObj = state.days[todayISO()] || emptyDay();
    var left = Math.max(0, state.targets.water - todayObj.water);
    var bottleLbl = fmtBottleShort(slot.bottleMl || 1000);

    if (isTest) {
      title.textContent = "💧 Teste de lembrete de hidratação";
    } else if (slot.isRefill) {
      title.textContent = "🧴 Encher Garrafa " + slot.bottleNum + "/" + slot.refills + " (" + bottleLbl + ")";
    } else {
      title.textContent = "💧 Hora de beber água! (Garrafa " + slot.bottleNum + "/" + slot.refills + ")";
    }

    desc.textContent = (slot.isRefill ? "Encha sua garrafa de " + bottleLbl + " e beba " : "Tome ") +
      "+" + slot.doseMl + " ml • " +
      (left > 0 ? "Faltam " + left + " ml para sua meta de " + state.targets.water + " ml." : "Meta de hoje já atingida!");
    drinkBtn.textContent = "✓ Bebi +" + slot.doseMl + " ml";
    bar.hidden = false;
  }

  function triggerWaterNotification(slot, isTest) {
    var todayObj = state.days[todayISO()] || emptyDay();
    var bottleLbl = fmtBottleShort(slot.bottleMl || 1000);
    var title = slot.isRefill
      ? "🧴 Hora de encher a Garrafa " + slot.bottleNum + "/" + slot.refills + " (" + bottleLbl + ")"
      : "💧 Hora de beber água! (+" + slot.doseMl + " ml)";
    var body = "Garrafa " + slot.bottleNum + " de " + slot.refills + " • Hoje: " + todayObj.water + " / " + state.targets.water + " ml.";
    try {
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification(title, {
          body: body,
          icon: "../../shared/icon-192.png",
          tag: isTest ? "cv-water-test" : "cv-water-" + todayISO() + "-" + slot.key
        });
      }
    } catch (e) {}
    try {
      if (navigator.vibrate) navigator.vibrate([180, 90, 180]);
    } catch (e) {}
    showWaterAlertBar(slot, isTest);
  }

  function checkWaterReminders() {
    state.waterReminder = normalizeWaterReminder(state.waterReminder);
    var rem = state.waterReminder;
    if (!rem.enabled) return;

    var t = todayISO();
    if (rem.firedDate !== t) {
      rem.firedDate = t;
      rem.firedSlots = [];
      saveState();
    }

    var todayObj = state.days[t] || emptyDay();
    if (todayObj.water >= state.targets.water) return;

    var plan = computeWaterSchedule(rem);
    if (!plan.valid || !plan.slots.length) return;

    var now = new Date();
    var nowMin = now.getHours() * 60 + now.getMinutes();
    var dueSlot = null;
    var changed = false;

    plan.slots.forEach(function (s) {
      if (rem.firedSlots.indexOf(s.key) !== -1) return;
      if (s.min <= nowMin) {
        rem.firedSlots.push(s.key);
        changed = true;
        if (nowMin - s.min <= 25) {
          dueSlot = s;
        }
      }
    });

    if (changed) {
      saveState();
      renderWaterReminderUI();
    }
    if (dueSlot) {
      triggerWaterNotification(dueSlot, false);
    }
  }

  function requestWaterNotifPerm() {
    if (!("Notification" in window) || Notification.permission !== "default") return;
    try {
      Notification.requestPermission().then(function () {
        renderWaterReminderUI();
      });
    } catch (e) {}
  }

  document.getElementById("wrEnabled").addEventListener("change", function () {
    state.waterReminder.enabled = this.checked;
    if (this.checked) {
      var plan = computeWaterSchedule(state.waterReminder);
      var now = new Date();
      var nowMin = now.getHours() * 60 + now.getMinutes();
      state.waterReminder.firedDate = todayISO();
      state.waterReminder.firedSlots = plan.valid
        ? plan.slots.filter(function (s) { return s.min < nowMin; }).map(function (s) { return s.key; })
        : [];
      requestWaterNotifPerm();
    }
    saveState();
    renderWaterReminderUI();
    showToast(this.checked ? "Notificações de hidratação ativadas!" : "Notificações de hidratação desativadas.");
  });

  document.getElementById("wrStart").addEventListener("change", function () {
    if (!/^\d{2}:\d{2}$/.test(this.value)) return;
    state.waterReminder.start = this.value;
    saveState();
    renderWaterReminderUI();
  });

  document.getElementById("wrEnd").addEventListener("change", function () {
    if (!/^\d{2}:\d{2}$/.test(this.value)) return;
    state.waterReminder.end = this.value;
    saveState();
    renderWaterReminderUI();
  });

  document.getElementById("wrBottleBtns").addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-bottle]");
    if (!btn) return;
    state.waterReminder.bottleMl = Number(btn.dataset.bottle) || 1000;
    saveState();
    renderWaterReminderUI();
    renderDiary();
  });

  document.getElementById("btnWrRefillDec").addEventListener("click", function () {
    state.waterReminder.refills = Math.max(1, (state.waterReminder.refills || 3) - 1);
    saveState();
    renderWaterReminderUI();
  });

  document.getElementById("btnWrRefillInc").addEventListener("click", function () {
    state.waterReminder.refills = Math.min(12, (state.waterReminder.refills || 3) + 1);
    saveState();
    renderWaterReminderUI();
  });

  document.getElementById("wrModeBtns").addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-wmode]");
    if (!btn) return;
    state.waterReminder.mode = btn.dataset.wmode;
    saveState();
    renderWaterReminderUI();
  });

  document.getElementById("btnWrApplyMeta").addEventListener("click", function () {
    var total = state.waterReminder.bottleMl * state.waterReminder.refills;
    state.targets.water = total;
    saveState();
    renderProfile();
    renderDiary();
    showToast("Meta de água atualizada para " + total.toLocaleString("pt-BR") + " ml!");
  });

  document.getElementById("btnWrPerm").addEventListener("click", requestWaterNotifPerm);

  document.getElementById("btnWrTest").addEventListener("click", function () {
    var plan = computeWaterSchedule(state.waterReminder);
    var sampleSlot = (plan.valid && (plan.nextSlot || plan.slots[0])) || {
      key: "08:00",
      doseMl: state.waterReminder.bottleMl || 1000,
      bottleNum: 1,
      refills: state.waterReminder.refills || 3,
      bottleMl: state.waterReminder.bottleMl || 1000,
      isRefill: true
    };
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission().then(function () {
        renderWaterReminderUI();
        triggerWaterNotification(sampleSlot, true);
      });
    } else {
      triggerWaterNotification(sampleSlot, true);
    }
  });

  document.getElementById("btnWrDrinkNow").addEventListener("click", function () {
    var t = todayISO();
    if (!state.days[t]) state.days[t] = emptyDay();
    state.days[t].water = Math.max(0, (state.days[t].water || 0) + wrAlertDose);
    saveState();
    document.getElementById("wrAlertBar").hidden = true;
    renderDiary();
    showToast("+" + wrAlertDose + " ml registrados na hidratação!");
  });

  document.getElementById("btnWrDismiss").addEventListener("click", function () {
    document.getElementById("wrAlertBar").hidden = true;
  });

  setInterval(checkWaterReminders, 15000);
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) {
      checkWaterReminders();
      if (state.activeTab === "profile") renderWaterReminderUI();
    }
  });

  var btnSync = document.getElementById("btnSync");
  if (btnSync) {
    btnSync.addEventListener("click", function () {
      showToast("Sincronização com Google Sheets em breve nesta seção.");
    });
  }

  /* Boot */
  switchTab(state.activeTab || "diary");
  checkWaterReminders();
})();
