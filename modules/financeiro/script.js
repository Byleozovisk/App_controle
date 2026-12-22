(function(){
  const STORAGE_KEY = 'financeiro_previsao_v2';
  const LEGACY_KEYS = ['controle_vida_financeiro_v1', 'app_do_breno_v1'];
  const MONTHS_PT = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
  const MONTHS_FULL = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
  const WEEK_PT = ['DOM','SEG','TER','QUA','QUI','SEX','SÁB'];

  const TODAY = new Date();
  const TODAY_STR = toDateStr(TODAY.getFullYear(), TODAY.getMonth() + 1, TODAY.getDate());
  const CURRENT_YM = TODAY_STR.slice(0, 7);

  function toDateStr(y, m, d){
    return `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
  }
  function parseDateStr(str){
    const [y,m,d] = str.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  function ymAdd(ym, delta){
    const [y, m] = ym.split('-').map(Number);
    const dt = new Date(y, (m - 1) + delta, 1);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2,'0')}`;
  }
  function ymCompare(a, b){
    return a === b ? 0 : (a < b ? -1 : 1);
  }
  function daysInMonth(ym){
    const [y, m] = ym.split('-').map(Number);
    return new Date(y, m, 0).getDate();
  }
  function formatMonthShort(ym){
    const [y, m] = ym.split('-').map(Number);
    return `${MONTHS_PT[m - 1]}/${String(y).slice(-2)}`;
  }
  function formatMonthFull(ym){
    const [y, m] = ym.split('-').map(Number);
    return `${MONTHS_FULL[m - 1]} de ${y}`;
  }
  function formatBRL(val){
    const n = Number(val) || 0;
    const sign = n < 0 ? '-' : '';
    const abs = Math.abs(n).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return `${sign}R$ ${abs}`;
  }
  function formatSignedBRL(val){
    const n = Number(val) || 0;
    if (Math.abs(n) < 0.005) return '—';
    return (n > 0 ? '+' : '') + formatBRL(n);
  }
  function parseBRLInput(str){
    const digits = String(str || '').replace(/\D/g, '');
    return digits ? parseInt(digits, 10) / 100 : 0;
  }
  function attachCurrencyMask(inputEl, initialVal){
    if (typeof initialVal === 'number'){
      inputEl.value = formatBRL(initialVal);
    }
    inputEl.addEventListener('input', () => {
      const val = parseBRLInput(inputEl.value);
      inputEl.value = formatBRL(val);
    });
  }
  function uid(){
    return 'id_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  }
  function stripAccents(str){
    return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  const CARD_BRAND_NAMES = {
    nubank: 'Nubank',
    mercadopago: 'Mercado Pago',
    itau: 'Itaú',
    porto: 'Porto Bank'
  };
  function resolveCardBrand(cardName){
    const s = stripAccents(cardName).toLowerCase();
    if (!s) return 'default';
    if (/nu\s*pagamentos|nubank|ultravioleta|nu\s*bank|\bnu\b/.test(s)) return 'nubank';
    if (/mercado\s*pago|mercadopago|\bmp\b/.test(s)) return 'mercadopago';
    if (/itau|itaucard|uniclass|personnalite|credicard|azul\s*itau|latam\s*pass\s*itau/.test(s)) return 'itau';
    if (/porto\s*bank|portobank|porto\s*seguro|\bporto\b/.test(s)) return 'porto';
    return 'default';
  }
  function maskCardLast4(){
    return '';
  }
  function stripSensitiveCardNumbers(str){
    return String(str || '')
      .replace(/[•*·]+/g, ' ')
      .replace(/\d+/g, ' ')
      .replace(/\b(?:final|terminad[oa]\s*em)\b/gi, ' ')
      .replace(/[\s\-–—]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function cleanCardNameLabel(raw){
    const stripped = stripSensitiveCardNumbers(raw);
    if (!stripped) return '';
    const br = resolveCardBrand(stripped);
    if (br !== 'default' && CARD_BRAND_NAMES[br]) return CARD_BRAND_NAMES[br];
    return stripped.slice(0, 40);
  }
  // Contas próprias canônicas (únicas permitidas em transferências internas)
  const OWN_ACCOUNT_NAMES = ['Nubank', 'Itaú', 'Mercado Pago', 'Porto Bank'];
  const TRANSFER_CATEGORY = 'Transferência Interna';
  function normalizeOwnAccountName(raw){
    const br = resolveCardBrand(stripSensitiveCardNumbers(raw));
    return (br !== 'default' && CARD_BRAND_NAMES[br]) ? CARD_BRAND_NAMES[br] : '';
  }
  function getItemCategory(it){
    if (!it) return 'Outros';
    if (it.isDailyAuto) return 'Orçamento Diário';
    if (it.pilar === 'transfer') return TRANSFER_CATEGORY;
    const raw = String(it.categoria || '').trim();
    const low = stripAccents(raw).toLowerCase();
    if (raw && !['saida', 'entrada', 'economia', 'diario', 'cartao', 'geral', 'transfer'].includes(low)){
      return raw;
    }
    if (it.pilar === 'entrada') return 'Receita';
    if (it.pilar === 'economia') return 'Reserva';
    if (it.pilar === 'diario') return 'Gasto Diário';
    return 'Outros';
  }
  function isInvoicePaymentItem(it){
    if (!it || it.pilar === 'cartao' || it.pilar === 'entrada' || it.pilar === 'economia' || it.pilar === 'transfer') return false;
    if (it.isCardBillAuto) return false;
    const catNorm = stripAccents(it.categoria || '').toLowerCase().trim();
    if (catNorm === 'cartao de credito' || catNorm === 'fatura cartao' || catNorm === 'fatura de cartao') return true;
    const text = stripAccents(it.desc || '').toLowerCase();
    return (
      /(pag(amento|to|\.)?|pgto\.?|deb(ito|\.)?\s*aut(omatico|\.)?)\s*(de\s*|da\s*|do\s*)?(fatura|cartao)/.test(text) ||
      /fatura\s*(do\s*|de\s*|da\s*)?(cartao|credito|nubank|itau|itaucard|ourocard|credicard|bradescard|bradesco|santander|inter|c6|xp|btg|rico|mercado\s*pago|porto|amazon|picpay|bb|caixa|sicredi|sicoob|pan|neon|will|mastercard|visa|elo|amex|hipercard)/.test(text) ||
      /\b(pix|ted|doc|boleto|transf(?:erencia)?|pag(?:amento|to)?|pgto)\b.*\b(porto\s*(?:seguro|bank)?|nubank|nu\s*pagamentos|itau(?:card)?|mercado\s*pago)\b.*\bcartao\b/.test(text) ||
      /\b(pix|ted|doc|boleto|transf(?:erencia)?|pag(?:amento|to)?|pgto)\b.*\bcartao\b.*\b(porto\s*(?:seguro|bank)?|nubank|nu\s*pagamentos|itau(?:card)?|mercado\s*pago)\b/.test(text) ||
      /cartao\s*de\s*credito/.test(text)
    );
  }
  function detectInvoicePaymentBrand(it){
    if (!it) return 'default';
    const fromCard = resolveCardBrand(it.cardName || '');
    if (fromCard !== 'default') return fromCard;
    return resolveCardBrand(it.desc || '');
  }
  function signedDaysDiffIso(isoA, isoB){
    const a = String(isoA || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    const b = String(isoB || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!a || !b) return 99999;
    const tA = Date.UTC(Number(a[1]), Number(a[2]) - 1, Number(a[3]));
    const tB = Date.UTC(Number(b[1]), Number(b[2]) - 1, Number(b[3]));
    return Math.round((tA - tB) / 86400000);
  }
  function sanitizeCycleDayNum(val){
    if (val === null || val === undefined || val === '') return null;
    const n = parseInt(String(val).trim(), 10);
    return (isFinite(n) && n >= 1 && n <= 31) ? n : null;
  }
  function estimateClosingDay(dueDay){
    const d = sanitizeCycleDayNum(dueDay);
    if (!d) return null;
    return ((d - 7 - 1 + 28) % 28) + 1;
  }
  function readOpenFinanceData(){
    try{
      const raw = localStorage.getItem('fin_open_finance_v1');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object') ? parsed : null;
    }catch(e){ return null; }
  }
  const DEFAULT_CATEGORIES = [
    'Alimentação', 'Supermercado', 'Moradia', 'Contas Fixas', 'Transporte',
    'Combustível', 'Assinaturas', 'Compras', 'Saúde', 'Lazer',
    'Educação', 'Viagem', 'Pets', 'Cuidados Pessoais', 'Empréstimos',
    'Serviços', 'Cartão de Crédito', 'Salário', 'Reserva', 'Outros'
  ];

  function createDemoData(){
    const ym = CURRENT_YM;
    const [y, m] = ym.split('-').map(Number);
    const dStr = (day) => toDateStr(y, m, Math.min(day, daysInMonth(ym)));
    return {
      baseMonth: ym,
      baseBalance: 640.00,
      dailyBudget: 35.00,
      dailyMode: 'from_today',
      skippedDailyDates: [],
      rules: [
        { id: 'r1', pilar: 'saida', desc: 'Internet Fibra + Celular', amount: 149.90, startDate: dStr(2), freq: 'monthly', installments: 1 },
        { id: 'r2', pilar: 'saida', desc: 'Aluguel + Condomínio', amount: 1320.00, startDate: dStr(5), freq: 'monthly', installments: 1 },
        { id: 'r3', pilar: 'entrada', desc: 'Salário / Remuneração', amount: 3650.00, startDate: dStr(5), freq: 'monthly', installments: 1 },
        { id: 'r4', pilar: 'economia', desc: 'Aporte Reserva Emergência', amount: 450.00, startDate: dStr(8), freq: 'monthly', installments: 1, caixinhaId: 'cx1' },
        { id: 'r5', pilar: 'saida', desc: 'Notebook Trabalho', amount: 340.00, startDate: dStr(12), freq: 'installments', installments: 6 },
        { id: 'r6', pilar: 'saida', desc: 'Energia + Água', amount: 215.00, startDate: dStr(15), freq: 'monthly', installments: 1 },
        { id: 'r7', pilar: 'entrada', desc: 'Comissão RV / Extra', amount: 780.00, startDate: dStr(20), freq: 'once', installments: 1 },
        { id: 'r8', pilar: 'economia', desc: 'Aporte Férias & Viagem', amount: 200.00, startDate: dStr(25), freq: 'monthly', installments: 1, caixinhaId: 'cx2' }
      ],
      caixinhas: [
        { id: 'cx1', name: 'Reserva de Emergência', balance: 4250.00, goal: 10000.00 },
        { id: 'cx2', name: 'Férias & Viagem', balance: 1150.00, goal: 3500.00 }
      ]
    };
  }

  function loadState(){
    try{
      let raw = localStorage.getItem(STORAGE_KEY);
      if (!raw){
        for (const k of LEGACY_KEYS){
          const leg = localStorage.getItem(k);
          if (leg){ raw = leg; break; }
        }
      }
      if (raw){
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.rules)){
          let migratedCardLabels = false;
          const sanitizedRules = parsed.rules.map(r => {
            if (r && r.pilar === 'transfer'){
              const fa = normalizeOwnAccountName(r.fromAccount);
              const ta = normalizeOwnAccountName(r.toAccount);
              if (fa !== r.fromAccount || ta !== r.toAccount || r.freq !== 'once'){
                migratedCardLabels = true;
                return { ...r, fromAccount: fa, toAccount: ta, freq: 'once', installments: 1 };
              }
              return r;
            }
            if (!r || r.pilar !== 'cartao' || !r.cardName) return r;
            const cleaned = cleanCardNameLabel(r.cardName);
            if (cleaned && cleaned !== r.cardName){
              migratedCardLabels = true;
              return { ...r, cardName: cleaned };
            }
            return r;
          });
          const loaded = {
            baseMonth: parsed.baseMonth || CURRENT_YM,
            baseBalance: Number(parsed.baseBalance) || 0,
            dailyBudget: Number(parsed.dailyBudget) || 0,
            dailyMode: parsed.dailyMode || 'from_today',
            skippedDailyDates: Array.isArray(parsed.skippedDailyDates) ? parsed.skippedDailyDates : [],
            rules: sanitizedRules,
            caixinhas: Array.isArray(parsed.caixinhas) ? parsed.caixinhas : [],
            fechamentosMap: (parsed.fechamentosMap && typeof parsed.fechamentosMap === 'object') ? parsed.fechamentosMap : {}
          };
          if (migratedCardLabels){
            try{ localStorage.setItem(STORAGE_KEY, JSON.stringify(loaded)); }catch(e2){}
          }
          return loaded;
        }
      }
    }catch(e){}
    const demo = createDemoData();
    try{ localStorage.setItem(STORAGE_KEY, JSON.stringify(demo)); }catch(e){}
    return demo;
  }

  let state = loadState();
  function saveState(){
    try{ localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }catch(e){}
    if (typeof schedulePush === 'function') schedulePush();
  }

  let activeTab = 'dia';
  let viewYm = CURRENT_YM;
  let selectedDateStr = TODAY_STR;
  let chartInstance = null;

  const filterState = {
    pilar: 'todos',
    search: '',
    categoria: '',
    card: '',
    onlyInstallments: false
  };
  let catScope = 'todos';
  let catExpanded = false;
  let catMobileCollapsed = false;

  function hasActiveFilters(){
    return filterState.pilar !== 'todos' ||
      Boolean(filterState.search.trim()) ||
      Boolean(filterState.categoria) ||
      Boolean(filterState.card) ||
      filterState.onlyInstallments;
  }

  function normalizeKey(str){
    return stripAccents(str).toLowerCase().trim();
  }

  function matchesFilters(it){
    if (filterState.pilar !== 'todos' && it.pilar !== filterState.pilar) return false;
    if (filterState.categoria && normalizeKey(getItemCategory(it)) !== normalizeKey(filterState.categoria)) return false;
    if (filterState.card && (it.pilar !== 'cartao' || (it.cardName || 'Cartão') !== filterState.card)) return false;
    if (filterState.onlyInstallments && !it.isInstallment) return false;
    const q = normalizeKey(filterState.search);
    if (q){
      const hay = normalizeKey(`${it.desc || ''} ${getItemCategory(it)} ${it.cardName || ''} ${it.badge || ''} ${it.fromAccount || ''} ${it.toAccount || ''}`);
      if (!hay.includes(q)) return false;
    }
    return true;
  }

  function syncFilterControlsUI(){
    document.querySelectorAll('#filterChips .chip').forEach(c => {
      c.classList.toggle('active', c.dataset.filter === filterState.pilar);
    });
    const searchEl = document.getElementById('finSearchInput');
    if (searchEl && searchEl.value !== filterState.search) searchEl.value = filterState.search;
    const instBtn = document.getElementById('finInstFilter');
    if (instBtn){
      instBtn.classList.toggle('active', filterState.onlyInstallments);
      instBtn.setAttribute('aria-pressed', filterState.onlyInstallments ? 'true' : 'false');
    }
  }

  function resetAllFilters(){
    filterState.pilar = 'todos';
    filterState.search = '';
    filterState.categoria = '';
    filterState.card = '';
    filterState.onlyInstallments = false;
    syncFilterControlsUI();
    renderAll();
  }

  // ===== PROJECTION ENGINE =====
  function getRuleOccurrenceForMonth(rule, ym){
    const startYm = rule.startDate.slice(0, 7);
    if (ymCompare(ym, startYm) < 0) return null;

    const [sy, sm, sd] = rule.startDate.split('-').map(Number);
    const [ty, tm] = ym.split('-').map(Number);
    const monthsDiff = (ty - sy) * 12 + (tm - sm);

    if (rule.freq === 'once' && monthsDiff !== 0) return null;
    if (rule.freq === 'installments'){
      const total = Math.max(1, Number(rule.installments) || 1);
      if (monthsDiff < 0 || monthsDiff >= total) return null;
    }

    const maxD = daysInMonth(ym);
    const day = Math.min(sd, maxD);
    const dateStr = toDateStr(ty, tm, day);
    const rawTotal = Math.max(1, Number(rule.parcelaTotal || rule.installments) || 1);
    const rawAtual = Math.max(1, Number(rule.parcelaAtual) || 1);
    let badge = '';
    let isInstallment = false;
    if (rule.freq === 'monthly'){
      badge = 'Fixo';
    } else if (rule.freq === 'installments'){
      const tot = Math.max(2, rawTotal);
      badge = `${monthsDiff + 1}/${tot}`;
      isInstallment = true;
    } else if (rawTotal > 1){
      badge = `${Math.min(rawTotal, rawAtual)}/${rawTotal}`;
      isInstallment = true;
    } else {
      badge = 'Único';
    }

    const categoria = String(rule.categoria || '').trim().slice(0, 48);
    const cardName = rule.pilar === 'cartao' ? cleanCardNameLabel(rule.cardName) : '';

    const amt = Math.abs(Number(rule.amount) || 0);
    // Cartão (fatura) e Transferência Interna NUNCA alteram o fluxo de caixa consolidado
    const isTransfer = rule.pilar === 'transfer';
    const signed = (rule.pilar === 'cartao' || isTransfer)
      ? 0
      : (rule.pilar === 'entrada' ? amt : -amt);

    return {
      ruleId: rule.id,
      pilar: rule.pilar,
      desc: rule.desc,
      amount: amt,
      signed,
      day,
      dateStr,
      badge,
      isInstallment,
      isDailyAuto: false,
      categoria,
      cardName,
      status: rule.status || '',
      freq: rule.freq || 'once',
      fromAccount: isTransfer ? normalizeOwnAccountName(rule.fromAccount) : '',
      toAccount: isTransfer ? normalizeOwnAccountName(rule.toAccount) : '',
      transferSource: isTransfer ? (rule.transferSource || '') : ''
    };
  }

  const OWN_CARD_BRAND_KEYS = ['nubank', 'itau', 'mercadopago', 'porto'];

  function resolveBrandCycleConfig(brand, ofDataObj){
    const cardCycles = (ofDataObj && ofDataObj.cardCycles && typeof ofDataObj.cardCycles === 'object') ? ofDataObj.cardCycles : {};
    const cyc = (cardCycles[brand] && typeof cardCycles[brand] === 'object') ? cardCycles[brand] : null;
    // Blindagem Porto: NUNCA lê creditCards para Porto Bank, apenas cardCycles.porto
    const syncedCard = brand !== 'porto' && ofDataObj && Array.isArray(ofDataObj.creditCards)
      ? (ofDataObj.creditCards.find(c => c && (c.brand === brand || resolveCardBrand((c.cardName || '') + ' ' + (c.bank || '')) === brand)) || null)
      : null;
    const bills = (syncedCard && Array.isArray(syncedCard.bills))
      ? syncedCard.bills.filter(b => b && /^\d{4}-\d{2}-\d{2}$/.test(String(b.dueDate || '')))
      : [];

    const latestBill = bills.length ? bills.slice().sort((a, b) => a.dueDate.localeCompare(b.dueDate))[bills.length - 1] : null;
    const latestWithClose = bills.slice().sort((a, b) => a.dueDate.localeCompare(b.dueDate)).reverse().find(b => b && /^\d{4}-\d{2}-\d{2}$/.test(String(b.closeDate || ''))) || null;

    const syncedDueDay = sanitizeCycleDayNum(syncedCard && syncedCard.dueDay) ||
      (syncedCard && /^\d{4}-\d{2}-\d{2}$/.test(String(syncedCard.balanceDueDate || '')) ? sanitizeCycleDayNum(String(syncedCard.balanceDueDate).slice(8, 10)) : null) ||
      (latestBill ? sanitizeCycleDayNum(latestBill.dueDate.slice(8, 10)) : null);
    const syncedCloseDay = sanitizeCycleDayNum(syncedCard && syncedCard.closingDay) ||
      (syncedCard && /^\d{4}-\d{2}-\d{2}$/.test(String(syncedCard.balanceCloseDate || '')) ? sanitizeCycleDayNum(String(syncedCard.balanceCloseDate).slice(8, 10)) : null) ||
      (latestWithClose ? sanitizeCycleDayNum(latestWithClose.closeDate.slice(8, 10)) : null);

    let dueDay = null;
    if (cyc && cyc.manualDue && sanitizeCycleDayNum(cyc.dueDay)) dueDay = sanitizeCycleDayNum(cyc.dueDay);
    else if (cyc && sanitizeCycleDayNum(cyc.dueDay)) dueDay = sanitizeCycleDayNum(cyc.dueDay);
    else if (syncedDueDay) dueDay = syncedDueDay;

    let closingDay = null;
    let closingEstimated = false;
    if (cyc && cyc.manualClosing && sanitizeCycleDayNum(cyc.closingDay)) closingDay = sanitizeCycleDayNum(cyc.closingDay);
    else if (cyc && sanitizeCycleDayNum(cyc.closingDay)) closingDay = sanitizeCycleDayNum(cyc.closingDay);
    else if (syncedCloseDay) closingDay = syncedCloseDay;
    else if (dueDay){
      closingDay = estimateClosingDay(dueDay);
      closingEstimated = true;
    }

    const rawManualAmt = cyc && cyc.manualBillAmount != null ? Number(cyc.manualBillAmount) : NaN;
    const manualBillAmount = isFinite(rawManualAmt) && rawManualAmt > 0.005 ? round2(Math.abs(rawManualAmt)) : null;
    const manualBillYm = (cyc && /^\d{4}-\d{2}$/.test(String(cyc.manualBillYm || ''))) ? String(cyc.manualBillYm) : '';

    return {
      brand,
      cardName: CARD_BRAND_NAMES[brand] || 'Cartão',
      dueDay,
      closingDay,
      closingEstimated,
      bills,
      syncedCard,
      manualBillAmount,
      manualBillYm
    };
  }

  function computeCardBillProjections(stateObj, ofDataObj, startYmArg, endYmArg, todayStrArg, opts){
    let startYm = startYmArg;
    let endYm = endYmArg;
    let todayStr = todayStrArg;
    let options = opts;
    // Suportar opts no 5º arg quando todayStrArg for omitido
    if (todayStrArg && typeof todayStrArg === 'object'){
      options = todayStrArg;
      todayStr = TODAY_STR;
    }
    // Permite chamada simplificada computeCardBillProjections(state, ofData, targetYm, todayStr[, opts])
    if (typeof endYmArg === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(endYmArg) && (!todayStrArg || typeof todayStrArg === 'object')){
      todayStr = endYmArg;
      endYm = startYmArg;
    }
    const includePaid = Boolean(options && options.includePaid === true);
    if (!startYm || !/^\d{4}-\d{2}$/.test(startYm)) return {};
    if (!endYm || !/^\d{4}-\d{2}$/.test(endYm)) endYm = startYm;
    if (!todayStr || !/^\d{4}-\d{2}-\d{2}$/.test(todayStr)) todayStr = TODAY_STR;
    if (!ofDataObj || typeof ofDataObj !== 'object') return {};

    const brandConfigs = {};
    let hasAnyConfigured = false;
    OWN_CARD_BRAND_KEYS.forEach(br => {
      const cfg = resolveBrandCycleConfig(br, ofDataObj);
      if (cfg.dueDay || cfg.bills.length > 0){
        brandConfigs[br] = cfg;
        hasAnyConfigured = true;
      }
    });
    if (!hasAnyConfigured) return {};

    const rules = Array.isArray(stateObj && stateObj.rules) ? stateObj.rules : [];
    const purchasesByBrandMonth = {};
    OWN_CARD_BRAND_KEYS.forEach(br => { purchasesByBrandMonth[br] = {}; });

    // Expandir compras pilar === 'cartao' de startYm - 2 até endYm
    let scanYm = ymAdd(startYm, -2);
    let scanGuard = 0;
    while (ymCompare(scanYm, endYm) <= 0 && scanGuard < 240){
      scanGuard++;
      rules.forEach(rule => {
        if (!rule || rule.pilar !== 'cartao' || !rule.startDate) return;
        const occ = getRuleOccurrenceForMonth(rule, scanYm);
        if (!occ || occ.amount <= 0.005) return;
        const br = resolveCardBrand(occ.cardName || rule.cardName || '');
        const cfg = brandConfigs[br];
        if (!cfg) return;

        let dueYm = '';
        if (rule.freq === 'once' && rule.billId){
          const byBillId = cfg.bills.find(b => b && b.id && String(b.id) === String(rule.billId));
          if (byBillId) dueYm = byBillId.dueDate.slice(0, 7);
        }
        if (!dueYm && rule.freq === 'once'){
          const explicitYm = String(rule.billYm || rule.billForecastDate || '').trim();
          if (/^\d{4}-\d{2}$/.test(explicitYm)) dueYm = explicitYm;
        }
        if (!dueYm && cfg.dueDay && cfg.closingDay){
          const occYm = occ.dateStr.slice(0, 7);
          const effClose = Math.min(cfg.closingDay, daysInMonth(occYm));
          const onOrBeforeClose = occ.day <= effClose;
          if (cfg.dueDay > cfg.closingDay){
            dueYm = onOrBeforeClose ? occYm : ymAdd(occYm, 1);
          } else {
            dueYm = onOrBeforeClose ? ymAdd(occYm, 1) : ymAdd(occYm, 2);
          }
        }
        if (!dueYm) return;
        purchasesByBrandMonth[br][dueYm] = round2((purchasesByBrandMonth[br][dueYm] || 0) + occ.amount);
      });
      scanYm = ymAdd(scanYm, 1);
    }

    // Determinar 1º vencimento ativo (>= todayStr) por bandeira p/ fatura manual sem mês explícito
    const firstActiveDueYmByBrand = {};
    const todayYm = todayStr.slice(0, 7);
    Object.keys(brandConfigs).forEach(br => {
      const cfg = brandConfigs[br];
      if (!cfg.dueDay) return;
      for (let off = 0; off <= 2; off++){
        const candYm = ymAdd(todayYm, off);
        const [y, m] = candYm.split('-').map(Number);
        const candDue = toDateStr(y, m, Math.min(cfg.dueDay, daysInMonth(candYm)));
        if (candDue >= todayStr){
          firstActiveDueYmByBrand[br] = candYm;
          break;
        }
      }
    });

    // Montar candidatas de fatura no intervalo [startYm .. endYm]
    const candidates = [];
    let cYm = startYm;
    let cGuard = 0;
    while (ymCompare(cYm, endYm) <= 0 && cGuard < 240){
      cGuard++;
      Object.keys(brandConfigs).forEach(br => {
        const cfg = brandConfigs[br];
        const pluggyBillsInMonth = cfg.bills.filter(b => b.dueDate.slice(0, 7) === cYm);
        if (pluggyBillsInMonth.length > 0){
          pluggyBillsInMonth.forEach(pluggyBill => {
            const billTotal = round2(pluggyBill.totalAmount);
            if (billTotal <= 0.01) return;
            candidates.push({
              brand: br,
              cardName: cfg.cardName,
              dueYm: cYm,
              dueDate: pluggyBill.dueDate,
              closeDate: pluggyBill.closeDate || '',
              billTotal,
              source: pluggyBill.source || 'pluggy',
              pluggyBill,
              cfg,
              sameMonthCount: pluggyBillsInMonth.length,
              paidFromAccount: 0
            });
          });
          return;
        }
        if (!cfg.dueDay) return;

        const [dy, dm] = cYm.split('-').map(Number);
        const dueDate = toDateStr(dy, dm, Math.min(cfg.dueDay, daysInMonth(cYm)));
        let closeDate = '';
        if (cfg.closingDay){
          const closeYm = cfg.dueDay > cfg.closingDay ? cYm : ymAdd(cYm, -1);
          const [cy, cm] = closeYm.split('-').map(Number);
          closeDate = toDateStr(cy, cm, Math.min(cfg.closingDay, daysInMonth(closeYm)));
        }

        const purchasesSum = round2(purchasesByBrandMonth[br][cYm] || 0);
        let billTotal = 0;
        let source = '';

        // Prioridade estrita (PROIBIDO somar currentBill + compras!)
        if (
          cfg.manualBillAmount !== null &&
          (cfg.manualBillYm === cYm || (!cfg.manualBillYm && firstActiveDueYmByBrand[br] === cYm))
        ){
          billTotal = cfg.manualBillAmount;
          source = 'manual';
        } else if (purchasesSum > 0.005){
          billTotal = purchasesSum;
          source = 'calc';
        } else if (
          br !== 'porto' &&
          cfg.syncedCard &&
          Number(cfg.syncedCard.currentBill) > 0.005 &&
          cfg.syncedCard.balanceDueDate &&
          String(cfg.syncedCard.balanceDueDate).slice(0, 7) === cYm
        ){
          billTotal = round2(Math.abs(Number(cfg.syncedCard.currentBill)));
          source = 'currentBill';
        }

        if (billTotal <= 0.01) return;

        candidates.push({
          brand: br,
          cardName: cfg.cardName,
          dueYm: cYm,
          dueDate,
          closeDate,
          billTotal,
          source,
          pluggyBill: null,
          cfg,
          sameMonthCount: 1,
          paidFromAccount: 0
        });
      });
      cYm = ymAdd(cYm, 1);
    }

    if (!candidates.length) return {};

    // Coletar pagamentos reais da conta corrente na janela [startYm - 1 .. endYm + 1]
    const accountPayments = [];
    let pYm = ymAdd(startYm, -1);
    const pEnd = ymAdd(endYm, 1);
    let pGuard = 0;
    while (ymCompare(pYm, pEnd) <= 0 && pGuard < 240){
      pGuard++;
      rules.forEach(rule => {
        if (!rule || !rule.startDate) return;
        if (rule.pilar === 'cartao' || rule.pilar === 'entrada' || rule.pilar === 'economia' || rule.pilar === 'transfer') return;
        const occ = getRuleOccurrenceForMonth(rule, pYm);
        if (!occ || occ.amount <= 0.005) return;
        if (!isInvoicePaymentItem(occ)) return;
        accountPayments.push({
          dateStr: occ.dateStr,
          amount: round2(occ.amount),
          brand: detectInvoicePaymentBrand(occ)
        });
      });
      pYm = ymAdd(pYm, 1);
    }

    // Conciliar cada pagamento da conta corrente com NO MÁXIMO 1 fatura (janela [-15, +10] dias, mesma bandeira)
    accountPayments.forEach(pay => {
      const inWindow = candidates.filter(cand => {
        const diff = signedDaysDiffIso(pay.dateStr, cand.dueDate);
        return diff >= -15 && diff <= 10;
      });
      if (!inWindow.length) return;
      let matching = [];
      if (pay.brand !== 'default'){
        matching = inWindow.filter(c => c.brand === pay.brand);
      } else {
        const distinctBrands = new Set(inWindow.map(c => c.brand));
        if (distinctBrands.size === 1) matching = inWindow;
      }
      if (!matching.length) return;
      matching.sort((a, b) => {
        const dA = Math.abs(signedDaysDiffIso(pay.dateStr, a.dueDate));
        const dB = Math.abs(signedDaysDiffIso(pay.dateStr, b.dueDate));
        if (dA !== dB) return dA - dB;
        return a.dueDate.localeCompare(b.dueDate);
      });
      matching[0].paidFromAccount = round2(matching[0].paidFromAccount + pay.amount);
    });

    // Gerar itens virtuais por mês
    const resultByMonth = {};
    candidates.forEach(cand => {
      const paidFromBills = cand.pluggyBill
        ? (cand.pluggyBill.isFullPaid ? cand.billTotal : round2(cand.pluggyBill.paidAmount || 0))
        : 0;
      const paidFromAccount = round2(cand.paidFromAccount || 0);
      const totalPaid = round2(Math.max(paidFromBills, paidFromAccount));
      const baseMeta = {
        ruleId: cand.sameMonthCount > 1
          ? ('card_bill_auto_' + cand.brand + '_' + cand.dueDate)
          : ('card_bill_auto_' + cand.brand + '_' + cand.dueYm),
        pilar: 'saida',
        desc: 'Fatura ' + cand.cardName,
        day: parseInt(cand.dueDate.slice(8, 10), 10),
        dateStr: cand.dueDate,
        dueDate: cand.dueDate,
        closeDate: cand.closeDate,
        isInstallment: false,
        isDailyAuto: false,
        isCardBillAuto: true,
        billBrand: cand.brand,
        billTotal: cand.billTotal,
        billPaid: totalPaid,
        billSource: cand.source,
        source: cand.source,
        billCloseDate: cand.closeDate,
        closingEstimated: Boolean(cand.cfg && cand.cfg.closingEstimated),
        closingDay: (cand.cfg && cand.cfg.closingDay) || null,
        dueDay: (cand.cfg && cand.cfg.dueDay) || null,
        categoria: 'Cartão de Crédito',
        cardName: cand.cardName,
        freq: 'once'
      };

      if (totalPaid >= cand.billTotal - 0.01){
        if (!includePaid) return;
        const paidItem = {
          ...baseMeta,
          amount: 0,
          signed: 0,
          badge: 'Paga',
          billStatus: 'paid',
          isPaid: true,
          isOverdueUnreconciled: false,
          status: 'pago'
        };
        if (!resultByMonth[cand.dueYm]) resultByMonth[cand.dueYm] = [];
        resultByMonth[cand.dueYm].push(paidItem);
        return;
      }

      const restante = round2(cand.billTotal - totalPaid);
      if (restante <= 0.01) return;

      // Se houve pagamento parcial mas já existe fatura fechada posterior (ciclo já rolou), não carregar saldo velho no fluxo
      if (totalPaid > 0.005){
        const hasNewerClosed = cand.cfg.bills.some(nb => nb && nb.dueDate > cand.dueDate && nb.closeDate && nb.closeDate <= todayStr) ||
          candidates.some(other => other.brand === cand.brand && other.dueDate > cand.dueDate && other.dueDate <= todayStr);
        if (hasNewerClosed){
          if (!includePaid) return;
          const rolledStatus = cand.dueDate < todayStr ? 'overdue' : 'partial';
          const rolledItem = {
            ...baseMeta,
            amount: restante,
            signed: 0,
            badge: rolledStatus === 'overdue' ? 'Vencida' : 'Saldo restante',
            billStatus: rolledStatus,
            isPaid: false,
            isOverdueUnreconciled: cand.dueDate <= todayStr,
            status: 'previsto'
          };
          if (!resultByMonth[cand.dueYm]) resultByMonth[cand.dueYm] = [];
          resultByMonth[cand.dueYm].push(rolledItem);
          return;
        }
      }

      const isDueToday = cand.dueDate === todayStr;
      const isPastDue = cand.dueDate < todayStr;
      const isOverdue = isPastDue || isDueToday;
      let badge = 'Prevista';
      let billStatus = 'forecast';
      if (isDueToday){
        badge = 'Vence hoje / pendente de conciliação';
        billStatus = 'due_today';
      } else if (isPastDue){
        badge = 'Vencida / pendente de conciliação';
        billStatus = 'overdue';
      } else if (totalPaid > 0.005){
        badge = 'Saldo restante';
        billStatus = 'partial';
      } else if (cand.closeDate && cand.closeDate <= todayStr){
        badge = 'Fechada';
        billStatus = 'closed';
      } else if (cand.source === 'pluggy' || cand.source === 'manual' || cand.source === 'currentBill' || (cand.closeDate && cand.closeDate > todayStr && cand.dueYm <= ymAdd(todayYm, 1))){
        badge = 'Aberta';
        billStatus = 'open';
      }

      const item = {
        ...baseMeta,
        amount: restante,
        signed: isOverdue ? 0 : -restante,
        badge,
        billStatus,
        isPaid: false,
        isOverdueUnreconciled: isOverdue,
        status: 'previsto'
      };

      if (!resultByMonth[cand.dueYm]) resultByMonth[cand.dueYm] = [];
      resultByMonth[cand.dueYm].push(item);
    });

    Object.keys(resultByMonth).forEach(ymKey => {
      resultByMonth[ymKey].sort((a, b) => {
        const cmp = String(a.dueDate || a.dateStr || '').localeCompare(String(b.dueDate || b.dateStr || ''));
        if (cmp !== 0) return cmp;
        return String(a.cardName || '').localeCompare(String(b.cardName || ''));
      });
    });

    return resultByMonth;
  }

  function isLoanRecordSettled(ln){
    if (!ln || typeof ln !== 'object') return true;
    const st = stripAccents(String(ln.status || '')).toUpperCase().trim();
    if (st && /^(PAID|PAID_OFF|SETTLED|CLOSED|LIQUIDATED|LIQUIDADO|QUITADO|ENCERRADO|CANCELLED|CANCELADO|FINISHED|COMPLETED)$/.test(st)){
      return true;
    }
    const rawOut = ln.outstandingBalance;
    if (rawOut !== null && rawOut !== undefined && rawOut !== '' && isFinite(Number(rawOut)) && Math.abs(Number(rawOut)) <= 0.005){
      return true;
    }
    const totalInst = Math.max(0, parseInt(ln.totalInstallments, 10) || 0);
    const paidInst = Math.max(0, parseInt(ln.paidInstallments, 10) || 0);
    const remInst = Math.max(0, parseInt(ln.remainingInstallments, 10) || 0);
    const pastDue = Math.max(0, parseInt(ln.pastDueInstallments, 10) || 0);
    if (totalInst > 0 && paidInst >= totalInst) return true;
    if (ln.remainingInstallments !== null && ln.remainingInstallments !== undefined && remInst === 0 && pastDue === 0) return true;
    return false;
  }

  function computeMonthlyLoansSummary(stateObj, ofDataObj, targetYm){
    const ym = (typeof targetYm === 'string' && /^\d{4}-\d{2}$/.test(targetYm)) ? targetYm : viewYm;
    const emptyRes = {
      ym,
      items: [],
      totalMonthInstallments: 0,
      includedTotal: 0,
      informativeTotal: 0,
      totalOutstandingDebt: 0,
      additionalCashImpact: 0
    };
    if (!ofDataObj || typeof ofDataObj !== 'object') return emptyRes;
    const loans = Array.isArray(ofDataObj.loans) ? ofDataObj.loans : [];
    if (!loans.length) return emptyRes;
    const loanOverrides = (ofDataObj.loanOverrides && typeof ofDataObj.loanOverrides === 'object') ? ofDataObj.loanOverrides : {};

    const rules = Array.isArray(stateObj && stateObj.rules) ? stateObj.rules : [];
    const monthOutOccs = [];
    rules.forEach(rule => {
      if (!rule || (rule.pilar !== 'saida' && rule.pilar !== 'diario')) return;
      const occ = getRuleOccurrenceForMonth(rule, ym);
      if (occ && occ.amount > 0.005){
        monthOutOccs.push({ rule, occ });
      }
    });

    const [ty, tm] = ym.split('-').map(Number);
    const maxD = daysInMonth(ym);
    const ofApi = getOfApi();
    const candidates = [];

    loans.forEach(ln => {
      if (isLoanRecordSettled(ln)) return;

      const linkedEntry = ln.ruleId ? (monthOutOccs.find(e => e.rule && e.rule.id === ln.ruleId) || null) : null;
      const nextDueStr = /^\d{4}-\d{2}-\d{2}$/.test(String(ln.nextDueDate || '')) ? String(ln.nextDueDate) : '';
      const totalInst = Math.max(0, parseInt(ln.totalInstallments, 10) || 0);
      const paidInst = Math.max(0, parseInt(ln.paidInstallments, 10) || 0);
      const remInst = Math.max(0, parseInt(ln.remainingInstallments, 10) || 0);
      const pastDue = Math.max(0, parseInt(ln.pastDueInstallments, 10) || 0);
      const outstandingBalance = round2(Math.abs(Number(ln.outstandingBalance) || 0));

      let inSchedule = false;
      let monthOffset = 0;
      let dueDate = '';
      if (nextDueStr){
        const startYm = nextDueStr.slice(0, 7);
        const [sy, sm] = startYm.split('-').map(Number);
        monthOffset = (ty - sy) * 12 + (tm - sm);
        const effRem = remInst > 0 ? remInst : (pastDue > 0 || outstandingBalance > 0.005 ? 1 : 0);
        if (monthOffset >= 0 && monthOffset < effRem){
          inSchedule = true;
          const anchorDay = parseInt(nextDueStr.slice(8, 10), 10) || 1;
          dueDate = toDateStr(ty, tm, Math.min(anchorDay, maxD));
        }
      }
      if (!dueDate && linkedEntry){
        dueDate = linkedEntry.occ.dateStr;
      }

      const balloonsInMonth = (Array.isArray(ln.balloonPayments) ? ln.balloonPayments : [])
        .filter(bp => bp && /^\d{4}-\d{2}-\d{2}$/.test(String(bp.dueDate || '')) && String(bp.dueDate).slice(0, 7) === ym && Number(bp.amount) > 0.005)
        .map(bp => ({ dueDate: String(bp.dueDate), amount: round2(Math.abs(Number(bp.amount))) }));
      const balloonMonthTotal = round2(balloonsInMonth.reduce((acc, bp) => acc + bp.amount, 0));

      if (!inSchedule && !linkedEntry && !balloonsInMonth.length) return;
      if (!dueDate && balloonsInMonth.length) dueDate = balloonsInMonth[0].dueDate;

      // Prioridade estrita da parcela: loanOverrides -> ln.installmentAmount -> fallback resolveLoanInstallmentAmount
      const ovObj = ln.id && loanOverrides[ln.id] && typeof loanOverrides[ln.id] === 'object' ? loanOverrides[ln.id] : null;
      const ovVal = ovObj && ovObj.installmentAmount != null ? round2(Math.abs(Number(ovObj.installmentAmount))) : 0;
      const lnVal = ln.installmentAmount != null && isFinite(Number(ln.installmentAmount)) ? round2(Math.abs(Number(ln.installmentAmount))) : 0;

      let installmentAmount = 0;
      let installmentSource = 'estimated';
      let installmentSourceLabel = '~ Estimado';

      if (ovVal > 0.005){
        installmentAmount = ovVal;
        installmentSource = 'manual';
        installmentSourceLabel = 'Manual';
      } else if (lnVal > 0.005){
        installmentAmount = lnVal;
        installmentSource = ln.installmentSource || 'estimated';
        installmentSourceLabel = ln.installmentSourceLabel ||
          (installmentSource === 'manual' ? 'Manual' : (installmentSource === 'releases' ? 'Real / releases' : '~ Estimado'));
      } else if (ofApi && typeof ofApi.resolveLoanInstallmentAmount === 'function'){
        const resolved = ofApi.resolveLoanInstallmentAmount(ln, null);
        if (resolved && Number(resolved.amount) > 0.005){
          installmentAmount = round2(Math.abs(Number(resolved.amount)));
          installmentSource = resolved.source || 'estimated';
          installmentSourceLabel = resolved.sourceLabel || (installmentSource === 'releases' ? 'Real / releases' : '~ Estimado');
        }
      }

      const regularDue = (inSchedule || linkedEntry) ? installmentAmount : 0;
      const monthAmount = round2(regularDue + balloonMonthTotal);
      if (monthAmount <= 0.005) return;

      let installmentLabel = '';
      if (totalInst > 0 && (inSchedule || linkedEntry)){
        const curNum = Math.min(totalInst, Math.max(1, paidInst + 1 + Math.max(0, monthOffset)));
        installmentLabel = `${curNum}/${totalInst}`;
      } else if (remInst > 0 && (inSchedule || linkedEntry)){
        installmentLabel = `${Math.max(1, remInst - Math.max(0, monthOffset))} rest.`;
      }

      candidates.push({
        id: String(ln.id || ''),
        ruleId: String(ln.ruleId || ''),
        name: String(ln.name || 'Empréstimo'),
        institution: String(ln.institution || ''),
        dueDate: dueDate || toDateStr(ty, tm, 1),
        amount: monthAmount,
        installmentAmount: regularDue > 0.005 ? regularDue : installmentAmount,
        balloonMonthTotal,
        balloonsInMonth,
        allBalloons: Array.isArray(ln.balloonPayments) ? ln.balloonPayments : [],
        installmentSource,
        installmentSourceLabel,
        installmentLabel,
        totalInstallments: totalInst,
        paidInstallments: paidInst,
        remainingInstallments: remInst,
        pastDueInstallments: pastDue,
        outstandingBalance,
        cetAnnual: ln.cetAnnual != null ? Number(ln.cetAnnual) : null,
        includedInOutflows: false,
        matchedRuleId: '',
        matchType: 'none'
      });
    });

    // Match 1-para-1 em 2 passes: (1) exato por ruleId; (2) semântico por valor <= 0.05 + categoria/termo
    const usedRuleIds = new Set();

    // Passo 1: match exato por r.id === ln.ruleId
    candidates.forEach(item => {
      if (!item.ruleId) return;
      const exact = monthOutOccs.find(e => e.rule && e.rule.id === item.ruleId && !usedRuleIds.has(e.rule.id));
      if (exact){
        usedRuleIds.add(exact.rule.id);
        item.includedInOutflows = true;
        item.matchedRuleId = exact.rule.id;
        item.matchType = 'exact';
      }
    });

    // Passo 2: match semântico 1-para-1 para não casados
    const loanTermRe = /\b(emprest|financ|parcela|consignad|credito\s*pessoal|ccb|cdc|prestacao|loan)\b/i;
    candidates.forEach(item => {
      if (item.includedInOutflows) return;
      const instNorm = stripAccents(item.institution || '').toLowerCase().trim();
      const itemDay = parseInt(String(item.dueDate || '').slice(8, 10), 10) || 1;
      const eligible = monthOutOccs.filter(e => {
        if (!e.rule || usedRuleIds.has(e.rule.id)) return false;
        const amtDiff = Math.min(
          Math.abs(round2(e.occ.amount) - round2(item.installmentAmount)),
          Math.abs(round2(e.occ.amount) - round2(item.amount))
        );
        if (amtDiff > 0.05) return false;
        const catNorm = stripAccents(e.occ.categoria || '').toLowerCase().trim();
        const descNorm = stripAccents(e.occ.desc || '').toLowerCase();
        return catNorm === 'emprestimos' || loanTermRe.test(descNorm);
      });
      if (!eligible.length) return;
      eligible.sort((a, b) => {
        const aHasInst = instNorm && stripAccents(a.occ.desc || '').toLowerCase().includes(instNorm) ? 0 : 1;
        const bHasInst = instNorm && stripAccents(b.occ.desc || '').toLowerCase().includes(instNorm) ? 0 : 1;
        if (aHasInst !== bHasInst) return aHasInst - bHasInst;
        const dA = Math.abs((a.occ.day || 1) - itemDay);
        const dB = Math.abs((b.occ.day || 1) - itemDay);
        return dA - dB;
      });
      const chosen = eligible[0];
      usedRuleIds.add(chosen.rule.id);
      item.includedInOutflows = true;
      item.matchedRuleId = chosen.rule.id;
      item.matchType = 'semantic';
    });

    candidates.sort((a, b) => {
      const cmp = String(a.dueDate || '').localeCompare(String(b.dueDate || ''));
      if (cmp !== 0) return cmp;
      return String(a.name || '').localeCompare(String(b.name || ''));
    });

    const totalMonthInstallments = round2(candidates.reduce((acc, it) => acc + it.amount, 0));
    const includedTotal = round2(candidates.filter(it => it.includedInOutflows).reduce((acc, it) => acc + it.amount, 0));
    const informativeTotal = round2(candidates.filter(it => !it.includedInOutflows).reduce((acc, it) => acc + it.amount, 0));
    const totalOutstandingDebt = round2(candidates.reduce((acc, it) => acc + it.outstandingBalance, 0));

    return {
      ym,
      items: candidates,
      totalMonthInstallments,
      includedTotal,
      informativeTotal,
      totalOutstandingDebt,
      additionalCashImpact: 0
    };
  }

  function simulateTimeline(customState, targetYm, minStartYm, ofDataOverride){
    const s = customState;
    const baseRef = s.baseMonth || CURRENT_YM;
    let startYm = baseRef;
    if (ymCompare(targetYm, startYm) < 0) startYm = targetYm;
    if (minStartYm && ymCompare(minStartYm, startYm) < 0) startYm = minStartYm;
    const endYm = ymCompare(targetYm, startYm) >= 0 ? targetYm : startYm;
    let runningBalance = startYm === baseRef ? (Number(s.baseBalance) || 0) : 0;

    const ofData = ofDataOverride !== undefined ? ofDataOverride : readOpenFinanceData();
    const cardBillsByMonth = computeCardBillProjections(s, ofData, startYm, endYm, TODAY_STR);

    const monthsMap = {};
    let cursorYm = startYm;

    while (ymCompare(cursorYm, endYm) <= 0){
      if (cursorYm === baseRef){
        runningBalance = Number(s.baseBalance) || 0;
      }
      const opening = runningBalance;
      const totalDays = daysInMonth(cursorYm);
      const [cy, cm] = cursorYm.split('-').map(Number);

      // Collect rule items per day
      const itemsByDay = {};
      for (let d = 1; d <= totalDays; d++) itemsByDay[d] = [];

      s.rules.forEach(rule => {
        const occ = getRuleOccurrenceForMonth(rule, cursorYm);
        if (occ) itemsByDay[occ.day].push(occ);
      });

      // Inject virtual card bills by cycle (dueDate)
      const monthBills = cardBillsByMonth[cursorYm] || [];
      monthBills.forEach(bItem => {
        if (bItem && itemsByDay[bItem.day]){
          itemsByDay[bItem.day].push(bItem);
        }
      });

      // Add daily variable budget if active
      if (s.dailyBudget > 0 && s.dailyMode !== 'off'){
        for (let d = 1; d <= totalDays; d++){
          const ds = toDateStr(cy, cm, d);
          if (s.skippedDailyDates.includes(ds)) continue;
          if (s.dailyMode === 'from_today' && ds < TODAY_STR) continue;
          itemsByDay[d].push({
            ruleId: 'daily_auto',
            pilar: 'diario',
            desc: 'Orçamento diário previsto',
            amount: Number(s.dailyBudget),
            signed: -Math.abs(Number(s.dailyBudget)),
            day: d,
            dateStr: ds,
            badge: 'Previsto',
            isDailyAuto: true
          });
        }
      }

      let sumEntradas = 0;
      let sumSaidas = 0;
      let sumEconomias = 0;
      let sumDiarios = 0;
      let sumCartao = 0;
      const days = [];

      for (let d = 1; d <= totalDays; d++){
        const ds = toDateStr(cy, cm, d);
        const dt = new Date(cy, cm - 1, d);
        const wk = WEEK_PT[dt.getDay()];
        const items = itemsByDay[d];
        let delta = 0;

        items.forEach(it => {
          // Transferência Interna: impacto líquido R$ 0,00 (fora de entradas/saídas/economias/diários/cartão/delta/saldo)
          if (it.pilar === 'transfer') return;
          delta += it.signed;
          if (it.pilar === 'entrada') sumEntradas += it.amount;
          else if (it.pilar === 'saida'){
            if (!it.isOverdueUnreconciled) sumSaidas += it.amount;
          }
          else if (it.pilar === 'cartao') sumCartao += it.amount;
          else if (it.pilar === 'economia') sumEconomias += it.amount;
          else if (it.pilar === 'diario') sumDiarios += it.amount;
        });

        runningBalance = Math.round((runningBalance + delta) * 100) / 100;
        days.push({
          day: d,
          dateStr: ds,
          wk,
          items,
          delta: Math.round(delta * 100) / 100,
          balance: runningBalance
        });
      }

      monthsMap[cursorYm] = {
        ym: cursorYm,
        opening: Math.round(opening * 100) / 100,
        closing: runningBalance,
        sumEntradas: Math.round(sumEntradas * 100) / 100,
        sumSaidas: Math.round(sumSaidas * 100) / 100,
        sumEconomias: Math.round(sumEconomias * 100) / 100,
        sumDiarios: Math.round(sumDiarios * 100) / 100,
        sumCartao: Math.round(sumCartao * 100) / 100,
        days
      };

      cursorYm = ymAdd(cursorYm, 1);
    }

    return monthsMap;
  }

  const FIN_TAB_META = {
    dia: {
      title: 'Previsão Dia a Dia',
      sub: 'Visibilidade do saldo futuro dia a dia com controle de entradas, saídas e diários.'
    },
    resumo: {
      title: 'Resumo & Mês a Mês',
      sub: 'Acompanhe a evolução mensal do seu saldo projetado e o balanço consolidado.'
    },
    economias: {
      title: 'Economias',
      sub: 'Gerencie suas caixinhas, metas de reserva e lançamentos recorrentes.'
    },
    openfinance: {
      title: 'Ajustes',
      sub: 'Sincronize contas e cartões (Meu Pluggy), concilie saldo real, importe extratos e gerencie backup e Google Sheets.'
    }
  };

  function updateBannerMeta(){
    const meta = FIN_TAB_META[activeTab] || FIN_TAB_META.dia;
    const tEl = document.getElementById('finTitle');
    const sEl = document.getElementById('finSub');
    if (tEl) tEl.textContent = meta.title;
    if (sEl) sEl.textContent = meta.sub;
  }

  function getOpeningSubtitle(ym){
    const baseRef = state.baseMonth || CURRENT_YM;
    const cmp = ymCompare(ym, baseRef);
    if (cmp === 0) return 'Saldo base definido';
    if (cmp > 0) return 'Transporte de ' + formatMonthShort(ymAdd(ym, -1));
    return 'Anterior à base (' + formatMonthShort(baseRef) + ')';
  }

  // ===== RENDERING =====
  function renderAll(){
    updateBannerMeta();
    syncMonthPicker();
    if (!selectedDateStr.startsWith(viewYm)){
      selectedDateStr = viewYm === CURRENT_YM ? TODAY_STR : `${viewYm}-01`;
    }

    const horizonYm = ymAdd(viewYm, 11);
    const timeline = simulateTimeline(state, horizonYm, viewYm);
    const monthData = timeline[viewYm];

    renderDiaTab(monthData);
    if (activeTab === 'resumo') renderResumoTab(timeline);
    if (activeTab === 'economias'){
      renderEconomiasTab();
      renderRecRulesCard();
    }
    if (activeTab === 'openfinance' && window.FinOpenFinance){
      window.FinOpenFinance.render();
    }
  }

  function renderDiaTab(monthData){
    const totalOutAll = monthData.sumSaidas + monthData.sumEconomias + monthData.sumDiarios;
    const perf = monthData.closing - monthData.opening;
    const ccKpiPill = monthData.sumCartao > 0
      ? `<button type="button" class="kpi-cc-pill" data-quick-pilar="cartao" title="Filtrar compras no cartão de crédito">💳 Cartão: ${formatBRL(monthData.sumCartao)}</button>`
      : '';

    document.getElementById('kpiDia').innerHTML = `
      <div class="kpi">
        <div class="k-head">
          <div class="k-lbl">Saldo Inicial</div>
          <button type="button" class="k-edit-btn" data-edit-opening="1" title="Definir saldo inicial deste mês">✎ Editar</button>
        </div>
        <div class="k-val ${monthData.opening < 0 ? 'c-red' : ''}">${formatBRL(monthData.opening)}</div>
        <div class="k-sub">${getOpeningSubtitle(viewYm)}</div>
      </div>
      <div class="kpi">
        <div class="k-lbl">Entradas</div>
        <div class="k-val c-green">${formatBRL(monthData.sumEntradas)}</div>
        <div class="k-sub">Receitas &amp; resgates</div>
      </div>
      <div class="kpi">
        <div class="k-lbl">Saídas &amp; Economias</div>
        <div class="k-val c-red">${formatBRL(totalOutAll)}</div>
        <div class="k-sub">Fixas, diários &amp; aportes</div>
        ${ccKpiPill}
      </div>
      <div class="kpi">
        <div class="k-lbl">Saldo Previsto no Fim</div>
        <div class="k-val ${monthData.closing >= 0 ? 'c-green' : 'c-red'}">${formatBRL(monthData.closing)}</div>
        <div class="k-sub">${perf >= 0 ? 'Superávit de ' + formatBRL(perf) : 'Déficit de ' + formatBRL(Math.abs(perf))}</div>
      </div>
    `;

    // Populate dynamic filter selects (categories, cards, installments)
    const catsMap = new Map();
    const cardsSet = new Set();
    let hasInstallmentsInMonth = false;
    monthData.days.forEach(d => {
      d.items.forEach(it => {
        if (!it.isDailyAuto){
          const cat = getItemCategory(it);
          const ck = normalizeKey(cat);
          if (!catsMap.has(ck)) catsMap.set(ck, cat);
        }
        if (it.pilar === 'cartao'){
          cardsSet.add(it.cardName || 'Cartão');
        }
        if (it.isInstallment) hasInstallmentsInMonth = true;
      });
    });

    const catSel = document.getElementById('finCatFilter');
    if (catSel){
      const catNames = Array.from(catsMap.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'));
      if (filterState.categoria && !catsMap.has(normalizeKey(filterState.categoria))){
        catNames.unshift(filterState.categoria);
      }
      catSel.innerHTML = `<option value="">Todas categorias</option>` +
        catNames.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
      catSel.value = filterState.categoria;
    }

    const cardSel = document.getElementById('finCardFilter');
    if (cardSel){
      const cardNames = Array.from(cardsSet).sort((a, b) => a.localeCompare(b, 'pt-BR'));
      if (filterState.card && !cardsSet.has(filterState.card)){
        cardNames.unshift(filterState.card);
      }
      cardSel.hidden = cardNames.length === 0 && !filterState.card;
      cardSel.innerHTML = `<option value="">Todos os cartões</option>` +
        cardNames.map(c => `<option value="${escapeHtml(c)}">💳 ${escapeHtml(c)}</option>`).join('');
      cardSel.value = filterState.card;
    }

    const instBtn = document.getElementById('finInstFilter');
    if (instBtn){
      instBtn.hidden = !hasInstallmentsInMonth && !filterState.onlyInstallments;
    }
    syncFilterControlsUI();

    const filtering = hasActiveFilters();
    let matchedItemsCount = 0;
    let matchedItemsTotal = 0;
    const rowsHtml = [];

    monthData.days.forEach(d => {
      const isToday = d.dateStr === TODAY_STR;
      const isSelected = d.dateStr === selectedDateStr;
      const visibleItems = filtering ? d.items.filter(matchesFilters) : d.items;

      if (filtering && !visibleItems.length) return;

      visibleItems.forEach(it => {
        matchedItemsCount++;
        matchedItemsTotal = round2(matchedItemsTotal + it.amount);
      });

      let lancHtml = '';
      if (!visibleItems.length){
        lancHtml = `<span class="empty-dash">—</span>`;
      } else {
        lancHtml = visibleItems.map(it => {
          const isCartao = it.pilar === 'cartao';
          const catLabel = getItemCategory(it);
          const showCatPill = !it.isDailyAuto && catLabel && catLabel !== 'Outros';
          const catPillHtml = showCatPill
            ? `<button type="button" class="cat-pill" data-filter-cat="${escapeHtml(catLabel)}" title="Filtrar categoria ${escapeHtml(catLabel)}">${escapeHtml(catLabel)}</button>`
            : '';

          if (isCartao){
            const brand = resolveCardBrand(it.cardName);
            const cardDisplay = it.cardName || 'Cartão';
            const tagHtml = it.isInstallment
              ? `<span class="lanc-tag inst-badge">${escapeHtml(it.badge)}</span>`
              : (it.badge === 'Fixo'
                ? `<span class="lanc-tag">${escapeHtml(it.badge)}</span>`
                : `<span class="lanc-tag is-once">${escapeHtml(it.badge)}</span>`);
            return `
              <div class="lanc-item is-cartao" data-card-brand="${escapeHtml(brand)}">
                <div class="lanc-head">
                  <span class="cc-icon" aria-hidden="true">💳</span>
                  <span class="lanc-title">${escapeHtml(it.desc)}</span>
                </div>
                <div class="lanc-meta-row">
                  <div class="lanc-pills">
                    <button type="button" class="card-pill cc-pill" data-card-brand="${escapeHtml(brand)}" data-filter-card="${escapeHtml(cardDisplay)}" title="Filtrar por cartão ${escapeHtml(cardDisplay)}">💳 ${escapeHtml(cardDisplay)}</button>
                    ${tagHtml}
                    ${catPillHtml}
                  </div>
                  <span class="lanc-val c-cc">${formatBRL(it.amount)}</span>
                </div>
              </div>
            `;
          }

          if (it.isCardBillAuto){
            const brand = it.billBrand || resolveCardBrand(it.cardName);
            const cardDisplay = it.cardName || 'Cartão';
            const stCls = it.isOverdueUnreconciled
              ? 'is-overdue'
              : (it.badge === 'Fechada' ? 'is-closed' : (it.badge === 'Saldo restante' ? 'is-partial' : ''));
            const valHtml = it.isOverdueUnreconciled
              ? `<span class="lanc-val c-amber" title="Vencida sem baixa na conta — não descontada do saldo de hoje">${formatBRL(it.amount)}</span>`
              : `<span class="lanc-val c-red">-${formatBRL(it.amount)}</span>`;
            return `
              <div class="lanc-item is-card-bill ${it.isOverdueUnreconciled ? 'is-overdue' : ''}" data-card-brand="${escapeHtml(brand)}">
                <div class="lanc-head">
                  <span class="dot dot-saida"></span>
                  <span class="lanc-title">${escapeHtml(it.desc)}</span>
                </div>
                <div class="lanc-meta-row">
                  <div class="lanc-pills">
                    <span class="card-pill cc-pill" data-card-brand="${escapeHtml(brand)}">💳 ${escapeHtml(cardDisplay)}</span>
                    <span class="lanc-tag bill-status ${stCls}">${escapeHtml(it.badge)}</span>
                  </div>
                  ${valHtml}
                </div>
              </div>
            `;
          }

          if (it.pilar === 'transfer'){
            const routeHtml = transferRouteHtml(it);
            return `
              <div class="lanc-item is-transfer">
                <div class="lanc-head">
                  <span class="tr-icon" aria-hidden="true">⇄</span>
                  <span class="lanc-title">${escapeHtml(it.desc)}</span>
                </div>
                <div class="lanc-meta-row">
                  <div class="lanc-pills">
                    <span class="tr-pill">⇄ Transferência</span>
                    ${routeHtml}
                  </div>
                  <span class="lanc-val c-transfer">${formatBRL(it.amount)}</span>
                </div>
                <div class="tr-note">Não altera saldo consolidado</div>
              </div>
            `;
          }

          const valCls = it.signed >= 0 ? 'c-green' : (it.pilar === 'economia' ? 'c-amber' : (it.pilar === 'diario' ? 'c-purple' : 'c-red'));
          const safePilar = ['entrada', 'saida', 'economia', 'diario'].includes(it.pilar) ? it.pilar : 'saida';
          const tagCls = it.isInstallment ? 'lanc-tag inst-badge' : (it.badge === 'Único' ? 'lanc-tag is-once' : 'lanc-tag');
          return `
            <div class="lanc-item">
              <div class="lanc-head">
                <span class="dot dot-${escapeHtml(safePilar)}"></span>
                <span class="lanc-title">${escapeHtml(it.desc)}</span>
              </div>
              <div class="lanc-meta-row">
                <div class="lanc-pills">
                  <span class="${tagCls}">${escapeHtml(it.badge)}</span>
                  ${catPillHtml}
                </div>
                <span class="lanc-val ${valCls}">${it.signed >= 0 ? '+' : '-'}${formatBRL(it.amount)}</span>
              </div>
            </div>
          `;
        }).join('');
      }

      const dayDelta = filtering
        ? visibleItems.reduce((acc, it) => acc + it.signed, 0)
        : d.delta;

      const varCls = dayDelta > 0 ? 'c-green' : (dayDelta < 0 ? 'c-red' : 'empty-dash');
      const salCls = d.balance < 0 ? 'sal-neg' : (d.delta > 0 ? 'sal-boost' : 'sal-pos');

      rowsHtml.push(`
        <tr data-date="${d.dateStr}" class="${isToday ? 'today-row' : ''} ${isSelected ? 'selected-row' : ''}">
          <td class="td-dia">
            <div><span class="d-num">${String(d.day).padStart(2,'0')}</span><span class="d-wk">${d.wk}</span></div>
            ${isToday ? '<span class="badge-hoje">HOJE</span>' : ''}
          </td>
          <td class="td-lanc">${lancHtml}</td>
          <td class="td-var ${varCls}">${formatSignedBRL(dayDelta)}</td>
          <td class="td-sal ${salCls}">${formatBRL(d.balance)}</td>
        </tr>
      `);
    });

    // Active filter strip
    const stripEl = document.getElementById('activeFilterStrip');
    if (stripEl){
      if (!filtering){
        stripEl.hidden = true;
        stripEl.innerHTML = '';
      } else {
        const pilarNames = { entrada: 'Entradas', saida: 'Saídas', cartao: '💳 Cartão', economia: 'Economias', diario: 'Diários', transfer: '⇄ Transferências' };
        const pills = [];
        if (filterState.pilar !== 'todos'){
          pills.push(`<button type="button" class="af-pill" data-clear-filter="pilar">${escapeHtml(pilarNames[filterState.pilar] || filterState.pilar)} &times;</button>`);
        }
        if (filterState.search.trim()){
          pills.push(`<button type="button" class="af-pill" data-clear-filter="search">Busca: "${escapeHtml(filterState.search.trim())}" &times;</button>`);
        }
        if (filterState.categoria){
          pills.push(`<button type="button" class="af-pill" data-clear-filter="categoria">Cat.: ${escapeHtml(filterState.categoria)} &times;</button>`);
        }
        if (filterState.card){
          pills.push(`<button type="button" class="af-pill" data-clear-filter="card">💳 ${escapeHtml(filterState.card)} &times;</button>`);
        }
        if (filterState.onlyInstallments){
          pills.push(`<button type="button" class="af-pill" data-clear-filter="installments">Parcelados &times;</button>`);
        }
        stripEl.hidden = false;
        stripEl.innerHTML = `
          <span class="af-summary">Mostrando ${matchedItemsCount} lançamento${matchedItemsCount === 1 ? '' : 's'} &middot; Total: ${formatBRL(matchedItemsTotal)}</span>
          <div class="af-pills">
            ${pills.join('')}
            <button type="button" class="btn btn-sm" id="btnClearAllFilters" data-clear-all-filters="1">Limpar filtros</button>
          </div>
        `;
      }
    }

    const tbody = document.getElementById('tbodyDias');
    if (filtering && !rowsHtml.length){
      tbody.innerHTML = `
        <tr class="empty-filter-row">
          <td colspan="4">
            <div style="margin-bottom:8px;font-weight:600">Nenhum lançamento encontrado para os filtros ativos neste mês.</div>
            <button type="button" class="btn btn-brand btn-sm" data-clear-all-filters="1">Limpar filtros</button>
          </td>
        </tr>
      `;
    } else {
      tbody.innerHTML = rowsHtml.join('');
    }

    renderDesktopInspector(monthData);
  }

  function transferRouteHtml(it){
    const from = normalizeOwnAccountName(it && it.fromAccount);
    const to = normalizeOwnAccountName(it && it.toAccount);
    if (!from || !to) return '';
    return `<span class="lanc-tag tr-route">${escapeHtml(from)} → ${escapeHtml(to)}</span>`;
  }

  function renderCatSpendCard(monthData){
    const el = document.getElementById('catSpendCard');
    if (!el) return;

    const hasCartao = monthData.sumCartao > 0;
    if (!hasCartao && catScope === 'cartao') catScope = 'todos';

    const grouped = new Map();
    let excludedInvCount = 0;
    let excludedInvSum = 0;

    monthData.days.forEach(d => {
      d.items.forEach(it => {
        if (it.isDailyAuto || it.pilar === 'entrada' || it.pilar === 'economia' || it.pilar === 'transfer') return;
        if (catScope === 'conta' && (it.pilar === 'cartao' || (it.isCardBillAuto && it.signed === 0))) return;
        if (catScope === 'cartao' && it.pilar !== 'cartao') return;
        if (catScope === 'todos' && hasCartao && (isInvoicePaymentItem(it) || it.isCardBillAuto)){
          if (!it.isOverdueUnreconciled){
            excludedInvCount++;
            excludedInvSum = round2(excludedInvSum + it.amount);
          }
          return;
        }
        if (it.isCardBillAuto && it.isOverdueUnreconciled) return;
        const cat = getItemCategory(it);
        const key = normalizeKey(cat);
        const cur = grouped.get(key) || { cat, total: 0, count: 0 };
        cur.total = round2(cur.total + it.amount);
        cur.count++;
        grouped.set(key, cur);
      });
    });

    const entries = Array.from(grouped.values()).sort((a, b) => b.total - a.total);
    const grandTotal = round2(entries.reduce((acc, e) => acc + e.total, 0));
    const shown = catExpanded ? entries : entries.slice(0, 6);
    const activeCatKey = normalizeKey(filterState.categoria);

    const scopeHtml = `
      <div class="cat-scope-tabs" role="tablist" aria-label="Escopo de gastos por categoria">
        <button type="button" class="cat-scope-btn ${catScope === 'todos' ? 'active' : ''}" data-cat-scope="todos">Todos</button>
        <button type="button" class="cat-scope-btn ${catScope === 'conta' ? 'active' : ''}" data-cat-scope="conta">Conta</button>
        ${hasCartao ? `<button type="button" class="cat-scope-btn ${catScope === 'cartao' ? 'active' : ''}" data-cat-scope="cartao">💳 Cartão</button>` : ''}
      </div>
    `;

    let barsHtml = '';
    if (!entries.length){
      barsHtml = `<p style="font-size:12px;color:var(--muted);margin:6px 0 2px">Sem gastos categorizados neste recorte.</p>`;
    } else {
      barsHtml = `<div class="cat-bars">` + shown.map(entry => {
        const pct = grandTotal > 0 ? Math.round((entry.total / grandTotal) * 100) : 0;
        const barW = grandTotal > 0 ? Math.max(4, Math.round((entry.total / grandTotal) * 100)) : 0;
        const isActive = Boolean(activeCatKey && normalizeKey(entry.cat) === activeCatKey);
        const isDimmed = Boolean(activeCatKey && !isActive);
        return `
          <button type="button" class="cat-bar-row ${isActive ? 'is-active' : ''} ${isDimmed ? 'is-dimmed' : ''}" data-cat-widget-select="${escapeHtml(entry.cat)}" title="Ver lançamentos de ${escapeHtml(entry.cat)} em Previsão Dia a Dia">
            <div class="cat-bar-top">
              <span class="cat-bar-name">${escapeHtml(entry.cat)}</span>
              <span class="cat-bar-val"><span class="cat-bar-pct">${pct}%</span>${formatBRL(entry.total)}</span>
            </div>
            <div class="cat-bar-track"><div class="cat-bar-fill" style="width:${barW}%"></div></div>
          </button>
        `;
      }).join('') + `</div>`;
    }

    const moreBtnHtml = entries.length > 6
      ? `<button type="button" class="cat-more-btn" data-toggle-cat-more="1">${catExpanded ? 'Mostrar menos' : `Ver todas (${entries.length})`}</button>`
      : '';

    const antiDupHtml = excludedInvCount > 0
      ? `<div class="cat-anti-dup-note">⇄ ${excludedInvCount} pag. de fatura (${formatBRL(excludedInvSum)}) fora das categorias p/ evitar dupla contagem</div>`
      : '';

    el.innerHTML = `
      <div class="cat-head">
        <div class="cat-head-title">
          <span>Gastos por Categoria</span>
          <span class="cat-total-badge">${formatBRL(grandTotal)}</span>
        </div>
        <button type="button" class="cat-collapse-btn" data-toggle-cat-collapse="1" aria-expanded="${catMobileCollapsed ? 'false' : 'true'}">${catMobileCollapsed ? 'Expandir ▾' : 'Recolher ▴'}</button>
      </div>
      <div class="cat-spend-body"${catMobileCollapsed ? ' hidden' : ''}>
        ${scopeHtml}
        ${barsHtml}
        ${moreBtnHtml}
        ${antiDupHtml}
      </div>
    `;
  }

  function buildDayDetailHtml(dayObj){
    const dt = parseDateStr(dayObj.dateStr);
    const title = `${String(dayObj.day).padStart(2,'0')}/${String(dt.getMonth()+1).padStart(2,'0')}/${dt.getFullYear()} (${dayObj.wk})`;
    const isSkippedDaily = state.skippedDailyDates.includes(dayObj.dateStr);
    const hasAutoDaily = dayObj.items.some(i => i.isDailyAuto);

    let itemsHtml = '';
    if (!dayObj.items.length){
      itemsHtml = `<p style="font-size:13px;color:var(--muted);margin:10px 0">Nenhum lançamento previsto para este dia.</p>`;
    } else {
      itemsHtml = `<div class="insp-list">` + dayObj.items.map(it => {
        const isCartao = it.pilar === 'cartao';
        const safeDate = escapeHtml(dayObj.dateStr);
        const safeRuleId = escapeHtml(it.ruleId);
        const actionBtn = it.isCardBillAuto
          ? `<button type="button" class="btn btn-sm" data-open-card-cycles="${escapeHtml(it.billBrand || '')}">⚙ Configurar ciclo</button>`
          : (it.isDailyAuto
            ? `<button class="btn btn-edit btn-sm" data-edit-daily-budget="1">Editar</button><button class="btn btn-sm" data-toggle-daily="${safeDate}">Pausar hoje</button><button class="btn btn-red btn-sm" data-del-daily-budget="1">Excluir</button>`
            : `<button class="btn btn-edit btn-sm" data-edit-rule="${safeRuleId}" data-occ-date="${safeDate}">Editar</button><button class="btn btn-red btn-sm" data-del-rule="${safeRuleId}" data-occ-date="${safeDate}">Excluir</button>`);

        if (it.isCardBillAuto){
          const brand = it.billBrand || resolveCardBrand(it.cardName);
          const cardDisplay = it.cardName || 'Cartão';
          const overdueHint = it.isOverdueUnreconciled
            ? ' &bull; <span>Não altera saldo de hoje até conciliar pagamento</span>'
            : '';
          return `
            <div class="insp-item is-card-bill ${it.isOverdueUnreconciled ? 'is-overdue' : ''}" data-card-brand="${escapeHtml(brand)}">
              <div class="insp-info">
                <div class="insp-name"><span class="dot dot-saida" style="margin-right:5px"></span>${escapeHtml(it.desc)}</div>
                <div class="insp-meta">
                  <span class="card-pill cc-pill" data-card-brand="${escapeHtml(brand)}" style="margin-right:4px">💳 ${escapeHtml(cardDisplay)}</span>
                  ${escapeHtml(it.badge)} &bull;
                  <strong class="${it.isOverdueUnreconciled ? 'c-amber' : 'c-red'}">${it.isOverdueUnreconciled ? formatBRL(it.amount) : formatSignedBRL(it.signed)}</strong>
                  ${overdueHint}
                </div>
              </div>
              <div class="insp-acts">${actionBtn}</div>
            </div>
          `;
        }

        if (isCartao){
          const brand = resolveCardBrand(it.cardName);
          const cardDisplay = it.cardName || 'Cartão';
          const catDisplay = getItemCategory(it);
          return `
            <div class="insp-item is-cartao" data-card-brand="${escapeHtml(brand)}">
              <div class="insp-info">
                <div class="insp-name"><span class="cc-icon" style="margin-right:5px" aria-hidden="true">💳</span>${escapeHtml(it.desc)}</div>
                <div class="insp-meta">
                  <span class="card-pill cc-pill" data-card-brand="${escapeHtml(brand)}" style="margin-right:4px">💳 ${escapeHtml(cardDisplay)}</span>
                  ${escapeHtml(it.badge)}${catDisplay ? ' &bull; ' + escapeHtml(catDisplay) : ''} &bull;
                  <strong class="c-cc">${formatBRL(it.amount)}</strong>
                  <span>&bull; Não altera saldo</span>
                </div>
              </div>
              <div class="insp-acts">${actionBtn}</div>
            </div>
          `;
        }

        if (it.pilar === 'transfer'){
          return `
            <div class="insp-item is-transfer">
              <div class="insp-info">
                <div class="insp-name"><span class="tr-icon" style="margin-right:5px" aria-hidden="true">⇄</span>${escapeHtml(it.desc)}</div>
                <div class="insp-meta">
                  <span class="tr-pill" style="margin-right:4px">⇄ Transferência</span>
                  ${transferRouteHtml(it)}
                  <strong class="c-transfer">${formatBRL(it.amount)}</strong>
                  <span>&bull; Não altera saldo consolidado</span>
                </div>
              </div>
              <div class="insp-acts">${actionBtn}</div>
            </div>
          `;
        }

        const valCls = it.signed >= 0 ? 'c-green' : (it.pilar === 'economia' ? 'c-amber' : (it.pilar === 'diario' ? 'c-purple' : 'c-red'));
        const safePilar = ['entrada', 'saida', 'economia', 'diario'].includes(it.pilar) ? it.pilar : 'saida';
        const catDisplay = !it.isDailyAuto ? getItemCategory(it) : '';
        return `
          <div class="insp-item">
            <div class="insp-info">
              <div class="insp-name"><span class="dot dot-${escapeHtml(safePilar)}" style="margin-right:5px"></span>${escapeHtml(it.desc)}</div>
              <div class="insp-meta">${escapeHtml(it.badge)}${catDisplay && catDisplay !== 'Outros' ? ' &bull; ' + escapeHtml(catDisplay) : ''} &bull; <strong class="${valCls}">${formatSignedBRL(it.signed)}</strong></div>
            </div>
            <div class="insp-acts">${actionBtn}</div>
          </div>
        `;
      }).join('') + `</div>`;
    }

    const restoreDailyBtn = (!hasAutoDaily && isSkippedDaily && state.dailyBudget > 0 && state.dailyMode !== 'off')
      ? `<button class="btn btn-sm btn-full" style="margin-top:8px" data-toggle-daily="${escapeHtml(dayObj.dateStr)}">Reativar orçamento diário (${formatBRL(state.dailyBudget)})</button>`
      : '';

    return {
      title,
      html: `
        <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:8px;background:var(--surface-2);border:1px solid var(--line)">
          <div>
            <div style="font-size:11px;color:var(--muted);font-weight:700;text-transform:uppercase">Saldo Previsto no Dia</div>
            <div style="font-size:18px;font-weight:700" class="${dayObj.balance >= 0 ? 'c-green' : 'c-red'}">${formatBRL(dayObj.balance)}</div>
          </div>
        </div>
        ${itemsHtml}
        ${restoreDailyBtn}
      `
    };
  }

  function renderDesktopInspector(monthData){
    const dayObj = monthData.days.find(d => d.dateStr === selectedDateStr) || monthData.days[0];
    const detail = buildDayDetailHtml(dayObj);
    document.getElementById('desktopInspectorCard').innerHTML = `
      <h2><span>Dia ${detail.title}</span></h2>
      ${detail.html}
    `;

    const totalSaved = state.caixinhas.reduce((a, c) => a + (Number(c.balance) || 0), 0);
    document.getElementById('desktopCaixinhasMini').innerHTML = `
      <h2>
        <span>Economias</span>
        <strong class="c-amber">${formatBRL(totalSaved)}</strong>
      </h2>
      ${state.caixinhas.length ? state.caixinhas.map(c => {
        const pct = c.goal > 0 ? (Math.max(0, Math.min(100, Math.round((c.balance / c.goal) * 100))) || 0) : 0;
        return `
          <div style="margin-bottom:10px">
            <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:600">
              <span>${escapeHtml(c.name)}</span>
              <span>${formatBRL(c.balance)}</span>
            </div>
            <div class="prog-track"><div class="prog-fill" style="width:${pct}%"></div></div>
          </div>
        `;
      }).join('') : '<p style="font-size:12px;color:var(--muted);margin:0">Nenhuma caixinha criada.</p>'}
      <button class="btn btn-sm btn-full" style="margin-top:4px" onclick="document.querySelector('[data-tab=economias]').click()">Gerenciar Caixinhas</button>
    `;
  }

  function formatShortDateBR(isoDate){
    if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate))) return '—';
    return String(isoDate).slice(8, 10) + '/' + String(isoDate).slice(5, 7);
  }

  function getConsolidatedRealBalanceFromOf(ofData){
    const accs = Array.isArray(ofData && ofData.accounts) ? ofData.accounts : [];
    const withBal = accs.filter(a => {
      if (!a) return false;
      const t = stripAccents(String(a.type || '')).toUpperCase();
      const st = stripAccents(String(a.subtype || '')).toUpperCase();
      if (t.includes('CREDIT') || t.includes('CARTAO') || st.includes('CREDIT') || st.includes('CARTAO')) return false;
      return a.balance !== null && a.balance !== undefined && a.balance !== '' && isFinite(Number(a.balance));
    });
    if (!withBal.length) return { hasBalance: false, total: 0, count: 0 };
    return {
      hasBalance: true,
      total: round2(withBal.reduce((acc, a) => acc + Number(a.balance), 0)),
      count: withBal.length
    };
  }

  const RES_BILL_STATUS_UI = {
    paid:      { label: '✓ Paga',           cls: 'st-ok' },
    partial:   { label: '◐ Saldo restante', cls: 'st-warn' },
    overdue:   { label: '⚠ Vencida',        cls: 'st-danger' },
    due_today: { label: '⏱ Vence hoje',     cls: 'st-warn' },
    closed:    { label: '● Fechada',        cls: 'st-info' },
    open:      { label: '○ Aberta',         cls: 'st-info' },
    forecast:  { label: '◌ Prevista',       cls: 'st-muted' }
  };

  function renderResumoReconcileStrip(ofData){
    const stripEl = document.getElementById('resReconcileStrip');
    if (!stripEl) return;
    if (viewYm !== CURRENT_YM){
      stripEl.hidden = true;
      stripEl.innerHTML = '';
      return;
    }
    const cons = getConsolidatedRealBalanceFromOf(ofData);
    if (!cons.hasBalance){
      stripEl.hidden = true;
      stripEl.innerHTML = '';
      return;
    }
    const todayProj = getTodayProjectedBalance();
    const delta = round2(cons.total - todayProj);
    if (Math.abs(delta) <= 1.00){
      stripEl.hidden = true;
      stripEl.innerHTML = '';
      return;
    }
    stripEl.hidden = false;
    stripEl.innerHTML = `
      <div class="res-reconcile-txt">
        <span class="res-st-pill st-warn">⚠ Conciliação pendente</span>
        <span>Diferença entre saldo real (<strong class="cv-num">${escapeHtml(formatBRL(cons.total))}</strong>) e previsto hoje (<strong class="cv-num">${escapeHtml(formatBRL(todayProj))}</strong>): <strong class="cv-num">${escapeHtml(formatSignedBRL(delta))}</strong></span>
      </div>
      <button type="button" class="btn btn-sm res-reconcile-btn" data-goto-reconcile="1">Conciliar em Ajustes</button>
    `;
  }

  function renderResumoBillsCard(ofData){
    const el = document.getElementById('resCardBills');
    if (!el) return;
    const billsMap = computeCardBillProjections(state, ofData, viewYm, viewYm, TODAY_STR, { includePaid: true });
    const monthBills = Array.isArray(billsMap[viewYm]) ? billsMap[viewYm] : [];

    const totalBills = round2(monthBills.reduce((acc, b) => acc + (Number(b.billTotal) || 0), 0));
    const totalPaid = round2(monthBills.reduce((acc, b) => acc + Math.min(Number(b.billTotal) || 0, Number(b.billPaid) || 0), 0));
    const totalRemaining = round2(Math.max(0, totalBills - totalPaid));

    // Máximo 1 nudge contextual compacto para fechamento estimado ou Porto sem datas
    const pendingBrands = [];
    OWN_CARD_BRAND_KEYS.forEach(br => {
      const cfg = resolveBrandCycleConfig(br, ofData);
      if (br === 'porto'){
        if (!cfg.closingDay || !cfg.dueDay){
          pendingBrands.push(cfg.cardName);
        }
      } else if (cfg.closingEstimated || (cfg.syncedCard && (!cfg.closingDay || !cfg.dueDay))){
        pendingBrands.push(cfg.cardName);
      }
    });

    const nudgeHtml = pendingBrands.length > 0 ? `
      <div class="res-nudge" role="status">
        <span class="res-nudge-txt">Datas estimadas ou ausentes: <strong>${escapeHtml(pendingBrands.join(', '))}</strong></span>
        <button type="button" class="btn btn-sm res-nudge-btn" data-open-card-cycles="">⚙ Configurar datas</button>
      </div>
    ` : '';

    const srcLabels = {
      pluggy: 'Pluggy (/bills)',
      manual: 'Fatura manual',
      calc: 'Compras do ciclo',
      currentBill: 'Fatura atual (API)'
    };

    const rowsHtml = monthBills.length > 0 ? `<div class="res-list">${monthBills.map(b => {
      const brandKey = b.billBrand || resolveCardBrand(b.cardName || '');
      const cardDisplay = cleanCardNameLabel(b.cardName) || CARD_BRAND_NAMES[brandKey] || 'Cartão';
      const stUi = RES_BILL_STATUS_UI[b.billStatus] || RES_BILL_STATUS_UI.forecast;
      const totalAmt = round2(Number(b.billTotal) || 0);
      const paidAmt = round2(Math.min(totalAmt, Math.max(0, Number(b.billPaid) || 0)));
      const remAmt = round2(Math.max(0, totalAmt - paidAmt));
      const isPartialBar = paidAmt > 0.005 && paidAmt < totalAmt - 0.01;
      const paidPct = isPartialBar ? Math.max(2, Math.min(98, Math.round((paidAmt / totalAmt) * 100))) : 0;
      const showGear = Boolean(b.closingEstimated || !b.closingDay || !b.dueDay || brandKey === 'porto');
      const dueShort = formatShortDateBR(b.dueDate || b.dateStr);
      const closeShort = b.closeDate ? formatShortDateBR(b.closeDate) : (b.closingDay ? ('dia ' + b.closingDay) : 'não informado');
      const srcTxt = srcLabels[b.source || b.billSource] || 'Ciclo do cartão';

      return `
        <div class="res-row res-bill-row" data-card-brand="${escapeHtml(brandKey)}">
          <div class="res-row-main">
            <div class="res-row-left">
              <div class="res-row-title-line">
                <span class="card-pill cc-pill res-brand-pill" data-card-brand="${escapeHtml(brandKey)}">💳 ${escapeHtml(cardDisplay)}</span>
                <span class="res-st-pill ${escapeHtml(stUi.cls)}">${escapeHtml(stUi.label)}</span>
              </div>
              <div class="res-row-meta">
                <span>Venc. ${escapeHtml(dueShort)}</span>
                ${b.closingEstimated ? '<span class="res-est-tag">~ Fechamento estimado</span>' : ''}
              </div>
            </div>
            <div class="res-row-right">
              <strong class="res-row-val cv-num">${escapeHtml(formatBRL(totalAmt))}</strong>
              ${showGear ? `<button type="button" class="res-icon-btn" data-open-card-cycles="${escapeHtml(brandKey)}" title="Configurar datas de ${escapeHtml(cardDisplay)}" aria-label="Configurar datas de ${escapeHtml(cardDisplay)}">⚙</button>` : ''}
            </div>
          </div>
          ${isPartialBar ? `
            <div class="res-pay-wrap">
              <div class="res-pay-bar" role="progressbar" aria-valuenow="${paidPct}" aria-valuemin="0" aria-valuemax="100">
                <div class="res-pay-fill" style="width:${paidPct}%"></div>
              </div>
              <div class="res-pay-txt cv-num">Pago ${escapeHtml(formatBRL(paidAmt))} de ${escapeHtml(formatBRL(totalAmt))} &bull; Resta ${escapeHtml(formatBRL(remAmt))}</div>
            </div>
          ` : ''}
          <details class="res-details">
            <summary>Detalhes da fatura</summary>
            <div class="res-details-body">
              <div><span>Fechamento:</span> <strong>${escapeHtml(closeShort)}${b.closingEstimated ? ' (~ estimado)' : ''}</strong></div>
              <div><span>Origem:</span> <strong>${escapeHtml(srcTxt)}</strong></div>
              <div><span>Total / Pago / Resta:</span> <strong class="cv-num">${escapeHtml(formatBRL(totalAmt))} / ${escapeHtml(formatBRL(paidAmt))} / ${escapeHtml(formatBRL(remAmt))}</strong></div>
            </div>
          </details>
        </div>
      `;
    }).join('')}</div>` : `
      <div class="res-empty">
        <p>Nenhuma fatura prevista para <strong>${escapeHtml(formatMonthShort(viewYm))}</strong>.</p>
        <button type="button" class="btn btn-sm" data-open-card-cycles="">⚙ Configurar ciclos</button>
      </div>
    `;

    el.innerHTML = `
      <div class="res-card-head">
        <div>
          <h2><span>Faturas do Mês</span> <span class="res-month-pill">${escapeHtml(formatMonthShort(viewYm))}</span></h2>
          ${monthBills.length > 0 ? `<div class="res-head-sub cv-num">Resta <strong>${escapeHtml(formatBRL(totalRemaining))}</strong> &bull; Pago <strong>${escapeHtml(formatBRL(totalPaid))}</strong></div>` : '<div class="res-head-sub">Competência por data de vencimento</div>'}
        </div>
        <div class="res-head-total">
          <strong class="res-total cv-num">${escapeHtml(formatBRL(totalBills))}</strong>
        </div>
      </div>
      ${nudgeHtml}
      ${rowsHtml}
    `;
  }

  function renderResumoLoansCard(ofData){
    const el = document.getElementById('resMonthlyLoans');
    if (!el) return;
    const summary = computeMonthlyLoansSummary(state, ofData, viewYm);
    const items = summary.items;

    const rowsHtml = items.length > 0 ? `<div class="res-list">${items.map(it => {
      const dueShort = formatShortDateBR(it.dueDate);
      const srcCls = it.installmentSource === 'manual' ? 'st-info' : (it.installmentSource === 'releases' ? 'st-ok' : 'st-warn');
      const countBadge = it.includedInOutflows
        ? '<span class="res-st-pill st-ok">✓ Incluso em Saídas</span>'
        : '<span class="res-st-pill st-info">ⓘ Informativo</span>';
      const progressTxt = it.totalInstallments > 0
        ? `${it.paidInstallments}/${it.totalInstallments} pagas (${it.remainingInstallments} restantes)`
        : `${it.remainingInstallments} parcela(s) restante(s)`;

      return `
        <div class="res-row res-loan-row">
          <div class="res-row-main">
            <div class="res-row-left">
              <div class="res-row-title-line">
                <strong class="res-loan-name">${escapeHtml(it.name)}</strong>
                ${countBadge}
              </div>
              <div class="res-row-meta">
                ${it.institution ? `<span>${escapeHtml(it.institution)}</span>` : ''}
                ${it.installmentLabel ? `<span>Parcela ${escapeHtml(it.installmentLabel)}</span>` : ''}
                <span>Venc. ${escapeHtml(dueShort)}</span>
                <span class="res-st-pill ${escapeHtml(srcCls)}">${escapeHtml(it.installmentSourceLabel)}</span>
              </div>
            </div>
            <div class="res-row-right">
              <strong class="res-row-val cv-num">${escapeHtml(formatBRL(it.amount))}</strong>
              <button type="button" class="res-icon-btn" data-open-edit-loan="${escapeHtml(it.id)}" title="Editar parcela de ${escapeHtml(it.name)}" aria-label="Editar parcela de ${escapeHtml(it.name)}">✎</button>
            </div>
          </div>
          <details class="res-details">
            <summary>Saldo devedor &amp; detalhes</summary>
            <div class="res-details-body">
              <div><span>Saldo devedor:</span> <strong class="cv-num">${escapeHtml(formatBRL(it.outstandingBalance))}</strong> <span class="res-muted-tag">Fora da soma do mês</span></div>
              <div><span>Progresso:</span> <strong>${escapeHtml(progressTxt)}</strong></div>
              ${it.cetAnnual ? `<div><span>CET anual:</span> <strong class="cv-num">${escapeHtml(String(it.cetAnnual).replace('.', ','))}% a.a.</strong></div>` : ''}
              ${it.allBalloons && it.allBalloons.length > 0 ? `<div><span>Parcelas balão:</span> <strong>${it.allBalloons.length} futura(s)${it.balloonMonthTotal > 0 ? (' • ' + escapeHtml(formatBRL(it.balloonMonthTotal)) + ' neste mês') : ''}</strong></div>` : ''}
            </div>
          </details>
        </div>
      `;
    }).join('')}</div>` : `
      <div class="res-empty">
        <p>Nenhuma parcela de empréstimo prevista para <strong>${escapeHtml(formatMonthShort(viewYm))}</strong>.</p>
      </div>
    `;

    el.innerHTML = `
      <div class="res-card-head">
        <div>
          <h2><span>Empréstimos do Mês</span> <span class="res-month-pill">${escapeHtml(formatMonthShort(viewYm))}</span></h2>
          <div class="res-head-sub">Não altera saldo adicional (R$ 0,00)</div>
        </div>
        <div class="res-head-total">
          <strong class="res-total cv-num">${escapeHtml(formatBRL(summary.totalMonthInstallments))}</strong>
        </div>
      </div>
      ${rowsHtml}
    `;
  }

  function renderResumoTab(timeline){
    const mData = timeline[viewYm];
    const perf = mData.closing - mData.opening;
    const custoVida = mData.sumSaidas + mData.sumDiarios;
    const diasMes = daysInMonth(viewYm);
    const diarioMedio = mData.sumDiarios / diasMes;
    const ofData = readOpenFinanceData();

    document.getElementById('resumoKpis').innerHTML = `
      <div class="kpi">
        <div class="k-head">
          <div class="k-lbl">Saldo Inicial</div>
          <button type="button" class="k-edit-btn" data-edit-opening="1" title="Definir saldo inicial deste mês">✎ Editar</button>
        </div>
        <div class="k-val cv-num ${mData.opening < 0 ? 'c-red' : ''}">${formatBRL(mData.opening)}</div>
        <div class="k-sub">${getOpeningSubtitle(viewYm)}</div>
      </div>
      <div class="kpi"><div class="k-lbl">Saldo Previsto no Fim</div><div class="k-val cv-num ${mData.closing >= 0 ? 'c-green' : 'c-red'}">${formatBRL(mData.closing)}</div></div>
      <div class="kpi"><div class="k-lbl">Performance do Mês</div><div class="k-val cv-num ${perf >= 0 ? 'c-green' : 'c-red'}">${formatSignedBRL(perf)}</div></div>
      <div class="kpi"><div class="k-lbl">Economizado no Mês</div><div class="k-val cv-num c-amber">${formatBRL(mData.sumEconomias)}</div></div>
      <div class="kpi">
        <div class="k-lbl">Custo de Vida Total</div>
        <div class="k-val cv-num c-red">${formatBRL(custoVida)}</div>
        ${mData.sumCartao > 0 ? `<div class="k-sub c-cc cv-num">💳 Cartão no mês: ${formatBRL(mData.sumCartao)}</div>` : ''}
      </div>
      <div class="kpi"><div class="k-lbl">Diário Médio</div><div class="k-val cv-num c-purple">${formatBRL(diarioMedio)}/dia</div></div>
    `;

    renderResumoReconcileStrip(ofData);
    renderResumoBillsCard(ofData);
    renderResumoLoansCard(ofData);

    const list12 = [];
    for (let i = 0; i < 12; i++){
      const ym = ymAdd(viewYm, i);
      if (timeline[ym]) list12.push(timeline[ym]);
    }

    document.getElementById('tbodyMeses').innerHTML = list12.map(m => `
      <tr data-jump-ym="${m.ym}">
        <td>${formatMonthFull(m.ym)}</td>
        <td class="cv-num">${formatBRL(m.opening)}</td>
        <td class="c-green cv-num">${formatBRL(m.sumEntradas)}</td>
        <td class="c-red cv-num">${formatBRL(m.sumSaidas + m.sumDiarios)}</td>
        <td class="c-amber cv-num">${formatBRL(m.sumEconomias)}</td>
        <td class="${m.closing >= 0 ? 'c-green' : 'c-red'} cv-num" style="font-weight:700">${formatBRL(m.closing)}</td>
      </tr>
    `).join('');

    renderCatSpendCard(mData);
    render12mChart(list12);
  }

  function render12mChart(list12){
    const canvas = document.getElementById('chart12m');
    if (!canvas) return;
    const labels = list12.map(m => formatMonthShort(m.ym));
    const values = list12.map(m => m.closing);
    const colors = values.map(v => v >= 0 ? '#2e9e5b' : '#d64545');

    if (window.Chart){
      if (chartInstance) chartInstance.destroy();
      const themeAttr = document.documentElement.getAttribute('data-theme');
      const isDark = themeAttr ? themeAttr === 'dark' : (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
      const gridColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)';
      const tickColor = isDark ? '#9aa7b6' : '#5f6b7a';
      chartInstance = new Chart(canvas, {
        type: 'bar',
        data: {
          labels,
          datasets: [{
            label: 'Saldo Previsto no Fim (R$)',
            data: values,
            backgroundColor: colors,
            borderRadius: 6
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false } },
          scales: {
            x: { grid: { display: false }, ticks: { color: tickColor } },
            y: {
              grid: { color: gridColor },
              ticks: {
                color: tickColor,
                callback: v => 'R$ ' + Number(v).toLocaleString('pt-BR')
              }
            }
          }
        }
      });
    }
  }

  function renderEconomiasTab(){
    const totalGuardado = state.caixinhas.reduce((a, c) => a + (Number(c.balance) || 0), 0);
    const totalMetas = state.caixinhas.reduce((a, c) => a + (Number(c.goal) || 0), 0);
    const aportesMes = state.rules
      .filter(r => r.pilar === 'economia' && getRuleOccurrenceForMonth(r, viewYm))
      .reduce((a, r) => a + Number(r.amount), 0);

    document.getElementById('kpiEconomias').innerHTML = `
      <div class="kpi"><div class="k-lbl">Total Acumulado</div><div class="k-val c-amber">${formatBRL(totalGuardado)}</div><div class="k-sub">Soma de todas as caixinhas</div></div>
      <div class="kpi"><div class="k-lbl">Aportes em ${formatMonthShort(viewYm)}</div><div class="k-val c-blue">${formatBRL(aportesMes)}</div><div class="k-sub">Previstos no mês selecionado</div></div>
      <div class="kpi"><div class="k-lbl">Meta Consolidada</div><div class="k-val">${formatBRL(totalMetas)}</div><div class="k-sub">${totalMetas > 0 ? Math.round((totalGuardado/totalMetas)*100) + '% concluído' : 'Sem metas definidas'}</div></div>
      <div class="kpi"><div class="k-lbl">Caixinhas Ativas</div><div class="k-val">${state.caixinhas.length}</div><div class="k-sub">Reservas &amp; objetivos</div></div>
    `;

    const grid = document.getElementById('caixinhaGrid');
    if (!state.caixinhas.length){
      grid.innerHTML = `<div class="card" style="grid-column:1/-1;text-align:center;padding:28px"><p style="color:var(--muted);margin:0 0 12px">Você ainda não possui caixinhas criadas.</p><button class="btn btn-brand" onclick="document.getElementById('btnNewCaixinha').click()">Criar Primeira Caixinha</button></div>`;
      return;
    }

    grid.innerHTML = state.caixinhas.map(cx => {
      const pct = cx.goal > 0 ? (Math.max(0, Math.min(100, Math.round((cx.balance / cx.goal) * 100))) || 0) : 0;
      const isOfInv = String(cx.id || '').startsWith('cx_of_inv_');
      const safeCxId = escapeHtml(cx.id);
      return `
        <div class="cx-card">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
              <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;min-width:0">
                <strong style="font-size:16px">${escapeHtml(cx.name)}</strong>
                ${isOfInv ? '<span class="of-badge of-badge-blue">Open Finance</span>' : ''}
              </div>
              <button class="btn btn-red btn-sm" data-del-cx="${safeCxId}">Excluir</button>
            </div>
            <div style="font-size:22px;font-weight:700;margin-top:8px" class="c-amber">${formatBRL(cx.balance)}</div>
            <div style="font-size:12px;color:var(--muted)">Meta: ${cx.goal > 0 ? formatBRL(cx.goal) + ' (' + pct + '%)' : 'Livre'}</div>
            ${cx.goal > 0 ? `<div class="prog-track"><div class="prog-fill" style="width:${pct}%"></div></div>` : ''}
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <button class="btn btn-green btn-sm" data-cx-move="${safeCxId}" data-cx-type="aporte">+ Aportar</button>
            <button class="btn btn-sm" data-cx-move="${safeCxId}" data-cx-type="resgate">- Resgatar</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderRecRulesCard(){
    const recRules = state.rules.filter(r => r.freq !== 'once');
    const hasDailyBudget = state.dailyBudget > 0 && state.dailyMode !== 'off';
    const totalCount = recRules.length + (hasDailyBudget ? 1 : 0);
    document.getElementById('countRecRules').textContent = `${totalCount} regra(s)`;
    const listEl = document.getElementById('recRulesList');

    if (!totalCount){
      listEl.innerHTML = `<p style="font-size:13px;color:var(--muted);margin:0">Nenhum lançamento fixo ou parcelado cadastrado.</p>`;
      return;
    }

    const dailyRow = hasDailyBudget ? `
      <div class="insp-item">
        <div class="insp-info">
          <div class="insp-name"><span class="dot dot-diario" style="margin-right:5px"></span>Orçamento diário previsto</div>
          <div class="insp-meta">${state.dailyMode === 'all_month' ? 'Todos os dias do mês' : 'Diário (a partir de hoje)'} &bull; <strong class="c-red">${formatBRL(state.dailyBudget)}/dia</strong></div>
        </div>
        <div class="insp-acts">
          <button class="btn btn-edit btn-sm" data-edit-daily-budget="1">Editar</button>
          <button class="btn btn-red btn-sm" data-del-daily-budget="1">Excluir</button>
        </div>
      </div>
    ` : '';

    listEl.innerHTML = dailyRow + recRules.map(r => {
      const safeInst = Math.max(1, parseInt(r.installments, 10) || 1);
      const freqLbl = r.freq === 'monthly' ? 'Mensal fixo' : `Parcelado em ${safeInst}x`;
      const isCartao = r.pilar === 'cartao';
      const valCls = isCartao ? 'c-cc' : (r.pilar === 'transfer' ? 'c-transfer' : (r.pilar === 'entrada' ? 'c-green' : 'c-red'));
      const safePilar = ['entrada', 'saida', 'cartao', 'economia', 'diario', 'transfer'].includes(r.pilar) ? r.pilar : 'saida';
      const safeId = escapeHtml(r.id);
      const safeStart = escapeHtml(String(r.startDate || '').split('-').reverse().join('/'));
      const cardName = isCartao ? cleanCardNameLabel(r.cardName) : '';
      const brand = isCartao ? resolveCardBrand(cardName) : 'default';
      return `
        <div class="insp-item ${isCartao ? 'is-cartao' : ''}"${isCartao ? ` data-card-brand="${escapeHtml(brand)}"` : ''}>
          <div class="insp-info">
            <div class="insp-name">${isCartao ? '<span class="cc-icon" style="margin-right:5px">💳</span>' : `<span class="dot dot-${escapeHtml(safePilar)}" style="margin-right:5px"></span>`}${escapeHtml(r.desc)}</div>
            <div class="insp-meta">${isCartao && cardName ? `💳 ${escapeHtml(cardName)} &bull; ` : ''}${escapeHtml(freqLbl)} &bull; Início: ${safeStart} &bull; <strong class="${valCls}">${formatBRL(r.amount)}</strong></div>
          </div>
          <div class="insp-acts">
            <button class="btn btn-edit btn-sm" data-edit-rule-full="${safeId}">Editar</button>
            <button class="btn btn-red btn-sm" data-del-rule-full="${safeId}">Remover Série</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function openOpeningBalanceModal(){
    const timeline = simulateTimeline(state, viewYm, viewYm);
    const currentOpening = timeline[viewYm] ? Number(timeline[viewYm].opening) || 0 : (Number(state.baseBalance) || 0);
    let sign = currentOpening < 0 ? 'neg' : 'pos';

    document.getElementById('modalDay').classList.remove('open');
    document.getElementById('modalCxTitle').textContent = 'Saldo Inicial — ' + formatMonthFull(viewYm);
    document.getElementById('modalCxBody').innerHTML = `
      <p style="font-size:13px;color:var(--muted);margin-top:0;line-height:1.45">
        Defina o saldo de partida de <strong>${formatMonthFull(viewYm)}</strong>. Os meses seguintes recalcularão o transporte automaticamente a partir deste valor.
      </p>
      <div class="sign-grid" id="obSignGrid">
        <button type="button" class="sign-btn" data-sign="pos" data-active="${sign === 'pos' ? 'true' : 'false'}">+ Positivo</button>
        <button type="button" class="sign-btn" data-sign="neg" data-active="${sign === 'neg' ? 'true' : 'false'}">− Negativo</button>
      </div>
      <div class="fg">
        <label for="obVal">Valor do Saldo Inicial (R$)</label>
        <input type="text" id="obVal" inputmode="numeric" placeholder="R$ 0,00">
      </div>
      <div style="display:flex;gap:8px;margin-top:14px">
        <button type="button" class="btn" id="btnZeroOpening">Zerar (R$ 0,00)</button>
        <button type="button" class="btn btn-brand" style="flex:1" id="btnSaveOpening">Salvar Saldo Inicial</button>
      </div>
    `;
    const valEl = document.getElementById('obVal');
    attachCurrencyMask(valEl, Math.abs(currentOpening));
    document.getElementById('modalCaixinha').classList.add('open');
    setTimeout(() => valEl.focus(), 50);

    document.getElementById('obSignGrid').onclick = (e) => {
      const btn = e.target.closest('.sign-btn');
      if (!btn) return;
      sign = btn.dataset.sign;
      document.querySelectorAll('#obSignGrid .sign-btn').forEach(b => {
        b.setAttribute('data-active', b.dataset.sign === sign ? 'true' : 'false');
      });
    };

    document.getElementById('btnSaveOpening').onclick = () => {
      const absAmt = parseBRLInput(valEl.value);
      const signedAmt = absAmt === 0 ? 0 : (sign === 'neg' ? -absAmt : absAmt);
      state.baseMonth = viewYm;
      state.baseBalance = Math.round(signedAmt * 100) / 100;
      saveState();
      document.getElementById('modalCaixinha').classList.remove('open');
      renderAll();
    };

    document.getElementById('btnZeroOpening').onclick = () => {
      state.baseMonth = viewYm;
      state.baseBalance = 0;
      saveState();
      document.getElementById('modalCaixinha').classList.remove('open');
      renderAll();
    };
  }

  function openDailyBudgetModal(){
    document.getElementById('modalDay').classList.remove('open');
    document.getElementById('modalCxTitle').textContent = 'Editar Orçamento Diário';
    const curMode = state.dailyMode || 'from_today';
    document.getElementById('modalCxBody').innerHTML = `
      <div class="fg">
        <label for="dbVal">Valor diário previsto (R$)</label>
        <input type="text" id="dbVal" inputmode="numeric" placeholder="R$ 0,00">
      </div>
      <div class="fg">
        <label for="dbMode">Aplicação</label>
        <select id="dbMode">
          <option value="from_today" ${curMode === 'from_today' ? 'selected' : ''}>A partir de hoje (dias futuros)</option>
          <option value="all_month" ${curMode === 'all_month' ? 'selected' : ''}>Todos os dias do mês</option>
          <option value="off" ${curMode === 'off' ? 'selected' : ''}>Desativado</option>
        </select>
      </div>
      <div style="display:flex;gap:8px;margin-top:14px">
        <button type="button" class="btn btn-red" id="btnDelDailyModal">Excluir Diário</button>
        <button type="button" class="btn btn-brand" style="flex:1" id="btnSaveDailyModal">Salvar Alterações</button>
      </div>
    `;
    const valEl = document.getElementById('dbVal');
    attachCurrencyMask(valEl, Number(state.dailyBudget) || 0);
    document.getElementById('modalCaixinha').classList.add('open');

    document.getElementById('btnSaveDailyModal').onclick = () => {
      const amt = parseBRLInput(valEl.value);
      const mode = document.getElementById('dbMode').value;
      if (amt <= 0 || mode === 'off'){
        state.dailyBudget = 0;
        state.dailyMode = 'off';
        state.skippedDailyDates = [];
      } else {
        state.dailyBudget = amt;
        state.dailyMode = mode;
      }
      saveState();
      document.getElementById('modalCaixinha').classList.remove('open');
      renderAll();
    };

    document.getElementById('btnDelDailyModal').onclick = () => {
      state.dailyBudget = 0;
      state.dailyMode = 'off';
      state.skippedDailyDates = [];
      saveState();
      document.getElementById('modalCaixinha').classList.remove('open');
      renderAll();
    };
  }

  // ===== LAUNCH & IMPACT SIMULATOR MODAL =====
  let modalPilar = 'saida';
  let editingRuleId = null;

  function populateCaixinhaSelect(selectedId){
    const cxSel = document.getElementById('fCaixinhaId');
    cxSel.innerHTML = `<option value="">Nenhuma (apenas previsão)</option>` +
      state.caixinhas.map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)} (${formatBRL(c.balance)})</option>`).join('');
    cxSel.value = selectedId || '';
  }

  function populateCategoryAndCardLists(){
    const catListEl = document.getElementById('finCatList');
    if (catListEl){
      const cats = new Set(DEFAULT_CATEGORIES);
      (state.rules || []).forEach(r => {
        if (!r) return;
        const cat = String(r.categoria || '').trim();
        if (cat) cats.add(cat);
      });
      catListEl.innerHTML = Array.from(cats)
        .sort((a, b) => a.localeCompare(b, 'pt-BR'))
        .map(c => `<option value="${escapeHtml(c)}"></option>`)
        .join('');
    }
  }

  function openLaunchModal(prefillDate, prefillPilar, ruleToEdit){
    editingRuleId = ruleToEdit ? ruleToEdit.id : null;
    modalPilar = ruleToEdit ? (ruleToEdit.pilar || 'saida') : (prefillPilar || 'saida');
    populateCategoryAndCardLists();
    updatePilarButtons();

    const titleEl = document.getElementById('modalLaunchTitle');
    const confirmEl = document.getElementById('btnConfirmLaunch');
    const catEl = document.getElementById('fCategoria');
    const cardEl = document.getElementById('fCardName');

    if (ruleToEdit){
      if (titleEl) titleEl.textContent = 'Editar Lançamento';
      if (confirmEl) confirmEl.textContent = 'Salvar Alterações';
      document.getElementById('fDesc').value = ruleToEdit.desc || '';
      document.getElementById('fVal').value = formatBRL(ruleToEdit.amount || 0);
      document.getElementById('fDate').value = ruleToEdit.startDate || TODAY_STR;
      const freq = ruleToEdit.freq || 'once';
      document.getElementById('fFreq').value = freq;
      document.getElementById('fInstallments').value = Math.max(2, Number(ruleToEdit.installments) || 6);
      document.getElementById('fgInstallments').style.display = freq === 'installments' ? 'block' : 'none';
      populateCaixinhaSelect(ruleToEdit.caixinhaId || '');
      if (catEl) catEl.value = String(ruleToEdit.categoria || '').trim();
      if (cardEl){
        const br = ruleToEdit.pilar === 'cartao' ? resolveCardBrand(ruleToEdit.cardName) : 'default';
        cardEl.value = (br !== 'default' && CARD_BRAND_NAMES[br]) ? CARD_BRAND_NAMES[br] : '';
      }
      const trFromEl = document.getElementById('fTransferFrom');
      const trToEl = document.getElementById('fTransferTo');
      if (trFromEl) trFromEl.value = normalizeOwnAccountName(ruleToEdit.fromAccount) || 'Nubank';
      if (trToEl) trToEl.value = normalizeOwnAccountName(ruleToEdit.toAccount) || 'Itaú';
    } else {
      if (titleEl) titleEl.textContent = 'Novo Lançamento & Simulador';
      if (confirmEl) confirmEl.textContent = 'Confirmar Lançamento';
      document.getElementById('fDesc').value = '';
      document.getElementById('fVal').value = 'R$ 0,00';
      document.getElementById('fDate').value = prefillDate || selectedDateStr || TODAY_STR;
      document.getElementById('fFreq').value = 'once';
      document.getElementById('fInstallments').value = 6;
      document.getElementById('fgInstallments').style.display = 'none';
      populateCaixinhaSelect('');
      if (catEl) catEl.value = '';
      if (cardEl) cardEl.value = '';
      const trFromNew = document.getElementById('fTransferFrom');
      const trToNew = document.getElementById('fTransferTo');
      if (trFromNew) trFromNew.value = 'Nubank';
      if (trToNew) trToNew.value = 'Itaú';
    }

    syncModalPilarFields();

    updateImpactSimulation();
    document.getElementById('modalLaunch').classList.add('open');
    setTimeout(() => document.getElementById('fDesc').focus(), 60);
  }

  // Mostra/oculta campos conforme o pilar (Transferência esconde categoria/recorrência/cartão/caixinha)
  function syncModalPilarFields(){
    const isTr = modalPilar === 'transfer';
    const setDisp = (id, val) => { const el = document.getElementById(id); if (el) el.style.display = val; };
    setDisp('rowTransferAccounts', isTr ? 'grid' : 'none');
    setDisp('rowCatCard', isTr ? 'none' : '');
    setDisp('rowRecurrence', isTr ? 'none' : '');
    const fFreqEl = document.getElementById('fFreq');
    if (isTr){
      if (fFreqEl) fFreqEl.value = 'once';
      setDisp('fgInstallments', 'none');
      setDisp('fgCaixinhaLink', 'none');
      setDisp('fgCardName', 'none');
    } else {
      setDisp('fgInstallments', fFreqEl && fFreqEl.value === 'installments' ? 'block' : 'none');
      setDisp('fgCaixinhaLink', modalPilar === 'economia' ? 'block' : 'none');
      setDisp('fgCardName', modalPilar === 'cartao' ? 'block' : 'none');
    }
    const rowCatCard = document.getElementById('rowCatCard');
    if (rowCatCard) rowCatCard.classList.toggle('no-card', modalPilar !== 'cartao');
    const descEl = document.getElementById('fDesc');
    if (descEl) descEl.placeholder = isTr
      ? 'Opcional (ex.: Transferência Itaú → Nubank)'
      : 'Ex: Salário, Aluguel, Supermercado, Notebook...';
  }

  function readTransferAccounts(){
    const fromEl = document.getElementById('fTransferFrom');
    const toEl = document.getElementById('fTransferTo');
    return {
      from: normalizeOwnAccountName(fromEl ? fromEl.value : ''),
      to: normalizeOwnAccountName(toEl ? toEl.value : '')
    };
  }

  // Retorna true quando o pilar é transfer (alerta renderizado em #simAlertBox)
  function renderTransferSimAlert(amount){
    if (modalPilar !== 'transfer') return false;
    const alertBox = document.getElementById('simAlertBox');
    const { from, to } = readTransferAccounts();
    if (!from || !to){
      alertBox.className = 'sim-alert warn';
      alertBox.textContent = 'Selecione a conta de origem e a conta de destino.';
    } else if (from === to){
      alertBox.className = 'sim-alert warn';
      alertBox.textContent = 'A conta de origem e a conta de destino devem ser diferentes.';
    } else if (!(amount > 0)){
      alertBox.className = 'sim-alert ok';
      alertBox.textContent = 'Digite um valor para visualizar o impacto real antes de confirmar.';
    } else {
      alertBox.className = 'sim-alert transfer';
      alertBox.textContent = '⇄ Transferência Interna (' + from + ' → ' + to + '): movimenta ' + formatBRL(amount) + ' entre suas contas sem alterar o Saldo Consolidado (variação R$ 0,00).';
    }
    return true;
  }

  // ===== TRANSFERÊNCIAS: SALDOS INDIVIDUAIS (Open Finance) =====
  function getOfApi(){
    return (typeof window !== 'undefined' && window.FinOpenFinance) ? window.FinOpenFinance : null;
  }
  function isManualTransferRule(r){
    return Boolean(r) && r.pilar === 'transfer' && r.transferSource === 'manual';
  }
  // Só reverte o delta se ele ainda NÃO foi absorvido por uma sincronização bancária posterior
  function shouldRevertManualTransfer(rule){
    if (!isManualTransferRule(rule) || !rule.balanceAdjustedAt) return false;
    const api = getOfApi();
    const last = (api && typeof api.getLastSyncAt === 'function') ? String(api.getLastSyncAt() || '') : '';
    return !last || String(rule.balanceAdjustedAt) >= last;
  }
  function adjustTransferBalance(from, to, delta){
    const api = getOfApi();
    if (!api || typeof api.applyManualTransferDelta !== 'function') return { applied: false, reason: 'no_api' };
    try{
      return api.applyManualTransferDelta(from, to, delta) || { applied: false, reason: 'unknown' };
    }catch(err){
      return { applied: false, reason: 'error' };
    }
  }
  function revertManualTransferBalance(rule){
    if (!shouldRevertManualTransfer(rule)) return { applied: false, reason: 'skip' };
    return adjustTransferBalance(rule.fromAccount, rule.toAccount, -(Number(rule.amount) || 0));
  }


  function updatePilarButtons(){
    document.querySelectorAll('#pilarSelector .pilar-btn').forEach(btn => {
      btn.setAttribute('data-active', btn.dataset.p === modalPilar ? 'true' : 'false');
    });
    syncModalPilarFields();
  }

  function updateImpactSimulation(){
    const amount = parseBRLInput(document.getElementById('fVal').value);
    const dateVal = document.getElementById('fDate').value || TODAY_STR;
    const freq = document.getElementById('fFreq').value;
    const installments = Math.max(2, Number(document.getElementById('fInstallments').value) || 2);
    const targetYm = dateVal.slice(0, 7);
    const plus3Ym = ymAdd(targetYm, 2);

    const baseTimeline = simulateTimeline(state, plus3Ym, targetYm);
    const baseEnd = baseTimeline[targetYm] ? baseTimeline[targetYm].closing : 0;

    if (amount <= 0){
      document.getElementById('simEndMonth').textContent = `${formatBRL(baseEnd)} → ${formatBRL(baseEnd)}`;
      document.getElementById('sim3Months').textContent = formatBRL(baseTimeline[plus3Ym] ? baseTimeline[plus3Ym].closing : baseEnd);
      if (renderTransferSimAlert(amount)) return;
      const alertBox = document.getElementById('simAlertBox');
      alertBox.className = 'sim-alert ok';
      alertBox.textContent = 'Digite um valor para visualizar o impacto real antes de confirmar.';
      return;
    }

    const fCardEl = document.getElementById('fCardName');
    const simCardName = modalPilar === 'cartao' ? cleanCardNameLabel(fCardEl ? fCardEl.value : '') : '';
    const simRule = {
      id: editingRuleId || 'sim_temp',
      pilar: modalPilar,
      desc: document.getElementById('fDesc').value || 'Simulação',
      amount,
      startDate: dateVal,
      freq,
      installments,
      cardName: simCardName
    };

    const simulatedState = {
      ...state,
      rules: editingRuleId
        ? state.rules.map(r => r.id === editingRuleId ? { ...r, ...simRule } : r)
        : [...state.rules, simRule]
    };

    const simTimeline = simulateTimeline(simulatedState, plus3Ym, targetYm);
    const simEnd = simTimeline[targetYm] ? simTimeline[targetYm].closing : 0;
    const sim3m = simTimeline[plus3Ym] ? simTimeline[plus3Ym].closing : simEnd;

    document.getElementById('simEndMonth').textContent = `${formatBRL(baseEnd)} → ${formatBRL(simEnd)}`;
    document.getElementById('sim3Months').textContent = formatBRL(sim3m);

    // Check if any day in the next 3 months drops below 0
    let firstNegDay = null;
    let lowestBal = Infinity;
    Object.values(simTimeline).forEach(mObj => {
      if (ymCompare(mObj.ym, targetYm) < 0) return;
      mObj.days.forEach(d => {
        if (d.dateStr >= dateVal && d.balance < 0){
          if (!firstNegDay) firstNegDay = d;
          if (d.balance < lowestBal) lowestBal = d.balance;
        }
      });
    });

    const alertBox = document.getElementById('simAlertBox');
    if (renderTransferSimAlert(amount)) return;
    if (modalPilar === 'cartao'){
      const base3m = baseTimeline[plus3Ym] ? baseTimeline[plus3Ym].closing : baseEnd;
      const impactedByBill = Math.abs(simEnd - baseEnd) >= 0.01 || Math.abs(sim3m - base3m) >= 0.01;
      if (firstNegDay){
        const fmtD = firstNegDay.dateStr.split('-').reverse().join('/');
        alertBox.className = 'sim-alert warn';
        alertBox.textContent = `Atenção (Cartão ${simCardName || 'de Crédito'}): não desconta hoje, mas no vencimento da fatura seu saldo ficará negativo em ${fmtD} (menor saldo: ${formatBRL(lowestBal)}).`;
      } else if (impactedByBill && simCardName){
        alertBox.className = 'sim-alert ok';
        alertBox.textContent = `💳 Compra no Cartão ${simCardName}: não desconta hoje e entra na fatura do vencimento mantendo seu saldo positivo nos próximos 3 meses.`;
      } else {
        alertBox.className = 'sim-alert info';
        alertBox.textContent = '💳 Compra no Cartão de Crédito: registrada para controle de gastos e categorias sem alterar o saldo da conta corrente (evita dupla contagem com o pagamento da fatura).';
      }
      return;
    }
    if (firstNegDay){
      const fmtD = firstNegDay.dateStr.split('-').reverse().join('/');
      alertBox.className = 'sim-alert warn';
      alertBox.textContent = `Atenção: seu saldo ficará negativo em ${fmtD} (menor saldo: ${formatBRL(lowestBal)}).`;
    } else {
      alertBox.className = 'sim-alert ok';
      alertBox.textContent = `Impacto seguro: seu saldo permanece positivo nos próximos 3 meses.`;
    }
  }

  function confirmLaunch(){
    const desc = document.getElementById('fDesc').value.trim() || ({
      entrada: 'Entrada extra',
      saida: 'Despesa prevista',
      cartao: 'Compra no cartão',
      economia: 'Aporte em economia',
      diario: 'Gasto diário extra',
      transfer: ''
    }[modalPilar]);
    const amount = parseBRLInput(document.getElementById('fVal').value);
    const startDate = document.getElementById('fDate').value || TODAY_STR;
    const isTransfer = modalPilar === 'transfer';
    const freq = isTransfer ? 'once' : document.getElementById('fFreq').value;
    const installments = freq === 'installments'
      ? Math.max(2, Number(document.getElementById('fInstallments').value) || 2)
      : 1;
    const caixinhaId = modalPilar === 'economia' ? document.getElementById('fCaixinhaId').value : '';
    const catEl = document.getElementById('fCategoria');
    const cardEl = document.getElementById('fCardName');
    const categoria = isTransfer ? TRANSFER_CATEGORY : (catEl ? catEl.value.trim().slice(0, 48) : '');
    const cardName = modalPilar === 'cartao' && cardEl ? cleanCardNameLabel(cardEl.value) : '';

    if (amount <= 0){
      document.getElementById('fVal').focus();
      return;
    }

    let fromAccount = '';
    let toAccount = '';
    if (isTransfer){
      const acc = readTransferAccounts();
      fromAccount = acc.from;
      toAccount = acc.to;
      if (!fromAccount || !toAccount || fromAccount === toAccount){
        const alertBox = document.getElementById('simAlertBox');
        alertBox.className = 'sim-alert warn';
        alertBox.textContent = !fromAccount || !toAccount
          ? 'Selecione a conta de origem e a conta de destino.'
          : 'A conta de origem e a conta de destino devem ser diferentes.';
        const focusEl = document.getElementById(fromAccount && toAccount ? 'fTransferTo' : (fromAccount ? 'fTransferTo' : 'fTransferFrom'));
        if (focusEl) focusEl.focus();
        return;
      }
    }

    const existingIdx = editingRuleId ? state.rules.findIndex(r => r.id === editingRuleId) : -1;
    const prevRuleForTransfer = existingIdx >= 0 ? state.rules[existingIdx] : null;
    let transferSource = '';
    let balanceAdjustedAt = '';
    let finalDesc = desc;
    if (isTransfer){
      transferSource = (prevRuleForTransfer && prevRuleForTransfer.pilar === 'transfer' && prevRuleForTransfer.transferSource)
        ? prevRuleForTransfer.transferSource
        : 'manual';
      const typedDesc = document.getElementById('fDesc').value.trim();
      const prevAuto = prevRuleForTransfer && prevRuleForTransfer.pilar === 'transfer'
        ? `Transferência ${prevRuleForTransfer.fromAccount} → ${prevRuleForTransfer.toAccount}`
        : '';
      finalDesc = (!typedDesc || (prevAuto && typedDesc === prevAuto))
        ? `Transferência ${fromAccount} → ${toAccount}`
        : typedDesc.slice(0, 120);
    }

    // Saldos individuais (Open Finance): reverte o delta anterior e aplica o novo (consolidado varia R$ 0,00)
    const skipBalanceDeltaOnEdit = Boolean(
      prevRuleForTransfer &&
      isManualTransferRule(prevRuleForTransfer) &&
      !shouldRevertManualTransfer(prevRuleForTransfer)
    );
    if (skipBalanceDeltaOnEdit){
      balanceAdjustedAt = String(prevRuleForTransfer.balanceAdjustedAt || '');
    } else if (prevRuleForTransfer || (isTransfer && transferSource === 'manual')){
      const revertRes = prevRuleForTransfer ? revertManualTransferBalance(prevRuleForTransfer) : { applied: false };
      if (isTransfer && transferSource === 'manual'){
        const adjRes = adjustTransferBalance(fromAccount, toAccount, amount);
        if (adjRes.applied){
          balanceAdjustedAt = new Date().toISOString();
        } else if (adjRes.reason !== 'no_accounts' && adjRes.reason !== 'no_api'){
          // Aborta atomicamente: desfaz a reversão e não salva nada
          if (revertRes.applied){
            adjustTransferBalance(prevRuleForTransfer.fromAccount, prevRuleForTransfer.toAccount, Number(prevRuleForTransfer.amount) || 0);
          }
          const alertBox = document.getElementById('simAlertBox');
          alertBox.className = 'sim-alert warn';
          alertBox.textContent = 'Não foi possível ajustar os saldos individuais das contas (saldo indisponível). Nada foi alterado.';
          return;
        }
      }
    }

    if (existingIdx >= 0){
      const prevRule = state.rules[existingIdx];
      const keepCardParcel = prevRule.freq === 'once' && freq === 'once' && Number(prevRule.parcelaTotal) > 1;
      const nextInstallments = freq === 'installments'
        ? installments
        : (keepCardParcel ? Number(prevRule.parcelaTotal) : 1);
      const nextParcelaTotal = freq === 'installments'
        ? installments
        : (keepCardParcel ? Number(prevRule.parcelaTotal) : 1);
      const nextParcelaAtual = keepCardParcel
        ? Math.min(nextParcelaTotal, Math.max(1, Number(prevRule.parcelaAtual) || 1))
        : 1;
      const nextRule = {
        ...prevRule,
        id: prevRule.id,
        pilar: modalPilar,
        desc: isTransfer ? finalDesc : desc,
        amount,
        startDate,
        freq,
        installments: nextInstallments,
        parcelaTotal: nextParcelaTotal,
        parcelaAtual: nextParcelaAtual,
        caixinhaId,
        categoria,
        cardName
      };
      if (isTransfer){
        nextRule.fromAccount = fromAccount;
        nextRule.toAccount = toAccount;
        nextRule.transferSource = transferSource;
        nextRule.balanceAdjustedAt = balanceAdjustedAt;
      } else {
        delete nextRule.fromAccount;
        delete nextRule.toAccount;
        delete nextRule.transferSource;
        delete nextRule.balanceAdjustedAt;
      }
      state.rules[existingIdx] = nextRule;
    } else {
      const newRule = {
        id: uid(),
        pilar: modalPilar,
        desc: isTransfer ? finalDesc : desc,
        amount,
        startDate,
        freq,
        installments,
        caixinhaId,
        categoria,
        cardName
      };
      if (isTransfer){
        newRule.fromAccount = fromAccount;
        newRule.toAccount = toAccount;
        newRule.transferSource = transferSource;
        newRule.balanceAdjustedAt = balanceAdjustedAt;
      }
      state.rules.push(newRule);

      if (caixinhaId){
        const cx = state.caixinhas.find(c => c.id === caixinhaId);
        if (cx) cx.balance = Math.round((Number(cx.balance) + amount) * 100) / 100;
      }
    }

    const wasEditing = existingIdx >= 0;
    editingRuleId = null;
    saveState();
    document.getElementById('modalLaunch').classList.remove('open');
    if (!wasEditing || freq === 'once'){
      viewYm = startDate.slice(0, 7);
      selectedDateStr = startDate;
    }
    renderAll();
  }

  // ===== EVENT LISTENERS =====
  document.querySelectorAll('.tab').forEach(btn => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      document.querySelectorAll('.tab').forEach(t => t.setAttribute('aria-selected', t === btn ? 'true' : 'false'));
      document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
      document.getElementById('panel-' + activeTab).classList.add('active');
      renderAll();
    });
  });

  // ===== SELETOR DE MÊS PERSONALIZADO (ESTILO TRABALHO) =====
  const mesIn = document.getElementById('mes');
  const mpBtn = document.getElementById('mpb');
  const mpTxt = document.getElementById('mpt');
  const mpList = document.getElementById('mpl');
  let mpKeysRange = '';

  function ymToIndex(ym){
    const [y, m] = String(ym || CURRENT_YM).split('-').map(Number);
    return y * 12 + (m - 1);
  }
  function indexToYm(v){
    return `${Math.floor(v / 12)}-${String((v % 12) + 1).padStart(2, '0')}`;
  }

  function syncMonthPicker(){
    const curIdx = ymToIndex(CURRENT_YM);
    const minBound = curIdx - 60;
    const maxBound = curIdx + 60;
    let ini = curIdx - 12;
    let fim = curIdx + 18;
    const consider = (ym) => {
      if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return;
      const idx = ymToIndex(ym);
      const clamped = Math.max(minBound, Math.min(maxBound, idx));
      if (clamped < ini) ini = clamped;
      if (clamped > fim) fim = clamped;
    };
    consider(viewYm);
    consider(state.baseMonth);
    (state.rules || []).forEach(r => { if (r && r.startDate) consider(r.startDate.slice(0, 7)); });

    const rangeKey = `${ini}:${fim}`;
    if (mpKeysRange !== rangeKey){
      mpKeysRange = rangeKey;
      const keys = [];
      for (let v = ini; v <= fim; v++) keys.push(indexToYm(v));
      mpList.innerHTML = keys.map(k => `<li role="option" tabindex="-1" data-k="${k}">${formatMonthFull(k)}${k === CURRENT_YM ? ' <small>(atual)</small>' : ''}</li>`).join('');
    }
    mesIn.value = viewYm;
    mpTxt.textContent = formatMonthFull(viewYm);
    mpList.querySelectorAll('li').forEach(li => li.setAttribute('aria-selected', li.dataset.k === viewYm ? 'true' : 'false'));
  }

  function openMonthPicker(){
    syncMonthPicker();
    mpList.hidden = false;
    mpBtn.setAttribute('aria-expanded', 'true');
    const sel = mpList.querySelector('[aria-selected="true"]');
    if (sel){
      mpList.scrollTop = sel.offsetTop - mpList.clientHeight / 2 + sel.offsetHeight / 2;
      sel.focus({ preventScroll: true });
    }
  }
  function closeMonthPicker(focusBtn){
    mpList.hidden = true;
    mpBtn.setAttribute('aria-expanded', 'false');
    if (focusBtn) mpBtn.focus();
  }
  function chooseMonth(k){
    if (!k) return;
    viewYm = k;
    mesIn.value = k;
    closeMonthPicker(true);
    renderAll();
  }

  mpBtn.addEventListener('click', () => mpList.hidden ? openMonthPicker() : closeMonthPicker(false));
  mpBtn.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp'){ e.preventDefault(); openMonthPicker(); }
  });
  mpList.addEventListener('click', (e) => {
    const li = e.target.closest('li[data-k]');
    if (li) chooseMonth(li.dataset.k);
  });
  mpList.addEventListener('keydown', (e) => {
    const li = document.activeElement;
    if (e.key === 'ArrowDown'){ e.preventDefault(); (li && li.nextElementSibling ? li.nextElementSibling : li).focus(); }
    else if (e.key === 'ArrowUp'){ e.preventDefault(); (li && li.previousElementSibling ? li.previousElementSibling : li).focus(); }
    else if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); if (li && li.dataset && li.dataset.k) chooseMonth(li.dataset.k); }
    else if (e.key === 'Escape'){ closeMonthPicker(true); }
  });
  document.addEventListener('pointerdown', (e) => {
    if (!mpList.hidden && !e.target.closest('.mp')) closeMonthPicker(false);
  });

  // Filter chips & smart filter controls
  document.getElementById('filterChips').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    filterState.pilar = chip.dataset.filter || 'todos';
    if (filterState.pilar !== 'todos' && filterState.pilar !== 'cartao'){
      filterState.card = '';
    }
    syncFilterControlsUI();
    renderAll();
  });

  const finSearchEl = document.getElementById('finSearchInput');
  if (finSearchEl){
    finSearchEl.addEventListener('input', () => {
      filterState.search = finSearchEl.value || '';
      renderAll();
    });
  }
  const finCatSelEl = document.getElementById('finCatFilter');
  if (finCatSelEl){
    finCatSelEl.addEventListener('change', () => {
      filterState.categoria = finCatSelEl.value || '';
      renderAll();
    });
  }
  const finCardSelEl = document.getElementById('finCardFilter');
  if (finCardSelEl){
    finCardSelEl.addEventListener('change', () => {
      filterState.card = finCardSelEl.value || '';
      if (filterState.card && filterState.pilar !== 'todos' && filterState.pilar !== 'cartao'){
        filterState.pilar = 'todos';
      }
      syncFilterControlsUI();
      renderAll();
    });
  }
  const finInstBtnEl = document.getElementById('finInstFilter');
  if (finInstBtnEl){
    finInstBtnEl.addEventListener('click', () => {
      filterState.onlyInstallments = !filterState.onlyInstallments;
      syncFilterControlsUI();
      renderAll();
    });
  }

  const activeStripEl = document.getElementById('activeFilterStrip');
  if (activeStripEl){
    activeStripEl.addEventListener('click', (e) => {
      const clearOne = e.target.closest('[data-clear-filter]');
      if (clearOne){
        const key = clearOne.dataset.clearFilter;
        if (key === 'pilar') filterState.pilar = 'todos';
        else if (key === 'search') filterState.search = '';
        else if (key === 'categoria') filterState.categoria = '';
        else if (key === 'card') filterState.card = '';
        else if (key === 'installments') filterState.onlyInstallments = false;
        syncFilterControlsUI();
        renderAll();
        return;
      }
      if (e.target.closest('[data-clear-all-filters]')){
        resetAllFilters();
      }
    });
  }

  const catSpendCardEl = document.getElementById('catSpendCard');
  if (catSpendCardEl){
    catSpendCardEl.addEventListener('click', (e) => {
      const collapseBtn = e.target.closest('[data-toggle-cat-collapse]');
      if (collapseBtn){
        catMobileCollapsed = !catMobileCollapsed;
        renderAll();
        return;
      }
      const scopeBtn = e.target.closest('[data-cat-scope]');
      if (scopeBtn){
        catScope = scopeBtn.dataset.catScope || 'todos';
        renderAll();
        return;
      }
      const moreBtn = e.target.closest('[data-toggle-cat-more]');
      if (moreBtn){
        catExpanded = !catExpanded;
        renderAll();
        return;
      }
      const barBtn = e.target.closest('[data-cat-widget-select]');
      if (barBtn){
        const chosen = barBtn.dataset.catWidgetSelect || '';
        const togglingOff = normalizeKey(filterState.categoria) === normalizeKey(chosen);
        filterState.categoria = togglingOff ? '' : chosen;
        if (!togglingOff){
          if (catScope === 'cartao'){
            filterState.pilar = 'cartao';
          } else if (catScope === 'conta'){
            filterState.card = '';
            if (filterState.pilar === 'cartao' || filterState.pilar === 'entrada' || filterState.pilar === 'economia' || filterState.pilar === 'transfer'){
              filterState.pilar = 'todos';
            }
          } else if (filterState.pilar === 'entrada' || filterState.pilar === 'economia' || filterState.pilar === 'transfer'){
            filterState.pilar = 'todos';
          }
          syncFilterControlsUI();
          const diaTabBtn = document.querySelector('[data-tab="dia"]');
          if (diaTabBtn){
            diaTabBtn.click();
            return;
          }
        } else {
          syncFilterControlsUI();
        }
        renderAll();
      }
    });
  }

  // Click on day row (or clickable category/card pills inside row)
  document.getElementById('tbodyDias').addEventListener('click', (e) => {
    const clearBtn = e.target.closest('[data-clear-all-filters]');
    if (clearBtn){
      e.stopPropagation();
      resetAllFilters();
      return;
    }
    const cardPill = e.target.closest('[data-filter-card]');
    if (cardPill){
      e.stopPropagation();
      const targetCard = cardPill.dataset.filterCard || '';
      filterState.card = filterState.card === targetCard ? '' : targetCard;
      if (filterState.card && filterState.pilar !== 'todos' && filterState.pilar !== 'cartao'){
        filterState.pilar = 'todos';
        syncFilterControlsUI();
      }
      renderAll();
      return;
    }
    const catPill = e.target.closest('[data-filter-cat]');
    if (catPill){
      e.stopPropagation();
      const targetCat = catPill.dataset.filterCat || '';
      filterState.categoria = normalizeKey(filterState.categoria) === normalizeKey(targetCat) ? '' : targetCat;
      renderAll();
      return;
    }

    const tr = e.target.closest('tr[data-date]');
    if (!tr) return;
    selectedDateStr = tr.dataset.date;
    renderAll();

    // On mobile (< 980px), open Day Modal immediately
    if (window.innerWidth < 980){
      const timeline = simulateTimeline(state, viewYm, viewYm);
      const dayObj = timeline[viewYm].days.find(d => d.dateStr === selectedDateStr);
      if (dayObj){
        const detail = buildDayDetailHtml(dayObj);
        document.getElementById('modalDayTitle').textContent = 'Dia ' + detail.title;
        document.getElementById('modalDayBody').innerHTML = detail.html;
        document.getElementById('modalDay').classList.add('open');
      }
    }
  });

  // Delegate actions inside Day Inspector & Day Modal
  document.body.addEventListener('click', (e) => {
    const closeBtn = e.target.closest('[data-close]');
    if (closeBtn){
      document.getElementById(closeBtn.dataset.close).classList.remove('open');
      return;
    }

    const quickPilarBtn = e.target.closest('[data-quick-pilar]');
    if (quickPilarBtn){
      const qp = quickPilarBtn.dataset.quickPilar || 'todos';
      filterState.pilar = filterState.pilar === qp ? 'todos' : qp;
      syncFilterControlsUI();
      renderAll();
      return;
    }

    const editOpeningBtn = e.target.closest('[data-edit-opening]');
    if (editOpeningBtn){
      openOpeningBalanceModal();
      return;
    }

    const editDailyBtn = e.target.closest('[data-edit-daily-budget]');
    if (editDailyBtn){
      openDailyBudgetModal();
      return;
    }

    const delDailyBtn = e.target.closest('[data-del-daily-budget]');
    if (delDailyBtn){
      state.dailyBudget = 0;
      state.dailyMode = 'off';
      state.skippedDailyDates = [];
      saveState();
      document.getElementById('modalDay').classList.remove('open');
      renderAll();
      return;
    }

    const toggleDailyBtn = e.target.closest('[data-toggle-daily]');
    if (toggleDailyBtn){
      const ds = toggleDailyBtn.dataset.toggleDaily;
      const idx = state.skippedDailyDates.indexOf(ds);
      if (idx >= 0) state.skippedDailyDates.splice(idx, 1);
      else state.skippedDailyDates.push(ds);
      saveState();
      renderAll();
      if (document.getElementById('modalDay').classList.contains('open')){
        const timeline = simulateTimeline(state, viewYm, viewYm);
        const dayObj = timeline[viewYm].days.find(d => d.dateStr === ds);
        if (dayObj) document.getElementById('modalDayBody').innerHTML = buildDayDetailHtml(dayObj).html;
      }
      return;
    }

    const openCyclesBtn = e.target.closest('[data-open-card-cycles]');
    if (openCyclesBtn){
      const focusBrand = openCyclesBtn.dataset.openCardCycles || '';
      const mdDay = document.getElementById('modalDay');
      if (mdDay) mdDay.classList.remove('open');
      const api = getOfApi();
      if (api && typeof api.openCardCyclesModal === 'function'){
        api.openCardCyclesModal(focusBrand);
      }
      return;
    }

    const openEditLoanBtn = e.target.closest('[data-open-edit-loan]');
    if (openEditLoanBtn){
      const loanId = openEditLoanBtn.dataset.openEditLoan || '';
      const mdDay = document.getElementById('modalDay');
      if (mdDay) mdDay.classList.remove('open');
      const api = getOfApi();
      if (api && typeof api.openEditLoanModal === 'function'){
        api.openEditLoanModal(loanId);
      }
      return;
    }

    const gotoRecBtn = e.target.closest('[data-goto-reconcile]');
    if (gotoRecBtn){
      const ofTabBtn = document.querySelector('[data-tab="openfinance"]');
      if (ofTabBtn) ofTabBtn.click();
      else {
        activeTab = 'openfinance';
        renderAll();
      }
      const recBtn = document.getElementById('btnOfReconcileAll');
      if (recBtn){
        try { if (typeof recBtn.scrollIntoView === 'function') recBtn.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (err) {}
        try { if (typeof recBtn.focus === 'function') recBtn.focus(); } catch (err) {}
      }
      return;
    }

    const editRuleBtn = e.target.closest('[data-edit-rule]');
    if (editRuleBtn){
      const rId = editRuleBtn.dataset.editRule;
      const rule = state.rules.find(r => r.id === rId);
      if (rule){
        document.getElementById('modalDay').classList.remove('open');
        openLaunchModal(null, null, rule);
      }
      return;
    }

    const editFullBtn = e.target.closest('[data-edit-rule-full]');
    if (editFullBtn){
      const rId = editFullBtn.dataset.editRuleFull;
      const rule = state.rules.find(r => r.id === rId);
      if (rule) openLaunchModal(null, null, rule);
      return;
    }

    const delRuleBtn = e.target.closest('[data-del-rule]');
    if (delRuleBtn){
      const rId = delRuleBtn.dataset.delRule;
      const delRule = state.rules.find(r => r.id === rId);
      if (delRule) revertManualTransferBalance(delRule);
      state.rules = state.rules.filter(r => r.id !== rId);
      saveState();
      document.getElementById('modalDay').classList.remove('open');
      renderAll();
      return;
    }

    const delFullBtn = e.target.closest('[data-del-rule-full]');
    if (delFullBtn){
      const delFullRule = state.rules.find(r => r.id === delFullBtn.dataset.delRuleFull);
      if (delFullRule) revertManualTransferBalance(delFullRule);
      state.rules = state.rules.filter(r => r.id !== delFullBtn.dataset.delRuleFull);
      saveState();
      renderAll();
      return;
    }

    const jumpTr = e.target.closest('tr[data-jump-ym]');
    if (jumpTr){
      viewYm = jumpTr.dataset.jumpYm;
      document.querySelector('[data-tab="dia"]').click();
      return;
    }

    const delCxBtn = e.target.closest('[data-del-cx]');
    if (delCxBtn){
      const id = delCxBtn.dataset.delCx;
      state.caixinhas = state.caixinhas.filter(c => c.id !== id);
      saveState();
      renderAll();
      return;
    }

    const moveCxBtn = e.target.closest('[data-cx-move]');
    if (moveCxBtn){
      openCaixinhaMoveModal(moveCxBtn.dataset.cxMove, moveCxBtn.dataset.cxType);
      return;
    }
  });

  // Launch modal events
  document.getElementById('btnBannerSim').addEventListener('click', () => openLaunchModal());
  document.getElementById('pilarSelector').addEventListener('click', (e) => {
    const btn = e.target.closest('.pilar-btn');
    if (!btn) return;
    modalPilar = btn.dataset.p;
    updatePilarButtons();
    updateImpactSimulation();
  });
  attachCurrencyMask(document.getElementById('fVal'), 0);
  document.getElementById('fVal').addEventListener('input', updateImpactSimulation);
  ['fTransferFrom', 'fTransferTo', 'fCardName'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', updateImpactSimulation);
  });
  document.getElementById('fDate').addEventListener('change', updateImpactSimulation);
  document.getElementById('fFreq').addEventListener('change', () => {
    document.getElementById('fgInstallments').style.display = document.getElementById('fFreq').value === 'installments' ? 'block' : 'none';
    updateImpactSimulation();
  });
  document.getElementById('fInstallments').addEventListener('input', updateImpactSimulation);
  document.getElementById('btnConfirmLaunch').addEventListener('click', confirmLaunch);

  // Caixinha modals
  document.getElementById('btnNewCaixinha').addEventListener('click', () => {
    document.getElementById('modalCxTitle').textContent = 'Nova Caixinha';
    document.getElementById('modalCxBody').innerHTML = `
      <div class="fg"><label>Nome da Caixinha</label><input type="text" id="cxNewName" placeholder="Ex: Reserva, Carro, Viagem"></div>
      <div class="row-2">
        <div class="fg"><label>Saldo Atual (R$)</label><input type="text" id="cxNewBal" inputmode="numeric" value="R$ 0,00"></div>
        <div class="fg"><label>Meta (R$ - opcional)</label><input type="text" id="cxNewGoal" inputmode="numeric" value="R$ 0,00"></div>
      </div>
      <button type="button" class="btn btn-brand btn-full" id="btnCreateCxConfirm">Criar Caixinha</button>
    `;
    attachCurrencyMask(document.getElementById('cxNewBal'), 0);
    attachCurrencyMask(document.getElementById('cxNewGoal'), 0);
    document.getElementById('modalCaixinha').classList.add('open');
    document.getElementById('btnCreateCxConfirm').onclick = () => {
      const name = document.getElementById('cxNewName').value.trim();
      if (!name) return;
      state.caixinhas.push({
        id: uid(),
        name,
        balance: parseBRLInput(document.getElementById('cxNewBal').value),
        goal: parseBRLInput(document.getElementById('cxNewGoal').value)
      });
      saveState();
      document.getElementById('modalCaixinha').classList.remove('open');
      renderAll();
    };
  });

  function openCaixinhaMoveModal(cxId, type){
    const cx = state.caixinhas.find(c => c.id === cxId);
    if (!cx) return;
    const isAporte = type === 'aporte';
    document.getElementById('modalCxTitle').textContent = `${isAporte ? 'Aportar em' : 'Resgatar de'}: ${cx.name}`;
    document.getElementById('modalCxBody').innerHTML = `
      <p style="font-size:13px;color:var(--muted);margin-top:0">
        Saldo atual na caixinha: <strong>${formatBRL(cx.balance)}</strong>.<br>
        ${isAporte ? 'O valor será descontado do seu saldo previsto no dia escolhido.' : 'O valor entrará como crédito disponível no seu saldo previsto no dia escolhido.'}
      </p>
      <div class="row-2">
        <div class="fg"><label>Valor (R$)</label><input type="text" id="cxMoveVal" inputmode="numeric" value="R$ 0,00"></div>
        <div class="fg"><label>Data</label><input type="date" id="cxMoveDate" value="${TODAY_STR}"></div>
      </div>
      <button type="button" class="btn ${isAporte ? 'btn-green' : 'btn-brand'} btn-full" id="btnConfirmCxMove">
        Confirmar ${isAporte ? 'Aporte' : 'Resgate'}
      </button>
    `;
    attachCurrencyMask(document.getElementById('cxMoveVal'), 0);
    document.getElementById('modalCaixinha').classList.add('open');
    document.getElementById('btnConfirmCxMove').onclick = () => {
      const val = parseBRLInput(document.getElementById('cxMoveVal').value);
      const dt = document.getElementById('cxMoveDate').value || TODAY_STR;
      if (val <= 0) return;

      if (isAporte){
        cx.balance = Math.round((cx.balance + val) * 100) / 100;
        state.rules.push({
          id: uid(),
          pilar: 'economia',
          desc: `Aporte: ${cx.name}`,
          amount: val,
          startDate: dt,
          freq: 'once',
          installments: 1,
          caixinhaId: cx.id
        });
      } else {
        cx.balance = Math.max(0, Math.round((cx.balance - val) * 100) / 100);
        state.rules.push({
          id: uid(),
          pilar: 'entrada',
          desc: `Resgate: ${cx.name}`,
          amount: val,
          startDate: dt,
          freq: 'once',
          installments: 1
        });
      }
      saveState();
      document.getElementById('modalCaixinha').classList.remove('open');
      renderAll();
    };
  }

  function escapeHtml(str){
    return String(str || '').replace(/[&<>"']/g, s => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
  }

  // Close backdrops on outside click
  document.querySelectorAll('.modal-backdrop').forEach(bd => {
    bd.addEventListener('click', (e) => {
      if (e.target === bd) bd.classList.remove('open');
    });
  });

  // ===== SINCRONIZAÇÃO GOOGLE SHEETS (FINANCEIRO) =====
  const FIN_SHEETS_URL_KEY = 'fin_sheets_url';
  const FIN_SHEETS_TOKEN_KEY = 'fin_sheets_token';
  const FIN_LAST_SYNC_KEY = 'fin_sheets_last_sync';

  function readSyncUrl(){
    try{
      return String(localStorage.getItem(FIN_SHEETS_URL_KEY) || localStorage.getItem('financeiro_sheets_url') || '').trim();
    }catch(e){ return ''; }
  }
  function saveSyncUrl(u){
    try{
      if (u) localStorage.setItem(FIN_SHEETS_URL_KEY, u);
      else localStorage.removeItem(FIN_SHEETS_URL_KEY);
      localStorage.removeItem('financeiro_sheets_url');
    }catch(e){}
  }
  function readSyncToken(){
    try{ return String(localStorage.getItem(FIN_SHEETS_TOKEN_KEY) || '').trim(); }catch(e){ return ''; }
  }
  function saveSyncToken(tk){
    try{
      if (tk) localStorage.setItem(FIN_SHEETS_TOKEN_KEY, tk);
      else localStorage.removeItem(FIN_SHEETS_TOKEN_KEY);
    }catch(e){}
  }
  function readLastSync(){
    try{
      return Number(localStorage.getItem(FIN_LAST_SYNC_KEY) || localStorage.getItem('financeiro_last_sync')) || 0;
    }catch(e){ return 0; }
  }
  function saveLastSync(ts){
    try{
      if (ts) localStorage.setItem(FIN_LAST_SYNC_KEY, String(ts));
      else localStorage.removeItem(FIN_LAST_SYNC_KEY);
      localStorage.removeItem('financeiro_last_sync');
    }catch(e){}
  }

  let syncTimer = null;
  let syncBusy = false;
  let syncDirty = false;
  let syncStatusKind = '';
  let syncStatusMsg = 'Nenhuma planilha conectada neste aparelho.';

  function setSyncUI(kind, lbl, detail){
    syncStatusKind = kind || '';
    if (detail) syncStatusMsg = detail;
    const b = document.getElementById('btnSync');
    const t = document.getElementById('syncLbl');
    const st = document.getElementById('syStat');
    if (b){
      b.className = 'sync-btn' + (kind ? ' ' + kind : '');
      b.title = 'Sincronização: ' + lbl;
      b.setAttribute('aria-label', 'Sincronização: ' + lbl);
    }
    if (t) t.textContent = lbl;
    if (st){
      st.textContent = syncStatusMsg;
      st.className = 'sy-stat' + (kind === 'ok' ? ' ok' : kind === 'err' ? ' err' : '');
    }
    const cfgPill = document.getElementById('cfgSheetsStatusPill');
    if (cfgPill){
      const pillTone = kind === 'ok' ? 'st-ok' : (kind === 'err' ? 'st-danger' : (kind === 'dirty' ? 'st-warn' : (kind === 'busy' ? 'st-info' : 'st-muted')));
      cfgPill.className = 'cfg-pill ' + pillTone;
      cfgPill.textContent = lbl || 'Não conectado';
    }
  }

  function refreshSyncBadge(){
    const url = readSyncUrl();
    const last = readLastSync();
    if (!url){
      setSyncUI('', 'Conectar Sheets', 'Nenhuma planilha conectada neste aparelho.');
      return;
    }
    if (last){
      const hm = new Date(last).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      setSyncUI('ok', 'Sincronizado • ' + hm, 'Sincronizado com sucesso às ' + hm + '.');
    } else {
      setSyncUI('', 'Sheets configurado', 'Pronto para sincronizar com Google Sheets.');
    }
  }

  function validateSyncConfig(u, tk){
    let parsed;
    try{ parsed = new URL(u); }catch(e){ return 'URL inválida. Cole o link completo https://script.google.com/macros/s/.../exec'; }
    if (parsed.protocol !== 'https:') return 'Por segurança, apenas URLs HTTPS são permitidas.';
    if (!tk || tk.length < 8 || tk === 'TROQUE_ESTE_TOKEN_SECRETO'){
      return 'Defina um token forte com pelo menos 8 caracteres (igual ao SECRET_TOKEN do Code.gs).';
    }
    return null;
  }

  function genSecureToken(){
    const arr = new Uint8Array(18);
    (window.crypto || window.msCrypto).getRandomValues(arr);
    return Array.from(arr, b => b.toString(16).padStart(2, '0')).join('');
  }

  function buildAppsScriptCode(currentToken){
    const tk = String(currentToken || '').trim() || 'TROQUE_ESTE_TOKEN_SECRETO';
    const safeTk = tk.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    return `/**
 * Backend Google Apps Script — Controle Financeiro (Controle Vida)
 * Como usar:
 * 1. Abra sua planilha no Google Sheets > Extensões > Apps Script.
 * 2. Apague o conteúdo padrão e cole todo este código.
 * 3. Confira a constante SECRET_TOKEN abaixo (use o mesmo token do modal no app).
 * 4. Clique em Implantar > Nova implantação > Tipo: App da Web
 *    - Executar como: Eu
 *    - Quem pode acessar: Qualquer pessoa
 * 5. Copie a URL gerada (/exec) e cole no painel Financeiro (botão "Conectar Sheets").
 */

const SECRET_TOKEN = "${safeTk}";

const SCHEMA = {
  FIN_Lancamentos: [
    "id",
    "data",
    "descricao",
    "tipo",
    "recorrencia",
    "parcela_atual",
    "parcela_total",
    "valor",
    "status",
    "caixinha_id",
    "categoria",
    "criado_em",
    "cartao",
    "conta_origem",
    "conta_destino"
  ],
  FIN_Cartoes: [
    "cartao_id",
    "nome",
    "emissor",
    "final",
    "fatura_atual",
    "limite_total",
    "limite_disponivel",
    "fechamento",
    "vencimento",
    "atualizado_em"
  ],
  FIN_Economias: [
    "caixinha_id",
    "nome",
    "saldo_atual",
    "meta_valor",
    "cor",
    "ativa",
    "criado_em"
  ],
  FIN_Fechamento_Mensal: [
    "competencia",
    "saldo_inicial",
    "total_entradas",
    "total_saidas",
    "saldo_final",
    "fechado"
  ]
};

function setupDatabase() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SCHEMA).forEach(name => {
    let sh = ss.getSheetByName(name);
    const headers = SCHEMA[name];
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
      sh.getRange(1, 1, 1, headers.length)
        .setBackground("#15803d")
        .setFontColor("#ffffff")
        .setFontWeight("bold")
        .setHorizontalAlignment("center");
      sh.setFrozenRows(1);
    } else if (sh.getLastColumn() < headers.length) {
      // Planilha existente com cabeçalho antigo: estende as colunas novas (ex.: conta_origem/conta_destino) sem tocar nos dados
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
      sh.getRange(1, 1, 1, headers.length)
        .setBackground("#15803d")
        .setFontColor("#ffffff")
        .setFontWeight("bold")
        .setHorizontalAlignment("center");
    }
  });
  ["Página1", "Sheet1"].forEach(defName => {
    const defSh = ss.getSheetByName(defName);
    if (defSh && ss.getSheets().length > 1 && defSh.getLastRow() === 0) {
      ss.deleteSheet(defSh);
    }
  });
  return ss;
}

function isAuthorized(token) {
  const expected = String(SECRET_TOKEN || "").trim();
  const provided = String(token || "").trim();
  if (!expected || expected === "TROQUE_ESTE_TOKEN_SECRETO" || expected.length < 8) return false;
  if (provided.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ provided.charCodeAt(i);
  }
  return diff === 0;
}

function sanitizeCellText(val) {
  const s = String(val == null ? "" : val).replace(/[\\u0000-\\u001F\\u007F]/g, "").trim();
  if (/^[=+\\-@]/.test(s)) return "'" + s;
  return s;
}

function cleanCellText(val) {
  return String(val == null ? "" : val).replace(/^'/, "").trim();
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function formatDateCell(val) {
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, Session.getScriptTimeZone() || "America/Sao_Paulo", "yyyy-MM-dd");
  }
  return String(val == null ? "" : val).trim();
}

function readSheetObjects(ss, tableName, dateCols) {
  const sh = ss.getSheetByName(tableName);
  const headers = SCHEMA[tableName];
  if (!sh || sh.getLastRow() <= 1) return [];
  const numCols = Math.min(headers.length, Math.max(1, sh.getLastColumn()));
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, numCols).getValues();
  return rows
    .filter(r => r.some(cell => cell !== "" && cell !== null && cell !== undefined))
    .map(r => {
      const obj = {};
      headers.forEach((h, idx) => {
        const v = idx < numCols ? r[idx] : "";
        if (dateCols && dateCols.indexOf(h) !== -1) {
          obj[h] = formatDateCell(v);
        } else if (typeof v === "string") {
          obj[h] = cleanCellText(v);
        } else {
          obj[h] = v;
        }
      });
      return obj;
    });
}

function replaceTable(ss, tableName, rows, formatsCb) {
  const sh = ss.getSheetByName(tableName);
  const headers = SCHEMA[tableName];
  sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  if (sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(headers.length, sh.getLastColumn())).clearContent();
  }
  if (sh.getMaxRows() > 1) {
    sh.getRange(2, 1, sh.getMaxRows() - 1, Math.max(headers.length, sh.getLastColumn())).clearDataValidations();
  }
  if (rows.length > 0) {
    sh.getRange(2, 1, rows.length, headers.length).setValues(rows);
    if (formatsCb) formatsCb(sh, rows.length);
  }
}

