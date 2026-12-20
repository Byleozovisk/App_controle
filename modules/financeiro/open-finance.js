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
          return {
            version: 2,
            accounts: Array.isArray(p.accounts)
              ? p.accounts.filter(function (a) { return a && !isCreditAccount(a); })
              : [],
            investments: Array.isArray(p.investments) ? p.investments : [],
            loans: Array.isArray(p.loans) ? p.loans : [],
            importedIds: (p.importedIds && typeof p.importedIds === 'object') ? p.importedIds : {},
            ignoreCreditFiles: typeof p.ignoreCreditFiles === 'boolean' ? p.ignoreCreditFiles : true,
            lastSyncAt: typeof p.lastSyncAt === 'string' ? p.lastSyncAt : ''
          };
        }
      }
    } catch (e) {}
    return {
      version: 2,
      accounts: [],
      investments: [],
      loans: [],
      importedIds: {},
      ignoreCreditFiles: true,
      lastSyncAt: ''
    };
  }

  let ofState = loadOfState();

  function saveOfState() {
    try {
      ofState.version = 2;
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
            itemIds: Array.isArray(p.itemIds)
              ? p.itemIds.map(function (x) { return String(x || '').trim(); }).filter(Boolean)
              : []
          };
        }
      }
    } catch (e) {}
    return { provider: 'pluggy', proxyUrl: '', proxyToken: '', clientId: '', clientSecret: '', fromDate: defFrom, itemIds: [] };
  }

  function saveOfConfig(cfg) {
    const clean = {
      provider: 'pluggy',
      proxyUrl: String((cfg && cfg.proxyUrl) || '').trim(),
      proxyToken: String((cfg && cfg.proxyToken) || '').trim(),
      clientId: String((cfg && cfg.clientId) || '').trim(),
      clientSecret: String((cfg && cfg.clientSecret) || '').trim(),
      fromDate: clampFromDate(cfg && cfg.fromDate),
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
      /fatura\s*(do\s*|de\s*|da\s*)?(cartao|credito|nubank|itau|itaucard|ourocard|credicard|bradescard|bradesco|santander|inter|c6|xp|btg|rico|mercado\s*pago|amazon|picpay|bb|caixa|sicredi|sicoob|pan|neon|will|mastercard|visa|elo|amex|hipercard|digio|renner|riachuelo|atacadao|carrefour)/.test(text) ||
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

  function normalizePluggyLoan(loan, fallbackInstitution, source) {
    if (!loan || typeof loan !== 'object') return null;

    const today = getTodayStr();
    const instObj = (loan.installments && typeof loan.installments === 'object') ? loan.installments : {};
    const payObj = (loan.payments && typeof loan.payments === 'object') ? loan.payments : {};

    let totalInstallments = Math.max(0, parseInt(
      instObj.totalNumberOfInstallments != null ? instObj.totalNumberOfInstallments : loan.totalInstallments,
      10
    ) || 0);
    const paidInstallments = Math.max(0, parseInt(
      instObj.paidInstallments != null ? instObj.paidInstallments : loan.paidInstallments,
      10
    ) || 0);
    const pastDueInstallments = Math.max(0, parseInt(
      instObj.pastDueInstallments != null ? instObj.pastDueInstallments : loan.pastDueInstallments,
      10
    ) || 0);

    let remainingInstallments = null;
    if (isNumericValue(instObj.contractRemainingNumber)) {
      remainingInstallments = parseInt(instObj.contractRemainingNumber, 10);
    } else if (isNumericValue(instObj.dueInstallments)) {
      remainingInstallments = parseInt(instObj.dueInstallments, 10);
    } else if (isNumericValue(loan.remainingInstallments)) {
      remainingInstallments = parseInt(loan.remainingInstallments, 10);
    } else if (totalInstallments > 0) {
      remainingInstallments = Math.max(0, totalInstallments - paidInstallments);
    }
    remainingInstallments = Math.max(0, remainingInstallments != null && isFinite(remainingInstallments) ? remainingInstallments : 0);
    if (totalInstallments === 0 && (paidInstallments > 0 || remainingInstallments > 0)) {
      totalInstallments = paidInstallments + remainingInstallments;
    }

    const rawOutBal = payObj.contractOutstandingBalance != null
      ? payObj.contractOutstandingBalance
      : (loan.outstandingBalance != null ? loan.outstandingBalance : loan.balance);
    const parsedOutBal = parseFlexibleNumber(rawOutBal);
    const outstandingBalance = round2(parsedOutBal !== null ? Math.abs(parsedOutBal) : 0);

    // Ignorar empréstimos já quitados
    if (outstandingBalance <= 0.005 && remainingInstallments === 0) {
      return null;
    }

    const parsedContractAmt = parseFlexibleNumber(loan.contractAmount);
    const contractAmount = round2(parsedContractAmt !== null ? Math.abs(parsedContractAmt) : 0);

    // Calcular valor da parcela: último pagamento regular em payments.releases -> fallback outstandingBalance / remaining -> contractAmount / total
    let installmentAmount = 0;
    let lastReleaseDate = '';
    const releases = Array.isArray(payObj.releases) ? payObj.releases : [];
    if (releases.length) {
      const validReleases = releases
        .map(function (rel) {
          if (!rel || typeof rel !== 'object') return null;
          const amtParsed = parseFlexibleNumber(rel.paidAmount != null ? rel.paidAmount : rel.amount);
          const amt = amtParsed !== null ? Math.abs(amtParsed) : null;
          if (amt === null || amt <= 0.005) return null;
          return {
            amount: round2(amt),
            paidDate: parseFlexibleDate(rel.paidDate || rel.date) || '',
            isOverParcel: Boolean(rel.isOverParcelPayment)
          };
        })
        .filter(Boolean);

      validReleases.sort(function (a, b) {
        if (a.paidDate !== b.paidDate) return a.paidDate > b.paidDate ? -1 : 1;
        return 0;
      });

      const regular = validReleases.find(function (r) { return !r.isOverParcel; }) || validReleases[0];
      if (regular) {
        installmentAmount = regular.amount;
        lastReleaseDate = regular.paidDate;
      }
    }
    if (installmentAmount <= 0.005 && outstandingBalance > 0.005 && remainingInstallments > 0) {
      installmentAmount = round2(outstandingBalance / remainingInstallments);
    }
    if (installmentAmount <= 0.005 && contractAmount > 0.005 && totalInstallments > 0) {
      installmentAmount = round2(contractAmount / totalInstallments);
    }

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

    // Parcelas balão futuras (máx 12)
    const rawBalloons = Array.isArray(instObj.balloonPayments) ? instObj.balloonPayments : [];
    const balloonPayments = rawBalloons
      .map(function (bp) {
        if (!bp || typeof bp !== 'object') return null;
        const due = parseFlexibleDate(bp.dueDate);
        const amtRaw = bp.amount && typeof bp.amount === 'object' ? bp.amount.amount : bp.amount;
        const amtParsed = parseFlexibleNumber(amtRaw);
        const amt = amtParsed !== null ? Math.abs(amtParsed) : null;
        if (!due || due < today || amt === null || amt <= 0.005) return null;
        return { dueDate: due, amount: round2(amt) };
      })
      .filter(Boolean)
      .sort(function (a, b) { return a.dueDate < b.dueDate ? -1 : (a.dueDate > b.dueDate ? 1 : 0); })
      .slice(0, 12);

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

    return {
      id: id,
      ruleId: ruleId,
      source: src,
      institution: institution,
      name: name,
      type: decodeHtmlEntities(loan.type || '').slice(0, 32),
      contractMask: contractMask,
      contractAmount: contractAmount,
      outstandingBalance: outstandingBalance,
      installmentAmount: round2(installmentAmount),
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

    return {
      source: 'ofx',
      label: bank + ' (OFX)',
      accounts: [account],
      transactions: rawTxs,
      investments: [],
      loans: [],
      realBalance: isCredit ? null : balance,
      suggestInvert: suggestInvert,
      isCreditFile: isCredit,
      ignoredCreditCount: 0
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

      if (map.parcelIdx >= 0) {
        const parc = decodeHtmlEntities(cols[map.parcelIdx] || '');
        if (parc && !/^unica$|^única$|^1\/1$|^-$|^0$/i.test(parc)) {
          desc = (desc || 'Compra') + ' (' + parc + ')';
        }
      }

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

    return {
      source: 'csv',
      label: bank + (isCard ? ' (Fatura CSV)' : ' (CSV)'),
      accounts: [account],
      transactions: rawTxs,
      investments: [],
      loans: [],
      realBalance: isCard ? null : latestBalance,
      suggestInvert: suggestInvert,
      isCreditFile: isCard,
      ignoredCreditCount: 0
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

    // Multi-recurso Pluggy: filtrar contas de Cartão de Crédito e suas transações automaticamente
    let ignoredCreditCount = 0;
    const creditAccountIds = new Set();
    const accountsById = {};
    const parsedAccounts = [];
    let multiRealBal = 0;
    let hasMultiRealBal = false;

    if (rawAccounts.length) {
      rawAccounts.forEach(function (acc) {
        if (!acc || typeof acc !== 'object') return;
        if (!isAllowedBankAccount(acc)) {
          ignoredCreditCount++;
          if (acc.id != null) creditAccountIds.add(String(acc.id));
          return;
        }
        const accBank = decodeHtmlEntities(acc.bankName || acc.institution || acc.marketingName || acc.name || bank || 'Conta Open Finance').slice(0, 42);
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
    let filteredCreditTxCount = 0;

    function isCreditJsonTx(tx) {
      if (tx.creditCardMetadata && typeof tx.creditCardMetadata === 'object') return true;
      const accTypeUp = stripAccents(String(tx.accountType || tx.account_type || '')).trim().toUpperCase();
      if (accTypeUp && /CREDIT|CREDITO|CARD|CARTAO/.test(accTypeUp)) return true;
      const pmUp = stripAccents(String(tx.paymentMethod || tx.payment_method || '')).trim().toUpperCase();
      if (pmUp && /CREDIT_?CARD|CARTAO|CREDITO/.test(pmUp)) return true;
      if (tx.account && typeof tx.account === 'object' && isCreditAccount(tx.account)) return true;
      return false;
    }

    items.forEach(function (tx) {
      if (!tx || typeof tx !== 'object') return;
      const txAccId = tx.accountId != null
        ? tx.accountId
        : (tx.account_id != null ? tx.account_id : (tx.account && tx.account.id != null ? tx.account.id : null));
      if (txAccId != null && creditAccountIds.has(String(txAccId))) {
        filteredCreditTxCount++;
        return;
      }
      if (isCreditJsonTx(tx)) {
        filteredCreditTxCount++;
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

    if (!rawTxs.length && !investments.length && !loans.length && ignoredCreditCount === 0 && filteredCreditTxCount === 0) {
      throw new Error('Nenhuma transação, investimento ou empréstimo válido encontrado no JSON.');
    }

    let finalAccounts = parsedAccounts;
    let finalRealBalance = hasMultiRealBal ? multiRealBal : (acctType === 'CREDIT' ? null : balance);

    if (!rawAccounts.length && rawTxs.length) {
      const accId = 'acc_json_' + sanitizeIdPart(bank).slice(0, 12) + '_' + hashStr(bank + '|' + acctName).slice(0, 8);
      finalAccounts = [{
        id: accId,
        source: 'json',
        bank: bank,
        name: acctName,
        acctMask: acctMask,
        type: acctType,
        balance: acctType === 'CREDIT' ? null : balance,
        balanceDate: getTodayStr(),
        txCount: rawTxs.length,
        updatedAt: new Date().toISOString()
      }];
    }

    const allTxsWereCredit = filteredCreditTxCount > 0 && rawTxs.length === 0;
    const isCreditFile = isSingleCreditFile ||
      (allTxsWereCredit && !investments.length && !loans.length) ||
      (rawAccounts.length > 0 && parsedAccounts.length === 0 && !investments.length && !loans.length);

    return {
      source: 'json',
      label: bank + ' (JSON Open Finance)',
      accounts: finalAccounts,
      transactions: rawTxs,
      investments: investments,
      loans: loans,
      realBalance: finalRealBalance,
      suggestInvert: false,
      isCreditFile: isCreditFile,
      ignoredCreditCount: ignoredCreditCount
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

  // ===== DEDUPLICAÇÃO EM 2 NÍVEIS =====
  function preparePreviewTransactions(rawTxs, invertSigns) {
    const b = bridge();
    const existingRules = (b && b.getState && Array.isArray(b.getState().rules)) ? b.getState().rules : [];
    const existingRuleIdSet = new Set(existingRules.map(function (r) { return String(r.id || ''); }));

    // Conta ocorrências semânticas existentes no Financeiro (cross-device via Sheets), separando entrada vs saída
    const semanticExistingCount = {};
    existingRules.forEach(function (r) {
      if (!r) return;
      const dir = r.pilar === 'entrada' ? 'in' : 'out';
      const key = String(r.startDate || '').slice(0, 10) + '|' + dir + '|' + Math.round(Math.abs(Number(r.amount) || 0) * 100) + '|' + normalizeDescKey(r.desc);
      semanticExistingCount[key] = (semanticExistingCount[key] || 0) + 1;
    });

    // Conta externalIds no lote para só confiar quando únicos
    const extIdCount = {};
    rawTxs.forEach(function (tx) {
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
      const inRulesByFp = (semanticExistingCount[dayKey] || 0) > idxInDay;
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
      'const EXACT_PATHS = ["/auth", "/accounts", "/transactions", "/v2/transactions", "/investments", "/loans"];',
      'const ITEM_ROUTE_RE = /^\\/items\\/[a-zA-Z0-9_-]{8,64}$/;',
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
      '    const isAllowed = !hasBadChars && (EXACT_PATHS.includes(path) || ITEM_ROUTE_RE.test(path));',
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

  async function syncPluggy() {
    if (pluggyBusy) return;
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
    const fromDate = clampFromDate(cfg.fromDate);
    const toDate = addDaysIso(todayStr, 90);

    pluggyBusy = true;
    const syncBtn = document.getElementById('btnOfSyncPluggy');
    if (syncBtn) syncBtn.disabled = true;
    setPluggyStatus(
      'busy',
      'Autenticando no Meu Pluggy e buscando contas correntes, investimentos e empréstimos (a partir de ' +
        formatDateBR(fromDate) + ' até próximos lançamentos)...'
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
      const collectedTxs = [];
      const collectedInvestments = [];
      const collectedLoans = [];
      let ignoredCreditCount = 0;
      let workerNeedsUpdate = false;
      let totalRealBalance = 0;
      let hasRealBalance = false;

      for (let i = 0; i < cfg.itemIds.length; i++) {
        const itemId = cfg.itemIds[i];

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
            }
          }
        } catch (e) {}

        // 2. Buscar contas e filtrar ESTRITAMENTE apenas Conta Corrente / Poupança (NUNCA Cartão de Crédito)
        const accRes = await fetch(baseUrl + '/accounts?itemId=' + encodeURIComponent(itemId), {
          method: 'GET',
          headers: buildPluggyHeaders({ 'X-API-KEY': apiKey })
        });
        if (!accRes.ok) {
          throw new Error('Erro ao buscar contas do Item ' + itemId.slice(0, 8) + ' (HTTP ' + accRes.status + ').');
        }
        const accJson = await accRes.json();
        const accountsList = Array.isArray(accJson && accJson.results) ? accJson.results : [];

        for (let a = 0; a < accountsList.length; a++) {
          const acc = accountsList[a];
          if (!acc || !acc.id) continue;

          if (!isAllowedBankAccount(acc)) {
            ignoredCreditCount++;
            continue;
          }

          const bankName = decodeHtmlEntities(
            connectorName ||
            acc.marketingName ||
            acc.name ||
            'Conta Pluggy'
          ).slice(0, 42);
          const bal = parseFlexibleNumber(acc.balance);

          // 3. Buscar transações apenas para contas BANK via /v2/transactions (paginação por cursor)
          const txList = [];
          const seenNext = new Set();
          let nextUrl = baseUrl + '/v2/transactions?accountId=' + encodeURIComponent(acc.id) +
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
              throw new Error('Erro ao buscar transações de ' + bankName + ' (HTTP ' + txRes.status + ').');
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
              nextUrl = baseUrl + '/v2/transactions?accountId=' + encodeURIComponent(acc.id) +
                '&dateFrom=' + encodeURIComponent(fromDate) +
                '&dateTo=' + encodeURIComponent(toDate) +
                '&after=' + encodeURIComponent(rawNext);
            }
          }

          let validTxCount = 0;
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
            collectedTxs.push({
              date: dateIso,
              amount: amt,
              desc: decodeHtmlEntities(tx.description || tx.descriptionRaw || 'Transação Pluggy').slice(0, 140),
              externalId: String(tx.id || '').trim(),
              rawCategory: decodeHtmlEntities(tx.category || '').slice(0, 32),
              bank: bankName,
              isFuturePending: isFuturePending
            });
          });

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
            invResults.forEach(function (inv) {
              const norm = normalizePluggyInvestment(inv, connectorName || 'Meu Pluggy', 'pluggy');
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
            loanResults.forEach(function (ln) {
              const norm = normalizePluggyLoan(ln, connectorName || 'Meu Pluggy', 'pluggy');
              if (norm) collectedLoans.push(norm);
            });
            loanTotalPages = Math.max(1, Number(loanJson && loanJson.totalPages) || 1);
            loanPage++;
          }
        } catch (e) {}
      }

      if (!collectedAccounts.length && !collectedTxs.length && !collectedInvestments.length && !collectedLoans.length) {
        if (ignoredCreditCount > 0) {
          setPluggyStatus(
            'err',
            'Apenas ' + ignoredCreditCount + ' conta(s) de Cartão de Crédito foram retornadas e ignoradas automaticamente. Conecte uma Conta Corrente ou verifique Investimentos/Empréstimos.'
          );
        } else {
          setPluggyStatus('err', 'Nenhuma conta corrente, investimento ou empréstimo retornado para os Item IDs informados.');
        }
        return;
      }

      const summaryParts = [];
      if (collectedAccounts.length) summaryParts.push(collectedAccounts.length + ' conta(s)');
      if (collectedTxs.length) summaryParts.push(collectedTxs.length + ' lanç.');
      if (collectedInvestments.length) summaryParts.push(collectedInvestments.length + ' invest.');
      if (collectedLoans.length) summaryParts.push(collectedLoans.length + ' emprést.');

      setPluggyStatus(
        'ok',
        'Dados carregados do Meu Pluggy (' + summaryParts.join(' • ') + ' • a partir de ' + formatDateBR(fromDate) + ' até próximos lançamentos). Revise na prévia.'
      );
      openPreviewModal({
        source: 'pluggy',
        label: 'Meu Pluggy (desde ' + formatDateBR(fromDate) + ')',
        accounts: collectedAccounts,
        transactions: collectedTxs,
        investments: collectedInvestments,
        loans: collectedLoans,
        realBalance: hasRealBalance ? totalRealBalance : null,
        suggestInvert: false,
        ignoredCreditCount: ignoredCreditCount,
        workerNeedsUpdate: workerNeedsUpdate,
        fromDate: fromDate,
        toDate: toDate
      });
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
      if (syncBtn) syncBtn.disabled = false;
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

    // Simula contas brutas incluindo 1 conta CREDIT que passa pelo mesmo filtro estrito isAllowedBankAccount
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
        bank: 'Nubank (Sandbox)',
        name: 'Cartão de Crédito Ultravioleta',
        number: '55029911',
        balance: -1890.00,
        creditData: { level: 'BLACK' },
        txCount: 24
      }
    ];

    const accounts = [];
    let ignoredCreditCount = 0;
    let totalRealBal = 0;
    rawSandboxAccounts.forEach(function (rawAcc) {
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
      }, 'Itaú', 'sandbox')
    ].filter(Boolean);

    showLocalFeedback('', '');
    openPreviewModal({
      source: 'sandbox',
      label: 'Sandbox Open Finance (a partir de ' + formatDateBR(fromDate) + ' até próximos lançamentos)',
      accounts: accounts,
      transactions: txs,
      investments: investments,
      loans: loans,
      realBalance: totalRealBal,
      suggestInvert: false,
      ignoredCreditCount: ignoredCreditCount,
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
    const amt = round2(loan.installmentAmount > 0.005 ? loan.installmentAmount : loan.outstandingBalance);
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

  // ===== MODAL: PRÉVIA (3 ABAS), DEDUPLICAÇÃO E CONCILIAÇÃO =====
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
        if (Object.prototype.hasOwnProperty.call(userPilarOverrides, r.origIdx)) {
          r.pilar = userPilarOverrides[r.origIdx];
        }
      });
      return next;
    }

    let rows = rebuildRows();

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
      : (invItems.length > 0 ? 'inv' : (loanItems.length > 0 ? 'loan' : 'tx'));

    const scrollPositions = { tx: 0, inv: 0, loan: 0 };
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
      rows.forEach(function (r) {
        if (r.isDuplicate) dupCount++;
        if (!r.selected) return;
        txSelCount++;
        if (r.pilar === 'entrada') sumIn += r.absAmount;
        else if (r.pilar === 'economia') sumEco += r.absAmount;
        else sumOut += r.absAmount;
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
      const hasAnyDataToSave = (payload.accounts && payload.accounts.length > 0) || invItems.length > 0 || loanItems.length > 0;
      const canSubmit = s.txSelCount > 0 || s.invSelCount > 0 || s.loanSelCount > 0 || (hasRealBalance && reconcileChecked) || hasAnyDataToSave;

      const showCreditBanner = Number(payload.ignoredCreditCount || 0) > 0 || payload.source === 'pluggy' || payload.source === 'sandbox';
      const creditBannerHtml = showCreditBanner
        ? (
          '<div class="of-notice-info">' +
            '🛡️ Transações de cartão de crédito ignoradas automaticamente (apenas pagamentos de fatura que saem da conta corrente são mantidos).' +
            (payload.ignoredCreditCount > 0 ? (' <strong>(' + payload.ignoredCreditCount + ' conta(s) de cartão ignorada(s))</strong>') : '') +
          '</div>'
        )
        : '';

      const workerWarnHtml = payload.workerNeedsUpdate
        ? (
          '<div class="of-notice-info is-warn">' +
            '⚠️ Seu Cloudflare Worker retornou <strong>403 (Rota não permitida)</strong> para <code>/investments</code> ou <code>/loans</code>. Atualize o código do Worker em <strong>Configurar Meu Pluggy</strong> e faça Deploy para habilitar Investimentos e Empréstimos.' +
          '</div>'
        )
        : '';

      const existingRulesCount = (b && b.getState && Array.isArray(b.getState().rules)) ? b.getState().rules.length : 0;
      const sheetsLimitWarnHtml = (existingRulesCount + s.txSelCount > 1200)
        ? (
          '<div class="of-notice-info is-warn">' +
            '⚠️ Este lote deixará o Financeiro com cerca de <strong>' + (existingRulesCount + s.txSelCount) + ' lançamentos</strong>. Se você usa sincronização com o <strong>Google Sheets</strong>, atualize seu <code>Code.gs</code> para o novo limite de <strong>2,5 MB</strong>.' +
          '</div>'
        )
        : '';

      const tabsHtml =
        '<div class="of-preview-tabs" role="tablist" aria-label="Abas da prévia Open Finance">' +
          '<button type="button" class="of-ptab' + (activePreviewTab === 'tx' ? ' active' : '') + '" role="tab" aria-selected="' + (activePreviewTab === 'tx' ? 'true' : 'false') + '" data-ptab="tx">Conta Corrente (' + s.txTotal + ')</button>' +
          '<button type="button" class="of-ptab' + (activePreviewTab === 'inv' ? ' active' : '') + '" role="tab" aria-selected="' + (activePreviewTab === 'inv' ? 'true' : 'false') + '" data-ptab="inv">Investimentos (' + s.invTotal + ')</button>' +
          '<button type="button" class="of-ptab' + (activePreviewTab === 'loan' ? ' active' : '') + '" role="tab" aria-selected="' + (activePreviewTab === 'loan' ? 'true' : 'false') + '" data-ptab="loan">Empréstimos (' + s.loanTotal + ')</button>' +
        '</div>';

      let tabContentHtml = '';

      if (activePreviewTab === 'tx') {
        const listHtml = rows.map(function (r, idx) {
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
          '<div class="of-preview-list" id="ofPreviewList">' +
            (listHtml || '<div class="of-empty">Nenhuma transação de conta corrente neste lote.</div>') +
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
                  (inv.acctMask ? '<span>&bull; ' + esc(inv.acctMask) + '</span>' : '') +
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

          return (
            '<div class="of-loan-row' + (item.selected ? '' : ' is-muted') + '">' +
              '<input type="checkbox" class="of-tx-chk" data-loan-chk="' + idx + '"' + (item.selected ? ' checked' : '') + ' aria-label="Importar parcelas do empréstimo">' +
              '<div class="of-tx-main">' +
                '<div class="of-tx-desc" title="' + esc(ln.name) + '">' + esc(ln.name) + '</div>' +
                '<div class="of-tx-meta">' +
                  '<span>' + esc(ln.institution) + '</span>' +
                  (ln.contractMask ? '<span>&bull; ' + esc(ln.contractMask) + '</span>' : '') +
                  (ln.totalInstallments > 0 ? '<span class="of-badge of-badge-muted">' + esc(ln.paidInstallments + '/' + ln.totalInstallments + ' pagas (' + pct + '%)') + '</span>' : '') +
                  '<span>&bull; Próx. venc.: ' + esc(formatDateBR(ln.nextDueDate)) + '</span>' +
                  (ln.cetAnnual ? '<span>&bull; CET ' + esc(String(ln.cetAnnual).replace('.', ',')) + '% a.a.</span>' : '') +
                  (item.existsInRules ? '<span class="of-badge of-badge-green">Atualiza regra existente</span>' : '') +
                '</div>' +
              '</div>' +
              '<select class="of-loan-mode-sel" data-loan-mode="' + idx + '" aria-label="Modo de importação do empréstimo"' + (item.selected ? '' : ' disabled') + '>' +
                modeOpts +
              '</select>' +
              '<div class="of-tx-amt c-red">' + esc(formatBRL(ln.installmentAmount > 0 ? ln.installmentAmount : ln.outstandingBalance)) + '</div>' +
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
      if (s.txSelCount > 0) actionParts.push(s.txSelCount + ' lanç.');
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
            if (rows[idx]) {
              rows[idx].pilar = sel.value;
              userPilarOverrides[rows[idx].origIdx] = sel.value;
              renderPreview('[data-tx-pilar="' + idx + '"]');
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
          commitImport(payload, rows, invItems, loanItems, hasRealBalance && reconcileChecked);
        };
      }
    }

    renderPreview();
  }

  function upsertAccounts(newAccounts) {
    if (!Array.isArray(newAccounts) || !newAccounts.length) return;
    newAccounts.forEach(function (acc) {
      if (!acc || !acc.id || isCreditAccount(acc)) return;
      const idx = ofState.accounts.findIndex(function (a) { return a.id === acc.id; });
      if (idx >= 0) {
        ofState.accounts[idx] = {
          ...ofState.accounts[idx],
          ...acc,
          balance: acc.balance !== null && acc.balance !== undefined ? acc.balance : ofState.accounts[idx].balance
        };
      } else {
        ofState.accounts.unshift(acc);
      }
    });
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
    newLoans.forEach(function (ln) {
      if (!ln || !ln.id) return;
      const idx = ofState.loans.findIndex(function (x) { return x.id === ln.id; });
      if (idx >= 0) {
        ofState.loans[idx] = { ...ofState.loans[idx], ...ln };
      } else {
        ofState.loans.unshift(ln);
      }
    });
  }

  function commitImport(payload, rows, invItems, loanItems, shouldReconcile) {
    const b = bridge();
    if (!b) return;

    const nowIso = new Date().toISOString();

    // 1. Importar transações selecionadas de Conta Corrente
    const selectedTxs = (rows || []).filter(function (r) { return r.selected; });
    const usedIds = new Set((b.getState().rules || []).map(function (ex) { return String(ex.id || ''); }));
    const tsTag = Date.now().toString(36).slice(-4);
    const rulesToImport = selectedTxs.map(function (r, idx) {
      let finalId = r.id;
      if (usedIds.has(finalId)) {
        finalId = sanitizeIdPart(r.id.slice(0, 36) + '_' + tsTag + '_' + idx).slice(0, 48);
      }
      usedIds.add(finalId);
      return {
        id: finalId,
        pilar: r.pilar,
        desc: r.desc,
        amount: r.absAmount,
        startDate: r.date,
        freq: 'once',
        installments: 1,
        categoria: r.categoria || r.pilar,
        status: r.status || (r.date <= getTodayStr() ? 'efetivado' : 'previsto'),
        criadoEm: nowIso
      };
    });

    const txResult = b.importRules(rulesToImport, { silent: true });

    selectedTxs.forEach(function (r) {
      ofState.importedIds[r.id] = {
        at: nowIso,
        date: r.date,
        amount: r.absAmount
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

    // 4. Persistir contas, investimentos e empréstimos no resumo Open Finance
    upsertAccounts(payload.accounts || []);
    upsertInvestments(payload.investments || []);
    upsertLoans(payload.loans || []);
    ofState.lastSyncAt = nowIso;
    saveOfState();

    // 5. Conciliação de saldo real ou re-render do Financeiro
    let recInfo = '';
    if (shouldReconcile && payload.realBalance !== null && payload.realBalance !== undefined) {
      b.reconcileRealBalance(Number(payload.realBalance));
      recInfo = ' Saldo real conciliado para ' + formatBRL(payload.realBalance) + '.';
    } else {
      b.renderAll();
    }

    closeModal();
    render();

    const msgParts = [];
    if (txResult.addedCount > 0) msgParts.push(txResult.addedCount + ' lançamento(s) importado(s)');
    const invSynced = (invResult.addedCount || 0) + (invResult.updatedCount || 0);
    if (invSynced > 0) msgParts.push(invSynced + ' investimento(s) sincronizado(s) em Caixinhas');
    const loanSynced = (loanResult.addedCount || 0) + (loanResult.updatedCount || 0);
    if (loanSynced > 0) msgParts.push(loanSynced + ' empréstimo(s) lançado(s) no fluxo');

    showLocalFeedback(
      'ok',
      (msgParts.length ? (msgParts.join(' • ') + '!') : 'Resumo Open Finance atualizado.') + recInfo
    );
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
      '<p class="of-card-sub" style="margin-bottom:12px">Conecte suas contas reais no <a href="https://meu.pluggy.ai" target="_blank" rel="noopener noreferrer" style="color:var(--brand);font-weight:700">meu.pluggy.ai</a> (grátis até 5 bancos) e cole abaixo seus Item IDs. O app importa apenas <strong>Conta Corrente, Investimentos e Empréstimos</strong> (bloqueia faturas de Cartão de Crédito para evitar duplicidade).</p>' +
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
      saveOfConfig({ proxyUrl: '', proxyToken: '', clientId: '', clientSecret: '', fromDate: getDefaultFromDate(), itemIds: [] });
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
      syncPluggy();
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
        const isOnlyCredit = Boolean(parsed.isCreditFile) ||
          (Array.isArray(parsed.accounts) && parsed.accounts.length > 0 && parsed.accounts.every(isCreditAccount) && !hasInvOrLoan);

        if (ofState.ignoreCreditFiles !== false && isOnlyCredit) {
          showLocalFeedback(
            'err',
            '🛡️ Arquivo de Cartão de Crédito bloqueado automaticamente ("' + file.name + '"). Para evitar duplicidade, importe apenas extratos de Conta Corrente (que já trazem o pagamento da fatura) — ou desmarque a opção "Ignorar faturas de Cartão de Crédito" abaixo.'
          );
          return;
        }

        const hasTxs = Array.isArray(parsed.transactions) && parsed.transactions.length > 0;
        const hasBankAccountsWithBal = Array.isArray(parsed.accounts) && parsed.accounts.some(function (a) {
          return a && !isCreditAccount(a) && a.balance !== null && a.balance !== undefined;
        });
        if (!hasTxs && !hasInvOrLoan && !hasBankAccountsWithBal) {
          if (parsed.ignoredCreditCount > 0) {
            showLocalFeedback('err', '🛡️ Este arquivo continha apenas conta(s) de Cartão de Crédito, que foram ignoradas automaticamente.');
          } else {
            showLocalFeedback('err', 'Nenhuma transação, investimento ou empréstimo encontrado em "' + file.name + '".');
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
    const invListEl = document.getElementById('ofInvestmentsList');
    const invCountEl = document.getElementById('ofInvestmentsCount');
    const btnSyncAllInv = document.getElementById('btnOfSyncAllInv');
    const loanListEl = document.getElementById('ofLoansList');
    const loanCountEl = document.getElementById('ofLoansCount');
    const chkIgnoreCredit = document.getElementById('ofChkIgnoreCredit');
    if (!kpiEl || !accListEl) return;

    if (chkIgnoreCredit) {
      chkIgnoreCredit.checked = ofState.ignoreCreditFiles !== false;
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
    if (!pluggyBusy) {
      if (cfg.itemIds.length) {
        const modeTxt = cfg.proxyUrl ? 'via Proxy HTTPS privado' : 'conexão direta';
        const periodTxt = 'a partir de ' + formatDateBR(cfg.fromDate || getDefaultFromDate()) + ' até próximos lançamentos';
        setPluggyStatus('ok', 'Configurado (' + cfg.itemIds.length + ' Item ID(s) • ' + modeTxt + ' • ' + periodTxt + '). Pronto para sincronizar.');
      } else {
        setPluggyStatus('', 'Conexão automática ainda não configurada. Use "Configurar Meu Pluggy" ou importe OFX/CSV grátis ao lado.');
      }
    }

    const srcLabels = { ofx: 'OFX', csv: 'CSV', json: 'JSON', pluggy: 'Pluggy', sandbox: 'Sandbox' };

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
                  '<div class="of-acc-sub">' + esc((acc.name || 'Conta Corrente') + (acc.acctMask ? ' • ' + acc.acctMask : '')) + '</div>' +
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
                      esc(inv.institution + (inv.acctMask ? ' • ' + inv.acctMask : '')) +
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
          return (
            '<div class="of-acc-card">' +
              '<div>' +
                '<div class="of-acc-top">' +
                  '<div>' +
                    '<div class="of-acc-bank">' + esc(ln.name) + '</div>' +
                    '<div class="of-acc-sub">' + esc(ln.institution + (ln.contractMask ? ' • ' + ln.contractMask : '')) + '</div>' +
                  '</div>' +
                  (ln.cetAnnual
                    ? '<span class="of-badge of-badge-amber">CET ' + esc(String(ln.cetAnnual).replace('.', ',')) + '% a.a.</span>'
                    : '<span class="of-badge of-badge-muted">' + esc(srcLabels[ln.source] || 'Contrato') + '</span>') +
                '</div>' +
                '<div class="of-acc-bal c-red" style="margin-top:8px">' + esc(formatBRL(ln.outstandingBalance)) + '</div>' +
                '<div class="of-loan-prog" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100">' +
                  '<div class="of-loan-prog-fill" style="width:' + pct + '%"></div>' +
                '</div>' +
                '<div class="of-acc-meta">' +
                  esc(
                    (ln.totalInstallments > 0
                      ? (ln.paidInstallments + '/' + ln.totalInstallments + ' pagas (' + ln.remainingInstallments + ' restantes)')
                      : (ln.remainingInstallments + ' parcela(s) restante(s)')) +
                    (ln.installmentAmount > 0 ? (' • Parcela: ' + formatBRL(ln.installmentAmount)) : '') +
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
                '<button type="button" class="btn btn-brand btn-sm" data-of-import-loan="' + esc(ln.id) + '">' + (isImported ? 'Atualizar Parcelas' : 'Importar Parcelas') + '</button>' +
                '<button type="button" class="btn btn-red btn-sm" data-of-del-loan="' + esc(ln.id) + '">Remover</button>' +
              '</div>' +
            '</div>'
          );
        }).join('');
      }
    }
  }

  // ===== WIRE EVENTS =====
  function initEvents() {
    const fileInput = document.getElementById('ofFileInput');
    const dropzone = document.getElementById('ofDropzone');
    const btnPick = document.getElementById('btnOfPickFile');
    const btnSandbox = document.getElementById('btnOfSandbox');
    const btnConfig = document.getElementById('btnOfConfigPluggy');
    const btnSync = document.getElementById('btnOfSyncPluggy');
    const btnReconcileAll = document.getElementById('btnOfReconcileAll');
    const btnSyncAllInv = document.getElementById('btnOfSyncAllInv');
    const chkIgnoreCredit = document.getElementById('ofChkIgnoreCredit');
    const accListEl = document.getElementById('ofAccountsList');
    const invListEl = document.getElementById('ofInvestmentsList');
    const loanListEl = document.getElementById('ofLoansList');

    if (chkIgnoreCredit) {
      chkIgnoreCredit.checked = ofState.ignoreCreditFiles !== false;
      chkIgnoreCredit.addEventListener('change', function () {
        ofState.ignoreCreditFiles = chkIgnoreCredit.checked;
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
      btnSync.addEventListener('click', syncPluggy);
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

  initEvents();

  window.FinOpenFinance = {
    render: render,
    runSandbox: runSandbox,
    syncPluggy: syncPluggy,
    openConfig: function () { openPluggyConfigModal(''); },
    _parsers: {
      parseOfx: parseOfx,
      parseCsv: parseCsv,
      parseJsonOpenFinance: parseJsonOpenFinance,
      parseUploadedText: parseUploadedText,
      decodeBufferSmart: decodeBufferSmart,
      decodeHtmlEntities: decodeHtmlEntities,
      parseFlexibleNumber: parseFlexibleNumber,
      parseFlexibleDate: parseFlexibleDate,
      classifyBrazilianTx: classifyBrazilianTx,
      preparePreviewTransactions: preparePreviewTransactions,
      buildCloudflareWorkerCode: buildCloudflareWorkerCode,
      validateProxyUrl: validateProxyUrl,
      isCreditAccount: isCreditAccount,
      isAllowedBankAccount: isAllowedBankAccount,
      normalizePluggyInvestment: normalizePluggyInvestment,
      normalizePluggyLoan: normalizePluggyLoan,
      sanitizeInvestmentCode: sanitizeInvestmentCode,
      maskAccountNumber: maskAccountNumber,
      getDefaultFromDate: getDefaultFromDate,
      validateFromDate: validateFromDate,
      clampFromDate: clampFromDate,
      isValidItemId: isValidItemId,
      buildRuleFromLoan: buildRuleFromLoan,
      addDaysIso: addDaysIso,
      addMonthsIso: addMonthsIso
    }
  };
})();
