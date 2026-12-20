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
          return {
            baseMonth: parsed.baseMonth || CURRENT_YM,
            baseBalance: Number(parsed.baseBalance) || 0,
            dailyBudget: Number(parsed.dailyBudget) || 0,
            dailyMode: parsed.dailyMode || 'from_today',
            skippedDailyDates: Array.isArray(parsed.skippedDailyDates) ? parsed.skippedDailyDates : [],
            rules: parsed.rules,
            caixinhas: Array.isArray(parsed.caixinhas) ? parsed.caixinhas : [],
            fechamentosMap: (parsed.fechamentosMap && typeof parsed.fechamentosMap === 'object') ? parsed.fechamentosMap : {}
          };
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
  let activeFilter = 'todos';
  let selectedDateStr = TODAY_STR;
  let chartInstance = null;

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
    let badge = '';
    if (rule.freq === 'monthly') badge = 'Fixo';
    else if (rule.freq === 'installments') badge = `${monthsDiff + 1}/${rule.installments}`;
    else badge = 'Único';

    const signed = rule.pilar === 'entrada' ? Math.abs(rule.amount) : -Math.abs(rule.amount);
    return {
      ruleId: rule.id,
      pilar: rule.pilar,
      desc: rule.desc,
      amount: Math.abs(rule.amount),
      signed,
      day,
      dateStr,
      badge,
      isDailyAuto: false
    };
  }

  function simulateTimeline(customState, targetYm, minStartYm){
    const s = customState;
    const baseRef = s.baseMonth || CURRENT_YM;
    let startYm = baseRef;
    if (ymCompare(targetYm, startYm) < 0) startYm = targetYm;
    if (minStartYm && ymCompare(minStartYm, startYm) < 0) startYm = minStartYm;
    const endYm = ymCompare(targetYm, startYm) >= 0 ? targetYm : startYm;
    let runningBalance = startYm === baseRef ? (Number(s.baseBalance) || 0) : 0;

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
      const days = [];

      for (let d = 1; d <= totalDays; d++){
        const ds = toDateStr(cy, cm, d);
        const dt = new Date(cy, cm - 1, d);
        const wk = WEEK_PT[dt.getDay()];
        const items = itemsByDay[d];
        let delta = 0;

        items.forEach(it => {
          delta += it.signed;
          if (it.pilar === 'entrada') sumEntradas += it.amount;
          else if (it.pilar === 'saida') sumSaidas += it.amount;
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
      title: 'Open Finance',
      sub: 'Importe extratos OFX/CSV/JSON ou conecte seu Meu Pluggy com privacidade e conciliação de saldo.'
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
      </div>
      <div class="kpi">
        <div class="k-lbl">Saldo Previsto no Fim</div>
        <div class="k-val ${monthData.closing >= 0 ? 'c-green' : 'c-red'}">${formatBRL(monthData.closing)}</div>
        <div class="k-sub">${perf >= 0 ? 'Superávit de ' + formatBRL(perf) : 'Déficit de ' + formatBRL(Math.abs(perf))}</div>
      </div>
    `;

    const tbody = document.getElementById('tbodyDias');
    tbody.innerHTML = monthData.days.map(d => {
      const isToday = d.dateStr === TODAY_STR;
      const isSelected = d.dateStr === selectedDateStr;
      const visibleItems = activeFilter === 'todos'
        ? d.items
        : d.items.filter(it => it.pilar === activeFilter);

      let lancHtml = '';
      if (!visibleItems.length){
        lancHtml = `<span class="empty-dash">—</span>`;
      } else {
        lancHtml = visibleItems.map(it => {
          const valCls = it.signed >= 0 ? 'c-green' : (it.pilar === 'economia' ? 'c-amber' : (it.pilar === 'diario' ? 'c-purple' : 'c-red'));
          const safePilar = ['entrada', 'saida', 'economia', 'diario'].includes(it.pilar) ? it.pilar : 'saida';
          return `
            <div class="lanc-item">
              <span class="dot dot-${escapeHtml(safePilar)}"></span>
              <span class="lanc-title">${escapeHtml(it.desc)}</span>
              <span class="lanc-tag">${escapeHtml(it.badge)}</span>
              <span class="lanc-val ${valCls}">${it.signed >= 0 ? '+' : '-'}${formatBRL(it.amount)}</span>
            </div>
          `;
        }).join('');
      }

      const dayDelta = activeFilter === 'todos'
        ? d.delta
        : visibleItems.reduce((acc, it) => acc + it.signed, 0);

      const varCls = dayDelta > 0 ? 'c-green' : (dayDelta < 0 ? 'c-red' : 'empty-dash');
      const salCls = d.balance < 0 ? 'sal-neg' : (d.delta > 0 ? 'sal-boost' : 'sal-pos');

      return `
        <tr data-date="${d.dateStr}" class="${isToday ? 'today-row' : ''} ${isSelected ? 'selected-row' : ''}">
          <td class="td-dia">
            <div><span class="d-num">${String(d.day).padStart(2,'0')}</span><span class="d-wk">${d.wk}</span></div>
            ${isToday ? '<span class="badge-hoje">HOJE</span>' : ''}
          </td>
          <td class="td-lanc">${lancHtml}</td>
          <td class="td-var ${varCls}">${formatSignedBRL(dayDelta)}</td>
          <td class="td-sal ${salCls}">${formatBRL(d.balance)}</td>
        </tr>
      `;
    }).join('');

    renderDesktopInspector(monthData);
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
        const valCls = it.signed >= 0 ? 'c-green' : 'c-red';
        const safePilar = ['entrada', 'saida', 'economia', 'diario'].includes(it.pilar) ? it.pilar : 'saida';
        const safeDate = escapeHtml(dayObj.dateStr);
        const safeRuleId = escapeHtml(it.ruleId);
        const actionBtn = it.isDailyAuto
          ? `<button class="btn btn-edit btn-sm" data-edit-daily-budget="1">Editar</button><button class="btn btn-sm" data-toggle-daily="${safeDate}">Pausar hoje</button><button class="btn btn-red btn-sm" data-del-daily-budget="1">Excluir</button>`
          : `<button class="btn btn-edit btn-sm" data-edit-rule="${safeRuleId}" data-occ-date="${safeDate}">Editar</button><button class="btn btn-red btn-sm" data-del-rule="${safeRuleId}" data-occ-date="${safeDate}">Excluir</button>`;
        return `
          <div class="insp-item">
            <div class="insp-info">
              <div class="insp-name"><span class="dot dot-${escapeHtml(safePilar)}" style="margin-right:5px"></span>${escapeHtml(it.desc)}</div>
              <div class="insp-meta">${escapeHtml(it.badge)} &bull; <strong class="${valCls}">${formatSignedBRL(it.signed)}</strong></div>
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

  function renderResumoTab(timeline){
    const mData = timeline[viewYm];
    const perf = mData.closing - mData.opening;
    const custoVida = mData.sumSaidas + mData.sumDiarios;
    const diasMes = daysInMonth(viewYm);
    const diarioMedio = mData.sumDiarios / diasMes;

    document.getElementById('resumoKpis').innerHTML = `
      <div class="kpi">
        <div class="k-head">
          <div class="k-lbl">Saldo Inicial</div>
          <button type="button" class="k-edit-btn" data-edit-opening="1" title="Definir saldo inicial deste mês">✎ Editar</button>
        </div>
        <div class="k-val ${mData.opening < 0 ? 'c-red' : ''}">${formatBRL(mData.opening)}</div>
        <div class="k-sub">${getOpeningSubtitle(viewYm)}</div>
      </div>
      <div class="kpi"><div class="k-lbl">Saldo Previsto no Fim</div><div class="k-val ${mData.closing >= 0 ? 'c-green' : 'c-red'}">${formatBRL(mData.closing)}</div></div>
      <div class="kpi"><div class="k-lbl">Performance do Mês</div><div class="k-val ${perf >= 0 ? 'c-green' : 'c-red'}">${formatSignedBRL(perf)}</div></div>
      <div class="kpi"><div class="k-lbl">Economizado no Mês</div><div class="k-val c-amber">${formatBRL(mData.sumEconomias)}</div></div>
      <div class="kpi"><div class="k-lbl">Custo de Vida Total</div><div class="k-val c-red">${formatBRL(custoVida)}</div></div>
      <div class="kpi"><div class="k-lbl">Diário Médio</div><div class="k-val c-purple">${formatBRL(diarioMedio)}/dia</div></div>
    `;

    const list12 = [];
    for (let i = 0; i < 12; i++){
      const ym = ymAdd(viewYm, i);
      if (timeline[ym]) list12.push(timeline[ym]);
    }

    document.getElementById('tbodyMeses').innerHTML = list12.map(m => `
      <tr data-jump-ym="${m.ym}">
        <td>${formatMonthFull(m.ym)}</td>
        <td>${formatBRL(m.opening)}</td>
        <td class="c-green">${formatBRL(m.sumEntradas)}</td>
        <td class="c-red">${formatBRL(m.sumSaidas + m.sumDiarios)}</td>
        <td class="c-amber">${formatBRL(m.sumEconomias)}</td>
        <td class="${m.closing >= 0 ? 'c-green' : 'c-red'}" style="font-weight:700">${formatBRL(m.closing)}</td>
      </tr>
    `).join('');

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
      const valCls = r.pilar === 'entrada' ? 'c-green' : 'c-red';
      const safePilar = ['entrada', 'saida', 'economia', 'diario'].includes(r.pilar) ? r.pilar : 'saida';
      const safeId = escapeHtml(r.id);
      const safeStart = escapeHtml(String(r.startDate || '').split('-').reverse().join('/'));
      return `
        <div class="insp-item">
          <div class="insp-info">
            <div class="insp-name"><span class="dot dot-${escapeHtml(safePilar)}" style="margin-right:5px"></span>${escapeHtml(r.desc)}</div>
            <div class="insp-meta">${escapeHtml(freqLbl)} &bull; Início: ${safeStart} &bull; <strong class="${valCls}">${formatBRL(r.amount)}</strong></div>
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

  function openLaunchModal(prefillDate, prefillPilar, ruleToEdit){
    editingRuleId = ruleToEdit ? ruleToEdit.id : null;
    modalPilar = ruleToEdit ? (ruleToEdit.pilar || 'saida') : (prefillPilar || 'saida');
    updatePilarButtons();

    const titleEl = document.getElementById('modalLaunchTitle');
    const confirmEl = document.getElementById('btnConfirmLaunch');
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
    }

    document.getElementById('fgCaixinhaLink').style.display = modalPilar === 'economia' ? 'block' : 'none';

    updateImpactSimulation();
    document.getElementById('modalLaunch').classList.add('open');
    setTimeout(() => document.getElementById('fDesc').focus(), 60);
  }

  function updatePilarButtons(){
    document.querySelectorAll('#pilarSelector .pilar-btn').forEach(btn => {
      btn.setAttribute('data-active', btn.dataset.p === modalPilar ? 'true' : 'false');
    });
    document.getElementById('fgCaixinhaLink').style.display = modalPilar === 'economia' ? 'block' : 'none';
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
      const alertBox = document.getElementById('simAlertBox');
      alertBox.className = 'sim-alert ok';
      alertBox.textContent = 'Digite um valor para visualizar o impacto real antes de confirmar.';
      return;
    }

    const simRule = {
      id: editingRuleId || 'sim_temp',
      pilar: modalPilar,
      desc: document.getElementById('fDesc').value || 'Simulação',
      amount,
      startDate: dateVal,
      freq,
      installments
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
      economia: 'Aporte em economia',
      diario: 'Gasto diário extra'
    }[modalPilar]);
    const amount = parseBRLInput(document.getElementById('fVal').value);
    const startDate = document.getElementById('fDate').value || TODAY_STR;
    const freq = document.getElementById('fFreq').value;
    const installments = Math.max(2, Number(document.getElementById('fInstallments').value) || 2);
    const caixinhaId = modalPilar === 'economia' ? document.getElementById('fCaixinhaId').value : '';

    if (amount <= 0){
      document.getElementById('fVal').focus();
      return;
    }

    const existingIdx = editingRuleId ? state.rules.findIndex(r => r.id === editingRuleId) : -1;
    if (existingIdx >= 0){
      const prevRule = state.rules[existingIdx];
      state.rules[existingIdx] = {
        ...prevRule,
        id: prevRule.id,
        pilar: modalPilar,
        desc,
        amount,
        startDate,
        freq,
        installments,
        caixinhaId
      };
    } else {
      state.rules.push({
        id: uid(),
        pilar: modalPilar,
        desc,
        amount,
        startDate,
        freq,
        installments,
        caixinhaId
      });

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

  // Filter chips
  document.getElementById('filterChips').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    activeFilter = chip.dataset.filter;
    document.querySelectorAll('#filterChips .chip').forEach(c => c.classList.toggle('active', c === chip));
    renderAll();
  });

  // Click on day row
  document.getElementById('tbodyDias').addEventListener('click', (e) => {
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
      state.rules = state.rules.filter(r => r.id !== rId);
      saveState();
      document.getElementById('modalDay').classList.remove('open');
      renderAll();
      return;
    }

    const delFullBtn = e.target.closest('[data-del-rule-full]');
    if (delFullBtn){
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
    "criado_em"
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
  const rows = sh.getRange(2, 1, sh.getLastRow() - 1, headers.length).getValues();
  return rows
    .filter(r => r.some(cell => cell !== "" && cell !== null && cell !== undefined))
    .map(r => {
      const obj = {};
      headers.forEach((h, idx) => {
        const v = r[idx];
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
    const economias = readSheetObjects(ss, "FIN_Economias", ["criado_em"]);
    const fechamentos = readSheetObjects(ss, "FIN_Fechamento_Mensal", ["competencia"]);
    return jsonOut({
      status: "success",
      lancamentos: lancamentos,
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
        String(it.data || ""),
        sanitizeCellText(it.descricao),
        sanitizeCellText(it.tipo),
        sanitizeCellText(it.recorrencia),
        Number(it.parcela_atual) || 1,
        Number(it.parcela_total) || 1,
        Number(it.valor) || 0,
        sanitizeCellText(it.status),
        sanitizeCellText(it.caixinha_id),
        sanitizeCellText(it.categoria),
        String(it.criado_em || "")
      ]);
      replaceTable(ss, "FIN_Lancamentos", lancRows, (sh, n) => {
        sh.getRange(2, 1, n, 1).setNumberFormat("@");
        sh.getRange(2, 2, n, 1).setNumberFormat("yyyy-mm-dd");
        sh.getRange(2, 6, n, 2).setNumberFormat("0");
        sh.getRange(2, 8, n, 1).setNumberFormat("R$ #,##0.00");
      });

      const econRows = (Array.isArray(body.economias) ? body.economias : []).map(cx => [
        sanitizeCellText(cx.caixinha_id),
        sanitizeCellText(cx.nome),
        Number(cx.saldo_atual) || 0,
        Number(cx.meta_valor) || 0,
        sanitizeCellText(cx.cor || "#e8a317"),
        cx.ativa !== false,
        String(cx.criado_em || "")
      ]);
      replaceTable(ss, "FIN_Economias", econRows, (sh, n) => {
        sh.getRange(2, 1, n, 1).setNumberFormat("@");
        sh.getRange(2, 3, n, 2).setNumberFormat("R$ #,##0.00");
      });

      const fechRows = (Array.isArray(body.fechamentos) ? body.fechamentos : []).map(f => [
        String(f.competencia || ""),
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

  function buildSyncPayload(){
    const lancamentos = (state.rules || []).map(r => {
      const dataIso = normalizeDateISO(r.startDate || TODAY_STR);
      const tipo = ['entrada', 'saida', 'economia', 'diario'].includes(r.pilar) ? r.pilar : 'saida';
      const rec = freqToRecorrencia(r.freq);
      const parcelaTotal = rec === 'parcelado' ? Math.max(1, parseInt(r.installments, 10) || 1) : 1;
      const parcelaAtual = rec === 'parcelado' ? Math.min(parcelaTotal, Math.max(1, parseInt(r.parcelaAtual, 10) || 1)) : 1;
      const status = ['efetivado', 'previsto', 'simulacao'].includes(r.status)
        ? r.status
        : (dataIso <= TODAY_STR ? 'efetivado' : 'previsto');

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
        caixinha_id: String(r.caixinhaId || ''),
        categoria: String(r.categoria || tipo || 'geral'),
        criado_em: String(r.criadoEm || new Date().toISOString())
      };
    });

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

    return { lancamentos, economias, fechamentos };
  }

  function sanitizeSafeId(raw){
    return String(raw == null ? '' : raw).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  }

  function applyRemotePayload(json){
    if (!json || typeof json !== 'object') return;

    if (Array.isArray(json.lancamentos)){
      state.rules = json.lancamentos
        .filter(row => row && (row.id || row.descricao))
        .map(row => {
          const tipoRaw = String(row.tipo || '').trim().toLowerCase();
          const pilar = ['entrada', 'saida', 'economia', 'diario'].includes(tipoRaw) ? tipoRaw : 'saida';
          const freq = recorrenciaToFreq(row.recorrencia);
          const parcelaTotal = Math.max(1, parseInt(row.parcela_total, 10) || 1);
          const installments = freq === 'installments' ? Math.max(2, parcelaTotal) : 1;
          const parcelaAtual = freq === 'installments'
            ? Math.min(installments, Math.max(1, parseInt(row.parcela_atual, 10) || 1))
            : 1;
          return {
            id: sanitizeSafeId(row.id) || uid(),
            pilar,
            desc: String(row.descricao || 'Lançamento'),
            amount: Math.max(0, round2(row.valor)),
            startDate: normalizeDateISO(row.data),
            freq,
            installments,
            parcelaAtual,
            status: String(row.status || ''),
            caixinhaId: row.caixinha_id ? sanitizeSafeId(row.caixinha_id) : '',
            categoria: String(row.categoria || ''),
            criadoEm: String(row.criado_em || '')
          };
        });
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
      const pilar = ['entrada', 'saida', 'economia', 'diario'].includes(item.pilar) ? item.pilar : 'saida';
      const startDate = normalizeDateISO(item.startDate || TODAY_STR);
      const desc = String(item.desc || 'Lançamento Open Finance').trim().slice(0, 140) || 'Lançamento Open Finance';
      const freq = ['once', 'monthly', 'installments'].includes(item.freq) ? item.freq : 'once';
      const installments = freq === 'installments'
        ? Math.min(120, Math.max(2, parseInt(item.installments, 10) || 2))
        : 1;
      const parcelaAtual = freq === 'installments'
        ? Math.min(installments, Math.max(1, parseInt(item.parcelaAtual, 10) || 1))
        : 1;
      const caixinhaId = String(item.caixinhaId || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
      const categoria = String(item.categoria || pilar).trim().slice(0, 48);
      const status = ['efetivado', 'previsto', 'simulacao'].includes(item.status)
        ? item.status
        : (startDate <= TODAY_STR ? 'efetivado' : 'previsto');

      if (amount <= 0){
        skippedCount++;
        return;
      }

      if (existingIndexMap.has(id)){
        if (replaceExisting){
          const exIdx = existingIndexMap.get(id);
          const prev = state.rules[exIdx];
          state.rules[exIdx] = {
            ...prev,
            id: prev.id,
            pilar,
            desc,
            amount,
            startDate,
            freq,
            installments,
            parcelaAtual,
            caixinhaId: caixinhaId || prev.caixinhaId || '',
            categoria,
            status
          };
          updatedCount++;
        } else {
          skippedCount++;
        }
        return;
      }

      existingIndexMap.set(id, state.rules.length);
      state.rules.push({
        id,
        pilar,
        desc,
        amount,
        startDate,
        freq,
        installments,
        parcelaAtual,
        caixinhaId,
        categoria,
        status,
        criadoEm: String(item.criadoEm || nowIso)
      });
      addedCount++;
    });

    if (addedCount > 0 || updatedCount > 0){
      saveState();
      if (!(opts && opts.silent)) renderAll();
    }
    return { addedCount, updatedCount, skippedCount };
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

  window.__FIN_OF_BRIDGE__ = {
    getState: () => state,
    importRules: importRulesFromOpenFinance,
    upsertCaixinhas: upsertCaixinhasFromOpenFinance,
    reconcileRealBalance,
    getTodayProjectedBalance,
    renderAll,
    formatBRL,
    formatSignedBRL,
    formatMonthShort,
    formatMonthFull,
    escapeHtml,
    TODAY_STR,
    CURRENT_YM,
    getViewYm: () => viewYm,
    round2
  };

  renderAll();
  refreshSyncBadge();
  if (readSyncUrl() && readSyncToken()) syncPull(true);
})();