function doGet(e) {
  try {
    const token = e && e.parameter ? e.parameter.token : "";
    if (!isAuthorized(token)) {
      return jsonOut({ status: "error", message: "Token inválido ou não autorizado." });
    }
    const ss = setupDatabase();
    const lancamentos = readSheetObjects(ss, "FIN_Lancamentos", ["data", "criado_em"]);
    const cartoes = readSheetObjects(ss, "FIN_Cartoes", ["fechamento", "vencimento", "atualizado_em"]);
    const economias = readSheetObjects(ss, "FIN_Economias", ["criado_em"]);
    const fechamentos = readSheetObjects(ss, "FIN_Fechamento_Mensal", ["competencia"]);
    return jsonOut({
      status: "success",
      lancamentos: lancamentos,
      cartoes: cartoes,
      economias: economias,
      fechamentos: fechamentos
    });
  } catch (err) {
    return jsonOut({ status: "error", message: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    const raw = (e && e.postData && e.postData.contents) || "{}";
    if (raw.length > 2500000) {
      return jsonOut({ status: "error", message: "Payload excede o limite permitido (2,5 MB)." });
    }
    const body = JSON.parse(raw);
    if (!isAuthorized(body.token)) {
      return jsonOut({ status: "error", message: "Token inválido ou não autorizado." });
    }
    const ss = setupDatabase();
    if (body.action === "sync_all") {
      const lancRows = (Array.isArray(body.lancamentos) ? body.lancamentos : []).map(it => [
        sanitizeCellText(it.id),
        sanitizeCellText(it.data),
        sanitizeCellText(it.descricao),
        sanitizeCellText(it.tipo),
        sanitizeCellText(it.recorrencia),
        Number(it.parcela_atual) || 1,
        Number(it.parcela_total) || 1,
        Number(it.valor) || 0,
        sanitizeCellText(it.status),
        sanitizeCellText(it.caixinha_id),
        sanitizeCellText(it.categoria),
        sanitizeCellText(it.criado_em),
        sanitizeCellText(it.cartao || ""),
        sanitizeCellText(it.conta_origem || ""),
        sanitizeCellText(it.conta_destino || "")
      ]);
      replaceTable(ss, "FIN_Lancamentos", lancRows, (sh, n) => {
        sh.getRange(2, 1, n, 1).setNumberFormat("@");
        sh.getRange(2, 2, n, 1).setNumberFormat("yyyy-mm-dd");
        sh.getRange(2, 6, n, 2).setNumberFormat("0");
        sh.getRange(2, 8, n, 1).setNumberFormat("R$ #,##0.00");
        sh.getRange(2, 13, n, 3).setNumberFormat("@");
        const tipoRule = SpreadsheetApp.newDataValidation()
          .requireValueInList(["entrada", "saida", "cartao", "economia", "diario", "transfer"], true)
          .setAllowInvalid(true)
          .build();
        sh.getRange(2, 4, n, 1).setDataValidation(tipoRule);
        const contaRule = SpreadsheetApp.newDataValidation()
          .requireValueInList(["Nubank", "Itaú", "Mercado Pago", "Porto Bank"], true)
          .setAllowInvalid(true)
          .build();
        sh.getRange(2, 14, n, 2).setDataValidation(contaRule);
      });

      if (Array.isArray(body.cartoes)) {
        const cartoesRows = body.cartoes.map(cc => [
          sanitizeCellText(cc.cartao_id),
          sanitizeCellText(cc.nome),
          sanitizeCellText(cc.emissor),
          sanitizeCellText(cc.final),
          Number(cc.fatura_atual) || 0,
          Number(cc.limite_total) || 0,
          Number(cc.limite_disponivel) || 0,
          sanitizeCellText(cc.fechamento),
          sanitizeCellText(cc.vencimento),
          sanitizeCellText(cc.atualizado_em)
        ]);
        replaceTable(ss, "FIN_Cartoes", cartoesRows, (sh, n) => {
          sh.getRange(2, 1, n, 1).setNumberFormat("@");
          sh.getRange(2, 4, n, 1).setNumberFormat("@");
          sh.getRange(2, 5, n, 3).setNumberFormat("R$ #,##0.00");
        });
      }

      const econRows = (Array.isArray(body.economias) ? body.economias : []).map(cx => [
        sanitizeCellText(cx.caixinha_id),
        sanitizeCellText(cx.nome),
        Number(cx.saldo_atual) || 0,
        Number(cx.meta_valor) || 0,
        sanitizeCellText(cx.cor || "#e8a317"),
        cx.ativa !== false,
        sanitizeCellText(cx.criado_em)
      ]);
      replaceTable(ss, "FIN_Economias", econRows, (sh, n) => {
        sh.getRange(2, 1, n, 1).setNumberFormat("@");
        sh.getRange(2, 3, n, 2).setNumberFormat("R$ #,##0.00");
      });

      const fechRows = (Array.isArray(body.fechamentos) ? body.fechamentos : []).map(f => [
        sanitizeCellText(f.competencia),
        Number(f.saldo_inicial) || 0,
        Number(f.total_entradas) || 0,
        Number(f.total_saidas) || 0,
        Number(f.saldo_final) || 0,
        !!f.fechado
      ]);
      replaceTable(ss, "FIN_Fechamento_Mensal", fechRows, (sh, n) => {
        sh.getRange(2, 1, n, 1).setNumberFormat("@");
        sh.getRange(2, 2, n, 4).setNumberFormat("R$ #,##0.00");
      });
    }
    return jsonOut({ status: "success", serverTime: Date.now() });
  } catch (err) {
    return jsonOut({ status: "error", message: String(err && err.message ? err.message : err) });
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}`;
  }

  function normalizeDateISO(val){
    if (val instanceof Date && !isNaN(val.getTime())){
      return toDateStr(val.getFullYear(), val.getMonth() + 1, val.getDate());
    }
    const s = String(val == null ? '' : val).trim();
    const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})/);
    if (isoMatch) return isoMatch[1];
    const brMatch = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (brMatch) return `${brMatch[3]}-${brMatch[2]}-${brMatch[1]}`;
    const dt = new Date(s);
    if (!isNaN(dt.getTime())) return toDateStr(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
    return TODAY_STR;
  }

  function normalizeYm(val){
    const s = String(val == null ? '' : val).trim();
    const ymMatch = s.match(/^(\d{4}-\d{2})/);
    if (ymMatch) return ymMatch[1];
    const brYm = s.match(/^(\d{2})\/(\d{4})$/);
    if (brYm) return `${brYm[2]}-${brYm[1]}`;
    return normalizeDateISO(s).slice(0, 7);
  }

  function freqToRecorrencia(freq){
    if (freq === 'monthly') return 'fixo';
    if (freq === 'installments') return 'parcelado';
    return 'unico';
  }

  function recorrenciaToFreq(rec){
    const v = String(rec || '').trim().toLowerCase();
    if (v === 'fixo' || v === 'monthly') return 'monthly';
    if (v === 'parcelado' || v === 'installments') return 'installments';
    return 'once';
  }

  function round2(n){
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  function readCreditCardsForSync(){
    try{
      const raw = localStorage.getItem('fin_open_finance_v1');
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      const list = parsed && Array.isArray(parsed.creditCards) ? parsed.creditCards : [];
      return list
        .filter(cc => cc && resolveCardBrand((cc.cardName || '') + ' ' + (cc.bank || '') + ' ' + (cc.brand || '')) !== 'porto')
        .map(cc => {
          const rawNome = cleanCardNameLabel(cc.cardName || cc.name || cc.bank || 'Cartão') || 'Cartão';
          const rawEmissor = cleanCardNameLabel(cc.bank || rawNome) || stripSensitiveCardNumbers(cc.bank || '').slice(0, 42);
          return {
            cartao_id: sanitizeSafeId(cc.id) || uid(),
            nome: rawNome,
            emissor: rawEmissor,
            final: '',
            fatura_atual: round2(Math.abs(Number(cc.currentBill) || 0)),
            limite_total: cc.creditLimit != null && isFinite(Number(cc.creditLimit)) ? round2(Math.max(0, Number(cc.creditLimit))) : 0,
            limite_disponivel: cc.availableCreditLimit != null && isFinite(Number(cc.availableCreditLimit)) ? round2(Math.max(0, Number(cc.availableCreditLimit))) : 0,
            fechamento: String(cc.balanceCloseDate || '').slice(0, 10),
            vencimento: String(cc.balanceDueDate || '').slice(0, 10),
            atualizado_em: String(cc.updatedAt || new Date().toISOString())
          };
        });
    }catch(e){ return []; }
  }

  function buildSyncPayload(){
    const lancamentos = (state.rules || [])
      .filter(r => r && !r.isCardBillAuto && !r.isDailyAuto && !String(r.id || '').startsWith('card_bill_auto_') && String(r.id || '') !== 'daily_auto')
      .map(r => {
      const dataIso = normalizeDateISO(r.startDate || TODAY_STR);
      const tipo = ['entrada', 'saida', 'cartao', 'economia', 'diario', 'transfer'].includes(r.pilar) ? r.pilar : 'saida';
      const rec = tipo === 'transfer' ? 'unico' : freqToRecorrencia(r.freq);
      const rawTotal = tipo === 'transfer' ? 1 : Math.max(1, parseInt(r.parcelaTotal || r.installments, 10) || 1);
      const parcelaTotal = (rec === 'parcelado' || rawTotal > 1) ? rawTotal : 1;
      const parcelaAtual = parcelaTotal > 1
        ? Math.min(parcelaTotal, Math.max(1, parseInt(r.parcelaAtual, 10) || 1))
        : 1;
      const status = ['efetivado', 'previsto', 'simulacao'].includes(r.status)
        ? r.status
        : (dataIso <= TODAY_STR ? 'efetivado' : 'previsto');

      const categoriaOut = String(r.categoria || (tipo === 'cartao' ? 'Outros' : (tipo === 'transfer' ? TRANSFER_CATEGORY : tipo)) || 'geral').trim().slice(0, 48);
      const caixinhaOut = tipo === 'economia' ? String(r.caixinhaId || '') : '';
      const cartaoOut = tipo === 'cartao' ? cleanCardNameLabel(r.cardName) : '';
      const contaOrigemOut = tipo === 'transfer' ? normalizeOwnAccountName(r.fromAccount) : '';
      const contaDestinoOut = tipo === 'transfer' ? normalizeOwnAccountName(r.toAccount) : '';

      return {
        id: String(r.id || uid()),
        data: dataIso,
        descricao: String(r.desc || ''),
        tipo,
        recorrencia: rec,
        parcela_atual: parcelaAtual,
        parcela_total: parcelaTotal,
        valor: round2(r.amount),
        status,
        caixinha_id: caixinhaOut,
        categoria: categoriaOut,
        criado_em: String(r.criadoEm || new Date().toISOString()),
        cartao: cartaoOut,
        conta_origem: contaOrigemOut,
        conta_destino: contaDestinoOut
      };
    });

    const cartoes = readCreditCardsForSync();

    const economias = (state.caixinhas || []).map(cx => ({
      caixinha_id: String(cx.id || uid()),
      nome: String(cx.name || 'Caixinha'),
      saldo_atual: round2(cx.balance),
      meta_valor: round2(cx.goal),
      cor: String(cx.cor || '#e8a317'),
      ativa: cx.ativa !== false,
      criado_em: String(cx.criadoEm || new Date().toISOString())
    }));

    const baseRef = state.baseMonth || CURRENT_YM;
    const horizonBase = ymAdd(baseRef, 11);
    const horizonView = ymAdd(viewYm, 11);
    const horizonYm = ymCompare(horizonView, horizonBase) >= 0 ? horizonView : horizonBase;
    const timeline = simulateTimeline(state, horizonYm);
    const fechamentos = Object.keys(timeline).sort().map(ym => {
      const m = timeline[ym];
      const totalSaidas = round2((Number(m.sumSaidas) || 0) + (Number(m.sumEconomias) || 0) + (Number(m.sumDiarios) || 0));
      const fechado = Boolean((state.fechamentosMap && state.fechamentosMap[ym]) || (ym < CURRENT_YM));
      return {
        competencia: ym,
        saldo_inicial: round2(m.opening),
        total_entradas: round2(m.sumEntradas),
        total_saidas: totalSaidas,
        saldo_final: round2(m.closing),
        fechado
      };
    });

    return { lancamentos, cartoes, economias, fechamentos };
  }

  function sanitizeSafeId(raw){
    return String(raw == null ? '' : raw).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  }

  function applyRemotePayload(json){
    if (!json || typeof json !== 'object') return;

    if (Array.isArray(json.lancamentos)){
      const prevRulesById = new Map((state.rules || []).filter(Boolean).map(r => [String(r.id), r]));
      state.rules = json.lancamentos
        .filter(row => row && (row.id || row.descricao))
        .map(row => {
          const tipoRaw = String(row.tipo || '').trim().toLowerCase();
          const pilar = ['entrada', 'saida', 'cartao', 'economia', 'diario', 'transfer'].includes(tipoRaw) ? tipoRaw : 'saida';
          const isTr = pilar === 'transfer';
          const safeRowId = sanitizeSafeId(row.id) || uid();
          const prevLocal = prevRulesById.get(safeRowId) || null;
          const freq = isTr ? 'once' : recorrenciaToFreq(row.recorrencia);
          const parcelaTotal = Math.max(1, parseInt(row.parcela_total, 10) || 1);
          const installments = freq === 'installments' ? Math.max(2, parcelaTotal) : (parcelaTotal > 1 ? parcelaTotal : 1);
          const parcelaAtual = (freq === 'installments' || parcelaTotal > 1)
            ? Math.min(Math.max(installments, parcelaTotal), Math.max(1, parseInt(row.parcela_atual, 10) || 1))
            : 1;
          return {
            id: safeRowId,
            pilar,
            desc: String(row.descricao || (isTr ? 'Transferência Interna' : 'Lançamento')),
            amount: Math.max(0, round2(row.valor)),
            startDate: normalizeDateISO(row.data),
            freq,
            installments: isTr ? 1 : installments,
            parcelaTotal: isTr ? 1 : parcelaTotal,
            parcelaAtual: isTr ? 1 : parcelaAtual,
            status: String(row.status || ''),
            caixinhaId: pilar === 'economia' && row.caixinha_id ? sanitizeSafeId(row.caixinha_id) : '',
            categoria: isTr
              ? (String(row.categoria || '').trim().slice(0, 48) || TRANSFER_CATEGORY)
              : String(row.categoria || '').trim().slice(0, 48),
            cardName: pilar === 'cartao' ? cleanCardNameLabel(row.cartao || row.cardName || '') : '',
            ...(pilar === 'cartao' && prevLocal && prevLocal.pilar === 'cartao' ? {
              ...(prevLocal.billId ? { billId: String(prevLocal.billId) } : {}),
              ...(prevLocal.billYm ? { billYm: String(prevLocal.billYm) } : {}),
              ...(prevLocal.billForecastDate ? { billForecastDate: String(prevLocal.billForecastDate) } : {}),
              ...(prevLocal.billPostDate ? { billPostDate: String(prevLocal.billPostDate) } : {})
            } : {}),
            ...(isTr ? {
              fromAccount: normalizeOwnAccountName(row.conta_origem || row.fromAccount || ''),
              toAccount: normalizeOwnAccountName(row.conta_destino || row.toAccount || ''),
              transferSource: safeRowId.startsWith('of_tr_') ? 'openfinance' : 'manual',
              balanceAdjustedAt: (prevLocal && prevLocal.pilar === 'transfer' && prevLocal.balanceAdjustedAt) ? String(prevLocal.balanceAdjustedAt) : ''
            } : {}),
            criadoEm: String(row.criado_em || '')
          };
        });
    }

    if (Array.isArray(json.cartoes) && json.cartoes.length){
      if (window.FinOpenFinance && typeof window.FinOpenFinance.syncCardsFromSheets === 'function'){
        window.FinOpenFinance.syncCardsFromSheets(json.cartoes);
      } else {
        try{
          const rawOf = localStorage.getItem('fin_open_finance_v1');
          const ofObj = rawOf ? JSON.parse(rawOf) : { version: 3, accounts: [], creditCards: [], cardAliases: {}, investments: [], loans: [], importedIds: {}, importCreditCards: true, lastSyncAt: '' };
          ofObj.version = 3;
          if (!ofObj.cardAliases || typeof ofObj.cardAliases !== 'object') ofObj.cardAliases = {};
          const prevMap = new Map((Array.isArray(ofObj.creditCards) ? ofObj.creditCards : []).filter(Boolean).map(x => [String(x.id), x]));
          const seenBrand = new Set();
          ofObj.creditCards = json.cartoes
            .filter(c => c && (c.cartao_id || c.nome))
            .filter(c => resolveCardBrand((c.nome || '') + ' ' + (c.emissor || '')) !== 'porto')
            .map(c => {
              const cid = sanitizeSafeId(c.cartao_id) || uid();
              const prev = prevMap.get(cid) || null;
              const alias = ofObj.cardAliases[cid];
              const aliasName = typeof alias === 'string' ? alias : (alias && alias.name ? alias.name : '');
              const aliasBrand = alias && typeof alias === 'object' ? (alias.brand || '') : '';
              const aliasBank = alias && typeof alias === 'object' ? (alias.bank || '') : '';
              const nome = cleanCardNameLabel(aliasName || c.nome || c.emissor || 'Cartão') || 'Cartão';
              const emissor = cleanCardNameLabel(aliasBank || c.emissor || nome) || stripSensitiveCardNumbers(aliasBank || c.emissor || nome).slice(0, 42);
              const limTot = round2(Math.max(0, Number(c.limite_total) || 0));
              const limDisp = round2(Math.max(0, Number(c.limite_disponivel) || 0));
              const brand = (aliasBrand && CARD_BRAND_NAMES[aliasBrand]) ? aliasBrand : resolveCardBrand(nome + ' ' + emissor);
              const closeIso = c.fechamento ? normalizeDateISO(c.fechamento) : (prev ? (prev.balanceCloseDate || '') : '');
              const dueIso = c.vencimento ? normalizeDateISO(c.vencimento) : (prev ? (prev.balanceDueDate || '') : '');
              const cycOv = (ofObj.cardCycles && brand && ofObj.cardCycles[brand]) ? ofObj.cardCycles[brand] : null;
              const closeIsoDay = /^\d{4}-\d{2}-\d{2}$/.test(closeIso) ? sanitizeCycleDayNum(closeIso.slice(8, 10)) : null;
              const dueIsoDay = /^\d{4}-\d{2}-\d{2}$/.test(dueIso) ? sanitizeCycleDayNum(dueIso.slice(8, 10)) : null;
              return {
                id: cid,
                source: prev ? (prev.source || 'sheets') : 'sheets',
                name: nome,
                cardName: nome,
                bank: emissor,
                brand,
                level: prev ? (prev.level || '') : '',
                acctMask: '',
                currentBill: round2(Math.abs(Number(c.fatura_atual) || 0)),
                creditLimit: limTot > 0 ? limTot : null,
                availableCreditLimit: limTot > 0 ? limDisp : null,
                balanceCloseDate: closeIso,
                balanceDueDate: dueIso,
                apiClosingDay: closeIsoDay || (prev ? (prev.apiClosingDay || null) : null),
                apiDueDay: dueIsoDay || (prev ? (prev.apiDueDay || null) : null),
                closingDay: (cycOv && cycOv.manualClosing && sanitizeCycleDayNum(cycOv.closingDay)) ? sanitizeCycleDayNum(cycOv.closingDay) : (closeIsoDay || (prev ? (prev.closingDay || null) : null)),
                dueDay: (cycOv && cycOv.manualDue && sanitizeCycleDayNum(cycOv.dueDay)) ? sanitizeCycleDayNum(cycOv.dueDay) : (dueIsoDay || (prev ? (prev.dueDay || null) : null)),
                bills: (prev && Array.isArray(prev.bills)) ? prev.bills : [],
                billsUpdatedAt: (prev && prev.billsUpdatedAt) ? String(prev.billsUpdatedAt) : '',
                txCount: prev ? (Number(prev.txCount) || 0) : 0,
                updatedAt: String(c.atualizado_em || new Date().toISOString())
              };
            })
            .filter(c => {
              if (c.brand === 'porto') return false;
              const key = c.brand !== 'default' ? c.brand : normalizeKey(c.cardName);
              if (seenBrand.has(key)) return false;
              seenBrand.add(key);
              return true;
            });
          localStorage.setItem('fin_open_finance_v1', JSON.stringify(ofObj));
        }catch(e){}
      }
    }

    if (Array.isArray(json.economias)){
      state.caixinhas = json.economias
        .filter(row => row && (row.caixinha_id || row.nome) && row.ativa !== false && String(row.ativa).toUpperCase() !== 'FALSE')
        .map(row => ({
          id: sanitizeSafeId(row.caixinha_id) || uid(),
          name: String(row.nome || 'Caixinha'),
          balance: round2(row.saldo_atual),
          goal: Math.max(0, round2(row.meta_valor)),
          cor: String(row.cor || '#e8a317').replace(/[^#a-zA-Z0-9(),.% -]/g, '').slice(0, 24) || '#e8a317',
          ativa: true,
          criadoEm: String(row.criado_em || '')
        }));
    }

    if (Array.isArray(json.fechamentos) && json.fechamentos.length){
      const sorted = json.fechamentos
        .map(f => ({
          competencia: normalizeYm(f.competencia),
          saldo_inicial: round2(f.saldo_inicial),
          fechado: f.fechado === true || String(f.fechado).toUpperCase() === 'TRUE'
        }))
        .filter(f => /^\d{4}-\d{2}$/.test(f.competencia))
        .sort((a, b) => a.competencia.localeCompare(b.competencia));

      if (sorted.length){
        state.baseMonth = sorted[0].competencia;
        state.baseBalance = sorted[0].saldo_inicial;
        const map = {};
        sorted.forEach(f => { map[f.competencia] = f.fechado; });
        state.fechamentosMap = map;
      }
    } else if (state.rules.length){
      const earliestYm = state.rules.map(r => r.startDate.slice(0, 7)).sort()[0];
      if (earliestYm && ymCompare(earliestYm, state.baseMonth || CURRENT_YM) < 0){
        state.baseMonth = earliestYm;
      }
    }

    try{ localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }catch(e){}
    renderAll();
  }

  function hasLocalData(){
    return (Array.isArray(state.rules) && state.rules.length > 0) || (Array.isArray(state.caixinhas) && state.caixinhas.length > 0);
  }

  async function syncPull(isInitial){
    const url = readSyncUrl();
    const token = readSyncToken();
    if (!url) return false;
    const errMsg = validateSyncConfig(url, token);
    if (errMsg){ setSyncUI('err', 'Configuração inválida', errMsg); return false; }
    if (syncBusy) return false;
    syncBusy = true;
    setSyncUI('busy', 'Sincronizando...', 'Buscando dados mais recentes no Google Sheets...');
    try{
      const sep = url.includes('?') ? '&' : '?';
      const getUrl = url + sep + 'token=' + encodeURIComponent(token);
      const res = await fetch(getUrl, { method: 'GET' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const json = await res.json();
      if (!json || json.status !== 'success'){
        throw new Error((json && (json.message || json.error)) || 'Resposta inválida do Apps Script.');
      }

      const emptyRemote =
        (!Array.isArray(json.lancamentos) || json.lancamentos.length === 0) &&
        (!Array.isArray(json.economias) || json.economias.length === 0) &&
        (!Array.isArray(json.fechamentos) || json.fechamentos.length === 0);

      if (emptyRemote && isInitial && hasLocalData()){
        syncBusy = false;
        return await syncPush();
      }

      applyRemotePayload(json);
      const nowTs = Date.now();
      saveLastSync(nowTs);
      const hm = new Date(nowTs).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      setSyncUI('ok', 'Sincronizado • ' + hm, 'Sincronizado com sucesso às ' + hm + '.');
      return true;
    }catch(err){
      setSyncUI('err', 'Erro na sync', 'Falha ao buscar do Sheets: ' + (err && err.message ? err.message : err));
      return false;
    }finally{
      syncBusy = false;
    }
  }

  async function syncPush(){
    const url = readSyncUrl();
    const token = readSyncToken();
    if (!url) return false;
    const errMsg = validateSyncConfig(url, token);
    if (errMsg){ setSyncUI('err', 'Configuração inválida', errMsg); return false; }
    if (syncTimer){ clearTimeout(syncTimer); syncTimer = null; }
    if (syncBusy){ syncDirty = true; return false; }
    syncBusy = true;
    syncDirty = false;
    setSyncUI('busy', 'Salvando na nuvem...', 'Enviando alterações para o Google Sheets...');
    try{
      const bodyPayload = JSON.stringify({
        token,
        action: 'sync_all',
        ...buildSyncPayload()
      });
      if (bodyPayload.length > 2400000){
        throw new Error('Volume de dados excede o limite de sincronização (2,4 MB). Remova lançamentos antigos ou use backup local.');
      }
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: bodyPayload
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const json = await res.json();
      if (!json || (json.status !== 'success' && json.ok !== true)){
        throw new Error((json && (json.message || json.error)) || 'Falha ao gravar no Sheets.');
      }

      const nowTs = Date.now();
      saveLastSync(nowTs);
      const hm = new Date(nowTs).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      setSyncUI('ok', 'Sincronizado • ' + hm, 'Alterações salvas no Google Sheets às ' + hm + '.');
      return true;
    }catch(err){
      setSyncUI('err', 'Erro ao salvar', 'Falha ao enviar ao Sheets: ' + (err && err.message ? err.message : err));
      return false;
    }finally{
      syncBusy = false;
      if (syncDirty) schedulePush();
    }
  }

  function schedulePush(){
    if (!readSyncUrl() || !readSyncToken()) return;
    syncDirty = true;
    setSyncUI('dirty', 'Salvando...', 'Alterações pendentes para envio ao Google Sheets...');
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(() => { syncPush(); }, 1200);
  }

  function isEditingSafeToPull(){
    if (document.getElementById('modalLaunch').classList.contains('open')) return false;
    if (document.getElementById('modalDay').classList.contains('open')) return false;
    if (document.getElementById('modalCaixinha').classList.contains('open')) return false;
    const ofMd = document.getElementById('modalOpenFinance');
    if (ofMd && ofMd.classList.contains('open')) return false;
    if (!document.getElementById('mdSync').hidden) return false;
    const ae = document.activeElement;
    if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'SELECT' || ae.tagName === 'TEXTAREA')) return false;
    return true;
  }

  document.getElementById('btnSync').addEventListener('click', () => {
    document.getElementById('syUrl').value = readSyncUrl();
    document.getElementById('syToken').value = readSyncToken();
    document.getElementById('syToken').type = 'password';
    document.getElementById('mdSync').hidden = false;
    setTimeout(() => document.getElementById('syUrl').focus(), 30);
  });
  document.getElementById('syCancel').addEventListener('click', () => {
    document.getElementById('mdSync').hidden = true;
  });
  document.getElementById('mdSync').addEventListener('click', (e) => {
    if (e.target === document.getElementById('mdSync')) document.getElementById('mdSync').hidden = true;
  });
  document.getElementById('syToggleTk').addEventListener('click', () => {
    const inp = document.getElementById('syToken');
    inp.type = inp.type === 'password' ? 'text' : 'password';
  });
  document.getElementById('syGenTk').addEventListener('click', () => {
    const inp = document.getElementById('syToken');
    inp.value = genSecureToken();
    inp.type = 'text';
    setSyncUI(syncStatusKind || 'ok', document.getElementById('syncLbl').textContent, 'Novo token gerado! Copie o código Apps Script abaixo para incluir esse SECRET_TOKEN no Code.gs.');
  });
  document.getElementById('syCopyCode').addEventListener('click', async () => {
    const tk = document.getElementById('syToken').value.trim();
    const code = buildAppsScriptCode(tk);
    try{
      await navigator.clipboard.writeText(code);
      setSyncUI(syncStatusKind || 'ok', document.getElementById('syncLbl').textContent, 'Código do Google Apps Script copiado para a área de transferência!');
    }catch(e){
      setSyncUI('err', document.getElementById('syncLbl').textContent, 'Não foi possível copiar automaticamente. Verifique a permissão de área de transferência do navegador.');
    }
  });
  document.getElementById('fSync').addEventListener('submit', async (e) => {
    e.preventDefault();
    const u = document.getElementById('syUrl').value.trim();
    const tk = document.getElementById('syToken').value.trim();
    const errMsg = validateSyncConfig(u, tk);
    if (errMsg){
      setSyncUI('err', 'Conectar Sheets', errMsg);
      if (!u || !u.startsWith('https:')) document.getElementById('syUrl').focus();
      else document.getElementById('syToken').focus();
      return;
    }
    saveSyncUrl(u);
    saveSyncToken(tk);
    await syncPull(true);
  });
  document.getElementById('syPush').addEventListener('click', async () => {
    const u = document.getElementById('syUrl').value.trim();
    const tk = document.getElementById('syToken').value.trim();
    const errMsg = validateSyncConfig(u, tk);
    if (errMsg){ setSyncUI('err', 'Configuração inválida', errMsg); return; }
    saveSyncUrl(u);
    saveSyncToken(tk);
    await syncPush();
  });
  document.getElementById('syPull').addEventListener('click', async () => {
    const u = document.getElementById('syUrl').value.trim();
    const tk = document.getElementById('syToken').value.trim();
    const errMsg = validateSyncConfig(u, tk);
    if (errMsg){ setSyncUI('err', 'Configuração inválida', errMsg); return; }
    saveSyncUrl(u);
    saveSyncToken(tk);
    await syncPull(false);
  });
  document.getElementById('syOff').addEventListener('click', () => {
    if (syncTimer){ clearTimeout(syncTimer); syncTimer = null; }
    saveSyncUrl('');
    saveSyncToken('');
    saveLastSync(0);
    document.getElementById('syUrl').value = '';
    document.getElementById('syToken').value = '';
    refreshSyncBadge();
  });

  document.addEventListener('visibilitychange', () => {
    const url = readSyncUrl();
    const tk = readSyncToken();
    if (!document.hidden && url && tk && !syncBusy && !syncDirty && isEditingSafeToPull() && Date.now() - readLastSync() > 15000){
      syncPull(false);
    }
  });

  function getTodayProjectedBalance(){
    const tl = simulateTimeline(state, CURRENT_YM, CURRENT_YM);
    const m = tl[CURRENT_YM];
    if (!m) return round2(state.baseBalance);
    const todayObj = m.days.find(d => d.dateStr === TODAY_STR);
    return todayObj ? round2(todayObj.balance) : round2(m.closing);
  }

  function importRulesFromOpenFinance(newRules, opts){
    if (!Array.isArray(newRules) || !newRules.length) return { addedCount: 0, updatedCount: 0, skippedCount: 0 };
    const replaceExisting = Boolean(opts && opts.replaceExistingIds === true);
    const existingIndexMap = new Map();
    (state.rules || []).forEach((r, idx) => {
      if (r && r.id != null) existingIndexMap.set(String(r.id), idx);
    });
    let addedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    const nowIso = new Date().toISOString();

    newRules.forEach(item => {
      if (!item || typeof item !== 'object') { skippedCount++; return; }
      const id = String(item.id || uid()).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
      const amount = round2(Math.abs(Number(item.amount) || 0));
      const pilar = ['entrada', 'saida', 'cartao', 'economia', 'diario', 'transfer'].includes(item.pilar) ? item.pilar : 'saida';
      const isTransferItem = pilar === 'transfer';
      const trFrom = isTransferItem ? normalizeOwnAccountName(item.fromAccount) : '';
      const trTo = isTransferItem ? normalizeOwnAccountName(item.toAccount) : '';
      if (isTransferItem && (!trFrom || !trTo || trFrom === trTo)){
        skippedCount++;
        return;
      }
      const trSource = isTransferItem
        ? (['manual', 'openfinance'].includes(item.transferSource) ? item.transferSource : (id.startsWith('of_tr_') ? 'openfinance' : 'manual'))
        : '';
      const applyTransferFields = (obj) => {
        if (isTransferItem){
          obj.fromAccount = trFrom;
          obj.toAccount = trTo;
          obj.transferSource = trSource;
          if (item.balanceAdjustedAt) obj.balanceAdjustedAt = String(item.balanceAdjustedAt);
        } else {
          delete obj.fromAccount;
          delete obj.toAccount;
          delete obj.transferSource;
          delete obj.balanceAdjustedAt;
        }
        return obj;
      };
      const startDate = normalizeDateISO(item.startDate || TODAY_STR);
      const desc = String(item.desc || (isTransferItem ? `Transferência ${trFrom} → ${trTo}` : 'Lançamento Open Finance')).trim().slice(0, 140) || 'Lançamento Open Finance';
      const freq = isTransferItem ? 'once' : (['once', 'monthly', 'installments'].includes(item.freq) ? item.freq : 'once');
      const rawTotal = isTransferItem ? 1 : Math.min(120, Math.max(1, parseInt(item.parcelaTotal || item.installments, 10) || 1));
      const installments = freq === 'installments'
        ? Math.max(2, rawTotal)
        : (rawTotal > 1 ? rawTotal : 1);
      const parcelaTotal = rawTotal;
      const parcelaAtual = (freq === 'installments' || rawTotal > 1)
        ? Math.min(Math.max(installments, rawTotal), Math.max(1, parseInt(item.parcelaAtual, 10) || 1))
        : 1;
      const caixinhaId = pilar === 'economia'
        ? String(item.caixinhaId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64)
        : '';
      const categoria = String(item.categoria || (pilar === 'cartao' ? 'Outros' : (isTransferItem ? TRANSFER_CATEGORY : pilar))).trim().slice(0, 48);
      const cardName = pilar === 'cartao' ? cleanCardNameLabel(item.cardName || item.cartao || '') : '';
      if (pilar === 'cartao' && resolveCardBrand(cardName) === 'porto'){
        skippedCount++;
        return;
      }
      const billId = pilar === 'cartao' && item.billId ? String(item.billId).trim().slice(0, 64) : '';
      const billForecastDate = pilar === 'cartao' && /^\d{4}-\d{2}$/.test(String(item.billForecastDate || item.billYm || '').trim())
        ? String(item.billForecastDate || item.billYm).trim()
        : '';
      const billPostDate = pilar === 'cartao' && /^\d{4}-\d{2}-\d{2}$/.test(String(item.billPostDate || '').trim())
        ? String(item.billPostDate).trim()
        : '';
      const applyCardMetaFields = (obj) => {
        if (pilar === 'cartao'){
          if (billId) obj.billId = billId;
          if (billForecastDate) {
            obj.billYm = billForecastDate;
            obj.billForecastDate = billForecastDate;
          }
          if (billPostDate) obj.billPostDate = billPostDate;
        }
        return obj;
      };
      const status = ['efetivado', 'previsto', 'simulacao'].includes(item.status)
        ? item.status
        : (startDate <= TODAY_STR ? 'efetivado' : 'previsto');

      if (amount <= 0){
        skippedCount++;
        return;
      }

      // Upgrade in place (ex.: PENDING -> POSTED no cartão de crédito sem duplicar)
      const replaceTargetId = item.replacesRuleId ? String(item.replacesRuleId) : '';
      if (replaceTargetId && existingIndexMap.has(replaceTargetId)){
        const repIdx = existingIndexMap.get(replaceTargetId);
        const prev = state.rules[repIdx];
        // Preservar 100% intactos lançamentos manuais do Cartão Porto e transferências manuais
        if (prev && prev.pilar === 'cartao' && resolveCardBrand(prev.cardName) === 'porto'){
          skippedCount++;
          return;
        }
        if (prev && isManualTransferRule(prev)){
          skippedCount++;
          return;
        }
        const nextId = (!existingIndexMap.has(id) || id === replaceTargetId) ? id : prev.id;
        state.rules[repIdx] = applyCardMetaFields(applyTransferFields({
          ...prev,
          id: nextId,
          pilar,
          desc,
          amount,
          startDate,
          freq,
          installments,
          parcelaTotal,
          parcelaAtual,
          caixinhaId: caixinhaId || prev.caixinhaId || '',
          categoria,
          cardName: cardName || prev.cardName || '',
          status
        }));
        if (nextId !== replaceTargetId){
          existingIndexMap.delete(replaceTargetId);
          existingIndexMap.set(nextId, repIdx);
        }
        updatedCount++;
        return;
      }

      if (existingIndexMap.has(id)){
        if (replaceExisting){
          const exIdx = existingIndexMap.get(id);
          const prev = state.rules[exIdx];
          if (prev && prev.pilar === 'cartao' && resolveCardBrand(prev.cardName) === 'porto'){
            skippedCount++;
            return;
          }
          if (prev && isManualTransferRule(prev)){
            skippedCount++;
            return;
          }
          state.rules[exIdx] = applyCardMetaFields(applyTransferFields({
            ...prev,
            id: prev.id,
            pilar,
            desc,
            amount,
            startDate,
            freq,
            installments,
            parcelaTotal,
            parcelaAtual,
            caixinhaId: caixinhaId || prev.caixinhaId || '',
            categoria,
            cardName: cardName || prev.cardName || '',
            status
          }));
          updatedCount++;
        } else {
          skippedCount++;
        }
        return;
      }

      existingIndexMap.set(id, state.rules.length);
      state.rules.push(applyCardMetaFields(applyTransferFields({
        id,
        pilar,
        desc,
        amount,
        startDate,
        freq,
        installments,
        parcelaTotal,
        parcelaAtual,
        caixinhaId,
        categoria,
        cardName,
        status,
        criadoEm: String(item.criadoEm || nowIso)
      })));
      addedCount++;
    });

    if (addedCount > 0 || updatedCount > 0){
      saveState();
      if (!(opts && opts.silent)) renderAll();
    }
    return { addedCount, updatedCount, skippedCount };
  }

  // Remove regras por id (upgrade atômico 2 linhas Saída+Entrada -> 1 Transferência).
  // NUNCA remove lançamentos manuais do Cartão Porto nem transferências manuais.
  function removeRulesByIds(ids, opts){
    const idSet = new Set((Array.isArray(ids) ? ids : []).map(x => String(x)));
    const removedIds = [];
    let skippedCount = 0;
    if (!idSet.size) return { removedCount: 0, removedIds, skippedCount };
    state.rules = (state.rules || []).filter(r => {
      if (!r || !idSet.has(String(r.id))) return true;
      if (r.pilar === 'cartao' && resolveCardBrand(r.cardName) === 'porto'){ skippedCount++; return true; }
      if (isManualTransferRule(r)){ skippedCount++; return true; }
      removedIds.push(String(r.id));
      return false;
    });
    if (removedIds.length){
      saveState();
      if (!(opts && opts.silent)) renderAll();
    }
    return { removedCount: removedIds.length, removedIds, skippedCount };
  }

  function upsertCaixinhasFromOpenFinance(items, opts){
    if (!Array.isArray(items) || !items.length) return { addedCount: 0, updatedCount: 0, skippedCount: 0 };
    if (!Array.isArray(state.caixinhas)) state.caixinhas = [];
    let addedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    const nowIso = new Date().toISOString();

    items.forEach(item => {
      if (!item || typeof item !== 'object') { skippedCount++; return; }
      const id = String(item.id || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
      if (!id || !id.startsWith('cx_of_inv_')) { skippedCount++; return; }
      const balance = round2(Math.max(0, Number(item.balance) || 0));
      const existing = state.caixinhas.find(c => c && String(c.id) === id);

      if (existing){
        existing.balance = balance;
        existing.ativa = true;
        if (!existing.name && item.name){
          existing.name = String(item.name).trim().slice(0, 64);
        }
        updatedCount++;
      } else {
        const name = String(item.name || 'Investimento Open Finance').trim().slice(0, 64) || 'Investimento Open Finance';
        const goal = Math.max(0, round2(Number(item.goal) || 0));
        const cor = String(item.cor || '#2563eb').trim().slice(0, 24) || '#2563eb';
        const criadoEm = String(item.criadoEm || nowIso);
        state.caixinhas.push({
          id,
          name,
          balance,
          goal,
          cor,
          ativa: true,
          criadoEm
        });
        addedCount++;
      }
    });

    if (addedCount > 0 || updatedCount > 0){
      saveState();
      if (!(opts && opts.silent)) renderAll();
    }
    return { addedCount, updatedCount, skippedCount };
  }

  function reconcileRealBalance(realBalanceTotal){
    if (realBalanceTotal === null || realBalanceTotal === undefined || !isFinite(Number(realBalanceTotal))) return null;
    const target = round2(realBalanceTotal);
    const zeroBaseState = {
      ...state,
      baseMonth: CURRENT_YM,
      baseBalance: 0
    };
    const tl = simulateTimeline(zeroBaseState, CURRENT_YM, CURRENT_YM);
    const m = tl[CURRENT_YM];
    const todayObj = m ? m.days.find(d => d.dateStr === TODAY_STR) : null;
    const netUpToToday = todayObj ? round2(todayObj.balance) : 0;

    state.baseMonth = CURRENT_YM;
    state.baseBalance = round2(target - netUpToToday);
    saveState();
    renderAll();

    return {
      baseMonth: CURRENT_YM,
      baseBalance: state.baseBalance,
      netUpToToday,
      realBalance: target
    };
  }

  function renameCardInRules(oldCardName, newCardName){
    const oldClean = String(oldCardName || '').trim();
    const oldNormalized = cleanCardNameLabel(oldClean);
    const newClean = cleanCardNameLabel(newCardName);
    if (!oldClean || !newClean || oldClean === newClean) return 0;
    if (resolveCardBrand(oldClean) === 'porto' || resolveCardBrand(newClean) === 'porto') return 0;
    let updated = 0;
    (state.rules || []).forEach(r => {
      if (!r || r.pilar !== 'cartao') return;
      const cur = String(r.cardName || '').trim();
      if (resolveCardBrand(cur) === 'porto') return;
      if (cur === oldClean || (oldNormalized && cleanCardNameLabel(cur) === oldNormalized)){
        r.cardName = newClean;
        updated++;
      }
    });
    if (filterState.card === oldClean || (oldNormalized && filterState.card === oldNormalized)){
      filterState.card = newClean;
    }
    if (updated > 0){
      saveState();
    }
    renderAll();
    return updated;
  }

  window.__FIN_OF_BRIDGE__ = {
    getState: () => state,
    importRules: importRulesFromOpenFinance,
    removeRulesByIds,
    normalizeOwnAccountName,
    isManualTransferRule,
    shouldRevertManualTransfer,
    OWN_ACCOUNT_NAMES,
    upsertCaixinhas: upsertCaixinhasFromOpenFinance,
    renameCardInRules,
    reconcileRealBalance,
    getTodayProjectedBalance,
    renderAll,
    schedulePush,
    buildSyncPayload,
    applyRemotePayload,
    buildAppsScriptCode,
    formatBRL,
    formatSignedBRL,
    formatMonthShort,
    formatMonthFull,
    escapeHtml,
    stripAccents,
    resolveCardBrand,
    stripSensitiveCardNumbers,
    cleanCardNameLabel,
    maskCardLast4,
    TODAY_STR,
    CURRENT_YM,
    getViewYm: () => viewYm,
    setViewYm: (ym) => {
      if (typeof ym === 'string' && /^\d{4}-\d{2}$/.test(ym)){
        viewYm = ym;
        renderAll();
      }
    },
    getActiveTab: () => activeTab,
    setActiveTab: (tab) => {
      if (!FIN_TAB_META[tab]) return;
      activeTab = tab;
      document.querySelectorAll('.tab').forEach(t => t.setAttribute('aria-selected', t.dataset.tab === activeTab ? 'true' : 'false'));
      document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
      const pEl = document.getElementById('panel-' + activeTab);
      if (pEl) pEl.classList.add('active');
      renderAll();
    },
    getSheetsSyncInfo: () => ({
      connected: Boolean(readSyncUrl() && readSyncToken()),
      lastSync: readLastSync(),
      statusKind: syncStatusKind,
      statusMsg: syncStatusMsg
    }),
    round2,
    simulateTimeline,
    computeCardBillProjections,
    computeMonthlyLoansSummary,
    isInvoicePaymentItem,
    detectInvoicePaymentBrand
  };

  renderAll();
  refreshSyncBadge();
  if (readSyncUrl() && readSyncToken()) syncPull(true);
})();
