(function () {
  "use strict";

  var STORAGE_KEY = "saude_controle_v1";
  var LEGACY_KEY = "segue_a_nutri_v2";
  var GEMINI_CFG_KEY = "saude_gemini_cfg_v1";
  var GFIT_CFG_KEY = "saude_gfit_cfg_v1";
  var GFIT_LEGACY_KEY = "saude_ghealth_cfg_v1";
  var SAUDE_SYNC_URL_KEY = "saude_sheets_url";
  var SAUDE_SYNC_TOKEN_KEY = "saude_sheets_token";
  var SAUDE_SYNC_LAST_KEY = "saude_sheets_last_sync";
  var GFIT_SCOPES = "https://www.googleapis.com/auth/fitness.activity.read https://www.googleapis.com/auth/fitness.location.read";
  var GFIT_BASE = "https://www.googleapis.com/fitness/v1/users/me";

  var MEAL_META = [
    { key: "cafe", label: "Café" },
    { key: "almoco", label: "Almoço" },
    { key: "lanche", label: "Lanches" },
    { key: "jantar", label: "Jantar" }
  ];

  var PENCIL_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M12 20h9"/>' +
      '<path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>' +
    "</svg>";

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
    return { water: 0, steps: 0, workouts: [], meals: { cafe: [], almoco: [], lanche: [], jantar: [] } };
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
      targets: { kcal: 2100, protein: 145, carbs: 220, fat: 65, water: 3000, steps: 8000 },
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
          if (!["diary", "exercises", "progress", "profile"].includes(parsed.activeTab)) parsed.activeTab = "diary";
          if (!parsed.targets.steps) parsed.targets.steps = 8000;
          if (!Array.isArray(parsed.weightHistory)) parsed.weightHistory = [];
          if (!Array.isArray(parsed.customFoods)) parsed.customFoods = [];
          if (!parsed.dietChecks) parsed.dietChecks = {};
          parsed.waterReminder = normalizeWaterReminder(parsed.waterReminder);
          return parsed;
        }
      }
    } catch (e) {}
    var seed = createSeedState();
    saveState(seed, true);
    return seed;
  }

  var state = loadState();
  var selectedFoodForPortion = null;
  var activeDietSub = "meals";
  var toastTimer = null;
  var syncPushScheduler = null;

  function saveState(obj, skipSync) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(obj || state));
    } catch (e) {
      showToast("Erro ao salvar dados.");
    }
    if (!skipSync && typeof syncPushScheduler === "function") {
      syncPushScheduler();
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
    diary: { title: "Diário", sub: "Acompanhe calorias, macronutrientes, água, refeições e seu plano do dia." },
    exercises: { title: "Exercícios", sub: "Acompanhe treinos, passos, gasto calórico e sincronização automática com o Google Fit." },
    progress: { title: "Progresso", sub: "Veja sua consistência semanal de calorias e evolução de peso." },
    profile: { title: "Ajustes", sub: "Calcule suas metas, configure hidratação, IA Gemini, Google Fit e plano alimentar." }
  };

  function switchTab(tab) {
    if (!TAB_INFO[tab]) tab = "diary";
    state.activeTab = tab;
    saveState(null, true);
    Object.keys(TAB_INFO).forEach(function (k) {
      var viewEl = document.getElementById("view-" + k);
      if (viewEl) viewEl.hidden = k !== tab;
    });
    document.querySelectorAll("#saudeTabs .tab").forEach(function (b) {
      b.setAttribute("aria-selected", String(b.dataset.tab === tab));
    });
    document.getElementById("saudeTitle").textContent = TAB_INFO[tab].title;
    document.getElementById("saudeSub").textContent = TAB_INFO[tab].sub;
    document.getElementById("dateControls").hidden = (tab !== "diary" && tab !== "exercises");
    var btnAddFood = document.getElementById("btnAddFoodTop");
    var btnAddWorkout = document.getElementById("btnAddWorkoutTop");
    if (btnAddFood) btnAddFood.hidden = tab === "exercises";
    if (btnAddWorkout) btnAddWorkout.hidden = tab !== "exercises";

    if (tab === "diary") renderDiary();
    else if (tab === "exercises") {
      renderExercises();
      maybeAutoSyncGoogleFit();
    }
    else if (tab === "progress") renderProgress();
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
              "</div>"
            );
          }).join("")
        : '<div class="sub">Nenhum alimento registrado.</div>';

      return (
        '<article class="meal-card">' +
          '<div class="meal-head">' +
            "<h3>" + m.label + " (" + Math.round(mkcal) + " kcal)</h3>" +
            '<button type="button" class="meal-edit-btn" data-edit-meal="' + m.key + '" title="Editar ' + m.label + '" aria-label="Editar ' + m.label + '">' +
              PENCIL_SVG +
              '<span class="meal-edit-lbl">Editar</span>' +
            "</button>" +
          "</div>" +
          '<div class="meal-list">' + rowsHtml + "</div>" +
        "</article>"
      );
    }).join("");

    renderDiet();
  }

  document.getElementById("btnPrevDay").addEventListener("click", function () {
    state.selectedDate = shiftISO(state.selectedDate, -1);
    saveState();
    if (state.activeTab === "exercises") renderExercises();
    else renderDiary();
  });
  document.getElementById("btnNextDay").addEventListener("click", function () {
    state.selectedDate = shiftISO(state.selectedDate, 1);
    saveState();
    if (state.activeTab === "exercises") renderExercises();
    else renderDiary();
  });
  document.getElementById("btnToday").addEventListener("click", function () {
    state.selectedDate = todayISO();
    saveState();
    if (state.activeTab === "exercises") renderExercises();
    else renderDiary();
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

  /* Modal Editar Refeição */
  var mdEditMeal = document.getElementById("mdEditMeal");
  var editingMealKey = null;
  var editingMealDraft = [];

  function mealLabelByKey(key) {
    var m = MEAL_META.find(function (x) { return x.key === key; });
    return m ? m.label : "Refeição";
  }

  function renderEditMealModal() {
    var listEl = document.getElementById("editMealList");
    var saveBtn = document.getElementById("btnSaveEditMeal");
    if (!editingMealDraft.length) {
      listEl.innerHTML = '<div class="sub" style="padding:12px 0;text-align:center">Nenhum alimento registrado nesta refeição ainda.</div>';
      if (saveBtn) saveBtn.textContent = "Concluir";
      return;
    }
    if (saveBtn) saveBtn.textContent = "Salvar alterações";
    listEl.innerHTML = editingMealDraft.map(function (it, idx) {
      return (
        '<div class="edit-meal-item" data-em-idx="' + idx + '">' +
          '<div class="edit-meal-top">' +
            '<input type="text" data-em-field="name" value="' + esc(it.name) + '" aria-label="Nome do alimento">' +
            '<button type="button" class="btn sm danger" data-em-del="' + idx + '" aria-label="Remover item">✕</button>' +
          "</div>" +
          '<div class="edit-meal-nums">' +
            '<label>Porção (g/ml)<input type="number" min="1" step="1" data-em-field="grams" value="' + Math.round(it.grams) + '"></label>' +
            '<label>Calorias (kcal)<input type="number" min="0" step="1" data-em-field="kcal" value="' + Math.round(it.kcal) + '"></label>' +
          "</div>" +
        "</div>"
      );
    }).join("");
  }

  function openEditMealModal(mealKey) {
    editingMealKey = mealKey;
    var list = (curDay().meals[mealKey] || []);
    editingMealDraft = list.map(function (it) {
      return Object.assign({}, it, {
        _origGrams: Math.max(1, Number(it.grams) || 100),
        _origKcal: Math.max(0, Number(it.kcal) || 0),
        _origProtein: Math.max(0, Number(it.protein) || 0),
        _origCarbs: Math.max(0, Number(it.carbs) || 0),
        _origFat: Math.max(0, Number(it.fat) || 0)
      });
    });
    document.getElementById("mdEditMealT").textContent = "Editar " + mealLabelByKey(mealKey);
    renderEditMealModal();
    mdEditMeal.hidden = false;
  }

  function closeEditMealModal() {
    mdEditMeal.hidden = true;
    editingMealKey = null;
    editingMealDraft = [];
  }

  document.getElementById("mealsContainer").addEventListener("click", function (ev) {
    var editBtn = ev.target.closest("[data-edit-meal]");
    if (editBtn) {
      openEditMealModal(editBtn.dataset.editMeal);
    }
  });

  document.getElementById("editMealList").addEventListener("input", function (ev) {
    var row = ev.target.closest("[data-em-idx]");
    if (!row) return;
    var idx = Number(row.dataset.emIdx);
    var field = ev.target.dataset.emField;
    var item = editingMealDraft[idx];
    if (!item || !field) return;

    if (field === "name") {
      item.name = ev.target.value;
    } else if (field === "grams") {
      var parsedG = Number(ev.target.value);
      if (!parsedG || parsedG <= 0) return;
      var ratio = parsedG / (item._origGrams || 100);
      item.grams = Math.round(parsedG);
      item.kcal = Math.max(0, Math.round((item._origKcal || 0) * ratio));
      item.protein = Math.max(0, Math.round((item._origProtein || 0) * ratio * 10) / 10);
      item.carbs = Math.max(0, Math.round((item._origCarbs || 0) * ratio * 10) / 10);
      item.fat = Math.max(0, Math.round((item._origFat || 0) * ratio * 10) / 10);
      var kcalIn = row.querySelector('[data-em-field="kcal"]');
      if (kcalIn) kcalIn.value = item.kcal;
    } else if (field === "kcal") {
      item.kcal = Math.max(0, Math.round(Number(ev.target.value) || 0));
    }
  });

  document.getElementById("editMealList").addEventListener("click", function (ev) {
    var delBtn = ev.target.closest("[data-em-del]");
    if (!delBtn) return;
    var idx = Number(delBtn.dataset.emDel);
    if (!isNaN(idx)) {
      editingMealDraft.splice(idx, 1);
      renderEditMealModal();
    }
  });

  document.getElementById("btnSaveEditMeal").addEventListener("click", function () {
    if (!editingMealKey) return;
    curDay().meals[editingMealKey] = editingMealDraft
      .filter(function (it) { return String(it.name || "").trim(); })
      .map(function (it) {
        return {
          id: it.id || uid("item_"),
          name: String(it.name).trim(),
          grams: Math.max(1, Math.round(Number(it.grams) || 100)),
          kcal: Math.max(0, Math.round(Number(it.kcal) || 0)),
          protein: Math.max(0, Number(it.protein) || 0),
          carbs: Math.max(0, Number(it.carbs) || 0),
          fat: Math.max(0, Number(it.fat) || 0)
        };
      });
    saveState();
    closeEditMealModal();
    renderDiary();
    showToast("Refeição atualizada!");
  });

  document.getElementById("btnEditMealAddMore").addEventListener("click", function () {
    var target = editingMealKey || "cafe";
    closeEditMealModal();
    openFoodModal(target);
  });

  document.getElementById("btnCloseEditMeal").addEventListener("click", closeEditMealModal);
  mdEditMeal.addEventListener("click", function (ev) {
    if (ev.target === mdEditMeal) closeEditMealModal();
  });
  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape" && !mdEditMeal.hidden) closeEditMealModal();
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
        /* Evita quebrar horários como 07:30 ao separar título dos alimentos */
        var sepMatch = line.match(/\s+[-–]\s+|:\s+/);
        var title = sepMatch ? line.slice(0, sepMatch.index).trim() : line.trim();
        var rest = sepMatch ? line.slice(sepMatch.index + sepMatch[0].length).trim() : "";
        curMeal = { id: uid("dm_"), title: title, targetMealKey: guessMealKey(title), items: [] };
        meals.push(curMeal);
        if (rest) {
          rest.split(/,|;/).forEach(function (itemStr) {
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
    var diaryEmpty = document.getElementById("dietDiaryEmpty");
    var activeWrap = document.getElementById("dietActiveWrap");
    var cfgTag = document.getElementById("dietCfgTag");
    var clearBtn = document.getElementById("btnClearDiet");

    if (cfgTag) {
      cfgTag.textContent = plan ? ((plan.meals || []).length + " refeições") : "Sem plano";
      cfgTag.className = "tag " + (plan ? "green" : "");
    }
    if (clearBtn) clearBtn.hidden = !plan;
    if (diaryEmpty) diaryEmpty.hidden = !!plan;
    if (activeWrap) activeWrap.hidden = !plan;

    document.getElementById("dietTitle").textContent = (plan && plan.title) || "Plano Alimentar";
    document.getElementById("dietMeta").textContent = plan
      ? (plan.meals || []).length + " refeições organizadas • somente leitura"
      : "Baseado no plano configurado em Ajustes";

    if (!plan) return;

    var mealsEl = document.getElementById("dsub-meals");
    mealsEl.innerHTML = (plan.meals || []).length
      ? plan.meals.map(function (m) {
          return (
            '<article class="meal-card">' +
              '<div class="meal-head">' +
                "<h3>" + esc(m.title) + "</h3>" +
              "</div>" +
              '<div class="meal-list">' +
                m.items.map(function (it) { return '<div class="food-row"><span>' + esc(it) + "</span></div>"; }).join("") +
              "</div>" +
            "</article>"
          );
        }).join("")
      : '<div class="sub">Nenhuma refeição encontrada no plano.</div>';

    var suppsEl = document.getElementById("dsub-supps");
    if ((plan.supplements || []).length) {
      suppsEl.hidden = false;
      suppsEl.innerHTML =
        "<h3>Suplementos</h3><ul>" +
        plan.supplements.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") +
        "</ul>";
    } else {
      suppsEl.hidden = true;
      suppsEl.innerHTML = "";
    }

    var notesEl = document.getElementById("dsub-notes");
    if ((plan.notes || []).length) {
      notesEl.hidden = false;
      notesEl.innerHTML =
        "<h3>Orientações</h3><ul>" +
        plan.notes.map(function (n) { return "<li>" + esc(n) + "</li>"; }).join("") +
        "</ul>";
    } else {
      notesEl.hidden = true;
      notesEl.innerHTML = "";
    }
  }

  document.getElementById("btnParseDietText").addEventListener("click", function () {
    var txt = document.getElementById("dietPasteText").value.trim();
    if (!txt) {
      showToast("Cole o texto do plano alimentar primeiro.");
      return;
    }
    state.dietPlan = parseSimpleDietText(txt);
    saveState();
    renderDiet();
    showToast("Plano salvo! Já está visível no Diário.");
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
      showToast("Plano importado! Já está visível no Diário.");
    };
    r.readAsText(file);
    ev.target.value = "";
  });

  document.getElementById("btnClearDiet").addEventListener("click", function () {
    if (!confirm("Remover o plano alimentar salvo?")) return;
    state.dietPlan = null;
    saveState();
    renderDiet();
    showToast("Plano alimentar removido.");
  });

  /* ==========================================================================
     ABA EXERCÍCIOS — TREINOS, PASSOS & GOOGLE FIT REST API V1 (SYNC AUTOMÁTICO)
     ========================================================================== */
  var EX_TYPES = {
    musculacao: { label: "Musculação", ico: "🏋️", met: 5.5 },
    corrida: { label: "Corrida", ico: "🏃", met: 9.0 },
    caminhada: { label: "Caminhada", ico: "🚶", met: 3.8 },
    ciclismo: { label: "Ciclismo", ico: "🚴", met: 7.5 },
    natacao: { label: "Natação", ico: "🏊", met: 8.0 },
    outro: { label: "Cardio / Outro", ico: "⚡", met: 6.0 }
  };

  function loadGFitCfg() {
    try {
      var raw = localStorage.getItem(GFIT_CFG_KEY) || localStorage.getItem(GFIT_LEGACY_KEY);
      if (!raw) return { clientId: "", lastSync: 0, connected: false };
      var p = JSON.parse(raw);
      return {
        clientId: String((p && p.clientId) || "").trim(),
        lastSync: Number(p && p.lastSync) || 0,
        connected: !!(p && p.connected)
      };
    } catch (e) {
      return { clientId: "", lastSync: 0, connected: false };
    }
  }

  var gfitCfg = loadGFitCfg();
  var gfitAccessToken = "";
  var gfitTokenExpiresAt = 0;
  var gfitSyncing = false;

  function saveGFitCfg() {
    try {
      localStorage.setItem(GFIT_CFG_KEY, JSON.stringify(gfitCfg));
    } catch (e) {}
  }

  function fmtSyncClock(ts) {
    if (!ts) return "";
    var d = new Date(ts);
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }

  function renderGFitUI(msgText, msgKind) {
    var originHint = document.getElementById("gfitOriginHint");
    if (originHint) {
      var org = (window.location && window.location.origin && window.location.origin !== "null")
        ? window.location.origin
        : "https://seu-dominio";
      originHint.textContent = org;
    }

    var inp = document.getElementById("inGfitClientId");
    if (inp && document.activeElement !== inp) {
      inp.value = gfitCfg.clientId || "";
    }

    var tag = document.getElementById("gfitStatusTag");
    var btnConn = document.getElementById("btnGfitConnect");
    var btnSyncNow = document.getElementById("btnGfitSyncNow");
    var btnDisc = document.getElementById("btnGfitDisconnect");
    var msgEl = document.getElementById("gfitCfgMsg");

    var hasClient = !!(gfitCfg.clientId && gfitCfg.clientId.indexOf(".apps.googleusercontent.com") !== -1);
    var isConn = hasClient && gfitCfg.connected;

    if (tag) {
      if (gfitSyncing) {
        tag.textContent = "Sincronizando...";
        tag.className = "tag blue";
      } else if (isConn) {
        tag.textContent = gfitCfg.lastSync ? ("Conectado • " + fmtSyncClock(gfitCfg.lastSync)) : "Conectado";
        tag.className = "tag green";
      } else if (hasClient) {
        tag.textContent = "Pronto p/ conectar";
        tag.className = "tag blue";
      } else {
        tag.textContent = "Desconectado";
        tag.className = "tag";
      }
    }

    if (btnConn) {
      btnConn.textContent = isConn ? "🔗 Reconectar conta" : "🔗 Conectar Google Fit";
      btnConn.disabled = gfitSyncing;
    }
    if (btnSyncNow) {
      btnSyncNow.hidden = !hasClient;
      btnSyncNow.disabled = gfitSyncing;
      btnSyncNow.textContent = gfitSyncing ? "↻ Sincronizando..." : "↻ Sincronizar agora";
    }
    if (btnDisc) {
      btnDisc.hidden = !(hasClient || gfitCfg.connected);
      btnDisc.disabled = gfitSyncing;
    }

    if (msgEl) {
      msgEl.className = "ai-cfg-msg" + (msgKind === "ok" ? " ok" : msgKind === "err" ? " err" : "");
      if (msgText) {
        msgEl.textContent = msgText;
      } else if (isConn) {
        msgEl.textContent = "Sincronização automática ativa ao abrir Exercícios" +
          (gfitCfg.lastSync ? (" (última às " + fmtSyncClock(gfitCfg.lastSync) + ").") : ".");
      } else {
        msgEl.textContent = "Após conectar aqui, a aba Exercícios sincroniza passos e treinos do Google Fit automaticamente.";
      }
    }
  }

  function requestGFitToken(silent) {
    return new Promise(function (resolve, reject) {
      if (!gfitCfg.clientId || gfitCfg.clientId.indexOf(".apps.googleusercontent.com") === -1) {
        reject(new Error("Informe um OAuth 2.0 Client ID válido (.apps.googleusercontent.com) em Ajustes."));
        return;
      }
      if (gfitAccessToken && Date.now() < gfitTokenExpiresAt - 60000) {
        resolve(gfitAccessToken);
        return;
      }
      if (!window.google || !window.google.accounts || !window.google.accounts.oauth2) {
        reject(new Error("Serviço de login Google ainda carregando ou sem internet. Tente novamente em instantes."));
        return;
      }
      try {
        var client = window.google.accounts.oauth2.initTokenClient({
          client_id: gfitCfg.clientId,
          scope: GFIT_SCOPES,
          callback: function (resp) {
            if (!resp || resp.error || !resp.access_token) {
              var errCode = (resp && (resp.error_description || resp.error)) || "Autorização cancelada";
              reject(new Error(errCode));
              return;
            }
            gfitAccessToken = resp.access_token;
            gfitTokenExpiresAt = Date.now() + (Number(resp.expires_in) || 3500) * 1000;
            gfitCfg.connected = true;
            saveGFitCfg();
            resolve(gfitAccessToken);
          },
          error_callback: function (err) {
            reject(new Error((err && (err.message || err.type)) || "Popup OAuth fechado ou bloqueado pelo navegador."));
          }
        });
        client.requestAccessToken({ prompt: silent ? "" : "consent" });
      } catch (e) {
        reject(e);
      }
    });
  }

  // Códigos oficiais de activityType da Google Fit REST API
  var GFIT_IGNORED_TYPES = { 0: 1, 3: 1, 72: 1, 109: 1, 110: 1, 111: 1, 112: 1 };

  function mapGoogleFitActivity(actCode) {
    var c = Number(actCode);
    if (c === 8 || c === 56 || c === 57 || c === 58) return { key: "corrida", label: "Corrida" };
    if (c === 7 || c === 35 || c === 93 || c === 94 || c === 116) return { key: "caminhada", label: "Caminhada" };
    if (c === 1 || (c >= 14 && c <= 19)) return { key: "ciclismo", label: "Ciclismo" };
    if (c === 82 || c === 83 || c === 84) return { key: "natacao", label: "Natação" };
    if (c === 21 || c === 22 || c === 41 || c === 80 || c === 96 || c === 97 || c === 113 || c === 114) {
      return { key: "musculacao", label: "Musculação" };
    }
    return { key: "outro", label: "Atividade Física" };
  }

  function isoFromMillis(ms) {
    var d = new Date(Number(ms));
    if (isNaN(d.getTime())) return "";
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function sumFitDataset(dataset) {
    var total = 0;
    if (!dataset || !Array.isArray(dataset.point)) return 0;
    dataset.point.forEach(function (pt) {
      if (!Array.isArray(pt.value)) return;
      pt.value.forEach(function (v) {
        if (typeof v.intVal === "number") total += v.intVal;
        else if (typeof v.fpVal === "number") total += v.fpVal;
      });
    });
    return total;
  }

  async function gfitApiFetch(url, token, method, body) {
    var opts = {
      method: method || "GET",
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/json"
      }
    };
    if (body !== undefined) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    var res = await fetch(url, opts);
    var json = await res.json().catch(function () { return null; });
    if (res.status === 401) {
      gfitAccessToken = "";
      gfitTokenExpiresAt = 0;
    }
    if (!res.ok) {
      var detail = (json && json.error && json.error.message) || ("HTTP " + res.status);
      var err = new Error(detail);
      err.status = res.status;
      throw err;
    }
    return json || {};
  }

  function upsertFitWorkout(iso, rec) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
    if (!state.days[iso]) state.days[iso] = emptyDay();
    var d = ensureDayExercises(state.days[iso]);
    var idx = d.workouts.findIndex(function (w) { return w.googleFitId === rec.googleFitId; });
    if (idx >= 0) {
      rec.id = d.workouts[idx].id;
      d.workouts[idx] = rec;
    } else {
      d.workouts.unshift(rec);
    }
  }

  async function syncGoogleFit(silent) {
    if (gfitSyncing) return;
    gfitSyncing = true;
    var finalMsg = "";
    var finalKind = "";
    renderGFitUI(silent ? "" : "Conectando ao Google Fit...", "");
    try {
      var token = await requestGFitToken(!!silent);
      var now = new Date();
      var startMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 13, 0, 0, 0, 0);
      var endMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      var stepsDaysUpdated = 0;
      var workoutsSynced = 0;

      // 1) Passos diários dos últimos 14 dias (alinhados à meia-noite local)
      try {
        var stepsResp = await gfitApiFetch(
          GFIT_BASE + "/dataset:aggregate",
          token,
          "POST",
          {
            aggregateBy: [{ dataTypeName: "com.google.step_count.delta" }],
            bucketByTime: { durationMillis: 86400000 },
            startTimeMillis: startMidnight.getTime(),
            endTimeMillis: endMidnight.getTime()
          }
        );
        (stepsResp.bucket || []).forEach(function (b) {
          var iso = isoFromMillis(b.startTimeMillis);
          var stepsVal = 0;
          (b.dataset || []).forEach(function (ds) { stepsVal += sumFitDataset(ds); });
          if (/^\d{4}-\d{2}-\d{2}$/.test(iso) && stepsVal > 0) {
            if (!state.days[iso]) state.days[iso] = emptyDay();
            var d = ensureDayExercises(state.days[iso]);
            d.steps = Math.max(d.steps, Math.round(stepsVal));
            stepsDaysUpdated++;
          }
        });
      } catch (stepErr) {
        if (stepErr && stepErr.status === 401) throw stepErr;
      }

      // 2) Sessões de treino dos últimos 30 dias com calorias e distância por sessão
      var sessStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29, 0, 0, 0, 0);
      var seenSessionIds = {};

      try {
        var sessAgg = await gfitApiFetch(
          GFIT_BASE + "/dataset:aggregate",
          token,
          "POST",
          {
            aggregateBy: [
              { dataTypeName: "com.google.calories.expended" },
              { dataTypeName: "com.google.distance.delta" }
            ],
            bucketBySession: { minDurationMillis: 60000 },
            startTimeMillis: sessStart.getTime(),
            endTimeMillis: endMidnight.getTime()
          }
        );
        (sessAgg.bucket || []).forEach(function (b) {
          var sess = b.session;
          if (!sess) return;
          var actCode = Number(sess.activityType);
          if (GFIT_IGNORED_TYPES[actCode]) return;
          if (actCode === 4 && !String(sess.name || "").trim()) return;

          var sMs = Number(sess.startTimeMillis || b.startTimeMillis);
          var eMs = Number(sess.endTimeMillis || b.endTimeMillis);
          var iso = isoFromMillis(sMs);
          if (!iso) return;

          var mins = Math.max(1, Math.round((eMs - sMs) / 60000));
          if (mins > 1440) return;

          var mapped = mapGoogleFitActivity(actCode);
          var kcalSum = 0;
          var distMeters = 0;
          (b.dataset || []).forEach(function (ds) {
            var idLow = String(ds.dataSourceId || "").toLowerCase();
            if (idLow.indexOf("calories") !== -1) kcalSum += sumFitDataset(ds);
            else if (idLow.indexOf("distance") !== -1) distMeters += sumFitDataset(ds);
          });

          var gfitId = String(sess.id || ("gfit_" + sMs));
          seenSessionIds[gfitId] = true;
          upsertFitWorkout(iso, {
            id: uid("gfit_"),
            googleFitId: gfitId,
            type: mapped.key,
            name: String(sess.name || mapped.label).trim().slice(0, 72) || mapped.label,
            minutes: mins,
            kcal: kcalSum > 0 ? Math.round(kcalSum) : estimateWorkoutKcal(mapped.key, mins),
            km: distMeters > 0 ? Math.round((distMeters / 1000) * 10) / 10 : 0,
            source: "Google Fit"
          });
          workoutsSynced++;
        });
      } catch (aggErr) {
        if (aggErr && aggErr.status === 401) throw aggErr;
      }

      // 3) Complemento via /sessions para sessões que não vieram no aggregate
      try {
        var sessListUrl = GFIT_BASE + "/sessions?startTime=" + encodeURIComponent(sessStart.toISOString()) +
          "&endTime=" + encodeURIComponent(endMidnight.toISOString()) + "&includeDeleted=false";
        var sessList = await gfitApiFetch(sessListUrl, token, "GET");
        (sessList.session || []).forEach(function (sess) {
          var actCode = Number(sess.activityType);
          if (GFIT_IGNORED_TYPES[actCode]) return;
          if (actCode === 4 && !String(sess.name || "").trim()) return;

          var sMs = Number(sess.startTimeMillis);
          var eMs = Number(sess.endTimeMillis);
          var gfitId = String(sess.id || ("gfit_" + sMs));
          if (seenSessionIds[gfitId]) return;

          var iso = isoFromMillis(sMs);
          if (!iso) return;
          var mins = Math.max(1, Math.round((eMs - sMs) / 60000));
          if (mins < 1 || mins > 1440) return;

          var mapped = mapGoogleFitActivity(actCode);
          upsertFitWorkout(iso, {
            id: uid("gfit_"),
            googleFitId: gfitId,
            type: mapped.key,
            name: String(sess.name || mapped.label).trim().slice(0, 72) || mapped.label,
            minutes: mins,
            kcal: estimateWorkoutKcal(mapped.key, mins),
            km: 0,
            source: "Google Fit"
          });
          workoutsSynced++;
        });
      } catch (listErr) {
        if (listErr && listErr.status === 401) throw listErr;
      }

      gfitCfg.connected = true;
      gfitCfg.lastSync = Date.now();
      saveGFitCfg();
      saveState();
      finalMsg = "Sincronizado às " + fmtSyncClock(gfitCfg.lastSync) + ": " +
        stepsDaysUpdated + " dia(s) de passos e " + workoutsSynced + " treino(s).";
      finalKind = "ok";
      if (!silent || stepsDaysUpdated > 0 || workoutsSynced > 0) {
        showToast("Google Fit sincronizado (" + workoutsSynced + " treino(s), " + stepsDaysUpdated + " dia(s) de passos).");
      }
    } catch (err) {
      var errMsg = (err && err.message) ? err.message : String(err);
      if (!silent) {
        finalMsg = "Erro Google Fit: " + errMsg;
        finalKind = "err";
        showToast("Google Fit: " + errMsg);
      }
    } finally {
      gfitSyncing = false;
      if (state.activeTab === "exercises") renderExercises();
      renderGFitUI(finalMsg, finalKind);
    }
  }

  function maybeAutoSyncGoogleFit() {
    if (!gfitCfg.connected || !gfitCfg.clientId || gfitSyncing) return;
    if (Date.now() - (gfitCfg.lastSync || 0) < 5 * 60 * 1000) return;
    syncGoogleFit(true);
  }

  function ensureDayExercises(day) {
    if (!day) return emptyDay();
    if (!Array.isArray(day.workouts)) day.workouts = [];
    if (typeof day.steps !== "number" || isNaN(day.steps)) day.steps = 0;
    return day;
  }

  function estimateWorkoutKcal(type, minutes) {
    var meta = EX_TYPES[type] || EX_TYPES.outro;
    var weight = (state.profile && Number(state.profile.weight)) || 74;
    return Math.max(10, Math.round((meta.met * 3.5 * weight / 200) * Math.max(1, minutes)));
  }

  function renderExercises() {
    var day = ensureDayExercises(curDay());
    document.getElementById("lblDate").textContent = fmtDate(state.selectedDate);

    var dayKcal = day.workouts.reduce(function (s, w) { return s + (Number(w.kcal) || 0); }, 0);
    var dayMin = day.workouts.reduce(function (s, w) { return s + (Number(w.minutes) || 0); }, 0);
    document.getElementById("exKcalToday").textContent = Math.round(dayKcal) + " kcal";
    document.getElementById("exSummaryToday").textContent =
      Math.round(dayMin) + " min ativos • " + day.workouts.length +
      (day.workouts.length === 1 ? " treino no dia" : " treinos no dia");

    var t = todayISO();
    var wkCount = 0, wkMin = 0, wkKcal = 0;
    for (var i = 0; i < 7; i++) {
      var dObj = state.days[shiftISO(t, -i)];
      if (dObj && Array.isArray(dObj.workouts)) {
        dObj.workouts.forEach(function (w) {
          wkCount++;
          wkMin += Number(w.minutes) || 0;
          wkKcal += Number(w.kcal) || 0;
        });
      }
    }
    document.getElementById("exWeekCount").textContent = String(wkCount);
    document.getElementById("exWeekMin").textContent = Math.round(wkMin) + " min";
    document.getElementById("exWeekKcal").textContent = Math.round(wkKcal) + " kcal";

    var stepsGoal = (state.targets && Number(state.targets.steps)) || 8000;
    var sPct = setBar("barSteps", day.steps, stepsGoal);
    document.getElementById("exStepsToday").textContent = day.steps.toLocaleString("pt-BR") + " passos";
    document.getElementById("exStepsMetaLbl").textContent = "Meta: " + stepsGoal.toLocaleString("pt-BR") + " passos (" + sPct + "%)";

    var todayEl = document.getElementById("exTodayList");
    todayEl.innerHTML = day.workouts.length
      ? day.workouts.map(function (w) {
          var meta = EX_TYPES[w.type] || EX_TYPES.outro;
          var parts = [Math.round(w.minutes || 0) + " min"];
          if (w.km > 0) parts.push(Number(w.km).toFixed(1).replace(".", ",") + " km");
          if (w.source) parts.push(w.source);
          return (
            '<div class="ex-row">' +
              '<div class="ex-row-left">' +
                '<span class="ex-ico">' + meta.ico + "</span>" +
                '<div class="ex-meta">' +
                  "<b>" + esc(w.name || meta.label) + "</b>" +
                  "<small>" + esc(parts.join(" • ")) + "</small>" +
                "</div>" +
              "</div>" +
              '<div class="ex-row-right">' +
                '<span class="ex-kcal-badge">-' + Math.round(w.kcal || 0) + " kcal</span>" +
                '<button type="button" class="btn sm danger" data-del-ex="' + esc(w.id) + '" data-del-ex-date="' + esc(state.selectedDate) + '" aria-label="Remover treino">✕</button>' +
              "</div>" +
            "</div>"
          );
        }).join("")
      : '<div class="sub">Nenhum treino registrado em ' + esc(fmtDate(state.selectedDate)) + '. Use "+ Registrar Treino" no topo ou conecte o Google Fit em Ajustes.</div>';

    var allWorkouts = [];
    Object.keys(state.days || {}).sort().reverse().forEach(function (iso) {
      var list = (state.days[iso] && Array.isArray(state.days[iso].workouts)) ? state.days[iso].workouts : [];
      list.forEach(function (w) {
        allWorkouts.push({ iso: iso, w: w });
      });
    });
    document.getElementById("exHistCount").textContent = allWorkouts.length + (allWorkouts.length === 1 ? " registro" : " registros");
    var histEl = document.getElementById("exHistoryList");
    histEl.innerHTML = allWorkouts.length
      ? allWorkouts.slice(0, 15).map(function (entry) {
          var w = entry.w;
          var meta = EX_TYPES[w.type] || EX_TYPES.outro;
          var subParts = [fmtDate(entry.iso), Math.round(w.minutes || 0) + " min"];
          if (w.km > 0) subParts.push(Number(w.km).toFixed(1).replace(".", ",") + " km");
          if (w.source) subParts.push(w.source);
          return (
            '<div class="ex-row">' +
              '<div class="ex-row-left">' +
                '<span class="ex-ico">' + meta.ico + "</span>" +
                '<div class="ex-meta">' +
                  "<b>" + esc(w.name || meta.label) + "</b>" +
                  "<small>" + esc(subParts.join(" • ")) + "</small>" +
                "</div>" +
              "</div>" +
              '<div class="ex-row-right">' +
                '<span class="ex-kcal-badge">-' + Math.round(w.kcal || 0) + " kcal</span>" +
                '<button type="button" class="btn sm danger" data-del-ex="' + esc(w.id) + '" data-del-ex-date="' + esc(entry.iso) + '" aria-label="Remover treino">✕</button>' +
              "</div>" +
            "</div>"
          );
        }).join("")
      : '<div class="sub">Seu histórico de exercícios aparecerá aqui.</div>';
  }

  document.getElementById("stepsQuickBtns").addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-steps]");
    if (!btn) return;
    var day = ensureDayExercises(curDay());
    day.steps = Math.max(0, day.steps + Number(btn.dataset.steps));
    saveState();
    renderExercises();
  });

  document.getElementById("btnSetStepsManual").addEventListener("click", function () {
    var day = ensureDayExercises(curDay());
    var ans = window.prompt("Informe o total de passos de " + fmtDate(state.selectedDate) + ":", String(day.steps || 0));
    if (ans === null) return;
    var val = parseInt(String(ans).replace(/\D/g, ""), 10);
    if (isNaN(val)) return;
    day.steps = Math.max(0, val);
    saveState();
    renderExercises();
    showToast("Passos atualizados!");
  });

  function handleDeleteWorkoutClick(ev) {
    var btn = ev.target.closest("[data-del-ex]");
    if (!btn) return;
    var iso = btn.dataset.delExDate;
    var id = btn.dataset.delEx;
    if (!state.days[iso] || !Array.isArray(state.days[iso].workouts)) return;
    state.days[iso].workouts = state.days[iso].workouts.filter(function (w) { return w.id !== id; });
    saveState();
    renderExercises();
    showToast("Treino removido.");
  }
  document.getElementById("exTodayList").addEventListener("click", handleDeleteWorkoutClick);
  document.getElementById("exHistoryList").addEventListener("click", handleDeleteWorkoutClick);

  document.getElementById("formGFitCfg").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var cid = document.getElementById("inGfitClientId").value.trim();
    if (!cid || cid.indexOf(".apps.googleusercontent.com") === -1) {
      renderGFitUI("Cole um OAuth 2.0 Client ID válido terminado em .apps.googleusercontent.com.", "err");
      showToast("Client ID inválido.");
      return;
    }
    gfitCfg.clientId = cid;
    saveGFitCfg();
    syncGoogleFit(false);
  });

  document.getElementById("btnGfitSyncNow").addEventListener("click", function () {
    syncGoogleFit(false);
  });

  document.getElementById("btnGfitDisconnect").addEventListener("click", function () {
    if (gfitAccessToken && window.google && window.google.accounts && window.google.accounts.oauth2) {
      try { window.google.accounts.oauth2.revoke(gfitAccessToken, function () {}); } catch (e) {}
    }
    gfitAccessToken = "";
    gfitTokenExpiresAt = 0;
    gfitCfg = { clientId: "", lastSync: 0, connected: false };
    saveGFitCfg();
    try { localStorage.removeItem(GFIT_LEGACY_KEY); } catch (e) {}
    renderGFitUI("Conta Google Fit desconectada.", "");
    showToast("Google Fit desconectado.");
  });

  /* Modal Registrar Exercício */
  var mdWorkout = document.getElementById("mdWorkout");

  function setWorkoutType(t) {
    var valid = EX_TYPES[t] ? t : "musculacao";
    document.getElementById("inWorkoutType").value = valid;
    document.querySelectorAll("#exTypeBtns [data-ex-type]").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.exType === valid));
    });
  }

  function openWorkoutModal() {
    mdWorkout.hidden = false;
  }

  function closeWorkoutModal() {
    mdWorkout.hidden = true;
  }

  document.getElementById("btnAddWorkoutTop").addEventListener("click", openWorkoutModal);
  document.getElementById("btnCloseWorkout").addEventListener("click", closeWorkoutModal);
  mdWorkout.addEventListener("click", function (ev) { if (ev.target === mdWorkout) closeWorkoutModal(); });
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && !mdWorkout.hidden) closeWorkoutModal(); });

  document.getElementById("exTypeBtns").addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-ex-type]");
    if (b) setWorkoutType(b.dataset.exType);
  });

  document.getElementById("wtab-manual").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var type = document.getElementById("inWorkoutType").value || "musculacao";
    var mins = Math.max(1, Number(document.getElementById("inWorkoutMin").value) || 30);
    var rawKcal = document.getElementById("inWorkoutKcal").value.trim();
    var kcal = rawKcal !== "" ? Math.max(0, Math.round(Number(rawKcal) || 0)) : estimateWorkoutKcal(type, mins);
    var km = Math.max(0, Number(document.getElementById("inWorkoutKm").value) || 0);
    var stepsAdd = Math.max(0, parseInt(document.getElementById("inWorkoutSteps").value, 10) || 0);
    var name = document.getElementById("inWorkoutName").value.trim() || (EX_TYPES[type] ? EX_TYPES[type].label : "Treino");

    var day = ensureDayExercises(curDay());
    day.workouts.unshift({
      id: uid("ex_"),
      type: type,
      name: name,
      minutes: mins,
      kcal: kcal,
      km: km,
      source: "Manual"
    });
    if (stepsAdd > 0) day.steps += stepsAdd;
    saveState();
    ev.target.reset();
    document.getElementById("inWorkoutMin").value = "45";
    setWorkoutType("musculacao");
    closeWorkoutModal();
    renderExercises();
    showToast("Treino registrado (-" + kcal + " kcal)!");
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
    renderGFitUI();
    renderDiet();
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
  var DEFAULT_GEMINI_MODEL = "gemini-3.1-flash-lite";
  var GEMINI_FALLBACK_MODELS = [
    "gemini-3.1-flash-lite",
    "gemini-3.5-flash-lite",
    "gemini-3-flash-preview",
    "gemini-3.8-flash"
  ];
  var lastGeminiModelUsed = DEFAULT_GEMINI_MODEL;

  function isRetiredGeminiModel(m) {
    var s = String(m || "").trim().toLowerCase().replace(/^models\//, "");
    return !s || /^gemini-[12]\./.test(s);
  }

  var geminiCfg = { apiKey: "", model: DEFAULT_GEMINI_MODEL };
  try {
    var savedAi = JSON.parse(localStorage.getItem(GEMINI_CFG_KEY) || "null");
    if (savedAi && typeof savedAi === "object") {
      geminiCfg.apiKey = String(savedAi.apiKey || "").trim();
      var savedModel = String(savedAi.model || "").trim().replace(/^models\//, "");
      if (isRetiredGeminiModel(savedModel)) {
        geminiCfg.model = DEFAULT_GEMINI_MODEL;
        try { localStorage.setItem(GEMINI_CFG_KEY, JSON.stringify(geminiCfg)); } catch (e2) {}
      } else {
        geminiCfg.model = savedModel;
      }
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
    if (modSel) {
      var targetModel = geminiCfg.model || DEFAULT_GEMINI_MODEL;
      var hasOpt = Array.prototype.some.call(modSel.options, function (o) { return o.value === targetModel; });
      if (!hasOpt && targetModel) {
        var extraOpt = document.createElement("option");
        extraOpt.value = targetModel;
        extraOpt.textContent = targetModel + " (Detectado automaticamente)";
        modSel.appendChild(extraOpt);
      }
      modSel.value = targetModel;
    }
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
      var m = clean.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
      if (m) return JSON.parse(m[0]);
      throw new Error("Não foi possível interpretar a resposta da IA.");
    }
  }

  function extractItemsFromParsed(parsed) {
    if (!parsed) return [];
    if (Array.isArray(parsed)) {
      if (parsed.length === 1 && parsed[0] && Array.isArray(parsed[0].items)) {
        return parsed[0].items;
      }
      return parsed;
    }
    if (Array.isArray(parsed.items)) return parsed.items;
    return [];
  }

  function isRetryableGeminiError(status, msg) {
    if (status === 404 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
      return true;
    }
    return /no longer available|not found|deprecated|not supported|unavailable|overloaded|high demand|resource exhausted|deadline/i.test(String(msg || ""));
  }

  function isDeprecatedGeminiError(status, msg) {
    return status === 404 || /no longer available|not found|deprecated|not supported/i.test(String(msg || ""));
  }

  async function discoverActiveGeminiModels(apiKey) {
    try {
      var res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?key=" + encodeURIComponent(apiKey));
      if (!res.ok) return [];
      var data = await res.json().catch(function () { return null; });
      var list = (data && Array.isArray(data.models)) ? data.models : [];
      var candidates = [];
      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        var methods = Array.isArray(m && m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
        if (methods.indexOf("generateContent") === -1) continue;
        var id = String((m && m.name) || "").replace(/^models\//, "").trim();
        if (!id || !/^gemini-/i.test(id)) continue;
        if (/tts|image|audio|embedding|transcribe|robotics|computer-use|nano-banana|latest$/i.test(id)) continue;
        if (/^gemini-[12]\./i.test(id)) continue;
        if (/flash/i.test(id)) candidates.push(id);
      }
      candidates.sort(function (a, b) {
        var aLite = /lite/i.test(a) ? 0 : 1;
        var bLite = /lite/i.test(b) ? 0 : 1;
        if (aLite !== bLite) return aLite - bLite;
        return b.localeCompare(a, undefined, { numeric: true });
      });
      return candidates.slice(0, 3);
    } catch (e) {
      return [];
    }
  }

  async function callGeminiNutrition(parts, isPhoto) {
    if (!geminiCfg.apiKey || geminiCfg.apiKey.length < 10) {
      throw new Error("Configure sua chave da API Gemini na aba Ajustes.");
    }
    var prompt = isPhoto
      ? "Você é um nutricionista brasileiro especialista em porções reais (Tabela TACO). Analise a foto do prato (e eventual observação do usuário), identifique CADA alimento visível e estime porção em gramas (ou ml), calorias (kcal), proteína (g), carboidratos (g) e gorduras (g). Responda APENAS um JSON válido neste formato exato: {\"items\":[{\"name\":\"Nome em português\",\"grams\":120,\"kcal\":180,\"protein\":25.0,\"carbs\":10.0,\"fat\":4.5}]}. Use números positivos realistas e nomes claros em português."
      : "Você é um nutricionista brasileiro especialista em Tabela TACO. Analise o texto com o que o usuário comeu, separe CADA alimento com a quantidade mencionada (ou porção padrão brasileira se omitida) e estime gramas (ou ml), calorias (kcal), proteína (g), carboidratos (g) e gorduras (g). Responda APENAS um JSON válido neste formato exato: {\"items\":[{\"name\":\"Nome em português\",\"grams\":100,\"kcal\":150,\"protein\":10.0,\"carbs\":20.0,\"fat\":5.0}]}.";

    var primaryModel = isRetiredGeminiModel(geminiCfg.model) ? DEFAULT_GEMINI_MODEL : geminiCfg.model;
    var modelsToTry = [primaryModel];
    for (var f = 0; f < GEMINI_FALLBACK_MODELS.length; f++) {
      if (modelsToTry.indexOf(GEMINI_FALLBACK_MODELS[f]) === -1) {
        modelsToTry.push(GEMINI_FALLBACK_MODELS[f]);
      }
    }

    var payloadBody = JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }].concat(parts) }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: "application/json",
        responseSchema: {
          type: "OBJECT",
          properties: {
            items: {
              type: "ARRAY",
              items: {
                type: "OBJECT",
                properties: {
                  name: { type: "STRING" },
                  grams: { type: "NUMBER" },
                  kcal: { type: "NUMBER" },
                  protein: { type: "NUMBER" },
                  carbs: { type: "NUMBER" },
                  fat: { type: "NUMBER" }
                },
                required: ["name", "grams", "kcal", "protein", "carbs", "fat"]
              }
            }
          },
          required: ["items"]
        }
      }
    });

    var timeoutMs = isPhoto ? 28000 : 15000;
    var lastErr = null;
    var primaryWasDeprecated = false;
    var discoveredTried = false;

    for (var i = 0; i < modelsToTry.length; i++) {
      var model = modelsToTry[i];
      var url = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent?key=" + encodeURIComponent(geminiCfg.apiKey);
      var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs) : null;
      var res = null;
      try {
        res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: payloadBody,
          signal: ctrl ? ctrl.signal : undefined
        });
      } catch (fetchErr) {
        if (timer) clearTimeout(timer);
        var isTimeout = fetchErr && fetchErr.name === "AbortError";
        lastErr = new Error(isTimeout ? ("Tempo limite excedido no modelo " + model + ".") : (fetchErr && fetchErr.message ? fetchErr.message : String(fetchErr)));
        if (isTimeout && i + 1 < modelsToTry.length) continue;
        throw lastErr;
      }
      if (timer) clearTimeout(timer);

      var json = await res.json().catch(function () { return null; });
      if (!res.ok) {
        var apiMsg = (json && json.error && json.error.message) ? json.error.message : ("HTTP " + res.status);
        lastErr = new Error(apiMsg);
        if (i === 0 && isDeprecatedGeminiError(res.status, apiMsg)) primaryWasDeprecated = true;
        if (isRetryableGeminiError(res.status, apiMsg)) {
          if (i + 1 === modelsToTry.length && !discoveredTried) {
            discoveredTried = true;
            var extraModels = await discoverActiveGeminiModels(geminiCfg.apiKey);
            for (var d = 0; d < extraModels.length; d++) {
              if (modelsToTry.indexOf(extraModels[d]) === -1) modelsToTry.push(extraModels[d]);
            }
          }
          if (i + 1 < modelsToTry.length) continue;
        }
        throw lastErr;
      }

      var textOut = json && json.candidates && json.candidates[0] &&
        json.candidates[0].content && json.candidates[0].content.parts &&
        json.candidates[0].content.parts.map(function (p) { return p.text || ""; }).join("");

      if (!textOut) throw new Error("A IA não retornou itens para esta entrada.");
      var parsed = extractJsonFromText(textOut);
      var rawItems = extractItemsFromParsed(parsed);
      if (!rawItems.length) throw new Error("Nenhum alimento foi identificado.");

      lastGeminiModelUsed = model;
      if (primaryWasDeprecated || isRetiredGeminiModel(geminiCfg.model)) {
        geminiCfg.model = model;
        saveGeminiCfg();
        renderGeminiCfgUI();
      }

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
    var m = document.getElementById("selGeminiModel").value || DEFAULT_GEMINI_MODEL;
    if (!k || k.length < 10) {
      renderGeminiCfgUI("Informe uma chave válida da API Gemini (começa com AIza... ou AQ....).", "err");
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
    var m = document.getElementById("selGeminiModel").value || DEFAULT_GEMINI_MODEL;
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
      renderGeminiCfgUI("✓ Conectado (" + lastGeminiModelUsed + ")! Teste: " + items[0].name + " (" + items[0].kcal + " kcal).", "ok");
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
      saveState(null, true);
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
      saveState(null, true);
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

  /* ==========================================================================
     SINCRONIZAÇÃO GOOGLE SHEETS (PADRÃO FINANCEIRO / TRABALHO)
     ========================================================================== */
  var syncBusy = false;
  var syncDirty = false;
  var syncTimer = null;
  var syncStatusKind = "";

  function readSyncUrl() {
    try { return (localStorage.getItem(SAUDE_SYNC_URL_KEY) || "").trim(); } catch (e) { return ""; }
  }
  function saveSyncUrl(u) {
    try {
      if (u) localStorage.setItem(SAUDE_SYNC_URL_KEY, u);
      else localStorage.removeItem(SAUDE_SYNC_URL_KEY);
    } catch (e) {}
  }
  function readSyncToken() {
    try { return (localStorage.getItem(SAUDE_SYNC_TOKEN_KEY) || "").trim(); } catch (e) { return ""; }
  }
  function saveSyncToken(tk) {
    try {
      if (tk) localStorage.setItem(SAUDE_SYNC_TOKEN_KEY, tk);
      else localStorage.removeItem(SAUDE_SYNC_TOKEN_KEY);
    } catch (e) {}
  }
  function readLastSync() {
    try { return Number(localStorage.getItem(SAUDE_SYNC_LAST_KEY) || "0") || 0; } catch (e) { return 0; }
  }
  function saveLastSync(ts) {
    try {
      if (ts) localStorage.setItem(SAUDE_SYNC_LAST_KEY, String(ts));
      else localStorage.removeItem(SAUDE_SYNC_LAST_KEY);
    } catch (e) {}
  }

  function genSecureToken() {
    var chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
    var out = "";
    try {
      var bytes = new Uint8Array(24);
      crypto.getRandomValues(bytes);
      for (var i = 0; i < bytes.length; i++) out += chars[bytes[i] % chars.length];
      return out;
    } catch (e) {
      for (var j = 0; j < 24; j++) out += chars[Math.floor(Math.random() * chars.length)];
      return out;
    }
  }

  function validateSyncConfig(url, token) {
    if (!url || url.indexOf("https://") !== 0) {
      return "Informe uma URL válida começando com https:// (Web App do Apps Script).";
    }
    if (url.indexOf("script.google.com") === -1) {
      return "A URL deve ser do Google Apps Script (https://script.google.com/macros/s/.../exec).";
    }
    if (!token || token.length < 8) {
      return "Informe um token de segurança com pelo menos 8 caracteres (igual ao SECRET_TOKEN do Code.gs).";
    }
    return "";
  }

  function setSyncUI(kind, label, detail) {
    syncStatusKind = kind || "";
    var btn = document.getElementById("btnSync");
    var lbl = document.getElementById("syncLbl");
    var st = document.getElementById("syStat");
    if (btn) btn.className = "sync-btn" + (kind ? (" " + kind) : "");
    if (lbl && label) lbl.textContent = label;
    if (st && detail) {
      st.textContent = detail;
      st.className = "sy-stat" + (kind === "ok" ? " ok" : kind === "err" ? " err" : "");
    }
  }

  function refreshSyncBadge() {
    var url = readSyncUrl();
    var tk = readSyncToken();
    var last = readLastSync();
    if (!url || !tk) {
      setSyncUI("", "Conectar Sheets", "Nenhuma planilha conectada neste aparelho.");
      return;
    }
    if (last) {
      var hm = new Date(last).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
      setSyncUI("ok", "Sincronizado • " + hm, "Planilha de Saúde conectada. Última sincronização às " + hm + ".");
    } else {
      setSyncUI("ok", "Sheets conectado", "Planilha conectada. Clique em Salvar e Sincronizar para testar.");
    }
  }

  function normalizeSyncDateISO(val) {
    if (val instanceof Date && !isNaN(val.getTime())) {
      return val.getFullYear() + "-" + String(val.getMonth() + 1).padStart(2, "0") + "-" + String(val.getDate()).padStart(2, "0");
    }
    var s = String(val == null ? "" : val).trim();
    var isoM = s.match(/^(\d{4}-\d{2}-\d{2})/);
    if (isoM) return isoM[1];
    var brM = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (brM) return brM[3] + "-" + brM[2] + "-" + brM[1];
    var dt = new Date(s);
    if (!isNaN(dt.getTime())) {
      return dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0");
    }
    return "";
  }

  function buildSaudeAppsScriptCode(token) {
    var tk = (token && token.trim()) ? token.trim() : "TROQUE_ESTE_TOKEN_SECRETO";
    return [
      "// ============================================================================",
      "// CONTROLE VIDA — BANCO DE DADOS SAÚDE (Google Sheets + Apps Script Web App)",
      "// ============================================================================",
      'const SECRET_TOKEN = "' + tk.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '";',
      "",
      "const SHEETS_SCHEMA = [",
      '  { name: "SAUDE_Config", headers: ["chave", "valor", "atualizado_em"], widths: [220, 320, 180] },',
      '  { name: "SAUDE_Diario_Resumo", headers: ["data", "agua_ml", "passos", "kcal_consumidas", "kcal_queimadas", "meta_kcal", "meta_agua_ml", "meta_passos"], widths: [115, 100, 100, 130, 130, 100, 115, 110] },',
      '  { name: "SAUDE_Refeicoes", headers: ["data", "refeicao", "item_id", "alimento", "gramas", "kcal", "proteina_g", "carbo_g", "gordura_g"], widths: [115, 95, 135, 280, 90, 90, 100, 95, 100] },',
      '  { name: "SAUDE_Exercicios", headers: ["data", "treino_id", "modalidade", "nome", "duracao_min", "kcal", "distancia_km", "origem", "google_fit_id"], widths: [115, 135, 115, 240, 105, 90, 110, 110, 180] },',
      '  { name: "SAUDE_Peso", headers: ["data", "peso_kg", "imc"], widths: [120, 105, 95] },',
      '  { name: "SAUDE_Plano_Alimentar", headers: ["secao", "ordem", "titulo", "conteudo"], widths: [115, 75, 220, 520] }',
      "];",
      "",
      "function setupDatabase() {",
      "  const ss = SpreadsheetApp.getActiveSpreadsheet();",
      "  SHEETS_SCHEMA.forEach(function (cfg) {",
      "    let sh = ss.getSheetByName(cfg.name);",
      "    if (!sh) sh = ss.insertSheet(cfg.name);",
      "    const headerRange = sh.getRange(1, 1, 1, cfg.headers.length);",
      "    const existing = headerRange.getValues()[0];",
      "    if (cfg.headers.some(function (h, i) { return existing[i] !== h; })) {",
      "      headerRange.setValues([cfg.headers]);",
      "      headerRange.setFontWeight(\"bold\").setBackground(\"#122B22\").setFontColor(\"#FFFFFF\").setHorizontalAlignment(\"left\");",
      "      sh.setFrozenRows(1);",
      "      cfg.widths.forEach(function (w, idx) { sh.setColumnWidth(idx + 1, w); });",
      "    }",
      "  });",
      '  ["Página1", "Sheet1"].forEach(function (defName) {',
      "    const def = ss.getSheetByName(defName);",
      "    if (def && ss.getSheets().length > 1 && def.getLastRow() === 0) ss.deleteSheet(def);",
      "  });",
      "  return ss;",
      "}",
      "",
      "function isAuthorized(token) {",
      '  const expected = String(SECRET_TOKEN || "").trim();',
      '  const provided = String(token || "").trim();',
      '  if (!expected || expected === "TROQUE_ESTE_TOKEN_SECRETO" || expected.length < 8) return false;',
      "  if (provided.length !== expected.length) return false;",
      "  let diff = 0;",
      "  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i);",
      "  return diff === 0;",
      "}",
      "",
      "function jsonOut(obj) {",
      "  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);",
      "}",
      "",
      "function sanitizeCellText(val) {",
      '  const s = String(val == null ? "" : val).replace(/[\\u0000-\\u001F\\u007F]/g, "").trim();',
      '  if (/^[=+\\-@]/.test(s)) return "\'" + s;',
      "  return s;",
      "}",
      "",
      "function cleanCellText(val) {",
      '  return String(val == null ? "" : val).replace(/^\'/, "").trim();',
      "}",
      "",
      "function formatDateCell(val) {",
      "  if (val instanceof Date && !isNaN(val.getTime())) {",
      '    return Utilities.formatDate(val, Session.getScriptTimeZone() || "America/Sao_Paulo", "yyyy-MM-dd");',
      "  }",
      '  return String(val == null ? "" : val).trim();',
      "}",
      "",
      "function readSheetObjects(ss, sheetName) {",
      "  const sh = ss.getSheetByName(sheetName);",
      "  if (!sh || sh.getLastRow() < 2) return [];",
      "  const values = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues();",
      "  const headers = values[0].map(function (h) { return String(h).trim(); });",
      "  const rows = [];",
      "  for (let r = 1; r < values.length; r++) {",
      "    const rowArr = values[r];",
      '    if (!rowArr.some(function (c) { return c !== "" && c !== null && c !== undefined; })) continue;',
      "    const obj = {};",
      "    headers.forEach(function (h, c) {",
      '      const v = rowArr[c];',
      '      obj[h] = h === "data" ? formatDateCell(v) : (typeof v === "string" ? cleanCellText(v) : v);',
      "    });",
      "    rows.push(obj);",
      "  }",
      "  return rows;",
      "}",
      "",
      "function replaceTable(ss, sheetName, rows, formatFn) {",
      "  const sh = ss.getSheetByName(sheetName);",
      "  if (!sh) return;",
      "  const cols = sh.getLastColumn();",
      "  const prevRows = sh.getLastRow();",
      "  if (prevRows > 1) sh.getRange(2, 1, prevRows - 1, cols).clearContent();",
      "  if (rows.length > 0) {",
      "    sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);",
      '    if (typeof formatFn === "function") formatFn(sh, rows.length);',
      "  }",
      "}",
      "",
      "function doGet(e) {",
      "  try {",
      '    const token = e && e.parameter ? e.parameter.token : "";',
      '    if (!isAuthorized(token)) return jsonOut({ status: "error", message: "Token inválido ou não autorizado." });',
      "    const ss = setupDatabase();",
      '    const configRows = readSheetObjects(ss, "SAUDE_Config");',
      "    const config = {};",
      "    configRows.forEach(function (row) {",
      "      if (!row.chave) return;",
      "      const rawVal = row.valor;",
      '      try { config[row.chave] = typeof rawVal === "string" && /^[\\{\\[]/.test(rawVal.trim()) ? JSON.parse(rawVal) : rawVal; }',
      "      catch (_) { config[row.chave] = rawVal; }",
      "    });",
      "    return jsonOut({",
      '      status: "success", version: 1, serverTime: Date.now(), config: config,',
      '      diario: readSheetObjects(ss, "SAUDE_Diario_Resumo"),',
      '      refeicoes: readSheetObjects(ss, "SAUDE_Refeicoes"),',
      '      exercicios: readSheetObjects(ss, "SAUDE_Exercicios"),',
      '      peso: readSheetObjects(ss, "SAUDE_Peso"),',
      '      plano: readSheetObjects(ss, "SAUDE_Plano_Alimentar")',
      "    });",
      "  } catch (err) {",
      '    return jsonOut({ status: "error", message: String(err && err.message ? err.message : err) });',
      "  }",
      "}",
      "",
      "function doPost(e) {",
      "  const lock = LockService.getScriptLock();",
      '  if (!lock.tryLock(15000)) return jsonOut({ status: "error", message: "Outro salvamento em andamento." });',
      "  try {",
      '    const raw = (e && e.postData && e.postData.contents) || "{}";',
      '    if (raw.length > 500000) return jsonOut({ status: "error", message: "Payload excede 500 KB." });',
      "    const body = JSON.parse(raw);",
      '    if (!isAuthorized(body.token)) return jsonOut({ status: "error", message: "Token inválido ou não autorizado." });',
      "    const ss = setupDatabase();",
      "    const nowIso = new Date().toISOString();",
      '    if (body.action === "sync_all") {',
      '      const cfgObj = body.config && typeof body.config === "object" ? body.config : {};',
      "      const cfgRows = Object.keys(cfgObj).map(function (k) {",
      '        const v = cfgObj[k];',
      '        return [sanitizeCellText(k), sanitizeCellText((v && typeof v === "object") ? JSON.stringify(v) : String(v == null ? "" : v)), nowIso];',
      "      });",
      '      replaceTable(ss, "SAUDE_Config", cfgRows, function (sh, n) { sh.getRange(2, 1, n, 2).setNumberFormat("@"); });',
      "      const diarioRows = (Array.isArray(body.diario) ? body.diario : []).map(function (d) {",
      '        return [String(d.data || ""), Number(d.agua_ml) || 0, Number(d.passos) || 0, Math.round(Number(d.kcal_consumidas) || 0), Math.round(Number(d.kcal_queimadas) || 0), Math.round(Number(d.meta_kcal) || 0), Math.round(Number(d.meta_agua_ml) || 0), Math.round(Number(d.meta_passos) || 0)];',
      "      });",
      '      replaceTable(ss, "SAUDE_Diario_Resumo", diarioRows, function (sh, n) { sh.getRange(2, 1, n, 1).setNumberFormat("yyyy-mm-dd"); sh.getRange(2, 2, n, 7).setNumberFormat("#,##0"); });',
      "      const refRows = (Array.isArray(body.refeicoes) ? body.refeicoes : []).map(function (r) {",
      '        return [String(r.data || ""), sanitizeCellText(r.refeicao), sanitizeCellText(r.item_id), sanitizeCellText(r.alimento), Math.round(Number(r.gramas) || 0), Math.round(Number(r.kcal) || 0), Number(r.proteina_g) || 0, Number(r.carbo_g) || 0, Number(r.gordura_g) || 0];',
      "      });",
      '      replaceTable(ss, "SAUDE_Refeicoes", refRows, function (sh, n) { sh.getRange(2, 1, n, 1).setNumberFormat("yyyy-mm-dd"); sh.getRange(2, 3, n, 1).setNumberFormat("@"); sh.getRange(2, 5, n, 2).setNumberFormat("0"); sh.getRange(2, 7, n, 3).setNumberFormat("0.0"); });',
      "      const exRows = (Array.isArray(body.exercicios) ? body.exercicios : []).map(function (w) {",
      '        return [String(w.data || ""), sanitizeCellText(w.treino_id), sanitizeCellText(w.modalidade), sanitizeCellText(w.nome), Math.round(Number(w.duracao_min) || 0), Math.round(Number(w.kcal) || 0), Number(w.distancia_km) || 0, sanitizeCellText(w.origem || "Manual"), sanitizeCellText(w.google_fit_id || "")];',
      "      });",
      '      replaceTable(ss, "SAUDE_Exercicios", exRows, function (sh, n) { sh.getRange(2, 1, n, 1).setNumberFormat("yyyy-mm-dd"); sh.getRange(2, 2, n, 1).setNumberFormat("@"); sh.getRange(2, 5, n, 2).setNumberFormat("0"); sh.getRange(2, 7, n, 1).setNumberFormat("0.0"); sh.getRange(2, 9, n, 1).setNumberFormat("@"); });',
      "      const pesoRows = (Array.isArray(body.peso) ? body.peso : []).map(function (p) {",
      '        return [String(p.data || ""), Number(p.peso_kg) || 0, Number(p.imc) || 0];',
      "      });",
      '      replaceTable(ss, "SAUDE_Peso", pesoRows, function (sh, n) { sh.getRange(2, 1, n, 1).setNumberFormat("yyyy-mm-dd"); sh.getRange(2, 2, n, 2).setNumberFormat("0.0"); });',
      "      const planoRows = (Array.isArray(body.plano) ? body.plano : []).map(function (pl, idx) {",
      "        return [sanitizeCellText(pl.secao), Number(pl.ordem) || (idx + 1), sanitizeCellText(pl.titulo), sanitizeCellText(pl.conteudo)];",
      "      });",
      '      replaceTable(ss, "SAUDE_Plano_Alimentar", planoRows, function (sh, n) { sh.getRange(2, 2, n, 1).setNumberFormat("0"); });',
      "    }",
      '    return jsonOut({ status: "success", serverTime: Date.now() });',
      "  } catch (err) {",
      '    return jsonOut({ status: "error", message: String(err && err.message ? err.message : err) });',
      "  } finally {",
      "    try { lock.releaseLock(); } catch (_) {}",
      "  }",
      "}"
    ].join("\n");
  }

  function buildRemotePayload() {
    var config = {
      profile: state.profile,
      targets: state.targets,
      waterReminder: normalizeWaterReminder(state.waterReminder)
    };

    var diario = [];
    var refeicoes = [];
    var exercicios = [];
    var dayKeys = Object.keys(state.days || {}).sort();

    dayKeys.forEach(function (iso) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
      var day = ensureDayExercises(state.days[iso]);
      var tot = dayTotals(day);
      var kcalBurned = day.workouts.reduce(function (s, w) { return s + (Number(w.kcal) || 0); }, 0);
      var hasAny = (Number(day.water) || 0) > 0 || (Number(day.steps) || 0) > 0 || tot.count > 0 || day.workouts.length > 0;
      if (!hasAny) return;

      diario.push({
        data: iso,
        agua_ml: Math.round(Number(day.water) || 0),
        passos: Math.round(Number(day.steps) || 0),
        kcal_consumidas: Math.round(tot.kcal),
        kcal_queimadas: Math.round(kcalBurned),
        meta_kcal: Math.round(Number(state.targets.kcal) || 2000),
        meta_agua_ml: Math.round(Number(state.targets.water) || 3000),
        meta_passos: Math.round(Number(state.targets.steps) || 8000)
      });

      MEAL_META.forEach(function (m) {
        var list = (day.meals && Array.isArray(day.meals[m.key])) ? day.meals[m.key] : [];
        list.forEach(function (it) {
          refeicoes.push({
            data: iso,
            refeicao: m.key,
            item_id: String(it.id || uid("it_")),
            alimento: String(it.name || "Alimento"),
            gramas: Math.round(Number(it.grams) || 100),
            kcal: Math.round(Number(it.kcal) || 0),
            proteina_g: Math.round((Number(it.protein) || 0) * 10) / 10,
            carbo_g: Math.round((Number(it.carbs) || 0) * 10) / 10,
            gordura_g: Math.round((Number(it.fat) || 0) * 10) / 10
          });
        });
      });

      day.workouts.forEach(function (w) {
        exercicios.push({
          data: iso,
          treino_id: String(w.id || uid("ex_")),
          modalidade: EX_TYPES[w.type] ? w.type : "outro",
          nome: String(w.name || "Treino"),
          duracao_min: Math.round(Number(w.minutes) || 30),
          kcal: Math.round(Number(w.kcal) || 0),
          distancia_km: Math.round((Number(w.km) || 0) * 10) / 10,
          origem: String(w.source || "Manual"),
          google_fit_id: String(w.googleFitId || "")
        });
      });
    });

    var hMeters = ((state.profile && Number(state.profile.height)) || 170) / 100;
    var peso = (Array.isArray(state.weightHistory) ? state.weightHistory : [])
      .filter(function (p) { return p && p.date && Number(p.weight) > 0; })
      .sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); })
      .map(function (p) {
        var w = Number(p.weight) || 0;
        var imc = hMeters > 0 ? Math.round((w / (hMeters * hMeters)) * 10) / 10 : 0;
        return { data: String(p.date), peso_kg: Math.round(w * 10) / 10, imc: imc };
      });

    var plano = [];
    if (state.dietPlan) {
      (state.dietPlan.meals || []).forEach(function (m, idx) {
        plano.push({
          secao: "refeicao",
          ordem: idx + 1,
          titulo: String(m.title || ("Refeição " + (idx + 1))),
          conteudo: (Array.isArray(m.items) ? m.items : []).join(" | ")
        });
      });
      (state.dietPlan.supplements || []).forEach(function (s, idx) {
        plano.push({ secao: "suplemento", ordem: idx + 1, titulo: "Suplemento", conteudo: String(s || "") });
      });
      (state.dietPlan.notes || []).forEach(function (n, idx) {
        plano.push({ secao: "orientacao", ordem: idx + 1, titulo: "Orientação", conteudo: String(n || "") });
      });
    }

    return { config: config, diario: diario, refeicoes: refeicoes, exercicios: exercicios, peso: peso, plano: plano };
  }

  function applyRemotePayload(json) {
    if (!json || typeof json !== "object") return;

    if (json.config && typeof json.config === "object") {
      if (json.config.profile && typeof json.config.profile === "object") {
        state.profile = Object.assign({}, state.profile, json.config.profile);
      }
      if (json.config.targets && typeof json.config.targets === "object") {
        state.targets = Object.assign({}, state.targets, json.config.targets);
        if (!state.targets.steps) state.targets.steps = 8000;
      }
      if (json.config.waterReminder && typeof json.config.waterReminder === "object") {
        state.waterReminder = normalizeWaterReminder(json.config.waterReminder);
      }
    }

    var newDays = {};
    function getOrMakeDay(iso) {
      if (!newDays[iso]) newDays[iso] = emptyDay();
      return newDays[iso];
    }

    if (Array.isArray(json.diario)) {
      json.diario.forEach(function (row) {
        var iso = normalizeSyncDateISO(row && row.data);
        if (!iso) return;
        var d = getOrMakeDay(iso);
        d.water = Math.max(0, Math.round(Number(row.agua_ml) || 0));
        d.steps = Math.max(0, Math.round(Number(row.passos) || 0));
      });
    }

    if (Array.isArray(json.refeicoes)) {
      json.refeicoes.forEach(function (row) {
        var iso = normalizeSyncDateISO(row && row.data);
        if (!iso || !row.alimento) return;
        var d = getOrMakeDay(iso);
        var mk = ["cafe", "almoco", "lanche", "jantar"].indexOf(String(row.refeicao || "").toLowerCase()) !== -1
          ? String(row.refeicao).toLowerCase()
          : "cafe";
        d.meals[mk].push({
          id: String(row.item_id || uid("it_")),
          name: String(row.alimento),
          grams: Math.max(1, Math.round(Number(row.gramas) || 100)),
          kcal: Math.max(0, Math.round(Number(row.kcal) || 0)),
          protein: Math.max(0, Math.round((Number(row.proteina_g) || 0) * 10) / 10),
          carbs: Math.max(0, Math.round((Number(row.carbo_g) || 0) * 10) / 10),
          fat: Math.max(0, Math.round((Number(row.gordura_g) || 0) * 10) / 10)
        });
      });
    }

    if (Array.isArray(json.exercicios)) {
      json.exercicios.forEach(function (row) {
        var iso = normalizeSyncDateISO(row && row.data);
        if (!iso) return;
        var d = getOrMakeDay(iso);
        var tKey = EX_TYPES[row.modalidade] ? row.modalidade : "outro";
        var wRec = {
          id: String(row.treino_id || uid("ex_")),
          type: tKey,
          name: String(row.nome || EX_TYPES[tKey].label),
          minutes: Math.max(1, Math.round(Number(row.duracao_min) || 30)),
          kcal: Math.max(0, Math.round(Number(row.kcal) || 0)),
          km: Math.max(0, Math.round((Number(row.distancia_km) || 0) * 10) / 10),
          source: String(row.origem || "Manual")
        };
        if (row.google_fit_id) wRec.googleFitId = String(row.google_fit_id);
        d.workouts.push(wRec);
      });
    }

    if (Object.keys(newDays).length > 0 || (Array.isArray(json.diario) && Array.isArray(json.refeicoes))) {
      var t = todayISO();
      if (!newDays[t]) newDays[t] = emptyDay();
      if (!newDays[state.selectedDate]) newDays[state.selectedDate] = emptyDay();
      state.days = newDays;
    }

    if (Array.isArray(json.peso)) {
      state.weightHistory = json.peso
        .map(function (p) {
          var iso = normalizeSyncDateISO(p && p.data);
          var w = Number(p && p.peso_kg) || 0;
          return (iso && w >= 30 && w <= 300) ? { date: iso, weight: Math.round(w * 10) / 10 } : null;
        })
        .filter(Boolean)
        .sort(function (a, b) { return a.date.localeCompare(b.date); });
    }

    if (Array.isArray(json.plano)) {
      if (json.plano.length === 0) {
        state.dietPlan = null;
      } else {
        var sortedPlano = json.plano.slice().sort(function (a, b) { return (Number(a.ordem) || 0) - (Number(b.ordem) || 0); });
        var meals = [];
        var supplements = [];
        var notes = [];
        sortedPlano.forEach(function (pl) {
          var sec = String(pl.secao || "").trim().toLowerCase();
          var content = String(pl.conteudo || "").trim();
          if (!content && !pl.titulo) return;
          if (sec === "suplemento") {
            if (content) supplements.push(content);
          } else if (sec === "orientacao") {
            if (content) notes.push(content);
          } else {
            var items = content.split(/\s*\|\s*|\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
            var title = String(pl.titulo || "Refeição").trim();
            meals.push({ id: uid("dm_"), title: title, targetMealKey: guessMealKey(title), items: items });
          }
        });
        state.dietPlan = (meals.length || supplements.length || notes.length)
          ? { title: "Plano Alimentar", createdAt: todayISO(), meals: meals, supplements: supplements, notes: notes }
          : null;
      }
    }

    saveState(null, true);
    if (state.activeTab === "diary") renderDiary();
    else if (state.activeTab === "exercises") renderExercises();
    else if (state.activeTab === "progress") renderProgress();
    else if (state.activeTab === "profile") renderProfile();
  }

  function hasLocalSaudeData() {
    var payload = buildRemotePayload();
    return payload.diario.length > 0 || payload.refeicoes.length > 0 || payload.exercicios.length > 0 ||
      payload.peso.length > 0 || payload.plano.length > 0;
  }

  async function syncPull(isInitial) {
    var url = readSyncUrl();
    var token = readSyncToken();
    if (!url) return false;
    var errMsg = validateSyncConfig(url, token);
    if (errMsg) { setSyncUI("err", "Configuração inválida", errMsg); return false; }
    if (syncBusy) return false;
    syncBusy = true;
    setSyncUI("busy", "Sincronizando...", "Buscando dados mais recentes no Google Sheets...");
    try {
      var sep = url.indexOf("?") !== -1 ? "&" : "?";
      var getUrl = url + sep + "token=" + encodeURIComponent(token);
      var res = await fetch(getUrl, { method: "GET" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      var json = await res.json();
      if (!json || json.status !== "success") {
        throw new Error((json && (json.message || json.error)) || "Resposta inválida do Apps Script.");
      }

      var cfgEmpty = !json.config || Object.keys(json.config).length === 0;
      var emptyRemote = cfgEmpty &&
        (!Array.isArray(json.diario) || json.diario.length === 0) &&
        (!Array.isArray(json.refeicoes) || json.refeicoes.length === 0) &&
        (!Array.isArray(json.exercicios) || json.exercicios.length === 0) &&
        (!Array.isArray(json.peso) || json.peso.length === 0) &&
        (!Array.isArray(json.plano) || json.plano.length === 0);

      if (emptyRemote && isInitial && hasLocalSaudeData()) {
        syncBusy = false;
        return await syncPush();
      }

      applyRemotePayload(json);
      var nowTs = Date.now();
      saveLastSync(nowTs);
      var hm = new Date(nowTs).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
      setSyncUI("ok", "Sincronizado • " + hm, "Dados atualizados do Google Sheets às " + hm + ".");
      return true;
    } catch (err) {
      setSyncUI("err", "Erro ao sincronizar", "Falha ao ler do Sheets: " + (err && err.message ? err.message : err));
      return false;
    } finally {
      syncBusy = false;
    }
  }

  async function syncPush() {
    var url = readSyncUrl();
    var token = readSyncToken();
    if (!url || !token) return false;
    var errMsg = validateSyncConfig(url, token);
    if (errMsg) { setSyncUI("err", "Configuração inválida", errMsg); return false; }
    if (syncBusy) { syncDirty = true; return false; }
    syncBusy = true;
    syncDirty = false;
    setSyncUI("busy", "Salvando...", "Enviando dados de Saúde para o Google Sheets...");
    try {
      var payload = buildRemotePayload();
      var bodyPayload = JSON.stringify(Object.assign({ action: "sync_all", token: token }, payload));
      var res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: bodyPayload
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      var json = await res.json();
      if (!json || (json.status !== "success" && json.ok !== true)) {
        throw new Error((json && (json.message || json.error)) || "Falha ao gravar no Sheets.");
      }

      var nowTs = Date.now();
      saveLastSync(nowTs);
      var hm = new Date(nowTs).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
      setSyncUI("ok", "Sincronizado • " + hm, "Alterações salvas no Google Sheets às " + hm + ".");
      return true;
    } catch (err) {
      setSyncUI("err", "Erro ao salvar", "Falha ao enviar ao Sheets: " + (err && err.message ? err.message : err));
      return false;
    } finally {
      syncBusy = false;
      if (syncDirty) schedulePush();
    }
  }

  function schedulePush() {
    if (!readSyncUrl() || !readSyncToken()) return;
    syncDirty = true;
    setSyncUI("dirty", "Salvando...", "Alterações pendentes para envio ao Google Sheets...");
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(function () { syncPush(); }, 1200);
  }
  syncPushScheduler = schedulePush;

  function isEditingSafeToPull() {
    if (!document.getElementById("mdFood").hidden) return false;
    if (!document.getElementById("mdWorkout").hidden) return false;
    if (!document.getElementById("mdEditMeal").hidden) return false;
    if (!document.getElementById("mdSync").hidden) return false;
    var ae = document.activeElement;
    if (ae && (ae.tagName === "INPUT" || ae.tagName === "SELECT" || ae.tagName === "TEXTAREA")) return false;
    return true;
  }

  var mdSyncEl = document.getElementById("mdSync");
  document.getElementById("btnSync").addEventListener("click", function () {
    document.getElementById("syUrl").value = readSyncUrl();
    document.getElementById("syToken").value = readSyncToken();
    document.getElementById("syToken").type = "password";
    mdSyncEl.hidden = false;
    setTimeout(function () { document.getElementById("syUrl").focus(); }, 30);
  });
  document.getElementById("syCancel").addEventListener("click", function () { mdSyncEl.hidden = true; });
  mdSyncEl.addEventListener("click", function (ev) { if (ev.target === mdSyncEl) mdSyncEl.hidden = true; });
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && !mdSyncEl.hidden) mdSyncEl.hidden = true; });

  document.getElementById("syToggleTk").addEventListener("click", function () {
    var inp = document.getElementById("syToken");
    inp.type = inp.type === "password" ? "text" : "password";
  });
  document.getElementById("syGenTk").addEventListener("click", function () {
    var inp = document.getElementById("syToken");
    inp.value = genSecureToken();
    inp.type = "text";
    setSyncUI(syncStatusKind || "ok", document.getElementById("syncLbl").textContent, "Novo token gerado! Copie o código Apps Script abaixo para incluir esse SECRET_TOKEN no Code.gs.");
  });
  document.getElementById("syCopyCode").addEventListener("click", async function () {
    var tk = document.getElementById("syToken").value.trim();
    var code = buildSaudeAppsScriptCode(tk);
    try {
      await navigator.clipboard.writeText(code);
      setSyncUI(syncStatusKind || "ok", document.getElementById("syncLbl").textContent, "Código do Google Apps Script copiado para a área de transferência!");
      showToast("Código Apps Script copiado!");
    } catch (e) {
      setSyncUI("err", document.getElementById("syncLbl").textContent, "Não foi possível copiar automaticamente. Verifique a permissão de área de transferência do navegador.");
    }
  });
  document.getElementById("fSync").addEventListener("submit", async function (ev) {
    ev.preventDefault();
    var u = document.getElementById("syUrl").value.trim();
    var tk = document.getElementById("syToken").value.trim();
    var errMsg = validateSyncConfig(u, tk);
    if (errMsg) {
      setSyncUI("err", "Conectar Sheets", errMsg);
      if (!u || u.indexOf("https:") !== 0) document.getElementById("syUrl").focus();
      else document.getElementById("syToken").focus();
      return;
    }
    saveSyncUrl(u);
    saveSyncToken(tk);
    await syncPull(true);
  });
  document.getElementById("syPush").addEventListener("click", async function () {
    var u = document.getElementById("syUrl").value.trim();
    var tk = document.getElementById("syToken").value.trim();
    var errMsg = validateSyncConfig(u, tk);
    if (errMsg) { setSyncUI("err", "Configuração inválida", errMsg); return; }
    saveSyncUrl(u);
    saveSyncToken(tk);
    await syncPush();
  });
  document.getElementById("syPull").addEventListener("click", async function () {
    var u = document.getElementById("syUrl").value.trim();
    var tk = document.getElementById("syToken").value.trim();
    var errMsg = validateSyncConfig(u, tk);
    if (errMsg) { setSyncUI("err", "Configuração inválida", errMsg); return; }
    saveSyncUrl(u);
    saveSyncToken(tk);
    await syncPull(false);
  });
  document.getElementById("syOff").addEventListener("click", function () {
    if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
    saveSyncUrl("");
    saveSyncToken("");
    saveLastSync(0);
    document.getElementById("syUrl").value = "";
    document.getElementById("syToken").value = "";
    refreshSyncBadge();
    showToast("Google Sheets desconectado.");
  });

  setInterval(checkWaterReminders, 15000);
  window.addEventListener("storage", function (ev) {
    if (ev && ev.key === STORAGE_KEY) {
      var prevTab = state.activeTab;
      var prevDate = state.selectedDate;
      state = loadState();
      state.activeTab = prevTab;
      state.selectedDate = prevDate;
      if (state.activeTab === "diary") renderDiary();
      else if (state.activeTab === "exercises") renderExercises();
      else if (state.activeTab === "progress") renderProgress();
      else if (state.activeTab === "profile") renderProfile();
      if (readSyncUrl() && readSyncToken()) schedulePush();
    }
  });
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) {
      checkWaterReminders();
      if (state.activeTab === "profile") renderWaterReminderUI();
      if (state.activeTab === "exercises") maybeAutoSyncGoogleFit();
      var url = readSyncUrl();
      var tk = readSyncToken();
      if (url && tk && !syncBusy && !syncDirty && isEditingSafeToPull() && Date.now() - readLastSync() > 15000) {
        syncPull(false);
      }
    }
  });

  /* Boot */
  switchTab(state.activeTab || "diary");
  checkWaterReminders();
  refreshSyncBadge();
  if (readSyncUrl() && readSyncToken()) syncPull(true);
})();
