(function () {
  "use strict";

  var LAYOUT_KEY = "controle-vida-home-widgets-v1";
  var editMode = false;
  var dragSrcId = null;
  var toastTimer = null;

  var WIDGET_CATALOG = [
    {
      id: "trabalho_eficiencia",
      module: "trabalho",
      modLabel: "Trabalho",
      title: "Eficiência do Mês",
      desc: "Percentual de eficiência, status (Superação/Alvo/Mínima) e resumo de leads.",
      defaultOn: true,
      defaultSpan: 1
    },
    {
      id: "trabalho_premio",
      module: "trabalho",
      modLabel: "Trabalho",
      title: "Prêmio & Meta Mensal",
      desc: "Prêmio realizado no mês, percentual atingido e quanto falta para a meta.",
      defaultOn: false,
      defaultSpan: 1
    },
    {
      id: "trabalho_retornos",
      module: "trabalho",
      modLabel: "Trabalho",
      title: "Próximos Retornos",
      desc: "Agenda de retornos pendentes com alerta de atrasos.",
      defaultOn: false,
      defaultSpan: 1
    },
    {
      id: "fin_saldo",
      module: "financeiro",
      modLabel: "Financeiro",
      title: "Resumo Financeiro",
      desc: "Saldo projetado do mês atual, entradas, saídas e economias.",
      defaultOn: true,
      defaultSpan: 1
    },
    {
      id: "fin_caixinhas",
      module: "financeiro",
      modLabel: "Financeiro",
      title: "Caixinhas & Reservas",
      desc: "Total acumulado nas suas caixinhas e progresso em relação às metas.",
      defaultOn: false,
      defaultSpan: 1
    },
    {
      id: "saude_calorias",
      module: "saude",
      modLabel: "Saúde",
      title: "Calorias & Macros",
      desc: "Consumo calórico de hoje, proteína, carboidratos e gorduras.",
      defaultOn: true,
      defaultSpan: 1
    },
    {
      id: "saude_agua",
      module: "saude",
      modLabel: "Saúde",
      title: "Hidratação do Dia",
      desc: "Progresso da meta de água, garrafas de 1L e registro rápido.",
      defaultOn: true,
      defaultSpan: 1
    },
    {
      id: "saude_exercicios",
      module: "saude",
      modLabel: "Saúde",
      title: "Exercícios & Passos",
      desc: "Gasto calórico em treinos, minutos ativos e passos diários.",
      defaultOn: true,
      defaultSpan: 1
    },
    {
      id: "metas_progresso",
      module: "metas",
      modLabel: "Metas",
      title: "Metas em Andamento",
      desc: "Resumo de objetivos ativos, progresso médio e principais metas.",
      defaultOn: true,
      defaultSpan: 1
    },
    {
      id: "notas_recentes",
      module: "notas",
      modLabel: "Notas",
      title: "Notas Recentes",
      desc: "Total de notas/pastas no cofre e acesso às anotações recentes.",
      defaultOn: false,
      defaultSpan: 2
    }
  ];

  var CATALOG_MAP = {};
  WIDGET_CATALOG.forEach(function (w) { CATALOG_MAP[w.id] = w; });

  function defaultLayout() {
    return WIDGET_CATALOG
      .filter(function (w) { return w.defaultOn; })
      .map(function (w) { return { id: w.id, span: w.defaultSpan || 1 }; });
  }

  function loadLayout() {
    try {
      var raw = JSON.parse(localStorage.getItem(LAYOUT_KEY) || "null");
      if (Array.isArray(raw)) {
        var seen = {};
        var clean = raw
          .filter(function (it) { return it && CATALOG_MAP[it.id] && !seen[it.id] && (seen[it.id] = true); })
          .map(function (it) { return { id: it.id, span: it.span === 2 ? 2 : 1 }; });
        return clean;
      }
    } catch (e) {}
    return defaultLayout();
  }

  var layout = loadLayout();

  function saveLayout() {
    try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout)); } catch (e) {}
  }

  function esc(str) {
    return String(str == null ? "" : str).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function readJson(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var parsed = JSON.parse(raw);
      return parsed == null ? fallback : parsed;
    } catch (e) {
      return fallback;
    }
  }

  function todayISO() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function currentYM() {
    return todayISO().slice(0, 7);
  }

  function shiftISO(iso, delta) {
    var p = iso.split("-").map(Number);
    var dt = new Date(p[0], p[1] - 1, p[2] + delta);
    return dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0") + "-" + String(dt.getDate()).padStart(2, "0");
  }

  function fmtBRL(n) {
    var v = Number(n) || 0;
    var sign = v < 0 ? "-" : "";
    return sign + "R$ " + Math.abs(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function fmtNum(n, dec) {
    return (Number(n) || 0).toLocaleString("pt-BR", {
      minimumFractionDigits: dec || 0,
      maximumFractionDigits: dec || 0
    });
  }

  function showToast(msg) {
    var el = document.getElementById("homeToast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 2200);
  }

  function navigateModule(modId) {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: "cv-nav", tab: modId }, "*");
        return;
      }
    } catch (e) {}
    window.location.hash = "#" + modId;
  }

  function updateHeaderInfo() {
    var now = new Date();
    var h = now.getHours();
    var greet = h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
    var dateStr = now.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
    var dateCap = dateStr.charAt(0).toUpperCase() + dateStr.slice(1);
    document.getElementById("homeGreeting").textContent = greet + " • Painel Inicial";
    document.getElementById("homeSub").textContent = dateCap + " — visão geral em blocos das suas abas.";
  }

  /* ==========================================================================
     LEITORES DE DADOS REAIS (LOCALSTORAGE DOS 5 MÓDULOS)
     ========================================================================== */
  function readTrabalhoEficiencia() {
    var ym = currentYM();
    var store = readJson("leads-eficiencia-v3", {});
    var metasMes = readJson("metas-eficiencia-v2", {});
    var premStore = readJson("premio-rv-v1", {});
    var mt = (metasMes && metasMes[ym]) || { min: 82, alvo: 84, sup: 87 };
    var ferias = !!(premStore && premStore[ym] && premStore[ym].ferias);
    var arr = Array.isArray(store[ym]) && store[ym].length === 7 ? store[ym] : null;
    if (!arr) {
      var keys = Object.keys(store || {}).sort().reverse();
      if (keys.length && Array.isArray(store[keys[0]]) && store[keys[0]].length === 7) {
        ym = keys[0];
        arr = store[ym];
        mt = (metasMes && metasMes[ym]) || mt;
        ferias = !!(premStore && premStore[ym] && premStore[ym].ferias);
      }
    }
    var tot = arr ? arr.reduce(function (a, b) { return a + (Number(b) || 0); }, 0) : 0;
    var f6 = arr ? Number(arr[5]) || 0 : 0;
    var perd = arr ? (Number(arr[6]) || 0) + (Number(arr[4]) || 0) : 0;
    var and = arr ? arr.slice(0, 4).reduce(function (a, b) { return a + (Number(b) || 0); }, 0) : 0;
    var eff = tot > 0 ? (f6 / tot) * 100 : null;

    var stLabel = "Sem dados";
    var stCls = "";
    if (ferias) { stLabel = "Férias"; stCls = "purple"; }
    else if (eff !== null) {
      if (eff >= mt.sup) { stLabel = "Superação"; stCls = "blue"; }
      else if (eff >= mt.alvo) { stLabel = "Alvo"; stCls = "green"; }
      else if (eff >= mt.min) { stLabel = "Mínima"; stCls = "amber"; }
      else { stLabel = "Abaixo"; stCls = "red"; }
    }
    return { ym: ym, tot: tot, f6: f6, perd: perd, and: and, eff: eff, mt: mt, stLabel: stLabel, stCls: stCls, ferias: ferias };
  }

  function readTrabalhoPremio() {
    var ym = currentYM();
    var premStore = readJson("premio-rv-v1", {});
    var m = premStore && premStore[ym];
    if (!m) {
      var keys = Object.keys(premStore || {}).sort().reverse();
      if (keys.length) { ym = keys[0]; m = premStore[ym]; }
    }
    var meta = m ? Number(m.meta) || 0 : 0;
    var ferias = !!(m && m.ferias);
    var real = 0;
    if (m && m.v && typeof m.v === "object") {
      Object.keys(m.v).forEach(function (d) { real += Number(m.v[d]) || 0; });
    }
    var pct = meta > 0 ? (real / meta) * 100 : 0;
    return { ym: ym, meta: meta, real: real, falta: Math.max(0, meta - real), pct: pct, ferias: ferias };
  }

  function readTrabalhoRetornos() {
    var FASES = ["Fase 1", "Fase 2", "Fase 3", "Fase 4", "Fase 5", "Fase 6"];
    var ag = readJson("agendamentos-v1", []);
    if (!Array.isArray(ag)) ag = [];
    var now = Date.now();
    var pending = ag.filter(function (a) { return a && !a.done; }).sort(function (a, b) { return (a.when || 0) - (b.when || 0); });
    var late = pending.filter(function (a) { return (a.when || 0) < now; }).length;
    return { pending: pending, late: late, fases: FASES };
  }

  function ymAdd(ym, delta) {
    var p = ym.split("-").map(Number);
    var dt = new Date(p[0], (p[1] - 1) + delta, 1);
    return dt.getFullYear() + "-" + String(dt.getMonth() + 1).padStart(2, "0");
  }

  function finRound2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  function finDaysInMonth(ym) {
    var p = ym.split("-").map(Number);
    return new Date(p[0], p[1], 0).getDate();
  }

  function finToDateStr(y, m, d) {
    return y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0");
  }

  function finStripAccents(str) {
    return String(str || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  }

  var FIN_CARD_BRAND_NAMES = {
    nubank: "Nubank",
    mercadopago: "Mercado Pago",
    itau: "Itaú",
    porto: "Porto Bank"
  };

  function finResolveCardBrand(cardName) {
    var s = finStripAccents(cardName).toLowerCase();
    if (!s) return "default";
    if (/nu\s*pagamentos|nubank|ultravioleta|nu\s*bank|\bnu\b/.test(s)) return "nubank";
    if (/mercado\s*pago|mercadopago|\bmp\b/.test(s)) return "mercadopago";
    if (/itau|itaucard|uniclass|personnalite|credicard|azul\s*itau|latam\s*pass\s*itau/.test(s)) return "itau";
    if (/porto\s*bank|portobank|porto\s*seguro|\bporto\b/.test(s)) return "porto";
    return "default";
  }

  function finIsInvoicePaymentItem(it) {
    if (!it || it.pilar === "cartao" || it.pilar === "entrada" || it.pilar === "economia" || it.pilar === "transfer") return false;
    if (it.isCardBillAuto) return false;
    var catNorm = finStripAccents(it.categoria || "").toLowerCase().trim();
    if (catNorm === "cartao de credito" || catNorm === "fatura cartao" || catNorm === "fatura de cartao") return true;
    var text = finStripAccents(it.desc || "").toLowerCase();
    return (
      /(pag(amento|to|\.)?|pgto\.?|deb(ito|\.)?\s*aut(omatico|\.)?)\s*(de\s*|da\s*|do\s*)?(fatura|cartao)/.test(text) ||
      /fatura\s*(do\s*|de\s*|da\s*)?(cartao|credito|nubank|itau|itaucard|ourocard|credicard|bradescard|bradesco|santander|inter|c6|xp|btg|rico|mercado\s*pago|porto|amazon|picpay|bb|caixa|sicredi|sicoob|pan|neon|will|mastercard|visa|elo|amex|hipercard)/.test(text) ||
      /\b(pix|ted|doc|boleto|transf(?:erencia)?|pag(?:amento|to)?|pgto)\b.*\b(porto\s*(?:seguro|bank)?|nubank|nu\s*pagamentos|itau(?:card)?|mercado\s*pago)\b.*\bcartao\b/.test(text) ||
      /\b(pix|ted|doc|boleto|transf(?:erencia)?|pag(?:amento|to)?|pgto)\b.*\bcartao\b.*\b(porto\s*(?:seguro|bank)?|nubank|nu\s*pagamentos|itau(?:card)?|mercado\s*pago)\b/.test(text) ||
      /cartao\s*de\s*credito/.test(text)
    );
  }

  function finDetectInvoicePaymentBrand(it) {
    if (!it) return "default";
    var fromCard = finResolveCardBrand(it.cardName || "");
    if (fromCard !== "default") return fromCard;
    return finResolveCardBrand(it.desc || "");
  }

  function finSignedDaysDiffIso(isoA, isoB) {
    var a = String(isoA || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    var b = String(isoB || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!a || !b) return 99999;
    var tA = Date.UTC(Number(a[1]), Number(a[2]) - 1, Number(a[3]));
    var tB = Date.UTC(Number(b[1]), Number(b[2]) - 1, Number(b[3]));
    return Math.round((tA - tB) / 86400000);
  }

  function finSanitizeCycleDay(val) {
    if (val === null || val === undefined || val === "") return null;
    var n = parseInt(String(val).trim(), 10);
    return (isFinite(n) && n >= 1 && n <= 31) ? n : null;
  }

  function finEstimateClosingDay(dueDay) {
    var d = finSanitizeCycleDay(dueDay);
    if (!d) return null;
    return ((d - 7 - 1 + 28) % 28) + 1;
  }

  function finGetRuleOccurrence(rule, ym) {
    if (!rule || !rule.startDate) return null;
    var startYm = String(rule.startDate).slice(0, 7);
    if (ym < startYm) return null;
    var sp = String(rule.startDate).split("-").map(Number);
    var tp = ym.split("-").map(Number);
    var monthsDiff = (tp[0] - sp[0]) * 12 + (tp[1] - sp[1]);
    if (rule.freq === "once" && monthsDiff !== 0) return null;
    if (rule.freq === "installments") {
      var total = Math.max(1, Number(rule.installments) || 1);
      if (monthsDiff < 0 || monthsDiff >= total) return null;
    }
    var maxD = finDaysInMonth(ym);
    var day = Math.min(sp[2] || 1, maxD);
    return {
      ruleId: rule.id,
      pilar: rule.pilar,
      desc: rule.desc || "",
      categoria: rule.categoria || "",
      cardName: rule.cardName || "",
      amount: Math.abs(Number(rule.amount) || 0),
      day: day,
      dateStr: finToDateStr(tp[0], tp[1], day)
    };
  }

  function finResolveBrandCycle(brand, ofDataObj) {
    var cardCycles = (ofDataObj && ofDataObj.cardCycles && typeof ofDataObj.cardCycles === "object") ? ofDataObj.cardCycles : {};
    var cyc = (cardCycles[brand] && typeof cardCycles[brand] === "object") ? cardCycles[brand] : null;
    var syncedCard = null;
    if (brand !== "porto" && ofDataObj && Array.isArray(ofDataObj.creditCards)) {
      syncedCard = ofDataObj.creditCards.find(function (c) {
        return c && (c.brand === brand || finResolveCardBrand((c.cardName || "") + " " + (c.bank || "")) === brand);
      }) || null;
    }
    var bills = (syncedCard && Array.isArray(syncedCard.bills))
      ? syncedCard.bills.filter(function (b) { return b && /^\d{4}-\d{2}-\d{2}$/.test(String(b.dueDate || "")); })
      : [];
    var sortedBills = bills.slice().sort(function (a, b) { return a.dueDate.localeCompare(b.dueDate); });
    var latestBill = sortedBills.length ? sortedBills[sortedBills.length - 1] : null;
    var latestWithClose = sortedBills.slice().reverse().find(function (b) { return b && /^\d{4}-\d{2}-\d{2}$/.test(String(b.closeDate || "")); }) || null;

    var syncedDueDay = finSanitizeCycleDay(syncedCard && syncedCard.dueDay) ||
      (syncedCard && /^\d{4}-\d{2}-\d{2}$/.test(String(syncedCard.balanceDueDate || "")) ? finSanitizeCycleDay(String(syncedCard.balanceDueDate).slice(8, 10)) : null) ||
      (latestBill ? finSanitizeCycleDay(latestBill.dueDate.slice(8, 10)) : null);
    var syncedCloseDay = finSanitizeCycleDay(syncedCard && syncedCard.closingDay) ||
      (syncedCard && /^\d{4}-\d{2}-\d{2}$/.test(String(syncedCard.balanceCloseDate || "")) ? finSanitizeCycleDay(String(syncedCard.balanceCloseDate).slice(8, 10)) : null) ||
      (latestWithClose ? finSanitizeCycleDay(latestWithClose.closeDate.slice(8, 10)) : null);

    var dueDay = null;
    if (cyc && cyc.manualDue && finSanitizeCycleDay(cyc.dueDay)) dueDay = finSanitizeCycleDay(cyc.dueDay);
    else if (cyc && finSanitizeCycleDay(cyc.dueDay)) dueDay = finSanitizeCycleDay(cyc.dueDay);
    else if (syncedDueDay) dueDay = syncedDueDay;

    var closingDay = null;
    if (cyc && cyc.manualClosing && finSanitizeCycleDay(cyc.closingDay)) closingDay = finSanitizeCycleDay(cyc.closingDay);
    else if (cyc && finSanitizeCycleDay(cyc.closingDay)) closingDay = finSanitizeCycleDay(cyc.closingDay);
    else if (syncedCloseDay) closingDay = syncedCloseDay;
    else if (dueDay) closingDay = finEstimateClosingDay(dueDay);

    var rawManualAmt = cyc && cyc.manualBillAmount != null ? Number(cyc.manualBillAmount) : NaN;
    var manualBillAmount = isFinite(rawManualAmt) && rawManualAmt > 0.005 ? finRound2(Math.abs(rawManualAmt)) : null;
    var manualBillYm = (cyc && /^\d{4}-\d{2}$/.test(String(cyc.manualBillYm || ""))) ? String(cyc.manualBillYm) : "";

    return {
      brand: brand,
      cardName: FIN_CARD_BRAND_NAMES[brand] || "Cartão",
      dueDay: dueDay,
      closingDay: closingDay,
      bills: bills,
      syncedCard: syncedCard,
      manualBillAmount: manualBillAmount,
      manualBillYm: manualBillYm
    };
  }

  function finComputeCardBillProjections(finObj, ofDataObj, startYm, endYm, todayStr) {
    if (!ofDataObj || typeof ofDataObj !== "object") return {};
    var brandKeys = ["nubank", "itau", "mercadopago", "porto"];
    var brandConfigs = {};
    var hasAny = false;
    brandKeys.forEach(function (br) {
      var cfg = finResolveBrandCycle(br, ofDataObj);
      if (cfg.dueDay || cfg.bills.length > 0) {
        brandConfigs[br] = cfg;
        hasAny = true;
      }
    });
    if (!hasAny) return {};

    var rules = Array.isArray(finObj && finObj.rules) ? finObj.rules : [];
    var purchasesByBrandMonth = { nubank: {}, itau: {}, mercadopago: {}, porto: {} };

    var scanYm = ymAdd(startYm, -2);
    var scanGuard = 0;
    while (scanYm <= endYm && scanGuard < 240) {
      scanGuard++;
      rules.forEach(function (rule) {
        if (!rule || rule.pilar !== "cartao" || !rule.startDate) return;
        var occ = finGetRuleOccurrence(rule, scanYm);
        if (!occ || occ.amount <= 0.005) return;
        var br = finResolveCardBrand(occ.cardName || rule.cardName || "");
        var cfg = brandConfigs[br];
        if (!cfg) return;

        var dueYm = "";
        if (rule.freq === "once" && rule.billId) {
          var byBillId = cfg.bills.find(function (b) { return b && b.id && String(b.id) === String(rule.billId); });
          if (byBillId) dueYm = byBillId.dueDate.slice(0, 7);
        }
        if (!dueYm && rule.freq === "once") {
          var explicitYm = String(rule.billYm || rule.billForecastDate || "").trim();
          if (/^\d{4}-\d{2}$/.test(explicitYm)) dueYm = explicitYm;
        }
        if (!dueYm && cfg.dueDay && cfg.closingDay) {
          var occYm = occ.dateStr.slice(0, 7);
          var effClose = Math.min(cfg.closingDay, finDaysInMonth(occYm));
          var onOrBeforeClose = occ.day <= effClose;
          if (cfg.dueDay > cfg.closingDay) {
            dueYm = onOrBeforeClose ? occYm : ymAdd(occYm, 1);
          } else {
            dueYm = onOrBeforeClose ? ymAdd(occYm, 1) : ymAdd(occYm, 2);
          }
        }
        if (!dueYm) return;
        purchasesByBrandMonth[br][dueYm] = finRound2((purchasesByBrandMonth[br][dueYm] || 0) + occ.amount);
      });
      scanYm = ymAdd(scanYm, 1);
    }

    var firstActiveDueYmByBrand = {};
    var todayYm = todayStr.slice(0, 7);
    Object.keys(brandConfigs).forEach(function (br) {
      var cfg = brandConfigs[br];
      if (!cfg.dueDay) return;
      for (var off = 0; off <= 2; off++) {
        var candYm = ymAdd(todayYm, off);
        var cp = candYm.split("-").map(Number);
        var candDue = finToDateStr(cp[0], cp[1], Math.min(cfg.dueDay, finDaysInMonth(candYm)));
        if (candDue >= todayStr) {
          firstActiveDueYmByBrand[br] = candYm;
          break;
        }
      }
    });

    var candidates = [];
    var cYm = startYm;
    var cGuard = 0;
    while (cYm <= endYm && cGuard < 240) {
      cGuard++;
      Object.keys(brandConfigs).forEach(function (br) {
        var cfg = brandConfigs[br];
        var pluggyBillsInMonth = cfg.bills.filter(function (b) { return b.dueDate.slice(0, 7) === cYm; });
        if (pluggyBillsInMonth.length > 0) {
          pluggyBillsInMonth.forEach(function (pluggyBill) {
            var billTotal = finRound2(pluggyBill.totalAmount);
            if (billTotal <= 0.01) return;
            candidates.push({
              brand: br,
              dueYm: cYm,
              dueDate: pluggyBill.dueDate,
              closeDate: pluggyBill.closeDate || "",
              billTotal: billTotal,
              pluggyBill: pluggyBill,
              cfg: cfg,
              paidFromAccount: 0
            });
          });
          return;
        }
        if (!cfg.dueDay) return;

        var dp = cYm.split("-").map(Number);
        var dueDate = finToDateStr(dp[0], dp[1], Math.min(cfg.dueDay, finDaysInMonth(cYm)));
        var closeDate = "";
        if (cfg.closingDay) {
          var closeYm = cfg.dueDay > cfg.closingDay ? cYm : ymAdd(cYm, -1);
          var clp = closeYm.split("-").map(Number);
          closeDate = finToDateStr(clp[0], clp[1], Math.min(cfg.closingDay, finDaysInMonth(closeYm)));
        }

        var purchasesSum = finRound2(purchasesByBrandMonth[br][cYm] || 0);
        var billTotal = 0;
        if (
          cfg.manualBillAmount !== null &&
          (cfg.manualBillYm === cYm || (!cfg.manualBillYm && firstActiveDueYmByBrand[br] === cYm))
        ) {
          billTotal = cfg.manualBillAmount;
        } else if (purchasesSum > 0.005) {
          billTotal = purchasesSum;
        } else if (
          br !== "porto" &&
          cfg.syncedCard &&
          Number(cfg.syncedCard.currentBill) > 0.005 &&
          cfg.syncedCard.balanceDueDate &&
          String(cfg.syncedCard.balanceDueDate).slice(0, 7) === cYm
        ) {
          billTotal = finRound2(Math.abs(Number(cfg.syncedCard.currentBill)));
        }

        if (billTotal <= 0.01) return;
        candidates.push({
          brand: br,
          dueYm: cYm,
          dueDate: dueDate,
          closeDate: closeDate,
          billTotal: billTotal,
          pluggyBill: null,
          cfg: cfg,
          paidFromAccount: 0
        });
      });
      cYm = ymAdd(cYm, 1);
    }

    if (!candidates.length) return {};

    var accountPayments = [];
    var pYm = ymAdd(startYm, -1);
    var pEnd = ymAdd(endYm, 1);
    var pGuard = 0;
    while (pYm <= pEnd && pGuard < 240) {
      pGuard++;
      rules.forEach(function (rule) {
        if (!rule || !rule.startDate) return;
        if (rule.pilar === "cartao" || rule.pilar === "entrada" || rule.pilar === "economia" || rule.pilar === "transfer") return;
        var occ = finGetRuleOccurrence(rule, pYm);
        if (!occ || occ.amount <= 0.005) return;
        if (!finIsInvoicePaymentItem(occ)) return;
        accountPayments.push({
          dateStr: occ.dateStr,
          amount: finRound2(occ.amount),
          brand: finDetectInvoicePaymentBrand(occ)
        });
      });
      pYm = ymAdd(pYm, 1);
    }

    accountPayments.forEach(function (pay) {
      var inWindow = candidates.filter(function (cand) {
        var diff = finSignedDaysDiffIso(pay.dateStr, cand.dueDate);
        return diff >= -15 && diff <= 10;
      });
      if (!inWindow.length) return;
      var matching = [];
      if (pay.brand !== "default") {
        matching = inWindow.filter(function (c) { return c.brand === pay.brand; });
      } else {
        var seenBr = {};
        var brCount = 0;
        inWindow.forEach(function (c) { if (!seenBr[c.brand]) { seenBr[c.brand] = true; brCount++; } });
        if (brCount === 1) matching = inWindow;
      }
      if (!matching.length) return;
      matching.sort(function (a, b) {
        var dA = Math.abs(finSignedDaysDiffIso(pay.dateStr, a.dueDate));
        var dB = Math.abs(finSignedDaysDiffIso(pay.dateStr, b.dueDate));
        if (dA !== dB) return dA - dB;
        return a.dueDate.localeCompare(b.dueDate);
      });
      matching[0].paidFromAccount = finRound2(matching[0].paidFromAccount + pay.amount);
    });

    var resultByMonth = {};
    candidates.forEach(function (cand) {
      var paidFromBills = cand.pluggyBill
        ? (cand.pluggyBill.isFullPaid ? cand.billTotal : finRound2(cand.pluggyBill.paidAmount || 0))
        : 0;
      var paidFromAccount = finRound2(cand.paidFromAccount || 0);
      var totalPaid = finRound2(Math.max(paidFromBills, paidFromAccount));
      if (totalPaid >= cand.billTotal - 0.01) return;

      var restante = finRound2(cand.billTotal - totalPaid);
      if (restante <= 0.01) return;

      if (totalPaid > 0.005) {
        var hasNewerClosed = cand.cfg.bills.some(function (nb) { return nb && nb.dueDate > cand.dueDate && nb.closeDate && nb.closeDate <= todayStr; }) ||
          candidates.some(function (other) { return other.brand === cand.brand && other.dueDate > cand.dueDate && other.dueDate <= todayStr; });
        if (hasNewerClosed) return;
      }

      var isOverdue = cand.dueDate <= todayStr;
      if (!resultByMonth[cand.dueYm]) resultByMonth[cand.dueYm] = [];
      resultByMonth[cand.dueYm].push({
        amount: restante,
        signed: isOverdue ? 0 : -restante,
        isOverdueUnreconciled: isOverdue,
        isCardBillAuto: true
      });
    });

    return resultByMonth;
  }

  function readFinanceiroData() {
    var fin = readJson("financeiro_previsao_v2", null) || readJson("controle_vida_financeiro_v1", null);
    var targetYm = currentYM();
    if (!fin || typeof fin !== "object") {
      return { hasData: false, ym: targetYm, entradas: 0, saidas: 0, economias: 0, saldoProj: 0, caixinhas: [] };
    }
    var ofData = readJson("fin_open_finance_v1", null);
    var todayStr = todayISO();
    var baseRef = fin.baseMonth || targetYm;
    var startYm = baseRef <= targetYm ? baseRef : targetYm;
    var runningBalance = startYm === baseRef ? (Number(fin.baseBalance) || 0) : 0;
    var rules = Array.isArray(fin.rules) ? fin.rules : [];
    var dailyBudget = Number(fin.dailyBudget) || 0;
    var dailyMode = fin.dailyMode || "from_today";
    var skipped = Array.isArray(fin.skippedDailyDates) ? fin.skippedDailyDates : [];

    var cardBillsByMonth = finComputeCardBillProjections(fin, ofData, startYm, targetYm, todayStr);

    var curEntradas = 0, curSaidas = 0, curEconomias = 0, curCartao = 0, curClosing = runningBalance;
    var cursorYm = startYm;
    var guard = 0;

    while (cursorYm <= targetYm && guard < 120) {
      guard++;
      if (cursorYm === baseRef) {
        runningBalance = Number(fin.baseBalance) || 0;
      }
      var parts = cursorYm.split("-").map(Number);
      var totalDays = new Date(parts[0], parts[1], 0).getDate();
      var sumEntradas = 0, sumSaidas = 0, sumEconomias = 0, sumDiarios = 0, sumCartao = 0;

      rules.forEach(function (r) {
        if (!r || !r.startDate) return;
        var rYm = String(r.startDate).slice(0, 7);
        var amt = Math.abs(Number(r.amount) || 0);
        var applies = false;
        if (r.freq === "once") {
          applies = rYm === cursorYm;
        } else if (r.freq === "monthly") {
          applies = rYm <= cursorYm;
        } else if (r.freq === "installments") {
          var rP = rYm.split("-").map(Number);
          var diff = (parts[0] - rP[0]) * 12 + (parts[1] - rP[1]);
          var inst = Math.max(1, Number(r.installments) || 1);
          applies = diff >= 0 && diff < inst;
        }
        if (!applies) return;
        if (r.pilar === "transfer") return;
        if (r.pilar === "cartao") { sumCartao += amt; return; }
        if (r.pilar === "entrada") sumEntradas += amt;
        else if (r.pilar === "economia") sumEconomias += amt;
        else if (r.pilar === "diario") sumDiarios += amt;
        else sumSaidas += amt;
      });

      var monthBills = cardBillsByMonth[cursorYm] || [];
      monthBills.forEach(function (bItem) {
        if (bItem && !bItem.isOverdueUnreconciled && bItem.amount > 0.005) {
          sumSaidas += bItem.amount;
        }
      });

      if (dailyBudget > 0 && dailyMode !== "off") {
        for (var d = 1; d <= totalDays; d++) {
          var ds = cursorYm + "-" + String(d).padStart(2, "0");
          if (skipped.indexOf(ds) !== -1) continue;
          if (dailyMode === "from_today" && ds < todayStr) continue;
          sumDiarios += dailyBudget;
        }
      }

      runningBalance = finRound2(runningBalance + sumEntradas - sumSaidas - sumEconomias - sumDiarios);
      if (cursorYm === targetYm) {
        curEntradas = finRound2(sumEntradas);
        curSaidas = finRound2(sumSaidas + sumDiarios);
        curEconomias = finRound2(sumEconomias);
        curCartao = finRound2(sumCartao);
        curClosing = runningBalance;
      }
      cursorYm = ymAdd(cursorYm, 1);
    }

    var caixinhas = Array.isArray(fin.caixinhas) ? fin.caixinhas : [];
    return {
      hasData: true,
      ym: targetYm,
      entradas: curEntradas,
      saidas: curSaidas,
      economias: curEconomias,
      cartao: curCartao,
      saldoProj: curClosing,
      caixinhas: caixinhas
    };
  }

  function readSaudeData() {
    var s = readJson("saude_controle_v1", null);
    var t = todayISO();
    if (!s || typeof s !== "object") {
      return {
        kcal: 0, prot: 0, carb: 0, fat: 0,
        targetKcal: 2000, targetProt: 140, targetCarb: 210, targetFat: 60,
        water: 0, targetWater: 3000, bottleMl: 1000,
        steps: 0, targetSteps: 8000, exKcal: 0, exMin: 0, exCount: 0, wkCount: 0
      };
    }
    var day = (s.days && s.days[t]) || { water: 0, steps: 0, workouts: [], meals: {} };
    var meals = day.meals || {};
    var kcal = 0, prot = 0, carb = 0, fat = 0;
    ["cafe", "almoco", "lanche", "jantar"].forEach(function (k) {
      (meals[k] || []).forEach(function (it) {
        kcal += Number(it.kcal) || 0;
        prot += Number(it.protein) || 0;
        carb += Number(it.carbs) || 0;
        fat += Number(it.fat) || 0;
      });
    });

    var workouts = Array.isArray(day.workouts) ? day.workouts : [];
    var exKcal = workouts.reduce(function (acc, w) { return acc + (Number(w.kcal) || 0); }, 0);
    var exMin = workouts.reduce(function (acc, w) { return acc + (Number(w.minutes) || 0); }, 0);

    var wkCount = 0;
    for (var i = 0; i < 7; i++) {
      var dObj = s.days && s.days[shiftISO(t, -i)];
      if (dObj && Array.isArray(dObj.workouts)) wkCount += dObj.workouts.length;
    }

    var tg = s.targets || {};
    var wr = s.waterReminder || {};
    return {
      kcal: Math.round(kcal),
      prot: Math.round(prot),
      carb: Math.round(carb),
      fat: Math.round(fat),
      targetKcal: Number(tg.kcal) || 2000,
      targetProt: Number(tg.protein) || 140,
      targetCarb: Number(tg.carbs) || 210,
      targetFat: Number(tg.fat) || 60,
      water: Math.round(Number(day.water) || 0),
      targetWater: Number(tg.water) || 3000,
      bottleMl: Number(wr.bottleMl) || 1000,
      steps: Math.round(Number(day.steps) || 0),
      targetSteps: Number(tg.steps) || 8000,
      exKcal: Math.round(exKcal),
      exMin: Math.round(exMin),
      exCount: workouts.length,
      wkCount: wkCount
    };
  }

  function addQuickWater(deltaMl) {
    var s = readJson("saude_controle_v1", null);
    if (!s || typeof s !== "object") {
      showToast("Abra a aba Saúde primeiro para inicializar seu diário.");
      return;
    }
    var t = todayISO();
    if (!s.days) s.days = {};
    if (!s.days[t]) s.days[t] = { water: 0, steps: 0, workouts: [], meals: { cafe: [], almoco: [], lanche: [], jantar: [] } };
    s.days[t].water = Math.max(0, (Number(s.days[t].water) || 0) + deltaMl);
    try {
      localStorage.setItem("saude_controle_v1", JSON.stringify(s));
      showToast("+" + deltaMl + " ml registrados na Hidratação!");
      renderGrid();
    } catch (e) {
      showToast("Não foi possível salvar a água.");
    }
  }

  function readMetasData() {
    var metas = readJson("metas-pessoais-v1", []);
    if (!Array.isArray(metas)) metas = [];
    var done = metas.filter(function (m) { return (Number(m.progress) || 0) >= 100; });
    var active = metas.filter(function (m) { return (Number(m.progress) || 0) < 100; });
    var avg = metas.length
      ? Math.round(metas.reduce(function (s, m) { return s + (Number(m.progress) || 0); }, 0) / metas.length)
      : 0;
    return { total: metas.length, done: done.length, active: active, avg: avg };
  }

  function readNotasData() {
    var notas = readJson("notas-diarias-v1", []);
    var folders = readJson("notas-pastas-v1", []);
    if (!Array.isArray(notas)) notas = [];
    if (!Array.isArray(folders)) folders = [];
    var sorted = notas.slice().sort(function (a, b) {
      if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
      return (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0);
    });
    return { total: notas.length, foldersCount: folders.length, recent: sorted.slice(0, 4) };
  }

  /* ==========================================================================
     RENDERIZAÇÃO DE CADA WIDGET
     ========================================================================== */
  function renderWidgetBody(id) {
    if (id === "trabalho_eficiencia") {
      var ef = readTrabalhoEficiencia();
      var pct = ef.eff !== null ? Math.min(100, Math.max(0, ef.eff)) : 0;
      var valTxt = ef.eff !== null ? fmtNum(ef.eff, 2) + "%" : "—";
      var colorCls = ef.stCls ? ("c-" + ef.stCls) : "";
      return (
        '<div class="w-kpi-row">' +
          '<div>' +
            '<div class="w-kpi-val ' + colorCls + '">' + valTxt + "</div>" +
            '<div class="w-kpi-sub">Mês ' + esc(ef.ym) + " • Mín " + ef.mt.min + "% | Alvo " + ef.mt.alvo + "% | Sup " + ef.mt.sup + "%</div>" +
          "</div>" +
          '<span class="w-tag ' + ef.stCls + '">' + esc(ef.stLabel) + "</span>" +
        "</div>" +
        '<div class="w-bar"><i class="' + colorCls + '" style="width:' + pct + '%"></i></div>' +
        '<div class="w-mini-grid">' +
          '<div class="w-mini-box"><small>Total Leads</small><b>' + fmtNum(ef.tot, 0) + "</b></div>" +
          '<div class="w-mini-box"><small>Fase 6</small><b>' + fmtNum(ef.f6, 0) + "</b></div>" +
          '<div class="w-mini-box"><small>Andamento</small><b>' + fmtNum(ef.and, 0) + "</b></div>" +
        "</div>"
      );
    }

    if (id === "trabalho_premio") {
      var pr = readTrabalhoPremio();
      var barCls = pr.ferias ? "c-purple" : pr.pct >= 100 ? "c-green" : "c-blue";
      var tagTxt = pr.ferias ? "Férias" : (pr.meta > 0 ? fmtNum(pr.pct, 1) + "% da meta" : "Sem meta");
      var tagCls = pr.ferias ? "purple" : pr.pct >= 100 ? "green" : "blue";
      return (
        '<div class="w-kpi-row">' +
          '<div>' +
            '<div class="w-kpi-val ' + barCls + '">' + esc(fmtBRL(pr.real)) + "</div>" +
            '<div class="w-kpi-sub">Mês ' + esc(pr.ym) + (pr.meta > 0 ? (" • Meta " + fmtBRL(pr.meta)) : "") + "</div>" +
          "</div>" +
          '<span class="w-tag ' + tagCls + '">' + esc(tagTxt) + "</span>" +
        "</div>" +
        '<div class="w-bar"><i class="' + barCls + '" style="width:' + Math.min(100, pr.pct) + '%"></i></div>' +
        '<div class="w-mini-grid cols-2">' +
          '<div class="w-mini-box"><small>Meta Mensal</small><b>' + esc(fmtBRL(pr.meta)) + "</b></div>" +
          '<div class="w-mini-box"><small>' + (pr.falta > 0 ? "Falta p/ Meta" : "Superado em") + "</small><b>" +
            esc(fmtBRL(pr.falta > 0 ? pr.falta : Math.max(0, pr.real - pr.meta))) + "</b></div>" +
        "</div>"
      );
    }

    if (id === "trabalho_retornos") {
      var ret = readTrabalhoRetornos();
      var badgeCls = ret.late > 0 ? "red" : ret.pending.length > 0 ? "amber" : "green";
      var badgeTxt = ret.late > 0 ? (ret.late + " atrasado(s)") : (ret.pending.length ? (ret.pending.length + " pendente(s)") : "Em dia");
      var listHtml = ret.pending.length
        ? '<div class="w-list">' + ret.pending.slice(0, 3).map(function (a) {
            var isLate = (a.when || 0) < Date.now();
            var dtTxt = a.when ? new Date(a.when).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";
            return (
              '<div class="w-item">' +
                '<div class="w-item-l">' +
                  "<b>" + esc(a.nome || "Retorno") + "</b>" +
                  "<small>" + esc(ret.fases[a.fase] || "Fase") + (isLate ? " • ⏰ Atrasado" : "") + "</small>" +
                "</div>" +
                '<span class="w-item-r">' + esc(dtTxt) + "</span>" +
              "</div>"
            );
          }).join("") + "</div>"
        : '<div class="w-kpi-sub">Nenhum retorno pendente agendado.</div>';
      return (
        '<div class="w-kpi-row">' +
          '<div class="w-kpi-val ' + (ret.late > 0 ? "c-red" : "") + '">' + ret.pending.length + "</div>" +
          '<span class="w-tag ' + badgeCls + '">' + esc(badgeTxt) + "</span>" +
        "</div>" +
        listHtml
      );
    }

    if (id === "fin_saldo") {
      var fin = readFinanceiroData();
      var cls = fin.saldoProj < 0 ? "c-red" : "c-green";
      return (
        '<div class="w-kpi-row">' +
          '<div>' +
            '<div class="w-kpi-val ' + cls + '">' + esc(fmtBRL(fin.saldoProj)) + "</div>" +
            '<div class="w-kpi-sub">Saldo projetado • ' + esc(fin.ym) + "</div>" +
          "</div>" +
          '<span class="w-tag ' + (fin.saldoProj < 0 ? "red" : "green") + '">' + (fin.saldoProj < 0 ? "Atenção" : "Positivo") + "</span>" +
        "</div>" +
        '<div class="w-mini-grid">' +
          '<div class="w-mini-box"><small>Entradas</small><b>' + esc(fmtBRL(fin.entradas)) + "</b></div>" +
          '<div class="w-mini-box"><small>Saídas</small><b>' + esc(fmtBRL(fin.saidas)) + "</b></div>" +
          '<div class="w-mini-box"><small>Economias</small><b>' + esc(fmtBRL(fin.economias)) + "</b></div>" +
        "</div>"
      );
    }

    if (id === "fin_caixinhas") {
      var finC = readFinanceiroData();
      var totalCx = finC.caixinhas.reduce(function (s, c) { return s + (Number(c.balance) || 0); }, 0);
      var cxList = finC.caixinhas.length
        ? '<div class="w-list">' + finC.caixinhas.slice(0, 3).map(function (c) {
            var bal = Number(c.balance) || 0;
            var goal = Number(c.goal) || 0;
            var pct = goal > 0 ? Math.min(100, Math.round((bal / goal) * 100)) : 0;
            return (
              '<div class="w-item">' +
                '<div class="w-item-l">' +
                  "<b>" + esc(c.name || "Caixinha") + "</b>" +
                  "<small>" + (goal > 0 ? (pct + "% da meta " + fmtBRL(goal)) : "Sem meta definida") + "</small>" +
                "</div>" +
                '<span class="w-item-r">' + esc(fmtBRL(bal)) + "</span>" +
              "</div>"
            );
          }).join("") + "</div>"
        : '<div class="w-kpi-sub">Nenhuma caixinha cadastrada ainda.</div>';
      return (
        '<div class="w-kpi-row">' +
          '<div>' +
            '<div class="w-kpi-val c-green">' + esc(fmtBRL(totalCx)) + "</div>" +
            '<div class="w-kpi-sub">' + finC.caixinhas.length + " caixinha(s) ativa(s)</div>" +
          "</div>" +
        "</div>" +
        cxList
      );
    }

    if (id === "saude_calorias") {
      var sc = readSaudeData();
      var pct = sc.targetKcal > 0 ? Math.min(100, Math.round((sc.kcal / sc.targetKcal) * 100)) : 0;
      var rem = sc.targetKcal - sc.kcal;
      var over = rem < 0;
      return (
        '<div class="w-kpi-row">' +
          '<div>' +
            '<div class="w-kpi-val ' + (over ? "c-red" : "c-teal") + '">' + fmtNum(sc.kcal, 0) + " kcal</div>" +
            '<div class="w-kpi-sub">Meta: ' + fmtNum(sc.targetKcal, 0) + " kcal • " +
              (over ? ("Excedeu " + fmtNum(Math.abs(rem), 0) + " kcal") : ("Restam " + fmtNum(rem, 0) + " kcal")) + "</div>" +
          "</div>" +
          '<span class="w-tag ' + (over ? "red" : "green") + '">' + pct + "%</span>" +
        "</div>" +
        '<div class="w-bar"><i class="' + (over ? "c-red" : "c-teal") + '" style="width:' + pct + '%"></i></div>' +
        '<div class="w-mini-grid">' +
          '<div class="w-mini-box"><small>Proteína</small><b>' + sc.prot + " / " + sc.targetProt + "g</b></div>" +
          '<div class="w-mini-box"><small>Carboidrato</small><b>' + sc.carb + " / " + sc.targetCarb + "g</b></div>" +
          '<div class="w-mini-box"><small>Gordura</small><b>' + sc.fat + " / " + sc.targetFat + "g</b></div>" +
        "</div>"
      );
    }

    if (id === "saude_agua") {
      var sw = readSaudeData();
      var wPct = sw.targetWater > 0 ? Math.min(100, Math.round((sw.water / sw.targetWater) * 100)) : 0;
      var bLbl = sw.bottleMl >= 1000 ? String(sw.bottleMl / 1000).replace(".", ",") + "L" : sw.bottleMl + "ml";
      var bDone = Math.round((sw.water / sw.bottleMl) * 10) / 10;
      var bGoal = Math.max(1, Math.round((sw.targetWater / sw.bottleMl) * 10) / 10);
      return (
        '<div class="w-kpi-row">' +
          '<div>' +
            '<div class="w-kpi-val c-blue">' + fmtNum(sw.water, 0) + " ml</div>" +
            '<div class="w-kpi-sub">Meta: ' + fmtNum(sw.targetWater, 0) + " ml • " +
              String(bDone).replace(".", ",") + "/" + String(bGoal).replace(".", ",") + " garrafas (" + bLbl + ")</div>" +
          "</div>" +
          '<span class="w-tag ' + (wPct >= 100 ? "green" : "blue") + '">' + wPct + "%</span>" +
        "</div>" +
        '<div class="w-bar"><i class="c-blue" style="width:' + wPct + '%"></i></div>' +
        '<div class="w-quick-acts">' +
          '<button type="button" class="btn sm" data-quick-water="250">+250 ml</button>' +
          '<button type="button" class="btn sm" data-quick-water="500">+500 ml</button>' +
          '<button type="button" class="btn sm primary" data-quick-water="' + sw.bottleMl + '">+1 Garrafa (' + bLbl + ")</button>" +
        "</div>"
      );
    }

    if (id === "saude_exercicios") {
      var se = readSaudeData();
      var sPct = se.targetSteps > 0 ? Math.min(100, Math.round((se.steps / se.targetSteps) * 100)) : 0;
      return (
        '<div class="w-kpi-row">' +
          '<div>' +
            '<div class="w-kpi-val c-green">' + fmtNum(se.steps, 0) + " passos</div>" +
            '<div class="w-kpi-sub">Meta: ' + fmtNum(se.targetSteps, 0) + " passos • " + se.exMin + " min ativos hoje</div>" +
          "</div>" +
          '<span class="w-tag ' + (sPct >= 100 ? "green" : "") + '">' + sPct + "%</span>" +
        "</div>" +
        '<div class="w-bar"><i class="c-green" style="width:' + sPct + '%"></i></div>' +
        '<div class="w-mini-grid">' +
          '<div class="w-mini-box"><small>Gasto Hoje</small><b>' + fmtNum(se.exKcal, 0) + " kcal</b></div>" +
          '<div class="w-mini-box"><small>Treinos Hoje</small><b>' + se.exCount + "</b></div>" +
          '<div class="w-mini-box"><small>Últimos 7d</small><b>' + se.wkCount + " treinos</b></div>" +
        "</div>"
      );
    }

    if (id === "metas_progresso") {
      var mt = readMetasData();
      var mList = mt.active.length
        ? '<div class="w-list">' + mt.active.slice(0, 3).map(function (m) {
            var p = Math.min(100, Math.max(0, Number(m.progress) || 0));
            return (
              '<div class="w-item">' +
                '<div class="w-item-l">' +
                  "<b>" + esc(m.title || "Meta") + "</b>" +
                  "<small>" + esc(m.category || "Pessoal") + (m.deadline ? (" • Prazo " + m.deadline.split("-").reverse().join("/")) : "") + "</small>" +
                "</div>" +
                '<span class="w-item-r">' + p + "%</span>" +
              "</div>"
            );
          }).join("") + "</div>"
        : '<div class="w-kpi-sub">' + (mt.total ? "Todas as metas foram concluídas!" : "Nenhuma meta criada ainda.") + "</div>";
      return (
        '<div class="w-kpi-row">' +
          '<div>' +
            '<div class="w-kpi-val c-amber">' + mt.avg + "%</div>" +
            '<div class="w-kpi-sub">' + mt.active.length + " em andamento • " + mt.done + " concluída(s)</div>" +
          "</div>" +
          '<span class="w-tag amber">' + mt.total + " total</span>" +
        "</div>" +
        '<div class="w-bar"><i class="c-amber" style="width:' + mt.avg + '%"></i></div>' +
        mList
      );
    }

    if (id === "notas_recentes") {
      var nt = readNotasData();
      var nList = nt.recent.length
        ? '<div class="w-list">' + nt.recent.map(function (n) {
            var dt = n.updatedAt ? new Date(n.updatedAt).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : "";
            return (
              '<div class="w-item">' +
                '<div class="w-item-l">' +
                  "<b>" + (n.pinned ? "📌 " : "") + esc(n.title || "Sem título") + "</b>" +
                  "<small>" + esc(n.folder || "Geral") + "</small>" +
                "</div>" +
                '<span class="w-item-r">' + esc(dt) + "</span>" +
              "</div>"
            );
          }).join("") + "</div>"
        : '<div class="w-kpi-sub">Nenhuma nota salva no cofre ainda.</div>';
      return (
        '<div class="w-kpi-row">' +
          '<div class="w-kpi-sub">' + nt.total + " nota(s) em " + nt.foldersCount + " pasta(s)</div>" +
          '<span class="w-tag purple">Cofre Obsidian</span>' +
        "</div>" +
        nList
      );
    }

    return "";
  }

  function renderCustomizePanel() {
    var groups = [
      { key: "trabalho", label: "Trabalho" },
      { key: "financeiro", label: "Financeiro" },
      { key: "saude", label: "Saúde" },
      { key: "metas", label: "Metas" },
      { key: "notas", label: "Notas" }
    ];
    var activeMap = {};
    layout.forEach(function (it) { activeMap[it.id] = it; });

    document.getElementById("widgetCatalogChips").innerHTML = groups.map(function (g) {
      var items = WIDGET_CATALOG.filter(function (w) { return w.module === g.key; });
      return (
        '<div class="wchip-group">' +
          '<div class="wchip-group-title">' + esc(g.label) + "</div>" +
          '<div class="wchip-list">' +
            items.map(function (w) {
              var isOn = !!activeMap[w.id];
              return (
                '<button type="button" class="wchip-btn" data-cat-toggle="' + w.id + '" aria-pressed="' + String(isOn) + '">' +
                  "<span>" + esc(w.title) + "</span>" +
                  '<span class="wchip-check" aria-hidden="true">' + (isOn ? "✓" : "") + "</span>" +
                "</button>"
              );
            }).join("") +
          "</div>" +
        "</div>"
      );
    }).join("");
  }

  function renderGrid() {
    updateHeaderInfo();
    var grid = document.getElementById("widgetGrid");
    var empty = document.getElementById("homeEmpty");
    var custPanel = document.getElementById("customizePanel");
    var btnCust = document.getElementById("btnCustomize");

    custPanel.hidden = !editMode;
    btnCust.setAttribute("aria-pressed", String(editMode));
    btnCust.textContent = editMode ? "✓ Concluir" : "⚙ Personalizar";
    if (editMode) renderCustomizePanel();

    if (!layout.length) {
      grid.innerHTML = "";
      empty.hidden = false;
      return;
    }
    empty.hidden = true;

    grid.innerHTML = layout.map(function (item, idx) {
      var meta = CATALOG_MAP[item.id];
      if (!meta) return "";
      var isWide = item.span === 2;
      var editControls = editMode
        ? (
          '<div class="w-edit-bar">' +
            '<span class="w-drag-handle" title="Arraste para mover">⋮⋮ Posição #' + (idx + 1) + "</span>" +
            '<div class="w-edit-btns">' +
              '<button type="button" class="w-ctrl-btn" data-wact="up" data-wid="' + meta.id + '"' + (idx === 0 ? " disabled" : "") + ' title="Mover para antes" aria-label="Mover antes">←</button>' +
              '<button type="button" class="w-ctrl-btn" data-wact="down" data-wid="' + meta.id + '"' + (idx === layout.length - 1 ? " disabled" : "") + ' title="Mover para depois" aria-label="Mover depois">→</button>' +
              '<button type="button" class="w-ctrl-btn" data-wact="span" data-wid="' + meta.id + '" title="Alternar largura (1 ou 2 colunas)">' + (isWide ? "2 col" : "1 col") + "</button>" +
              '<button type="button" class="w-ctrl-btn danger" data-wact="remove" data-wid="' + meta.id + '" title="Ocultar bloco" aria-label="Ocultar bloco">✕</button>' +
            "</div>" +
          "</div>"
        )
        : "";

      return (
        '<article class="w-card' + (isWide ? " span-2" : "") + (editMode ? " editing" : "") + '" data-wid="' + meta.id + '" draggable="' + (editMode ? "true" : "false") + '">' +
          editControls +
          '<div class="w-head">' +
            '<div class="w-title-wrap">' +
              '<span class="w-mod-tag mod-' + meta.module + '">' + esc(meta.modLabel) + "</span>" +
              '<h2 class="w-title">' + esc(meta.title) + "</h2>" +
            "</div>" +
            '<button type="button" class="w-open-btn" data-open-mod="' + meta.module + '">Abrir →</button>' +
          "</div>" +
          renderWidgetBody(meta.id) +
        "</article>"
      );
    }).join("");
  }

  /* ==========================================================================
     EVENTOS (PERSONALIZAÇÃO UNIFICADA, DRAG & DROP, QUICK ACTIONS)
     ========================================================================== */
  document.getElementById("btnCustomize").addEventListener("click", function () {
    editMode = !editMode;
    renderGrid();
    if (!editMode) showToast("Painel salvo!");
  });

  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape" && editMode) {
      editMode = false;
      renderGrid();
    }
  });

  document.getElementById("btnResetWidgets").addEventListener("click", function () {
    layout = defaultLayout();
    saveLayout();
    renderGrid();
    showToast("Painel restaurado para o padrão.");
  });

  document.getElementById("widgetCatalogChips").addEventListener("click", function (ev) {
    var btn = ev.target.closest("[data-cat-toggle]");
    if (!btn) return;
    var wid = btn.dataset.catToggle;
    var exists = layout.some(function (it) { return it.id === wid; });
    if (exists) {
      layout = layout.filter(function (it) { return it.id !== wid; });
    } else {
      layout.push({ id: wid, span: (CATALOG_MAP[wid] && CATALOG_MAP[wid].defaultSpan) || 1 });
    }
    saveLayout();
    renderGrid();
  });

  var gridEl = document.getElementById("widgetGrid");

  gridEl.addEventListener("click", function (ev) {
    var openBtn = ev.target.closest("[data-open-mod]");
    if (openBtn) {
      navigateModule(openBtn.dataset.openMod);
      return;
    }

    var waterBtn = ev.target.closest("[data-quick-water]");
    if (waterBtn) {
      addQuickWater(Number(waterBtn.dataset.quickWater) || 250);
      return;
    }

    var ctrlBtn = ev.target.closest("[data-wact]");
    if (!ctrlBtn) return;
    var wid = ctrlBtn.dataset.wid;
    var act = ctrlBtn.dataset.wact;
    var idx = layout.findIndex(function (it) { return it.id === wid; });
    if (idx < 0) return;

    if (act === "up" && idx > 0) {
      var tmp = layout[idx - 1];
      layout[idx - 1] = layout[idx];
      layout[idx] = tmp;
    } else if (act === "down" && idx < layout.length - 1) {
      var tmp2 = layout[idx + 1];
      layout[idx + 1] = layout[idx];
      layout[idx] = tmp2;
    } else if (act === "span") {
      layout[idx].span = layout[idx].span === 2 ? 1 : 2;
    } else if (act === "remove") {
      layout.splice(idx, 1);
    }
    saveLayout();
    renderGrid();
  });

  /* Drag & Drop de blocos */
  gridEl.addEventListener("dragstart", function (ev) {
    if (!editMode) { ev.preventDefault(); return; }
    var card = ev.target.closest(".w-card[data-wid]");
    if (!card) return;
    dragSrcId = card.dataset.wid;
    card.classList.add("dragging");
    try { ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", dragSrcId); } catch (e) {}
  });

  gridEl.addEventListener("dragover", function (ev) {
    if (!editMode || !dragSrcId) return;
    ev.preventDefault();
    var card = ev.target.closest(".w-card[data-wid]");
    gridEl.querySelectorAll(".w-card.drag-over").forEach(function (el) { el.classList.remove("drag-over"); });
    if (card && card.dataset.wid !== dragSrcId) {
      card.classList.add("drag-over");
    }
  });

  gridEl.addEventListener("drop", function (ev) {
    if (!editMode || !dragSrcId) return;
    ev.preventDefault();
    var targetCard = ev.target.closest(".w-card[data-wid]");
    gridEl.querySelectorAll(".w-card.drag-over,.w-card.dragging").forEach(function (el) {
      el.classList.remove("drag-over");
      el.classList.remove("dragging");
    });
    if (!targetCard || targetCard.dataset.wid === dragSrcId) {
      dragSrcId = null;
      return;
    }
    var fromIdx = layout.findIndex(function (it) { return it.id === dragSrcId; });
    var toIdx = layout.findIndex(function (it) { return it.id === targetCard.dataset.wid; });
    if (fromIdx >= 0 && toIdx >= 0 && fromIdx !== toIdx) {
      var moved = layout.splice(fromIdx, 1)[0];
      layout.splice(toIdx, 0, moved);
      saveLayout();
      renderGrid();
      showToast("Posição atualizada!");
    }
    dragSrcId = null;
  });

  gridEl.addEventListener("dragend", function () {
    dragSrcId = null;
    gridEl.querySelectorAll(".w-card.drag-over,.w-card.dragging").forEach(function (el) {
      el.classList.remove("drag-over");
      el.classList.remove("dragging");
    });
  });

  /* Atualização automática ao alterar dados em qualquer aba ou voltar para Início */
  window.addEventListener("storage", function () {
    layout = loadLayout();
    renderGrid();
  });

  window.addEventListener("message", function (ev) {
    if (window.location.origin !== "null" && ev.origin !== window.location.origin) return;
    if (ev && ev.data && ev.data.type === "cv-refresh") {
      renderGrid();
    }
  });

  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) renderGrid();
  });

  /* Boot */
  renderGrid();
})();
