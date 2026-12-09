(function () {
  "use strict";

  var STORAGE_KEY = "saude_controle_v1";
  var LEGACY_KEY = "segue_a_nutri_v2";

  var MEAL_META = [
    { key: "cafe", label: "Café da Manhã" },
    { key: "almoco", label: "Almoço" },
    { key: "lanche", label: "Lanches" },
    { key: "jantar", label: "Jantar" }
  ];

  var DEFAULT_FOODS = [
    { id: "f1", name: "Arroz branco cozido", baseGrams: 100, kcal: 128, protein: 2.5, carbs: 28.1, fat: 0.2 },
    { id: "f2", name: "Feijão carioca cozido", baseGrams: 100, kcal: 76, protein: 4.8, carbs: 13.6, fat: 0.5 },
    { id: "f3", name: "Peito de frango grelhado", baseGrams: 100, kcal: 165, protein: 31.0, carbs: 0.0, fat: 3.6 },
    { id: "f4", name: "Ovo de galinha mexido (2 unid)", baseGrams: 100, kcal: 154, protein: 11.2, carbs: 1.4, fat: 11.5 },
    { id: "f5", name: "Pão francês (1 unidade)", baseGrams: 50, kcal: 150, protein: 4.0, carbs: 29.3, fat: 1.5 },
    { id: "f6", name: "Tapioca simples (goma hidratada)", baseGrams: 80, kcal: 192, protein: 0.2, carbs: 47.2, fat: 0.0 },
    { id: "f7", name: "Banana prata (1 unidade)", baseGrams: 70, kcal: 69, protein: 0.9, carbs: 18.2, fat: 0.1 },
    { id: "f8", name: "Whey Protein (1 scoop)", baseGrams: 30, kcal: 120, protein: 24.0, carbs: 3.0, fat: 1.5 },
    { id: "f9", name: "Café preto sem açúcar", baseGrams: 150, kcal: 3, protein: 0.2, carbs: 0.5, fat: 0.0 },
    { id: "f10", name: "Iogurte natural integral", baseGrams: 170, kcal: 104, protein: 5.8, carbs: 7.8, fat: 5.4 },
    { id: "f11", name: "Queijo minas frescal", baseGrams: 50, kcal: 132, protein: 8.7, carbs: 1.6, fat: 10.1 },
    { id: "f12", name: "Batata doce cozida", baseGrams: 100, kcal: 77, protein: 0.6, carbs: 18.4, fat: 0.1 },
    { id: "f13", name: "Carne moída (patinho)", baseGrams: 100, kcal: 219, protein: 35.9, carbs: 0.0, fat: 7.3 },
    { id: "f14", name: "Aveia em flocos", baseGrams: 30, kcal: 118, protein: 4.2, carbs: 20.0, fat: 2.5 },
    { id: "f15", name: "Mamão papaia", baseGrams: 150, kcal: 60, protein: 0.8, carbs: 15.6, fat: 0.2 },
    { id: "f16", name: "Cuscuz de milho cozido", baseGrams: 100, kcal: 113, protein: 2.2, carbs: 25.3, fat: 0.7 },
    { id: "f17", name: "Salmão grelhado", baseGrams: 100, kcal: 208, protein: 20.4, carbs: 0.0, fat: 13.4 },
    { id: "f18", name: "Requeijão light (1 colher)", baseGrams: 30, kcal: 54, protein: 3.1, carbs: 1.2, fat: 4.1 },
    { id: "f19", name: "Abacate in natura", baseGrams: 100, kcal: 96, protein: 1.2, carbs: 6.0, fat: 8.4 },
    { id: "f20", name: "Pão integral (2 fatias)", baseGrams: 50, kcal: 126, protein: 5.2, carbs: 22.0, fat: 1.8 }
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

  function createSeedState() {
    var t = todayISO();
    var days = {};
    days[t] = {
      water: 600,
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
      targets: { kcal: 2100, protein: 145, carbs: 220, fat: 65, water: 2600 },
      days: days,
      weightHistory: [{ date: shiftISO(t, -7), weight: 74.6 }, { date: t, weight: 74.0 }],
      customFoods: [],
      dietPlan: null,
      dietChecks: {}
    };
  }

  function createCleanState() {
    var t = todayISO();
    return {
      selectedDate: t,
      activeTab: "diary",
      profile: state ? state.profile : { sex: "male", age: 28, weight: 74, height: 175, activity: 1.375, goal: "maintain" },
      targets: state ? state.targets : { kcal: 2000, protein: 140, carbs: 210, fat: 60, water: 2500 },
      days: (function () { var d = {}; d[t] = emptyDay(); return d; })(),
      weightHistory: [],
      customFoods: state ? state.customFoods : [],
      dietPlan: state ? state.dietPlan : null,
      dietChecks: {}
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

    var wPct = setBar("barWater", day.water, t.water);
    document.getElementById("waterConsumed").textContent = day.water + " ml";
    document.getElementById("waterMetaLbl").textContent = "Meta: " + t.water + " ml (" + wPct + "%)";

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
      water: Math.max(500, Number(document.getElementById("goalWater").value) || 2500),
      protein: Math.max(20, Number(document.getElementById("goalProt").value) || 140),
      carbs: Math.max(20, Number(document.getElementById("goalCarb").value) || 200),
      fat: Math.max(15, Number(document.getElementById("goalFat").value) || 60)
    };
    saveState();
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

  /* Modal Registrar Alimento */
  var mdFood = document.getElementById("mdFood");

  function openFoodModal(mealKey) {
    document.getElementById("selTargetMeal").value = mealKey || "cafe";
    document.getElementById("portionBox").hidden = true;
    selectedFoodForPortion = null;
    switchFoodTab("catalog");
    renderFoodCatalog();
    mdFood.hidden = false;
  }

  function closeFoodModal() {
    mdFood.hidden = true;
  }

  function switchFoodTab(tab) {
    ["catalog", "quick", "custom"].forEach(function (k) {
      document.getElementById("ftab-" + k).hidden = k !== tab;
    });
    document.querySelectorAll("[data-ftab]").forEach(function (b) {
      b.setAttribute("aria-selected", String(b.dataset.ftab === tab));
    });
  }

  function allFoods() {
    return (state.customFoods || []).concat(DEFAULT_FOODS);
  }

  function renderFoodCatalog() {
    var q = document.getElementById("inFoodSearch").value.trim().toLowerCase();
    var list = allFoods().filter(function (f) { return !q || f.name.toLowerCase().indexOf(q) !== -1; });
    document.getElementById("foodCatalogList").innerHTML = list.length
      ? list.map(function (f) {
          return (
            '<button type="button" class="cat-item" data-pick-food="' + esc(f.id) + '">' +
              "<div><b>" + esc(f.name) + "</b><small>" + f.baseGrams + "g • P " + f.protein + "g • C " + f.carbs + "g • G " + f.fat + "g</small></div>" +
              "<strong>" + f.kcal + " kcal</strong>" +
            "</button>"
          );
        }).join("")
      : '<div class="sub">Nenhum alimento encontrado. Use "Texto Rápido" ou "Novo Alimento".</div>';
  }

  function updatePortionPreview() {
    if (!selectedFoodForPortion) return;
    var g = Math.max(1, Number(document.getElementById("inPortionGrams").value) || selectedFoodForPortion.baseGrams);
    var ratio = g / selectedFoodForPortion.baseGrams;
    document.getElementById("portionPreview").textContent =
      Math.round(selectedFoodForPortion.kcal * ratio) + " kcal • P " +
      (selectedFoodForPortion.protein * ratio).toFixed(1) + "g • C " +
      (selectedFoodForPortion.carbs * ratio).toFixed(1) + "g • G " +
      (selectedFoodForPortion.fat * ratio).toFixed(1) + "g";
  }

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
  document.querySelectorAll("[data-ftab]").forEach(function (b) {
    b.addEventListener("click", function () { switchFoodTab(b.dataset.ftab); });
  });
  document.getElementById("inFoodSearch").addEventListener("input", renderFoodCatalog);

  document.getElementById("foodCatalogList").addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-pick-food]");
    if (!btn) return;
    selectedFoodForPortion = allFoods().find(function (f) { return f.id === btn.dataset.pickFood; });
    if (!selectedFoodForPortion) return;
    document.getElementById("portionName").textContent = selectedFoodForPortion.name;
    document.getElementById("inPortionGrams").value = selectedFoodForPortion.baseGrams;
    document.getElementById("portionBox").hidden = false;
    updatePortionPreview();
  });

  document.getElementById("inPortionGrams").addEventListener("input", updatePortionPreview);
  document.getElementById("btnCancelPortion").addEventListener("click", function () {
    document.getElementById("portionBox").hidden = true;
    selectedFoodForPortion = null;
  });

  document.getElementById("btnConfirmPortion").addEventListener("click", function () {
    if (!selectedFoodForPortion) return;
    var g = Math.max(1, Number(document.getElementById("inPortionGrams").value) || selectedFoodForPortion.baseGrams);
    var ratio = g / selectedFoodForPortion.baseGrams;
    var mealKey = document.getElementById("selTargetMeal").value;
    curDay().meals[mealKey].push({
      id: uid("item_"),
      name: selectedFoodForPortion.name,
      grams: g,
      kcal: Math.round(selectedFoodForPortion.kcal * ratio),
      protein: Math.round(selectedFoodForPortion.protein * ratio * 10) / 10,
      carbs: Math.round(selectedFoodForPortion.carbs * ratio * 10) / 10,
      fat: Math.round(selectedFoodForPortion.fat * ratio * 10) / 10
    });
    saveState();
    closeFoodModal();
    renderDiary();
    showToast("Alimento adicionado!");
  });

  document.getElementById("btnParseQuickFood").addEventListener("click", function () {
    var txt = document.getElementById("inQuickFoodText").value.trim();
    if (!txt) return;
    var mealKey = document.getElementById("selTargetMeal").value;
    var items = parseFoodText(txt);
    items.forEach(function (it) { curDay().meals[mealKey].push(it); });
    document.getElementById("inQuickFoodText").value = "";
    saveState();
    closeFoodModal();
    renderDiary();
    showToast(items.length + " item(ns) adicionado(s)!");
  });

  document.getElementById("ftab-custom").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var food = {
      id: uid("cust_"),
      name: document.getElementById("custName").value.trim(),
      baseGrams: Math.max(1, Number(document.getElementById("custGrams").value) || 100),
      kcal: Math.max(0, Number(document.getElementById("custKcal").value) || 0),
      protein: Math.max(0, Number(document.getElementById("custProt").value) || 0),
      carbs: Math.max(0, Number(document.getElementById("custCarb").value) || 0),
      fat: Math.max(0, Number(document.getElementById("custFat").value) || 0)
    };
    if (!food.name) return;
    state.customFoods.unshift(food);
    var mealKey = document.getElementById("selTargetMeal").value;
    curDay().meals[mealKey].push({
      id: uid("item_"),
      name: food.name,
      grams: food.baseGrams,
      kcal: food.kcal,
      protein: food.protein,
      carbs: food.carbs,
      fat: food.fat
    });
    saveState();
    ev.target.reset();
    closeFoodModal();
    renderDiary();
    showToast("Alimento salvo e adicionado!");
  });

  var btnSync = document.getElementById("btnSync");
  if (btnSync) {
    btnSync.addEventListener("click", function () {
      showToast("Sincronização com Google Sheets em breve nesta seção.");
    });
  }

  /* Boot */
  switchTab(state.activeTab || "diary");
})();
