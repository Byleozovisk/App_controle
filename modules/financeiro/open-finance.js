(function () {
  'use strict';

  const OF_DATA_KEY = 'fin_open_finance_v1';
  const OF_CFG_KEY = 'fin_open_finance_cfg_v1';
  const PLUGGY_BASE_URL = 'https://api.pluggy.ai';
  const MAX_FILE_BYTES = 15 * 1024 * 1024;
  const MAX_IMPORTED_IDS = 5000;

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

  // ===== STORAGE =====
  function loadOfState() {
    try {
      const raw = localStorage.getItem(OF_DATA_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          return {
            version: 1,
            accounts: Array.isArray(p.accounts) ? p.accounts : [],
            importedIds: (p.importedIds && typeof p.importedIds === 'object') ? p.importedIds : {},
            lastSyncAt: typeof p.lastSyncAt === 'string' ? p.lastSyncAt : ''
          };
        }
      }
    } catch (e) {}
    return { version: 1, accounts: [], importedIds: {}, lastSyncAt: '' };
  }

  let ofState = loadOfState();

  function saveOfState() {
    try {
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
    try {
      const raw = localStorage.getItem(OF_CFG_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (p && typeof p === 'object') {
          return {
            provider: 'pluggy',
            proxyUrl: String(p.proxyUrl || '').trim(),
            clientId: String(p.clientId || '').trim(),
            clientSecret: String(p.clientSecret || '').trim(),
            itemIds: Array.isArray(p.itemIds)
              ? p.itemIds.map(function (x) { return String(x || '').trim(); }).filter(Boolean)
              : []
          };
        }
      }
    } catch (e) {}
    return { provider: 'pluggy', proxyUrl: '', clientId: '', clientSecret: '', itemIds: [] };
  }

  function saveOfConfig(cfg) {
    const clean = {
      provider: 'pluggy',
      proxyUrl: String(cfg.proxyUrl || '').trim(),
      clientId: String(cfg.clientId || '').trim(),
      clientSecret: String(cfg.clientSecret || '').trim(),
      itemIds: Array.isArray(cfg.itemIds)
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
    if (clean.length <= 4) return '•••• ' + clean;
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

    // Economia / Investimentos
    if (/\b(aporte|poupanca|caixinha|reserva|investimento|aplicacao|aplic\.|cdb|rdb|lci|lca|tesouro|selic|nuinvest|btg invest|xp invest|rico|clear|cripto|bitcoin|previdencia|guardar dinheiro|objetivo)\b/.test(text)) {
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
    if (/aluguel|condominio|iptu|imobiliaria|quintoandar/.test(text)) {
      categoria = 'Moradia';
    } else if (/energia|enel|cpfl|cemig|light|copel|celesc|equatorial|agua|sabesp|sanepar|copasa|cedae|comgas|gas\s|internet|vivo|claro|tim\s|fibra|celular|telefonia/.test(text)) {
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
    const isCredit = /<CCACCTFROM>|<CCSTMTRS>|<CREDITCARDMSGSRSV1>/i.test(cleanText) || /CREDIT/i.test(acctTypeRaw);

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
      realBalance: isCredit ? null : balance,
      suggestInvert: suggestInvert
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

    for (let i = 0; i < Math.min(rawLines.length, 30); i++) {
      const cols = parseCsvLine(rawLines[i], sep);
      const candidate = mapCsvHeaders(cols);
      if (candidate.ok) {
        headerRowIdx = i;
        map = candidate;
        break;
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
    const isCard = Boolean(map.isCardInvoice);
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
      realBalance: isCard ? null : latestBalance,
      suggestInvert: suggestInvert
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
    let balance = null;
    let bank = resolveBankName('', '', fileName);
    let acctName = 'Open Finance JSON';
    let acctType = 'CHECKING';
    let acctMask = '';

    if (Array.isArray(parsed)) {
      items = parsed;
    } else if (parsed && typeof parsed === 'object') {
      if (Array.isArray(parsed.results)) items = parsed.results;
      else if (Array.isArray(parsed.data)) items = parsed.data;
      else if (Array.isArray(parsed.transactions)) items = parsed.transactions;
      else if (parsed.data && Array.isArray(parsed.data.transactions)) items = parsed.data.transactions;

      if (parsed.account && typeof parsed.account === 'object') {
        if (parsed.account.name) acctName = decodeHtmlEntities(parsed.account.name).slice(0, 40);
        if (parsed.account.bankName || parsed.account.institution) {
          bank = decodeHtmlEntities(parsed.account.bankName || parsed.account.institution).slice(0, 40);
        }
        if (parsed.account.number) acctMask = maskAccountNumber(parsed.account.number);
        if (/CREDIT/i.test(String(parsed.account.type || ''))) acctType = 'CREDIT';
        const bNum = parseFlexibleNumber(parsed.account.balance);
        if (bNum !== null) balance = bNum;
      }
      if (balance === null && parsed.balance !== undefined) {
        const bNum = parseFlexibleNumber(parsed.balance);
        if (bNum !== null) balance = bNum;
      }
      if (parsed.bank) bank = decodeHtmlEntities(parsed.bank).slice(0, 40);
    }

    if (!items.length) {
      throw new Error('Nenhuma transação encontrada no JSON (esperado { results: [...] }, { data: [...] } ou array).');
    }

    const rawTxs = [];
    items.forEach(function (tx) {
      if (!tx || typeof tx !== 'object') return;
      const stUp = String(tx.status || '').trim().toUpperCase();
      if (/^(CANCELLED|CANCELED|REJECTED|FAILED|VOID|DENIED|EXPIRED)$/.test(stUp)) return;

      const dateRaw = tx.date || tx.transactionDate || tx.transactionDateTime || tx.data || tx.postedDate || tx.createdAt;
      const dateIso = parseFlexibleDate(dateRaw);
      if (!dateIso) return;

      let amtRaw = tx.brazilianAmount !== undefined && tx.brazilianAmount !== null ? tx.brazilianAmount : tx.amount;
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

      rawTxs.push({
        date: dateIso,
        amount: amount,
        desc: decodeHtmlEntities(descRaw).slice(0, 140),
        externalId: String(extId || '').trim(),
        rawCategory: decodeHtmlEntities(rawCat).slice(0, 32),
        bank: bank
      });
    });

    if (!rawTxs.length) {
      throw new Error('Nenhuma transação válida foi lida do JSON.');
    }

    const accId = 'acc_json_' + sanitizeIdPart(bank).slice(0, 12) + '_' + hashStr(bank + '|' + acctName).slice(0, 8);
    const account = {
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
    };

    return {
      source: 'json',
      label: bank + ' (JSON Open Finance)',
      accounts: [account],
      transactions: rawTxs,
      realBalance: acctType === 'CREDIT' ? null : balance,
      suggestInvert: false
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

      const inLocalImported = Boolean(ofState.importedIds && ofState.importedIds[detId]);
      const inRulesById = existingRuleIdSet.has(detId);
      const inRulesByFp = (semanticExistingCount[dayKey] || 0) > idxInDay;
      const isDuplicate = inLocalImported || inRulesById || inRulesByFp;

      const cls = classifyBrazilianTx(tx.desc, signedAmount, tx.rawCategory);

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
        isDuplicate: isDuplicate,
        dupReason: inRulesById || inLocalImported ? 'Já importado' : (inRulesByFp ? 'Já no Financeiro' : ''),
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
      ' * 3. Em Settings > Variables and Secrets, adicione (opcional, mais seguro):',
      ' *    - PLUGGY_CLIENT_ID (Secret)',
      ' *    - PLUGGY_CLIENT_SECRET (Secret)',
      ' *    - ALLOWED_ORIGIN (opcional, ex.: https://seu-usuario.github.io)',
      ' * 4. Copie a URL https://seu-worker.workers.dev e cole no Controle Vida.',
      ' */',
      'const PLUGGY_API = "https://api.pluggy.ai";',
      'const ALLOWED_PATHS = ["/auth", "/accounts", "/transactions", "/items"];',
      '',
      'function corsHeaders(req, env) {',
      '  const origin = req.headers.get("Origin") || "*";',
      '  const allowed = env && env.ALLOWED_ORIGIN ? env.ALLOWED_ORIGIN : origin;',
      '  return {',
      '    "Access-Control-Allow-Origin": allowed,',
      '    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",',
      '    "Access-Control-Allow-Headers": "Content-Type, X-API-KEY",',
      '    "Vary": "Origin"',
      '  };',
      '}',
      '',
      'export default {',
      '  async fetch(request, env) {',
      '    const cors = corsHeaders(request, env);',
      '    const reqOrigin = request.headers.get("Origin") || "";',
      '    if (env && env.ALLOWED_ORIGIN && reqOrigin !== env.ALLOWED_ORIGIN) {',
      '      return new Response(JSON.stringify({ error: "Origem não autorizada" }), {',
      '        status: 403,',
      '        headers: { ...cors, "Content-Type": "application/json" }',
      '      });',
      '    }',
      '    if (request.method === "OPTIONS") {',
      '      return new Response(null, { status: 204, headers: cors });',
      '    }',
      '',
      '    const url = new URL(request.url);',
      '    const rawPath = url.pathname;',
      '    const path = rawPath.replace(/\\/+$/, "") || "/";',
      '    const hasTraversal = path.includes("..") || /%2e|%2f/i.test(rawPath);',
      '    const isAllowed = !hasTraversal && ALLOWED_PATHS.some((p) => path === p || path.startsWith(p + "/"));',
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

  function subtractDaysIso(baseIso, days) {
    const parts = String(baseIso || getTodayStr()).split('-').map(Number);
    const dt = new Date(parts[0], parts[1] - 1, parts[2] - days);
    return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0') + '-' + String(dt.getDate()).padStart(2, '0');
  }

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

    pluggyBusy = true;
    const syncBtn = document.getElementById('btnOfSyncPluggy');
    if (syncBtn) syncBtn.disabled = true;
    setPluggyStatus('busy', 'Autenticando no Meu Pluggy e buscando contas e lançamentos (últimos 60 dias)...');

    try {
      const authPayload = (cfg.clientId && cfg.clientSecret)
        ? { clientId: cfg.clientId, clientSecret: cfg.clientSecret }
        : {};

      const authRes = await fetch(baseUrl + '/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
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

      const toDate = getTodayStr();
      const fromDate = subtractDaysIso(toDate, 60);
      const collectedAccounts = [];
      const collectedTxs = [];
      let totalRealBalance = 0;
      let hasRealBalance = false;

      for (let i = 0; i < cfg.itemIds.length; i++) {
        const itemId = cfg.itemIds[i];
        const accRes = await fetch(baseUrl + '/accounts?itemId=' + encodeURIComponent(itemId), {
          method: 'GET',
          headers: { 'X-API-KEY': apiKey, 'Accept': 'application/json' }
        });
        if (!accRes.ok) {
          throw new Error('Erro ao buscar contas do Item ' + itemId.slice(0, 8) + ' (HTTP ' + accRes.status + ').');
        }
        const accJson = await accRes.json();
        const accountsList = Array.isArray(accJson && accJson.results) ? accJson.results : [];

        for (let a = 0; a < accountsList.length; a++) {
          const acc = accountsList[a];
          if (!acc || !acc.id) continue;

          const accType = String(acc.type || 'BANK').toUpperCase();
          const isCredit = accType === 'CREDIT';
          const bankName = decodeHtmlEntities(
            acc.marketingName ||
            acc.name ||
            'Conta Pluggy'
          ).slice(0, 42);
          const bal = parseFlexibleNumber(acc.balance);

          const txList = [];
          let txPage = 1;
          let txTotalPages = 1;
          while (txPage <= txTotalPages && txPage <= 5) {
            const txUrl = baseUrl + '/transactions?accountId=' + encodeURIComponent(acc.id) +
              '&from=' + encodeURIComponent(fromDate) +
              '&to=' + encodeURIComponent(toDate) +
              '&pageSize=500&page=' + txPage;
            const txRes = await fetch(txUrl, {
              method: 'GET',
              headers: { 'X-API-KEY': apiKey, 'Accept': 'application/json' }
            });
            if (!txRes.ok) {
              throw new Error('Erro ao buscar transações de ' + bankName + ' (HTTP ' + txRes.status + ').');
            }
            const txJson = await txRes.json();
            const pageResults = Array.isArray(txJson && txJson.results) ? txJson.results : [];
            pageResults.forEach(function (it) { txList.push(it); });
            txTotalPages = Math.max(1, Number(txJson && txJson.totalPages) || 1);
            txPage++;
          }

          txList.forEach(function (tx) {
            if (!tx) return;
            if (isIgnoredTxStatus(tx.status)) return;
            const dateIso = parseFlexibleDate(tx.date);
            let amt = parseFlexibleNumber(
              tx.amountInAccountCurrency != null ? tx.amountInAccountCurrency
                : (tx.brazilianAmount != null ? tx.brazilianAmount : tx.amount)
            );
            if (!dateIso || amt === null || Math.abs(amt) < 0.005) return;

            const tType = String(tx.type || '').toUpperCase();
            if (tType === 'DEBIT') amt = -Math.abs(amt);
            else if (tType === 'CREDIT') amt = Math.abs(amt);

            collectedTxs.push({
              date: dateIso,
              amount: amt,
              desc: decodeHtmlEntities(tx.description || tx.descriptionRaw || 'Transação Pluggy').slice(0, 140),
              externalId: String(tx.id || '').trim(),
              rawCategory: decodeHtmlEntities(tx.category || '').slice(0, 32),
              bank: bankName
            });
          });

          if (!isCredit && bal !== null) {
            totalRealBalance = round2(totalRealBalance + bal);
            hasRealBalance = true;
          }

          collectedAccounts.push({
            id: 'acc_pluggy_' + sanitizeIdPart(acc.id).slice(0, 32),
            source: 'pluggy',
            bank: bankName,
            name: decodeHtmlEntities(acc.subtype || (isCredit ? 'Cartão de Crédito' : 'Conta Corrente')).slice(0, 32),
            acctMask: maskAccountNumber(acc.number),
            type: isCredit ? 'CREDIT' : 'CHECKING',
            balance: isCredit ? null : bal,
            balanceDate: toDate,
            txCount: txList.length,
            updatedAt: new Date().toISOString()
          });
        }
      }

      if (!collectedAccounts.length && !collectedTxs.length) {
        setPluggyStatus('err', 'Nenhuma conta ou transação retornada para os Item IDs informados.');
        return;
      }

      setPluggyStatus('ok', 'Dados carregados do Meu Pluggy (' + collectedAccounts.length + ' conta(s), ' + collectedTxs.length + ' transação(ões)). Revise na prévia.');
      openPreviewModal({
        source: 'pluggy',
        label: 'Meu Pluggy (Últimos 60 dias)',
        accounts: collectedAccounts,
        transactions: collectedTxs,
        realBalance: hasRealBalance ? totalRealBalance : null,
        suggestInvert: false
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
    const parts = today.split('-').map(Number);
    const y = parts[0];
    const m = parts[1];
    const dToday = parts[2];

    function dayClamped(targetDay) {
      const d = Math.max(1, Math.min(targetDay, dToday));
      return y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
    }

    const ymTag = y + String(m).padStart(2, '0');
    const txs = [
      { date: dayClamped(1), amount: 4200.00, desc: 'Salário Empresa Tech Brasil Ltda', externalId: 'sbx_' + ymTag + '_sal', rawCategory: 'Salário', bank: 'Nubank' },
      { date: dayClamped(2), amount: -1350.00, desc: 'Pix enviado — Aluguel Residencial', externalId: 'sbx_' + ymTag + '_alu', rawCategory: 'Moradia', bank: 'Nubank' },
      { date: dayClamped(3), amount: -189.40, desc: 'Enel Energia Elétrica', externalId: 'sbx_' + ymTag + '_ene', rawCategory: 'Contas Fixas', bank: 'Nubank' },
      { date: dayClamped(4), amount: -42.90, desc: 'iFood *Pedido Restaurante', externalId: 'sbx_' + ymTag + '_ifo', rawCategory: 'Alimentação', bank: 'Nubank' },
      { date: dayClamped(5), amount: -500.00, desc: 'Aporte CDB Liquidez Diária Inter', externalId: 'sbx_' + ymTag + '_cdb', rawCategory: 'Investimento', bank: 'Banco Inter' },
      { date: dayClamped(6), amount: -28.50, desc: 'Uber *Trip Centro', externalId: 'sbx_' + ymTag + '_ubr', rawCategory: 'Transporte', bank: 'Nubank' },
      { date: dayClamped(7), amount: -348.75, desc: 'Supermercado Carrefour Bairro', externalId: 'sbx_' + ymTag + '_sup', rawCategory: 'Supermercado', bank: 'Banco Inter' },
      { date: dayClamped(8), amount: 650.00, desc: 'Pix recebido — Projeto Freelance', externalId: 'sbx_' + ymTag + '_pix', rawCategory: 'Pix', bank: 'Banco Inter' },
      { date: dayClamped(9), amount: -19.80, desc: 'Padaria Pão Quente', externalId: 'sbx_' + ymTag + '_pad', rawCategory: 'Alimentação', bank: 'Nubank' },
      { date: dayClamped(10), amount: -250.00, desc: 'Caixinha Reserva de Emergência Nubank', externalId: 'sbx_' + ymTag + '_cx', rawCategory: 'Reserva', bank: 'Nubank' },
      { date: dayClamped(11), amount: -55.90, desc: 'Netflix Assinatura Mensal', externalId: 'sbx_' + ymTag + '_ntf', rawCategory: 'Assinaturas', bank: 'Nubank' }
    ];

    const accounts = [
      {
        id: 'acc_sandbox_nubank',
        source: 'sandbox',
        bank: 'Nubank (Sandbox)',
        name: 'Conta Corrente',
        acctMask: '•••• 4821',
        type: 'CHECKING',
        balance: 2185.40,
        balanceDate: today,
        txCount: 8,
        updatedAt: new Date().toISOString()
      },
      {
        id: 'acc_sandbox_inter',
        source: 'sandbox',
        bank: 'Banco Inter (Sandbox)',
        name: 'Conta Digital',
        acctMask: '•••• 9037',
        type: 'CHECKING',
        balance: 1340.60,
        balanceDate: today,
        txCount: 3,
        updatedAt: new Date().toISOString()
      }
    ];

    showLocalFeedback('', '');
    openPreviewModal({
      source: 'sandbox',
      label: 'Sandbox Open Finance (Nubank + Inter)',
      accounts: accounts,
      transactions: txs,
      realBalance: 3526.00,
      suggestInvert: false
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

  // ===== MODAL: PRÉVIA, DEDUPLICAÇÃO E CONCILIAÇÃO =====
  function openPreviewModal(payload) {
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
    const hasRealBalance = payload.realBalance !== null && payload.realBalance !== undefined && isFinite(Number(payload.realBalance));
    let reconcileChecked = hasRealBalance;

    const bodyEl = openModal('Prévia da Importação — ' + payload.label, '');
    if (!bodyEl) return;

    function computeSummary() {
      let selCount = 0;
      let dupCount = 0;
      let sumIn = 0;
      let sumOut = 0;
      let sumEco = 0;
      rows.forEach(function (r) {
        if (r.isDuplicate) dupCount++;
        if (!r.selected) return;
        selCount++;
        if (r.pilar === 'entrada') sumIn += r.absAmount;
        else if (r.pilar === 'economia') sumEco += r.absAmount;
        else sumOut += r.absAmount;
      });
      return {
        total: rows.length,
        selCount: selCount,
        dupCount: dupCount,
        sumIn: round2(sumIn),
        sumOut: round2(sumOut),
        sumEco: round2(sumEco)
      };
    }

    function renderPreview(restoreFocusSelector) {
      const prevList = document.getElementById('ofPreviewList');
      const prevScrollTop = prevList ? prevList.scrollTop : 0;
      const s = computeSummary();
      const canSubmit = s.selCount > 0 || (hasRealBalance && reconcileChecked);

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

      const btnLabel = s.selCount > 0
        ? ('Importar ' + s.selCount + ' Lançamento' + (s.selCount > 1 ? 's' : '') + (hasRealBalance && reconcileChecked ? ' e Conciliar' : ''))
        : (hasRealBalance && reconcileChecked ? 'Conciliar Saldo Real' : 'Selecione ao menos 1 item');

      bodyEl.innerHTML =
        '<div class="of-preview-bar">' +
          '<label class="of-toggle-lbl">' +
            '<input type="checkbox" id="ofInvertToggle"' + (invertSigns ? ' checked' : '') + '>' +
            '<span>Inverter sinais (Fatura de Cartão)</span>' +
          '</label>' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap">' +
            '<button type="button" class="btn btn-sm" id="ofBtnSelNew">Selecionar novos (' + (s.total - s.dupCount) + ')</button>' +
            '<button type="button" class="btn btn-sm" id="ofBtnSelNone">Desmarcar</button>' +
          '</div>' +
        '</div>' +
        '<div class="of-preview-summary">' +
          '<div class="of-sum-pill"><span>Entradas selecionadas</span><strong class="c-green">' + esc(formatBRL(s.sumIn)) + '</strong></div>' +
          '<div class="of-sum-pill"><span>Saídas &amp; Diários</span><strong class="c-red">' + esc(formatBRL(s.sumOut)) + '</strong></div>' +
          '<div class="of-sum-pill"><span>Economias / Aportes</span><strong class="c-amber">' + esc(formatBRL(s.sumEco)) + '</strong></div>' +
        '</div>' +
        '<div class="of-preview-list" id="ofPreviewList">' +
          (listHtml || '<div class="of-empty">Nenhuma transação encontrada.</div>') +
        '</div>' +
        reconcileHtml +
        '<div class="of-modal-foot">' +
          '<button type="button" class="btn" id="ofBtnCancelPreview">Cancelar</button>' +
          '<button type="button" class="btn btn-brand" id="ofBtnConfirmImport"' + (canSubmit ? '' : ' disabled') + '>' + esc(btnLabel) + '</button>' +
        '</div>';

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

      const recChk = document.getElementById('ofPreviewReconcile');
      if (recChk) {
        recChk.onchange = function () {
          reconcileChecked = recChk.checked;
          renderPreview();
        };
      }

      const listEl = document.getElementById('ofPreviewList');
      if (listEl) {
        if (prevScrollTop > 0) listEl.scrollTop = prevScrollTop;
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
          }
        };
      }

      const cancelBtn = document.getElementById('ofBtnCancelPreview');
      if (cancelBtn) cancelBtn.onclick = closeModal;

      const confirmBtn = document.getElementById('ofBtnConfirmImport');
      if (confirmBtn) {
        confirmBtn.onclick = function () {
          commitImport(payload, rows, hasRealBalance && reconcileChecked);
        };
      }
    }

    renderPreview();
  }

  function upsertAccounts(newAccounts) {
    if (!Array.isArray(newAccounts) || !newAccounts.length) return;
    newAccounts.forEach(function (acc) {
      if (!acc || !acc.id) return;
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

  function commitImport(payload, rows, shouldReconcile) {
    const b = bridge();
    if (!b) return;

    const selected = rows.filter(function (r) { return r.selected; });
    const nowIso = new Date().toISOString();
    const usedIds = new Set((b.getState().rules || []).map(function (ex) { return String(ex.id || ''); }));
    const tsTag = Date.now().toString(36).slice(-4);
    const rulesToImport = selected.map(function (r, idx) {
      // Se usuário marcou manualmente uma duplicata para reimportar, gera sufixo único seguro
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
        criadoEm: nowIso
      };
    });

    const result = b.importRules(rulesToImport, { silent: shouldReconcile });

    selected.forEach(function (r) {
      ofState.importedIds[r.id] = {
        at: nowIso,
        date: r.date,
        amount: r.absAmount
      };
    });

    upsertAccounts(payload.accounts || []);
    ofState.lastSyncAt = nowIso;
    saveOfState();

    let recInfo = '';
    if (shouldReconcile && payload.realBalance !== null && payload.realBalance !== undefined) {
      b.reconcileRealBalance(Number(payload.realBalance));
      recInfo = ' Saldo real conciliado para ' + formatBRL(payload.realBalance) + '.';
    } else if (result.addedCount === 0) {
      b.renderAll();
    }

    closeModal();
    render();
    showLocalFeedback(
      'ok',
      (result.addedCount > 0
        ? (result.addedCount + ' lançamento(s) importado(s) com sucesso!')
        : 'Contas atualizadas.') + recInfo
    );
  }

  // ===== MODAL: CONFIGURAR MEU PLUGGY =====
  function openPluggyConfigModal(initialNotice) {
    const cfg = loadOfConfig();
    const noticeHtml = initialNotice
      ? '<div class="of-feedback err" style="margin-bottom:10px">' + esc(initialNotice) + '</div>'
      : '';

    const bodyEl = openModal(
      'Configurar Meu Pluggy (Open Finance)',
      noticeHtml +
      '<p class="of-card-sub" style="margin-bottom:12px">Conecte suas contas reais no <a href="https://meu.pluggy.ai" target="_blank" rel="noopener noreferrer" style="color:var(--brand);font-weight:700">meu.pluggy.ai</a> (grátis até 5 bancos) e cole abaixo seus Item IDs. Para usar no navegador/PWA sem erro de CORS nem expor seu Client Secret, recomendamos o Proxy Pessoal gratuito (Cloudflare Worker).</p>' +
      '<div class="fg">' +
        '<label for="ofCfgProxy">URL do Proxy Pessoal HTTPS (Cloudflare Worker — Recomendado)</label>' +
        '<input type="url" id="ofCfgProxy" placeholder="https://seu-worker.workers.dev (deixe vazio para conexão direta)" value="' + esc(cfg.proxyUrl) + '" autocomplete="off">' +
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
        '<summary>Como criar o Proxy HTTPS grátis no Cloudflare Worker (resolve CORS)</summary>' +
        '<ol class="of-steps">' +
          '<li>Crie uma conta gratuita em <strong>dash.cloudflare.com</strong> &gt; <strong>Workers &amp; Pages</strong> &gt; <strong>Create Worker</strong>.</li>' +
          '<li>Copie o código pelo botão abaixo, cole no Worker e clique em <strong>Deploy</strong>.</li>' +
          '<li>Em <strong>Settings &gt; Variables and Secrets</strong>, salve <code>PLUGGY_CLIENT_ID</code> e <code>PLUGGY_CLIENT_SECRET</code> como Secrets (assim sua chave nunca fica salva no navegador).</li>' +
          '<li>Cole a URL <code>https://...workers.dev</code> no campo Proxy acima.</li>' +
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
      const clientId = String(document.getElementById('ofCfgClientId').value || '').trim();
      const clientSecret = String(document.getElementById('ofCfgClientSecret').value || '').trim();
      const rawItems = String(document.getElementById('ofCfgItemIds').value || '');
      const itemIds = rawItems
        .split(/[\s,;]+/)
        .map(function (x) { return x.trim(); })
        .filter(Boolean);

      const proxyCheck = validateProxyUrl(proxyUrl);
      if (!proxyCheck.ok) {
        return { error: proxyCheck.error };
      }
      return {
        cfg: {
          provider: 'pluggy',
          proxyUrl: proxyCheck.normalized,
          clientId: clientId,
          clientSecret: clientSecret,
          itemIds: itemIds
        }
      };
    }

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
      saveOfConfig({ proxyUrl: '', clientId: '', clientSecret: '', itemIds: [] });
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
        if (!parsed.transactions || !parsed.transactions.length) {
          showLocalFeedback('err', 'Nenhuma transação encontrada em "' + file.name + '".');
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
    const withBal = ofState.accounts.filter(function (a) {
      return a && a.type !== 'CREDIT' && a.balance !== null && a.balance !== undefined && isFinite(Number(a.balance));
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
    if (!kpiEl || !accListEl) return;

    const cons = getConsolidatedRealBalance();
    const todayProj = b.getTodayProjectedBalance ? b.getTodayProjectedBalance() : 0;
    const diff = cons.hasBalance ? round2(cons.total - todayProj) : null;
    const importedCount = Object.keys(ofState.importedIds || {}).length;
    const rulesOfCount = (b.getState().rules || []).filter(function (r) {
      return r && String(r.id || '').startsWith('of_');
    }).length;
    const totalTracked = Math.max(importedCount, rulesOfCount);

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
        '<div class="k-sub">' + esc(cons.count ? (cons.count + ' conta(s) com saldo real') : 'Nenhuma conta com saldo ainda') + '</div>' +
      '</div>' +
      '<div class="kpi">' +
        '<div class="k-lbl">Saldo Previsto Hoje</div>' +
        '<div class="k-val ' + (todayProj >= 0 ? 'c-green' : 'c-red') + '">' + esc(formatBRL(todayProj)) + '</div>' +
        '<div class="k-sub">' + esc(diffSub) + '</div>' +
      '</div>' +
      '<div class="kpi">' +
        '<div class="k-lbl">Transações Importadas</div>' +
        '<div class="k-val c-blue">' + esc(String(totalTracked)) + '</div>' +
        '<div class="k-sub">Deduplicação ativa (2 níveis)</div>' +
      '</div>' +
      '<div class="kpi">' +
        '<div class="k-lbl">Última Atualização</div>' +
        '<div class="k-val" style="font-size:17px">' + esc(formatDateTimeBR(ofState.lastSyncAt)) + '</div>' +
        '<div class="k-sub">Local OFX/CSV/JSON + Pluggy</div>' +
      '</div>';

    // Pluggy status card
    const cfg = loadOfConfig();
    if (!pluggyBusy) {
      if (cfg.itemIds.length) {
        const modeTxt = cfg.proxyUrl ? 'via Proxy HTTPS privado' : 'conexão direta';
        setPluggyStatus('ok', 'Configurado (' + cfg.itemIds.length + ' Item ID(s) • ' + modeTxt + '). Pronto para sincronizar.');
      } else {
        setPluggyStatus('', 'Conexão automática ainda não configurada. Use "Configurar Meu Pluggy" ou importe OFX/CSV grátis ao lado.');
      }
    }

    if (accCountEl) {
      accCountEl.textContent = ofState.accounts.length + ' conta(s) / extrato(s) registrado(s)';
    }

    if (!ofState.accounts.length) {
      accListEl.innerHTML =
        '<div class="of-empty">' +
          'Nenhuma conta ou extrato importado ainda.<br>' +
          'Arraste um arquivo <strong>OFX / CSV / JSON</strong>, conecte seu <strong>Meu Pluggy</strong> ou clique em <strong>Testar com Dados Simulados (Sandbox)</strong>.' +
        '</div>';
      return;
    }

    const srcLabels = { ofx: 'OFX', csv: 'CSV', json: 'JSON', pluggy: 'Pluggy', sandbox: 'Sandbox' };
    accListEl.innerHTML = ofState.accounts.map(function (acc) {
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
                '<div class="of-acc-sub">' + esc((acc.name || 'Conta') + (acc.acctMask ? ' • ' + acc.acctMask : '')) + '</div>' +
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

  // ===== WIRE EVENTS =====
  function initEvents() {
    const fileInput = document.getElementById('ofFileInput');
    const dropzone = document.getElementById('ofDropzone');
    const btnPick = document.getElementById('btnOfPickFile');
    const btnSandbox = document.getElementById('btnOfSandbox');
    const btnConfig = document.getElementById('btnOfConfigPluggy');
    const btnSync = document.getElementById('btnOfSyncPluggy');
    const btnReconcileAll = document.getElementById('btnOfReconcileAll');
    const accListEl = document.getElementById('ofAccountsList');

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
          cons.hasBalance ? (cons.count + ' conta(s) conectada(s)') : ''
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
      validateProxyUrl: validateProxyUrl
    }
  };
})();
