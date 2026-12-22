(function () {
  'use strict';

  const OF_DATA_KEY = 'fin_open_finance_v1';
  const OF_CFG_KEY = 'fin_open_finance_cfg_v1';
  const PLUGGY_BASE_URL = 'https://api.pluggy.ai';
  const MAX_FILE_BYTES = 15 * 1024 * 1024;
  const MAX_IMPORTED_IDS = 15000;

  const BR_BANKS = {
    '001': 'Banco do Brasil',
    '1': 'Banco do Brasil',
    '033': 'Santander',
    '33': 'Santander',
    '070': 'BRB',
    '077': 'Banco Inter',
    '77': 'Banco Inter',
    '104': 'Caixa Econômica',
    '197': 'Stone',
    '208': 'BTG Pactual',
    '212': 'Banco Original',
    '237': 'Bradesco',
    '260': 'Nubank',
    '290': 'PagBank',
    '301': 'BPP',
    '323': 'Mercado Pago',
    '336': 'C6 Bank',
    '341': 'Itaú',
    '380': 'PicPay',
    '403': 'Cora',
    '422': 'Banco Safra',
    '623': 'Banco Pan',
    '655': 'Neon / Votorantim',
    '745': 'Citibank',
    '748': 'Sicredi',
    '756': 'Sicoob'
  };

  function bridge() {
    return window.__FIN_OF_BRIDGE__ || null;
  }

  function esc(str) {
    const b = bridge();
    if (b && typeof b.escapeHtml === 'function') return b.escapeHtml(str);
    return String(str == null ? '' : str).replace(/[&<>"']/g, function (s) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[s];
    });
  }

  function round2(n) {
    const b = bridge();
    if (b && typeof b.round2 === 'function') return b.round2(n);
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  function formatBRL(v) {
    const b = bridge();
    if (b && typeof b.formatBRL === 'function') return b.formatBRL(v);
    const n = Number(v) || 0;
    const sign = n < 0 ? '-' : '';
    const abs = Math.abs(n).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return sign + 'R$ ' + abs;
  }

  function formatSignedBRL(v) {
    const b = bridge();
    if (b && typeof b.formatSignedBRL === 'function') return b.formatSignedBRL(v);
    const n = Number(v) || 0;
    if (Math.abs(n) < 0.005) return '—';
    return (n > 0 ? '+' : '') + formatBRL(n);
  }

  function getTodayStr() {
    const b = bridge();
    if (b && b.TODAY_STR) return b.TODAY_STR;
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function getDefaultFromDate() {
    const today = getTodayStr();
    const yr = parseInt(String(today).slice(0, 4), 10) || new Date().getFullYear();
    return String(yr - 1) + '-12-01';
  }

  function getMinFromDate() {
    const today = getTodayStr();
    const parts = today.split('-').map(Number);
    const y = (parts[0] || new Date().getFullYear()) - 5;
    const m = parts[1] || 1;
    const maxD = new Date(y, m, 0).getDate();
    const d = Math.min(parts[2] || 1, maxD);
    return String(y) + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  }

  function clampFromDate(rawDate) {
    const parsed = parseFlexibleDate(rawDate);
    const today = getTodayStr();
    const minDate = getMinFromDate();
    if (!parsed) return getDefaultFromDate();
    if (parsed > today) return today;
    if (parsed < minDate) return minDate;
    return parsed;
  }

  function validateFromDate(rawDate) {
    const s = String(rawDate == null ? '' : rawDate).trim();
    if (!s) return { ok: true, date: getDefaultFromDate() };
    const parsed = parseFlexibleDate(s);
    if (!parsed) return { ok: false, error: 'Data inicial inválida. Informe uma data válida (AAAA-MM-DD).' };
    const today = getTodayStr();
    const minDate = getMinFromDate();
    if (parsed > today) {
      return { ok: false, error: 'A data inicial não pode ser futura (máximo: ' + formatDateBR(today) + ').' };
    }
    if (parsed < minDate) {
      return { ok: false, error: 'A data inicial deve estar nos últimos 5 anos (mínimo: ' + formatDateBR(minDate) + ').' };
    }
    return { ok: true, date: parsed };
  }

  function extractLocalIsoDate(raw) {
    if (raw === undefined || raw === null) return '';
    const s = String(raw).trim();
    if (!s) return '';
    const pureMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (pureMatch) {
      return validateIsoDate(pureMatch[1], pureMatch[2], pureMatch[3]) || '';
    }
    const isoDtMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/);
    if (!isoDtMatch) return '';
    if (!validateIsoDate(isoDtMatch[1], isoDtMatch[2], isoDtMatch[3])) return '';
    const dt = new Date(s);
    if (isNaN(dt.getTime())) return '';
    return validateIsoDate(
      String(dt.getFullYear()),
      String(dt.getMonth() + 1),
      String(dt.getDate())
    ) || '';
  }

  function computeIncrementalFromDate(lastSyncAt, fallbackFromDate, overlapDays) {
    const minFrom = clampFromDate(fallbackFromDate);
    const lastSyncDate = extractLocalIsoDate(lastSyncAt);
    if (!lastSyncDate) {
      return {
        mode: 'full',
        fromDate: minFrom,
        lastSyncDate: ''
      };
    }
    const parsedOverlap = (overlapDays === undefined || overlapDays === null || overlapDays === '')
      ? 3
      : Number(overlapDays);
    const safeOverlap = (isFinite(parsedOverlap) && parsedOverlap >= 0) ? Math.trunc(parsedOverlap) : 3;
    const todayStr = getTodayStr();
    const candidate = addDaysIso(lastSyncDate, -safeOverlap);
    const effective = candidate < minFrom
      ? minFrom
      : (candidate > todayStr ? todayStr : candidate);
    return {
      mode: 'incremental',
      fromDate: effective,
      lastSyncDate: lastSyncDate,
      overlapDays: safeOverlap
    };
  }

  function isValidItemId(id) {
    return /^[a-zA-Z0-9_-]{8,64}$/.test(String(id || '').trim());
  }

  function isNumericValue(val) {
    return val !== undefined && val !== null && String(val).trim() !== '' && isFinite(Number(val));
  }

  function parseRawFloat(raw) {
    if (typeof raw === 'number') return isFinite(raw) ? raw : null;
    const s = String(raw == null ? '' : raw).trim().replace(/%/g, '').replace(/\s+/g, '');
    if (!s) return null;
    let norm = s;
    const lastComma = norm.lastIndexOf(',');
    const lastDot = norm.lastIndexOf('.');
    if (lastComma >= 0 && lastDot >= 0) {
      norm = lastComma > lastDot ? norm.replace(/\./g, '').replace(',', '.') : norm.replace(/,/g, '');
    } else if (lastComma >= 0) {
      norm = norm.replace(',', '.');
    }
    const num = parseFloat(norm);
    return isFinite(num) ? num : null;
  }

  function addDaysIso(baseIso, days) {
    const valid = baseIso ? parseFlexibleDate(baseIso) : getTodayStr();
    if (!valid) return getTodayStr();
    const parts = valid.split('-').map(Number);
    const delta = Number(days);
    if (!isFinite(delta)) return valid;
    const dt = new Date(parts[0], parts[1] - 1, parts[2] + Math.trunc(delta));
    if (isNaN(dt.getTime())) return getTodayStr();
    return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
  }

  function addMonthsIso(baseIso, months) {
    const valid = baseIso ? parseFlexibleDate(baseIso) : getTodayStr();
    if (!valid) return getTodayStr();
    const parts = valid.split('-').map(Number);
    const delta = Number(months);
    if (!isFinite(delta)) return valid;
    const targetFirst = new Date(parts[0], (parts[1] - 1) + Math.trunc(delta), 1);
    if (isNaN(targetFirst.getTime())) return getTodayStr();
    const maxDay = new Date(targetFirst.getFullYear(), targetFirst.getMonth() + 1, 0).getDate();
    const clampedDay = Math.min(parts[2], maxDay);
    return targetFirst.getFullYear() + '-' + String(targetFirst.getMonth() + 1).padStart(2, '0') + '-' + String(clampedDay).padStart(2, '0');
  }

  function formatDateBR(iso) {
    const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? (m[3] + '/' + m[2] + '/' + m[1]) : String(iso || '');
  }

  function formatDateTimeBR(iso) {
    if (!iso) return 'Nunca';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return 'Nunca';
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function formatFullDateTimeBR(iso) {
    if (!iso) return 'Nunca';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return 'Nunca';
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return dd + '/' + mm + '/' + yyyy + ' ' + hh + ':' + mi;
  }

  function decodeHtmlEntities(str) {
    return String(str == null ? '' : str)
      .replace(/\uFEFF/g, '')
      .replace(/&#x([0-9a-fA-F]+);/g, function (_, hex) {
        const cp = parseInt(hex, 16);
        return isFinite(cp) && cp > 0 && cp <= 0x10FFFF ? String.fromCodePoint(cp) : '';
      })
      .replace(/&#(\d+);/g, function (_, dec) {
        const cp = parseInt(dec, 10);
        return isFinite(cp) && cp > 0 && cp <= 0x10FFFF ? String.fromCodePoint(cp) : '';
      })
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&apos;|&#39;/gi, "'")
      .replace(/[\u0000-\u001F\u007F]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function stripAccents(str) {
    return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  const CARD_BRAND_OPTIONS = [
    { value: 'nubank', label: 'Nubank (Roxo)', prefix: 'Nubank', bank: 'Nubank' },
    { value: 'mercadopago', label: 'Mercado Pago (Amarelo)', prefix: 'Mercado Pago', bank: 'Mercado Pago' },
    { value: 'itau', label: 'Itaú (Laranja)', prefix: 'Itaú', bank: 'Itaú' },
    { value: 'porto', label: 'Porto Bank (Azul)', prefix: 'Porto Bank', bank: 'Porto Bank' }
  ];

  const CARD_BRAND_MAP = {};
  CARD_BRAND_OPTIONS.forEach(function (opt) { CARD_BRAND_MAP[opt.value] = opt; });
  const OF_SYNC_CARD_BRAND_OPTIONS = CARD_BRAND_OPTIONS.filter(function (opt) { return opt.value !== 'porto'; });
  const OF_SYNC_CARD_BRAND_MAP = {};
  OF_SYNC_CARD_BRAND_OPTIONS.forEach(function (opt) { OF_SYNC_CARD_BRAND_MAP[opt.value] = opt; });

  function resolveCardBrand(cardName) {
    const b = bridge();
    if (b && typeof b.resolveCardBrand === 'function') return b.resolveCardBrand(cardName);
    const s = stripAccents(cardName).toLowerCase();
    if (!s) return 'default';
    if (/nu\s*pagamentos|nubank|ultravioleta|nu\s*bank|\bnu\b/.test(s)) return 'nubank';
    if (/mercado\s*pago|mercadopago|\bmp\b/.test(s)) return 'mercadopago';
    if (/itau|itaucard|uniclass|personnalite|credicard|azul\s*itau|latam\s*pass\s*itau/.test(s)) return 'itau';
    if (/porto\s*bank|portobank|porto\s*seguro|\bporto\b/.test(s)) return 'porto';
    return 'default';
  }

  function isPortoBrand(text) {
    return resolveCardBrand(text) === 'porto';
  }

  function sanitizeCardLabelDigits(str) {
    return decodeHtmlEntities(str || '')
      .replace(/[•*·]+/g, ' ')
      .replace(/\d+/g, ' ')
      .replace(/\b(?:final|terminad[oa]\s*em)\b/gi, ' ')
      .replace(/[\s\-–—]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function sanitizeCycleDay(val) {
    if (val === null || val === undefined || val === '') return null;
    const n = parseInt(String(val).trim(), 10);
    if (!isFinite(n) || n < 1 || n > 31) return null;
    return n;
  }

  function estimateClosingDayFromDue(dueDay) {
    const d = sanitizeCycleDay(dueDay);
    if (!d) return null;
    return ((d - 7 - 1 + 28) % 28) + 1;
  }

  function extractDayFromIso(iso) {
    const s = String(iso || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
    return sanitizeCycleDay(s.slice(8, 10));
  }

  function normalizePluggyBill(bill) {
    if (!bill || typeof bill !== 'object') return null;
    const dueDate = parseFlexibleDate(bill.dueDate || bill.balanceDueDate) || '';
    if (!dueDate) return null;
    const closeDate = (bill.billClosingDate != null && bill.billClosingDate !== '')
      ? (parseFlexibleDate(bill.billClosingDate) || '')
      : '';
    const totalParsed = parseFlexibleNumber(bill.totalAmount != null ? bill.totalAmount : bill.amount);
    const totalAmount = totalParsed !== null ? round2(Math.abs(totalParsed)) : 0;
    const minParsed = parseFlexibleNumber(bill.minimumPaymentAmount);
    const minimumPaymentAmount = minParsed !== null ? round2(Math.abs(minParsed)) : null;

    const rawCharges = Array.isArray(bill.financeCharges) ? bill.financeCharges : [];
    const financeCharges = rawCharges
      .map(function (fc) {
        if (!fc || typeof fc !== 'object') return null;
        const amtP = parseFlexibleNumber(fc.amount);
        if (amtP === null) return null;
        return {
          type: decodeHtmlEntities(fc.type || '').slice(0, 40),
          amount: round2(Math.abs(amtP)),
          currencyCode: String(fc.currencyCode || 'BRL').slice(0, 8)
        };
      })
      .filter(Boolean);

    const rawPayments = Array.isArray(bill.payments) ? bill.payments : [];
    const payments = rawPayments
      .map(function (p) {
        if (!p || typeof p !== 'object') return null;
        const amtP = parseFlexibleNumber(p.amount);
        const amt = amtP !== null ? round2(Math.abs(amtP)) : 0;
        const vt = stripAccents(String(p.valueType || '')).trim().toUpperCase();
        if (amt <= 0.005 && vt !== 'FULL_PAYMENT') return null;
        return {
          id: String(p.id || '').trim(),
          valueType: vt,
          paymentDate: parseFlexibleDate(p.paymentDate) || '',
          paymentMode: decodeHtmlEntities(p.paymentMode || '').slice(0, 32),
          amount: amt,
          currencyCode: String(p.currencyCode || 'BRL').slice(0, 8)
        };
      })
      .filter(Boolean);

    const paidAmount = round2(payments.reduce(function (acc, p) { return acc + (Number(p.amount) || 0); }, 0));
    const isFullPaid = payments.some(function (p) { return p.valueType === 'FULL_PAYMENT'; }) ||
      (totalAmount > 0.005 && paidAmount >= totalAmount - 0.05);

    return {
      id: String(bill.id || '').trim(),
      dueDate: dueDate,
      closeDate: closeDate,
      totalAmount: totalAmount,
      minimumPaymentAmount: minimumPaymentAmount,
      allowsInstallments: Boolean(bill.allowsInstallments),
      financeCharges: financeCharges,
      payments: payments,
      paidAmount: paidAmount,
      isFullPaid: isFullPaid,
      source: 'pluggy'
    };
  }

  function mergeCreditCardBills(prevBills, nextBills) {
    const byKey = new Map();
    function addBill(b) {
      if (!b || typeof b !== 'object' || !/^\d{4}-\d{2}-\d{2}$/.test(String(b.dueDate || ''))) return;
      const key = b.id ? ('id:' + String(b.id)) : ('due:' + String(b.dueDate).slice(0, 7));
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, { ...b });
      } else {
        byKey.set(key, {
          ...existing,
          ...b,
          closeDate: b.closeDate || existing.closeDate || '',
          payments: (Array.isArray(b.payments) && b.payments.length) ? b.payments : (existing.payments || []),
          paidAmount: (Array.isArray(b.payments) && b.payments.length) ? b.paidAmount : Math.max(Number(existing.paidAmount) || 0, Number(b.paidAmount) || 0),
          isFullPaid: Boolean(b.isFullPaid || existing.isFullPaid)
        });
      }
    }
    (Array.isArray(prevBills) ? prevBills : []).forEach(addBill);
    (Array.isArray(nextBills) ? nextBills : []).forEach(addBill);
    return Array.from(byKey.values()).sort(function (a, b) {
      return a.dueDate < b.dueDate ? -1 : (a.dueDate > b.dueDate ? 1 : 0);
    });
  }

  function sanitizeCardCyclesMap(rawMap) {
    const out = {};
    if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return out;
    Object.keys(CARD_BRAND_MAP).forEach(function (br) {
      const ent = rawMap[br];
      if (!ent || typeof ent !== 'object') return;
      const closingDay = sanitizeCycleDay(ent.closingDay);
      const dueDay = sanitizeCycleDay(ent.dueDay);
      const manualBillParsed = parseFlexibleNumber(ent.manualBillAmount);
      const manualBillAmount = (manualBillParsed !== null && manualBillParsed > 0.005) ? round2(Math.abs(manualBillParsed)) : null;
      const manualBillYm = /^\d{4}-\d{2}$/.test(String(ent.manualBillYm || '').trim()) ? String(ent.manualBillYm).trim() : '';
      out[br] = {
        closingDay: closingDay,
        dueDay: dueDay,
        manualClosing: Boolean(ent.manualClosing && closingDay),
        manualDue: Boolean(ent.manualDue && dueDay),
        manualBillAmount: manualBillAmount,
        manualBillYm: manualBillYm,
        updatedAt: typeof ent.updatedAt === 'string' ? ent.updatedAt : ''
      };
    });
    return out;
  }

  function sanitizeLoanOverridesMap(rawMap) {
    const out = {};
    if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return out;
    Object.keys(rawMap).forEach(function (lid) {
      const ent = rawMap[lid];
      if (!ent || typeof ent !== 'object') return;
      const amtP = parseFlexibleNumber(ent.installmentAmount);
      if (amtP !== null && amtP > 0.005) {
        out[String(lid)] = {
          installmentAmount: round2(Math.abs(amtP)),
          updatedAt: typeof ent.updatedAt === 'string' ? ent.updatedAt : ''
        };
      }
    });
    return out;
  }

  function computeApiCardCycleDays(cc) {
    if (!cc || typeof cc !== 'object') return { closingDay: null, dueDay: null };
    const bills = Array.isArray(cc.bills) ? cc.bills.filter(function (b) { return b && /^\d{4}-\d{2}-\d{2}$/.test(String(b.dueDate || '')); }) : [];
    const sorted = bills.slice().sort(function (a, b) { return a.dueDate.localeCompare(b.dueDate); });
    const latestBill = sorted.length ? sorted[sorted.length - 1] : null;
    const latestWithClose = sorted.slice().reverse().find(function (b) { return Boolean(b && b.closeDate); }) || null;
    const apiClose = sanitizeCycleDay(cc.apiClosingDay) ||
      extractDayFromIso(cc.balanceCloseDate) ||
      extractDayFromIso(latestWithClose && latestWithClose.closeDate) ||
      null;
    const apiDue = sanitizeCycleDay(cc.apiDueDay) ||
      extractDayFromIso(cc.balanceDueDate) ||
      extractDayFromIso(latestBill && latestBill.dueDate) ||
      null;
    return { closingDay: apiClose, dueDay: apiDue };
  }

  function consolidateCreditCardsList(cards) {
    if (!Array.isArray(cards) || !cards.length) return [];
    const byKey = new Map();
    const ordered = [];
    cards.forEach(function (cc) {
      if (!cc || typeof cc !== 'object') return;
      const cleanName = sanitizeCardLabelDigits(cc.cardName || cc.name || cc.bank || 'Cartão') || 'Cartão';
      const brand = (cc.brand && CARD_BRAND_MAP[cc.brand])
        ? cc.brand
        : resolveCardBrand(cleanName + ' ' + (cc.bank || ''));
      if (brand === 'porto' || isPortoBrand(cleanName + ' ' + (cc.bank || ''))) return;
      const finalName = (brand !== 'default' && CARD_BRAND_MAP[brand])
        ? CARD_BRAND_MAP[brand].prefix
        : cleanName.slice(0, 40);
      const finalBank = (brand !== 'default' && CARD_BRAND_MAP[brand])
        ? CARD_BRAND_MAP[brand].bank
        : (sanitizeCardLabelDigits(cc.bank || finalName).slice(0, 42) || finalName);
      const normBills = mergeCreditCardBills([], cc.bills);
      const closingDay = sanitizeCycleDay(cc.closingDay) || extractDayFromIso(cc.balanceCloseDate) || null;
      const dueDay = sanitizeCycleDay(cc.dueDay) || extractDayFromIso(cc.balanceDueDate) || null;
      const normCard = {
        ...cc,
        name: finalName,
        cardName: finalName,
        bank: finalBank,
        brand: brand,
        acctMask: '',
        closingDay: closingDay,
        dueDay: dueDay,
        bills: normBills
      };
      const key = brand !== 'default' ? ('brand:' + brand) : ('name:' + normalizeDescKey(finalName));
      if (!byKey.has(key)) {
        byKey.set(key, normCard);
        ordered.push(normCard);
      } else {
        const prev = byKey.get(key);
        const sameId = prev.id && normCard.id && prev.id === normCard.id;
        prev.currentBill = sameId
          ? normCard.currentBill
          : round2((Number(prev.currentBill) || 0) + (Number(normCard.currentBill) || 0));
        prev.txCount = sameId
          ? Math.max(Number(prev.txCount) || 0, Number(normCard.txCount) || 0)
          : ((Number(prev.txCount) || 0) + (Number(normCard.txCount) || 0));
        if (normCard.creditLimit != null && (prev.creditLimit == null || normCard.creditLimit > prev.creditLimit)) {
          prev.creditLimit = normCard.creditLimit;
          prev.availableCreditLimit = normCard.availableCreditLimit;
        }
        if (!prev.balanceCloseDate && normCard.balanceCloseDate) prev.balanceCloseDate = normCard.balanceCloseDate;
        if (!prev.balanceDueDate && normCard.balanceDueDate) prev.balanceDueDate = normCard.balanceDueDate;
        if (!prev.closingDay && normCard.closingDay) prev.closingDay = normCard.closingDay;
        if (!prev.dueDay && normCard.dueDay) prev.dueDay = normCard.dueDay;
        if (!prev.apiClosingDay && normCard.apiClosingDay) prev.apiClosingDay = normCard.apiClosingDay;
        if (!prev.apiDueDay && normCard.apiDueDay) prev.apiDueDay = normCard.apiDueDay;
        prev.bills = mergeCreditCardBills(prev.bills, normCard.bills);
        if (normCard.billsUpdatedAt && (!prev.billsUpdatedAt || normCard.billsUpdatedAt > prev.billsUpdatedAt)) {
          prev.billsUpdatedAt = normCard.billsUpdatedAt;
        }
        if (!prev.level && normCard.level) prev.level = normCard.level;
        if (normCard.updatedAt && (!prev.updatedAt || normCard.updatedAt > prev.updatedAt)) {
          prev.updatedAt = normCard.updatedAt;
        }
      }
    });
    return ordered;
  }

  function daysBetweenIso(isoA, isoB) {
    const a = String(isoA || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    const b = String(isoB || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!a || !b) return 9999;
    const tA = Date.UTC(Number(a[1]), Number(a[2]) - 1, Number(a[3]));
    const tB = Date.UTC(Number(b[1]), Number(b[2]) - 1, Number(b[3]));
    return Math.round(Math.abs(tA - tB) / 86400000);
  }

  function isSettledLoanStatus(rawStatus) {
    const st = stripAccents(String(rawStatus || '')).trim().toUpperCase();
    if (!st) return false;
    return /^(PAID|PAID_OFF|SETTLED|CLOSED|FINISHED|CANCELLED|CANCELED|LIQUIDATED|QUITADO|ENCERRADO|LIQUIDADO|BAIXADO|COMPLETED)$/.test(st);
  }

  function isPersistedLoanSettled(ln) {
    if (!ln || typeof ln !== 'object') return true;
    if (isSettledLoanStatus(ln.status || ln.contractStatus)) return true;
    const outBal = parseFlexibleNumber(ln.outstandingBalance);
    if (outBal !== null && Math.abs(outBal) <= 0.005) return true;
    const tot = Math.max(0, parseInt(ln.totalInstallments, 10) || 0);
    const paid = Math.max(0, parseInt(ln.paidInstallments, 10) || 0);
    const rem = Math.max(0, parseInt(ln.remainingInstallments, 10) || 0);
    const past = Math.max(0, parseInt(ln.pastDueInstallments, 10) || 0);
    if (tot > 0 && paid >= tot) return true;
    if (tot > 0 && rem === 0 && past === 0) return true;
    return false;
  }

  function normalizeDescKey(str) {
    return stripAccents(decodeHtmlEntities(str))
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 48);
  }

  function sanitizeIdPart(raw) {
    return String(raw || '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');
  }

  function hashStr(str) {
    let h1 = 2166136261 >>> 0;
    let h2 = 5381 >>> 0;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 16777619) >>> 0;
      h2 = ((h2 << 5) + h2 + c) >>> 0;
    }
    return h1.toString(36).padStart(7, '0') + h2.toString(36).padStart(7, '0');
  }

  // ===== FILTRO ESTRITO CONTA CORRENTE vs CARTÃO DE CRÉDITO =====
  function isCreditAccount(acc) {
    if (!acc || typeof acc !== 'object') return false;
    const t = stripAccents(String(acc.type || '')).trim().toUpperCase();
    const st = stripAccents(String(acc.subtype || '')).trim().toUpperCase();
    if (
      t === 'CREDIT' || t === 'CREDIT_CARD' ||
      t.indexOf('CREDIT') !== -1 || t.indexOf('CREDITO') !== -1 ||
      t.indexOf('CARTAO') !== -1 || t.indexOf('CARD') !== -1
    ) return true;
    if (
      st === 'CREDIT_CARD' ||
      st.indexOf('CREDIT') !== -1 || st.indexOf('CREDITO') !== -1 ||
      st.indexOf('CARTAO') !== -1 || st.indexOf('CARD') !== -1
    ) return true;
    if (acc.creditData && typeof acc.creditData === 'object' && t !== 'BANK' && t !== 'CHECKING' && t !== 'SAVINGS') return true;
    return false;
  }

  function isAllowedBankAccount(acc) {
    if (!acc || typeof acc !== 'object') return false;
    if (isCreditAccount(acc)) return false;
    const t = stripAccents(String(acc.type || '')).trim().toUpperCase();
    const st = stripAccents(String(acc.subtype || '')).trim().toUpperCase();
    const allowedTypes = ['BANK', 'CHECKING', 'CHECKING_ACCOUNT', 'SAVINGS', 'SAVINGS_ACCOUNT', 'CONTA_CORRENTE', 'POUPANCA'];
    const allowedSubtypes = ['', 'CHECKING_ACCOUNT', 'SAVINGS_ACCOUNT', 'CHECKING', 'SAVINGS', 'CONTA_CORRENTE', 'POUPANCA', 'PAYMENT_ACCOUNT'];
    if (t && allowedTypes.indexOf(t) === -1) return false;
    if (!t && !st) return false;
    if (st && allowedSubtypes.indexOf(st) === -1) {
      return t === 'BANK' && !/CREDIT|CREDITO|CARD|CARTAO|LOAN|INVEST/i.test(st);
    }
    return true;
  }

  function isCreditFileName(fileName) {
    const tokens = stripAccents(String(fileName || '')).replace(/[_\-.]+/g, ' ');
    return /\b(fatura|cartao|credito|credit\s*card|invoice)\b/i.test(tokens);
  }

  // ===== STORAGE =====
  function loadOfState() {
    try {
      const raw = localStorage.getItem(OF_DATA_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          const rawLoans = Array.isArray(p.loans) ? p.loans : [];
          const activeLoans = rawLoans.filter(function (ln) { return !isPersistedLoanSettled(ln); });
          const rawCardAliases = (p.cardAliases && typeof p.cardAliases === 'object' && !Array.isArray(p.cardAliases))
            ? p.cardAliases
            : {};
          const cleanedAliases = {};
          let aliasesMigrated = false;
          Object.keys(rawCardAliases).forEach(function (cid) {
            const ent = rawCardAliases[cid];
            if (!ent) { aliasesMigrated = true; return; }
            const rawNm = typeof ent === 'string' ? ent : String(ent.name || '');
            const rawBr = typeof ent === 'object' ? String(ent.brand || '') : '';
            const rawBk = typeof ent === 'object' ? String(ent.bank || '') : '';
            const cleanNm = sanitizeCardLabelDigits(rawNm);
            const cleanBk = sanitizeCardLabelDigits(rawBk);
            const br = (rawBr && CARD_BRAND_MAP[rawBr]) ? rawBr : resolveCardBrand(cleanNm + ' ' + cleanBk);
            if (br === 'porto') { aliasesMigrated = true; return; }
            const finalNm = (br !== 'default' && CARD_BRAND_MAP[br]) ? CARD_BRAND_MAP[br].prefix : cleanNm.slice(0, 40);
            const finalBk = (br !== 'default' && CARD_BRAND_MAP[br]) ? CARD_BRAND_MAP[br].bank : (cleanBk.slice(0, 42) || finalNm);
            if (!finalNm) { aliasesMigrated = true; return; }
            if (typeof ent === 'string' || rawNm !== finalNm || rawBr !== br || rawBk !== finalBk) {
              aliasesMigrated = true;
            }
            cleanedAliases[cid] = { name: finalNm, brand: br, bank: finalBk };
          });
          const rawCreditCards = Array.isArray(p.creditCards) ? p.creditCards : [];
          const cleanedCreditCards = consolidateCreditCardsList(rawCreditCards);
          const cardsMigrated = cleanedCreditCards.length !== rawCreditCards.length ||
            rawCreditCards.some(function (c) {
              return c && (Boolean(c.acctMask) || /[•\d]{2,}/.test(String(c.cardName || '')));
            });
          const cleanedCardCycles = sanitizeCardCyclesMap(p.cardCycles);
          const cleanedLoanOverrides = sanitizeLoanOverridesMap(p.loanOverrides);
          const patchedActiveLoans = activeLoans.map(function (ln) {
            if (!ln || !ln.id) return ln;
            const ov = cleanedLoanOverrides[String(ln.id)];
            if (ov && ov.installmentAmount > 0.005) {
              return {
                ...ln,
                installmentAmount: ov.installmentAmount,
                installmentSource: 'manual',
                installmentSourceLabel: 'Manual'
              };
            }
            return ln;
          });
          const nextState = {
            version: 3,
            accounts: Array.isArray(p.accounts)
              ? p.accounts.filter(function (a) { return a && !isCreditAccount(a); })
              : [],
            creditCards: cleanedCreditCards,
            cardAliases: cleanedAliases,
            cardCycles: cleanedCardCycles,
            investments: Array.isArray(p.investments) ? p.investments : [],
            loans: patchedActiveLoans,
            loanOverrides: cleanedLoanOverrides,
            importedIds: (p.importedIds && typeof p.importedIds === 'object') ? p.importedIds : {},
            importCreditCards: typeof p.importCreditCards === 'boolean' ? p.importCreditCards : true,
            lastSyncAt: typeof p.lastSyncAt === 'string' ? p.lastSyncAt : '',
            lastBalanceImportAt: typeof p.lastBalanceImportAt === 'string' ? p.lastBalanceImportAt : '',
            lastSyncMode: (p.lastSyncMode === 'incremental' || p.lastSyncMode === 'full') ? p.lastSyncMode : '',
            lastSyncFromDate: typeof p.lastSyncFromDate === 'string' ? p.lastSyncFromDate : ''
          };
          if (activeLoans.length !== rawLoans.length || p.version !== 3 || !p.cardAliases || !p.cardCycles || !p.loanOverrides || aliasesMigrated || cardsMigrated) {
            try { localStorage.setItem(OF_DATA_KEY, JSON.stringify(nextState)); } catch (e2) {}
          }
          return nextState;
        }
      }
    } catch (e) {}
    return {
      version: 3,
      accounts: [],
      creditCards: [],
      cardAliases: {},
      cardCycles: {},
      investments: [],
      loans: [],
      loanOverrides: {},
      importedIds: {},
      importCreditCards: true,
      lastSyncAt: '',
      lastBalanceImportAt: '',
      lastSyncMode: '',
      lastSyncFromDate: ''
    };
  }

  let ofState = loadOfState();

  function saveOfState() {
    try {
      ofState.version = 3;
      const keys = Object.keys(ofState.importedIds || {});
      if (keys.length > MAX_IMPORTED_IDS) {
        const excess = keys.length - MAX_IMPORTED_IDS;
        keys.slice(0, excess).forEach(function (k) {
          delete ofState.importedIds[k];
        });
      }
      localStorage.setItem(OF_DATA_KEY, JSON.stringify(ofState));
    } catch (e) {}
  }

  function loadOfConfig() {
    const defFrom = getDefaultFromDate();
    try {
      const raw = localStorage.getItem(OF_CFG_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          return {
            provider: 'pluggy',
            proxyUrl: String(p.proxyUrl || '').trim(),
            proxyToken: String(p.proxyToken || '').trim(),
            clientId: String(p.clientId || '').trim(),
            clientSecret: String(p.clientSecret || '').trim(),
            fromDate: clampFromDate(p.fromDate),
            autoApplyIncremental: typeof p.autoApplyIncremental === 'boolean' ? p.autoApplyIncremental : true,
            itemIds: Array.isArray(p.itemIds)
              ? p.itemIds.map(function (x) { return String(x || '').trim(); }).filter(Boolean)
              : []
          };
        }
      }
    } catch (e) {}
    return { provider: 'pluggy', proxyUrl: '', proxyToken: '', clientId: '', clientSecret: '', fromDate: defFrom, autoApplyIncremental: true, itemIds: [] };
  }

  function saveOfConfig(cfg) {
    const clean = {
      provider: 'pluggy',
      proxyUrl: String((cfg && cfg.proxyUrl) || '').trim(),
      proxyToken: String((cfg && cfg.proxyToken) || '').trim(),
      clientId: String((cfg && cfg.clientId) || '').trim(),
      clientSecret: String((cfg && cfg.clientSecret) || '').trim(),
      fromDate: clampFromDate(cfg && cfg.fromDate),
      autoApplyIncremental: (cfg && typeof cfg.autoApplyIncremental === 'boolean') ? cfg.autoApplyIncremental : true,
      itemIds: Array.isArray(cfg && cfg.itemIds)
        ? cfg.itemIds.map(function (x) { return String(x || '').trim(); }).filter(Boolean)
        : []
    };
    try {
      localStorage.setItem(OF_CFG_KEY, JSON.stringify(clean));
    } catch (e) {}
    return clean;
  }

  function validateProxyUrl(rawUrl) {
    const s = String(rawUrl || '').trim();
    if (!s) return { ok: true, normalized: '' };
    let u;
    try {
      u = new URL(s);
    } catch (e) {
      return { ok: false, error: 'URL do Proxy inválida. Informe uma URL completa (ex.: https://meu-worker.workers.dev).' };
    }
    if (u.username || u.password) {
      return { ok: false, error: 'Por segurança, não inclua credenciais na URL do Proxy.' };
    }
    const isLocalDev = (u.protocol === 'http:') && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
    if (u.protocol !== 'https:' && !isLocalDev) {
      return { ok: false, error: 'Por segurança, o Proxy Pessoal deve usar HTTPS (HTTP só é permitido em localhost/127.0.0.1).' };
    }
    return { ok: true, normalized: u.origin + u.pathname.replace(/\/+$/, '') };
  }

  // ===== SMART DECODING & PARSERS =====
  function decodeBufferSmart(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    if (bytes.length >= 2) {
      if (bytes[0] === 0xFF && bytes[1] === 0xFE) {
        return new TextDecoder('utf-16le').decode(bytes.subarray(2));
      }
      if (bytes[0] === 0xFE && bytes[1] === 0xFF) {
        return new TextDecoder('utf-16be').decode(bytes.subarray(2));
      }
    }
    let slice = bytes;
    if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
      slice = bytes.subarray(3);
    }
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(slice);
    } catch (e) {
      try {
        return new TextDecoder('windows-1252').decode(slice);
      } catch (e2) {
        return new TextDecoder('iso-8859-1').decode(slice);
      }
    }
  }

  function parseFlexibleNumber(raw) {
    if (typeof raw === 'number') return isFinite(raw) ? round2(raw) : null;
    let s = String(raw == null ? '' : raw).trim();
    if (!s) return null;

    let negative = false;
    if (/^\(.*\)$/.test(s)) {
      negative = true;
      s = s.slice(1, -1).trim();
    }
    if (/\s*[dD]$/.test(s) && !/[a-zA-Z]{2,}$/.test(s)) {
      negative = true;
      s = s.replace(/\s*[dD]$/, '').trim();
    } else if (/\s*[cC]$/.test(s) && !/[a-zA-Z]{2,}$/.test(s)) {
      s = s.replace(/\s*[cC]$/, '').trim();
    }

    s = s.replace(/R\$|BRL|\u00A0|\s+/gi, '');
    if (s.endsWith('-')) {
      negative = true;
      s = s.slice(0, -1);
    }
    if (s.startsWith('-')) {
      negative = !negative;
      s = s.slice(1);
    } else if (s.startsWith('+')) {
      s = s.slice(1);
    }

    s = s.replace(/[^0-9.,]/g, '');
    if (!s) return null;

    const lastComma = s.lastIndexOf(',');
    const lastDot = s.lastIndexOf('.');
    if (lastComma >= 0 && lastDot >= 0) {
      if (lastComma > lastDot) {
        s = s.replace(/\./g, '').replace(',', '.');
      } else {
        s = s.replace(/,/g, '');
      }
    } else if (lastComma >= 0) {
      const decLen = s.length - lastComma - 1;
      if (decLen === 1 || decLen === 2) {
        s = s.replace(',', '.');
      } else {
        s = s.replace(/,/g, '');
      }
    } else if (lastDot >= 0) {
      const dotCount = (s.match(/\./g) || []).length;
      if (dotCount > 1) {
        s = s.replace(/\./g, '');
      }
    }

    const num = parseFloat(s);
    if (!isFinite(num)) return null;
    return round2(negative ? -Math.abs(num) : num);
  }

  const PT_MONTH_MAP = {
    jan: '01', fev: '02', mar: '03', abr: '04', mai: '05', jun: '06',
    jul: '07', ago: '08', set: '09', out: '10', nov: '11', dez: '12',
    feb: '02', apr: '04', may: '05', aug: '08', sep: '09', oct: '10', dec: '12'
  };

  function parseFlexibleDate(raw) {
    const s = String(raw == null ? '' : raw).replace(/\uFEFF/g, '').trim();
    if (!s) return null;

    let m = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})(?:[T\s]|$)/);
    if (m) return validateIsoDate(m[1], m[2], m[3]);

    m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4})(?:[T\s]|$)/);
    if (m) return validateIsoDate(m[3], m[2], m[1]);

    m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2})(?:\s|$)/);
    if (m) {
      const yy = parseInt(m[3], 10);
      const yyyy = yy >= 70 ? (1900 + yy) : (2000 + yy);
      return validateIsoDate(String(yyyy), m[2], m[1]);
    }

    m = s.match(/^(\d{4})(\d{2})(\d{2})(?:\d{2,6}|\.|\[|\s|$)/);
    if (m) return validateIsoDate(m[1], m[2], m[3]);

    m = stripAccents(s).toLowerCase().match(/^(\d{1,2})[\s\/.\-]+([a-z]{3})[a-z]*[\s\/.\-]+(\d{4})(?:\s|$)/);
    if (m && PT_MONTH_MAP[m[2]]) {
      return validateIsoDate(m[3], PT_MONTH_MAP[m[2]], m[1]);
    }

    if (/[a-zA-Z]{3}/.test(s) && /\d{4}/.test(s)) {
      const dt = new Date(s);
      if (!isNaN(dt.getTime())) {
        return validateIsoDate(
          String(dt.getFullYear()),
          String(dt.getMonth() + 1),
          String(dt.getDate())
        );
      }
    }
    return null;
  }

  function validateIsoDate(y, m, d) {
    const yi = parseInt(y, 10);
    const mi = parseInt(m, 10);
    const di = parseInt(d, 10);
    if (yi < 1990 || yi > 2100 || mi < 1 || mi > 12 || di < 1 || di > 31) return null;
    const dt = new Date(yi, mi - 1, di);
    if (dt.getFullYear() !== yi || dt.getMonth() !== mi - 1 || dt.getDate() !== di) return null;
    return String(yi) + '-' + String(mi).padStart(2, '0') + '-' + String(di).padStart(2, '0');
  }

  function maskAccountNumber(raw) {
    const clean = String(raw || '').replace(/[^a-zA-Z0-9]/g, '');
    if (!clean) return '';
    if (clean.length <= 2) return '••••';
    if (clean.length <= 4) return '••' + clean.slice(-2);
    return '•••• ' + clean.slice(-4);
  }

  function resolveBankName(bankId, org, fileName) {
    const idClean = String(bankId || '').replace(/^0+/, '') || String(bankId || '');
    const idPad = String(bankId || '').trim().padStart(3, '0');
    if (BR_BANKS[idPad]) return BR_BANKS[idPad];
    if (BR_BANKS[idClean]) return BR_BANKS[idClean];
    if (org && String(org).trim()) return decodeHtmlEntities(org).slice(0, 40);

    const fn = stripAccents(String(fileName || '')).toLowerCase();
    if (/nubank|\bnu_|nu-/.test(fn)) return 'Nubank';
    if (/inter/.test(fn)) return 'Banco Inter';
    if (/itau/.test(fn)) return 'Itaú';
    if (/bradesco/.test(fn)) return 'Bradesco';
    if (/santander/.test(fn)) return 'Santander';
    if (/caixa|cef/.test(fn)) return 'Caixa Econômica';
    if (/banco.?do.?brasil|\bbb[_-]/.test(fn)) return 'Banco do Brasil';
    if (/\bc6\b|c6bank/.test(fn)) return 'C6 Bank';
    if (/btg/.test(fn)) return 'BTG Pactual';
    if (/mercadopago|mercado.?pago/.test(fn)) return 'Mercado Pago';
    if (/picpay/.test(fn)) return 'PicPay';
    if (/porto/.test(fn)) return 'Porto Bank';
    if (/pagbank|pagseguro/.test(fn)) return 'PagBank';
    if (/sicredi/.test(fn)) return 'Sicredi';
    if (/sicoob/.test(fn)) return 'Sicoob';
    if (/xp/.test(fn)) return 'XP';
    return 'Extrato Bancário';
  }

  // ===== AUTO-CLASSIFICAÇÃO INTELIGENTE BR =====
  function classifyBrazilianTx(desc, signedAmount, rawCategory) {
    const text = stripAccents(String(desc || '')).toLowerCase();
    const catClean = decodeHtmlEntities(rawCategory || '').slice(0, 32);

    if (signedAmount > 0) {
      let categoria = catClean || 'Receita';
      if (/salario|folha|remuneracao|pro.?labore|holerite|pagamento\s+empre|vencimento/.test(text)) {
        categoria = 'Salário';
      } else if (/rendimento|dividendo|jcp|juros|resgate|cdb|tesouro|lci|lca/.test(text)) {
        categoria = 'Rendimentos';
      } else if (/estorno|reembolso|cashback|devolucao/.test(text)) {
        categoria = 'Reembolso';
      } else if (/pix|ted|doc|transf/.test(text)) {
        categoria = 'Pix / Transferência';
      }
      return { pilar: 'entrada', categoria: categoria };
    }

    // Pagamento de fatura de cartão (avaliado ANTES de economia para não confundir "Fatura Cartão Rico" com aporte)
    const isCreditBillPayment =
      /(pag(amento|to|\.)?|pgto\.?|deb(ito|\.)?\s*aut(omatico|\.)?)\s*(de\s*|da\s*|do\s*)?(fatura|cartao)/.test(text) ||
      /fatura\s*(do\s*|de\s*|da\s*)?(cartao|credito|nubank|itau|itaucard|ourocard|credicard|bradescard|bradesco|santander|inter|c6|xp|btg|rico|mercado\s*pago|porto|amazon|picpay|bb|caixa|sicredi|sicoob|pan|neon|will|mastercard|visa|elo|amex|hipercard|digio|renner|riachuelo|atacadao|carrefour)/.test(text) ||
      /\b(pix|ted|doc|boleto|transf(?:erencia)?|pag(?:amento|to)?|pgto)\b.*\b(porto\s*(?:seguro|bank)?|nubank|nu\s*pagamentos|itau(?:card)?|mercado\s*pago)\b.*\bcartao\b/.test(text) ||
      /\b(pix|ted|doc|boleto|transf(?:erencia)?|pag(?:amento|to)?|pgto)\b.*\bcartao\b.*\b(porto\s*(?:seguro|bank)?|nubank|nu\s*pagamentos|itau(?:card)?|mercado\s*pago)\b/.test(text) ||
      /cartao\s*de\s*credito/.test(text) ||
      /\b(itaucard|ourocard|credicard|bradescard)\b/.test(text) ||
      (/^fatura\b/.test(text) && !/\b(energia|enel|cpfl|cemig|light|copel|agua|sabesp|internet|vivo|claro|tim|gas|comgas|telefone|celular)\b/.test(text));

    if (isCreditBillPayment) {
      return { pilar: 'saida', categoria: 'Cartão de Crédito' };
    }

    // Economia / Investimentos
    if (!/\b(fatura|cartao)\b/.test(text) && /\b(aporte|poupanca|caixinha|reserva|investimento|aplicacao|aplic\.|cdb|rdb|lci|lca|tesouro|selic|nuinvest|btg invest|xp invest|rico|clear|cripto|bitcoin|previdencia|guardar dinheiro|objetivo)\b/.test(text)) {
      return { pilar: 'economia', categoria: catClean || 'Investimento / Reserva' };
    }

    // Diário (gastos variáveis do dia a dia)
    if (/\b(ifood|rappi|uber\s*eats|99\s*food|aiqfome|ze\s*delivery|uber|99app|99pop|99\s*taxi|cabify|indrive|padaria|panificadora|cafe|cafeteria|starbucks|lanchonete|lanche|hamburguer|burger|mcdonald|burguer\s*king|bk\s|pizza|pizzaria|acai|sorvete|sorveteria|restaurante|churrascaria|bistro|marmita|hortifruti|sacolao|quitanda|minimercado|mini\s*mercado|mercadinho|oxxo|conveniencia|banca|estacionamento|pedagio|sem\s*parar|veloe|boteco|cinema|ingresso|pastelaria|doceria|confeitaria)\b/.test(text)) {
      let categoria = catClean || 'Gasto Diário';
      if (/uber|99app|99pop|99\s*taxi|cabify|indrive|estacionamento|pedagio|sem\s*parar|veloe/.test(text)) {
        categoria = 'Transporte';
      } else if (/cinema|ingresso|boteco/.test(text)) {
        categoria = 'Lazer';
      } else {
        categoria = 'Alimentação';
      }
      return { pilar: 'diario', categoria: categoria };
    }

    // Saída padrão com categorias amigáveis BR
    let categoria = catClean || 'Despesa';
    if (/(emprestimo|financiamento|consignado|parcela\s*(de\s*|do\s*|da\s*)?(emprestimo|financ|credito)|cred(ito)?\s*pessoal|amortizacao|refinanciamento)/.test(text)) {
      categoria = 'Empréstimos';
    } else if (/aluguel|condominio|iptu|imobiliaria|quintoandar/.test(text)) {
      categoria = 'Moradia';
    } else if (/\b(energia|enel|cpfl|cemig|light|copel|celesc|equatorial|agua|sabesp|sanepar|copasa|cedae|comgas|gas|internet|vivo|claro|tim|fibra|celular|telefonia)\b/.test(text)) {
      categoria = 'Contas Fixas';
    } else if (/supermercado|mercado|atacadao|assai|carrefour|pao\s*de\s*acucar|extra\s|sams\s*club|zaffari|guanabara|mundial|bistek|hiper/.test(text)) {
      categoria = 'Supermercado';
    } else if (/farmacia|drogaria|droga|raia|drogasil|pacheco|pague\s*menos|panvel|medico|clinica|hospital|plano\s*de\s*saude|unimed|amil|sulamerica|dentista|laboratorio|exame|academia|smartfit|wellhub|gympass/.test(text)) {
      categoria = 'Saúde';
    } else if (/netflix|spotify|amazon\s*prime|disney|hbo|globoplay|youtube|apple\.com|icloud|google\s*one|chatgpt|openai|assinatura/.test(text)) {
      categoria = 'Assinaturas';
    } else if (/posto|combustivel|gasolina|etanol|ipiranga|shell|petrobras/.test(text)) {
      categoria = 'Combustível';
    } else if (/escola|faculdade|curso|udemy|alura|livro|amazon|mercado\s*livre|mercadolivre|shopee|shein|magalu|magazine|americanas|casas\s*bahia/.test(text)) {
      categoria = 'Compras / Educação';
    } else if (/fatura|cartao|anuidade|iof|tarifa|juros|boleto|darf|imposto|inss/.test(text)) {
      categoria = 'Fatura / Serviços';
    } else if (/pix|ted|doc|transf/.test(text)) {
      categoria = 'Pix / Transferência';
    }

    return { pilar: 'saida', categoria: categoria };
  }

  // ===== CARTÃO DE CRÉDITO: NORMALIZAÇÃO, CATEGORIAS PT-BR & PARCELAS =====
  const CARD_CATEGORIES = [
    'Alimentação', 'Supermercado', 'Transporte', 'Combustível', 'Assinaturas',
    'Compras', 'Saúde', 'Lazer', 'Viagem', 'Educação', 'Contas Fixas',
    'Moradia', 'Serviços', 'Pets', 'Cuidados Pessoais', 'Outros'
  ];

  const PLUGGY_CARD_CAT_MAP = {
    'food': 'Alimentação',
    'eating out': 'Alimentação',
    'restaurants': 'Alimentação',
    'restaurant': 'Alimentação',
    'food and drink': 'Alimentação',
    'food delivery': 'Alimentação',
    'groceries': 'Supermercado',
    'supermarket': 'Supermercado',
    'transport': 'Transporte',
    'transportation': 'Transporte',
    'taxi and ride-hailing': 'Transporte',
    'urban transport': 'Transporte',
    'automotive': 'Transporte',
    'parking': 'Transporte',
    'fuel': 'Combustível',
    'gas station': 'Combustível',
    'healthcare': 'Saúde',
    'health': 'Saúde',
    'pharmacy': 'Saúde',
    'medical': 'Saúde',
    'hospital': 'Saúde',
    'shopping': 'Compras',
    'online shopping': 'Compras',
    'clothing': 'Compras',
    'electronics': 'Compras',
    'department store': 'Compras',
    'entertainment': 'Lazer',
    'leisure': 'Lazer',
    'cinema': 'Lazer',
    'gaming': 'Lazer',
    'streaming': 'Assinaturas',
    'digital services': 'Assinaturas',
    'subscriptions': 'Assinaturas',
    'software': 'Assinaturas',
    'travel': 'Viagem',
    'lodging': 'Viagem',
    'hotels': 'Viagem',
    'flights': 'Viagem',
    'airlines': 'Viagem',
    'education': 'Educação',
    'housing': 'Moradia',
    'utilities': 'Contas Fixas',
    'telecommunications': 'Contas Fixas',
    'internet': 'Contas Fixas',
    'services': 'Serviços',
    'pets': 'Pets',
    'personal care': 'Cuidados Pessoais',
    'beauty': 'Cuidados Pessoais'
  };

  function classifyCardTxCategory(desc, rawCategory) {
    const text = stripAccents(decodeHtmlEntities(desc || '')).toLowerCase();
    const rawCatClean = decodeHtmlEntities(rawCategory || '').trim();
    const rawCatNorm = stripAccents(rawCatClean).toLowerCase();

    if (/\b(ifood|rappi|uber\s*eats|99\s*food|aiqfome|ze\s*delivery|padaria|panificadora|cafe|cafeteria|starbucks|lanchonete|lanche|hamburguer|burger|mcdonald|burguer\s*king|bk\s|pizza|pizzaria|acai|sorvete|sorveteria|restaurante|churrascaria|bistro|marmita|outback|madero|coco\s*bambu|pastelaria|doceria|confeitaria|sushi|temaki)\b/.test(text)) {
      return 'Alimentação';
    }
    if (/supermercado|atacadao|assai|carrefour|pao\s*de\s*acucar|extra\s|sams\s*club|zaffari|guanabara|mundial|bistek|hiper|hortifruti|sacolao|minimercado|mini\s*mercado|mercadinho|oxxo|oba\s*hortifruti/.test(text)) {
      return 'Supermercado';
    }
    if (/posto|combustivel|gasolina|etanol|ipiranga|shell|petrobras|br\s*mania|abastece/.test(text)) {
      return 'Combustível';
    }
    if (/\b(uber|99app|99pop|99\s*taxi|cabify|indrive|estacionamento|estapar|pedagio|sem\s*parar|veloe|conectcar|metro|bilhete\s*unico|azul\s*linhas|gol\s*linhas|latam)\b/.test(text)) {
      return /azul\s*linhas|gol\s*linhas|latam/.test(text) ? 'Viagem' : 'Transporte';
    }
    if (/netflix|spotify|amazon\s*prime|prime\s*video|disney|hbo|max\.com|globoplay|youtube|apple\.com|icloud|google\s*one|chatgpt|openai|claude|anthropic|microsoft\s*365|adobe|canva|assinatura|meli\+|meli\s*mais/.test(text)) {
      return 'Assinaturas';
    }
    if (/farmacia|drogaria|droga\s*raia|drogasil|pacheco|pague\s*menos|panvel|ultrafarma|medico|clinica|hospital|unimed|amil|sulamerica|dentista|laboratorio|fleury|exame|academia|smartfit|wellhub|gympass|totalpass/.test(text)) {
      return 'Saúde';
    }
    if (/petz|cobasi|petlove|veterinari|pet\s*shop/.test(text)) {
      return 'Pets';
    }
    if (/airbnb|booking\.com|decolar|hotel|pousada|hoteis\.com|localiza|movida|unidas|smiles|latam\s*air|azul\s*viagens/.test(text)) {
      return 'Viagem';
    }
    if (/cinema|cinemark|kinoplex|uci\s|ingresso|sympla|eventim|steam|playstation|xbox|nintendo|bar\s|boteco|show\s/.test(text)) {
      return 'Lazer';
    }
    if (/escola|faculdade|universidade|curso|udemy|alura|coursera|hotmart|kiwify|livraria|saraiva|amazon\s*kindle/.test(text)) {
      return 'Educação';
    }
    if (/\b(energia|enel|cpfl|cemig|light|copel|agua|sabesp|internet|vivo|claro|tim|fibra|celular|telefonia|comgas)\b/.test(text)) {
      return 'Contas Fixas';
    }
    if (/salao|barbearia|boticario|natura|sephora|beleza|cosmetic|perfumaria|estetica/.test(text)) {
      return 'Cuidados Pessoais';
    }
    if (/amazon|mercado\s*livre|mercadolivre|mercadopago\*|shopee|shein|magalu|magazine|americanas|casas\s*bahia|kabum|pichau|aliexpress|renner|riachuelo|c&a|zara|nike|adidas|decathlon|centauro|leroy\s*merlin|kalunga|fast\s*shop/.test(text)) {
      return 'Compras';
    }

    if (rawCatNorm && PLUGGY_CARD_CAT_MAP[rawCatNorm]) {
      return PLUGGY_CARD_CAT_MAP[rawCatNorm];
    }
    if (rawCatNorm) {
      const keys = Object.keys(PLUGGY_CARD_CAT_MAP);
      for (let i = 0; i < keys.length; i++) {
        if (rawCatNorm.indexOf(keys[i]) !== -1) return PLUGGY_CARD_CAT_MAP[keys[i]];
      }
    }
    if (rawCatClean && CARD_CATEGORIES.indexOf(rawCatClean) !== -1) {
      return rawCatClean;
    }
    return 'Outros';
  }

  function extractInstallmentInfo(tx, extraParcelStr) {
    const meta = tx && tx.creditCardMetadata && typeof tx.creditCardMetadata === 'object'
      ? tx.creditCardMetadata
      : null;
    if (meta) {
      const tot = parseInt(meta.totalInstallments, 10) || 0;
      const cur = parseInt(meta.installmentNumber, 10) || 1;
      if (tot >= 2 && tot <= 60) {
        return { parcelaAtual: Math.min(tot, Math.max(1, cur)), parcelaTotal: tot };
      }
    }
    const candidates = [extraParcelStr, tx && (tx.description || tx.descriptionRaw || tx.desc || tx.title)].filter(Boolean);
    for (let i = 0; i < candidates.length; i++) {
      const s = String(candidates[i] || '');
      const m = s.match(/(?:parc(?:ela)?\.?\s*)?\b(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\b(?!\s*\/\s*\d{2,4})/i);
      if (m) {
        const cur = parseInt(m[1], 10);
        const tot = parseInt(m[2], 10);
        if (cur >= 1 && tot >= 2 && cur <= tot && tot <= 60) {
          return { parcelaAtual: cur, parcelaTotal: tot };
        }
      }
    }
    return { parcelaAtual: 1, parcelaTotal: 1 };
  }

  function detectCardPurchasesPositive(rawTxs, fallbackRatio) {
    const payRow = (rawTxs || []).find(function (t) { return t && isCardPaymentDesc(t.desc) && Math.abs(Number(t.amount) || 0) >= 0.005; });
    if (payRow) {
      return Number(payRow.amount) < 0;
    }
    return fallbackRatio >= 0.5;
  }

  function isCardPaymentDesc(desc) {
    const t = stripAccents(decodeHtmlEntities(desc || '')).toLowerCase();
    return /\b(?:pag(?:amento|to|\.)?|pgto\.?)\s+(?:recebido|da\s+fatura|de\s+fatura|fatura|efetuado|em\s*dia|do\s+cartao|cartao|realizado|em\s*conta)|fatura\s*paga|credit\s*card\s*payment|payment\s*received|obrigado\s*pelo\s*pagamento/.test(t);
  }

  function isRejectedCardTxStatus(rawStatus) {
    const st = stripAccents(decodeHtmlEntities(rawStatus || '')).toLowerCase();
    if (!st || st === 'posted' || st === 'pending' || st === 'pendente' || st === 'approved' || st === 'aprovado' || st === 'completed') {
      return false;
    }
    return /(recusad|cancelad|reject|cancel|falh|fail|negad|denied|expirad|expired|estornad|refund|devolvid|charged.?back|rejeitad|nao\s*aprovad|unpaid|void)/.test(st);
  }

  function isGenericConnectorName(name) {
    const norm = stripAccents(decodeHtmlEntities(name || ''))
      .replace(/\s*\(sandbox\)\s*/ig, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
    if (!norm) return true;
    return /^(meu\s*pluggy|pluggy|pluggy\s*passport|pluggy\s*sandbox|open\s*finance(?:\s*brasil)?|conta\s*pluggy|conta\s*open\s*finance|extrato\s*bancario|instituicao|banco|cartao(?:\s*de\s*credito)?|credit\s*card)$/.test(norm);
  }

  function extractLast4Digits(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    return digits.length >= 4 ? digits.slice(-4) : '';
  }

  function maskCardLast4Safe() {
    return '';
  }

  function titleCaseShortWord(s) {
    return String(s || '')
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)
      .map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); })
      .join(' ');
  }

  function formatFriendlyCardName(rawName, acctMask, customAlias) {
    const aliasStr = typeof customAlias === 'string'
      ? customAlias
      : (customAlias && typeof customAlias === 'object' ? (customAlias.name || '') : '');
    const cleanAlias = sanitizeCardLabelDigits(aliasStr).slice(0, 40).trim();
    if (cleanAlias) {
      const aliasBrand = resolveCardBrand(cleanAlias);
      if (aliasBrand !== 'default' && CARD_BRAND_MAP[aliasBrand]) {
        return CARD_BRAND_MAP[aliasBrand].prefix;
      }
      return cleanAlias;
    }

    const cleaned = sanitizeCardLabelDigits(rawName)
      .replace(/\s*\(sandbox\)\s*/ig, '')
      .replace(/cart[aã]o\s*(de\s*)?cr[eé]dito/ig, '')
      .replace(/credit\s*card/ig, '')
      .replace(/\s+/g, ' ')
      .trim();

    const brand = resolveCardBrand(cleaned);
    let base = '';
    if (brand !== 'default' && CARD_BRAND_MAP[brand]) {
      base = CARD_BRAND_MAP[brand].prefix;
    } else if (!cleaned || isGenericConnectorName(cleaned)) {
      base = 'Cartão';
    } else {
      const lowClean = stripAccents(cleaned).toLowerCase();
      if (/^(gold|platinum|plat|black|infinite|signature|standard|classic|internacional|nacional|visa|mastercard|master|elo|amex|nanquim|grafite|plus|basic|virtual|multiplo)$/.test(lowClean)) {
        base = 'Cartão ' + titleCaseShortWord(cleaned);
      } else {
        let trimmed = cleaned
          .replace(/\b(mastercard|visa|elo|amex|american\s*express|hipercard|multiplo|m[uú]ltiplo|platinum|plat\.?|gold|black|infinite|signature|internacional|nacional|classic|standard|cr[eé]dito|credito)\b/ig, '')
          .replace(/\s+/g, ' ')
          .trim();
        if (!trimmed) trimmed = cleaned;
        if (trimmed === trimmed.toUpperCase() && trimmed.length > 3) {
          trimmed = titleCaseShortWord(trimmed);
        }
        base = trimmed.slice(0, 26).trim() || 'Cartão';
      }
    }

    return base.slice(0, 40);
  }

  function resolveAccountOwnBrand(acc) {
    if (!acc || typeof acc !== 'object') return 'default';
    const fields = [acc.bankName, acc.bank, acc.institution, acc.marketingName, acc.name];
    for (let i = 0; i < fields.length; i++) {
      const val = decodeHtmlEntities(fields[i] || '').trim();
      if (!val || isGenericConnectorName(val)) continue;
      const br = resolveCardBrand(val);
      if (br !== 'default') return br;
    }
    return 'default';
  }

  function deriveItemInstitution(accountsList, connectorName) {
    const connClean = decodeHtmlEntities(connectorName || '').trim();
    if (connClean && !isGenericConnectorName(connClean)) {
      const connBrand = resolveCardBrand(connClean);
      if (connBrand !== 'default' && CARD_BRAND_MAP[connBrand]) {
        return { brand: connBrand, bank: CARD_BRAND_MAP[connBrand].bank };
      }
    }

    const list = Array.isArray(accountsList) ? accountsList : [];
    // 1º passo: priorizar contas BANK (conta corrente/pagamento carrega o nome oficial do banco!)
    for (let i = 0; i < list.length; i++) {
      const acc = list[i];
      if (!acc || typeof acc !== 'object' || isCreditAccount(acc)) continue;
      const br = resolveAccountOwnBrand(acc);
      if (br !== 'default' && CARD_BRAND_MAP[br]) {
        return { brand: br, bank: CARD_BRAND_MAP[br].bank };
      }
    }

    // 2º passo: se todas as contas CREDIT com emissor reconhecível concordarem em uma única instituição
    const creditBrands = new Set();
    for (let j = 0; j < list.length; j++) {
      const acc = list[j];
      if (!acc || typeof acc !== 'object' || !isCreditAccount(acc)) continue;
      const br = resolveAccountOwnBrand(acc);
      if (br !== 'default') creditBrands.add(br);
    }
    if (creditBrands.size === 1) {
      const onlyBr = Array.from(creditBrands)[0];
      if (CARD_BRAND_MAP[onlyBr]) {
        return { brand: onlyBr, bank: CARD_BRAND_MAP[onlyBr].bank };
      }
    }

    // 3º passo: fallback para connectorName não genérico ou nome não genérico de conta BANK
    if (connClean && !isGenericConnectorName(connClean)) {
      return { brand: 'default', bank: sanitizeCardLabelDigits(connClean).slice(0, 42) };
    }
    for (let k = 0; k < list.length; k++) {
      const acc = list[k];
      if (!acc || typeof acc !== 'object' || isCreditAccount(acc)) continue;
      const fields = [acc.bankName, acc.bank, acc.institution, acc.marketingName, acc.name];
      for (let f = 0; f < fields.length; f++) {
        const val = sanitizeCardLabelDigits(fields[f] || '');
        if (val && !isGenericConnectorName(val)) {
          return { brand: 'default', bank: val.slice(0, 42) };
        }
      }
    }
    return { brand: 'default', bank: '' };
  }

  function resolveEffectiveCardIssuer(acc, connectorName) {
    const candidates = [];
    if (connectorName && !isGenericConnectorName(connectorName)) {
      candidates.push(connectorName);
    }
    if (acc && typeof acc === 'object') {
      candidates.push(acc.bankName, acc.bank, acc.institution, acc.marketingName, acc.name);
    }
    if (connectorName) candidates.push(connectorName);

    for (let i = 0; i < candidates.length; i++) {
      const c = decodeHtmlEntities(candidates[i] || '').trim();
      if (c && !isGenericConnectorName(c)) return c;
    }
    for (let j = 0; j < candidates.length; j++) {
      const c2 = decodeHtmlEntities(candidates[j] || '').trim();
      if (c2) return c2;
    }
    return 'Cartão';
  }

  function resolveEffectiveBankName(acc, connectorName, fallbackLabel) {
    const candidates = [];
    if (connectorName && !isGenericConnectorName(connectorName)) {
      candidates.push(connectorName);
    }
    if (acc && typeof acc === 'object') {
      candidates.push(acc.bankName, acc.bank, acc.institution, acc.marketingName, acc.name);
    }
    for (let i = 0; i < candidates.length; i++) {
      const c = sanitizeCardLabelDigits(candidates[i] || '');
      if (c && !isGenericConnectorName(c)) {
        const br = resolveCardBrand(c);
        if (br !== 'default' && CARD_BRAND_MAP[br]) return CARD_BRAND_MAP[br].bank;
        return c.slice(0, 42);
      }
    }
    if (connectorName && !isGenericConnectorName(connectorName)) {
      return sanitizeCardLabelDigits(connectorName).slice(0, 42);
    }
    return fallbackLabel || 'Conta Open Finance';
  }

  function computeCreditCardId(acc, connectorName, source) {
    const src = sanitizeIdPart(source || 'pluggy').toLowerCase() || 'pluggy';
    if (acc && acc.id) {
      return 'cc_' + hashStr(String(acc.id)).slice(0, 14);
    }
    const rawIssuer = resolveEffectiveCardIssuer(acc, connectorName);
    const last4 = extractLast4Digits(acc && acc.number);
    return 'cc_' + hashStr(rawIssuer + '|' + last4 + '|' + src).slice(0, 14);
  }

  function getCardAliasEntry(cardId) {
    if (!cardId || !ofState || !ofState.cardAliases || typeof ofState.cardAliases !== 'object') return null;
    const entry = ofState.cardAliases[cardId];
    if (!entry) return null;
    if (typeof entry === 'string') {
      const cleanStr = sanitizeCardLabelDigits(entry);
      return cleanStr ? { name: cleanStr, brand: resolveCardBrand(cleanStr), bank: '' } : null;
    }
    if (typeof entry === 'object') {
      const cleanName = sanitizeCardLabelDigits(entry.name || '');
      const cleanBank = sanitizeCardLabelDigits(entry.bank || '');
      const br = (entry.brand && CARD_BRAND_MAP[entry.brand]) ? entry.brand : resolveCardBrand(cleanName + ' ' + cleanBank);
      return {
        name: cleanName,
        brand: br,
        bank: cleanBank
      };
    }
    return null;
  }

  function buildFriendlyCardName(acc, connectorName, customAlias) {
    const rawIssuer = resolveEffectiveCardIssuer(acc, connectorName);
    return formatFriendlyCardName(rawIssuer, '', customAlias);
  }

  function normalizePluggyCreditCard(acc, connectorName, source, txCount) {
    if (!acc || typeof acc !== 'object') return null;
    const creditData = (acc.creditData && typeof acc.creditData === 'object') ? acc.creditData : {};
    const src = sanitizeIdPart(source || 'pluggy').toLowerCase() || 'pluggy';
    const id = computeCreditCardId(acc, connectorName, src);
    let alias = getCardAliasEntry(id);

    const rawIssuer = resolveEffectiveCardIssuer(acc, connectorName);
    const apiBrand = resolveCardBrand(rawIssuer);

    // Se alias salvo conflitar com emissor confirmado pela API, descarta o alias obsoleto
    if (alias) {
      const aliasBrand = (alias.brand && CARD_BRAND_MAP[alias.brand])
        ? alias.brand
        : resolveCardBrand((alias.name || '') + ' ' + (alias.bank || ''));
      if (apiBrand !== 'default' && aliasBrand !== 'default' && aliasBrand !== apiBrand) {
        alias = null;
        if (ofState && ofState.cardAliases && ofState.cardAliases[id]) {
          delete ofState.cardAliases[id];
          saveOfState();
        }
      }
    }

    const cardName = formatFriendlyCardName(rawIssuer, '', alias ? alias.name : '');
    const detectedBrand = resolveCardBrand(cardName + ' ' + rawIssuer);
    const brand = (alias && alias.brand && CARD_BRAND_MAP[alias.brand]) ? alias.brand : detectedBrand;

    let bank = '';
    if (alias && alias.bank) {
      bank = sanitizeCardLabelDigits(alias.bank).slice(0, 42);
    } else if (brand !== 'default' && CARD_BRAND_MAP[brand]) {
      bank = CARD_BRAND_MAP[brand].bank;
    } else if (!isGenericConnectorName(rawIssuer)) {
      const cleanedBank = formatFriendlyCardName(rawIssuer, '', '').slice(0, 42);
      bank = cleanedBank || sanitizeCardLabelDigits(rawIssuer).slice(0, 42);
    } else {
      bank = 'Cartão de Crédito';
    }

    const balNum = parseFlexibleNumber(acc.balance);
    const currentBill = balNum !== null ? round2(Math.abs(balNum)) : 0;
    const creditLimit = parseFlexibleNumber(creditData.creditLimit != null ? creditData.creditLimit : acc.creditLimit);
    const availableCreditLimit = parseFlexibleNumber(
      creditData.availableCreditLimit != null ? creditData.availableCreditLimit : acc.availableCreditLimit
    );
    const balanceCloseDate = parseFlexibleDate(creditData.balanceCloseDate || acc.balanceCloseDate) || '';
    const balanceDueDate = parseFlexibleDate(creditData.balanceDueDate || acc.balanceDueDate) || '';
    const level = decodeHtmlEntities(creditData.level || creditData.brand || acc.level || '').slice(0, 28);
    const cycleEntry = (ofState && ofState.cardCycles && brand && ofState.cardCycles[brand]) ? ofState.cardCycles[brand] : null;
    const apiClosingDay = extractDayFromIso(balanceCloseDate);
    const apiDueDay = extractDayFromIso(balanceDueDate);
    const closingDay = (cycleEntry && cycleEntry.manualClosing && sanitizeCycleDay(cycleEntry.closingDay))
      ? sanitizeCycleDay(cycleEntry.closingDay)
      : (apiClosingDay || (cycleEntry ? sanitizeCycleDay(cycleEntry.closingDay) : null));
    const dueDay = (cycleEntry && cycleEntry.manualDue && sanitizeCycleDay(cycleEntry.dueDay))
      ? sanitizeCycleDay(cycleEntry.dueDay)
      : (apiDueDay || (cycleEntry ? sanitizeCycleDay(cycleEntry.dueDay) : null));

    return {
      id: id,
      source: src,
      name: cardName,
      cardName: cardName,
      bank: bank,
      brand: brand,
      level: level,
      acctMask: '',
      currentBill: currentBill,
      creditLimit: creditLimit !== null ? round2(Math.max(0, creditLimit)) : null,
      availableCreditLimit: availableCreditLimit !== null ? round2(Math.max(0, availableCreditLimit)) : null,
      balanceCloseDate: balanceCloseDate,
      balanceDueDate: balanceDueDate,
      apiClosingDay: apiClosingDay,
      apiDueDay: apiDueDay,
      closingDay: closingDay,
      dueDay: dueDay,
      bills: [],
      billsUpdatedAt: '',
      txCount: Math.max(0, parseInt(txCount, 10) || 0),
      updatedAt: new Date().toISOString()
    };
  }

  // ===== NORMALIZADORES: INVESTIMENTOS & EMPRÉSTIMOS (PLUGGY / OPEN FINANCE) =====
  function sanitizeInvestmentCode(code) {
    const s = String(code == null ? '' : code).trim().toUpperCase();
    if (!s) return '';
    if (/^[A-Z]{4}\d{1,2}[A-Z]?$/.test(s)) return s;
    return '';
  }

  function mapInvestmentTypeLabel(rawType, rawSubtype) {
    const t = String(rawType || '').trim().toUpperCase();
    const st = String(rawSubtype || '').trim().toUpperCase();
    if (t === 'FIXED_INCOME' || /FIXED_INCOME|CDB|RDB|LCI|LCA|TREASURY|TESOURO|CRI|CRA|DEBENTURE/.test(st)) return 'Renda Fixa';
    if (t === 'ETF' || st === 'ETF') return 'ETF';
    if (t === 'COE' || st === 'COE') return 'COE';
    if (t === 'SECURITY' || t === 'PENSION' || t === 'PRIVATE_PENSION' || /RETIREMENT|PENSION|VGBL|PGBL/.test(st)) return 'Previdência';
    if (t === 'MUTUAL_FUND' || /FUND|FUNDO|MULTIMERCADO|DI_FUND/.test(st)) return 'Fundo';
    if (t === 'EQUITY' || /STOCK|BDR|REAL_ESTATE_FUND|FII|EQUITY/.test(st)) return 'Renda Variável';
    return 'Outro';
  }

  function normalizePluggyInvestment(inv, fallbackInstitution, source) {
    if (!inv || typeof inv !== 'object') return null;
    const statusUp = String(inv.status || 'ACTIVE').trim().toUpperCase();
    if (statusUp === 'TOTAL_WITHDRAWAL' || statusUp === 'CANCELLED' || statusUp === 'CANCELED' || statusUp === 'CLOSED') {
      return null;
    }

    const balCandidate = inv.balance !== undefined && inv.balance !== null
      ? inv.balance
      : (inv.value !== undefined && inv.value !== null ? inv.value : inv.amount);
    const balance = parseFlexibleNumber(balCandidate);
    if (balance === null || balance <= 0.005) return null;

    const typeRaw = String(inv.type || '').trim().toUpperCase();
    const subtypeRaw = String(inv.subtype || '').trim().toUpperCase();
    const typeLabel = mapInvestmentTypeLabel(typeRaw, subtypeRaw);
    const institution = decodeHtmlEntities(
      (inv.institution && typeof inv.institution === 'object' ? inv.institution.name : '') ||
      inv.issuer ||
      fallbackInstitution ||
      'Instituição'
    ).slice(0, 42);
    const name = decodeHtmlEntities(inv.name || inv.subtype || typeLabel || 'Investimento').slice(0, 64);
    const code = sanitizeInvestmentCode(inv.code);
    const acctMask = maskAccountNumber(inv.number);

    const src = sanitizeIdPart(source || 'pluggy').toLowerCase() || 'pluggy';
    const rawKey = inv.id
      ? String(inv.id)
      : (institution + '|' + name + '|' + typeRaw + '|' + acctMask);
    const h = hashStr(rawKey).slice(0, 14);
    const id = 'inv_' + h;
    const caixinhaId = 'cx_of_inv_' + h;

    const amountOriginal = parseFlexibleNumber(
      inv.amountOriginal !== undefined && inv.amountOriginal !== null ? inv.amountOriginal : inv.amount
    );
    const amountProfit = parseFlexibleNumber(inv.amountProfit);
    const rate = isNumericValue(inv.rate) ? round2(inv.rate) : null;
    const rateType = decodeHtmlEntities(inv.rateType || '').slice(0, 20);
    const dueDate = parseFlexibleDate(inv.dueDate) || '';
    const refDate = parseFlexibleDate(inv.date || inv.valueDate) || getTodayStr();

    return {
      id: id,
      caixinhaId: caixinhaId,
      source: src,
      institution: institution,
      name: name,
      type: typeRaw || 'OTHER',
      typeLabel: typeLabel,
      subtype: decodeHtmlEntities(inv.subtype || '').slice(0, 32),
      code: code,
      acctMask: acctMask,
      balance: round2(balance),
      amountOriginal: amountOriginal !== null ? round2(amountOriginal) : null,
      amountProfit: amountProfit !== null ? round2(amountProfit) : null,
      rate: rate,
      rateType: rateType,
      dueDate: dueDate,
      date: refDate,
      updatedAt: new Date().toISOString()
    };
  }

  function calcMedian(nums) {
    const arr = (Array.isArray(nums) ? nums : []).filter(function (v) { return isFinite(v); }).slice().sort(function (a, b) { return a - b; });
    if (!arr.length) return 0;
    const mid = Math.floor(arr.length / 2);
    return arr.length % 2 === 1 ? round2(arr[mid]) : round2((arr[mid - 1] + arr[mid]) / 2);
  }

  function parseLoanBalloonPayments(loan, todayStr) {
    const today = todayStr || getTodayStr();
    const instObj = (loan && loan.installments && typeof loan.installments === 'object') ? loan.installments : {};
    const rawBalloons = Array.isArray(instObj.balloonPayments)
      ? instObj.balloonPayments
      : (Array.isArray(loan && loan.balloonPayments) ? loan.balloonPayments : []);
    const allFuture = rawBalloons
      .map(function (bp) {
        if (!bp || typeof bp !== 'object') return null;
        const due = parseFlexibleDate(bp.dueDate);
        const amtRaw = (bp.amount && typeof bp.amount === 'object')
          ? (bp.amount.value !== undefined && bp.amount.value !== null ? bp.amount.value : bp.amount.amount)
          : bp.amount;
        const amtParsed = parseFlexibleNumber(amtRaw);
        const amt = amtParsed !== null ? Math.abs(amtParsed) : null;
        if (!due || due < today || amt === null || amt <= 0.005) return null;
        return { dueDate: due, amount: round2(amt) };
      })
      .filter(Boolean)
      .sort(function (a, b) { return a.dueDate < b.dueDate ? -1 : (a.dueDate > b.dueDate ? 1 : 0); });
    const futureSum = round2(allFuture.reduce(function (acc, b) { return acc + b.amount; }, 0));
    return {
      list: allFuture.slice(0, 12),
      futureSum: futureSum
    };
  }

  function convertContractRemainingToMonthly(rawNum, typeContractRemaining) {
    const n = parseRawFloat(rawNum);
    if (n === null || !isFinite(n) || n < 0) return null;
    if (n === 0) return 0;
    const unit = stripAccents(String(typeContractRemaining || '')).trim().toUpperCase();
    if (unit === 'YEAR' || unit === 'YEARS' || unit === 'ANO' || unit === 'ANOS') {
      return Math.max(1, Math.round(n * 12));
    }
    if (unit === 'DAY' || unit === 'DAYS' || unit === 'DIA' || unit === 'DIAS') {
      return Math.max(1, Math.round(n / 30));
    }
    if (unit === 'WEEK' || unit === 'WEEKS' || unit === 'SEMANA' || unit === 'SEMANAS') {
      return Math.max(1, Math.round(n / 4.33));
    }
    return Math.max(0, Math.round(n));
  }

  function resolveLoanRemainingInstallments(loan) {
    const instObj = (loan && loan.installments && typeof loan.installments === 'object') ? loan.installments : {};
    let totalInstallments = Math.max(0, parseInt(
      instObj.totalNumberOfInstallments != null ? instObj.totalNumberOfInstallments : (loan && loan.totalInstallments),
      10
    ) || 0);
    const hasPaid = isNumericValue(instObj.paidInstallments) || isNumericValue(loan && loan.paidInstallments);
    const paidInstallments = Math.max(0, parseInt(
      instObj.paidInstallments != null ? instObj.paidInstallments : (loan && loan.paidInstallments),
      10
    ) || 0);
    const pastDueInstallments = Math.max(0, parseInt(
      instObj.pastDueInstallments != null ? instObj.pastDueInstallments : (loan && loan.pastDueInstallments),
      10
    ) || 0);

    // NUNCA usar instObj.dueInstallments como divisor de parcelas restantes nem em hasExplicitRemaining!
    const hasContractRemaining = isNumericValue(instObj.contractRemainingNumber);
    const hasLoanRemaining = isNumericValue(loan && loan.remainingInstallments);
    const hasTotalAndPaid = totalInstallments > 0 && hasPaid;
    const hasExplicitRemaining = hasTotalAndPaid || hasContractRemaining || hasLoanRemaining;

    let remainingInstallments = null;
    if (hasTotalAndPaid) {
      remainingInstallments = Math.max(0, totalInstallments - paidInstallments);
    } else if (hasContractRemaining) {
      remainingInstallments = convertContractRemainingToMonthly(
        instObj.contractRemainingNumber,
        instObj.typeContractRemaining || (loan && loan.typeContractRemaining)
      );
    } else if (hasLoanRemaining) {
      remainingInstallments = Math.max(0, parseInt(loan.remainingInstallments, 10) || 0);
    } else if (totalInstallments > 0) {
      remainingInstallments = Math.max(0, totalInstallments - paidInstallments);
    }

    remainingInstallments = Math.max(0, remainingInstallments != null && isFinite(remainingInstallments) ? remainingInstallments : 0);
    if (totalInstallments === 0 && (paidInstallments > 0 || remainingInstallments > 0)) {
      totalInstallments = paidInstallments + remainingInstallments;
    }

    return {
      totalInstallments: totalInstallments,
      paidInstallments: paidInstallments,
      pastDueInstallments: pastDueInstallments,
      remainingInstallments: remainingInstallments,
      hasExplicitRemaining: hasExplicitRemaining
    };
  }

  function extractLoanEffectiveMonthlyRate(loan) {
    if (!loan || !Array.isArray(loan.interestRates) || !loan.interestRates.length) return null;
    for (let i = 0; i < loan.interestRates.length; i++) {
      const ir = loan.interestRates[i];
      if (!ir || typeof ir !== 'object') continue;
      const rawRate = parseRawFloat(ir.preFixedRate != null ? ir.preFixedRate : ir.rate);
      if (rawRate === null || rawRate <= 0) continue;
      const period = stripAccents(String(ir.ratePeriodicity || ir.periodicity || ir.calculation || '')).trim().toUpperCase();
      const isMonthlyPeriod = /^(AM|MONTH|MONTHLY|MENSAL|MENSALMENTE)$/.test(period);
      // Alinhado à heurística de CET: em taxas anuais, decimais < 2 (ex.: 1.45 = 145% a.a.) não são divididos por 100
      const rateDec = isMonthlyPeriod
        ? (rawRate > 1 ? (rawRate / 100) : rawRate)
        : (rawRate >= 2 ? (rawRate / 100) : rawRate);
      let rMonthly = null;
      if (isMonthlyPeriod) {
        rMonthly = rateDec;
      } else {
        rMonthly = Math.pow(1 + rateDec, 1 / 12) - 1;
      }
      if (isFinite(rMonthly) && rMonthly > 0.0001 && rMonthly < 0.25) {
        return rMonthly;
      }
    }
    return null;
  }

  function extractCleanLoanReleases(loan) {
    const payObj = (loan && loan.payments && typeof loan.payments === 'object') ? loan.payments : {};
    const releases = Array.isArray(payObj.releases) ? payObj.releases : [];
    if (!releases.length) return [];

    const seenPaymentIds = new Set();
    const seenCompositeKeys = new Set();
    const cleaned = [];

    releases.forEach(function (rel) {
      if (!rel || typeof rel !== 'object') return;
      // Regra estrita: descartar qualquer release com isOverParcelPayment === true (NUNCA usar como fallback!)
      if (rel.isOverParcelPayment === true || String(rel.isOverParcelPayment || '').trim().toLowerCase() === 'true') {
        return;
      }
      const amtParsed = parseFlexibleNumber(rel.paidAmount != null ? rel.paidAmount : rel.amount);
      const paidAmt = amtParsed !== null ? round2(Math.abs(amtParsed)) : null;
      if (paidAmt === null || paidAmt <= 0.005) return;

      const paidDate = parseFlexibleDate(rel.paidDate || rel.date) || '';
      const instId = String(rel.installmentId != null ? rel.installmentId : '').trim();
      const payId = String(rel.paymentId != null ? rel.paymentId : '').trim();

      if (payId) {
        if (seenPaymentIds.has(payId)) return;
        seenPaymentIds.add(payId);
      }
      const compKey = instId + '|' + paidDate + '|' + paidAmt.toFixed(2) + '|0';
      if (seenCompositeKeys.has(compKey)) return;
      seenCompositeKeys.add(compKey);

      let extraOver = 0;
      const op = (rel.overParcel && typeof rel.overParcel === 'object') ? rel.overParcel : null;
      if (op) {
        if (Array.isArray(op.fees)) {
          op.fees.forEach(function (f) {
            if (!f || typeof f !== 'object') return;
            const fv = parseFlexibleNumber(f.feeAmount != null ? f.feeAmount : (f.amount != null ? f.amount : f.value));
            if (fv !== null && Math.abs(fv) > 0.005) extraOver = round2(extraOver + Math.abs(fv));
          });
        }
        if (Array.isArray(op.charges)) {
          op.charges.forEach(function (ch) {
            if (!ch || typeof ch !== 'object') return;
            const cv = parseFlexibleNumber(ch.chargeAmount != null ? ch.chargeAmount : (ch.amount != null ? ch.amount : ch.value));
            if (cv !== null && Math.abs(cv) > 0.005) extraOver = round2(extraOver + Math.abs(cv));
          });
        }
      }

      const cleanAmt = round2(paidAmt - extraOver);
      if (cleanAmt <= 0.005) return;

      cleaned.push({
        installmentId: instId,
        paidDate: paidDate,
        amount: cleanAmt,
        rawPaid: paidAmt
      });
    });

    if (!cleaned.length) return [];

    // Agrupar por installmentId quando presente
    const byInstId = new Map();
    const ungrouped = [];
    cleaned.forEach(function (item) {
      if (item.installmentId) {
        if (!byInstId.has(item.installmentId)) byInstId.set(item.installmentId, []);
        byInstId.get(item.installmentId).push(item);
      } else {
        ungrouped.push({ paidDate: item.paidDate, amount: item.amount });
      }
    });

    const singleVals = ungrouped.map(function (u) { return u.amount; });
    byInstId.forEach(function (entries) {
      if (entries.length === 1) singleVals.push(entries[0].amount);
    });
    const refMedian = singleVals.length >= 1 ? calcMedian(singleVals) : null;

    const consolidated = ungrouped.slice();
    byInstId.forEach(function (entries) {
      if (entries.length === 1) {
        consolidated.push({ paidDate: entries[0].paidDate, amount: entries[0].amount });
        return;
      }
      // Remover entradas com mesmo valor e mesma data que possam ter sobrevivido com payId diferente
      const uniq = [];
      const seenAmtDate = new Set();
      entries.forEach(function (e) {
        const k = e.paidDate + '|' + e.amount.toFixed(2);
        if (!seenAmtDate.has(k)) {
          seenAmtDate.add(k);
          uniq.push(e);
        }
      });
      if (uniq.length === 1) {
        consolidated.push({ paidDate: uniq[0].paidDate, amount: uniq[0].amount });
        return;
      }
      const latestDate = uniq.map(function (e) { return e.paidDate; }).sort().reverse()[0] || '';
      const sumAmt = round2(uniq.reduce(function (acc, e) { return acc + e.amount; }, 0));
      const maxEntry = uniq.reduce(function (best, e) { return e.amount > best.amount ? e : best; }, uniq[0]);

      if (refMedian !== null && refMedian > 0.005) {
        if (sumAmt <= refMedian * 1.5 && Math.abs(sumAmt - refMedian) < Math.abs(maxEntry.amount - refMedian)) {
          consolidated.push({ paidDate: latestDate, amount: sumAmt });
        } else {
          // Escolher o componente regular mais próximo da mediana de referência (evita somar duplicata/encargo)
          const closest = uniq.reduce(function (best, e) {
            return Math.abs(e.amount - refMedian) < Math.abs(best.amount - refMedian) ? e : best;
          }, uniq[0]);
          consolidated.push({ paidDate: latestDate, amount: closest.amount });
        }
      } else {
        // Sem referência externa: se parecem duas entradas duplicadas de valor quase igual (<= 15%), mantém a mais recente
        const sortedByDate = uniq.slice().sort(function (a, b) { return a.paidDate > b.paidDate ? -1 : (a.paidDate < b.paidDate ? 1 : 0); });
        if (sortedByDate.length === 2) {
          const mx = Math.max(sortedByDate[0].amount, sortedByDate[1].amount);
          const diffRatio = mx > 0 ? Math.abs(sortedByDate[0].amount - sortedByDate[1].amount) / mx : 0;
          if (diffRatio <= 0.15) {
            consolidated.push({ paidDate: latestDate, amount: sortedByDate[0].amount });
            return;
          }
        }
        consolidated.push({ paidDate: latestDate, amount: sumAmt });
      }
    });

    consolidated.sort(function (a, b) {
      if (a.paidDate !== b.paidDate) return a.paidDate > b.paidDate ? -1 : 1;
      return 0;
    });

    return consolidated;
  }

  function resolveLoanInstallmentAmount(loan, manualOverride) {
    const cleanParcels = extractCleanLoanReleases(loan);
    const lastReleaseDate = cleanParcels.length ? cleanParcels[0].paidDate : '';

    // Prioridade 1 — Override manual
    const ovParsed = parseFlexibleNumber(manualOverride);
    if (ovParsed !== null && ovParsed > 0.005) {
      return {
        amount: round2(Math.abs(ovParsed)),
        source: 'manual',
        sourceLabel: 'Manual',
        lastReleaseDate: lastReleaseDate
      };
    }

    const amortType = stripAccents(String((loan && loan.amortizationScheduled) || '')).trim().toUpperCase();

    // Prioridade 2 — payments.releases[] limpos
    if (cleanParcels.length > 0) {
      let pool = cleanParcels;
      if (cleanParcels.length >= 3) {
        const medAll = calcMedian(cleanParcels.map(function (p) { return p.amount; }));
        if (medAll > 0.005) {
          const nonOutliers = cleanParcels.filter(function (p) {
            return p.amount <= medAll * 1.35 && p.amount >= medAll * 0.5;
          });
          if (nonOutliers.length > 0) pool = nonOutliers;
        }
      }
      let chosenAmt = 0;
      if (amortType === 'SAC') {
        chosenAmt = round2(pool[0].amount);
      } else {
        const recent6 = pool.slice(0, 6);
        chosenAmt = calcMedian(recent6.map(function (p) { return p.amount; }));
      }
      if (chosenAmt > 0.005) {
        return {
          amount: chosenAmt,
          source: 'releases',
          sourceLabel: 'Real / releases',
          lastReleaseDate: lastReleaseDate
        };
      }
    }

    // Prioridade 3 — Fallback estimado (~ Estimado)
    const today = getTodayStr();
    const remInfo = resolveLoanRemainingInstallments(loan);
    const payObj = (loan && loan.payments && typeof loan.payments === 'object') ? loan.payments : {};
    const rawOutBal = payObj.contractOutstandingBalance != null
      ? payObj.contractOutstandingBalance
      : (loan && loan.outstandingBalance != null ? loan.outstandingBalance : (loan && loan.balance));
    const parsedOutBal = parseFlexibleNumber(rawOutBal);
    const outstandingBalance = round2(parsedOutBal !== null ? Math.abs(parsedOutBal) : 0);
    const parsedContractAmt = parseFlexibleNumber(loan && loan.contractAmount);
    const contractAmount = round2(parsedContractAmt !== null ? Math.abs(parsedContractAmt) : 0);
    const balloons = parseLoanBalloonPayments(loan, today);

    const principalBase = round2(Math.max(0, outstandingBalance - balloons.futureSum));
    let estAmt = 0;

    if (principalBase > 0.005 && remInfo.remainingInstallments > 0) {
      const rMonthly = extractLoanEffectiveMonthlyRate(loan);
      if (rMonthly !== null) {
        if (amortType === 'SAC') {
          estAmt = round2((principalBase / remInfo.remainingInstallments) + (principalBase * rMonthly));
        } else {
          const factor = Math.pow(1 + rMonthly, remInfo.remainingInstallments);
          const denom = factor - 1;
          estAmt = denom > 0 ? round2(principalBase * ((rMonthly * factor) / denom)) : round2(principalBase / remInfo.remainingInstallments);
        }
      } else {
        estAmt = round2(principalBase / remInfo.remainingInstallments);
      }
    } else if (contractAmount > 0.005 && remInfo.totalInstallments > 0) {
      estAmt = round2(contractAmount / remInfo.totalInstallments);
    }

    return {
      amount: round2(estAmt),
      source: 'estimated',
      sourceLabel: '~ Estimado',
      lastReleaseDate: lastReleaseDate
    };
  }

  function normalizePluggyLoan(loan, fallbackInstitution, source) {
    if (!loan || typeof loan !== 'object') return null;

    if (isSettledLoanStatus(loan.status || loan.contractStatus)) {
      return null;
    }

    const today = getTodayStr();
    const instObj = (loan.installments && typeof loan.installments === 'object') ? loan.installments : {};
    const payObj = (loan.payments && typeof loan.payments === 'object') ? loan.payments : {};

    const remInfo = resolveLoanRemainingInstallments(loan);
    const totalInstallments = remInfo.totalInstallments;
    const paidInstallments = remInfo.paidInstallments;
    const pastDueInstallments = remInfo.pastDueInstallments;
    const remainingInstallments = remInfo.remainingInstallments;
    const hasExplicitRemaining = remInfo.hasExplicitRemaining;

    const rawOutBal = payObj.contractOutstandingBalance != null
      ? payObj.contractOutstandingBalance
      : (loan.outstandingBalance != null ? loan.outstandingBalance : loan.balance);
    const parsedOutBal = parseFlexibleNumber(rawOutBal);
    const outstandingBalance = round2(parsedOutBal !== null ? Math.abs(parsedOutBal) : 0);

    // Ignorar empréstimos já quitados / encerrados (qualquer critério definitivo)
    if (parsedOutBal !== null && outstandingBalance <= 0.005) {
      return null;
    }
    if (totalInstallments > 0 && paidInstallments >= totalInstallments) {
      return null;
    }
    if (hasExplicitRemaining && remainingInstallments === 0 && pastDueInstallments === 0) {
      return null;
    }
    if (outstandingBalance <= 0.005 && remainingInstallments === 0) {
      return null;
    }

    const parsedContractAmt = parseFlexibleNumber(loan.contractAmount);
    const contractAmount = round2(parsedContractAmt !== null ? Math.abs(parsedContractAmt) : 0);

    // Identificação determinística antes de resolver parcela (permite aplicar manualInstallmentOverride salvo)
    const institution = decodeHtmlEntities(
      (loan.institution && typeof loan.institution === 'object' ? loan.institution.name : '') ||
      fallbackInstitution ||
      'Instituição'
    ).slice(0, 42);
    const name = decodeHtmlEntities(loan.productName || loan.type || 'Empréstimo').slice(0, 64);
    const contractMask = maskAccountNumber(loan.contractNumber);

    const src = sanitizeIdPart(source || 'pluggy').toLowerCase() || 'pluggy';
    const rawKey = loan.id
      ? String(loan.id)
      : (institution + '|' + name + '|' + (loan.contractDate || '') + '|' + contractMask);
    const h = hashStr(rawKey).slice(0, 14);
    const id = 'loan_' + h;
    const ruleId = 'of_loan_' + h;

    // Parcelas balão futuras (parseadas ANTES do cálculo de parcela)
    const parsedBalloons = parseLoanBalloonPayments(loan, today);
    const balloonPayments = parsedBalloons.list;

    // Calcular parcela automática e aplicar override manual se existir
    const autoInst = resolveLoanInstallmentAmount(loan, null);
    const savedOverride = (ofState && ofState.loanOverrides && ofState.loanOverrides[id])
      ? ofState.loanOverrides[id].installmentAmount
      : null;
    const resolvedInst = savedOverride ? resolveLoanInstallmentAmount(loan, savedOverride) : autoInst;
    const installmentAmount = resolvedInst.amount;
    const lastReleaseDate = resolvedInst.lastReleaseDate || autoInst.lastReleaseDate || '';

    // Próximo vencimento: sempre válido e >= hoje (cálculo O(1) preservando dia âncora 30/31)
    let nextDueDate = parseFlexibleDate(loan.nextDueDate || instObj.nextDueDate);
    if (!nextDueDate && lastReleaseDate) {
      nextDueDate = addMonthsIso(lastReleaseDate, 1);
    }
    if (!nextDueDate) {
      const firstDue = parseFlexibleDate(loan.firstInstalmentDueDate || instObj.firstInstalmentDueDate);
      if (firstDue) nextDueDate = firstDue;
    }
    if (!nextDueDate) {
      const matDue = parseFlexibleDate(loan.dueDate);
      if (matDue) {
        const dayPart = parseInt(matDue.slice(8, 10), 10) || parseInt(today.slice(8, 10), 10) || 1;
        const tParts = today.split('-').map(Number);
        const maxD = new Date(tParts[0], tParts[1], 0).getDate();
        nextDueDate = tParts[0] + '-' + String(tParts[1]).padStart(2, '0') + '-' + String(Math.min(dayPart, maxD)).padStart(2, '0');
      }
    }
    if (!nextDueDate) {
      nextDueDate = addMonthsIso(today, 1);
    }
    if ((remainingInstallments > 0 || outstandingBalance > 0.005) && nextDueDate < today) {
      const anchorDueDate = nextDueDate;
      const aParts = anchorDueDate.split('-').map(Number);
      const tParts = today.split('-').map(Number);
      let monthsOffset = (tParts[0] - aParts[0]) * 12 + (tParts[1] - aParts[1]);
      if (monthsOffset < 0) monthsOffset = 0;
      let candidate = addMonthsIso(anchorDueDate, monthsOffset);
      if (candidate < today) {
        candidate = addMonthsIso(anchorDueDate, monthsOffset + 1);
      }
      nextDueDate = candidate;
    }

    // CET anual (sem round2 intermediário: 0.285 -> 28.5%)
    const rawCetVal = loan.CET !== undefined && loan.CET !== null ? loan.CET
      : (loan.cet !== undefined && loan.cet !== null ? loan.cet : loan.cetAnnual);
    const rawCet = parseRawFloat(rawCetVal);
    let cetAnnual = null;
    if (rawCet !== null && rawCet > 0) {
      cetAnnual = rawCet < 2 ? round2(rawCet * 100) : round2(rawCet);
    }

    return {
      id: id,
      ruleId: ruleId,
      source: src,
      institution: institution,
      name: name,
      type: decodeHtmlEntities(loan.type || '').slice(0, 32),
      amortizationScheduled: decodeHtmlEntities(loan.amortizationScheduled || '').slice(0, 32),
      contractMask: contractMask,
      contractAmount: contractAmount,
      outstandingBalance: outstandingBalance,
      installmentAmount: round2(installmentAmount),
      installmentSource: resolvedInst.source,
      installmentSourceLabel: resolvedInst.sourceLabel,
      autoInstallmentAmount: round2(autoInst.amount),
      autoInstallmentSource: autoInst.source,
      autoInstallmentSourceLabel: autoInst.sourceLabel,
      totalInstallments: totalInstallments,
      paidInstallments: paidInstallments,
      remainingInstallments: remainingInstallments,
      pastDueInstallments: pastDueInstallments,
      nextDueDate: nextDueDate,
      dueDate: parseFlexibleDate(loan.dueDate) || '',
      cetAnnual: cetAnnual,
      balloonPayments: balloonPayments,
      updatedAt: new Date().toISOString()
    };
  }

  // ===== PARSER 1: OFX / QFX (SGML-SAFE) =====
  function extractOfxTag(block, tagName) {
    const re = new RegExp('<' + tagName + '>[ \\t]*([^<\\r\\n]+)', 'i');
    const m = String(block || '').match(re);
    return m ? decodeHtmlEntities(m[1]) : '';
  }

  function parseOfx(text, fileName) {
    const cleanText = String(text || '').replace(/^\uFEFF/, '');
    const org = extractOfxTag(cleanText, 'ORG');
    const acctBlockMatch = cleanText.match(/<(?:BANKACCTFROM|CCACCTFROM)>([\s\S]*?)(?:<\/(?:BANKACCTFROM|CCACCTFROM)>|<BANKTRANLIST>|<LEDGERBAL>|$)/i);
    const acctBlock = acctBlockMatch ? acctBlockMatch[1] : '';
    const bankId = extractOfxTag(acctBlock, 'BANKID') || extractOfxTag(cleanText, 'BANKID');
    const acctId = extractOfxTag(acctBlock, 'ACCTID') || extractOfxTag(cleanText, 'ACCTID');
    const acctTypeRaw = extractOfxTag(acctBlock, 'ACCTTYPE') || extractOfxTag(cleanText, 'ACCTTYPE');
    const acctTypeNorm = stripAccents(acctTypeRaw).trim().toUpperCase();
    const isCredit =
      /<CCACCTFROM>|<CCSTMTRS>|<CREDITCARDMSGSRSV1>/i.test(cleanText) ||
      /CREDIT|CARD|CARTAO/.test(acctTypeNorm) ||
      acctTypeNorm === 'CC' ||
      isCreditFileName(fileName);

    const bank = resolveBankName(bankId, org, fileName);
    const acctMask = maskAccountNumber(acctId);
    const acctName = isCredit ? 'Cartão de Crédito' : (acctTypeRaw && /SAV/i.test(acctTypeRaw) ? 'Poupança' : 'Conta Corrente');

    let balance = null;
    let balanceDate = '';
    const ledgerMatch = cleanText.match(/<LEDGERBAL>([\s\S]*?)(?:<\/LEDGERBAL>|<AVAILBAL>|<\/STMTRS>|<\/CCSTMTRS>|<\/OFX>|$)/i);
    const availMatch = cleanText.match(/<AVAILBAL>([\s\S]*?)(?:<\/AVAILBAL>|<\/STMTRS>|<\/CCSTMTRS>|<\/OFX>|$)/i);
    const balCandidates = [ledgerMatch && ledgerMatch[1], availMatch && availMatch[1]].filter(Boolean);
    for (let bi = 0; bi < balCandidates.length; bi++) {
      const balAmt = parseFlexibleNumber(extractOfxTag(balCandidates[bi], 'BALAMT'));
      if (balAmt !== null) {
        balance = balAmt;
        const dtAsOf = parseFlexibleDate(extractOfxTag(balCandidates[bi], 'DTASOF'));
        if (dtAsOf) balanceDate = dtAsOf;
        break;
      }
    }

    const txRegex = /<STMTTRN>([\s\S]*?)(?:<\/STMTTRN>|(?=<STMTTRN>)|(?=<\/BANKTRANLIST>)|(?=<LEDGERBAL>)|(?=<AVAILBAL>)|(?=<\/STMTRS>)|(?=<\/CCSTMTRS>)|(?=<\/OFX>)|$)/gi;
    const rawTxs = [];
    let match;
    while ((match = txRegex.exec(cleanText)) !== null) {
      const blk = match[1];
      const dtPosted = parseFlexibleDate(extractOfxTag(blk, 'DTPOSTED'));
      const trnAmt = parseFlexibleNumber(extractOfxTag(blk, 'TRNAMT'));
      if (!dtPosted || trnAmt === null || Math.abs(trnAmt) < 0.005) continue;

      const trnType = extractOfxTag(blk, 'TRNTYPE');
      const fitId = extractOfxTag(blk, 'FITID');
      const name = extractOfxTag(blk, 'NAME');
      const memo = extractOfxTag(blk, 'MEMO');

      let desc = '';
      if (name && memo) {
        const nLow = name.toLowerCase();
        const mLow = memo.toLowerCase();
        if (mLow.includes(nLow)) desc = memo;
        else if (nLow.includes(mLow)) desc = name;
        else desc = name + ' — ' + memo;
      } else {
        desc = name || memo || trnType || 'Lançamento OFX';
      }

      rawTxs.push({
        date: dtPosted,
        amount: trnAmt,
        desc: desc.slice(0, 140),
        externalId: fitId,
        rawCategory: trnType && !/^(DEBIT|CREDIT|OTHER)$/i.test(trnType) ? trnType : '',
        bank: bank
      });
    }

    const accId = 'acc_ofx_' + sanitizeIdPart(bankId || bank).slice(0, 12) + '_' + hashStr((bankId || bank) + '|' + (acctId || acctName)).slice(0, 8);
    const account = {
      id: accId,
      source: 'ofx',
      bank: bank,
      name: acctName,
      acctMask: acctMask,
      type: isCredit ? 'CREDIT' : 'CHECKING',
      balance: isCredit ? null : balance,
      balanceDate: balanceDate || getTodayStr(),
      txCount: rawTxs.length,
      updatedAt: new Date().toISOString()
    };

    const positiveRatio = rawTxs.length
      ? rawTxs.filter(function (t) { return t.amount > 0; }).length / rawTxs.length
      : 0;
    const suggestInvert = Boolean(isCredit && positiveRatio >= 0.6);

    if (isCredit) {
      if (isPortoBrand(bank) || isPortoBrand(fileName) || isPortoBrand(org)) {
        return {
          source: 'ofx',
          label: 'Porto Bank — Cartão (Manual)',
          accounts: [],
          creditCards: [],
          transactions: [],
          cardTransactions: [],
          investments: [],
          loans: [],
          realBalance: null,
          suggestInvert: false,
          isCreditFile: true,
          portoCardBlocked: true,
          ignoredCreditCount: 0,
          ignoredCardPaymentCount: 0,
          ignoredCardRefundCount: 0
        };
      }
      const cardName = buildFriendlyCardName({ bank: bank, number: acctId, name: acctName }, bank);
      const purchasesPositive = detectCardPurchasesPositive(rawTxs, positiveRatio);
      const cardTransactions = [];
      let ignoredCardPaymentCount = 0;
      let ignoredCardRefundCount = 0;

      rawTxs.forEach(function (tx) {
        const isPurchase = purchasesPositive ? tx.amount > 0 : tx.amount < 0;
        if (!isPurchase) {
          if (isCardPaymentDesc(tx.desc)) ignoredCardPaymentCount++;
          else ignoredCardRefundCount++;
          return;
        }
        const inst = extractInstallmentInfo(tx);
        cardTransactions.push({
          date: tx.date,
          amount: round2(Math.abs(tx.amount)),
          desc: tx.desc,
          externalId: tx.externalId,
          rawCategory: tx.rawCategory,
          categoria: classifyCardTxCategory(tx.desc, tx.rawCategory),
          cardName: cardName,
          bank: bank,
          parcelaAtual: inst.parcelaAtual,
          parcelaTotal: inst.parcelaTotal,
          isPending: false
        });
      });

      const ccCard = normalizePluggyCreditCard({
        id: accId,
        bank: bank,
        name: acctName,
        number: acctId,
        balance: balance != null ? Math.abs(balance) : round2(cardTransactions.reduce(function (s, t) { return s + t.amount; }, 0))
      }, bank, 'ofx', cardTransactions.length);

      return {
        source: 'ofx',
        label: bank + ' — Cartão (OFX)',
        accounts: [],
        creditCards: ccCard ? [ccCard] : [],
        transactions: [],
        cardTransactions: cardTransactions,
        investments: [],
        loans: [],
        realBalance: null,
        suggestInvert: false,
        isCreditFile: true,
        ignoredCreditCount: 0,
        ignoredCardPaymentCount: ignoredCardPaymentCount,
        ignoredCardRefundCount: ignoredCardRefundCount
      };
    }

    return {
      source: 'ofx',
      label: bank + ' (OFX)',
      accounts: [account],
      creditCards: [],
      transactions: rawTxs,
      cardTransactions: [],
      investments: [],
      loans: [],
      realBalance: balance,
      suggestInvert: suggestInvert,
      isCreditFile: false,
      ignoredCreditCount: 0,
      ignoredCardPaymentCount: 0,
      ignoredCardRefundCount: 0
    };
  }

  // ===== PARSER 2: CSV MULTI-BANCO BR =====
  function parseCsvLine(line, sep) {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === sep && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  function detectCsvDelimiter(lines) {
    const candidates = [';', ',', '\t'];
    const sample = lines.slice(0, 30);
    let bestSep = ';';
    let bestScore = -1;

    candidates.forEach(function (sep) {
      let score = 0;
      const counts = {};
      sample.forEach(function (ln) {
        const cols = parseCsvLine(ln, sep);
        if (cols.length >= 2) {
          counts[cols.length] = (counts[cols.length] || 0) + 1;
          if (mapCsvHeaders(cols).ok) {
            score += 50;
          }
        }
      });
      let maxConsistent = 0;
      Object.keys(counts).forEach(function (k) {
        const n = Number(k);
        const c = counts[k];
        if (n >= 2 && c * Math.min(n, 6) > maxConsistent) {
          maxConsistent = c * Math.min(n, 6);
        }
      });
      score += maxConsistent;
      if (score > bestScore) {
        bestScore = score;
        bestSep = sep;
      }
    });

    return bestSep;
  }

  function normHeader(h) {
    return stripAccents(decodeHtmlEntities(h)).toLowerCase().replace(/[^a-z0-9$()%/ ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function mapCsvHeaders(cols) {
    const nh = cols.map(normHeader);
    let dateIdx = -1;
    let valIdx = -1;
    let creditIdx = -1;
    let debitIdx = -1;
    let balanceIdx = -1;
    let idIdx = -1;
    let catIdx = -1;
    let parcelIdx = -1;
    let cardIdx = -1;
    let statusIdx = -1;
    const descIdxs = [];

    nh.forEach(function (h, i) {
      if (!h) return;
      if (dateIdx < 0 && (/^(data|date|dt)\b/.test(h) || /data\s*(de\s*|da\s*|do\s*)?(compra|lancamento|movimento|transacao|pagamento|liberacao)/.test(h) || /(release|transaction|payment|operation)\s*date/.test(h))) {
        dateIdx = i;
        return;
      }
      if (statusIdx < 0 && /^(status|situacao|estado|transaction\s*status|payment\s*status)$/.test(h)) {
        statusIdx = i;
        return;
      }
      if (creditIdx < 0 && !/cartao/.test(h) && /^(valor\s*)?(credito|credit|entradas?|receitas?)(\s*\(?r\$\)?)?$/.test(h)) {
        creditIdx = i;
        return;
      }
      if (debitIdx < 0 && !/cartao/.test(h) && /^(valor\s*)?(debito|debit|saidas?|despesas?)(\s*\(?r\$\)?)?$/.test(h)) {
        debitIdx = i;
        return;
      }
      if (balanceIdx < 0 && (/^(saldo|balance)\b/.test(h) || /partial\s*balance/.test(h))) {
        balanceIdx = i;
        return;
      }
      if (/^(valor|amount|liquido|quantia|vlr)\b/.test(h) || /valor\s*(em\s*)?(\(r\$\)|r\$|rs)/.test(h) || /(transaction\s*net\s*amount|net\s*amount|gross\s*amount)/.test(h)) {
        const isUsd = /us\$|usd|dolar|cotacao/.test(h);
        const isBrl = /r\$|brl|\(em\s*r\$\)/.test(h);
        if (!isUsd && (valIdx < 0 || isBrl)) {
          valIdx = i;
        }
        return;
      }
      if (idIdx < 0 && /^(identificador|id|fitid|documento|docto|dcto|doc|nsu|codigo|autenticacao|reference\s*id|operation\s*id|transaction\s*id)$/.test(h)) {
        idIdx = i;
        return;
      }
      if (catIdx < 0 && /^(categoria|category)$/.test(h)) {
        catIdx = i;
        return;
      }
      if (parcelIdx < 0 && /^(parcela|parcelas|installment)/.test(h)) {
        parcelIdx = i;
        return;
      }
      if (cardIdx < 0 && /(final\s*do\s*cartao|cartao)/.test(h)) {
        cardIdx = i;
        return;
      }
      if (/(descricao|historico|title|titulo|estabelecimento|lancamento|memo|nome|detalhe|favorecido|identificacao|transaction\s*type|tipo\s*de\s*transacao|motivo|operacao)/.test(h)) {
        descIdxs.push(i);
      }
    });

    const hasAmount = valIdx >= 0 || (creditIdx >= 0 || debitIdx >= 0);
    const hasCore = dateIdx >= 0 && hasAmount;
    const isCardInvoice =
      (nh.includes('date') && nh.includes('title') && nh.includes('amount')) ||
      nh.some(function (h) { return /data\s*(de|da)\s*compra/.test(h); }) ||
      parcelIdx >= 0 ||
      cardIdx >= 0 ||
      nh.some(function (h) { return /estabelecimento/.test(h); });

    return {
      ok: hasCore,
      dateIdx: dateIdx,
      valIdx: valIdx,
      creditIdx: creditIdx,
      debitIdx: debitIdx,
      balanceIdx: balanceIdx,
      idIdx: idIdx,
      catIdx: catIdx,
      parcelIdx: parcelIdx,
      cardIdx: cardIdx,
      statusIdx: statusIdx,
      descIdxs: descIdxs,
      isCardInvoice: isCardInvoice,
      headers: nh
    };
  }

  function isIgnoredTxStatus(rawStatus) {
    const st = stripAccents(decodeHtmlEntities(rawStatus || '')).toLowerCase();
    if (!st) return false;
    return /(recusad|cancelad|reject|cancel|falh|fail|negad|denied|expirad|expired|estornad|refund|devolvid|charged.?back|rejeitad|pendent|pending|in_process|em\s*analise|nao\s*aprovad|unpaid|void)/.test(st);
  }

  function parseCsv(text, fileName) {
    const rawLines = String(text || '')
      .replace(/^\uFEFF/, '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .map(function (l) { return l.trim(); })
      .filter(Boolean);

    if (rawLines.length < 2) {
      throw new Error('Arquivo CSV vazio ou sem transações identificáveis.');
    }

    const sep = detectCsvDelimiter(rawLines);
    let headerRowIdx = -1;
    let map = null;
    let metaBalance = null;
    let metaAccount = '';
    let metaIsCredit = false;

    for (let i = 0; i < Math.min(rawLines.length, 30); i++) {
      const cols = parseCsvLine(rawLines[i], sep);
      const candidate = mapCsvHeaders(cols);
      if (candidate.ok) {
        headerRowIdx = i;
        map = candidate;
        break;
      }
      const preLineNorm = stripAccents(rawLines[i]).toLowerCase();
      if (/\b(fatura|limite|final\s*do\s*cartao|cartao\s*de\s*credito)\b/.test(preLineNorm)) {
        metaIsCredit = true;
      }
      // Captura metadados comuns no topo (ex.: Banco Inter, Bradesco, Caixa)
      const firstNorm = normHeader(cols[0] || '');
      if (cols.length >= 2) {
        if (/^saldo\b/.test(firstNorm)) {
          const bVal = parseFlexibleNumber(cols[1]);
          if (bVal !== null) metaBalance = bVal;
        } else if (/^conta\b/.test(firstNorm) && cols[1]) {
          metaAccount = decodeHtmlEntities(cols[1]);
        }
      }
    }

    if (headerRowIdx < 0 || !map) {
      throw new Error('Cabeçalho CSV não reconhecido. Certifique-se de que há colunas de Data e Valor (ou Crédito/Débito).');
    }

    const bank = resolveBankName('', '', fileName);
    const rawTxs = [];
    let latestBalance = metaBalance;
    let latestBalanceDate = '';
    const rowBalances = [];

    for (let i = headerRowIdx + 1; i < rawLines.length; i++) {
      const cols = parseCsvLine(rawLines[i], sep);
      if (cols.length < 2) continue;

      if (map.statusIdx >= 0 && isIgnoredTxStatus(cols[map.statusIdx])) {
        continue;
      }

      const dateIso = parseFlexibleDate(cols[map.dateIdx]);
      const descParts = map.descIdxs
        .map(function (idx) { return decodeHtmlEntities(cols[idx] || ''); })
        .filter(Boolean);
      let desc = descParts.filter(function (v, idx, arr) {
        return arr.findIndex(function (x) { return x.toLowerCase() === v.toLowerCase(); }) === idx;
      }).join(' — ');

      if (!desc) {
        // fallback: pick first non-date, non-numeric descriptive column
        for (let c = 0; c < cols.length; c++) {
          if (c === map.dateIdx || c === map.valIdx || c === map.creditIdx || c === map.debitIdx || c === map.balanceIdx || c === map.idIdx || c === map.statusIdx) continue;
          const v = decodeHtmlEntities(cols[c] || '');
          if (v && parseFlexibleNumber(v) === null) { desc = v; break; }
        }
      }

      let rawParcelStr = '';
      if (map.parcelIdx >= 0) {
        const parc = decodeHtmlEntities(cols[map.parcelIdx] || '');
        rawParcelStr = parc;
        if (parc && !/^unica$|^única$|^1\/1$|^-$|^0$/i.test(parc)) {
          desc = (desc || 'Compra') + ' (' + parc + ')';
        }
      }
      const rawCardCell = map.cardIdx >= 0 ? decodeHtmlEntities(cols[map.cardIdx] || '') : '';

      // Captura saldo da linha mesmo em linhas de resumo ("SALDO DO DIA")
      if (map.balanceIdx >= 0 && cols[map.balanceIdx]) {
        const rowBal = parseFlexibleNumber(cols[map.balanceIdx]);
        if (rowBal !== null) {
          rowBalances.push({ date: dateIso || '', bal: rowBal });
        }
      }

      const normDesc = stripAccents(desc).toLowerCase();
      if (/^(saldo anterior|saldo do dia|saldo final|s a l d o|total geral|total)$/.test(normDesc)) {
        continue;
      }

      if (!dateIso) continue;

      let amount = null;
      if (map.valIdx >= 0 && cols[map.valIdx] !== undefined && String(cols[map.valIdx]).trim() !== '') {
        amount = parseFlexibleNumber(cols[map.valIdx]);
      } else if (map.creditIdx >= 0 || map.debitIdx >= 0) {
        const cred = map.creditIdx >= 0 ? parseFlexibleNumber(cols[map.creditIdx]) : null;
        const deb = map.debitIdx >= 0 ? parseFlexibleNumber(cols[map.debitIdx]) : null;
        if (cred !== null && Math.abs(cred) >= 0.005) {
          amount = Math.abs(cred);
        } else if (deb !== null && Math.abs(deb) >= 0.005) {
          amount = -Math.abs(deb);
        }
      }

      if (amount === null || Math.abs(amount) < 0.005) continue;

      rawTxs.push({
        date: dateIso,
        amount: amount,
        desc: (desc || 'Lançamento CSV').slice(0, 140),
        externalId: map.idIdx >= 0 ? decodeHtmlEntities(cols[map.idIdx] || '') : '',
        rawCategory: map.catIdx >= 0 ? decodeHtmlEntities(cols[map.catIdx] || '') : '',
        rawParcel: rawParcelStr,
        rawCard: rawCardCell,
        bank: bank
      });
    }

    if (metaBalance === null && rowBalances.length) {
      const dated = rowBalances.filter(function (x) { return Boolean(x.date); });
      if (dated.length) {
        const isDescOrder = dated[0].date > dated[dated.length - 1].date;
        dated.forEach(function (rb) {
          if (!latestBalanceDate || (isDescOrder ? rb.date > latestBalanceDate : rb.date >= latestBalanceDate)) {
            latestBalance = rb.bal;
            latestBalanceDate = rb.date;
          }
        });
      } else {
        latestBalance = rowBalances[rowBalances.length - 1].bal;
      }
    } else if (metaBalance !== null && rawTxs.length) {
      rawTxs.forEach(function (t) {
        if (!latestBalanceDate || t.date > latestBalanceDate) latestBalanceDate = t.date;
      });
    }

    if (!rawTxs.length) {
      throw new Error('Nenhuma transação válida encontrada neste CSV.');
    }

    const positiveRatio = rawTxs.filter(function (t) { return t.amount > 0; }).length / rawTxs.length;
    const isCard = Boolean(map.isCardInvoice || isCreditFileName(fileName) || metaIsCredit);
    const suggestInvert = Boolean(isCard && positiveRatio >= 0.65);
    const acctType = isCard ? 'CREDIT' : 'CHECKING';
    const acctName = isCard ? 'Fatura de Cartão' : 'Extrato CSV';
    const acctMask = metaAccount ? maskAccountNumber(metaAccount) : '';
    const accId = 'acc_csv_' + sanitizeIdPart(bank).slice(0, 12) + '_' + hashStr(bank + '|' + acctName + '|' + acctMask).slice(0, 8);

    const account = {
      id: accId,
      source: 'csv',
      bank: bank,
      name: acctName,
      acctMask: acctMask,
      type: acctType,
      balance: isCard ? null : latestBalance,
      balanceDate: latestBalanceDate || getTodayStr(),
      txCount: rawTxs.length,
      updatedAt: new Date().toISOString()
    };

    if (isCard) {
      if (isPortoBrand(bank) || isPortoBrand(fileName)) {
        return {
          source: 'csv',
          label: 'Porto Bank — Cartão (Manual)',
          accounts: [],
          creditCards: [],
          transactions: [],
          cardTransactions: [],
          investments: [],
          loans: [],
          realBalance: null,
          suggestInvert: false,
          isCreditFile: true,
          portoCardBlocked: true,
          ignoredCreditCount: 0,
          ignoredCardPaymentCount: 0,
          ignoredCardRefundCount: 0
        };
      }
      const firstCardCell = (rawTxs.find(function (t) { return t.rawCard; }) || {}).rawCard || metaAccount;
      const cardName = buildFriendlyCardName({ bank: bank, number: firstCardCell, name: acctName }, bank);
      const purchasesPositive = detectCardPurchasesPositive(rawTxs, positiveRatio);
      const cardTransactions = [];
      let ignoredCardPaymentCount = 0;
      let ignoredCardRefundCount = 0;

      rawTxs.forEach(function (tx) {
        const isPurchase = purchasesPositive ? tx.amount > 0 : tx.amount < 0;
        if (!isPurchase) {
          if (isCardPaymentDesc(tx.desc)) ignoredCardPaymentCount++;
          else ignoredCardRefundCount++;
          return;
        }
        const inst = extractInstallmentInfo(tx, tx.rawParcel);
        const txCardName = tx.rawCard
          ? buildFriendlyCardName({ bank: bank, number: tx.rawCard, name: acctName }, bank)
          : cardName;
        cardTransactions.push({
          date: tx.date,
          amount: round2(Math.abs(tx.amount)),
          desc: tx.desc,
          externalId: tx.externalId,
          rawCategory: tx.rawCategory,
          categoria: classifyCardTxCategory(tx.desc, tx.rawCategory),
          cardName: txCardName,
          bank: bank,
          parcelaAtual: inst.parcelaAtual,
          parcelaTotal: inst.parcelaTotal,
          isPending: false
        });
      });

      const ccCard = normalizePluggyCreditCard({
        id: accId,
        bank: bank,
        name: acctName,
        number: firstCardCell,
        balance: round2(cardTransactions.reduce(function (s, t) { return s + t.amount; }, 0))
      }, bank, 'csv', cardTransactions.length);

      return {
        source: 'csv',
        label: bank + ' (Fatura CSV)',
        accounts: [],
        creditCards: ccCard ? [ccCard] : [],
        transactions: [],
        cardTransactions: cardTransactions,
        investments: [],
        loans: [],
        realBalance: null,
        suggestInvert: false,
        isCreditFile: true,
        ignoredCreditCount: 0,
        ignoredCardPaymentCount: ignoredCardPaymentCount,
        ignoredCardRefundCount: ignoredCardRefundCount
      };
    }

    return {
      source: 'csv',
      label: bank + ' (CSV)',
      accounts: [account],
      creditCards: [],
      transactions: rawTxs,
      cardTransactions: [],
      investments: [],
      loans: [],
      realBalance: latestBalance,
      suggestInvert: suggestInvert,
      isCreditFile: false,
      ignoredCreditCount: 0,
      ignoredCardPaymentCount: 0,
      ignoredCardRefundCount: 0
    };
  }

  // ===== PARSER 3: JSON OPEN FINANCE / PLUGGY =====
  function parseJsonOpenFinance(text, fileName) {
    let parsed;
    try {
      parsed = JSON.parse(String(text || '').replace(/^\uFEFF/, ''));
    } catch (e) {
      throw new Error('Arquivo JSON inválido.');
    }

    let items = [];
    let rawAccounts = [];
    let rawInvestments = [];
    let rawLoans = [];
    let balance = null;
    let bank = resolveBankName('', '', fileName);
    let acctName = 'Open Finance JSON';
    let acctType = 'CHECKING';
    let acctMask = '';
    let isSingleCreditFile = false;

    if (Array.isArray(parsed)) {
      items = parsed;
    } else if (parsed && typeof parsed === 'object') {
      const rootData = (parsed.data && typeof parsed.data === 'object' && !Array.isArray(parsed.data)) ? parsed.data : null;

      if (Array.isArray(parsed.accounts)) rawAccounts = parsed.accounts;
      else if (rootData && Array.isArray(rootData.accounts)) rawAccounts = rootData.accounts;

      if (Array.isArray(parsed.investments)) rawInvestments = parsed.investments;
      else if (rootData && Array.isArray(rootData.investments)) rawInvestments = rootData.investments;

      if (Array.isArray(parsed.loans)) rawLoans = parsed.loans;
      else if (rootData && Array.isArray(rootData.loans)) rawLoans = rootData.loans;

      if (Array.isArray(parsed.transactions)) items = parsed.transactions;
      else if (rootData && Array.isArray(rootData.transactions)) items = rootData.transactions;
      else if (Array.isArray(parsed.results)) items = parsed.results;
      else if (Array.isArray(parsed.data)) items = parsed.data;

      if (parsed.account && typeof parsed.account === 'object') {
        if (parsed.account.name) acctName = decodeHtmlEntities(parsed.account.name).slice(0, 40);
        if (parsed.account.bankName || parsed.account.institution) {
          bank = decodeHtmlEntities(parsed.account.bankName || parsed.account.institution).slice(0, 40);
        }
        if (parsed.account.number) acctMask = maskAccountNumber(parsed.account.number);
        if (isCreditAccount(parsed.account)) {
          acctType = 'CREDIT';
          isSingleCreditFile = true;
        }
        const bNum = parseFlexibleNumber(parsed.account.balance);
        if (bNum !== null) balance = bNum;
      }
      if (balance === null && parsed.balance !== undefined) {
        const bNum = parseFlexibleNumber(parsed.balance);
        if (bNum !== null) balance = bNum;
      }
      if (parsed.bank) bank = decodeHtmlEntities(parsed.bank).slice(0, 40);
      else if (parsed.connector && parsed.connector.name) bank = decodeHtmlEntities(parsed.connector.name).slice(0, 40);
    }

    // Multi-recurso Pluggy: pré-passo para inferir instituição pelas contas irmãs (priorizando contas BANK)
    const itemInst = deriveItemInstitution(rawAccounts, bank);
    const itemEffectiveBank = itemInst.bank;
    const itemEffectiveBrand = itemInst.brand;

    // Multi-recurso Pluggy: separar contas BANK vs contas CREDIT (cartões nunca entram no saldo em conta)
    const allowCreditCards = ofState.importCreditCards !== false;
    let ignoredCreditCount = 0;
    const creditAccountIds = new Set();
    const portoCreditAccountIds = new Set();
    const creditCardsById = {};
    let parsedCreditCards = [];
    const accountsById = {};
    const parsedAccounts = [];
    let multiRealBal = 0;
    let hasMultiRealBal = false;

    if (rawAccounts.length) {
      rawAccounts.forEach(function (acc) {
        if (!acc || typeof acc !== 'object') return;
        if (isCreditAccount(acc)) {
          if (acc.id != null) creditAccountIds.add(String(acc.id));
          const accOwnBrand = resolveAccountOwnBrand(acc);
          const resolvedCardBrand = accOwnBrand !== 'default' ? accOwnBrand : itemEffectiveBrand;
          // Proteção estrita: Cartão Porto permanece manual e NUNCA é importado
          if (resolvedCardBrand === 'porto') {
            if (acc.id != null) portoCreditAccountIds.add(String(acc.id));
            return;
          }
          if (allowCreditCards) {
            const ccIssuer = (resolvedCardBrand !== 'default' && CARD_BRAND_MAP[resolvedCardBrand])
              ? CARD_BRAND_MAP[resolvedCardBrand].bank
              : (itemEffectiveBank || (!isGenericConnectorName(bank) ? bank : ''));
            const ccObj = normalizePluggyCreditCard(acc, ccIssuer, 'json', 0);
            if (ccObj && resolveCardBrand(ccObj.cardName + ' ' + ccObj.bank + ' ' + ccObj.brand) !== 'porto') {
              if (acc.id != null) creditCardsById[String(acc.id)] = ccObj;
              parsedCreditCards.push(ccObj);
            }
          } else {
            ignoredCreditCount++;
          }
          return;
        }
        if (!isAllowedBankAccount(acc)) {
          ignoredCreditCount++;
          return;
        }
        const accBank = resolveEffectiveBankName(acc, itemEffectiveBank || bank, 'Conta Open Finance');
        const accBal = parseFlexibleNumber(acc.balance);
        if (accBal !== null) {
          multiRealBal = round2(multiRealBal + accBal);
          hasMultiRealBal = true;
        }
        const aObj = {
          id: acc.id
            ? ('acc_pluggy_' + hashStr(String(acc.id)).slice(0, 16))
            : ('acc_json_' + sanitizeIdPart(accBank).slice(0, 12) + '_' + hashStr(accBank + '|' + (acc.number || acc.name || '')).slice(0, 8)),
          source: 'json',
          bank: accBank,
          name: decodeHtmlEntities(acc.subtype === 'SAVINGS_ACCOUNT' ? 'Poupança' : (acc.name || 'Conta Corrente')).slice(0, 32),
          acctMask: maskAccountNumber(acc.number),
          type: 'CHECKING',
          balance: accBal,
          balanceDate: getTodayStr(),
          txCount: 0,
          updatedAt: new Date().toISOString()
        };
        if (acc.id != null) accountsById[String(acc.id)] = aObj;
        parsedAccounts.push(aObj);
      });
    }

    const investments = rawInvestments
      .map(function (inv) { return normalizePluggyInvestment(inv, bank, 'json'); })
      .filter(Boolean);

    const loans = rawLoans
      .map(function (ln) { return normalizePluggyLoan(ln, bank, 'json'); })
      .filter(Boolean);

    const todayStr = getTodayStr();
    const rawTxs = [];
    const rawCardTxs = [];
    let filteredCreditTxCount = 0;
    let ignoredCardPaymentCount = 0;
    let ignoredCardRefundCount = 0;

    function isCreditJsonTx(tx) {
      if (tx.creditCardMetadata && typeof tx.creditCardMetadata === 'object') return true;
      const accTypeUp = stripAccents(String(tx.accountType || tx.account_type || '')).trim().toUpperCase();
      if (accTypeUp && /CREDIT|CREDITO|CARD|CARTAO/.test(accTypeUp)) return true;
      const pmUp = stripAccents(String(tx.paymentMethod || tx.payment_method || '')).trim().toUpperCase();
      if (pmUp && /CREDIT_?CARD|CARTAO|CREDITO/.test(pmUp)) return true;
      if (tx.account && typeof tx.account === 'object' && isCreditAccount(tx.account)) return true;
      return false;
    }

    // Detectar convenção de sinal para transações de cartão SEM campo type/creditDebitType explícito
    const untypedCardSample = [];
    items.forEach(function (tx) {
      if (!tx || typeof tx !== 'object') return;
      const txAccId = tx.accountId != null
        ? tx.accountId
        : (tx.account_id != null ? tx.account_id : (tx.account && tx.account.id != null ? tx.account.id : null));
      const isCardTx = isSingleCreditFile ||
        (txAccId != null && creditAccountIds.has(String(txAccId))) ||
        isCreditJsonTx(tx);
      if (!isCardTx) return;
      const cdType = String(tx.creditDebitType || tx.type || '').trim().toUpperCase();
      if (cdType === 'DEBIT' || cdType === 'DEBITO' || cdType === 'CREDIT' || cdType === 'CREDITO') return;
      const amtRaw = tx.amountInAccountCurrency !== undefined && tx.amountInAccountCurrency !== null
        ? tx.amountInAccountCurrency
        : (tx.brazilianAmount !== undefined && tx.brazilianAmount !== null ? tx.brazilianAmount : tx.amount);
      const amt = parseFlexibleNumber(amtRaw);
      if (amt !== null && Math.abs(amt) >= 0.005) {
        untypedCardSample.push({
          amount: amt,
          desc: decodeHtmlEntities(tx.description || tx.descriptionRaw || tx.transactionName || tx.descricao || tx.title || tx.name || '')
        });
      }
    });
    const untypedCardPosRatio = untypedCardSample.length
      ? untypedCardSample.filter(function (x) { return x.amount > 0; }).length / untypedCardSample.length
      : 1;
    const untypedCardPurchasesPositive = untypedCardSample.length
      ? detectCardPurchasesPositive(untypedCardSample, untypedCardPosRatio)
      : true;

    items.forEach(function (tx) {
      if (!tx || typeof tx !== 'object') return;
      const txAccId = tx.accountId != null
        ? tx.accountId
        : (tx.account_id != null ? tx.account_id : (tx.account && tx.account.id != null ? tx.account.id : null));
      const isCardTx = isSingleCreditFile ||
        (txAccId != null && creditAccountIds.has(String(txAccId))) ||
        isCreditJsonTx(tx);

      if (isCardTx) {
        if (txAccId != null && portoCreditAccountIds.has(String(txAccId))) {
          return;
        }
        if (!allowCreditCards) {
          filteredCreditTxCount++;
          return;
        }
        const dateRaw = tx.date || tx.transactionDate || tx.transactionDateTime || tx.data || tx.postedDate || tx.createdAt;
        const dateIso = parseFlexibleDate(dateRaw);
        if (!dateIso) return;
        const statusUp = String(tx.status || '').trim().toUpperCase();
        if (isRejectedCardTxStatus(statusUp)) return;
        const isPending = statusUp === 'PENDING';

        let amtRaw = tx.amountInAccountCurrency !== undefined && tx.amountInAccountCurrency !== null
          ? tx.amountInAccountCurrency
          : (tx.brazilianAmount !== undefined && tx.brazilianAmount !== null ? tx.brazilianAmount : tx.amount);
        if (amtRaw === undefined && tx.transactionAmount && typeof tx.transactionAmount === 'object') {
          amtRaw = tx.transactionAmount.amount;
        }
        if (amtRaw === undefined) amtRaw = tx.valor !== undefined ? tx.valor : tx.value;
        const amount = parseFlexibleNumber(amtRaw);
        if (amount === null || Math.abs(amount) < 0.005) return;

        const cdType = String(tx.creditDebitType || tx.type || '').trim().toUpperCase();
        const descRaw = tx.description || tx.descriptionRaw || tx.transactionName || tx.descricao || tx.title || tx.name || 'Compra Cartão';
        const descClean = decodeHtmlEntities(descRaw).slice(0, 140);

        let isCreditEntry = false;
        if (cdType === 'CREDIT' || cdType === 'CREDITO') {
          isCreditEntry = true;
        } else if (cdType === 'DEBIT' || cdType === 'DEBITO') {
          isCreditEntry = false;
        } else {
          isCreditEntry = untypedCardPurchasesPositive ? (amount < 0) : (amount > 0);
        }
        if (isCreditEntry) {
          if (isCardPaymentDesc(descClean)) ignoredCardPaymentCount++;
          else ignoredCardRefundCount++;
          return;
        }

        const linkedCard = txAccId != null ? creditCardsById[String(txAccId)] : null;
        const fallbackCardIssuer = itemEffectiveBank || bank;
        const txCardName = (linkedCard && linkedCard.cardName)
          ? linkedCard.cardName
          : buildFriendlyCardName(tx.account || { bank: fallbackCardIssuer, name: acctName }, fallbackCardIssuer);
        const txBank = (linkedCard && linkedCard.bank) ? linkedCard.bank : fallbackCardIssuer;
        // Proteção estrita: nunca importar compras do Cartão Porto
        if (resolveCardBrand(txCardName + ' ' + txBank) === 'porto' || (!linkedCard && itemEffectiveBrand === 'porto')) {
          return;
        }
        if (linkedCard) linkedCard.txCount++;
        const inst = extractInstallmentInfo(tx);
        const rawCat = decodeHtmlEntities(tx.category || tx.categoria || '').slice(0, 48);
        const ccm = (tx.creditCardMetadata && typeof tx.creditCardMetadata === 'object') ? tx.creditCardMetadata : {};
        const rawForecast = String(ccm.billForecastDate || '').trim();
        let billForecastDate = '';
        if (/^\d{4}-\d{2}$/.test(rawForecast)) {
          billForecastDate = rawForecast;
        } else {
          const parsedFc = parseFlexibleDate(rawForecast);
          if (parsedFc) billForecastDate = parsedFc.slice(0, 7);
        }
        const billPostDate = parseFlexibleDate(ccm.billPostDate) || '';
        const billId = String(ccm.billId || '').trim();

        rawCardTxs.push({
          date: dateIso,
          amount: round2(Math.abs(amount)),
          desc: descClean,
          externalId: String(tx.id || tx.transactionId || tx.fitid || '').trim(),
          rawCategory: rawCat,
          categoria: classifyCardTxCategory(descClean, rawCat),
          cardName: txCardName,
          bank: txBank,
          parcelaAtual: inst.parcelaAtual,
          parcelaTotal: inst.parcelaTotal,
          isPending: isPending,
          billId: billId,
          billForecastDate: billForecastDate,
          billPostDate: billPostDate
        });
        return;
      }

      const dateRaw = tx.date || tx.transactionDate || tx.transactionDateTime || tx.data || tx.postedDate || tx.createdAt;
      const dateIso = parseFlexibleDate(dateRaw);
      if (!dateIso) return;
      const statusUp = String(tx.status || '').trim().toUpperCase();
      const isFuturePending = statusUp === 'PENDING' && dateIso > todayStr;
      if (!isFuturePending && isIgnoredTxStatus(tx.status)) return;

      let amtRaw = tx.amountInAccountCurrency !== undefined && tx.amountInAccountCurrency !== null
        ? tx.amountInAccountCurrency
        : (tx.brazilianAmount !== undefined && tx.brazilianAmount !== null ? tx.brazilianAmount : tx.amount);
      if (amtRaw === undefined && tx.transactionAmount && typeof tx.transactionAmount === 'object') {
        amtRaw = tx.transactionAmount.amount;
      }
      if (amtRaw === undefined) amtRaw = tx.valor !== undefined ? tx.valor : tx.value;
      let amount = parseFlexibleNumber(amtRaw);
      if (amount === null || Math.abs(amount) < 0.005) return;

      const cdType = String(tx.creditDebitType || tx.type || '').trim().toUpperCase();
      if (cdType === 'DEBITO' || cdType === 'DEBIT') {
        amount = -Math.abs(amount);
      } else if (cdType === 'CREDITO' || cdType === 'CREDIT') {
        amount = Math.abs(amount);
      }

      const descRaw = tx.description || tx.descriptionRaw || tx.transactionName || tx.descricao || tx.title || tx.name || 'Transação Open Finance';
      const extId = tx.id || tx.transactionId || tx.fitid || '';
      const rawCat = tx.category || tx.categoria || '';
      const linkedAcc = txAccId != null ? accountsById[String(txAccId)] : null;
      if (linkedAcc) linkedAcc.txCount++;

      rawTxs.push({
        date: dateIso,
        amount: amount,
        desc: decodeHtmlEntities(descRaw).slice(0, 140),
        externalId: String(extId || '').trim(),
        rawCategory: decodeHtmlEntities(rawCat).slice(0, 32),
        bank: (linkedAcc && linkedAcc.bank) ? linkedAcc.bank : bank,
        isFuturePending: isFuturePending
      });
    });

    if (filteredCreditTxCount > 0 && ignoredCreditCount === 0) {
      ignoredCreditCount = 1;
    }

    if (rawAccounts.length > 0) {
      parsedCreditCards = parsedCreditCards.filter(function (cc) {
        return cc && ((Number(cc.txCount) || 0) > 0 || (Number(cc.currentBill) || 0) > 0.005);
      });
    }
    parsedCreditCards = consolidateCreditCardsList(parsedCreditCards);

    if (!parsedCreditCards.length && rawCardTxs.length && itemEffectiveBrand !== 'porto' && resolveCardBrand(bank) !== 'porto') {
      const autoBank = itemEffectiveBank || bank;
      const ccAuto = normalizePluggyCreditCard({
        id: 'json_cc_' + hashStr(autoBank + '|' + acctName).slice(0, 10),
        bank: autoBank,
        name: acctName,
        number: '',
        balance: balance != null ? Math.abs(balance) : round2(rawCardTxs.reduce(function (s, t) { return s + t.amount; }, 0))
      }, autoBank, 'json', rawCardTxs.length);
      if (ccAuto && resolveCardBrand(ccAuto.cardName + ' ' + ccAuto.bank + ' ' + ccAuto.brand) !== 'porto') {
        parsedCreditCards.push(ccAuto);
      }
    }

    if (!rawTxs.length && !rawCardTxs.length && !parsedCreditCards.length && !investments.length && !loans.length && ignoredCreditCount === 0 && filteredCreditTxCount === 0 && ignoredCardPaymentCount === 0 && ignoredCardRefundCount === 0 && portoCreditAccountIds.size === 0) {
      throw new Error('Nenhuma transação, cartão, investimento ou empréstimo válido encontrado no JSON.');
    }

    let finalAccounts = parsedAccounts;
    let finalRealBalance = hasMultiRealBal ? multiRealBal : (acctType === 'CREDIT' ? null : balance);

    if (!rawAccounts.length && rawTxs.length && acctType !== 'CREDIT') {
      const accId = 'acc_json_' + sanitizeIdPart(bank).slice(0, 12) + '_' + hashStr(bank + '|' + acctName).slice(0, 8);
      finalAccounts = [{
        id: accId,
        source: 'json',
        bank: bank,
        name: acctName,
        acctMask: acctMask,
        type: acctType,
        balance: balance,
        balanceDate: getTodayStr(),
        txCount: rawTxs.length,
        updatedAt: new Date().toISOString()
      }];
    }

    const allTxsWereCredit = (filteredCreditTxCount > 0 || rawCardTxs.length > 0) && rawTxs.length === 0;
    const isCreditFile = isSingleCreditFile ||
      (allTxsWereCredit && !investments.length && !loans.length && !finalAccounts.length) ||
      (rawAccounts.length > 0 && parsedAccounts.length === 0 && !investments.length && !loans.length);

    return {
      source: 'json',
      label: bank + ' (JSON Open Finance)',
      accounts: finalAccounts,
      creditCards: parsedCreditCards,
      transactions: rawTxs,
      cardTransactions: rawCardTxs,
      investments: investments,
      loans: loans,
      realBalance: finalRealBalance,
      suggestInvert: false,
      isCreditFile: isCreditFile,
      portoCardBlocked: portoCreditAccountIds.size > 0 || (isSingleCreditFile && (itemEffectiveBrand === 'porto' || isPortoBrand(bank))),
      ignoredCreditCount: ignoredCreditCount,
      ignoredCardPaymentCount: ignoredCardPaymentCount,
      ignoredCardRefundCount: ignoredCardRefundCount
    };
  }

  function parseUploadedText(text, fileName) {
    const trimmed = String(text || '').replace(/^\uFEFF/, '').trim();
    const ext = String(fileName || '').split('.').pop().toLowerCase();

    if (ext === 'ofx' || ext === 'qfx' || /<OFX>|OFXHEADER:|<STMTTRN>/i.test(trimmed.slice(0, 2000))) {
      return parseOfx(trimmed, fileName);
    }
    if (ext === 'json' || trimmed.startsWith('{') || trimmed.startsWith('[')) {
      return parseJsonOpenFinance(trimmed, fileName);
    }
    return parseCsv(trimmed, fileName);
  }

  // ===== TRANSFERÊNCIAS INTERNAS (pilar 'transfer') =====
  // Pix/TED entre as 4 contas próprias NÃO é receita nem despesa: impacto líquido R$ 0,00.
  const OWN_ACCOUNT_NAMES = ['Nubank', 'Itaú', 'Mercado Pago', 'Porto Bank'];
  const OWN_ACCOUNT_BRAND = { 'Nubank': 'nubank', 'Itaú': 'itau', 'Mercado Pago': 'mercadopago', 'Porto Bank': 'porto' };
  const TRANSFER_CATEGORY = 'Transferência Interna';

  function normalizeOwnAccountName(raw) {
    const b = bridge();
    if (b && typeof b.normalizeOwnAccountName === 'function') return b.normalizeOwnAccountName(raw);
    const br = resolveCardBrand(sanitizeCardLabelDigits(raw));
    return (br !== 'default' && CARD_BRAND_MAP[br]) ? CARD_BRAND_MAP[br].bank : '';
  }

  function isoDayOfWeek(iso) {
    const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return -1;
    return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay();
  }

  // Mesma data ou até 1 dia útil (sexta -> sábado/domingo/segunda; sábado -> domingo/segunda)
  function isWithinOneBusinessDay(isoA, isoB) {
    if (!isoA || !isoB) return false;
    if (isoA === isoB) return true;
    const minIso = isoA < isoB ? isoA : isoB;
    const maxIso = isoA < isoB ? isoB : isoA;
    const calDiff = daysBetweenIso(minIso, maxIso);
    if (calDiff === 0) return true;
    if (calDiff > 3) return false;
    const dow = isoDayOfWeek(minIso);
    if (dow === 5) return calDiff <= 3;
    if (dow === 6) return calDiff <= 2;
    return calDiff <= 1;
  }

  function transferTextNorm(str) {
    return stripAccents(decodeHtmlEntities(str))
      .toLowerCase()
      .replace(/[^a-z0-9 ]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isCreditBillPaymentText(text) {
    return (
      /(pag(amento|to|\.)?|pgto\.?|deb(ito|\.)?\s*aut(omatico|\.)?)\s*(de\s*|da\s*|do\s*)?(fatura|cartao)/.test(text) ||
      /fatura\s*(do\s*|de\s*|da\s*)?(cartao|credito|nubank|itau|itaucard|ourocard|credicard|bradescard|bradesco|santander|inter|c6|xp|btg|rico|mercado\s*pago|porto|amazon|picpay|bb|caixa|sicredi|sicoob|pan|neon|will|mastercard|visa|elo|amex|hipercard|digio|renner|riachuelo|atacadao|carrefour)/.test(text) ||
      /\b(pix|ted|doc|boleto|transf(?:erencia)?|pag(?:amento|to)?|pgto)\b.*\b(porto\s*(?:seguro|bank)?|nubank|nu\s*pagamentos|itau(?:card)?|mercado\s*pago)\b.*\bcartao\b/.test(text) ||
      /\b(pix|ted|doc|boleto|transf(?:erencia)?|pag(?:amento|to)?|pgto)\b.*\bcartao\b.*\b(porto\s*(?:seguro|bank)?|nubank|nu\s*pagamentos|itau(?:card)?|mercado\s*pago)\b/.test(text) ||
      /cartao\s*de\s*credito/.test(text) ||
      /\b(itaucard|ourocard|credicard|bradescard)\b/.test(text) ||
      /^fatura\b/.test(text)
    );
  }

  function isInvoicePaymentDesc(desc) {
    return isCreditBillPaymentText(stripAccents(decodeHtmlEntities(desc)).toLowerCase());
  }

  const TRANSFER_DESC_RE = /\b(pix|ted|doc|transf\w*|envio\s*pix|entre\s*contas|mesma\s*titularidade|dinheiro\s*(?:recebido|enviado)|movimentacao\s*entre\s*contas)\b/;
  const TRANSFER_STOPWORDS = [
    'pix', 'transf', 'transferencia', 'transferencias', 'enviada', 'enviado', 'recebida', 'recebido',
    'pelo', 'pela', 'para', 'de', 'banco', 'pagamentos', 'instituicao', 'conta', 'pagamento',
    'valor', 'deposito', 'resgate', 'ltda', 'qrs', 'nubank', 'itau', 'mercado', 'pago', 'porto', 'bank',
    'entre', 'contas', 'mesma', 'titularidade', 'dinheiro', 'movimentacao', 'envio'
  ];

  function ownerTokens(norm) {
    return norm.split(' ').filter(function (w) {
      return w.length >= 4 && !/\d/.test(w) && TRANSFER_STOPWORDS.indexOf(w) === -1;
    });
  }

  // Descrição compatível com Pix/TED/DOC/Transferência ou com token de banco próprio / titular em comum
  function isTransferCompatibleDesc(descOut, descIn, fromBank, toBank) {
    if (isInvoicePaymentDesc(descOut) || isInvoicePaymentDesc(descIn)) return { ok: false, score: 0 };
    const nOut = transferTextNorm(descOut);
    const nIn = transferTextNorm(descIn);
    const outIsTr = TRANSFER_DESC_RE.test(nOut);
    const inIsTr = TRANSFER_DESC_RE.test(nIn);
    const toBrand = OWN_ACCOUNT_BRAND[toBank] || '';
    const fromBrand = OWN_ACCOUNT_BRAND[fromBank] || '';
    const mentionsOwnBank = (toBrand && resolveCardBrand(nOut) === toBrand) || (fromBrand && resolveCardBrand(nIn) === fromBrand);
    const tokOut = ownerTokens(nOut);
    const tokIn = ownerTokens(nIn);
    const sharedOwner = tokOut.some(function (w) { return tokIn.indexOf(w) !== -1; });
    let ok = false;
    if (outIsTr && inIsTr) ok = true;
    else if ((outIsTr || inIsTr) && (mentionsOwnBank || sharedOwner)) ok = true;
    else if (sharedOwner && mentionsOwnBank) ok = true;
    if (!ok) return { ok: false, score: 0 };
    let score = (outIsTr && inIsTr) ? 40 : 15;
    if (mentionsOwnBank || sharedOwner) score += 30;
    return { ok: true, score: score };
  }

  // Pareia débito x crédito entre as contas próprias (1-para-1, guloso por score).
  // Retorna as transações originais com cada par substituído por 1 registro isInternalTransfer.
  function pairInternalTransfers(rawTxs) {
    const list = Array.isArray(rawTxs) ? rawTxs : [];
    const debits = {};
    const credits = {};
    list.forEach(function (tx, i) {
      if (!tx || tx.isInternalTransfer) return;
      const amt = Number(tx.amount);
      if (!isFinite(amt) || Math.abs(amt) < 0.005) return;
      const ownBank = normalizeOwnAccountName(tx.bank);
      if (!ownBank) return;
      const cents = Math.round(Math.abs(amt) * 100);
      const rec = {
        idx: i,
        tx: tx,
        ownBank: ownBank,
        cents: cents,
        date: String(tx.date || '').slice(0, 10),
        desc: String(tx.desc || ''),
        externalId: String(tx.externalId || '')
      };
      const bucket = amt < 0 ? debits : credits;
      if (!bucket[cents]) bucket[cents] = [];
      bucket[cents].push(rec);
    });

    const candidates = [];
    Object.keys(debits).forEach(function (cents) {
      const cs = credits[cents];
      if (!cs) return;
      debits[cents].forEach(function (d) {
        cs.forEach(function (c) {
          if (d.ownBank === c.ownBank) return;
          if (!isWithinOneBusinessDay(d.date, c.date)) return;
          const compat = isTransferCompatibleDesc(d.desc, c.desc, d.ownBank, c.ownBank);
          if (!compat.ok) return;
          const days = daysBetweenIso(d.date, c.date);
          let score = compat.score;
          score += days === 0 ? 100 : (days === 1 ? 60 : 30);
          if (d.date <= c.date) score += 10;
          candidates.push({ d: d, c: c, score: score, days: days });
        });
      });
    });
    candidates.sort(function (a, b2) {
      if (a.score !== b2.score) return b2.score - a.score;
      if (a.days !== b2.days) return a.days - b2.days;
      if (a.d.idx !== b2.d.idx) return a.d.idx - b2.d.idx;
      return a.c.idx - b2.c.idx;
    });

    const usedIdx = new Set();
    const pairByFirstIdx = {};
    const skipIdx = new Set();
    let pairedCount = 0;
    let pairedTotal = 0;
    candidates.forEach(function (cand) {
      if (usedIdx.has(cand.d.idx) || usedIdx.has(cand.c.idx)) return;
      usedIdx.add(cand.d.idx);
      usedIdx.add(cand.c.idx);
      const d = cand.d;
      const c = cand.c;
      const amount = round2(Math.abs(Number(d.tx.amount)));
      const merged = {
        date: d.date <= c.date ? d.date : c.date,
        amount: amount,
        desc: 'Transferência ' + d.ownBank + ' → ' + c.ownBank,
        externalId: '',
        isInternalTransfer: true,
        fromAccount: d.ownBank,
        toAccount: c.ownBank,
        bank: d.ownBank + ' → ' + c.ownBank,
        rawCategory: TRANSFER_CATEGORY,
        pairedExternalIds: [d.externalId, c.externalId].filter(Boolean),
        pairedDebit: { date: d.date, desc: d.desc, externalId: d.externalId, bank: d.ownBank, ruleId: d.tx._ruleId || '' },
        pairedCredit: { date: c.date, desc: c.desc, externalId: c.externalId, bank: c.ownBank, ruleId: c.tx._ruleId || '' },
        isFuturePending: Boolean(d.tx.isFuturePending || c.tx.isFuturePending)
      };
      const first = Math.min(d.idx, c.idx);
      const second = Math.max(d.idx, c.idx);
      pairByFirstIdx[first] = merged;
      skipIdx.add(second);
      pairedCount++;
      pairedTotal = round2(pairedTotal + amount);
    });

    const out = [];
    list.forEach(function (tx, i) {
      if (skipIdx.has(i)) return;
      if (Object.prototype.hasOwnProperty.call(pairByFirstIdx, i)) {
        out.push(pairByFirstIdx[i]);
        return;
      }
      out.push(tx);
    });
    return { transactions: out, pairedCount: pairedCount, pairedTotal: pairedTotal };
  }

  // ===== DEDUPLICAÇÃO EM 2 NÍVEIS =====
  function preparePreviewTransactions(rawTxsInput, invertSigns) {
    const b = bridge();
    const existingRules = (b && b.getState && Array.isArray(b.getState().rules)) ? b.getState().rules : [];
    const existingRuleIdSet = new Set(existingRules.map(function (r) { return String(r.id || ''); }));
    const pairing = pairInternalTransfers(rawTxsInput);
    const rawTxs = pairing.transactions;
    const existingTransferRules = existingRules.filter(function (r) { return r && r.pilar === 'transfer'; });
    const claimedTransferRuleIds = new Set();
    const claimedLegacyRuleIds = new Set();
    const trDayCounter = {};

    // Localiza no Financeiro a perna antiga (Saída ou Entrada) já importada antes da consolidação
    function findLegacyLegRuleId(leg, dir) {
      if (!leg) return '';
      const cents = Math.round(Math.abs(Number(leg.amount != null ? leg.amount : 0)) * 100);
      const ext = sanitizeIdPart(leg.externalId);
      const candIds = [];
      if (ext.length >= 3 && !/^(0+|null|na|n_a|none|undefined)$/i.test(ext)) {
        candIds.push(ext.length <= 34 ? ('of_' + ext) : ('of_' + ext.slice(0, 16) + '_' + hashStr(ext)));
      }
      if (leg.ruleId) candIds.push(String(leg.ruleId));
      for (let i = 0; i < candIds.length; i++) {
        const id = sanitizeIdPart(candIds[i]).slice(0, 48);
        if (existingRuleIdSet.has(id) && !claimedLegacyRuleIds.has(id)) {
          const rr = existingRules.find(function (r) { return r && String(r.id) === id; });
          if (rr && rr.pilar !== 'transfer' && rr.pilar !== 'cartao') return id;
        }
      }
      const nd = normalizeDescKey(leg.desc);
      const hit = existingRules.find(function (r) {
        if (!r || r.pilar === 'transfer' || r.pilar === 'cartao' || r.pilar === 'economia') return false;
        if (claimedLegacyRuleIds.has(String(r.id))) return false;
        const rDir = r.pilar === 'entrada' ? 'in' : 'out';
        return String(r.startDate || '').slice(0, 10) === leg.date &&
          rDir === dir &&
          Math.round(Math.abs(Number(r.amount) || 0) * 100) === cents &&
          normalizeDescKey(r.desc) === nd;
      });
      return hit ? String(hit.id) : '';
    }

    // Conta ocorrências semânticas existentes no Financeiro (cross-device via Sheets), separando entrada vs saída
    const semanticExistingRules = {};
    existingRules.forEach(function (r) {
      if (!r || r.pilar === 'transfer') return;
      const dir = r.pilar === 'entrada' ? 'in' : 'out';
      const key = String(r.startDate || '').slice(0, 10) + '|' + dir + '|' + Math.round(Math.abs(Number(r.amount) || 0) * 100) + '|' + normalizeDescKey(r.desc);
      if (!semanticExistingRules[key]) semanticExistingRules[key] = [];
      semanticExistingRules[key].push(String(r.id || ''));
    });

    // Conta externalIds no lote para só confiar quando únicos
    const extIdCount = {};
    rawTxs.forEach(function (tx) {
      if (tx.isInternalTransfer) return;
      const cleanExt = sanitizeIdPart(tx.externalId);
      if (cleanExt.length >= 3 && !/^(0+|null|na|n_a|none|undefined)$/i.test(cleanExt)) {
        extIdCount[cleanExt] = (extIdCount[cleanExt] || 0) + 1;
      }
    });

    // Ordenação determinística por data + descrição + valor para idxInDay estável
    const indexed = rawTxs.map(function (tx, i) { return { tx: tx, origIdx: i }; });
    indexed.sort(function (a, bItem) {
      if (a.tx.date !== bItem.tx.date) return a.tx.date < bItem.tx.date ? -1 : 1;
      const dA = normalizeDescKey(a.tx.desc);
      const dB = normalizeDescKey(bItem.tx.desc);
      if (dA !== dB) return dA < dB ? -1 : 1;
      return a.tx.amount - bItem.tx.amount;
    });

    const dayFpCounter = {};
    const prepared = indexed.map(function (entry) {
      const tx = entry.tx;

      // ----- Transferência Interna consolidada (par Saída + Entrada entre contas próprias) -----
      if (tx.isInternalTransfer) {
        // "Inverter sinais" troca origem e destino (o pareamento em si é simétrico)
        const fromAcc = invertSigns ? tx.toAccount : tx.fromAccount;
        const toAcc = invertSigns ? tx.fromAccount : tx.toAccount;
        const absAmount = round2(Math.abs(Number(tx.amount) || 0));
        const trCents = Math.round(absAmount * 100);
        let trId;
        if (Array.isArray(tx.pairedExternalIds) && tx.pairedExternalIds.length === 2) {
          trId = 'of_tr_' + hashStr(tx.pairedExternalIds.slice().sort().join('|'));
        } else {
          const trKey = tx.date + '|tr|' + trCents + '|' + fromAcc + '|' + toAcc;
          const trIdx = trDayCounter[trKey] || 0;
          trDayCounter[trKey] = trIdx + 1;
          trId = 'of_tr_' + hashStr(trKey + '|' + trIdx);
        }
        trId = sanitizeIdPart(trId).slice(0, 48);

        const trInRulesById = existingRuleIdSet.has(trId);
        let trSemanticId = '';
        if (!trInRulesById) {
          const sem = existingTransferRules.find(function (r) {
            if (claimedTransferRuleIds.has(String(r.id))) return false;
            return Math.round(Math.abs(Number(r.amount) || 0) * 100) === trCents &&
              normalizeOwnAccountName(r.fromAccount) === fromAcc &&
              normalizeOwnAccountName(r.toAccount) === toAcc &&
              isWithinOneBusinessDay(String(r.startDate || '').slice(0, 10), tx.date);
          });
          if (sem) {
            trSemanticId = String(sem.id);
            claimedTransferRuleIds.add(trSemanticId);
          }
        }
        const trIsDup = trInRulesById || Boolean(trSemanticId);

        const replacesRuleIds = [];
        if (!trIsDup) {
          const legDeb = findLegacyLegRuleId(Object.assign({}, tx.pairedDebit, { amount: absAmount }), invertSigns ? 'in' : 'out');
          if (legDeb) { replacesRuleIds.push(legDeb); claimedLegacyRuleIds.add(legDeb); }
          const legCred = findLegacyLegRuleId(Object.assign({}, tx.pairedCredit, { amount: absAmount }), invertSigns ? 'out' : 'in');
          if (legCred) { replacesRuleIds.push(legCred); claimedLegacyRuleIds.add(legCred); }
        }

        const trIsFuture = Boolean(tx.isFuturePending);
        return {
          origIdx: entry.origIdx,
          id: trId,
          date: tx.date,
          origAmount: absAmount,
          signedAmount: 0,
          absAmount: absAmount,
          desc: 'Transferência ' + fromAcc + ' → ' + toAcc,
          bank: fromAcc + ' → ' + toAcc,
          pilar: 'transfer',
          categoria: TRANSFER_CATEGORY,
          rawCategory: TRANSFER_CATEGORY,
          isFuturePending: trIsFuture,
          status: trIsFuture ? 'previsto' : (tx.date <= getTodayStr() ? 'efetivado' : 'previsto'),
          inRulesById: trInRulesById,
          matchedRuleId: trSemanticId || '',
          isDuplicate: trIsDup,
          dupReason: trInRulesById ? 'Já importado' : (trSemanticId ? 'Já no Financeiro' : ''),
          selected: !trIsDup,
          isInternalTransfer: true,
          fromAccount: fromAcc,
          toAccount: toAcc,
          replacesRuleIds: replacesRuleIds,
          pairedExternalIds: Array.isArray(tx.pairedExternalIds) ? tx.pairedExternalIds.slice() : []
        };
      }

      const signedAmount = invertSigns ? round2(-tx.amount) : round2(tx.amount);
      const dir = signedAmount > 0 ? 'in' : 'out';
      const cents = Math.round(Math.abs(signedAmount) * 100);
      const normDesc = normalizeDescKey(tx.desc);
      const dayKey = tx.date + '|' + dir + '|' + cents + '|' + normDesc;
      const idxInDay = dayFpCounter[dayKey] || 0;
      dayFpCounter[dayKey] = idxInDay + 1;

      const fp = dayKey + '|' + idxInDay;
      const cleanExt = sanitizeIdPart(tx.externalId);
      let detId;
      if (cleanExt.length >= 3 && extIdCount[cleanExt] === 1) {
        detId = cleanExt.length <= 34
          ? ('of_' + cleanExt)
          : ('of_' + cleanExt.slice(0, 16) + '_' + hashStr(cleanExt));
      } else {
        detId = 'of_' + hashStr(fp);
      }
      detId = sanitizeIdPart(detId).slice(0, 48);

      const inRulesById = existingRuleIdSet.has(detId);
      const fpMatches = semanticExistingRules[dayKey] || [];
      const inRulesByFp = fpMatches.length > idxInDay;
      const matchedRuleId = (!inRulesById && inRulesByFp) ? (fpMatches[idxInDay] || '') : '';
      const isDuplicate = inRulesById || inRulesByFp;

      const cls = classifyBrazilianTx(tx.desc, signedAmount, tx.rawCategory);
      const isFuturePending = Boolean(tx.isFuturePending);
      const txStatus = isFuturePending ? 'previsto' : (tx.date <= getTodayStr() ? 'efetivado' : 'previsto');

      return {
        origIdx: entry.origIdx,
        id: detId,
        date: tx.date,
        origAmount: round2(tx.amount),
        signedAmount: signedAmount,
        absAmount: round2(Math.abs(signedAmount)),
        desc: tx.desc,
        bank: tx.bank || '',
        pilar: cls.pilar,
        categoria: cls.categoria,
        rawCategory: tx.rawCategory || '',
        isFuturePending: isFuturePending,
        status: txStatus,
        inRulesById: inRulesById,
        matchedRuleId: matchedRuleId,
        isDuplicate: isDuplicate,
        dupReason: inRulesById ? 'Já importado' : (inRulesByFp ? 'Já no Financeiro' : ''),
        selected: !isDuplicate
      };
    });

    // Ordena mais recentes primeiro na prévia
    prepared.sort(function (a, bItem) {
      if (a.date !== bItem.date) return a.date > bItem.date ? -1 : 1;
      return a.desc.localeCompare(bItem.desc);
    });

    return prepared;
  }

  // ===== DEDUPLICAÇÃO 3 NÍVEIS PARA CARTÃO DE CRÉDITO (ID -> FP -> PENDING→POSTED) =====
  function areCardDescsCompatible(descA, descB) {
    const a = normalizeDescKey(descA);
    const b = normalizeDescKey(descB);
    if (!a || !b) return false;
    if (a === b) return true;
    if (a.indexOf(b) !== -1 || b.indexOf(a) !== -1) return true;
    const tokA = a.split(' ').filter(function (w) { return w.length >= 4; });
    const tokB = b.split(' ').filter(function (w) { return w.length >= 4; });
    if (tokA.length && tokB.length && tokA[0] === tokB[0]) return true;
    for (let i = 0; i < tokA.length; i++) {
      if (tokB.indexOf(tokA[i]) !== -1) return true;
    }
    return false;
  }

  function preparePreviewCardTransactions(rawCardTxs) {
    const b = bridge();
    const existingRules = (b && b.getState && Array.isArray(b.getState().rules)) ? b.getState().rules : [];
    const existingRuleIdSet = new Set(existingRules.map(function (r) { return String(r.id || ''); }));

    const exactCardFpRules = {};
    const pendingCardRules = [];
    existingRules.forEach(function (r) {
      if (!r || r.pilar !== 'cartao') return;
      const cleanExistingCard = formatFriendlyCardName(r.cardName || '', '', '');
      const cardKey = normalizeDescKey(cleanExistingCard);
      const cardBrand = resolveCardBrand(cleanExistingCard + ' ' + String(r.cardName || ''));
      const cents = Math.round(Math.abs(Number(r.amount) || 0) * 100);
      const pTot = Math.max(1, parseInt(r.parcelaTotal || r.installments, 10) || 1);
      const pCur = pTot > 1 ? Math.min(pTot, Math.max(1, parseInt(r.parcelaAtual, 10) || 1)) : 1;
      const fp = String(r.startDate || '').slice(0, 10) + '|' + cents + '|' + cardKey + '|' + normalizeDescKey(r.desc) + '|' + pCur + '/' + pTot;
      if (!exactCardFpRules[fp]) exactCardFpRules[fp] = [];
      exactCardFpRules[fp].push(String(r.id || ''));

      if (String(r.status || '').toLowerCase() === 'previsto') {
        pendingCardRules.push({
          id: String(r.id),
          date: String(r.startDate || '').slice(0, 10),
          cents: cents,
          cardName: cleanExistingCard,
          cardKey: cardKey,
          brand: cardBrand,
          desc: String(r.desc || ''),
          parcelaAtual: pCur,
          parcelaTotal: pTot
        });
      }
    });

    const extIdCount = {};
    (rawCardTxs || []).forEach(function (tx) {
      const cleanExt = sanitizeIdPart(tx.externalId);
      if (cleanExt.length >= 3 && !/^(0+|null|na|n_a|none|undefined)$/i.test(cleanExt)) {
        extIdCount[cleanExt] = (extIdCount[cleanExt] || 0) + 1;
      }
    });

    const indexed = (rawCardTxs || []).map(function (tx, i) { return { tx: tx, origIdx: i }; });
    indexed.sort(function (a, bItem) {
      if (a.tx.date !== bItem.tx.date) return a.tx.date < bItem.tx.date ? -1 : 1;
      const dA = normalizeDescKey(a.tx.desc);
      const dB = normalizeDescKey(bItem.tx.desc);
      if (dA !== dB) return dA < dB ? -1 : 1;
      return a.tx.amount - bItem.tx.amount;
    });

    const dayFpCounter = {};
    const claimedPendingIds = new Set();

    const prepared = indexed.map(function (entry) {
      const tx = entry.tx;
      const absAmount = round2(Math.abs(Number(tx.amount) || 0));
      const cents = Math.round(absAmount * 100);
      const cardName = formatFriendlyCardName(tx.cardName || tx.bank || 'Cartão', '', '');
      const cardKey = normalizeDescKey(cardName);
      const txBrand = resolveCardBrand(cardName + ' ' + (tx.bank || ''));
      const pTot = Math.max(1, parseInt(tx.parcelaTotal, 10) || 1);
      const pCur = pTot > 1 ? Math.min(pTot, Math.max(1, parseInt(tx.parcelaAtual, 10) || 1)) : 1;
      const normDesc = normalizeDescKey(tx.desc);
      const fpBase = tx.date + '|' + cents + '|' + cardKey + '|' + normDesc + '|' + pCur + '/' + pTot;
      const idxInDay = dayFpCounter[fpBase] || 0;
      dayFpCounter[fpBase] = idxInDay + 1;

      const cleanExt = sanitizeIdPart(tx.externalId);
      let detId;
      if (cleanExt.length >= 3 && extIdCount[cleanExt] === 1) {
        detId = cleanExt.length <= 30
          ? ('of_cc_' + cleanExt)
          : ('of_cc_' + cleanExt.slice(0, 14) + '_' + hashStr(cleanExt));
      } else {
        detId = 'of_cc_' + hashStr(fpBase + '|' + idxInDay);
      }
      detId = sanitizeIdPart(detId).slice(0, 48);

      const inRulesById = existingRuleIdSet.has(detId);
      const fpMatches = exactCardFpRules[fpBase] || [];
      const inRulesByFp = fpMatches.length > idxInDay;
      const matchedRuleId = (!inRulesById && inRulesByFp) ? (fpMatches[idxInDay] || '') : '';
      let isDuplicate = inRulesById || inRulesByFp;
      let dupReason = inRulesById ? 'Já importado' : (inRulesByFp ? 'Já no Financeiro' : '');
      let replacesRuleId = '';
      let isPendingUpgrade = false;

      // Nível 3: upgrade PENDING -> POSTED (±3 dias, mesma instituição/cartão, mesmos centavos e parcela, descrição compatível)
      if (!isDuplicate && !tx.isPending) {
        for (let p = 0; p < pendingCardRules.length; p++) {
          const cand = pendingCardRules[p];
          if (claimedPendingIds.has(cand.id)) continue;
          const sameInstitution = (txBrand !== 'default' && cand.brand !== 'default')
            ? (cand.brand === txBrand)
            : (cand.cardKey === cardKey);
          if (!sameInstitution) continue;
          if (cand.cents !== cents) continue;
          if (cand.parcelaTotal !== pTot || cand.parcelaAtual !== pCur) continue;
          if (daysBetweenIso(cand.date, tx.date) > 3) continue;
          if (!areCardDescsCompatible(cand.desc, tx.desc)) continue;
          replacesRuleId = cand.id;
          claimedPendingIds.add(cand.id);
          isPendingUpgrade = true;
          dupReason = 'Atualiza pendente';
          break;
        }
      }

      const categoria = tx.categoria || classifyCardTxCategory(tx.desc, tx.rawCategory);
      const isPending = Boolean(tx.isPending);

      return {
        origIdx: entry.origIdx,
        id: detId,
        date: tx.date,
        absAmount: absAmount,
        desc: tx.desc,
        cardName: cardName,
        brand: txBrand,
        bank: tx.bank || '',
        pilar: 'cartao',
        categoria: categoria,
        parcelaAtual: pCur,
        parcelaTotal: pTot,
        isPending: isPending,
        billId: String(tx.billId || '').trim(),
        billForecastDate: /^\d{4}-\d{2}$/.test(String(tx.billForecastDate || '').trim()) ? String(tx.billForecastDate).trim() : '',
        billPostDate: parseFlexibleDate(tx.billPostDate) || '',
        status: isPending ? 'previsto' : 'efetivado',
        inRulesById: inRulesById,
        matchedRuleId: matchedRuleId,
        isDuplicate: isDuplicate,
        isPendingUpgrade: isPendingUpgrade,
        replacesRuleId: replacesRuleId,
        dupReason: dupReason,
        selected: !isDuplicate
      };
    });

    prepared.sort(function (a, bItem) {
      if (a.date !== bItem.date) return a.date > bItem.date ? -1 : 1;
      return a.desc.localeCompare(bItem.desc);
    });

    return prepared;
  }

  // ===== CLOUDFLARE WORKER TEMPLATE =====
  function buildCloudflareWorkerCode() {
    return [
      '/**',
      ' * Cloudflare Worker — Proxy HTTPS Privado para Meu Pluggy (Controle Vida)',
      ' * Plano gratuito: 100.000 requisições/dia.',
      ' *',
      ' * Como configurar:',
      ' * 1. Acesse dash.cloudflare.com > Workers & Pages > Create Worker.',
      ' * 2. Cole este código e clique em Deploy.',
      ' * 3. Em Settings > Variables and Secrets, adicione:',
      ' *    - PLUGGY_CLIENT_ID (Secret — opcional, mais seguro que salvar no navegador)',
      ' *    - PLUGGY_CLIENT_SECRET (Secret — opcional, mais seguro que salvar no navegador)',
      ' *    - PROXY_TOKEN (Secret — FORTEMENTE RECOMENDADO se usar Secrets do Pluggy acima,',
      ' *      para impedir que terceiros usem a URL do seu Worker! Cole o mesmo valor no app.)',
      ' *    - ALLOWED_ORIGIN (opcional, ex.: https://seu-usuario.github.io)',
      ' * 4. Copie a URL https://seu-worker.workers.dev e cole no Controle Vida.',
      ' */',
      'const PLUGGY_API = "https://api.pluggy.ai";',
      'const EXACT_PATHS = ["/auth", "/accounts", "/transactions", "/v2/transactions", "/bills", "/investments", "/loans"];',
      'const ITEM_ROUTE_RE = /^\\/items\\/[a-zA-Z0-9_-]{8,64}$/;',
      'const BILL_ROUTE_RE = /^\\/bills\\/[a-zA-Z0-9_-]{8,64}$/;',
      'const BAD_PATH_RE = /\\.\\.|\\/\\/|\\\\|%2e|%2f|%5c|%25/i;',
      'const VALID_PATH_RE = /^\\/[a-zA-Z0-9/_-]+$/;',
      '',
      'function normalizeOrigin(val) {',
      '  return String(val || "").trim().replace(/\\/+$/, "");',
      '}',
      '',
      'function safeEqual(a, b) {',
      '  const sa = String(a || "");',
      '  const sb = String(b || "");',
      '  const maxLen = Math.max(sa.length, sb.length);',
      '  let diff = sa.length ^ sb.length;',
      '  for (let i = 0; i < maxLen; i++) {',
      '    diff |= (sa.charCodeAt(i) || 0) ^ (sb.charCodeAt(i) || 0);',
      '  }',
      '  return diff === 0;',
      '}',
      '',
      'function corsHeaders(req, env) {',
      '  const reqOrigin = normalizeOrigin(req.headers.get("Origin")) || "*";',
      '  const allowedOrigin = normalizeOrigin(env && env.ALLOWED_ORIGIN);',
      '  return {',
      '    "Access-Control-Allow-Origin": allowedOrigin || reqOrigin,',
      '    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",',
      '    "Access-Control-Allow-Headers": "Content-Type, X-API-KEY, X-Proxy-Token",',
      '    "Vary": "Origin"',
      '  };',
      '}',
      '',
      'export default {',
      '  async fetch(request, env) {',
      '    const cors = corsHeaders(request, env);',
      '    const allowedOrigin = normalizeOrigin(env && env.ALLOWED_ORIGIN);',
      '    const reqOrigin = normalizeOrigin(request.headers.get("Origin"));',
      '    if (allowedOrigin && reqOrigin !== allowedOrigin) {',
      '      return new Response(JSON.stringify({ error: "Origem não autorizada" }), {',
      '        status: 403,',
      '        headers: { ...cors, "Content-Type": "application/json" }',
      '      });',
      '    }',
      '    if (request.method === "OPTIONS") {',
      '      return new Response(null, { status: 204, headers: cors });',
      '    }',
      '',
      '    // Segurança: quando PROXY_TOKEN estiver configurado nos Secrets, exige X-Proxy-Token válido em todas as rotas.',
      '    // AVISO: Se PLUGGY_CLIENT_ID/PLUGGY_CLIENT_SECRET estiverem nos Secrets, configure também PROXY_TOKEN!',
      '    const expectedToken = env && env.PROXY_TOKEN ? String(env.PROXY_TOKEN).trim() : "";',
      '    if (expectedToken) {',
      '      const providedToken = String(request.headers.get("X-Proxy-Token") || "").trim();',
      '      if (!providedToken || !safeEqual(expectedToken, providedToken)) {',
      '        return new Response(JSON.stringify({ error: "Token do proxy inválido ou ausente" }), {',
      '          status: 401,',
      '          headers: { ...cors, "Content-Type": "application/json" }',
      '        });',
      '      }',
      '    }',
      '',
      '    const rawUrlPath = String(request.url || "").replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\\/\\/[^/?#]*/, "").split(/[?#]/)[0];',
      '    const url = new URL(request.url);',
      '    const rawPath = url.pathname;',
      '    const path = rawPath.replace(/\\/+$/, "") || "/";',
      '    const hasBadChars = BAD_PATH_RE.test(rawUrlPath) || BAD_PATH_RE.test(rawPath) || !VALID_PATH_RE.test(rawUrlPath) || !VALID_PATH_RE.test(rawPath);',
      '    const isAllowed = !hasBadChars && (EXACT_PATHS.includes(path) || ITEM_ROUTE_RE.test(path) || BILL_ROUTE_RE.test(path));',
      '    if (!isAllowed) {',
      '      return new Response(JSON.stringify({ error: "Rota não permitida" }), {',
      '        status: 403,',
      '        headers: { ...cors, "Content-Type": "application/json" }',
      '      });',
      '    }',
      '',
      '    const methodAllowed = (path === "/auth" && request.method === "POST") || (path !== "/auth" && request.method === "GET");',
      '    if (!methodAllowed) {',
      '      return new Response(JSON.stringify({ error: "Método não permitido (somente leitura)" }), {',
      '        status: 405,',
      '        headers: { ...cors, "Content-Type": "application/json" }',
      '      });',
      '    }',
      '',
      '    const targetUrl = PLUGGY_API + path + url.search;',
      '    const headers = { "Accept": "application/json" };',
      '    const apiKey = request.headers.get("X-API-KEY");',
      '    if (apiKey) headers["X-API-KEY"] = apiKey;',
      '',
      '    let body = undefined;',
      '    if (request.method === "POST") {',
      '      headers["Content-Type"] = "application/json";',
      '      if (path === "/auth" && env && env.PLUGGY_CLIENT_ID && env.PLUGGY_CLIENT_SECRET) {',
      '        body = JSON.stringify({',
      '          clientId: env.PLUGGY_CLIENT_ID,',
      '          clientSecret: env.PLUGGY_CLIENT_SECRET',
      '        });',
      '      } else {',
      '        body = await request.text();',
      '      }',
      '    }',
      '',
      '    const upstream = await fetch(targetUrl, {',
      '      method: request.method,',
      '      headers,',
      '      body',
      '    });',
      '    const text = await upstream.text();',
      '    return new Response(text, {',
      '      status: upstream.status,',
      '      headers: { ...cors, "Content-Type": "application/json; charset=utf-8" }',
      '    });',
      '  }',
      '};'
    ].join('\n');
  }

  // ===== CAMADA 2: MEU PLUGGY API =====
  let pluggyBusy = false;

  function setPluggyStatus(kind, message) {
    const el = document.getElementById('ofPluggyStatus');
    if (!el) return;
    el.className = 'of-status-box' + (kind ? ' ' + kind : '');
    el.textContent = message;
  }

  function showLocalFeedback(kind, message) {
    const el = document.getElementById('ofLocalFeedback');
    if (!el) return;
    if (!message) {
      el.hidden = true;
      el.textContent = '';
      return;
    }
    el.hidden = false;
    el.className = 'of-feedback' + (kind ? ' ' + kind : '');
    el.textContent = message;
  }

  function updatePluggyControls(cfgOpt) {
    const cfg = cfgOpt || loadOfConfig();
    const syncBtn = document.getElementById('btnOfSyncPluggy');
    const fullBtn = document.getElementById('btnOfSyncFull');
    const incInfo = computeIncrementalFromDate(ofState.lastSyncAt, cfg.fromDate, 3);
    const hasLastSync = incInfo.mode === 'incremental';

    if (syncBtn) {
      if (hasLastSync) {
        syncBtn.textContent = '↻ Atualizar Novos';
        syncBtn.title = 'Puxa apenas novos lançamentos desde a última atualização (' +
          formatDateBR(incInfo.lastSyncDate) + ') com margem de segurança de 3 dias (a partir de ' +
          formatDateBR(incInfo.fromDate) + ').';
      } else {
        syncBtn.textContent = 'Sincronizar Agora';
        syncBtn.title = 'Busca contas, cartões, investimentos e empréstimos no Meu Pluggy a partir de ' +
          formatDateBR(cfg.fromDate || getDefaultFromDate()) + '.';
      }
      syncBtn.disabled = pluggyBusy;
    }

    if (fullBtn) {
      fullBtn.hidden = !hasLastSync;
      fullBtn.disabled = pluggyBusy;
    }
  }

  async function syncPluggy(options) {
    if (pluggyBusy) return;
    const opts = (options && typeof options === 'object' && !('target' in options && 'type' in options)) ? options : {};
    const requestedMode = (opts.mode === 'incremental' || opts.mode === 'full' || opts.mode === 'auto') ? opts.mode : 'auto';
    const cfg = loadOfConfig();
    if (!cfg.itemIds.length) {
      openPluggyConfigModal('Informe pelo menos 1 Item ID do Meu Pluggy para sincronizar.');
      return;
    }

    const badItemId = cfg.itemIds.find(function (id) { return !isValidItemId(id); });
    if (badItemId) {
      openPluggyConfigModal('Item ID inválido ("' + badItemId.slice(0, 32) + '"). Corrija na configuração antes de sincronizar.');
      return;
    }

    const proxyCheck = validateProxyUrl(cfg.proxyUrl);
    if (!proxyCheck.ok) {
      openPluggyConfigModal(proxyCheck.error);
      return;
    }
    const baseUrl = proxyCheck.normalized || PLUGGY_BASE_URL;
    const usingProxy = Boolean(proxyCheck.normalized);

    if (!usingProxy && (!cfg.clientId || !cfg.clientSecret)) {
      openPluggyConfigModal('Informe Client ID e Client Secret (ou configure um Proxy HTTPS com Secrets no Cloudflare Worker).');
      return;
    }

    function buildPluggyHeaders(extra) {
      const h = Object.assign({ 'Accept': 'application/json' }, extra || {});
      if (usingProxy && cfg.proxyToken) {
        h['X-Proxy-Token'] = cfg.proxyToken;
      }
      return h;
    }

    const todayStr = getTodayStr();
    const toDate = addDaysIso(todayStr, 90);
    let effectiveMode = 'full';
    let fromDate = clampFromDate(cfg.fromDate);
    let prevLastSyncDate = '';

    if (requestedMode !== 'full') {
      const incWindow = computeIncrementalFromDate(ofState.lastSyncAt, cfg.fromDate, 3);
      effectiveMode = incWindow.mode;
      fromDate = incWindow.fromDate;
      prevLastSyncDate = incWindow.lastSyncDate;
    }

    const shouldDirectApply = effectiveMode === 'incremental'
      ? (typeof opts.directApply === 'boolean' ? opts.directApply : (cfg.autoApplyIncremental !== false))
      : false;

    pluggyBusy = true;
    updatePluggyControls(cfg);
    setPluggyStatus(
      'busy',
      effectiveMode === 'incremental'
        ? ('Atualizando novos dados do Meu Pluggy (a partir de ' + formatDateBR(fromDate) + ' até próximos lançamentos)...')
        : ('Autenticando no Meu Pluggy e buscando contas correntes, cartões de crédito, investimentos e empréstimos (a partir de ' +
            formatDateBR(fromDate) + ' até próximos lançamentos)...')
    );

    try {
      const authPayload = (cfg.clientId && cfg.clientSecret)
        ? { clientId: cfg.clientId, clientSecret: cfg.clientSecret }
        : {};

      const authRes = await fetch(baseUrl + '/auth', {
        method: 'POST',
        headers: buildPluggyHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(authPayload)
      });

      if (!authRes.ok) {
        let errTxt = 'HTTP ' + authRes.status;
        try {
          const j = await authRes.json();
          if (j && (j.message || j.error)) errTxt = String(j.message || j.error);
        } catch (e) {}
        throw new Error('Falha na autenticação Pluggy: ' + errTxt);
      }

      const authJson = await authRes.json();
      const apiKey = authJson && authJson.apiKey;
      if (!apiKey) throw new Error('A API do Pluggy não retornou uma apiKey válida.');

      const collectedAccounts = [];
      const collectedCreditCards = [];
      const collectedTxs = [];
      const collectedCardTxs = [];
      const collectedInvestments = [];
      const collectedLoans = [];
      let ignoredCreditCount = 0;
      let ignoredCardPaymentCount = 0;
      let ignoredCardRefundCount = 0;
      let workerNeedsUpdate = false;
      let totalRealBalance = 0;
      let hasRealBalance = false;
      const allowCreditCards = ofState.importCreditCards !== false;
      const failedItems = [];
      let firstItemError = null;

      async function fetchPluggyAccountTransactions(accountId, accountLabel) {
        const txList = [];
        const seenNext = new Set();
        let nextUrl = baseUrl + '/v2/transactions?accountId=' + encodeURIComponent(accountId) +
          '&dateFrom=' + encodeURIComponent(fromDate) +
          '&dateTo=' + encodeURIComponent(toDate);
        let txPagesFetched = 0;

        while (nextUrl && txPagesFetched < 40) {
          if (seenNext.has(nextUrl)) break;
          seenNext.add(nextUrl);
          txPagesFetched++;

          const txRes = await fetch(nextUrl, {
            method: 'GET',
            headers: buildPluggyHeaders({ 'X-API-KEY': apiKey })
          });
          if (!txRes.ok) {
            if (txRes.status === 403) {
              const errJ = await txRes.json().catch(function () { return null; });
              if (errJ && String(errJ.error || '').toLowerCase().indexOf('rota não permitida') !== -1) {
                throw new Error('Atualize o código do Cloudflare Worker para liberar /v2/transactions (copie em Configurar Meu Pluggy).');
              }
            }
            throw new Error('Erro ao buscar transações de ' + accountLabel + ' (HTTP ' + txRes.status + ').');
          }
          const txJson = await txRes.json();
          const pageResults = Array.isArray(txJson && txJson.results) ? txJson.results : [];
          pageResults.forEach(function (it) { txList.push(it); });

          const rawNext = txJson && txJson.next ? String(txJson.next).trim() : '';
          if (!rawNext) {
            nextUrl = '';
          } else if (rawNext.startsWith('?')) {
            nextUrl = baseUrl + '/v2/transactions' + rawNext;
          } else if (rawNext.startsWith('/')) {
            nextUrl = baseUrl + rawNext;
          } else if (/^https?:\/\//i.test(rawNext)) {
            try {
              const parsedNext = new URL(rawNext);
              nextUrl = baseUrl + parsedNext.pathname + parsedNext.search;
            } catch (e) {
              nextUrl = '';
            }
          } else {
            nextUrl = baseUrl + '/v2/transactions?accountId=' + encodeURIComponent(accountId) +
              '&dateFrom=' + encodeURIComponent(fromDate) +
              '&dateTo=' + encodeURIComponent(toDate) +
              '&after=' + encodeURIComponent(rawNext);
          }
        }
        return txList;
      }

      async function fetchPluggyAccountBills(accountId) {
        const billsList = [];
        try {
          let billPage = 1;
          let billTotalPages = 1;
          while (billPage <= billTotalPages && billPage <= 5) {
            const billUrl = baseUrl + '/bills?accountId=' + encodeURIComponent(accountId) + '&page=' + billPage + '&pageSize=500';
            const billRes = await fetch(billUrl, {
              method: 'GET',
              headers: buildPluggyHeaders({ 'X-API-KEY': apiKey })
            });
            if (!billRes.ok) {
              if (billRes.status === 403) {
                try {
                  const errBody = await billRes.text();
                  if (/Rota\s+n[aã]o\s+permitida/i.test(errBody)) workerNeedsUpdate = true;
                } catch (e2) {}
              }
              break;
            }
            const billJson = await billRes.json();
            const pageResults = Array.isArray(billJson && billJson.results) ? billJson.results : [];
            pageResults.forEach(function (bRaw) {
              const normBill = normalizePluggyBill(bRaw);
              if (normBill) billsList.push(normBill);
            });
            billTotalPages = Math.max(1, Number(billJson && billJson.totalPages) || 1);
            billPage++;
          }
        } catch (e) {}
        return mergeCreditCardBills([], billsList);
      }

      for (let i = 0; i < cfg.itemIds.length; i++) {
        const itemId = cfg.itemIds[i];
        let itemLabel = 'Item ' + itemId.slice(0, 8);
        let itemFailed = false;
        let itemFailReason = '';

        try {
          // 1. Buscar metadados do Item (fail-safe) para obter connectorName
          let connectorName = '';
          try {
            const itemRes = await fetch(baseUrl + '/items/' + encodeURIComponent(itemId), {
              method: 'GET',
              headers: buildPluggyHeaders({ 'X-API-KEY': apiKey })
            });
            if (itemRes.ok) {
              const itemJson = await itemRes.json();
              if (itemJson && itemJson.connector && itemJson.connector.name) {
                connectorName = decodeHtmlEntities(itemJson.connector.name).slice(0, 42);
                if (connectorName && !isGenericConnectorName(connectorName)) {
                  itemLabel = connectorName;
                }
              }
            }
          } catch (e) {}

          // 2. Buscar contas: separar Conta Corrente/Poupança (saldo real) vs Cartão de Crédito (pilar cartao, sem alterar saldo)
          const accRes = await fetch(baseUrl + '/accounts?itemId=' + encodeURIComponent(itemId), {
            method: 'GET',
            headers: buildPluggyHeaders({ 'X-API-KEY': apiKey })
          });
          if (!accRes.ok) {
            throw new Error('Erro ao buscar contas do Item ' + itemId.slice(0, 8) + ' (HTTP ' + accRes.status + ').');
          }
          const accJson = await accRes.json();
          const accountsList = Array.isArray(accJson && accJson.results) ? accJson.results : [];

          // Pré-passo: inferir instituição pelas contas irmãs do mesmo itemId (priorizando contas BANK)
          const itemInst = deriveItemInstitution(accountsList, connectorName);
          const itemEffectiveBank = itemInst.bank;
          const itemEffectiveBrand = itemInst.brand;
          if (itemEffectiveBank) itemLabel = itemEffectiveBank;

          for (let a = 0; a < accountsList.length; a++) {
            const acc = accountsList[a];
            if (!acc || !acc.id) continue;

            if (isCreditAccount(acc)) {
              const accOwnBrand = resolveAccountOwnBrand(acc);
              const resolvedCardBrand = accOwnBrand !== 'default' ? accOwnBrand : itemEffectiveBrand;
              // Proteção estrita: Cartão Porto permanece manual e NUNCA é importado/alterado
              if (resolvedCardBrand === 'porto') {
                continue;
              }
              if (!allowCreditCards) {
                ignoredCreditCount++;
                continue;
              }
              const effectiveIssuer = (resolvedCardBrand !== 'default' && CARD_BRAND_MAP[resolvedCardBrand])
                ? CARD_BRAND_MAP[resolvedCardBrand].bank
                : (itemEffectiveBank || connectorName);
              const ccPreviewNorm = normalizePluggyCreditCard(acc, effectiveIssuer, 'pluggy', 0);
              if (ccPreviewNorm && resolveCardBrand(ccPreviewNorm.cardName + ' ' + ccPreviewNorm.bank + ' ' + ccPreviewNorm.brand) === 'porto') {
                continue;
              }
              const cardName = ccPreviewNorm ? ccPreviewNorm.cardName : buildFriendlyCardName(acc, effectiveIssuer);
              const cardBank = ccPreviewNorm ? ccPreviewNorm.bank : resolveEffectiveBankName(acc, effectiveIssuer, cardName);

              // Buscar faturas /bills SOMENTE para cartões não-Porto (após as duas barreiras Porto acima)
              // Throttle leve (12h) no modo incremental quando já há bills recentes em cache (protege limite operacional BC)
              const existingTrackedCard = ccPreviewNorm
                ? ((ofState.creditCards || []).find(function (existing) {
                    if (!existing) return false;
                    if (existing.id === ccPreviewNorm.id) return true;
                    return ccPreviewNorm.brand && ccPreviewNorm.brand !== 'default' && existing.brand === ccPreviewNorm.brand;
                  }) || null)
                : null;
              const BILLS_CACHE_MS = 12 * 60 * 60 * 1000;
              const cachedBillsTs = existingTrackedCard && existingTrackedCard.billsUpdatedAt ? Date.parse(existingTrackedCard.billsUpdatedAt) : NaN;
              const useCachedBills = effectiveMode === 'incremental' &&
                existingTrackedCard &&
                Array.isArray(existingTrackedCard.bills) &&
                existingTrackedCard.bills.length > 0 &&
                isFinite(cachedBillsTs) &&
                (Date.now() - cachedBillsTs) < BILLS_CACHE_MS;

              const fetchedBills = useCachedBills
                ? existingTrackedCard.bills
                : await fetchPluggyAccountBills(acc.id);
              if (ccPreviewNorm && fetchedBills.length) {
                ccPreviewNorm.bills = mergeCreditCardBills(ccPreviewNorm.bills, fetchedBills);
                ccPreviewNorm.billsUpdatedAt = useCachedBills ? existingTrackedCard.billsUpdatedAt : new Date().toISOString();
                const latestBill = ccPreviewNorm.bills[ccPreviewNorm.bills.length - 1];
                const latestWithClose = ccPreviewNorm.bills.slice().reverse().find(function (bl) { return Boolean(bl && bl.closeDate); });
                const cycleOv = (ofState && ofState.cardCycles && ccPreviewNorm.brand) ? ofState.cardCycles[ccPreviewNorm.brand] : null;
                if (!ccPreviewNorm.balanceDueDate && latestBill && latestBill.dueDate) {
                  ccPreviewNorm.balanceDueDate = latestBill.dueDate;
                }
                if (!ccPreviewNorm.balanceCloseDate && latestWithClose && latestWithClose.closeDate) {
                  ccPreviewNorm.balanceCloseDate = latestWithClose.closeDate;
                }
                if (!ccPreviewNorm.apiDueDay && latestBill && latestBill.dueDate) {
                  ccPreviewNorm.apiDueDay = extractDayFromIso(latestBill.dueDate);
                }
                if (!ccPreviewNorm.apiClosingDay && latestWithClose && latestWithClose.closeDate) {
                  ccPreviewNorm.apiClosingDay = extractDayFromIso(latestWithClose.closeDate);
                }
                if (!(cycleOv && cycleOv.manualDue && sanitizeCycleDay(cycleOv.dueDay))) {
                  ccPreviewNorm.dueDay = ccPreviewNorm.dueDay || extractDayFromIso(latestBill && latestBill.dueDate);
                }
                if (!(cycleOv && cycleOv.manualClosing && sanitizeCycleDay(cycleOv.closingDay))) {
                  ccPreviewNorm.closingDay = ccPreviewNorm.closingDay || extractDayFromIso(latestWithClose && latestWithClose.closeDate);
                }
              }

              let cardTxList = [];
              try {
                cardTxList = await fetchPluggyAccountTransactions(acc.id, cardName);
              } catch (cardErr) {
                if (cardErr && /Worker/i.test(String(cardErr.message || ''))) throw cardErr;
                itemFailed = true;
                itemFailReason = String((cardErr && cardErr.message) || cardErr || 'erro ao ler cartão');
                if (!firstItemError) firstItemError = cardErr;
                cardTxList = [];
              }

              let validCardTxCount = 0;
              const thisCardTxs = [];
              cardTxList.forEach(function (tx) {
                if (!tx) return;
                const dateIso = parseFlexibleDate(tx.date);
                if (!dateIso) return;
                const statusUp = String(tx.status || '').trim().toUpperCase();
                if (isRejectedCardTxStatus(statusUp)) return;
                const isPending = statusUp === 'PENDING';

                const amt = parseFlexibleNumber(
                  tx.amountInAccountCurrency != null ? tx.amountInAccountCurrency
                    : (tx.brazilianAmount != null ? tx.brazilianAmount : tx.amount)
                );
                if (amt === null || Math.abs(amt) < 0.005) return;

                const tType = String(tx.type || '').trim().toUpperCase();
                const descClean = decodeHtmlEntities(tx.description || tx.descriptionRaw || 'Compra Cartão').slice(0, 140);

                // Convenção Pluggy em conta CREDIT: DEBIT / amount > 0 = compra; CREDIT / amount < 0 = pagamento/estorno (ignorar)
                const isCreditEntry = tType === 'CREDIT' || (tType !== 'DEBIT' && amt < 0);
                if (isCreditEntry) {
                  if (isCardPaymentDesc(descClean)) ignoredCardPaymentCount++;
                  else ignoredCardRefundCount++;
                  return;
                }

                const inst = extractInstallmentInfo(tx);
                const rawCat = decodeHtmlEntities(tx.category || '').slice(0, 48);
                const ccm = (tx.creditCardMetadata && typeof tx.creditCardMetadata === 'object') ? tx.creditCardMetadata : {};
                const rawForecast = String(ccm.billForecastDate || '').trim();
                let billForecastDate = '';
                if (/^\d{4}-\d{2}$/.test(rawForecast)) {
                  billForecastDate = rawForecast;
                } else {
                  const parsedFc = parseFlexibleDate(rawForecast);
                  if (parsedFc) billForecastDate = parsedFc.slice(0, 7);
                }
                const billPostDate = parseFlexibleDate(ccm.billPostDate) || '';
                const billId = String(ccm.billId || '').trim();
                validCardTxCount++;
                thisCardTxs.push({
                  date: dateIso,
                  amount: round2(Math.abs(amt)),
                  desc: descClean,
                  externalId: String(tx.id || '').trim(),
                  rawCategory: rawCat,
                  categoria: classifyCardTxCategory(descClean, rawCat),
                  cardName: cardName,
                  bank: cardBank,
                  parcelaAtual: inst.parcelaAtual,
                  parcelaTotal: inst.parcelaTotal,
                  isPending: isPending,
                  billId: billId,
                  billForecastDate: billForecastDate,
                  billPostDate: billPostDate
                });
              });

              // Ignorar contas CREDIT inativas/zeradas (0 compras e fatura R$ 0,00), exceto cartão já rastreado no modo incremental (permite zerar fatura paga)
              const cardAlreadyTracked = Boolean(ccPreviewNorm && (ofState.creditCards || []).some(function (existing) {
                if (!existing) return false;
                if (existing.id === ccPreviewNorm.id) return true;
                return ccPreviewNorm.brand && ccPreviewNorm.brand !== 'default' && existing.brand === ccPreviewNorm.brand;
              }));
              if (validCardTxCount === 0 && (!ccPreviewNorm || ccPreviewNorm.currentBill <= 0.005) && !(effectiveMode === 'incremental' && cardAlreadyTracked)) {
                continue;
              }

              thisCardTxs.forEach(function (ctx) { collectedCardTxs.push(ctx); });
              if (ccPreviewNorm) {
                ccPreviewNorm.txCount = validCardTxCount;
                collectedCreditCards.push(ccPreviewNorm);
              }
              continue;
            }

            if (!isAllowedBankAccount(acc)) {
              ignoredCreditCount++;
              continue;
            }

            const bankName = resolveEffectiveBankName(acc, itemEffectiveBank || connectorName, 'Conta Pluggy');
            const bankBrand = resolveCardBrand(bankName + ' ' + itemEffectiveBank);
            const bal = parseFlexibleNumber(acc.balance);

            // 3. Buscar transações de conta BANK via /v2/transactions (paginação por cursor)
            const txList = await fetchPluggyAccountTransactions(acc.id, bankName);

            let validTxCount = 0;
            const thisAccTxs = [];
            txList.forEach(function (tx) {
              if (!tx) return;
              const dateIso = parseFlexibleDate(tx.date);
              if (!dateIso) return;
              const statusUp = String(tx.status || '').trim().toUpperCase();
              const isFuturePending = statusUp === 'PENDING' && dateIso > todayStr;
              if (!isFuturePending && isIgnoredTxStatus(tx.status)) return;

              let amt = parseFlexibleNumber(
                tx.amountInAccountCurrency != null ? tx.amountInAccountCurrency
                  : (tx.brazilianAmount != null ? tx.brazilianAmount : tx.amount)
              );
              if (amt === null || Math.abs(amt) < 0.005) return;

              const tType = String(tx.type || '').toUpperCase();
              if (tType === 'DEBIT') amt = -Math.abs(amt);
              else if (tType === 'CREDIT') amt = Math.abs(amt);

              validTxCount++;
              thisAccTxs.push({
                date: dateIso,
                amount: amt,
                desc: decodeHtmlEntities(tx.description || tx.descriptionRaw || 'Transação Pluggy').slice(0, 140),
                externalId: String(tx.id || '').trim(),
                rawCategory: decodeHtmlEntities(tx.category || '').slice(0, 32),
                bank: bankName,
                isFuturePending: isFuturePending
              });
            });

            // Ignorar conta BANK vazia do Porto Bank (0 transações e saldo 0/null)
            if (bankBrand === 'porto' && validTxCount === 0 && (bal === null || Math.abs(bal) <= 0.005)) {
              continue;
            }

            thisAccTxs.forEach(function (atx) { collectedTxs.push(atx); });

            if (bal !== null) {
              totalRealBalance = round2(totalRealBalance + bal);
              hasRealBalance = true;
            }

            const subUp = String(acc.subtype || '').toUpperCase();
            const friendlySub = subUp === 'SAVINGS_ACCOUNT' ? 'Poupança' : 'Conta Corrente';

            collectedAccounts.push({
              id: 'acc_pluggy_' + hashStr(String(acc.id)).slice(0, 16),
              source: 'pluggy',
              bank: bankName,
              name: decodeHtmlEntities(acc.name || friendlySub).slice(0, 32),
              acctMask: maskAccountNumber(acc.number),
              type: 'CHECKING',
              balance: bal,
              balanceDate: todayStr,
              txCount: validTxCount,
              updatedAt: new Date().toISOString()
            });
          }

          // 4. Buscar Investimentos (resiliente: nunca quebra contas correntes)
          try {
            let invPage = 1;
            let invTotalPages = 1;
            while (invPage <= invTotalPages && invPage <= 5) {
              const invUrl = baseUrl + '/investments?itemId=' + encodeURIComponent(itemId) + '&pageSize=500&page=' + invPage;
              const invRes = await fetch(invUrl, {
                method: 'GET',
                headers: buildPluggyHeaders({ 'X-API-KEY': apiKey })
              });
              if (!invRes.ok) {
                if (invRes.status === 403) {
                  try {
                    const errBody = await invRes.text();
                    if (/Rota\s+n[aã]o\s+permitida/i.test(errBody)) workerNeedsUpdate = true;
                  } catch (e2) {}
                }
                break;
              }
              const invJson = await invRes.json();
              const invResults = Array.isArray(invJson && invJson.results) ? invJson.results : [];
              const fallbackInvInst = itemEffectiveBank || (!isGenericConnectorName(connectorName) ? connectorName : '');
              invResults.forEach(function (inv) {
                const norm = normalizePluggyInvestment(inv, fallbackInvInst || 'Meu Pluggy', 'pluggy');
                if (norm) collectedInvestments.push(norm);
              });
              invTotalPages = Math.max(1, Number(invJson && invJson.totalPages) || 1);
              invPage++;
            }
          } catch (e) {}

          // 5. Buscar Empréstimos (resiliente: nunca quebra contas correntes)
          try {
            let loanPage = 1;
            let loanTotalPages = 1;
            while (loanPage <= loanTotalPages && loanPage <= 5) {
              const loanUrl = baseUrl + '/loans?itemId=' + encodeURIComponent(itemId) + '&pageSize=500&page=' + loanPage;
              const loanRes = await fetch(loanUrl, {
                method: 'GET',
                headers: buildPluggyHeaders({ 'X-API-KEY': apiKey })
              });
              if (!loanRes.ok) {
                if (loanRes.status === 403) {
                  try {
                    const errBody = await loanRes.text();
                    if (/Rota\s+n[aã]o\s+permitida/i.test(errBody)) workerNeedsUpdate = true;
                  } catch (e2) {}
                }
                break;
              }
              const loanJson = await loanRes.json();
              const loanResults = Array.isArray(loanJson && loanJson.results) ? loanJson.results : [];
              const fallbackLoanInst = itemEffectiveBank || (!isGenericConnectorName(connectorName) ? connectorName : '');
              loanResults.forEach(function (ln) {
                const norm = normalizePluggyLoan(ln, fallbackLoanInst || 'Meu Pluggy', 'pluggy');
                if (norm) collectedLoans.push(norm);
              });
              loanTotalPages = Math.max(1, Number(loanJson && loanJson.totalPages) || 1);
              loanPage++;
            }
          } catch (e) {}
        } catch (itemErr) {
          if (itemErr && /Cloudflare Worker/i.test(String(itemErr.message || ''))) {
            throw itemErr;
          }
          itemFailed = true;
          itemFailReason = String((itemErr && itemErr.message) || itemErr || 'erro de rede');
          if (!firstItemError) firstItemError = itemErr;
        }

        if (itemFailed) {
          failedItems.push({ itemId: itemId, label: itemLabel, reason: itemFailReason });
        }
      }

      const consolidatedCards = consolidateCreditCardsList(collectedCreditCards);
      const hasAnyCollected = Boolean(
        collectedAccounts.length ||
        consolidatedCards.length ||
        collectedTxs.length ||
        collectedCardTxs.length ||
        collectedInvestments.length ||
        collectedLoans.length
      );

      if (!hasAnyCollected && failedItems.length > 0) {
        if (firstItemError) throw firstItemError;
        throw new Error('Falha ao buscar contas do Meu Pluggy (' + failedItems[0].reason + ').');
      }

      if (!hasAnyCollected) {
        if (ignoredCreditCount > 0) {
          setPluggyStatus(
            'err',
            'Apenas ' + ignoredCreditCount + ' conta(s) de Cartão de Crédito foram retornadas e ignoradas (ative "Importar compras de Cartão de Crédito" para incluí-las).'
          );
        } else {
          setPluggyStatus('err', 'Nenhuma conta, cartão, investimento ou empréstimo retornado para os Item IDs informados.');
        }
        return;
      }

      const allItemsSucceeded = failedItems.length === 0;
      const payload = {
        source: 'pluggy',
        syncMode: effectiveMode,
        allItemsSucceeded: allItemsSucceeded,
        failedItems: failedItems,
        label: 'Meu Pluggy (desde ' + formatDateBR(fromDate) + ')',
        accounts: collectedAccounts,
        creditCards: consolidatedCards,
        transactions: collectedTxs,
        cardTransactions: collectedCardTxs,
        investments: collectedInvestments,
        loans: collectedLoans,
        realBalance: hasRealBalance ? totalRealBalance : null,
        suggestInvert: false,
        ignoredCreditCount: ignoredCreditCount,
        ignoredCardPaymentCount: ignoredCardPaymentCount,
        ignoredCardRefundCount: ignoredCardRefundCount,
        workerNeedsUpdate: workerNeedsUpdate,
        fromDate: fromDate,
        toDate: toDate
      };

      if (shouldDirectApply) {
        const rows = preparePreviewTransactions(collectedTxs, false);
        const ccRows = preparePreviewCardTransactions(collectedCardTxs);
        const b = bridge();
        const existingCaixinhaIds = new Set(
          ((b && b.getState && Array.isArray(b.getState().caixinhas)) ? b.getState().caixinhas : [])
            .map(function (c) { return String(c && c.id || ''); })
        );
        const linkedInvItems = collectedInvestments
          .filter(function (inv) { return inv && existingCaixinhaIds.has(String(inv.caixinhaId || '')); })
          .map(function (inv) { return { inv: inv, selected: true }; });

        const commitRes = commitImport(payload, rows, ccRows, linkedInvItems, [], false, {
          silentFeedback: true,
          skipCloseModal: true
        }) || {};

        const normalCount = (commitRes.normalAdded || 0) + (commitRes.normalUpdated || 0);
        const transferCount = (commitRes.transferAdded || 0) + (commitRes.transferUpdated || 0);
        const ccCount = (commitRes.ccAdded || 0) + (commitRes.ccUpdated || 0);
        const totalNew = normalCount + transferCount + ccCount;
        const workerHint = workerNeedsUpdate ? ' (Atualize o Cloudflare Worker para incluir Faturas /bills, Investimentos e Empréstimos.)' : '';

        if (!allItemsSucceeded) {
          const failDetail = failedItems.map(function (f) { return f.label + ' (' + f.reason + ')'; }).join('; ');
          const partialParts = [];
          if (normalCount > 0) partialParts.push('+' + normalCount + ' lançamento(s)');
          if (transferCount > 0) partialParts.push(transferCount + ' transferência(s) interna(s)');
          if (ccCount > 0) partialParts.push(ccCount + ' compra(s) no cartão');
          const partialSummary = partialParts.length ? (partialParts.join(', ') + ' aplicados dos demais bancos. ') : '';
          const warnMsg =
            '⚠️ Atualização parcial (' + failedItems.length + ' de ' + cfg.itemIds.length + ' item(ns) falharam: ' + failDetail + '). ' +
            partialSummary +
            'A data da última atualização foi mantida em ' + formatDateBR(prevLastSyncDate) + ' para não pular lançamentos na próxima tentativa.';
          setPluggyStatus('err', warnMsg);
        } else if (totalNew === 0) {
          const upToDateMsg =
            '✓ Tudo em dia! Nenhum lançamento novo desde ' + formatDateBR(prevLastSyncDate) +
            ' • Saldos atualizados (busca a partir de ' + formatDateBR(fromDate) + ').' + workerHint;
          setPluggyStatus('ok', upToDateMsg);
        } else {
          const incParts = [];
          if (normalCount > 0) incParts.push('+' + normalCount + ' lançamento(s)');
          if (transferCount > 0) incParts.push(transferCount + ' transferência(s) interna(s)');
          if (ccCount > 0) incParts.push(ccCount + ' compra(s) no cartão');
          const incMsg =
            '✓ Atualização incremental concluída (desde ' + formatDateBR(fromDate) + '): ' +
            incParts.join(', ') + ' • Saldos atualizados.' + workerHint;
          setPluggyStatus('ok', incMsg);
        }

        return {
          mode: effectiveMode,
          directApplied: true,
          allItemsSucceeded: allItemsSucceeded,
          failedItems: failedItems,
          fromDate: fromDate,
          summary: commitRes
        };
      }

      const summaryParts = [];
      if (collectedAccounts.length) summaryParts.push(collectedAccounts.length + ' conta(s)');
      if (collectedTxs.length) summaryParts.push(collectedTxs.length + ' lanç.');
      if (consolidatedCards.length) summaryParts.push(consolidatedCards.length + ' cartão(ões)');
      if (collectedCardTxs.length) summaryParts.push(collectedCardTxs.length + ' compra(s) cartão');
      if (collectedInvestments.length) summaryParts.push(collectedInvestments.length + ' invest.');
      if (collectedLoans.length) summaryParts.push(collectedLoans.length + ' emprést.');

      if (!allItemsSucceeded) {
        const failDetailPrev = failedItems.map(function (f) { return f.label + ' (' + f.reason + ')'; }).join('; ');
        setPluggyStatus(
          'err',
          '⚠️ Sincronização parcial (' + failedItems.length + ' item(ns) falharam: ' + failDetailPrev + '). Revise os demais dados na prévia — a data da última atualização será mantida para não pular lançamentos.'
        );
      } else {
        setPluggyStatus(
          'ok',
          'Dados carregados do Meu Pluggy (' + summaryParts.join(' • ') + ' • a partir de ' + formatDateBR(fromDate) + ' até próximos lançamentos). Revise na prévia.'
        );
      }
      openPreviewModal(payload);
      return {
        mode: effectiveMode,
        directApplied: false,
        allItemsSucceeded: allItemsSucceeded,
        failedItems: failedItems,
        fromDate: fromDate
      };
    } catch (err) {
      const msg = String(err && err.message ? err.message : err);
      const isCorsOrNet = err instanceof TypeError || /Failed to fetch|NetworkError|Load failed|CORS/i.test(msg);
      if (isCorsOrNet) {
        setPluggyStatus(
          'err',
          'Conexão bloqueada pelo navegador (CORS) ou indisponível. No PWA, configure o Proxy HTTPS gratuito (Cloudflare Worker em "Configurar Meu Pluggy") ou importe o extrato OFX/CSV localmente.'
        );
      } else {
        setPluggyStatus('err', msg);
      }
    } finally {
      pluggyBusy = false;
      updatePluggyControls(loadOfConfig());
    }
  }

  // ===== SANDBOX OPEN FINANCE (DADOS REALISTAS BR) =====
  function runSandbox() {
    const today = getTodayStr();
    const fromDate = loadOfConfig().fromDate || getDefaultFromDate();
    const parts = today.split('-').map(Number);
    const y = parts[0];
    const m = parts[1];
    const dToday = parts[2];

    function dayClamped(targetDay) {
      const d = Math.max(1, Math.min(targetDay, dToday));
      return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    }

    const ymTag = y + String(m).padStart(2, '0');
    const prevDecDate = getDefaultFromDate();
    const futureSchedDate = addDaysIso(today, 5);

    // Simula contas BANK + 3 cartões de crédito (Nubank, Itaú e Mercado Pago) com cores distintas por emissor
    const rawSandboxAccounts = [
      {
        id: 'sandbox_nubank_chk',
        type: 'BANK',
        subtype: 'CHECKING_ACCOUNT',
        bank: 'Nubank (Sandbox)',
        name: 'Conta Corrente',
        number: '00014821',
        balance: 2485.40,
        txCount: 8
      },
      {
        id: 'sandbox_itau_chk',
        type: 'BANK',
        subtype: 'CHECKING_ACCOUNT',
        bank: 'Itaú (Sandbox)',
        name: 'Conta Corrente',
        number: '99129037',
        balance: 1640.60,
        txCount: 5
      },
      {
        id: 'sandbox_nubank_cc',
        type: 'CREDIT',
        subtype: 'CREDIT_CARD',
        bank: 'Nubank',
        name: 'Cartão Ultravioleta',
        number: '55029911',
        balance: 1890.00,
        creditData: {
          level: 'Ultravioleta Black',
          creditLimit: 12000.00,
          availableCreditLimit: 10110.00,
          balanceCloseDate: addDaysIso(today, 6),
          balanceDueDate: addDaysIso(today, 13)
        },
        txCount: 4
      },
      {
        id: 'sandbox_itau_cc',
        type: 'CREDIT',
        subtype: 'CREDIT_CARD',
        bank: 'Itaú',
        name: 'Itaú Personnalité Visa Infinite',
        number: '45324420',
        balance: 1245.90,
        creditData: {
          level: 'Visa Infinite',
          creditLimit: 15000.00,
          availableCreditLimit: 13754.10,
          balanceCloseDate: addDaysIso(today, 9),
          balanceDueDate: addDaysIso(today, 16)
        },
        txCount: 3
      },
      {
        id: 'sandbox_mp_cc',
        type: 'CREDIT',
        subtype: 'CREDIT_CARD',
        bank: 'Mercado Pago',
        name: 'Cartão Mercado Pago Visa',
        number: '49167731',
        balance: 489.50,
        creditData: {
          level: 'Visa Gold',
          creditLimit: 5000.00,
          availableCreditLimit: 4510.50,
          balanceCloseDate: addDaysIso(today, 4),
          balanceDueDate: addDaysIso(today, 11)
        },
        txCount: 2
      }
    ];

    const allowCreditCards = ofState.importCreditCards !== false;
    const accounts = [];
    const creditCards = [];
    let ignoredCreditCount = 0;
    let totalRealBal = 0;
    rawSandboxAccounts.forEach(function (rawAcc) {
      if (isCreditAccount(rawAcc)) {
        if (allowCreditCards) {
          const ccObj = normalizePluggyCreditCard(rawAcc, rawAcc.bank, 'sandbox', rawAcc.txCount);
          if (ccObj) creditCards.push(ccObj);
        } else {
          ignoredCreditCount++;
        }
        return;
      }
      if (!isAllowedBankAccount(rawAcc)) {
        ignoredCreditCount++;
        return;
      }
      totalRealBal = round2(totalRealBal + Number(rawAcc.balance || 0));
      accounts.push({
        id: 'acc_' + rawAcc.id,
        source: 'sandbox',
        bank: rawAcc.bank,
        name: rawAcc.name,
        acctMask: maskAccountNumber(rawAcc.number),
        type: 'CHECKING',
        balance: rawAcc.balance,
        balanceDate: today,
        txCount: rawAcc.txCount,
        updatedAt: new Date().toISOString()
      });
    });

    const rawSandboxCardTxs = [
      { id: 'sbx_cc_' + ymTag + '_nu_1', date: dayClamped(2), amount: 289.90, type: 'DEBIT', status: 'POSTED', description: 'Amazon.com.br — Teclado Mecânico', category: 'Online Shopping', cardName: 'Nubank', bank: 'Nubank', creditCardMetadata: { installmentNumber: 3, totalInstallments: 6 } },
      { id: 'sbx_cc_' + ymTag + '_nu_2', date: dayClamped(4), amount: 64.50, type: 'DEBIT', status: 'POSTED', description: 'iFood *Burger Gourmet', category: 'Restaurants', cardName: 'Nubank', bank: 'Nubank' },
      { id: 'sbx_cc_' + ymTag + '_nu_3', date: dayClamped(7), amount: 34.90, type: 'DEBIT', status: 'POSTED', description: 'Spotify Premium Família', category: 'Streaming', cardName: 'Nubank', bank: 'Nubank' },
      { id: 'sbx_cc_' + ymTag + '_nu_pay', date: dayClamped(5), amount: -985.50, type: 'CREDIT', status: 'POSTED', description: 'Pagamento recebido — Fatura Nubank', category: 'Credit Card Payment', cardName: 'Nubank', bank: 'Nubank' },
      { id: 'sbx_cc_' + ymTag + '_it_1', date: dayClamped(3), amount: 428.40, type: 'DEBIT', status: 'POSTED', description: 'Pão de Açúcar Supermercado', category: 'Groceries', cardName: 'Itaú', bank: 'Itaú' },
      { id: 'sbx_cc_' + ymTag + '_it_2', date: dayClamped(6), amount: 185.00, type: 'DEBIT', status: 'POSTED', description: 'Posto Shell Select Combustível', category: 'Fuel', cardName: 'Itaú', bank: 'Itaú' },
      { id: 'sbx_cc_' + ymTag + '_it_3', date: dayClamped(10), amount: 119.90, type: 'DEBIT', status: 'PENDING', description: 'Drogasil Farmácia Centro', category: 'Pharmacy', cardName: 'Itaú', bank: 'Itaú' },
      { id: 'sbx_cc_' + ymTag + '_mp_1', date: dayClamped(5), amount: 249.50, type: 'DEBIT', status: 'POSTED', description: 'Mercado Livre *Eletrônicos 2/4', category: 'Shopping', cardName: 'Mercado Pago', bank: 'Mercado Pago', creditCardMetadata: { installmentNumber: 2, totalInstallments: 4 } },
      { id: 'sbx_cc_' + ymTag + '_mp_2', date: dayClamped(8), amount: 48.90, type: 'DEBIT', status: 'POSTED', description: 'Uber *Trip Aeroporto', category: 'Transportation', cardName: 'Mercado Pago', bank: 'Mercado Pago' }
    ];

    const cardTransactions = [];
    let ignoredCardPaymentCount = 0;
    let ignoredCardRefundCount = 0;
    if (allowCreditCards) {
      rawSandboxCardTxs.forEach(function (tx) {
        const isCreditEntry = tx.type === 'CREDIT' || tx.amount < 0;
        if (isCreditEntry) {
          if (isCardPaymentDesc(tx.description)) ignoredCardPaymentCount++;
          else ignoredCardRefundCount++;
          return;
        }
        const inst = extractInstallmentInfo(tx);
        cardTransactions.push({
          date: tx.date,
          amount: round2(Math.abs(tx.amount)),
          desc: tx.description,
          externalId: tx.id,
          rawCategory: tx.category,
          categoria: classifyCardTxCategory(tx.description, tx.category),
          cardName: tx.cardName,
          bank: tx.bank,
          parcelaAtual: inst.parcelaAtual,
          parcelaTotal: inst.parcelaTotal,
          isPending: tx.status === 'PENDING'
        });
      });
    }

    const txs = [
      { date: prevDecDate, amount: 3100.00, desc: '13º Salário — Empresa Tech Brasil Ltda', externalId: 'sbx_' + prevDecDate + '_13s', rawCategory: 'Salário', bank: 'Nubank' },
      { date: dayClamped(1), amount: 4650.00, desc: 'Salário Empresa Tech Brasil Ltda', externalId: 'sbx_' + ymTag + '_sal', rawCategory: 'Salário', bank: 'Nubank' },
      { date: dayClamped(2), amount: -1350.00, desc: 'Pix enviado — Aluguel Residencial', externalId: 'sbx_' + ymTag + '_alu', rawCategory: 'Moradia', bank: 'Nubank' },
      { date: dayClamped(3), amount: -189.40, desc: 'Enel Energia Elétrica', externalId: 'sbx_' + ymTag + '_ene', rawCategory: 'Contas Fixas', bank: 'Itaú' },
      { date: dayClamped(4), amount: -42.90, desc: 'iFood *Pedido Restaurante', externalId: 'sbx_' + ymTag + '_ifo', rawCategory: 'Alimentação', bank: 'Nubank' },
      { date: dayClamped(5), amount: -985.50, desc: 'Pagamento de fatura Cartão Nubank', externalId: 'sbx_' + ymTag + '_fatnu', rawCategory: '', bank: 'Nubank' },
      { date: dayClamped(6), amount: -28.50, desc: 'Uber *Trip Centro', externalId: 'sbx_' + ymTag + '_ubr', rawCategory: 'Transporte', bank: 'Nubank' },
      { date: dayClamped(7), amount: -348.75, desc: 'Supermercado Carrefour Bairro', externalId: 'sbx_' + ymTag + '_sup', rawCategory: 'Supermercado', bank: 'Itaú' },
      { date: dayClamped(8), amount: 650.00, desc: 'Pix recebido — Projeto Freelance', externalId: 'sbx_' + ymTag + '_pix', rawCategory: 'Pix', bank: 'Itaú' },
      { date: dayClamped(8), amount: -800.00, desc: 'Pix enviado — Transferência para Nubank', externalId: 'sbx_' + ymTag + '_trout', rawCategory: 'Pix', bank: 'Itaú' },
      { date: dayClamped(8), amount: 800.00, desc: 'Transferência recebida pelo Pix — Itaú', externalId: 'sbx_' + ymTag + '_trin', rawCategory: 'Pix', bank: 'Nubank' },
      { date: dayClamped(9), amount: -412.30, desc: 'Pagamento Fatura Mercado Pago', externalId: 'sbx_' + ymTag + '_fatmp', rawCategory: '', bank: 'Itaú' },
      { date: dayClamped(10), amount: -350.00, desc: 'Caixinha Reserva de Emergência Nubank', externalId: 'sbx_' + ymTag + '_cx', rawCategory: 'Reserva', bank: 'Nubank' },
      { date: dayClamped(11), amount: -55.90, desc: 'Netflix Assinatura Mensal', externalId: 'sbx_' + ymTag + '_ntf', rawCategory: 'Assinaturas', bank: 'Nubank' },
      { date: futureSchedDate, amount: -215.00, desc: 'Agendamento Débito Automático — Internet Fibra', externalId: 'sbx_' + ymTag + '_fut', rawCategory: 'Contas Fixas', bank: 'Itaú', isFuturePending: true }
    ];

    const investments = [
      normalizePluggyInvestment({
        id: 'sbx_inv_rdb_nubank',
        name: 'RDB Resgate Imediato Nubank',
        type: 'FIXED_INCOME',
        subtype: 'RDB',
        institution: { name: 'Nubank' },
        number: '88201944',
        balance: 6420.80,
        amountOriginal: 6000.00,
        amountProfit: 420.80,
        rate: 100,
        rateType: 'CDI',
        status: 'ACTIVE',
        date: today
      }, 'Nubank', 'sandbox'),
      normalizePluggyInvestment({
        id: 'sbx_inv_tesouro_itau',
        name: 'Tesouro Selic 2029',
        type: 'FIXED_INCOME',
        subtype: 'TREASURY',
        institution: { name: 'Itaú' },
        number: '77410293',
        balance: 4890.50,
        amountOriginal: 4500.00,
        amountProfit: 390.50,
        rate: 100,
        rateType: 'SELIC',
        dueDate: '2029-03-01',
        status: 'ACTIVE',
        date: today
      }, 'Itaú', 'sandbox')
    ].filter(Boolean);

    const nextLoanDue = addDaysIso(today, 12);
    const loans = [
      normalizePluggyLoan({
        id: 'sbx_loan_itau_cp',
        productName: 'Crédito Pessoal Itaú',
        type: 'PERSONAL_LOAN',
        institution: { name: 'Itaú' },
        contractNumber: '003419884512',
        contractAmount: 12000.00,
        CET: 0.285,
        nextDueDate: nextLoanDue,
        dueDate: addMonthsIso(nextLoanDue, 11),
        installments: {
          totalNumberOfInstallments: 24,
          paidInstallments: 12,
          contractRemainingNumber: 12,
          pastDueInstallments: 0,
          balloonPayments: []
        },
        payments: {
          contractOutstandingBalance: 6480.00,
          releases: [
            { paidDate: addMonthsIso(nextLoanDue, -1), paidAmount: 589.40, isOverParcelPayment: false }
          ]
        }
      }, 'Itaú', 'sandbox'),
      // Contrato já quitado — deve ser descartado automaticamente por normalizePluggyLoan!
      normalizePluggyLoan({
        id: 'sbx_loan_nubank_quitado',
        productName: 'Empréstimo Quitado Nubank',
        type: 'PERSONAL_LOAN',
        status: 'PAID_OFF',
        institution: { name: 'Nubank' },
        contractNumber: '009912340000',
        contractAmount: 5000.00,
        installments: {
          totalNumberOfInstallments: 12,
          paidInstallments: 12,
          contractRemainingNumber: 0,
          pastDueInstallments: 0
        },
        payments: {
          contractOutstandingBalance: 0
        }
      }, 'Nubank', 'sandbox')
    ].filter(Boolean);

    showLocalFeedback('', '');
    openPreviewModal({
      source: 'sandbox',
      label: 'Sandbox Open Finance (a partir de ' + formatDateBR(fromDate) + ' até próximos lançamentos)',
      accounts: accounts,
      creditCards: creditCards,
      transactions: txs,
      cardTransactions: cardTransactions,
      investments: investments,
      loans: loans,
      realBalance: totalRealBal,
      suggestInvert: false,
      ignoredCreditCount: ignoredCreditCount,
      ignoredCardPaymentCount: ignoredCardPaymentCount,
      ignoredCardRefundCount: ignoredCardRefundCount,
      fromDate: fromDate
    });
  }

  // ===== MODAL HELPERS =====
  function openModal(title, bodyHtml) {
    const md = document.getElementById('modalOpenFinance');
    const tEl = document.getElementById('modalOfTitle');
    const bEl = document.getElementById('modalOfBody');
    if (!md || !tEl || !bEl) return null;
    tEl.textContent = title;
    bEl.innerHTML = bodyHtml;
    md.classList.add('open');
    return bEl;
  }

  function closeModal() {
    const md = document.getElementById('modalOpenFinance');
    if (md) md.classList.remove('open');
  }

  // ===== HELPERS DE CONVERSÃO (INVESTIMENTOS -> CAIXINHAS / EMPRÉSTIMOS -> REGRAS) =====
  function buildCaixinhaPayloadFromInvestment(inv) {
    const labelName = inv.institution && inv.name.toLowerCase().indexOf(inv.institution.toLowerCase()) === -1
      ? (inv.name + ' (' + inv.institution + ')')
      : inv.name;
    return {
      id: inv.caixinhaId,
      name: labelName.slice(0, 64),
      balance: round2(inv.balance),
      goal: 0,
      cor: '#2563eb',
      criadoEm: inv.updatedAt || new Date().toISOString()
    };
  }

  function buildRuleFromLoan(loan, mode) {
    if (!loan || !loan.ruleId) return null;
    let amt = round2(loan.installmentAmount > 0.005 ? loan.installmentAmount : 0);
    if (amt <= 0.005 && loan.outstandingBalance > 0.005) {
      if (loan.remainingInstallments > 1) {
        amt = round2(loan.outstandingBalance / loan.remainingInstallments);
      } else {
        amt = round2(loan.outstandingBalance);
      }
    }
    if (amt <= 0.005) return null;
    const isInstallments = mode === 'installments' && loan.remainingInstallments > 1;
    const instCount = isInstallments ? Math.min(120, Math.max(2, Number(loan.remainingInstallments) || 2)) : 1;
    const descBase = 'Parcela ' + loan.name + (loan.institution && loan.name.toLowerCase().indexOf(loan.institution.toLowerCase()) === -1 ? (' — ' + loan.institution) : '');
    return {
      id: loan.ruleId,
      pilar: 'saida',
      desc: descBase.slice(0, 140),
      amount: amt,
      startDate: loan.nextDueDate || getTodayStr(),
      freq: isInstallments ? 'installments' : 'once',
      installments: instCount,
      parcelaAtual: 1,
      categoria: 'Empréstimos',
      criadoEm: new Date().toISOString()
    };
  }

  function syncInvestmentsToCaixinhas(invList, opts) {
    const b = bridge();
    if (!b || typeof b.upsertCaixinhas !== 'function') return { addedCount: 0, updatedCount: 0, skippedCount: 0 };
    const payloads = (invList || []).filter(Boolean).map(buildCaixinhaPayloadFromInvestment);
    if (!payloads.length) return { addedCount: 0, updatedCount: 0, skippedCount: 0 };
    return b.upsertCaixinhas(payloads, opts || {});
  }

  function importLoanInstallmentsToRules(loanListWithMode, opts) {
    const b = bridge();
    if (!b || typeof b.importRules !== 'function') return { addedCount: 0, updatedCount: 0, skippedCount: 0 };
    const rules = (loanListWithMode || [])
      .map(function (entry) { return buildRuleFromLoan(entry.loan, entry.mode); })
      .filter(Boolean);
    if (!rules.length) return { addedCount: 0, updatedCount: 0, skippedCount: 0 };
    return b.importRules(rules, {
      replaceExistingIds: true,
      silent: Boolean(opts && opts.silent)
    });
  }

  // ===== MODAL: PRÉVIA (4 ABAS), DEDUPLICAÇÃO E CONCILIAÇÃO =====
  function openPreviewModal(payload) {
    const b = bridge();
    const existingCaixinhaIds = new Set(
      ((b && b.getState && Array.isArray(b.getState().caixinhas)) ? b.getState().caixinhas : [])
        .map(function (c) { return String(c && c.id || ''); })
    );
    const existingRuleIds = new Set(
      ((b && b.getState && Array.isArray(b.getState().rules)) ? b.getState().rules : [])
        .map(function (r) { return String(r && r.id || ''); })
    );

    let invertSigns = Boolean(payload.suggestInvert);
    const userSelectedOverrides = {};
    const userPilarOverrides = {};

    function rebuildRows() {
      const next = preparePreviewTransactions(payload.transactions || [], invertSigns);
      next.forEach(function (r) {
        if (Object.prototype.hasOwnProperty.call(userSelectedOverrides, r.origIdx)) {
          r.selected = userSelectedOverrides[r.origIdx];
        }
        if (!r.isInternalTransfer && Object.prototype.hasOwnProperty.call(userPilarOverrides, r.origIdx)) {
          r.pilar = userPilarOverrides[r.origIdx];
        }
      });
      return next;
    }

    let rows = rebuildRows();
    const ccRows = preparePreviewCardTransactions(payload.cardTransactions || []);

    const invItems = (Array.isArray(payload.investments) ? payload.investments : []).map(function (inv) {
      return {
        inv: inv,
        selected: true,
        existsInCaixinhas: existingCaixinhaIds.has(String(inv.caixinhaId || ''))
      };
    });

    const loanItems = (Array.isArray(payload.loans) ? payload.loans : []).map(function (loan) {
      return {
        loan: loan,
        selected: true,
        mode: loan.remainingInstallments > 1 ? 'installments' : 'next',
        existsInRules: existingRuleIds.has(String(loan.ruleId || ''))
      };
    });

    let activePreviewTab = rows.length > 0
      ? 'tx'
      : (ccRows.length > 0 ? 'cc' : (invItems.length > 0 ? 'inv' : (loanItems.length > 0 ? 'loan' : 'tx')));

    const scrollPositions = { tx: 0, cc: 0, inv: 0, loan: 0 };
    let lastRenderedTab = null;
    const hasRealBalance = payload.realBalance !== null && payload.realBalance !== undefined && isFinite(Number(payload.realBalance));
    let reconcileChecked = hasRealBalance;

    const bodyEl = openModal('Prévia da Importação — ' + payload.label, '');
    if (!bodyEl) return;

    function computeSummary() {
      let txSelCount = 0;
      let dupCount = 0;
      let sumIn = 0;
      let sumOut = 0;
      let sumEco = 0;
      let sumTransfer = 0;
      let transferSelCount = 0;
      let transferTotal = 0;
      rows.forEach(function (r) {
        if (r.isDuplicate) dupCount++;
        if (r.pilar === 'transfer') transferTotal++;
        if (!r.selected) return;
        txSelCount++;
        // Transferência Interna: contada à parte, NUNCA em Entradas/Saídas/Economias
        if (r.pilar === 'transfer') {
          transferSelCount++;
          sumTransfer += r.absAmount;
        } else if (r.pilar === 'entrada') sumIn += r.absAmount;
        else if (r.pilar === 'economia') sumEco += r.absAmount;
        else sumOut += r.absAmount;
      });

      let ccSelCount = 0;
      let ccDupCount = 0;
      let ccUpgradeCount = 0;
      let ccSelSum = 0;
      ccRows.forEach(function (r) {
        if (r.isDuplicate) ccDupCount++;
        if (r.isPendingUpgrade) ccUpgradeCount++;
        if (!r.selected) return;
        ccSelCount++;
        ccSelSum += r.absAmount;
      });

      let invSelCount = 0;
      let invSelSum = 0;
      let invNewCount = 0;
      let invUpdCount = 0;
      invItems.forEach(function (item) {
        if (!item.selected) return;
        invSelCount++;
        invSelSum += Number(item.inv.balance) || 0;
        if (item.existsInCaixinhas) invUpdCount++;
        else invNewCount++;
      });

      let loanSelCount = 0;
      let loanDebtSum = 0;
      let loanInstSum = 0;
      loanItems.forEach(function (item) {
        loanDebtSum += Number(item.loan.outstandingBalance) || 0;
        if (!item.selected) return;
        loanSelCount++;
        loanInstSum += Number(item.loan.installmentAmount) || 0;
      });

      return {
        txTotal: rows.length,
        txSelCount: txSelCount,
        dupCount: dupCount,
        sumIn: round2(sumIn),
        sumOut: round2(sumOut),
        sumEco: round2(sumEco),
        sumTransfer: round2(sumTransfer),
        transferSelCount: transferSelCount,
        transferTotal: transferTotal,
        ccTotal: ccRows.length,
        ccSelCount: ccSelCount,
        ccDupCount: ccDupCount,
        ccUpgradeCount: ccUpgradeCount,
        ccSelSum: round2(ccSelSum),
        invTotal: invItems.length,
        invSelCount: invSelCount,
        invSelSum: round2(invSelSum),
        invNewCount: invNewCount,
        invUpdCount: invUpdCount,
        loanTotal: loanItems.length,
        loanSelCount: loanSelCount,
        loanDebtSum: round2(loanDebtSum),
        loanInstSum: round2(loanInstSum)
      };
    }

    function renderPreview(restoreFocusSelector) {
      const prevList = document.getElementById('ofPreviewList');
      if (prevList && lastRenderedTab) {
        scrollPositions[lastRenderedTab] = prevList.scrollTop;
      }
      lastRenderedTab = activePreviewTab;

      const s = computeSummary();
      const hasAnyDataToSave =
        (payload.accounts && payload.accounts.length > 0) ||
        (payload.creditCards && payload.creditCards.length > 0) ||
        invItems.length > 0 ||
        loanItems.length > 0;
      const canSubmit = s.txSelCount > 0 || s.ccSelCount > 0 || s.invSelCount > 0 || s.loanSelCount > 0 || (hasRealBalance && reconcileChecked) || hasAnyDataToSave;

      let creditBannerHtml = '';
      if (ccRows.length > 0 || (payload.creditCards && payload.creditCards.length > 0)) {
        const ignParts = [];
        if (payload.ignoredCardPaymentCount > 0) ignParts.push(payload.ignoredCardPaymentCount + ' pagamento(s) de fatura');
        if (payload.ignoredCardRefundCount > 0) ignParts.push(payload.ignoredCardRefundCount + ' estorno(s)/crédito(s)');
        creditBannerHtml =
          '<div class="of-notice-info">' +
            '💳 Compras de <strong>Cartão de Crédito</strong> entram no pilar exclusivo <strong>Cartão</strong> (não alteram o saldo da conta corrente — zero dupla contagem).' +
            (ignParts.length ? (' <strong>Ignorados automaticamente: ' + esc(ignParts.join(' e ')) + '.</strong>') : '') +
          '</div>';
      } else if (Number(payload.ignoredCreditCount || 0) > 0) {
        creditBannerHtml =
          '<div class="of-notice-info">' +
            '🛡️ Transações de cartão de crédito ignoradas conforme configuração atual' +
            ' <strong>(' + payload.ignoredCreditCount + ' conta(s) de cartão ignorada(s))</strong>.' +
          '</div>';
      }

      const workerWarnHtml = payload.workerNeedsUpdate
        ? (
          '<div class="of-notice-info is-warn">' +
            '⚠️ Seu Cloudflare Worker retornou <strong>403 (Rota não permitida)</strong> para <code>/bills</code>, <code>/investments</code> ou <code>/loans</code>. Atualize o código do Worker em <strong>Configurar Meu Pluggy</strong> e faça Deploy para habilitar Faturas (/bills), Investimentos e Empréstimos.' +
          '</div>'
        )
        : '';

      const partialFailWarnHtml = (payload.allItemsSucceeded === false && Array.isArray(payload.failedItems) && payload.failedItems.length > 0)
        ? (
          '<div class="of-notice-info is-warn">' +
            '⚠️ <strong>Sincronização parcial:</strong> ' + esc(String(payload.failedItems.length)) + ' conexão(ões) falharam (' +
            esc(payload.failedItems.map(function (f) { return f.label + ': ' + f.reason; }).join('; ')) +
            '). Ao confirmar, a data da última atualização será mantida para não pular lançamentos na próxima tentativa.' +
          '</div>'
        )
        : '';

      const existingRulesCount = (b && b.getState && Array.isArray(b.getState().rules)) ? b.getState().rules.length : 0;
      const totalNewRulesCount = existingRulesCount + s.txSelCount + s.ccSelCount;
      const sheetsLimitWarnHtml = (totalNewRulesCount > 1200)
        ? (
          '<div class="of-notice-info is-warn">' +
            '⚠️ Este lote deixará o Financeiro com cerca de <strong>' + totalNewRulesCount + ' lançamentos</strong>. Se você usa sincronização com o <strong>Google Sheets</strong>, atualize seu <code>Code.gs</code> para o novo limite de <strong>2,5 MB</strong>.' +
          '</div>'
        )
        : '';

      const tabsHtml =
        '<div class="of-preview-tabs" role="tablist" aria-label="Abas da prévia Open Finance">' +
          '<button type="button" class="of-ptab' + (activePreviewTab === 'tx' ? ' active' : '') + '" role="tab" aria-selected="' + (activePreviewTab === 'tx' ? 'true' : 'false') + '" data-ptab="tx">Conta (' + s.txTotal + ')</button>' +
          '<button type="button" class="of-ptab' + (activePreviewTab === 'cc' ? ' active' : '') + '" role="tab" aria-selected="' + (activePreviewTab === 'cc' ? 'true' : 'false') + '" data-ptab="cc">💳 Cartões (' + s.ccTotal + ')</button>' +
          '<button type="button" class="of-ptab' + (activePreviewTab === 'inv' ? ' active' : '') + '" role="tab" aria-selected="' + (activePreviewTab === 'inv' ? 'true' : 'false') + '" data-ptab="inv">Invest. (' + s.invTotal + ')</button>' +
          '<button type="button" class="of-ptab' + (activePreviewTab === 'loan' ? ' active' : '') + '" role="tab" aria-selected="' + (activePreviewTab === 'loan' ? 'true' : 'false') + '" data-ptab="loan">Emprést. (' + s.loanTotal + ')</button>' +
        '</div>';

      let tabContentHtml = '';

      if (activePreviewTab === 'tx') {
        const trLegsRemoved = rows.reduce(function (acc, r) { return acc + ((r.isInternalTransfer && Array.isArray(r.replacesRuleIds)) ? r.replacesRuleIds.length : 0); }, 0);
        const transferBannerHtml = s.transferTotal > 0
          ? (
            '<div class="of-tr-banner"><span aria-hidden="true">⇄</span><span>' +
              esc(s.transferTotal + ' transferência(s) interna(s) entre suas contas (' + formatBRL(s.sumTransfer) + ' selecionadas) — ' +
              (s.transferTotal * 2) + ' linhas duplicadas (Saída + Entrada) consolidadas para não inflar Entradas/Saídas.' +
              (trLegsRemoved > 0 ? (' ' + trLegsRemoved + ' lançamento(s) antigo(s) serão substituídos.') : '')) +
            '</span></div>'
          )
          : '';
        const listHtml = rows.map(function (r, idx) {
          if (r.isInternalTransfer || r.pilar === 'transfer') {
            const consolidates = Array.isArray(r.replacesRuleIds) && r.replacesRuleIds.length > 0;
            return (
              '<div class="of-tx-row is-transfer' + (r.isDuplicate ? ' is-dup' : '') + '" data-idx="' + idx + '">' +
                '<input type="checkbox" class="of-tx-chk" data-tx-chk="' + idx + '"' + (r.selected ? ' checked' : '') + ' aria-label="Selecionar transferência">' +
                '<div class="of-tx-main">' +
                  '<div class="of-tx-desc" title="' + esc(r.desc) + '"><span class="tr-icon" aria-hidden="true">⇄</span> ' + esc(r.desc) + '</div>' +
                  '<div class="of-tx-meta">' +
                    '<span>' + esc(formatDateBR(r.date)) + '</span>' +
                    '<span class="of-badge of-badge-transfer">⇄ Transferência Interna</span>' +
                    '<span class="of-tr-route">' + esc(r.fromAccount) + ' → ' + esc(r.toAccount) + '</span>' +
                    '<span class="of-badge of-badge-muted">Não altera saldo consolidado</span>' +
                    (consolidates ? '<span class="of-badge of-badge-blue">Consolida par existente</span>' : '') +
                    (r.isFuturePending ? '<span class="of-badge of-badge-blue">Agendado</span>' : '') +
                    (r.isDuplicate ? '<span class="of-badge of-badge-amber">' + esc(r.dupReason || 'Já importado') + '</span>' : '') +
                  '</div>' +
                '</div>' +
                '<select class="of-pilar-sel" data-tx-pilar="' + idx + '" aria-label="Pilar" disabled>' +
                  '<option value="transfer" selected>⇄ Transferência</option>' +
                '</select>' +
                '<div class="of-tx-amt c-transfer">' + esc(formatBRL(r.absAmount)) + '</div>' +
              '</div>'
            );
          }
          const valCls = r.pilar === 'entrada' ? 'c-green' : (r.pilar === 'economia' ? 'c-amber' : (r.pilar === 'diario' ? 'c-purple' : 'c-red'));
          const displaySigned = r.pilar === 'entrada' ? r.absAmount : -r.absAmount;
          return (
            '<div class="of-tx-row' + (r.isDuplicate ? ' is-dup' : '') + '" data-idx="' + idx + '">' +
              '<input type="checkbox" class="of-tx-chk" data-tx-chk="' + idx + '"' + (r.selected ? ' checked' : '') + ' aria-label="Selecionar transação">' +
              '<div class="of-tx-main">' +
                '<div class="of-tx-desc" title="' + esc(r.desc) + '">' + esc(r.desc) + '</div>' +
                '<div class="of-tx-meta">' +
                  '<span>' + esc(formatDateBR(r.date)) + '</span>' +
                  (r.bank ? '<span>&bull; ' + esc(r.bank) + '</span>' : '') +
                  (r.categoria ? '<span class="of-badge of-badge-muted">' + esc(r.categoria) + '</span>' : '') +
                  (r.isFuturePending ? '<span class="of-badge of-badge-blue">Agendado</span>' : '') +
                  (r.isDuplicate ? '<span class="of-badge of-badge-amber">' + esc(r.dupReason || 'Já importado') + '</span>' : '') +
                '</div>' +
              '</div>' +
              '<select class="of-pilar-sel" data-tx-pilar="' + idx + '" aria-label="Pilar">' +
                '<option value="entrada"' + (r.pilar === 'entrada' ? ' selected' : '') + '>Entrada</option>' +
                '<option value="saida"' + (r.pilar === 'saida' ? ' selected' : '') + '>Saída</option>' +
                '<option value="diario"' + (r.pilar === 'diario' ? ' selected' : '') + '>Diário</option>' +
                '<option value="economia"' + (r.pilar === 'economia' ? ' selected' : '') + '>Economia</option>' +
              '</select>' +
              '<div class="of-tx-amt ' + valCls + '">' + esc(formatSignedBRL(displaySigned)) + '</div>' +
            '</div>'
          );
        }).join('');

        tabContentHtml =
          '<div class="of-preview-bar">' +
            '<label class="of-toggle-lbl">' +
              '<input type="checkbox" id="ofInvertToggle"' + (invertSigns ? ' checked' : '') + '>' +
              '<span>Inverter sinais</span>' +
            '</label>' +
            '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
              '<button type="button" class="btn btn-sm" id="ofBtnSelNew">Selecionar novos (' + (s.txTotal - s.dupCount) + ')</button>' +
              '<button type="button" class="btn btn-sm" id="ofBtnSelAll">Selecionar todos (' + s.txTotal + ')</button>' +
              '<button type="button" class="btn btn-sm" id="ofBtnSelNone">Desmarcar</button>' +
            '</div>' +
          '</div>' +
          '<div class="of-preview-summary">' +
            '<div class="of-sum-pill"><span>Entradas selecionadas</span><strong class="c-green">' + esc(formatBRL(s.sumIn)) + '</strong></div>' +
            '<div class="of-sum-pill"><span>Saídas &amp; Diários</span><strong class="c-red">' + esc(formatBRL(s.sumOut)) + '</strong></div>' +
            '<div class="of-sum-pill"><span>Economias / Aportes</span><strong class="c-amber">' + esc(formatBRL(s.sumEco)) + '</strong></div>' +
          '</div>' +
          transferBannerHtml +
          '<div class="of-preview-list" id="ofPreviewList">' +
            (listHtml || '<div class="of-empty">Nenhuma transação de conta corrente neste lote.</div>') +
          '</div>';
      } else if (activePreviewTab === 'cc') {
        const ccListHtml = ccRows.map(function (r, idx) {
          const brand = esc(r.brand || resolveCardBrand(r.cardName));
          const catOpts = (CARD_CATEGORIES.indexOf(r.categoria) === -1 && r.categoria
            ? [r.categoria].concat(CARD_CATEGORIES)
            : CARD_CATEGORIES
          ).map(function (c) {
            return '<option value="' + esc(c) + '"' + (c === r.categoria ? ' selected' : '') + '>' + esc(c) + '</option>';
          }).join('');
          const parcBadge = r.parcelaTotal > 1
            ? '<span class="lanc-tag inst-badge">' + esc(r.parcelaAtual + '/' + r.parcelaTotal) + '</span>'
            : '';
          const statusBadge = r.isPendingUpgrade
            ? '<span class="of-badge of-badge-blue">Atualiza pendente</span>'
            : (r.isPending
              ? '<span class="of-badge of-badge-amber">Pendente</span>'
              : (r.isDuplicate
                ? '<span class="of-badge of-badge-amber">' + esc(r.dupReason || 'Já importado') + '</span>'
                : ''));

          return (
            '<div class="of-tx-row is-cartao' + (r.isDuplicate ? ' is-dup' : '') + '" data-card-brand="' + brand + '" data-cc-idx="' + idx + '">' +
              '<input type="checkbox" class="of-tx-chk" data-cc-chk="' + idx + '"' + (r.selected ? ' checked' : '') + ' aria-label="Selecionar compra no cartão">' +
              '<div class="of-tx-main">' +
                '<div class="of-tx-desc" title="' + esc(r.desc) + '">' + esc(r.desc) + '</div>' +
                '<div class="of-tx-meta">' +
                  '<span>' + esc(formatDateBR(r.date)) + '</span>' +
                  '<span class="card-pill cc-pill" data-card-brand="' + brand + '">💳 ' + esc(r.cardName) + '</span>' +
                  parcBadge +
                  statusBadge +
                '</div>' +
              '</div>' +
              '<select class="of-pilar-sel" data-cc-cat="' + idx + '" aria-label="Categoria">' +
                catOpts +
              '</select>' +
              '<div class="of-tx-amt c-cc">' + esc(formatBRL(r.absAmount)) + '</div>' +
            '</div>'
          );
        }).join('');

        tabContentHtml =
          '<div class="of-preview-bar">' +
            '<span class="hint-txt">Entram no pilar <strong>💳 Cartão</strong> (sem alterar saldo da conta).</span>' +
            '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
              '<button type="button" class="btn btn-sm" id="ofBtnCcSelNew">Selecionar novos (' + (s.ccTotal - s.ccDupCount) + ')</button>' +
              '<button type="button" class="btn btn-sm" id="ofBtnCcSelAll">Selecionar todos (' + s.ccTotal + ')</button>' +
              '<button type="button" class="btn btn-sm" id="ofBtnCcSelNone">Desmarcar</button>' +
            '</div>' +
          '</div>' +
          '<div class="of-preview-summary">' +
            '<div class="of-sum-pill"><span>Selecionado no Cartão</span><strong class="c-cc">' + esc(formatBRL(s.ccSelSum)) + '</strong></div>' +
            '<div class="of-sum-pill"><span>Novos / Atualizações</span><strong>' + esc(String(s.ccTotal - s.ccDupCount)) + (s.ccUpgradeCount > 0 ? (' (' + s.ccUpgradeCount + ' atualiz.)') : '') + '</strong></div>' +
            '<div class="of-sum-pill"><span>Já Importados</span><strong class="c-amber">' + esc(String(s.ccDupCount)) + '</strong></div>' +
          '</div>' +
          '<div class="of-preview-list" id="ofPreviewList">' +
            (ccListHtml || '<div class="of-empty">Nenhuma compra de cartão de crédito neste lote.</div>') +
          '</div>';
      } else if (activePreviewTab === 'inv') {
        const invListHtml = invItems.map(function (item, idx) {
          const inv = item.inv;
          const rateTxt = inv.rate !== null
            ? (inv.rate + '%' + (inv.rateType ? (' ' + inv.rateType) : ''))
            : '';
          const syncBadge = item.existsInCaixinhas
            ? '<span class="of-badge of-badge-green">Atualizar saldo &bull; preserva meta</span>'
            : '<span class="of-badge of-badge-blue">Nova Caixinha</span>';

          return (
            '<div class="of-inv-row' + (item.selected ? '' : ' is-muted') + '">' +
              '<input type="checkbox" class="of-tx-chk" data-inv-chk="' + idx + '"' + (item.selected ? ' checked' : '') + ' aria-label="Sincronizar investimento como Caixinha">' +
              '<div class="of-tx-main">' +
                '<div class="of-tx-desc" title="' + esc(inv.name) + '">' + esc(inv.name) + '</div>' +
                '<div class="of-tx-meta">' +
                  '<span>' + esc(inv.institution) + '</span>' +
                  '<span class="of-badge of-badge-muted">' + esc(inv.typeLabel) + '</span>' +
                  (inv.code ? '<span class="of-badge of-badge-purple">' + esc(inv.code) + '</span>' : '') +
                  (rateTxt ? '<span>&bull; ' + esc(rateTxt) + '</span>' : '') +
                  syncBadge +
                '</div>' +
              '</div>' +
              '<div class="of-tx-amt c-blue">' + esc(formatBRL(inv.balance)) + '</div>' +
            '</div>'
          );
        }).join('');

        tabContentHtml =
          '<div class="of-preview-bar">' +
            '<span class="hint-txt">Marque os ativos para sincronizar em <strong>Economias &gt; Caixinhas</strong> sem duplicar.</span>' +
            '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
              '<button type="button" class="btn btn-sm" id="ofBtnInvAll">Selecionar todos</button>' +
              '<button type="button" class="btn btn-sm" id="ofBtnInvNone">Desmarcar</button>' +
            '</div>' +
          '</div>' +
          '<div class="of-preview-summary">' +
            '<div class="of-sum-pill"><span>Total Selecionado</span><strong class="c-blue">' + esc(formatBRL(s.invSelSum)) + '</strong></div>' +
            '<div class="of-sum-pill"><span>Novas Caixinhas</span><strong>' + esc(String(s.invNewCount)) + '</strong></div>' +
            '<div class="of-sum-pill"><span>Atualizar Saldo</span><strong class="c-green">' + esc(String(s.invUpdCount)) + '</strong></div>' +
          '</div>' +
          '<div class="of-preview-list" id="ofPreviewList">' +
            (invListHtml || '<div class="of-empty">Nenhum investimento retornado neste lote.</div>') +
          '</div>';
      } else {
        const loanListHtml = loanItems.map(function (item, idx) {
          const ln = item.loan;
          const pct = ln.totalInstallments > 0
            ? (Math.max(0, Math.min(100, Math.round((ln.paidInstallments / ln.totalInstallments) * 100))) || 0)
            : 0;
          const modeOpts = ln.remainingInstallments > 1
            ? (
              '<option value="installments"' + (item.mode === 'installments' ? ' selected' : '') + '>Parcelado ' + Math.min(120, ln.remainingInstallments) + 'x</option>' +
              '<option value="next"' + (item.mode === 'next' ? ' selected' : '') + '>Apenas próxima parcela</option>'
            )
            : '<option value="next" selected>Apenas próxima parcela (1x)</option>';

          const previewInstAmt = ln.installmentAmount > 0.005
            ? ln.installmentAmount
            : (ln.remainingInstallments > 1 && ln.outstandingBalance > 0.005
              ? round2(ln.outstandingBalance / ln.remainingInstallments)
              : (ln.remainingInstallments <= 1 ? ln.outstandingBalance : 0));
          const loanSrcBadgeCls = ln.installmentSource === 'manual'
            ? 'of-badge-purple'
            : (ln.installmentSource === 'releases' ? 'of-badge-green' : 'of-badge-amber');
          const loanSrcBadgeTxt = ln.installmentSourceLabel || (ln.installmentSource === 'manual' ? 'Manual' : (ln.installmentSource === 'releases' ? 'Real / releases' : '~ Estimado'));

          return (
            '<div class="of-loan-row' + (item.selected ? '' : ' is-muted') + '">' +
              '<input type="checkbox" class="of-tx-chk" data-loan-chk="' + idx + '"' + (item.selected ? ' checked' : '') + ' aria-label="Importar parcelas do empréstimo">' +
              '<div class="of-tx-main">' +
                '<div class="of-tx-desc" title="' + esc(ln.name) + '">' + esc(ln.name) + '</div>' +
                '<div class="of-tx-meta">' +
                  '<span>' + esc(ln.institution) + '</span>' +
                  (ln.totalInstallments > 0 ? '<span class="of-badge of-badge-muted">' + esc(ln.paidInstallments + '/' + ln.totalInstallments + ' pagas (' + pct + '%)') + '</span>' : '') +
                  '<span class="of-badge ' + loanSrcBadgeCls + '">' + esc(loanSrcBadgeTxt) + '</span>' +
                  '<span>&bull; Próx. venc.: ' + esc(formatDateBR(ln.nextDueDate)) + '</span>' +
                  (ln.cetAnnual ? '<span>&bull; CET ' + esc(String(ln.cetAnnual).replace('.', ',')) + '% a.a.</span>' : '') +
                  (item.existsInRules ? '<span class="of-badge of-badge-green">Atualiza regra existente</span>' : '') +
                '</div>' +
              '</div>' +
              '<select class="of-loan-mode-sel" data-loan-mode="' + idx + '" aria-label="Modo de importação do empréstimo"' + (item.selected ? '' : ' disabled') + '>' +
                modeOpts +
              '</select>' +
              '<div class="of-tx-amt c-red">' + esc(formatBRL(previewInstAmt)) + '</div>' +
            '</div>'
          );
        }).join('');

        tabContentHtml =
          '<div class="of-preview-bar">' +
            '<span class="hint-txt">Desmarcar mantém o contrato no resumo de <strong>Empréstimos</strong> sem lançar no fluxo diário.</span>' +
            '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
              '<button type="button" class="btn btn-sm" id="ofBtnLoanAll">Selecionar todos</button>' +
              '<button type="button" class="btn btn-sm" id="ofBtnLoanNone">Desmarcar</button>' +
            '</div>' +
          '</div>' +
          '<div class="of-preview-summary">' +
            '<div class="of-sum-pill"><span>Saldo Devedor Total</span><strong class="c-red">' + esc(formatBRL(s.loanDebtSum)) + '</strong></div>' +
            '<div class="of-sum-pill"><span>Parcelas Selecionadas</span><strong class="c-red">' + esc(formatBRL(s.loanInstSum)) + '/mês</strong></div>' +
            '<div class="of-sum-pill"><span>Contratos Marcados</span><strong>' + esc(s.loanSelCount + ' / ' + s.loanTotal) + '</strong></div>' +
          '</div>' +
          '<div class="of-preview-list" id="ofPreviewList">' +
            (loanListHtml || '<div class="of-empty">Nenhum empréstimo ativo retornado neste lote.</div>') +
          '</div>';
      }

      const reconcileHtml = hasRealBalance
        ? (
          '<div class="of-reconcile-bar">' +
            '<label class="of-toggle-lbl">' +
              '<input type="checkbox" id="ofPreviewReconcile"' + (reconcileChecked ? ' checked' : '') + '>' +
              '<span>Conciliar Saldo Real de Hoje para <strong>' + esc(formatBRL(payload.realBalance)) + '</strong></span>' +
            '</label>' +
            '<small>Ajusta o saldo base do mês atual para que o Saldo Previsto de HOJE bata no centavo com o banco, sem dupla contagem.</small>' +
          '</div>'
        )
        : '';

      const actionParts = [];
      if (s.txSelCount > 0) actionParts.push(s.txSelCount + ' conta');
      if (s.ccSelCount > 0) actionParts.push(s.ccSelCount + ' cartão');
      if (s.invSelCount > 0) actionParts.push(s.invSelCount + ' caixinha' + (s.invSelCount > 1 ? 's' : ''));
      if (s.loanSelCount > 0) actionParts.push(s.loanSelCount + ' emprést.');

      let btnLabel = 'Selecione ao menos 1 item';
      if (actionParts.length) {
        btnLabel = 'Importar (' + actionParts.join(' • ') + ')' + (hasRealBalance && reconcileChecked ? ' e Conciliar' : '');
      } else if (hasRealBalance && reconcileChecked) {
        btnLabel = 'Conciliar Saldo Real';
      } else if (hasAnyDataToSave) {
        btnLabel = 'Salvar Resumo Open Finance';
      }

      bodyEl.innerHTML =
        creditBannerHtml +
        workerWarnHtml +
        partialFailWarnHtml +
        sheetsLimitWarnHtml +
        tabsHtml +
        tabContentHtml +
        reconcileHtml +
        '<div class="of-modal-foot">' +
          '<button type="button" class="btn" id="ofBtnCancelPreview">Cancelar</button>' +
          '<button type="button" class="btn btn-brand" id="ofBtnConfirmImport"' + (canSubmit ? '' : ' disabled') + '>' + esc(btnLabel) + '</button>' +
        '</div>';

      // Bind internal tab switches
      bodyEl.querySelectorAll('[data-ptab]').forEach(function (tabBtn) {
        tabBtn.onclick = function () {
          const nextTab = tabBtn.dataset.ptab;
          if (!nextTab || nextTab === activePreviewTab) return;
          activePreviewTab = nextTab;
          renderPreview();
        };
      });

      const invEl = document.getElementById('ofInvertToggle');
      if (invEl) {
        invEl.onchange = function () {
          invertSigns = invEl.checked;
          rows = rebuildRows();
          renderPreview();
        };
      }

      const selNewBtn = document.getElementById('ofBtnSelNew');
      if (selNewBtn) {
        selNewBtn.onclick = function () {
          Object.keys(userSelectedOverrides).forEach(function (k) { delete userSelectedOverrides[k]; });
          rows.forEach(function (r) { r.selected = !r.isDuplicate; });
          renderPreview();
        };
      }

      const selAllBtn = document.getElementById('ofBtnSelAll');
      if (selAllBtn) {
        selAllBtn.onclick = function () {
          rows.forEach(function (r) {
            r.selected = true;
            userSelectedOverrides[r.origIdx] = true;
          });
          renderPreview();
        };
      }

      const selNoneBtn = document.getElementById('ofBtnSelNone');
      if (selNoneBtn) {
        selNoneBtn.onclick = function () {
          rows.forEach(function (r) {
            r.selected = false;
            userSelectedOverrides[r.origIdx] = false;
          });
          renderPreview();
        };
      }

      const ccSelNewBtn = document.getElementById('ofBtnCcSelNew');
      if (ccSelNewBtn) {
        ccSelNewBtn.onclick = function () {
          ccRows.forEach(function (r) { r.selected = !r.isDuplicate; });
          renderPreview();
        };
      }
      const ccSelAllBtn = document.getElementById('ofBtnCcSelAll');
      if (ccSelAllBtn) {
        ccSelAllBtn.onclick = function () {
          ccRows.forEach(function (r) { r.selected = true; });
          renderPreview();
        };
      }
      const ccSelNoneBtn = document.getElementById('ofBtnCcSelNone');
      if (ccSelNoneBtn) {
        ccSelNoneBtn.onclick = function () {
          ccRows.forEach(function (r) { r.selected = false; });
          renderPreview();
        };
      }

      const invAllBtn = document.getElementById('ofBtnInvAll');
      if (invAllBtn) {
        invAllBtn.onclick = function () {
          invItems.forEach(function (it) { it.selected = true; });
          renderPreview();
        };
      }
      const invNoneBtn = document.getElementById('ofBtnInvNone');
      if (invNoneBtn) {
        invNoneBtn.onclick = function () {
          invItems.forEach(function (it) { it.selected = false; });
          renderPreview();
        };
      }

      const loanAllBtn = document.getElementById('ofBtnLoanAll');
      if (loanAllBtn) {
        loanAllBtn.onclick = function () {
          loanItems.forEach(function (it) { it.selected = true; });
          renderPreview();
        };
      }
      const loanNoneBtn = document.getElementById('ofBtnLoanNone');
      if (loanNoneBtn) {
        loanNoneBtn.onclick = function () {
          loanItems.forEach(function (it) { it.selected = false; });
          renderPreview();
        };
      }

      const recChk = document.getElementById('ofPreviewReconcile');
      if (recChk) {
        recChk.onchange = function () {
          reconcileChecked = recChk.checked;
          renderPreview();
        };
      }

      const listEl = document.getElementById('ofPreviewList');
      if (listEl) {
        const savedScroll = scrollPositions[activePreviewTab] || 0;
        if (savedScroll > 0) listEl.scrollTop = savedScroll;
        if (restoreFocusSelector) {
          const focusTarget = listEl.querySelector(restoreFocusSelector);
          if (focusTarget) focusTarget.focus({ preventScroll: true });
        }
        listEl.onchange = function (e) {
          const chk = e.target.closest('[data-tx-chk]');
          if (chk) {
            const idx = Number(chk.dataset.txChk);
            if (rows[idx]) {
              rows[idx].selected = chk.checked;
              userSelectedOverrides[rows[idx].origIdx] = chk.checked;
              renderPreview('[data-tx-chk="' + idx + '"]');
            }
            return;
          }
          const sel = e.target.closest('[data-tx-pilar]');
          if (sel) {
            const idx = Number(sel.dataset.txPilar);
            if (rows[idx] && !rows[idx].isInternalTransfer) {
              rows[idx].pilar = sel.value;
              userPilarOverrides[rows[idx].origIdx] = sel.value;
              renderPreview('[data-tx-pilar="' + idx + '"]');
            }
            return;
          }
          const ccChk = e.target.closest('[data-cc-chk]');
          if (ccChk) {
            const idx = Number(ccChk.dataset.ccChk);
            if (ccRows[idx]) {
              ccRows[idx].selected = ccChk.checked;
              renderPreview('[data-cc-chk="' + idx + '"]');
            }
            return;
          }
          const ccCat = e.target.closest('[data-cc-cat]');
          if (ccCat) {
            const idx = Number(ccCat.dataset.ccCat);
            if (ccRows[idx]) {
              ccRows[idx].categoria = ccCat.value;
              renderPreview('[data-cc-cat="' + idx + '"]');
            }
            return;
          }
          const invChk = e.target.closest('[data-inv-chk]');
          if (invChk) {
            const idx = Number(invChk.dataset.invChk);
            if (invItems[idx]) {
              invItems[idx].selected = invChk.checked;
              renderPreview('[data-inv-chk="' + idx + '"]');
            }
            return;
          }
          const loanChk = e.target.closest('[data-loan-chk]');
          if (loanChk) {
            const idx = Number(loanChk.dataset.loanChk);
            if (loanItems[idx]) {
              loanItems[idx].selected = loanChk.checked;
              renderPreview('[data-loan-chk="' + idx + '"]');
            }
            return;
          }
          const loanMode = e.target.closest('[data-loan-mode]');
          if (loanMode) {
            const idx = Number(loanMode.dataset.loanMode);
            if (loanItems[idx]) {
              loanItems[idx].mode = loanMode.value;
              renderPreview('[data-loan-mode="' + idx + '"]');
            }
          }
        };
      }

      const cancelBtn = document.getElementById('ofBtnCancelPreview');
      if (cancelBtn) cancelBtn.onclick = closeModal;

      const confirmBtn = document.getElementById('ofBtnConfirmImport');
      if (confirmBtn) {
        confirmBtn.onclick = function () {
          commitImport(payload, rows, ccRows, invItems, loanItems, hasRealBalance && reconcileChecked);
        };
      }
    }

    renderPreview();
  }

  function upsertAccounts(newAccounts, preserveTxCount) {
    if (!Array.isArray(newAccounts) || !newAccounts.length) return;
    newAccounts.forEach(function (acc) {
      if (!acc || !acc.id || isCreditAccount(acc)) return;
      const idx = ofState.accounts.findIndex(function (a) { return a.id === acc.id; });
      if (idx >= 0) {
        const prev = ofState.accounts[idx];
        ofState.accounts[idx] = {
          ...prev,
          ...acc,
          balance: acc.balance !== null && acc.balance !== undefined ? acc.balance : prev.balance,
          txCount: preserveTxCount
            ? Math.max(Number(prev.txCount) || 0, Number(acc.txCount) || 0)
            : (acc.txCount != null ? acc.txCount : prev.txCount)
        };
      } else {
        // Conta real chegou: remove placeholder manual da mesma instituição (saldo bancário já reflete tudo)
        if (acc.source !== 'manual') {
          const accBrand = resolveCardBrand((acc.bank || '') + ' ' + (acc.name || ''));
          if (accBrand !== 'default' && !/poupan/i.test(String(acc.name || ''))) {
            const phId = 'acc_manual_' + accBrand;
            ofState.accounts = ofState.accounts.filter(function (a) { return !(a && a.id === phId); });
          }
        }
        ofState.accounts.unshift(acc);
      }
    });
  }

  function upsertCreditCards(newCards, preserveTxCount) {
    if (!Array.isArray(newCards) || !newCards.length) return;
    if (!Array.isArray(ofState.creditCards)) ofState.creditCards = [];
    const incoming = consolidateCreditCardsList(newCards);
    incoming.forEach(function (cc) {
      if (!cc || !cc.id) return;
      if (isPortoBrand((cc.cardName || '') + ' ' + (cc.bank || '') + ' ' + (cc.brand || ''))) return;
      const ccBrand = (cc.brand && CARD_BRAND_MAP[cc.brand]) ? cc.brand : resolveCardBrand(cc.cardName + ' ' + cc.bank);
      const ccNameKey = normalizeDescKey(cc.cardName);
      let idx = ofState.creditCards.findIndex(function (x) { return x && x.id === cc.id; });
      if (idx < 0) {
        idx = ofState.creditCards.findIndex(function (x) {
          if (!x) return false;
          const xBrand = (x.brand && CARD_BRAND_MAP[x.brand]) ? x.brand : resolveCardBrand((x.cardName || '') + ' ' + (x.bank || ''));
          if (ccBrand !== 'default' && xBrand === ccBrand) return true;
          return normalizeDescKey(x.cardName || x.name || '') === ccNameKey;
        });
      }
      if (idx >= 0) {
        const prev = ofState.creditCards[idx];
        const cycleOv = (ofState.cardCycles && ccBrand && ofState.cardCycles[ccBrand]) ? ofState.cardCycles[ccBrand] : null;
        const nextClosing = (cycleOv && cycleOv.manualClosing && sanitizeCycleDay(cycleOv.closingDay))
          ? sanitizeCycleDay(cycleOv.closingDay)
          : (sanitizeCycleDay(cc.closingDay) || sanitizeCycleDay(prev.closingDay) || null);
        const nextDue = (cycleOv && cycleOv.manualDue && sanitizeCycleDay(cycleOv.dueDay))
          ? sanitizeCycleDay(cycleOv.dueDay)
          : (sanitizeCycleDay(cc.dueDay) || sanitizeCycleDay(prev.dueDay) || null);
        ofState.creditCards[idx] = {
          ...prev,
          ...cc,
          acctMask: '',
          balanceCloseDate: cc.balanceCloseDate || prev.balanceCloseDate || '',
          balanceDueDate: cc.balanceDueDate || prev.balanceDueDate || '',
          apiClosingDay: sanitizeCycleDay(cc.apiClosingDay) || sanitizeCycleDay(prev.apiClosingDay) || extractDayFromIso(cc.balanceCloseDate || prev.balanceCloseDate) || null,
          apiDueDay: sanitizeCycleDay(cc.apiDueDay) || sanitizeCycleDay(prev.apiDueDay) || extractDayFromIso(cc.balanceDueDate || prev.balanceDueDate) || null,
          closingDay: nextClosing,
          dueDay: nextDue,
          bills: mergeCreditCardBills(prev.bills, cc.bills),
          billsUpdatedAt: cc.billsUpdatedAt || prev.billsUpdatedAt || '',
          txCount: preserveTxCount
            ? Math.max(Number(prev.txCount) || 0, Number(cc.txCount) || 0)
            : (cc.txCount != null ? cc.txCount : prev.txCount)
        };
      } else {
        const cycleOvNew = (ofState.cardCycles && ccBrand && ofState.cardCycles[ccBrand]) ? ofState.cardCycles[ccBrand] : null;
        const newClosing = (cycleOvNew && cycleOvNew.manualClosing && sanitizeCycleDay(cycleOvNew.closingDay))
          ? sanitizeCycleDay(cycleOvNew.closingDay)
          : (sanitizeCycleDay(cc.closingDay) || null);
        const newDue = (cycleOvNew && cycleOvNew.manualDue && sanitizeCycleDay(cycleOvNew.dueDay))
          ? sanitizeCycleDay(cycleOvNew.dueDay)
          : (sanitizeCycleDay(cc.dueDay) || null);
        ofState.creditCards.unshift({
          ...cc,
          acctMask: '',
          closingDay: newClosing,
          dueDay: newDue,
          bills: mergeCreditCardBills([], cc.bills)
        });
      }
    });
    ofState.creditCards = consolidateCreditCardsList(ofState.creditCards);
  }

  function upsertInvestments(newInvestments) {
    if (!Array.isArray(newInvestments) || !newInvestments.length) return;
    if (!Array.isArray(ofState.investments)) ofState.investments = [];
    newInvestments.forEach(function (inv) {
      if (!inv || !inv.id) return;
      const idx = ofState.investments.findIndex(function (x) { return x.id === inv.id; });
      if (idx >= 0) {
        ofState.investments[idx] = { ...ofState.investments[idx], ...inv };
      } else {
        ofState.investments.unshift(inv);
      }
    });
  }

  function upsertLoans(newLoans) {
    if (!Array.isArray(newLoans) || !newLoans.length) return;
    if (!Array.isArray(ofState.loans)) ofState.loans = [];
    const overrides = (ofState.loanOverrides && typeof ofState.loanOverrides === 'object') ? ofState.loanOverrides : {};
    newLoans.forEach(function (ln) {
      if (!ln || !ln.id) return;
      const ov = overrides[String(ln.id)];
      const patched = (ov && ov.installmentAmount > 0.005)
        ? {
            ...ln,
            installmentAmount: round2(ov.installmentAmount),
            installmentSource: 'manual',
            installmentSourceLabel: 'Manual'
          }
        : ln;
      const idx = ofState.loans.findIndex(function (x) { return x.id === patched.id; });
      if (idx >= 0) {
        ofState.loans[idx] = { ...ofState.loans[idx], ...patched };
      } else {
        ofState.loans.unshift(patched);
      }
    });
  }

  function commitImport(payload, rows, ccRows, invItems, loanItems, shouldReconcile, opts) {
    const b = bridge();
    if (!b) return null;

    const commitOpts = (opts && typeof opts === 'object') ? opts : {};
    const nowIso = new Date().toISOString();

    // 1. Importar transações selecionadas de Conta Corrente (replaceExistingIds: true evita duplicação em "Selecionar todos")
    const selectedTxs = (rows || []).filter(function (r) { return r.selected; });
    const batchTxIds = new Set();
    const normalRulesToImport = [];
    const transferRulesToImport = [];
    const legacyIdsByTransferId = {};
    selectedTxs.forEach(function (r) {
      if (!r || !r.id || batchTxIds.has(r.id)) return;
      batchTxIds.add(r.id);
      if (r.pilar === 'transfer' && r.isInternalTransfer) {
        // Transferência histórica do banco: já refletida nos saldos reais -> NUNCA ajusta saldo individual
        const legIds = (r.replacesRuleIds || []).filter(Boolean).map(String);
        if (legIds.length) legacyIdsByTransferId[r.id] = legIds;
        transferRulesToImport.push({
          id: r.id,
          pilar: 'transfer',
          desc: r.desc,
          amount: r.absAmount,
          startDate: r.date,
          freq: 'once',
          installments: 1,
          categoria: TRANSFER_CATEGORY,
          fromAccount: r.fromAccount,
          toAccount: r.toAccount,
          transferSource: 'openfinance',
          status: r.status || (r.date <= getTodayStr() ? 'efetivado' : 'previsto'),
          replacesRuleId: (!r.inRulesById && r.matchedRuleId) ? r.matchedRuleId : '',
          criadoEm: nowIso
        });
        return;
      }
      normalRulesToImport.push({
        id: r.id,
        pilar: r.pilar,
        desc: r.desc,
        amount: r.absAmount,
        startDate: r.date,
        freq: 'once',
        installments: 1,
        categoria: r.categoria || r.pilar,
        status: r.status || (r.date <= getTodayStr() ? 'efetivado' : 'previsto'),
        replacesRuleId: (!r.inRulesById && r.matchedRuleId) ? r.matchedRuleId : '',
        criadoEm: nowIso
      });
    });

    const normalRes = b.importRules(normalRulesToImport, { silent: true, replaceExistingIds: true });
    const transferRes = b.importRules(transferRulesToImport, { silent: true, replaceExistingIds: true });
    const txAddedCount = (normalRes.addedCount || 0) + (transferRes.addedCount || 0);

    // Upgrade atômico: só remove as 2 pernas antigas (Saída + Entrada) das transferências confirmadas em state.rules
    const legacyTransferIds = Object.keys(legacyIdsByTransferId);
    if (legacyTransferIds.length && typeof b.removeRulesByIds === 'function') {
      const confirmedRuleIds = new Set((Array.isArray(b.getState().rules) ? b.getState().rules : []).map(function (rr) { return String(rr && rr.id || ''); }));
      const confirmedLegacyIds = [];
      legacyTransferIds.forEach(function (trId) {
        if (confirmedRuleIds.has(trId)) {
          legacyIdsByTransferId[trId].forEach(function (oldId) { confirmedLegacyIds.push(oldId); });
        }
      });
      if (confirmedLegacyIds.length) b.removeRulesByIds(confirmedLegacyIds, { silent: true });
    }

    selectedTxs.forEach(function (r) {
      ofState.importedIds[r.id] = {
        at: nowIso,
        date: r.date,
        amount: r.absAmount,
        bank: r.bank || ''
      };
    });

    // 1b. Importar compras selecionadas de Cartão de Crédito (pilar 'cartao' — signed = 0, atualiza in-place sem duplicar)
    const selectedCcTxs = (ccRows || []).filter(function (r) { return r.selected; });
    const batchCcIds = new Set();
    const cardRulesToImport = [];
    selectedCcTxs.forEach(function (r) {
      if (!r || !r.id || batchCcIds.has(r.id)) return;
      if (isPortoBrand((r.cardName || '') + ' ' + (r.bank || ''))) return;
      batchCcIds.add(r.id);
      cardRulesToImport.push({
        id: r.id,
        pilar: 'cartao',
        desc: r.desc,
        amount: r.absAmount,
        startDate: r.date,
        freq: 'once',
        installments: r.parcelaTotal > 1 ? r.parcelaTotal : 1,
        parcelaTotal: r.parcelaTotal > 1 ? r.parcelaTotal : 1,
        parcelaAtual: r.parcelaTotal > 1 ? r.parcelaAtual : 1,
        categoria: r.categoria || 'Outros',
        cardName: formatFriendlyCardName(r.cardName || r.bank || 'Cartão', '', ''),
        billId: r.billId || '',
        billYm: r.billForecastDate || '',
        billForecastDate: r.billForecastDate || '',
        billPostDate: r.billPostDate || '',
        status: r.isPending ? 'previsto' : 'efetivado',
        replacesRuleId: r.replacesRuleId || ((!r.inRulesById && r.matchedRuleId) ? r.matchedRuleId : ''),
        criadoEm: nowIso
      });
    });

    const ccResult = b.importRules(cardRulesToImport, { silent: true, replaceExistingIds: true });

    selectedCcTxs.forEach(function (r) {
      ofState.importedIds[r.id] = {
        at: nowIso,
        date: r.date,
        amount: r.absAmount,
        bank: r.bank || r.cardName || ''
      };
    });

    // 2. Sincronizar investimentos selecionados em Caixinhas (sem duplicação)
    const selectedInvs = (invItems || [])
      .filter(function (it) { return it.selected; })
      .map(function (it) { return it.inv; });
    const invResult = syncInvestmentsToCaixinhas(selectedInvs, { silent: true });

    // 3. Importar parcelas de empréstimos selecionados em state.rules (atualizando se já existir)
    const selectedLoans = (loanItems || []).filter(function (it) { return it.selected; });
    const loanResult = importLoanInstallmentsToRules(selectedLoans, { silent: true });

    // 4. Persistir contas, cartões, investimentos e empréstimos no resumo Open Finance
    const preserveTxCount = Boolean(payload && (payload.syncMode === 'incremental' || payload.allItemsSucceeded === false));
    upsertAccounts(payload.accounts || [], preserveTxCount);
    const hadCardsBefore = (ofState.creditCards || []).length;
    upsertCreditCards(payload.creditCards || [], preserveTxCount);
    upsertInvestments(payload.investments || []);
    upsertLoans(payload.loans || []);

    // Regra crítica de integridade: só Pluggy completo (todos os items OK) pode avançar lastSyncAt
    const isPluggyComplete = Boolean(payload && payload.source === 'pluggy' && payload.allItemsSucceeded === true);
    if (isPluggyComplete) {
      ofState.lastSyncAt = nowIso;
      if (payload.syncMode === 'incremental' || payload.syncMode === 'full') {
        ofState.lastSyncMode = payload.syncMode;
      }
      if (payload.fromDate) {
        ofState.lastSyncFromDate = String(payload.fromDate);
      }
    } else if (payload && payload.source && payload.source !== 'sandbox' && payload.source !== 'pluggy' && (payload.accounts || []).length > 0) {
      ofState.lastBalanceImportAt = nowIso;
    }
    saveOfState();
    if (((payload.creditCards && payload.creditCards.length > 0) || (ofState.creditCards || []).length !== hadCardsBefore) && b && typeof b.schedulePush === 'function') {
      b.schedulePush();
    }

    // 5. Conciliação de saldo real ou re-render do Financeiro
    let recInfo = '';
    if (shouldReconcile && payload.realBalance !== null && payload.realBalance !== undefined) {
      b.reconcileRealBalance(Number(payload.realBalance));
      recInfo = ' Saldo real conciliado para ' + formatBRL(payload.realBalance) + '.';
    } else {
      b.renderAll();
    }

    if (!commitOpts.skipCloseModal) {
      closeModal();
    }
    render();

    if (!commitOpts.silentFeedback) {
      const msgParts = [];
      if (txAddedCount > 0) msgParts.push(txAddedCount + ' lançamento(s) em conta');
      const ccTotalDone = (ccResult.addedCount || 0) + (ccResult.updatedCount || 0);
      if (ccTotalDone > 0) msgParts.push(ccTotalDone + ' compra(s) no cartão');
      const invSynced = (invResult.addedCount || 0) + (invResult.updatedCount || 0);
      if (invSynced > 0) msgParts.push(invSynced + ' investimento(s) em Caixinhas');
      const loanSynced = (loanResult.addedCount || 0) + (loanResult.updatedCount || 0);
      if (loanSynced > 0) msgParts.push(loanSynced + ' empréstimo(s) no fluxo');

      showLocalFeedback(
        'ok',
        (msgParts.length ? (msgParts.join(' • ') + '!') : 'Resumo Open Finance atualizado.') + recInfo
      );
    }

    return {
      normalAdded: normalRes.addedCount || 0,
      normalUpdated: normalRes.updatedCount || 0,
      transferAdded: transferRes.addedCount || 0,
      transferUpdated: transferRes.updatedCount || 0,
      ccAdded: ccResult.addedCount || 0,
      ccUpdated: ccResult.updatedCount || 0,
      invAdded: invResult.addedCount || 0,
      invUpdated: invResult.updatedCount || 0,
      loanAdded: loanResult.addedCount || 0,
      loanUpdated: loanResult.updatedCount || 0,
      lastSyncAtAdvanced: isPluggyComplete
    };
  }

  // ===== MODAL: CONFIGURAR MEU PLUGGY =====
  function openPluggyConfigModal(initialNotice) {
    const cfg = loadOfConfig();
    const defFrom = getDefaultFromDate();
    const noticeHtml = initialNotice
      ? '<div class="of-feedback err" style="margin-bottom:10px">' + esc(initialNotice) + '</div>'
      : '';

    const bodyEl = openModal(
      'Configurar Meu Pluggy (Open Finance)',
      noticeHtml +
      '<p class="of-card-sub" style="margin-bottom:12px">Conecte suas contas reais no <a href="https://meu.pluggy.ai" target="_blank" rel="noopener noreferrer" style="color:var(--brand);font-weight:700">meu.pluggy.ai</a> (grátis até 5 bancos) e cole abaixo seus Item IDs. O app importa <strong>Conta Corrente, Cartões de Crédito (pilar Cartão, sem alterar saldo em conta), Investimentos e Empréstimos ativos</strong>.</p>' +
      '<div class="fg">' +
        '<label for="ofCfgProxy">URL do Proxy Pessoal HTTPS (Cloudflare Worker — Recomendado)</label>' +
        '<input type="url" id="ofCfgProxy" placeholder="https://seu-worker.workers.dev (deixe vazio para conexão direta)" value="' + esc(cfg.proxyUrl) + '" autocomplete="off">' +
      '</div>' +
      '<div class="fg">' +
        '<label for="ofCfgProxyToken">Token do Proxy Pessoal (X-Proxy-Token — Recomendado se usar Secrets no Worker)</label>' +
        '<div style="display:flex;gap:6px">' +
          '<input type="password" id="ofCfgProxyToken" placeholder="Mesmo valor da Secret PROXY_TOKEN do Worker (opcional)" value="' + esc(cfg.proxyToken || '') + '" autocomplete="new-password" style="flex:1">' +
          '<button type="button" class="btn btn-sm" id="ofToggleProxyToken" title="Mostrar ou ocultar" aria-label="Mostrar ou ocultar Token do Proxy">👁️</button>' +
        '</div>' +
      '</div>' +
      '<div class="row-2">' +
        '<div class="fg">' +
          '<label for="ofCfgClientId">Client ID (Pluggy)</label>' +
          '<input type="text" id="ofCfgClientId" placeholder="Opcional se salvo no Worker" value="' + esc(cfg.clientId) + '" autocomplete="off">' +
        '</div>' +
        '<div class="fg">' +
          '<label for="ofCfgClientSecret">Client Secret (Pluggy)</label>' +
          '<div style="display:flex;gap:6px">' +
            '<input type="password" id="ofCfgClientSecret" placeholder="Opcional se salvo no Worker" value="' + esc(cfg.clientSecret) + '" autocomplete="new-password" style="flex:1">' +
            '<button type="button" class="btn btn-sm" id="ofToggleSecret" title="Mostrar ou ocultar" aria-label="Mostrar ou ocultar Client Secret">👁️</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="fg">' +
        '<label for="ofCfgFromDate">Importar a partir de (inclui até próximos lançamentos agendados)</label>' +
        '<input type="date" id="ofCfgFromDate" min="' + esc(getMinFromDate()) + '" max="' + esc(getTodayStr()) + '" value="' + esc(cfg.fromDate || defFrom) + '">' +
      '</div>' +
      '<div class="fg">' +
        '<label class="of-toggle-lbl of-ignore-credit-lbl">' +
          '<input type="checkbox" id="ofCfgAutoApply"' + (cfg.autoApplyIncremental !== false ? ' checked' : '') + '>' +
          '<span><strong>Aplicar novos lançamentos automaticamente ao atualizar (sem abrir prévia)</strong><br><small style="color:var(--muted);font-weight:500">Ignora duplicados automaticamente, consolida transferências internas entre suas 4 contas e mantém o Cartão Porto 100% manual.</small></span>' +
        '</label>' +
      '</div>' +
      '<div class="fg">' +
        '<label for="ofCfgItemIds">Item IDs das Contas Conectadas (1 por linha ou separados por vírgula)</label>' +
        '<textarea id="ofCfgItemIds" class="of-textarea" rows="3" placeholder="Ex.: 9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d">' + esc(cfg.itemIds.join('\n')) + '</textarea>' +
      '</div>' +
      '<div id="ofCfgMsg" class="of-feedback" hidden style="margin-bottom:10px"></div>' +
      '<div class="of-modal-foot">' +
        '<button type="button" class="btn btn-red" id="ofCfgClear">Limpar</button>' +
        '<button type="button" class="btn" id="ofCfgSave">Salvar</button>' +
        '<button type="button" class="btn btn-brand" id="ofCfgSaveSync">Salvar e Sincronizar</button>' +
      '</div>' +
      '<details class="of-cfg-details">' +
        '<summary>Como criar/atualizar o Proxy HTTPS grátis no Cloudflare Worker (inclui /investments, /loans e PROXY_TOKEN)</summary>' +
        '<ol class="of-steps">' +
          '<li>Crie ou abra seu Worker gratuito em <strong>dash.cloudflare.com</strong> &gt; <strong>Workers &amp; Pages</strong>.</li>' +
          '<li>Copie o código atualizado pelo botão abaixo (já inclui <code>/investments</code> e <code>/loans</code> somente GET + validação <code>X-Proxy-Token</code>), cole no Worker e clique em <strong>Deploy</strong>.</li>' +
          '<li>Em <strong>Settings &gt; Variables and Secrets</strong>, salve <code>PLUGGY_CLIENT_ID</code> e <code>PLUGGY_CLIENT_SECRET</code> como Secrets — e <strong>fortemente recomendado: adicione também a Secret <code>PROXY_TOKEN</code></strong> (uma senha aleatória longa) e opcionalmente <code>ALLOWED_ORIGIN</code> para impedir uso não autorizado do seu Worker.</li>' +
          '<li>Cole a URL <code>https://...workers.dev</code> e o mesmo <code>PROXY_TOKEN</code> nos campos acima.</li>' +
        '</ol>' +
        '<button type="button" class="btn btn-sm" id="ofCopyWorker">📋 Copiar código do Cloudflare Worker</button>' +
      '</details>'
    );

    if (!bodyEl) return;

    function showCfgMsg(kind, text) {
      const m = document.getElementById('ofCfgMsg');
      if (!m) return;
      m.hidden = false;
      m.className = 'of-feedback ' + kind;
      m.textContent = text;
    }

    function readFormCfg() {
      const proxyUrl = String(document.getElementById('ofCfgProxy').value || '').trim();
      const proxyToken = String((document.getElementById('ofCfgProxyToken') && document.getElementById('ofCfgProxyToken').value) || '').trim();
      const clientId = String(document.getElementById('ofCfgClientId').value || '').trim();
      const clientSecret = String(document.getElementById('ofCfgClientSecret').value || '').trim();
      const fromDateVal = String(document.getElementById('ofCfgFromDate').value || '').trim();
      const autoApplyEl = document.getElementById('ofCfgAutoApply');
      const autoApplyIncremental = autoApplyEl ? Boolean(autoApplyEl.checked) : true;
      const rawItems = String(document.getElementById('ofCfgItemIds').value || '');
      const itemIds = rawItems
        .split(/[\s,;]+/)
        .map(function (x) { return x.trim(); })
        .filter(Boolean);

      const proxyCheck = validateProxyUrl(proxyUrl);
      if (!proxyCheck.ok) {
        return { error: proxyCheck.error };
      }

      const fromCheck = validateFromDate(fromDateVal);
      if (!fromCheck.ok) {
        return { error: fromCheck.error };
      }

      for (let i = 0; i < itemIds.length; i++) {
        if (!isValidItemId(itemIds[i])) {
          return {
            error: 'Item ID inválido ("' + itemIds[i].slice(0, 32) + '"). Use apenas letras, números, "-" ou "_" (8 a 64 caracteres, ex.: UUID do Meu Pluggy).'
          };
        }
      }

      return {
        cfg: {
          provider: 'pluggy',
          proxyUrl: proxyCheck.normalized,
          proxyToken: proxyToken,
          clientId: clientId,
          clientSecret: clientSecret,
          fromDate: fromCheck.date,
          autoApplyIncremental: autoApplyIncremental,
          itemIds: itemIds
        }
      };
    }

    document.getElementById('ofToggleProxyToken').onclick = function () {
      const inp = document.getElementById('ofCfgProxyToken');
      if (inp) inp.type = inp.type === 'password' ? 'text' : 'password';
    };

    document.getElementById('ofToggleSecret').onclick = function () {
      const inp = document.getElementById('ofCfgClientSecret');
      if (inp) inp.type = inp.type === 'password' ? 'text' : 'password';
    };

    document.getElementById('ofCopyWorker').onclick = async function () {
      try {
        await navigator.clipboard.writeText(buildCloudflareWorkerCode());
        showCfgMsg('ok', 'Código do Cloudflare Worker copiado para a área de transferência!');
      } catch (e) {
        showCfgMsg('err', 'Não foi possível copiar automaticamente. Verifique a permissão da área de transferência.');
      }
    };

    document.getElementById('ofCfgClear').onclick = function () {
      saveOfConfig({ proxyUrl: '', proxyToken: '', clientId: '', clientSecret: '', fromDate: getDefaultFromDate(), autoApplyIncremental: true, itemIds: [] });
      closeModal();
      render();
    };

    document.getElementById('ofCfgSave').onclick = function () {
      const parsed = readFormCfg();
      if (parsed.error) { showCfgMsg('err', parsed.error); return; }
      saveOfConfig(parsed.cfg);
      closeModal();
      render();
    };

    document.getElementById('ofCfgSaveSync').onclick = function () {
      const parsed = readFormCfg();
      if (parsed.error) { showCfgMsg('err', parsed.error); return; }
      if (!parsed.cfg.itemIds.length) {
        showCfgMsg('err', 'Informe pelo menos 1 Item ID para sincronizar.');
        return;
      }
      saveOfConfig(parsed.cfg);
      closeModal();
      render();
      syncPluggy({ mode: 'auto' });
    };
  }

  // ===== MODAL: CONCILIAÇÃO MANUAL / CONSOLIDADA =====
  function openReconcileModal(prefillBalance, label) {
    const b = bridge();
    if (!b) return;
    const todayProj = b.getTodayProjectedBalance ? b.getTodayProjectedBalance() : 0;
    const initialVal = (prefillBalance !== null && prefillBalance !== undefined && isFinite(Number(prefillBalance)))
      ? round2(prefillBalance)
      : todayProj;
    let sign = initialVal < 0 ? 'neg' : 'pos';

    const bodyEl = openModal(
      'Conciliar Saldo Real de Hoje',
      '<p class="of-card-sub" style="margin-bottom:12px">' +
        (label ? ('Baseado em <strong>' + esc(label) + '</strong>. ') : '') +
        'Informe seu saldo real disponível hoje (' + esc(formatDateBR(getTodayStr())) + '). O Financeiro recalculará automaticamente o saldo base do mês atual para que o Saldo Previsto de HOJE bata no centavo.' +
      '</p>' +
      '<div class="of-preview-summary" style="grid-template-columns:1fr 1fr">' +
        '<div class="of-sum-pill"><span>Saldo Previsto Hoje (Atual)</span><strong class="' + (todayProj >= 0 ? 'c-green' : 'c-red') + '">' + esc(formatBRL(todayProj)) + '</strong></div>' +
        '<div class="of-sum-pill"><span>Mês Base</span><strong>' + esc(b.formatMonthShort(b.CURRENT_YM)) + '</strong></div>' +
      '</div>' +
      '<div class="sign-grid" id="ofRecSignGrid">' +
        '<button type="button" class="sign-btn" data-sign="pos" data-active="' + (sign === 'pos' ? 'true' : 'false') + '">+ Positivo</button>' +
        '<button type="button" class="sign-btn" data-sign="neg" data-active="' + (sign === 'neg' ? 'true' : 'false') + '">− Negativo</button>' +
      '</div>' +
      '<div class="fg">' +
        '<label for="ofRecVal">Saldo Real Consolidado Hoje (R$)</label>' +
        '<input type="text" id="ofRecVal" inputmode="decimal" value="' + esc(formatBRL(Math.abs(initialVal))) + '">' +
      '</div>' +
      '<div class="of-modal-foot">' +
        '<button type="button" class="btn" id="ofRecCancel">Cancelar</button>' +
        '<button type="button" class="btn btn-green" id="ofRecConfirm">Conciliar no Centavo</button>' +
      '</div>'
    );

    if (!bodyEl) return;

    const valInput = document.getElementById('ofRecVal');
    valInput.addEventListener('input', function () {
      const digits = String(valInput.value || '').replace(/\D/g, '');
      const num = digits ? parseInt(digits, 10) / 100 : 0;
      valInput.value = formatBRL(num);
    });

    document.getElementById('ofRecSignGrid').onclick = function (e) {
      const btn = e.target.closest('.sign-btn');
      if (!btn) return;
      sign = btn.dataset.sign;
      document.querySelectorAll('#ofRecSignGrid .sign-btn').forEach(function (el) {
        el.setAttribute('data-active', el.dataset.sign === sign ? 'true' : 'false');
      });
    };

    document.getElementById('ofRecCancel').onclick = closeModal;
    document.getElementById('ofRecConfirm').onclick = function () {
      const digits = String(valInput.value || '').replace(/\D/g, '');
      const absAmt = digits ? parseInt(digits, 10) / 100 : 0;
      const realBal = absAmt === 0 ? 0 : (sign === 'neg' ? -absAmt : absAmt);
      b.reconcileRealBalance(realBal);
      closeModal();
      render();
      showLocalFeedback('ok', 'Saldo Previsto de HOJE conciliado exatamente para ' + formatBRL(realBal) + '!');
    };
  }

  // ===== FILE HANDLING =====
  function handleFile(file) {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      showLocalFeedback('err', 'Arquivo muito grande (máximo 15 MB).');
      return;
    }
    showLocalFeedback('', '');
    const reader = new FileReader();
    reader.onload = function (ev) {
      try {
        const text = decodeBufferSmart(ev.target.result);
        const parsed = parseUploadedText(text, file.name);
        const hasInvOrLoan = (Array.isArray(parsed.investments) && parsed.investments.length > 0) ||
          (Array.isArray(parsed.loans) && parsed.loans.length > 0);
        const hasCardData = (Array.isArray(parsed.cardTransactions) && parsed.cardTransactions.length > 0) ||
          (Array.isArray(parsed.creditCards) && parsed.creditCards.length > 0);
        const isOnlyCredit = Boolean(parsed.isCreditFile) && !hasInvOrLoan && !(Array.isArray(parsed.transactions) && parsed.transactions.length > 0);

        const hasTxs = Array.isArray(parsed.transactions) && parsed.transactions.length > 0;
        const hasAllowedCardData = ofState.importCreditCards !== false && hasCardData;
        const hasBankAccountsWithBal = Array.isArray(parsed.accounts) && parsed.accounts.some(function (a) {
          return a && !isCreditAccount(a) && a.balance !== null && a.balance !== undefined;
        });

        if (parsed.portoCardBlocked && !hasTxs && !hasAllowedCardData && !hasInvOrLoan && !hasBankAccountsWithBal) {
          showLocalFeedback(
            'err',
            '🛡️ Fatura do Cartão Porto Bank não importada ("' + file.name + '"): o Cartão Porto é gerido manualmente no Financeiro (apenas pagamentos via Pix na conta corrente são importados).'
          );
          return;
        }

        if (ofState.importCreditCards === false && isOnlyCredit) {
          showLocalFeedback(
            'err',
            '🛡️ Arquivo de Cartão de Crédito ignorado ("' + file.name + '"). Marque a opção "Importar compras de Cartão de Crédito" abaixo para importar suas compras no pilar Cartão sem alterar o saldo da conta.'
          );
          return;
        }
        if (ofState.importCreditCards === false && hasCardData) {
          parsed.cardTransactions = [];
          parsed.creditCards = [];
        }

        if (!hasTxs && !hasAllowedCardData && !hasInvOrLoan && !hasBankAccountsWithBal) {
          if (parsed.ignoredCreditCount > 0) {
            showLocalFeedback('err', '🛡️ Este arquivo continha apenas conta(s) de Cartão de Crédito, que foram ignoradas conforme sua preferência.');
          } else {
            showLocalFeedback('err', 'Nenhuma transação, cartão, investimento ou empréstimo encontrado em "' + file.name + '".');
          }
          return;
        }
        openPreviewModal(parsed);
      } catch (err) {
        showLocalFeedback('err', 'Não foi possível ler "' + file.name + '": ' + (err && err.message ? err.message : err));
      }
    };
    reader.onerror = function () {
      showLocalFeedback('err', 'Erro ao ler o arquivo selecionado.');
    };
    reader.readAsArrayBuffer(file);
  }

  // ===== RENDER TAB =====
  function getConsolidatedRealBalance() {
    const withBal = (ofState.accounts || []).filter(function (a) {
      return a && !isCreditAccount(a) && a.balance !== null && a.balance !== undefined && isFinite(Number(a.balance));
    });
    if (!withBal.length) return { hasBalance: false, total: 0, count: 0 };
    const total = round2(withBal.reduce(function (acc, a) { return acc + Number(a.balance); }, 0));
    return { hasBalance: true, total: total, count: withBal.length };
  }

  function render() {
    const b = bridge();
    if (!b) return;

    const kpiEl = document.getElementById('kpiOpenFinance');
    const accListEl = document.getElementById('ofAccountsList');
    const accCountEl = document.getElementById('ofAccountsCount');
    const ccListEl = document.getElementById('ofCreditCardsList');
    const ccCountEl = document.getElementById('ofCreditCardsCount');
    const invListEl = document.getElementById('ofInvestmentsList');
    const invCountEl = document.getElementById('ofInvestmentsCount');
    const btnSyncAllInv = document.getElementById('btnOfSyncAllInv');
    const loanListEl = document.getElementById('ofLoansList');
    const loanCountEl = document.getElementById('ofLoansCount');
    const chkImportCredit = document.getElementById('ofChkImportCredit');
    if (!kpiEl || !accListEl) return;

    if (chkImportCredit) {
      chkImportCredit.checked = ofState.importCreditCards !== false;
    }

    const cons = getConsolidatedRealBalance();
    const todayProj = b.getTodayProjectedBalance ? b.getTodayProjectedBalance() : 0;
    const diff = cons.hasBalance ? round2(cons.total - todayProj) : null;

    const investments = Array.isArray(ofState.investments) ? ofState.investments : [];
    const totalInvested = round2(investments.reduce(function (acc, inv) { return acc + (Number(inv && inv.balance) || 0); }, 0));
    const loans = Array.isArray(ofState.loans) ? ofState.loans : [];
    const totalDebt = round2(loans.reduce(function (acc, ln) { return acc + (Number(ln && ln.outstandingBalance) || 0); }, 0));

    let diffSub = 'Importe ou concilie um extrato';
    if (diff !== null) {
      diffSub = Math.abs(diff) < 0.01
        ? 'Conciliado no centavo ✓'
        : ('Diferença vs real: ' + formatSignedBRL(diff));
    }

    kpiEl.innerHTML =
      '<div class="kpi">' +
        '<div class="k-lbl">Saldo Real Consolidado</div>' +
        '<div class="k-val ' + (cons.hasBalance ? (cons.total >= 0 ? 'c-green' : 'c-red') : '') + '">' + esc(cons.hasBalance ? formatBRL(cons.total) : '—') + '</div>' +
        '<div class="k-sub">' + esc(cons.count ? (cons.count + ' conta(s) corrente(s)') : 'Nenhuma conta com saldo ainda') + '</div>' +
      '</div>' +
      '<div class="kpi">' +
        '<div class="k-lbl">Saldo Previsto Hoje</div>' +
        '<div class="k-val ' + (todayProj >= 0 ? 'c-green' : 'c-red') + '">' + esc(formatBRL(todayProj)) + '</div>' +
        '<div class="k-sub">' + esc(diffSub) + '</div>' +
      '</div>' +
      '<div class="kpi">' +
        '<div class="k-lbl">Total Investido</div>' +
        '<div class="k-val c-blue">' + esc(investments.length ? formatBRL(totalInvested) : '—') + '</div>' +
        '<div class="k-sub">' + esc(investments.length ? (investments.length + ' ativo(s) • Sync em Caixinhas') : 'Nenhum investimento importado') + '</div>' +
      '</div>' +
      '<div class="kpi">' +
        '<div class="k-lbl">Empréstimos (Saldo Devedor)</div>' +
        '<div class="k-val ' + (loans.length && totalDebt > 0 ? 'c-red' : '') + '">' + esc(loans.length ? formatBRL(totalDebt) : '—') + '</div>' +
        '<div class="k-sub">' + esc(loans.length ? (loans.length + ' contrato(s) ativo(s)') : 'Nenhum empréstimo ativo') + '</div>' +
      '</div>';

    // Pluggy status card
    const cfg = loadOfConfig();
    updatePluggyControls(cfg);
    if (!pluggyBusy) {
      if (cfg.itemIds.length) {
        const incInfo = computeIncrementalFromDate(ofState.lastSyncAt, cfg.fromDate, 3);
        if (incInfo.mode === 'incremental') {
          setPluggyStatus(
            'ok',
            'Conectado • ' + cfg.itemIds.length + ' item(ns) • Última atualização: ' +
              formatFullDateTimeBR(ofState.lastSyncAt) +
              ' • Próxima busca incremental a partir de ' + formatDateBR(incInfo.fromDate)
          );
        } else {
          const modeTxt = cfg.proxyUrl ? 'via Proxy HTTPS privado' : 'conexão direta';
          const periodTxt = 'a partir de ' + formatDateBR(cfg.fromDate || getDefaultFromDate()) + ' até próximos lançamentos';
          setPluggyStatus('ok', 'Configurado (' + cfg.itemIds.length + ' item(ns) • ' + modeTxt + ' • ' + periodTxt + '). Pronto para sincronizar.');
        }
      } else {
        setPluggyStatus('', 'Conexão automática ainda não configurada. Use "Configurar Meu Pluggy" ou importe OFX/CSV grátis ao lado.');
      }
    }

    const srcLabels = { ofx: 'OFX', csv: 'CSV', json: 'JSON', pluggy: 'Pluggy', sandbox: 'Sandbox', manual: 'Manual' };

    // 1. Contas Correntes
    const visibleAccounts = (ofState.accounts || []).filter(function (a) { return a && !isCreditAccount(a); });
    if (accCountEl) {
      accCountEl.textContent = visibleAccounts.length + ' conta(s) corrente(s) registrada(s)';
    }

    if (!visibleAccounts.length) {
      accListEl.innerHTML =
        '<div class="of-empty">' +
          'Nenhuma conta corrente importada ainda.<br>' +
          'Arraste um arquivo <strong>OFX / CSV / JSON</strong>, conecte seu <strong>Meu Pluggy</strong> ou clique em <strong>Testar com Dados Simulados (Sandbox)</strong>.' +
        '</div>';
    } else {
      accListEl.innerHTML = visibleAccounts.map(function (acc) {
        const hasBal = acc.balance !== null && acc.balance !== undefined && isFinite(Number(acc.balance));
        const balText = hasBal ? formatBRL(acc.balance) : 'Sem saldo no arquivo';
        const balCls = hasBal ? (Number(acc.balance) >= 0 ? 'c-green' : 'c-red') : '';
        const srcTag = srcLabels[acc.source] || 'Extrato';
        return (
          '<div class="of-acc-card">' +
            '<div>' +
              '<div class="of-acc-top">' +
                '<div>' +
                  '<div class="of-acc-bank">' + esc(acc.bank || 'Conta') + '</div>' +
                  '<div class="of-acc-sub">' + esc(acc.name || 'Conta Corrente') + '</div>' +
                '</div>' +
                '<span class="of-badge of-badge-muted">' + esc(srcTag) + '</span>' +
              '</div>' +
              '<div class="of-acc-bal ' + balCls + '" style="margin-top:8px">' + esc(balText) + '</div>' +
              '<div class="of-acc-meta">' +
                esc((acc.txCount || 0) + ' lançamento(s) • Atualizado ' + formatDateTimeBR(acc.updatedAt)) +
              '</div>' +
            '</div>' +
            '<div class="of-acc-acts">' +
              (hasBal
                ? '<button type="button" class="btn btn-green btn-sm" data-of-rec-acc="' + esc(acc.id) + '">Conciliar Saldo</button>'
                : '') +
              '<button type="button" class="btn btn-red btn-sm" data-of-del-acc="' + esc(acc.id) + '">Remover</button>' +
            '</div>' +
          '</div>'
        );
      }).join('');
    }

    // 1b. Cartões de Crédito (cores ergonômicas por emissor)
    const creditCards = Array.isArray(ofState.creditCards) ? ofState.creditCards : [];
    const totalCardsBill = round2(creditCards.reduce(function (acc, c) { return acc + (Number(c && c.currentBill) || 0); }, 0));
    if (ccCountEl) {
      ccCountEl.textContent = creditCards.length + ' cartão(ões) • Faturas ' + formatBRL(totalCardsBill);
    }
    if (ccListEl) {
      if (!creditCards.length) {
        ccListEl.innerHTML =
          '<div class="of-empty">' +
            'Nenhum cartão de crédito sincronizado ainda.<br>' +
            'Sincronize pelo <strong>Meu Pluggy</strong>, importe uma fatura <strong>OFX / CSV / JSON</strong> ou teste o <strong>Sandbox</strong>.' +
          '</div>';
      } else {
        ccListEl.innerHTML = creditCards.map(function (cc) {
          const cardDisplay = sanitizeCardLabelDigits(cc.cardName || cc.bank || 'Cartão') || 'Cartão';
          const bankDisplay = sanitizeCardLabelDigits(cc.bank || '');
          const brandKey = cc.brand || resolveCardBrand(cardDisplay + ' ' + bankDisplay);
          const brand = esc(brandKey);
          const hasLimit = cc.creditLimit !== null && cc.creditLimit !== undefined && Number(cc.creditLimit) > 0;
          const usedPct = hasLimit
            ? Math.max(0, Math.min(100, Math.round((Number(cc.currentBill || 0) / Number(cc.creditLimit)) * 100)))
            : 0;
          const cyc = (ofState.cardCycles && ofState.cardCycles[brandKey]) ? ofState.cardCycles[brandKey] : null;
          const effDueDay = (cyc && cyc.manualDue && sanitizeCycleDay(cyc.dueDay))
            ? cyc.dueDay
            : (sanitizeCycleDay(cc.dueDay) || extractDayFromIso(cc.balanceDueDate) || (cyc ? sanitizeCycleDay(cyc.dueDay) : null));
          const realClosingDay = (cyc && cyc.manualClosing && sanitizeCycleDay(cyc.closingDay))
            ? cyc.closingDay
            : (sanitizeCycleDay(cc.closingDay) || extractDayFromIso(cc.balanceCloseDate) || (cyc ? sanitizeCycleDay(cyc.closingDay) : null));
          const estClosingDay = !realClosingDay && effDueDay ? estimateClosingDayFromDue(effDueDay) : null;
          const datesParts = [];
          if (realClosingDay) datesParts.push('Fecha dia ' + realClosingDay);
          else if (estClosingDay) datesParts.push('Fecha dia ' + estClosingDay + ' (~ Estimado)');
          else if (cc.balanceCloseDate) datesParts.push('Fecha: ' + formatDateBR(cc.balanceCloseDate));
          if (effDueDay) datesParts.push('Vence dia ' + effDueDay);
          else if (cc.balanceDueDate) datesParts.push('Vence: ' + formatDateBR(cc.balanceDueDate));
          if (Array.isArray(cc.bills) && cc.bills.length > 0) datesParts.push(cc.bills.length + ' fatura(s) /bills');
          const subParts = [
            (bankDisplay && bankDisplay.toLowerCase() !== cardDisplay.toLowerCase()) ? bankDisplay : '',
            cc.level || ''
          ].filter(Boolean);
          return (
            '<div class="of-acc-card is-credit-card" data-card-brand="' + brand + '">' +
              '<div>' +
                '<div class="of-acc-top">' +
                  '<div>' +
                    '<div class="of-acc-bank">💳 ' + esc(cardDisplay) + '</div>' +
                    '<div class="of-acc-sub">' + esc(subParts.join(' • ') || 'Cartão de Crédito') + '</div>' +
                  '</div>' +
                  '<span class="of-badge of-badge-muted">' + esc(srcLabels[cc.source] || 'Cartão') + '</span>' +
                '</div>' +
                '<div class="of-acc-bal" style="margin-top:8px">' + esc(formatBRL(cc.currentBill)) + '</div>' +
                (hasLimit
                  ? (
                    '<div class="of-cc-limit-track" role="progressbar" aria-valuenow="' + usedPct + '" aria-valuemin="0" aria-valuemax="100">' +
                      '<div class="of-cc-limit-fill" style="width:' + usedPct + '%"></div>' +
                    '</div>' +
                    '<div class="of-acc-meta">' +
                      esc('Limite: ' + formatBRL(cc.creditLimit) + ' (' + usedPct + '% usado)' +
                        (cc.availableCreditLimit != null ? (' • Disp.: ' + formatBRL(cc.availableCreditLimit)) : '')) +
                    '</div>'
                  )
                  : '') +
                '<div class="of-acc-meta" style="margin-top:4px">' +
                  esc(datesParts.concat([
                    (cc.txCount || 0) + ' compra(s)',
                    'Atualizado ' + formatDateTimeBR(cc.updatedAt)
                  ]).join(' • ')) +
                '</div>' +
              '</div>' +
              '<div class="of-acc-acts">' +
                '<button type="button" class="btn btn-sm" data-of-edit-card="' + esc(cc.id) + '">✎ Nome / Cor</button>' +
                '<button type="button" class="btn btn-red btn-sm" data-of-del-cc="' + esc(cc.id) + '">Remover</button>' +
              '</div>' +
            '</div>'
          );
        }).join('');
      }
    }

    // 2. Investimentos
    const existingCaixinhaIds = new Set(
      ((b.getState && Array.isArray(b.getState().caixinhas)) ? b.getState().caixinhas : [])
        .map(function (c) { return String(c && c.id || ''); })
    );
    if (invCountEl) {
      invCountEl.textContent = investments.length + ' ativo(s) • Total ' + formatBRL(totalInvested);
    }
    if (btnSyncAllInv) {
      btnSyncAllInv.disabled = investments.length === 0;
    }

    if (invListEl) {
      if (!investments.length) {
        invListEl.innerHTML =
          '<div class="of-empty">' +
            'Nenhum investimento sincronizado ainda.<br>' +
            'Sincronize pelo <strong>Meu Pluggy</strong>, importe um <strong>JSON Open Finance</strong> ou teste o <strong>Sandbox</strong>.' +
          '</div>';
      } else {
        invListEl.innerHTML = investments.map(function (inv) {
          const isLinked = existingCaixinhaIds.has(String(inv.caixinhaId || ''));
          const rateTxt = inv.rate !== null ? (inv.rate + '%' + (inv.rateType ? (' ' + inv.rateType) : '')) : '';
          const profitTxt = inv.amountProfit !== null && Math.abs(inv.amountProfit) >= 0.01
            ? ('Rendimento: ' + formatSignedBRL(inv.amountProfit))
            : '';
          return (
            '<div class="of-acc-card">' +
              '<div>' +
                '<div class="of-acc-top">' +
                  '<div>' +
                    '<div class="of-acc-bank">' + esc(inv.name) + '</div>' +
                    '<div class="of-acc-sub">' +
                      esc(inv.institution) +
                    '</div>' +
                  '</div>' +
                  '<span class="of-badge of-badge-blue">' + esc(inv.typeLabel || 'Investimento') + '</span>' +
                '</div>' +
                '<div class="of-acc-bal c-blue" style="margin-top:8px">' + esc(formatBRL(inv.balance)) + '</div>' +
                '<div class="of-tx-meta" style="margin-top:4px">' +
                  (inv.code ? '<span class="of-badge of-badge-purple">' + esc(inv.code) + '</span>' : '') +
                  (rateTxt ? '<span class="of-badge of-badge-muted">' + esc(rateTxt) + '</span>' : '') +
                  (isLinked ? '<span class="of-badge of-badge-green">Em Caixinhas ✓</span>' : '<span class="of-badge of-badge-muted">Não vinculado</span>') +
                '</div>' +
                '<div class="of-acc-meta" style="margin-top:6px">' +
                  esc([
                    profitTxt,
                    inv.dueDate ? ('Venc.: ' + formatDateBR(inv.dueDate)) : '',
                    'Atualizado ' + formatDateTimeBR(inv.updatedAt)
                  ].filter(Boolean).join(' • ')) +
                '</div>' +
              '</div>' +
              '<div class="of-acc-acts">' +
                '<button type="button" class="btn btn-brand btn-sm" data-of-sync-inv="' + esc(inv.id) + '">' + (isLinked ? 'Atualizar Caixinha' : 'Sincronizar em Caixinha') + '</button>' +
                '<button type="button" class="btn btn-red btn-sm" data-of-del-inv="' + esc(inv.id) + '">Remover</button>' +
              '</div>' +
            '</div>'
          );
        }).join('');
      }
    }

    // 3. Empréstimos
    const existingRuleIds = new Set(
      ((b.getState && Array.isArray(b.getState().rules)) ? b.getState().rules : [])
        .map(function (r) { return String(r && r.id || ''); })
    );
    if (loanCountEl) {
      loanCountEl.textContent = loans.length + ' contrato(s) ativo(s) • Saldo devedor ' + formatBRL(totalDebt);
    }
    if (loanListEl) {
      if (!loans.length) {
        loanListEl.innerHTML =
          '<div class="of-empty">' +
            'Nenhum empréstimo ou financiamento ativo registrado.<br>' +
            'Quando existir no <strong>Meu Pluggy</strong> ou <strong>Sandbox</strong>, você poderá acompanhar parcelas pagas e importar vencimentos no fluxo.' +
          '</div>';
      } else {
        loanListEl.innerHTML = loans.map(function (ln) {
          const pct = ln.totalInstallments > 0
            ? (Math.max(0, Math.min(100, Math.round((ln.paidInstallments / ln.totalInstallments) * 100))) || 0)
            : 0;
          const isImported = existingRuleIds.has(String(ln.ruleId || ''));
          const srcKind = ln.installmentSource || 'estimated';
          const srcBadgeCls = srcKind === 'manual' ? 'of-badge-purple' : (srcKind === 'releases' ? 'of-badge-green' : 'of-badge-amber');
          const srcBadgeLbl = ln.installmentSourceLabel || (srcKind === 'manual' ? 'Manual' : (srcKind === 'releases' ? 'Real / releases' : '~ Estimado'));
          return (
            '<div class="of-acc-card">' +
              '<div>' +
                '<div class="of-acc-top">' +
                  '<div>' +
                    '<div class="of-acc-bank">' + esc(ln.name) + '</div>' +
                    '<div class="of-acc-sub">' + esc(ln.institution) + '</div>' +
                  '</div>' +
                  (ln.cetAnnual
                    ? '<span class="of-badge of-badge-amber">CET ' + esc(String(ln.cetAnnual).replace('.', ',')) + '% a.a.</span>'
                    : '<span class="of-badge of-badge-muted">' + esc(srcLabels[ln.source] || 'Contrato') + '</span>') +
                '</div>' +
                '<div class="of-acc-bal c-red" style="margin-top:8px">' + esc(formatBRL(ln.outstandingBalance)) + '</div>' +
                '<div class="of-loan-prog" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100">' +
                  '<div class="of-loan-prog-fill" style="width:' + pct + '%"></div>' +
                '</div>' +
                '<div class="of-tx-meta" style="margin-top:6px">' +
                  '<span class="of-badge ' + srcBadgeCls + '">' + esc(srcBadgeLbl) + '</span>' +
                  (ln.installmentAmount > 0 ? '<span class="of-badge of-badge-muted">Parcela: ' + esc(formatBRL(ln.installmentAmount)) + '</span>' : '') +
                '</div>' +
                '<div class="of-acc-meta" style="margin-top:4px">' +
                  esc(
                    (ln.totalInstallments > 0
                      ? (ln.paidInstallments + '/' + ln.totalInstallments + ' pagas (' + ln.remainingInstallments + ' restantes)')
                      : (ln.remainingInstallments + ' parcela(s) restante(s)')) +
                    ' • Próx. venc.: ' + formatDateBR(ln.nextDueDate)
                  ) +
                '</div>' +
                (ln.pastDueInstallments > 0
                  ? '<div class="of-tx-meta" style="margin-top:4px"><span class="of-badge of-badge-red">' + esc(ln.pastDueInstallments + ' parcela(s) em atraso') + '</span></div>'
                  : '') +
                (Array.isArray(ln.balloonPayments) && ln.balloonPayments.length > 0
                  ? '<div class="of-acc-meta" style="margin-top:4px">' + esc(ln.balloonPayments.length + ' parcela(s) balão futura(s)') + '</div>'
                  : '') +
              '</div>' +
              '<div class="of-acc-acts">' +
                '<button type="button" class="btn btn-sm" data-of-edit-loan="' + esc(ln.id) + '">✎ Editar Parcela</button>' +
                '<button type="button" class="btn btn-brand btn-sm" data-of-import-loan="' + esc(ln.id) + '">' + (isImported ? 'Atualizar Parcelas' : 'Importar Parcelas') + '</button>' +
                '<button type="button" class="btn btn-red btn-sm" data-of-del-loan="' + esc(ln.id) + '">Remover</button>' +
              '</div>' +
            '</div>'
          );
        }).join('');
      }
    }
  }

  // ===== MODAL: EDITAR NOME & COR/EMISSOR DO CARTÃO =====
  function openEditCardModal(cardId) {
    const cards = Array.isArray(ofState.creditCards) ? ofState.creditCards : [];
    const card = cards.find(function (c) { return c && c.id === cardId; });
    if (!card) return;

    const currentName = sanitizeCardLabelDigits(card.cardName || card.name || card.bank || 'Cartão') || 'Cartão';
    const detectedBrand = OF_SYNC_CARD_BRAND_MAP[card.brand]
      ? card.brand
      : resolveCardBrand(currentName + ' ' + (card.bank || ''));
    const currentBrand = OF_SYNC_CARD_BRAND_MAP[detectedBrand] ? detectedBrand : 'nubank';
    const initialMeta = OF_SYNC_CARD_BRAND_MAP[currentBrand];

    const brandOptsHtml = OF_SYNC_CARD_BRAND_OPTIONS.map(function (opt) {
      return '<option value="' + esc(opt.value) + '"' + (opt.value === currentBrand ? ' selected' : '') + '>' + esc(opt.label) + '</option>';
    }).join('');

    const cycCur = (ofState.cardCycles && ofState.cardCycles[currentBrand]) ? ofState.cardCycles[currentBrand] : null;
    const initDue = (cycCur && cycCur.manualDue && sanitizeCycleDay(cycCur.dueDay))
      ? cycCur.dueDay
      : (sanitizeCycleDay(card.dueDay) || extractDayFromIso(card.balanceDueDate) || (cycCur ? sanitizeCycleDay(cycCur.dueDay) : null));
    const initCloseReal = (cycCur && cycCur.manualClosing && sanitizeCycleDay(cycCur.closingDay))
      ? cycCur.closingDay
      : (sanitizeCycleDay(card.closingDay) || extractDayFromIso(card.balanceCloseDate) || (cycCur ? sanitizeCycleDay(cycCur.closingDay) : null));
    const initCloseEst = !initCloseReal && initDue ? estimateClosingDayFromDue(initDue) : null;

    const bodyEl = openModal(
      'Editar Cartão — Emissor, Cor & Ciclo',
      '<p class="of-card-sub" style="margin-bottom:10px">Escolha a instituição deste cartão sincronizado (<strong>Nubank</strong>, <strong>Mercado Pago</strong> ou <strong>Itaú</strong>; o Cartão Porto permanece manual) e ajuste os dias de fechamento e vencimento se necessário.</p>' +
      '<div class="of-edit-card-preview" id="ofEditCardPreview" data-card-brand="' + esc(currentBrand) + '">' +
        '<span class="card-pill cc-pill" id="ofEditCardPreviewPill" data-card-brand="' + esc(currentBrand) + '">💳 ' + esc(initialMeta.prefix) + '</span>' +
        '<span class="hint-txt">Prévia da tag</span>' +
      '</div>' +
      '<div class="fg">' +
        '<label for="ofEditCardBrand">Emissor / Cor da Pill</label>' +
        '<select id="ofEditCardBrand">' + brandOptsHtml + '</select>' +
      '</div>' +
      '<div class="fg">' +
        '<label for="ofEditCardName">Nome exibido do Cartão (derivado da instituição)</label>' +
        '<input type="text" id="ofEditCardName" maxlength="40" value="' + esc(initialMeta.prefix) + '" readonly aria-readonly="true" autocomplete="off">' +
      '</div>' +
      '<div class="row-2">' +
        '<div class="fg">' +
          '<label for="ofEditCardClosingDay">Dia de Fechamento (1–31)' + (initCloseEst ? ' <span class="of-cycle-est">~ Estimado</span>' : '') + '</label>' +
          '<input type="number" id="ofEditCardClosingDay" min="1" max="31" placeholder="' + esc(initCloseEst ? ('~ Estimado: dia ' + initCloseEst) : 'Ex.: 10') + '" value="' + esc(initCloseReal != null ? String(initCloseReal) : '') + '">' +
        '</div>' +
        '<div class="fg">' +
          '<label for="ofEditCardDueDay">Dia de Vencimento (1–31)</label>' +
          '<input type="number" id="ofEditCardDueDay" min="1" max="31" placeholder="Ex.: 17" value="' + esc(initDue != null ? String(initDue) : '') + '">' +
        '</div>' +
      '</div>' +
      '<div id="ofEditCardMsg" class="of-feedback" hidden style="margin-bottom:10px"></div>' +
      '<div class="of-modal-foot">' +
        '<button type="button" class="btn" id="ofEditCardCancel">Cancelar</button>' +
        '<button type="button" class="btn btn-brand" id="ofEditCardSave">Salvar Emissor &amp; Cor</button>' +
      '</div>'
    );

    if (!bodyEl) return;

    const brandSel = document.getElementById('ofEditCardBrand');
    const nameInp = document.getElementById('ofEditCardName');
    const closeInp = document.getElementById('ofEditCardClosingDay');
    const dueInp = document.getElementById('ofEditCardDueDay');
    const previewBox = document.getElementById('ofEditCardPreview');
    const previewPill = document.getElementById('ofEditCardPreviewPill');
    const msgEl = document.getElementById('ofEditCardMsg');
    const cancelBtn = document.getElementById('ofEditCardCancel');
    const saveBtn = document.getElementById('ofEditCardSave');

    if (brandSel && !OF_SYNC_CARD_BRAND_MAP[brandSel.value]) {
      brandSel.value = currentBrand;
    }

    function updatePreview() {
      const opt = (brandSel && OF_SYNC_CARD_BRAND_MAP[brandSel.value]) ? OF_SYNC_CARD_BRAND_MAP[brandSel.value] : initialMeta;
      if (nameInp) nameInp.value = opt.prefix;
      if (previewBox) previewBox.setAttribute('data-card-brand', opt.value);
      if (previewPill) {
        previewPill.setAttribute('data-card-brand', opt.value);
        previewPill.textContent = '💳 ' + opt.prefix;
      }
    }

    if (brandSel) {
      brandSel.onchange = function () {
        updatePreview();
      };
    }

    if (cancelBtn) cancelBtn.onclick = closeModal;

    if (saveBtn) {
      saveBtn.onclick = function () {
        const selectedBrand = brandSel ? String(brandSel.value || '') : '';
        const brandMeta = OF_SYNC_CARD_BRAND_MAP[selectedBrand];
        if (!brandMeta || selectedBrand === 'porto') {
          if (msgEl) {
            msgEl.hidden = false;
            msgEl.className = 'of-feedback err';
            msgEl.textContent = 'Selecione uma instituição válida (Nubank, Mercado Pago ou Itaú). O Cartão Porto é manual.';
          }
          if (brandSel) brandSel.focus();
          return;
        }
        const rawClose = closeInp ? String(closeInp.value || '').trim() : '';
        const rawDue = dueInp ? String(dueInp.value || '').trim() : '';
        const parsedClose = rawClose ? sanitizeCycleDay(rawClose) : null;
        const parsedDue = rawDue ? sanitizeCycleDay(rawDue) : null;
        if ((rawClose && !parsedClose) || (rawDue && !parsedDue)) {
          if (msgEl) {
            msgEl.hidden = false;
            msgEl.className = 'of-feedback err';
            msgEl.textContent = 'Informe dias válidos entre 1 e 31 para fechamento e vencimento.';
          }
          return;
        }
        const newName = brandMeta.prefix;
        const newBank = brandMeta.bank;
        const oldCardName = String(card.cardName || card.name || '').trim();

        if (!ofState.cardAliases || typeof ofState.cardAliases !== 'object') {
          ofState.cardAliases = {};
        }
        ofState.cardAliases[card.id] = {
          name: newName,
          brand: selectedBrand,
          bank: newBank
        };

        if (!ofState.cardCycles || typeof ofState.cardCycles !== 'object') {
          ofState.cardCycles = {};
        }
        const prevCyc = ofState.cardCycles[selectedBrand] || {};
        const apiDays = computeApiCardCycleDays(card);
        const closeChanged = parsedClose !== initCloseReal;
        const dueChanged = parsedDue !== initDue;
        const nextManualClose = parsedClose === null
          ? false
          : (closeChanged ? (parsedClose !== apiDays.closingDay) : Boolean(prevCyc.manualClosing));
        const nextManualDue = parsedDue === null
          ? false
          : (dueChanged ? (parsedDue !== apiDays.dueDay) : Boolean(prevCyc.manualDue));

        if (nextManualClose || nextManualDue || (prevCyc.manualBillAmount != null) || prevCyc.manualBillYm) {
          ofState.cardCycles[selectedBrand] = {
            closingDay: nextManualClose ? parsedClose : null,
            dueDay: nextManualDue ? parsedDue : null,
            manualClosing: nextManualClose,
            manualDue: nextManualDue,
            manualBillAmount: prevCyc.manualBillAmount != null ? prevCyc.manualBillAmount : null,
            manualBillYm: prevCyc.manualBillYm || '',
            updatedAt: new Date().toISOString()
          };
        } else if (ofState.cardCycles[selectedBrand]) {
          delete ofState.cardCycles[selectedBrand];
        }

        card.name = newName;
        card.cardName = newName;
        card.bank = newBank;
        card.brand = selectedBrand;
        card.acctMask = '';
        card.closingDay = nextManualClose ? parsedClose : (apiDays.closingDay || null);
        card.dueDay = nextManualDue ? parsedDue : (apiDays.dueDay || null);
        card.updatedAt = new Date().toISOString();
        ofState.creditCards = consolidateCreditCardsList(ofState.creditCards);
        saveOfState();

        const b = bridge();
        let renamedCount = 0;
        if (b && typeof b.renameCardInRules === 'function' && oldCardName && oldCardName !== newName) {
          renamedCount = b.renameCardInRules(oldCardName, newName) || 0;
        } else if (b && typeof b.renderAll === 'function') {
          b.renderAll();
        }
        if (renamedCount === 0 && b && typeof b.schedulePush === 'function') {
          b.schedulePush();
        }

        closeModal();
        render();
        showLocalFeedback(
          'ok',
          'Cartão atualizado para "' + newName + '"' +
            (renamedCount > 0 ? (' (' + renamedCount + ' compra(s) atualizada(s) na hora!).') : '.')
        );
      };
    }
  }

  // ===== MODAL: CICLOS DE FATURA (4 CARTÕES) & CARTÃO PORTO BANK MANUAL =====
  function openCardCyclesModal(focusBrand) {
    if (!ofState.cardCycles || typeof ofState.cardCycles !== 'object') {
      ofState.cardCycles = {};
    }
    const syncedByBrand = {};
    (ofState.creditCards || []).forEach(function (cc) {
      if (!cc) return;
      const br = (cc.brand && CARD_BRAND_MAP[cc.brand]) ? cc.brand : resolveCardBrand((cc.cardName || '') + ' ' + (cc.bank || ''));
      if (br && br !== 'default' && br !== 'porto') syncedByBrand[br] = cc;
    });

    const initialByBrand = {};
    const cardsHtml = CARD_BRAND_OPTIONS.map(function (opt) {
      const br = opt.value;
      const isPorto = br === 'porto';
      const cyc = ofState.cardCycles[br] || {};
      const synced = !isPorto ? syncedByBrand[br] : null;
      const apiDays = synced ? computeApiCardCycleDays(synced) : { closingDay: null, dueDay: null };
      const effDue = (cyc.manualDue && sanitizeCycleDay(cyc.dueDay))
        ? cyc.dueDay
        : (apiDays.dueDay || sanitizeCycleDay(synced && synced.dueDay) || sanitizeCycleDay(cyc.dueDay) || null);
      const effCloseReal = (cyc.manualClosing && sanitizeCycleDay(cyc.closingDay))
        ? cyc.closingDay
        : (apiDays.closingDay || sanitizeCycleDay(synced && synced.closingDay) || sanitizeCycleDay(cyc.closingDay) || null);
      initialByBrand[br] = {
        synced: synced,
        apiClose: apiDays.closingDay,
        apiDue: apiDays.dueDay,
        shownClose: effCloseReal,
        shownDue: effDue,
        prevManualClosing: Boolean(cyc.manualClosing),
        prevManualDue: Boolean(cyc.manualDue)
      };
      const estClose = !effCloseReal && effDue ? estimateClosingDayFromDue(effDue) : null;
      const portoManualVal = (isPorto && cyc.manualBillAmount != null && Number(cyc.manualBillAmount) > 0.005)
        ? formatBRL(cyc.manualBillAmount)
        : '';
      const portoManualYm = (isPorto && /^\d{4}-\d{2}$/.test(String(cyc.manualBillYm || '')))
        ? String(cyc.manualBillYm)
        : '';

      return (
        '<div class="of-cycle-card" data-card-brand="' + esc(br) + '">' +
          '<div class="of-cycle-head">' +
            '<span class="card-pill cc-pill" data-card-brand="' + esc(br) + '">💳 ' + esc(opt.prefix) + '</span>' +
            (isPorto
              ? '<span class="of-badge of-badge-blue">100% Manual &amp; Blindado</span>'
              : (estClose
                ? '<span class="of-cycle-est">Fechamento ~ Estimado (dia ' + estClose + ')</span>'
                : (synced ? '<span class="of-badge of-badge-muted">Sincronizado</span>' : '<span class="of-badge of-badge-muted">Manual</span>'))) +
          '</div>' +
          '<div class="row-2">' +
            '<div class="fg" style="margin-bottom:4px">' +
              '<label for="ofCycClose_' + esc(br) + '">Dia de fechamento (1–31)</label>' +
              '<input type="number" id="ofCycClose_' + esc(br) + '" min="1" max="31" placeholder="' + esc(estClose ? ('~ Estimado: ' + estClose) : 'Ex.: 10') + '" value="' + esc(effCloseReal != null ? String(effCloseReal) : '') + '">' +
            '</div>' +
            '<div class="fg" style="margin-bottom:4px">' +
              '<label for="ofCycDue_' + esc(br) + '">Dia de vencimento (1–31)</label>' +
              '<input type="number" id="ofCycDue_' + esc(br) + '" min="1" max="31" placeholder="Ex.: 17" value="' + esc(effDue != null ? String(effDue) : '') + '">' +
            '</div>' +
          '</div>' +
          (isPorto
            ? (
              '<div class="row-2" style="margin-top:6px">' +
                '<div class="fg" style="margin-bottom:4px">' +
                  '<label for="ofCycPortoBill">Fatura prevista/atual manual (R$ — opcional)</label>' +
                  '<input type="text" id="ofCycPortoBill" inputmode="decimal" placeholder="Deixe vazio p/ somar compras" value="' + esc(portoManualVal) + '">' +
                '</div>' +
                '<div class="fg" style="margin-bottom:4px">' +
                  '<label for="ofCycPortoYm">Mês de vencimento (opcional)</label>' +
                  '<input type="month" id="ofCycPortoYm" value="' + esc(portoManualYm) + '">' +
                '</div>' +
              '</div>' +
              '<p class="of-cycle-note">🛡️ Nenhuma sincronização Open Finance altera ou apaga estes campos do Cartão Porto Bank. Se deixar o valor vazio, o app soma automaticamente suas compras manuais no cartão Porto para o ciclo.</p>'
            )
            : '') +
        '</div>'
      );
    }).join('');

    const bodyEl = openModal(
      'Ciclos de Fatura & Porto Manual',
      '<p class="of-card-sub" style="margin-bottom:10px">Defina os dias de <strong>fechamento</strong> e <strong>vencimento</strong> de cada cartão para projetar a fatura exata no dia do vencimento (com clamp automático em meses curtos e anti-dupla contagem).</p>' +
      '<div class="of-cycle-list">' + cardsHtml + '</div>' +
      '<div id="ofCardCyclesMsg" class="of-feedback" hidden style="margin-bottom:10px"></div>' +
      '<div class="of-modal-foot">' +
        '<button type="button" class="btn" id="ofCardCyclesCancel">Cancelar</button>' +
        '<button type="button" class="btn btn-brand" id="ofCardCyclesSave">Salvar Ciclos</button>' +
      '</div>'
    );

    if (!bodyEl) return;

    function computeDefaultPortoBillYm(dueDayVal) {
      const todayIso = getTodayStr();
      const curYm = todayIso.slice(0, 7);
      const d = sanitizeCycleDay(dueDayVal);
      if (!d) return curYm;
      const parts = curYm.split('-').map(Number);
      const maxD = new Date(parts[0], parts[1], 0).getDate();
      const candDue = curYm + '-' + String(Math.min(d, maxD)).padStart(2, '0');
      if (candDue >= todayIso) return curYm;
      const nextDt = new Date(parts[0], parts[1], 1);
      return nextDt.getFullYear() + '-' + String(nextDt.getMonth() + 1).padStart(2, '0');
    }

    const portoBillInp = document.getElementById('ofCycPortoBill');
    if (portoBillInp) {
      portoBillInp.addEventListener('input', function () {
        const digits = String(portoBillInp.value || '').replace(/\D/g, '');
        if (!digits) { portoBillInp.value = ''; return; }
        portoBillInp.value = formatBRL(parseInt(digits, 10) / 100);
        const pYmEl = document.getElementById('ofCycPortoYm');
        if (pYmEl && !String(pYmEl.value || '').trim()) {
          const pDueEl = bodyEl.querySelector('[id="ofCycDue_porto"]');
          pYmEl.value = computeDefaultPortoBillYm(pDueEl ? pDueEl.value : null);
        }
      });
    }

    if (focusBrand && CARD_BRAND_MAP[focusBrand]) {
      const fInp = document.getElementById('ofCycClose_' + focusBrand);
      if (fInp) fInp.focus();
    }

    const cancelBtn = document.getElementById('ofCardCyclesCancel');
    const saveBtn = document.getElementById('ofCardCyclesSave');
    const msgEl = document.getElementById('ofCardCyclesMsg');

    if (cancelBtn) cancelBtn.onclick = closeModal;

    if (saveBtn) {
      saveBtn.onclick = function () {
        const nextCycles = {};
        const nowIso = new Date().toISOString();
        for (let i = 0; i < CARD_BRAND_OPTIONS.length; i++) {
          const br = CARD_BRAND_OPTIONS[i].value;
          const closeEl = document.getElementById('ofCycClose_' + br);
          const dueEl = document.getElementById('ofCycDue_' + br);
          const rawClose = closeEl ? String(closeEl.value || '').trim() : '';
          const rawDue = dueEl ? String(dueEl.value || '').trim() : '';
          const cDay = rawClose ? sanitizeCycleDay(rawClose) : null;
          const dDay = rawDue ? sanitizeCycleDay(rawDue) : null;
          if ((rawClose && !cDay) || (rawDue && !dDay)) {
            if (msgEl) {
              msgEl.hidden = false;
              msgEl.className = 'of-feedback err';
              msgEl.textContent = 'Informe dias válidos entre 1 e 31 para ' + CARD_BRAND_OPTIONS[i].prefix + '.';
            }
            return;
          }
          let manualBillAmount = null;
          let manualBillYm = '';
          if (br === 'porto') {
            const pBillEl = document.getElementById('ofCycPortoBill');
            const pYmEl = document.getElementById('ofCycPortoYm');
            const rawAmt = pBillEl ? String(pBillEl.value || '').trim() : '';
            if (rawAmt) {
              const parsedAmt = parseFlexibleNumber(rawAmt);
              if (parsedAmt !== null && parsedAmt > 0.005) {
                manualBillAmount = round2(Math.abs(parsedAmt));
              }
            }
            const rawYm = pYmEl ? String(pYmEl.value || '').trim() : '';
            if (/^\d{4}-\d{2}$/.test(rawYm)) {
              manualBillYm = rawYm;
            } else if (manualBillAmount !== null) {
              // Auto-preencher mês do próximo vencimento quando valor manual do Porto for informado sem mês explícito
              manualBillYm = computeDefaultPortoBillYm(dDay);
            }
          }
          const initInfo = initialByBrand[br] || { synced: null, apiClose: null, apiDue: null, shownClose: null, shownDue: null, prevManualClosing: false, prevManualDue: false };
          let isManualClose = false;
          let isManualDue = false;
          if (br === 'porto' || !initInfo.synced) {
            isManualClose = Boolean(cDay);
            isManualDue = Boolean(dDay);
          } else {
            // Cartão sincronizado: só trava manualClosing/manualDue se já era manual OU se o usuário alterou o dia em relação à API
            if (cDay === null) {
              isManualClose = false;
            } else if (cDay !== initInfo.shownClose) {
              isManualClose = (cDay !== initInfo.apiClose);
            } else {
              isManualClose = Boolean(initInfo.prevManualClosing);
            }
            if (dDay === null) {
              isManualDue = false;
            } else if (dDay !== initInfo.shownDue) {
              isManualDue = (dDay !== initInfo.apiDue);
            } else {
              isManualDue = Boolean(initInfo.prevManualDue);
            }
          }

          if (isManualClose || isManualDue || manualBillAmount !== null || manualBillYm) {
            nextCycles[br] = {
              closingDay: isManualClose ? cDay : null,
              dueDay: isManualDue ? dDay : null,
              manualClosing: isManualClose,
              manualDue: isManualDue,
              manualBillAmount: manualBillAmount,
              manualBillYm: manualBillYm,
              updatedAt: nowIso
            };
          }
        }

        ofState.cardCycles = nextCycles;
        // Espelhar closingDay/dueDay nos cartões sincronizados (restaurando valor da API quando override manual for limpo; sem jamais incluir Porto em creditCards)
        (ofState.creditCards || []).forEach(function (cc) {
          if (!cc || cc.brand === 'porto') return;
          const br = (cc.brand && CARD_BRAND_MAP[cc.brand]) ? cc.brand : resolveCardBrand((cc.cardName || '') + ' ' + (cc.bank || ''));
          const cyc = nextCycles[br];
          const apiDays = computeApiCardCycleDays(cc);
          cc.closingDay = (cyc && cyc.manualClosing && cyc.closingDay) ? cyc.closingDay : (apiDays.closingDay || null);
          cc.dueDay = (cyc && cyc.manualDue && cyc.dueDay) ? cyc.dueDay : (apiDays.dueDay || null);
        });
        saveOfState();
        const b = bridge();
        if (b && typeof b.renderAll === 'function') b.renderAll();
        closeModal();
        render();
        showLocalFeedback('ok', 'Ciclos de fechamento/vencimento salvos! Projeção de faturas atualizada.');
      };
    }
  }

  // ===== MODAL: EDITAR PARCELA MANUAL DO EMPRÉSTIMO =====
  function openEditLoanModal(loanId) {
    const loans = Array.isArray(ofState.loans) ? ofState.loans : [];
    const loan = loans.find(function (l) { return l && l.id === loanId; });
    if (!loan) return;

    const hasManual = Boolean(ofState.loanOverrides && ofState.loanOverrides[loan.id]);
    const currentAmt = round2(Number(loan.installmentAmount) || 0);
    const autoAmt = round2(Number(loan.autoInstallmentAmount != null ? loan.autoInstallmentAmount : loan.installmentAmount) || 0);

    const bodyEl = openModal(
      'Editar Parcela do Empréstimo',
      '<p class="of-card-sub" style="margin-bottom:10px"><strong>' + esc(loan.name) + '</strong> (' + esc(loan.institution) + ') — defina o valor mensal exato da parcela. Este valor manual fica protegido contra novas sincronizações Open Finance.</p>' +
      '<div class="of-preview-summary" style="grid-template-columns:1fr 1fr">' +
        '<div class="of-sum-pill"><span>Valor Atual</span><strong class="c-red">' + esc(formatBRL(currentAmt)) + '</strong></div>' +
        '<div class="of-sum-pill"><span>Saldo Devedor</span><strong>' + esc(formatBRL(loan.outstandingBalance)) + '</strong></div>' +
      '</div>' +
      '<div class="fg">' +
        '<label for="ofEditLoanVal">Valor da Parcela Mensal (R$)</label>' +
        '<input type="text" id="ofEditLoanVal" inputmode="decimal" value="' + esc(formatBRL(currentAmt)) + '">' +
      '</div>' +
      '<div id="ofEditLoanMsg" class="of-feedback" hidden style="margin-bottom:10px"></div>' +
      '<div class="of-modal-foot">' +
        (hasManual ? '<button type="button" class="btn" id="ofEditLoanClear">Restaurar Automático</button>' : '') +
        '<button type="button" class="btn" id="ofEditLoanCancel">Cancelar</button>' +
        '<button type="button" class="btn btn-brand" id="ofEditLoanSave">Salvar Parcela Manual</button>' +
      '</div>'
    );

    if (!bodyEl) return;

    const valInp = document.getElementById('ofEditLoanVal');
    const msgEl = document.getElementById('ofEditLoanMsg');
    const cancelBtn = document.getElementById('ofEditLoanCancel');
    const clearBtn = document.getElementById('ofEditLoanClear');
    const saveBtn = document.getElementById('ofEditLoanSave');

    if (valInp) {
      valInp.addEventListener('input', function () {
        const digits = String(valInp.value || '').replace(/\D/g, '');
        valInp.value = formatBRL(digits ? parseInt(digits, 10) / 100 : 0);
      });
    }

    if (cancelBtn) cancelBtn.onclick = closeModal;

    if (clearBtn) {
      clearBtn.onclick = function () {
        if (ofState.loanOverrides && ofState.loanOverrides[loan.id]) {
          delete ofState.loanOverrides[loan.id];
        }
        loan.installmentAmount = autoAmt;
        loan.installmentSource = loan.autoInstallmentSource || 'estimated';
        loan.installmentSourceLabel = loan.autoInstallmentSourceLabel || (loan.installmentSource === 'releases' ? 'Real / releases' : '~ Estimado');
        saveOfState();
        const b = bridge();
        if (b && b.getState && Array.isArray(b.getState().rules) && b.getState().rules.some(function (r) { return r && r.id === loan.ruleId; })) {
          const mode = loan.remainingInstallments > 1 ? 'installments' : 'next';
          importLoanInstallmentsToRules([{ loan: loan, mode: mode }], { silent: true });
        }
        if (b && typeof b.renderAll === 'function') b.renderAll();
        closeModal();
        render();
        showLocalFeedback('ok', 'Ajuste manual removido. Parcela restaurada para o cálculo automático (' + formatBRL(loan.installmentAmount) + ').');
      };
    }

    if (saveBtn) {
      saveBtn.onclick = function () {
        const parsed = valInp ? parseFlexibleNumber(valInp.value) : null;
        if (parsed === null || parsed <= 0.005) {
          if (msgEl) {
            msgEl.hidden = false;
            msgEl.className = 'of-feedback err';
            msgEl.textContent = 'Informe um valor de parcela maior que R$ 0,00.';
          }
          if (valInp) valInp.focus();
          return;
        }
        const cleanVal = round2(Math.abs(parsed));
        if (!ofState.loanOverrides || typeof ofState.loanOverrides !== 'object') {
          ofState.loanOverrides = {};
        }
        ofState.loanOverrides[loan.id] = {
          installmentAmount: cleanVal,
          updatedAt: new Date().toISOString()
        };
        loan.installmentAmount = cleanVal;
        loan.installmentSource = 'manual';
        loan.installmentSourceLabel = 'Manual';
        loan.updatedAt = new Date().toISOString();
        saveOfState();

        const b = bridge();
        if (b && b.getState && Array.isArray(b.getState().rules) && b.getState().rules.some(function (r) { return r && r.id === loan.ruleId; })) {
          const mode = loan.remainingInstallments > 1 ? 'installments' : 'next';
          importLoanInstallmentsToRules([{ loan: loan, mode: mode }], { silent: true });
        }
        if (b && typeof b.renderAll === 'function') b.renderAll();
        closeModal();
        render();
        showLocalFeedback('ok', 'Parcela manual de "' + loan.name + '" salva em ' + formatBRL(cleanVal) + ' (protegida contra próximos syncs).');
      };
    }
  }

  // ===== TRANSFERÊNCIAS: SALDOS INDIVIDUAIS (manuais) & REPROCESSAMENTO =====
  function getLastSyncAt() {
    const a = String(ofState.lastSyncAt || '');
    const b = String(ofState.lastBalanceImportAt || '');
    if (!a) return b;
    if (!b) return a;
    const ta = Date.parse(a);
    const tb = Date.parse(b);
    if (isFinite(ta) && isFinite(tb)) return tb > ta ? b : a;
    return b > a ? b : a;
  }

  function findBankAccountByBrand(brandKey) {
    const banks = (ofState.accounts || []).filter(function (a) { return a && !isCreditAccount(a); });
    const matches = banks.filter(function (a) {
      return resolveCardBrand(sanitizeCardLabelDigits((a.bank || '') + ' ' + (a.name || ''))) === brandKey;
    });
    if (!matches.length) return null;
    matches.sort(function (x, y) {
      const xs = /poupan/i.test(String(x.name || '')) ? 1 : 0;
      const ys = /poupan/i.test(String(y.name || '')) ? 1 : 0;
      if (xs !== ys) return xs - ys;
      const xp = x.source === 'pluggy' ? 0 : 1;
      const yp = y.source === 'pluggy' ? 0 : 1;
      return xp - yp;
    });
    return matches[0];
  }

  // Ajusta saldos individuais: origem -= delta, destino += delta (soma líquida = 0). Atômico.
  // delta negativo reverte (usado ao editar/excluir). Não toca lançamentos históricos do banco.
  function applyManualTransferDelta(fromAccount, toAccount, delta) {
    const fromName = normalizeOwnAccountName(fromAccount);
    const toName = normalizeOwnAccountName(toAccount);
    const d = Number(delta);
    if (!fromName || !toName || fromName === toName) return { applied: false, reason: 'invalid_accounts' };
    if (!isFinite(d) || Math.abs(d) < 0.005) return { applied: false, reason: 'invalid_amount' };
    const banks = (ofState.accounts || []).filter(function (a) { return a && !isCreditAccount(a); });
    if (!banks.length) return { applied: false, reason: 'no_accounts' };

    const fromBrand = OWN_ACCOUNT_BRAND[fromName];
    const toBrand = OWN_ACCOUNT_BRAND[toName];
    let fromAcc = findBankAccountByBrand(fromBrand);
    let toAcc = findBankAccountByBrand(toBrand);

    // Valida ANTES de mexer em qualquer saldo (aborta atomicamente se não numérico)
    if (fromAcc && !isNumericValue(fromAcc.balance)) return { applied: false, reason: 'invalid_balance' };
    if (toAcc && !isNumericValue(toAcc.balance)) return { applied: false, reason: 'invalid_balance' };

    const nowIso = new Date().toISOString();
    function makePlaceholder(name, brandKey) {
      return {
        id: 'acc_manual_' + brandKey,
        source: 'manual',
        bank: name,
        name: 'Conta Corrente',
        acctMask: '',
        type: 'CHECKING',
        balance: 0,
        balanceDate: getTodayStr(),
        txCount: 0,
        updatedAt: nowIso
      };
    }
    let createdFrom = false;
    let createdTo = false;
    if (!fromAcc) { fromAcc = makePlaceholder(fromName, fromBrand); createdFrom = true; }
    if (!toAcc) { toAcc = makePlaceholder(toName, toBrand); createdTo = true; }

    fromAcc.balance = round2(Number(fromAcc.balance) - d);
    toAcc.balance = round2(Number(toAcc.balance) + d);
    fromAcc.updatedAt = nowIso;
    toAcc.updatedAt = nowIso;
    if (createdFrom) ofState.accounts.push(fromAcc);
    if (createdTo) ofState.accounts.push(toAcc);
    saveOfState();
    try { render(); } catch (e) {}
    return {
      applied: true,
      reason: '',
      fromAccount: fromName,
      toAccount: toName,
      fromBalance: fromAcc.balance,
      toBalance: toAcc.balance
    };
  }

  // Infere a conta própria de um lançamento legado (2 linhas) com segurança; vazio se ambíguo
  function inferLegacyOwnBank(rule) {
    const imp = ofState.importedIds && ofState.importedIds[String(rule.id)];
    const fromImp = (imp && imp.bank) ? normalizeOwnAccountName(imp.bank) : '';
    if (fromImp) return fromImp;
    const fromRule = normalizeOwnAccountName(rule.bank);
    if (fromRule) return fromRule;
    const t = transferTextNorm(rule.desc);
    if (/^transferencia (enviada|recebida) pelo pix/.test(t)) return 'Nubank';
    if (/^pix (transf|qrs)\b/.test(t)) return 'Itaú';
    if (/^transferencia pix (enviada|recebida)/.test(t)) return 'Mercado Pago';
    return '';
  }

  // Reprocessa lançamentos já existentes em state.rules: pares Saída + Entrada -> 1 Transferência Interna
  function reprocessExistingTransfers(opts) {
    const b = bridge();
    const empty = { pairsConsolidated: 0, removedRules: 0, totalDistortionRemoved: 0 };
    if (!b || !b.getState) return empty;
    const rules = Array.isArray(b.getState().rules) ? b.getState().rules : [];
    const existingIds = new Set(rules.map(function (r) { return String(r && r.id || ''); }));
    const pseudo = [];
    rules.forEach(function (r) {
      if (!r || r.freq !== 'once') return;
      if (['saida', 'diario', 'entrada'].indexOf(r.pilar) === -1) return;
      if (isInvoicePaymentDesc(r.desc) || stripAccents(String(r.categoria || '')).toLowerCase().indexOf('cartao de credito') !== -1) return;
      const amt = round2(Math.abs(Number(r.amount) || 0));
      if (amt <= 0 || !r.startDate) return;
      const own = inferLegacyOwnBank(r);
      if (!own) return;
      pseudo.push({
        date: String(r.startDate).slice(0, 10),
        amount: r.pilar === 'entrada' ? amt : -amt,
        desc: String(r.desc || ''),
        externalId: String(r.id),
        bank: own,
        _ruleId: String(r.id)
      });
    });

    const pairing = pairInternalTransfers(pseudo);
    const newTransfers = [];
    const legsByTransferId = {};
    pairing.transactions.forEach(function (tx) {
      if (!tx || !tx.isInternalTransfer) return;
      const legIds = [tx.pairedDebit && tx.pairedDebit.ruleId, tx.pairedCredit && tx.pairedCredit.ruleId].filter(Boolean);
      if (legIds.length !== 2) return;
      const trId = sanitizeIdPart('of_tr_' + hashStr(legIds.slice().sort().join('|'))).slice(0, 48);
      if (existingIds.has(trId)) return;
      legsByTransferId[trId] = legIds;
      newTransfers.push({
        id: trId,
        pilar: 'transfer',
        desc: tx.desc,
        amount: tx.amount,
        startDate: tx.date,
        freq: 'once',
        installments: 1,
        categoria: TRANSFER_CATEGORY,
        fromAccount: tx.fromAccount,
        toAccount: tx.toAccount,
        transferSource: 'openfinance',
        status: tx.date <= getTodayStr() ? 'efetivado' : 'previsto',
        criadoEm: new Date().toISOString()
      });
    });

    if (!newTransfers.length) return empty;
    const totalDistortion = round2(newTransfers.reduce(function (acc, t) { return acc + t.amount; }, 0));
    if (opts && opts.dryRun) {
      return { pairsConsolidated: newTransfers.length, removedRules: newTransfers.length * 2, totalDistortionRemoved: totalDistortion, dryRun: true };
    }

    // Insere as transferências e só remove as pernas antigas das que realmente entraram
    b.importRules(newTransfers, { silent: true, replaceExistingIds: true });
    const nowRules = Array.isArray(b.getState().rules) ? b.getState().rules : [];
    const nowIds = new Set(nowRules.map(function (r) { return String(r && r.id || ''); }));
    const confirmed = newTransfers.filter(function (t) { return nowIds.has(t.id); });
    const idsToRemove = [];
    confirmed.forEach(function (t) { (legsByTransferId[t.id] || []).forEach(function (id) { idsToRemove.push(id); }); });
    const rem = (idsToRemove.length && typeof b.removeRulesByIds === 'function')
      ? b.removeRulesByIds(idsToRemove, { silent: true })
      : { removedCount: 0 };
    const nowIso = new Date().toISOString();
    confirmed.forEach(function (t) {
      ofState.importedIds[t.id] = { at: nowIso, date: t.startDate, amount: t.amount, bank: t.fromAccount + ' → ' + t.toAccount };
    });
    saveOfState();
    if (typeof b.renderAll === 'function') b.renderAll();
    try { render(); } catch (e) {}
    const confirmedTotal = round2(confirmed.reduce(function (acc, t) { return acc + t.amount; }, 0));
    return {
      pairsConsolidated: confirmed.length,
      removedRules: rem.removedCount || 0,
      totalDistortionRemoved: confirmedTotal
    };
  }

  // ===== WIRE EVENTS =====
  function initEvents() {
    const btnReprocessTr = document.getElementById('btnOfReprocessTransfers');
    if (btnReprocessTr) {
      btnReprocessTr.addEventListener('click', function () {
        const res = reprocessExistingTransfers();
        if (res.pairsConsolidated > 0) {
          showLocalFeedback(
            'ok',
            '⇄ ' + res.pairsConsolidated + ' transferência(s) interna(s) consolidada(s) (' + res.removedRules +
              ' lançamentos duplicados removidos). ' + formatBRL(res.totalDistortionRemoved) + ' deixaram de inflar Entradas e Saídas.'
          );
        } else {
          showLocalFeedback('ok', '⇄ Nenhum par Saída + Entrada entre suas contas encontrado para consolidar.');
        }
      });
    }
    const fileInput = document.getElementById('ofFileInput');
    const dropzone = document.getElementById('ofDropzone');
    const btnPick = document.getElementById('btnOfPickFile');
    const btnSandbox = document.getElementById('btnOfSandbox');
    const btnConfig = document.getElementById('btnOfConfigPluggy');
    const btnSync = document.getElementById('btnOfSyncPluggy');
    const btnSyncFull = document.getElementById('btnOfSyncFull');
    const btnReconcileAll = document.getElementById('btnOfReconcileAll');
    const btnCardCycles = document.getElementById('btnOfCardCycles');
    const btnSyncAllInv = document.getElementById('btnOfSyncAllInv');
    const chkImportCredit = document.getElementById('ofChkImportCredit');
    const accListEl = document.getElementById('ofAccountsList');
    const ccListEl = document.getElementById('ofCreditCardsList');
    const invListEl = document.getElementById('ofInvestmentsList');
    const loanListEl = document.getElementById('ofLoansList');

    if (chkImportCredit) {
      chkImportCredit.checked = ofState.importCreditCards !== false;
      chkImportCredit.addEventListener('change', function () {
        ofState.importCreditCards = chkImportCredit.checked;
        saveOfState();
      });
    }

    if (btnPick && fileInput) {
      btnPick.addEventListener('click', function () {
        fileInput.value = '';
        fileInput.click();
      });
    }

    if (fileInput) {
      fileInput.addEventListener('change', function () {
        if (fileInput.files && fileInput.files[0]) {
          handleFile(fileInput.files[0]);
        }
      });
    }

    if (dropzone && fileInput) {
      dropzone.addEventListener('click', function () {
        fileInput.value = '';
        fileInput.click();
      });
      dropzone.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          fileInput.value = '';
          fileInput.click();
        }
      });
      dropzone.addEventListener('dragover', function (e) {
        e.preventDefault();
        dropzone.classList.add('is-dragover');
      });
      dropzone.addEventListener('dragleave', function () {
        dropzone.classList.remove('is-dragover');
      });
      dropzone.addEventListener('drop', function (e) {
        e.preventDefault();
        dropzone.classList.remove('is-dragover');
        const files = e.dataTransfer && e.dataTransfer.files;
        if (files && files[0]) handleFile(files[0]);
      });
    }

    if (btnSandbox) {
      btnSandbox.addEventListener('click', runSandbox);
    }

    if (btnConfig) {
      btnConfig.addEventListener('click', function () {
        openPluggyConfigModal('');
      });
    }

    if (btnSync) {
      btnSync.addEventListener('click', function () {
        syncPluggy({ mode: 'auto' });
      });
    }

    if (btnSyncFull) {
      btnSyncFull.addEventListener('click', function () {
        syncPluggy({ mode: 'full' });
      });
    }

    if (btnReconcileAll) {
      btnReconcileAll.addEventListener('click', function () {
        const cons = getConsolidatedRealBalance();
        openReconcileModal(
          cons.hasBalance ? cons.total : null,
          cons.hasBalance ? (cons.count + ' conta(s) corrente(s)') : ''
        );
      });
    }

    if (btnCardCycles) {
      btnCardCycles.addEventListener('click', function () {
        openCardCyclesModal('');
      });
    }

    if (btnSyncAllInv) {
      btnSyncAllInv.addEventListener('click', function () {
        const list = Array.isArray(ofState.investments) ? ofState.investments : [];
        if (!list.length) return;
        const res = syncInvestmentsToCaixinhas(list);
        render();
        showLocalFeedback(
          'ok',
          'Investimentos sincronizados em Economias > Caixinhas (' +
            res.addedCount + ' nova(s), ' + res.updatedCount + ' atualizada(s) preservando metas).'
        );
      });
    }

    if (accListEl) {
      accListEl.addEventListener('click', function (e) {
        const recBtn = e.target.closest('[data-of-rec-acc]');
        if (recBtn) {
          const acc = ofState.accounts.find(function (a) { return a.id === recBtn.dataset.ofRecAcc; });
          if (acc) openReconcileModal(acc.balance, acc.bank);
          return;
        }
        const delBtn = e.target.closest('[data-of-del-acc]');
        if (delBtn) {
          const id = delBtn.dataset.ofDelAcc;
          ofState.accounts = ofState.accounts.filter(function (a) { return a.id !== id; });
          saveOfState();
          render();
        }
      });
    }

    if (ccListEl) {
      ccListEl.addEventListener('click', function (e) {
        const editBtn = e.target.closest('[data-of-edit-card]');
        if (editBtn) {
          openEditCardModal(editBtn.dataset.ofEditCard);
          return;
        }
        const delBtn = e.target.closest('[data-of-del-cc]');
        if (delBtn) {
          const id = delBtn.dataset.ofDelCc;
          ofState.creditCards = (ofState.creditCards || []).filter(function (c) { return c.id !== id; });
          saveOfState();
          const b = bridge();
          if (b && typeof b.schedulePush === 'function') b.schedulePush();
          render();
        }
      });
    }

    if (invListEl) {
      invListEl.addEventListener('click', function (e) {
        const syncBtn = e.target.closest('[data-of-sync-inv]');
        if (syncBtn) {
          const inv = (ofState.investments || []).find(function (x) { return x.id === syncBtn.dataset.ofSyncInv; });
          if (inv) {
            const res = syncInvestmentsToCaixinhas([inv]);
            render();
            showLocalFeedback(
              'ok',
              res.updatedCount > 0
                ? ('Saldo da Caixinha "' + inv.name + '" atualizado preservando sua meta.')
                : ('Investimento "' + inv.name + '" criado como Caixinha em Economias!')
            );
          }
          return;
        }
        const delBtn = e.target.closest('[data-of-del-inv]');
        if (delBtn) {
          const id = delBtn.dataset.ofDelInv;
          ofState.investments = (ofState.investments || []).filter(function (x) { return x.id !== id; });
          saveOfState();
          render();
        }
      });
    }

    if (loanListEl) {
      loanListEl.addEventListener('click', function (e) {
        const editLoanBtn = e.target.closest('[data-of-edit-loan]');
        if (editLoanBtn) {
          openEditLoanModal(editLoanBtn.dataset.ofEditLoan);
          return;
        }
        const impBtn = e.target.closest('[data-of-import-loan]');
        if (impBtn) {
          const ln = (ofState.loans || []).find(function (x) { return x.id === impBtn.dataset.ofImportLoan; });
          if (ln) {
            const mode = ln.remainingInstallments > 1 ? 'installments' : 'next';
            const res = importLoanInstallmentsToRules([{ loan: ln, mode: mode }]);
            render();
            showLocalFeedback(
              'ok',
              res.updatedCount > 0
                ? ('Parcelas de "' + ln.name + '" atualizadas na previsão financeira!')
                : ('Parcelas de "' + ln.name + '" importadas na previsão financeira!')
            );
          }
          return;
        }
        const delBtn = e.target.closest('[data-of-del-loan]');
        if (delBtn) {
          const id = delBtn.dataset.ofDelLoan;
          ofState.loans = (ofState.loans || []).filter(function (x) { return x.id !== id; });
          saveOfState();
          render();
        }
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        const md = document.getElementById('modalOpenFinance');
        if (md && md.classList.contains('open')) closeModal();
      }
    });
  }

  function syncCardsFromSheets(remoteCards) {
    if (!Array.isArray(remoteCards)) return;
    const prevMap = {};
    (ofState.creditCards || []).forEach(function (c) {
      if (c && c.id) prevMap[String(c.id)] = c;
    });
    const mapped = consolidateCreditCardsList(
      remoteCards
        .filter(function (c) { return c && (c.cartao_id || c.nome); })
        .filter(function (c) { return !isPortoBrand((c.nome || '') + ' ' + (c.emissor || '')); })
        .map(function (c) {
          const rawNome = formatFriendlyCardName(c.nome || c.emissor || 'Cartão', '', '') || 'Cartão';
          const cid = sanitizeIdPart(c.cartao_id) || ('cc_' + hashStr(rawNome).slice(0, 14));
          const prev = prevMap[cid] || null;
          const alias = getCardAliasEntry(cid);
          const nome = (alias && alias.name) ? sanitizeCardLabelDigits(alias.name) : rawNome;
          const emissor = sanitizeCardLabelDigits((alias && alias.bank) || c.emissor || nome).slice(0, 42);
          const brand = (alias && alias.brand && CARD_BRAND_MAP[alias.brand]) ? alias.brand : resolveCardBrand(nome + ' ' + emissor);
          const limTot = round2(Math.max(0, Number(c.limite_total) || 0));
          const limDisp = round2(Math.max(0, Number(c.limite_disponivel) || 0));
          const closeIso = parseFlexibleDate(c.fechamento) || '';
          const dueIso = parseFlexibleDate(c.vencimento) || '';
          const cycOv = (ofState.cardCycles && brand && ofState.cardCycles[brand]) ? ofState.cardCycles[brand] : null;
          return {
            id: cid,
            source: prev ? (prev.source || 'sheets') : 'sheets',
            name: nome,
            cardName: nome,
            bank: emissor,
            brand: brand,
            level: prev ? (prev.level || '') : '',
            acctMask: '',
            currentBill: round2(Math.abs(Number(c.fatura_atual) || 0)),
            creditLimit: limTot > 0 ? limTot : null,
            availableCreditLimit: limTot > 0 ? limDisp : null,
            balanceCloseDate: closeIso || (prev ? (prev.balanceCloseDate || '') : ''),
            balanceDueDate: dueIso || (prev ? (prev.balanceDueDate || '') : ''),
            apiClosingDay: extractDayFromIso(closeIso) || (prev ? (prev.apiClosingDay || null) : null),
            apiDueDay: extractDayFromIso(dueIso) || (prev ? (prev.apiDueDay || null) : null),
            closingDay: (cycOv && cycOv.manualClosing && cycOv.closingDay) ? cycOv.closingDay : (extractDayFromIso(closeIso) || (prev ? prev.closingDay : null)),
            dueDay: (cycOv && cycOv.manualDue && cycOv.dueDay) ? cycOv.dueDay : (extractDayFromIso(dueIso) || (prev ? prev.dueDay : null)),
            bills: prev && Array.isArray(prev.bills) ? prev.bills : [],
            billsUpdatedAt: prev && prev.billsUpdatedAt ? prev.billsUpdatedAt : '',
            txCount: prev ? (Number(prev.txCount) || 0) : 0,
            updatedAt: String(c.atualizado_em || new Date().toISOString())
          };
        })
    );
    if (mapped.length) {
      ofState.creditCards = mapped;
      saveOfState();
      render();
    }
  }

  initEvents();

  window.FinOpenFinance = {
    render: render,
    runSandbox: runSandbox,
    syncPluggy: syncPluggy,
    syncCardsFromSheets: syncCardsFromSheets,
    openEditCardModal: openEditCardModal,
    openCardCyclesModal: openCardCyclesModal,
    openEditLoanModal: openEditLoanModal,
    resolveLoanInstallmentAmount: resolveLoanInstallmentAmount,
    resolveLoanRemainingInstallments: resolveLoanRemainingInstallments,
    normalizePluggyBill: normalizePluggyBill,
    openConfig: function () { openPluggyConfigModal(''); },
    applyManualTransferDelta: applyManualTransferDelta,
    getLastSyncAt: getLastSyncAt,
    computeIncrementalFromDate: computeIncrementalFromDate,
    reprocessExistingTransfers: reprocessExistingTransfers,
    _parsers: {
      computeIncrementalFromDate: computeIncrementalFromDate,
      extractLocalIsoDate: extractLocalIsoDate,
      loadOfConfig: loadOfConfig,
      saveOfConfig: saveOfConfig,
      pairInternalTransfers: pairInternalTransfers,
      isWithinOneBusinessDay: isWithinOneBusinessDay,
      normalizeOwnAccountName: normalizeOwnAccountName,
      isTransferCompatibleDesc: isTransferCompatibleDesc,
      parseOfx: parseOfx,
      parseCsv: parseCsv,
      parseJsonOpenFinance: parseJsonOpenFinance,
      parseUploadedText: parseUploadedText,
      decodeBufferSmart: decodeBufferSmart,
      decodeHtmlEntities: decodeHtmlEntities,
      parseFlexibleNumber: parseFlexibleNumber,
      parseFlexibleDate: parseFlexibleDate,
      classifyBrazilianTx: classifyBrazilianTx,
      classifyCardTxCategory: classifyCardTxCategory,
      extractInstallmentInfo: extractInstallmentInfo,
      resolveCardBrand: resolveCardBrand,
      CARD_BRAND_OPTIONS: CARD_BRAND_OPTIONS,
      OF_SYNC_CARD_BRAND_OPTIONS: OF_SYNC_CARD_BRAND_OPTIONS,
      deriveItemInstitution: deriveItemInstitution,
      sanitizeCardLabelDigits: sanitizeCardLabelDigits,
      consolidateCreditCardsList: consolidateCreditCardsList,
      isGenericConnectorName: isGenericConnectorName,
      formatFriendlyCardName: formatFriendlyCardName,
      buildFriendlyCardName: buildFriendlyCardName,
      isCardPaymentDesc: isCardPaymentDesc,
      normalizePluggyCreditCard: normalizePluggyCreditCard,
      normalizePluggyBill: normalizePluggyBill,
      estimateClosingDayFromDue: estimateClosingDayFromDue,
      preparePreviewTransactions: preparePreviewTransactions,
      preparePreviewCardTransactions: preparePreviewCardTransactions,
      buildCloudflareWorkerCode: buildCloudflareWorkerCode,
      validateProxyUrl: validateProxyUrl,
      isCreditAccount: isCreditAccount,
      isAllowedBankAccount: isAllowedBankAccount,
      isPersistedLoanSettled: isPersistedLoanSettled,
      normalizePluggyInvestment: normalizePluggyInvestment,
      normalizePluggyLoan: normalizePluggyLoan,
      resolveLoanRemainingInstallments: resolveLoanRemainingInstallments,
      resolveLoanInstallmentAmount: resolveLoanInstallmentAmount,
      parseLoanBalloonPayments: parseLoanBalloonPayments,
      sanitizeInvestmentCode: sanitizeInvestmentCode,
      maskAccountNumber: maskAccountNumber,
      maskCardLast4Safe: maskCardLast4Safe,
      getDefaultFromDate: getDefaultFromDate,
      validateFromDate: validateFromDate,
      clampFromDate: clampFromDate,
      isValidItemId: isValidItemId,
      buildRuleFromLoan: buildRuleFromLoan,
      addDaysIso: addDaysIso,
      addMonthsIso: addMonthsIso,
      getOfState: function () { return ofState; }
    }
  };
})();
