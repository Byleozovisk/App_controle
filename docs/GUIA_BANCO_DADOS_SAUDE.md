# Guia Completo — Planilha e Banco de Dados da Aba Saúde (Google Sheets + Apps Script)

Este guia ensina passo a passo como criar e publicar o **banco de dados em nuvem** da aba **Saúde** do **Controle Vida**, seguindo exatamente a mesma arquitetura segura e gratuita já utilizada nos módulos **Trabalho** e **Financeiro** (**Google Sheets + Google Apps Script Web App + Token de Segurança**).

> **Princípio Local-First:** seus dados continuam salvos instantaneamente no `localStorage` do aparelho (funciona offline e sem travar) e sincronizam com a planilha do Google Sheets em segundo plano via URL `/exec` + `SECRET_TOKEN`.

---

## 1. Estrutura da Planilha (6 Abas / Tabelas)

Você **não precisa criar as abas nem os cabeçalhos manualmente** — a função `setupDatabase()` do script abaixo cria, formata, congela e estiliza automaticamente todas as 6 abas abaixo na sua planilha:

| Aba | Finalidade | Colunas |
| :--- | :--- | :--- |
| **`SAUDE_Config`** | Perfil TMB, metas diárias e configuração de lembretes de água (garrafa 1L) | `chave`, `valor`, `atualizado_em` |
| **`SAUDE_Diario_Resumo`** | Resumo diário consolidado (água, passos e totais de calorias) | `data`, `agua_ml`, `passos`, `kcal_consumidas`, `kcal_queimadas`, `meta_kcal`, `meta_agua_ml`, `meta_passos` |
| **`SAUDE_Refeicoes`** | Todos os alimentos registrados por dia e refeição (`cafe`, `almoco`, `lanche`, `jantar`) | `data`, `refeicao`, `item_id`, `alimento`, `gramas`, `kcal`, `proteina_g`, `carbo_g`, `gordura_g` |
| **`SAUDE_Exercicios`** | Treinos manuais e sessões sincronizadas do Google Fit | `data`, `treino_id`, `modalidade`, `nome`, `duracao_min`, `kcal`, `distancia_km`, `origem`, `google_fit_id` |
| **`SAUDE_Peso`** | Histórico de pesagens e cálculo de IMC | `data`, `peso_kg`, `imc` |
| **`SAUDE_Plano_Alimentar`** | Plano da nutricionista (refeições, suplementos e orientações) | `secao`, `ordem`, `titulo`, `conteudo` |

### O que fica **fora** da planilha (por segurança)
- **Chave da API Gemini (`saude_gemini_cfg_v1`)** e **OAuth Client ID / Token do Google Fit (`saude_gfit_cfg_v1`)** permanecem apenas no seu dispositivo e **nunca** são gravados na planilha.

---

## 2. Passo a Passo para Criar a Planilha e o Banco de Dados

### Passo 1 — Criar a Planilha no Google Sheets
1. Acesse [sheets.new](https://sheets.new) logado na sua conta Google.
2. Renomeie a planilha no canto superior esquerdo para:
   ```text
   Controle Vida — Banco de Dados Saúde
   ```

### Passo 2 — Abrir o Google Apps Script
1. No menu superior da planilha, clique em **Extensões → Apps Script**.
2. Apague todo o conteúdo padrão do arquivo `Code.gs` (`function myFunction() {}`).
3. Cole integralmente o código da **Seção 3** abaixo.

### Passo 3 — Definir seu Token Secreto (`SECRET_TOKEN`)
1. Na linha `const SECRET_TOKEN = "TROQUE_POR_UM_TOKEN_FORTE_AQUI";`, substitua por uma senha aleatória longa (mínimo 16 caracteres, sem espaços — ex.: `cv_saude_9fK2mP7xQ4vL8nR3wT6y`).
2. **Guarde esse token** — você vai colá-lo no app junto com a URL do Web App.
3. Pressione `Ctrl + S` (ou clique no ícone de disquete) para salvar o projeto.

### Passo 4 — Criar as Abas Automaticamente (`setupDatabase`)
1. Na barra superior do editor Apps Script, no seletor de funções (ao lado de **Depurar**), selecione **`setupDatabase`**.
2. Clique em **▶ Executar**.
3. Na primeira execução, o Google pedirá autorização:
   - Clique em **Revisar permissões** → escolha sua conta Google.
   - Se aparecer *"O Google não verificou este app"*, clique em **Avançado → Acessar [nome do projeto] (não seguro)** → **Permitir** *(o aviso é normal porque o script é privado da sua própria conta)*.
4. Volte para a guia da planilha: as 6 abas (`SAUDE_Config`, `SAUDE_Diario_Resumo`, `SAUDE_Refeicoes`, `SAUDE_Exercicios`, `SAUDE_Peso`, `SAUDE_Plano_Alimentar`) já estarão criadas e formatadas!

### Passo 5 — Publicar como Web App (API)
1. No canto superior direito do editor Apps Script, clique em **Implantar → Nova implantação**.
2. Clique no ícone de engrenagem (⚙) ao lado de *Selecionar tipo* e escolha **App da Web**.
3. Preencha os campos exatamente assim:
   - **Descrição:** `API Banco de Dados Saúde v1`
   - **Executar como:** **Eu** *(seu e-mail Google)*
   - **Quem pode acessar:** **Qualquer pessoa** *(necessário para o PWA conseguir chamar via `fetch`; a proteção real é feita pelo `SECRET_TOKEN`)*
4. Clique em **Implantar**.
5. Copie a **URL do app da Web** gerada (termina em `/exec`).

### Passo 6 — Testar se está no ar
Cole a URL no navegador acrescentando `?token=SEU_TOKEN` no final:

```text
https://script.google.com/macros/s/SUA_ID_AQUI/exec?token=SEU_TOKEN
```

Se retornar um JSON parecido com este, seu banco de dados está **100% pronto**:

```json
{
  "status": "success",
  "version": 1,
  "serverTime": 1797288000000,
  "config": {},
  "diario": [],
  "refeicoes": [],
  "exercicios": [],
  "peso": [],
  "plano": []
}
```

---

## 3. Código Completo do Google Apps Script (`Code.gs`)

Copie todo o bloco abaixo e cole em **Extensões → Apps Script → `Code.gs`**:

```javascript
// ============================================================================
// CONTROLE VIDA — BANCO DE DADOS SAÚDE (Google Sheets + Apps Script Web App)
// ============================================================================

const SECRET_TOKEN = "TROQUE_POR_UM_TOKEN_FORTE_AQUI";

const SHEETS_SCHEMA = [
  {
    name: "SAUDE_Config",
    headers: ["chave", "valor", "atualizado_em"],
    widths: [220, 320, 180]
  },
  {
    name: "SAUDE_Diario_Resumo",
    headers: ["data", "agua_ml", "passos", "kcal_consumidas", "kcal_queimadas", "meta_kcal", "meta_agua_ml", "meta_passos"],
    widths: [115, 100, 100, 130, 130, 100, 115, 110]
  },
  {
    name: "SAUDE_Refeicoes",
    headers: ["data", "refeicao", "item_id", "alimento", "gramas", "kcal", "proteina_g", "carbo_g", "gordura_g"],
    widths: [115, 95, 135, 280, 90, 90, 100, 95, 100]
  },
  {
    name: "SAUDE_Exercicios",
    headers: ["data", "treino_id", "modalidade", "nome", "duracao_min", "kcal", "distancia_km", "origem", "google_fit_id"],
    widths: [115, 135, 115, 240, 105, 90, 110, 110, 180]
  },
  {
    name: "SAUDE_Peso",
    headers: ["data", "peso_kg", "imc"],
    widths: [120, 105, 95]
  },
  {
    name: "SAUDE_Plano_Alimentar",
    headers: ["secao", "ordem", "titulo", "conteudo"],
    widths: [115, 75, 220, 520]
  }
];

function setupDatabase() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  SHEETS_SCHEMA.forEach(function (cfg) {
    let sh = ss.getSheetByName(cfg.name);
    if (!sh) {
      sh = ss.insertSheet(cfg.name);
    }
    const headerRange = sh.getRange(1, 1, 1, cfg.headers.length);
    const existing = headerRange.getValues()[0];
    const needsHeader = cfg.headers.some(function (h, i) { return existing[i] !== h; });
    if (needsHeader) {
      headerRange.setValues([cfg.headers]);
    }
    headerRange
      .setFontWeight("bold")
      .setBackground("#122B22")
      .setFontColor("#FFFFFF")
      .setHorizontalAlignment("left");
    sh.setFrozenRows(1);
    cfg.widths.forEach(function (w, idx) {
      sh.setColumnWidth(idx + 1, w);
    });
  });

  // Remove a aba padrão vazia "Página1" / "Sheet1" se ainda existir e estiver vazia
  ["Página1", "Sheet1"].forEach(function (defaultName) {
    const def = ss.getSheetByName(defaultName);
    if (def && ss.getSheets().length > 1 && def.getLastRow() === 0) {
      ss.deleteSheet(def);
    }
  });

  return ss;
}

function isAuthorized(token) {
  if (!SECRET_TOKEN || SECRET_TOKEN === "TROQUE_POR_UM_TOKEN_FORTE_AQUI") return false;
  return String(token || "").trim() === String(SECRET_TOKEN).trim();
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// Proteção contra Formula Injection em planilhas
function sanitizeCellText(val) {
  const s = String(val == null ? "" : val);
  if (/^[=+\-@]/.test(s)) return "'" + s;
  return s;
}

function formatDateCell(val) {
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, Session.getScriptTimeZone() || "America/Sao_Paulo", "yyyy-MM-dd");
  }
  return String(val == null ? "" : val).trim();
}

function readSheetObjects(ss, sheetName) {
  const sh = ss.getSheetByName(sheetName);
  if (!sh) return [];
  const lastRow = sh.getLastRow();
  const lastCol = sh.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return [];
  const values = sh.getRange(1, 1, lastRow, lastCol).getValues();
  const headers = values[0].map(function (h) { return String(h).trim(); });
  const rows = [];
  for (let r = 1; r < values.length; r++) {
    const rowArr = values[r];
    const hasAny = rowArr.some(function (c) { return c !== "" && c !== null && c !== undefined; });
    if (!hasAny) continue;
    const obj = {};
    headers.forEach(function (h, c) {
      obj[h] = h === "data" ? formatDateCell(rowArr[c]) : rowArr[c];
    });
    rows.push(obj);
  }
  return rows;
}

function replaceTable(ss, sheetName, rows, formatFn) {
  const sh = ss.getSheetByName(sheetName);
  if (!sh) return;
  const cols = sh.getLastColumn();
  const prevRows = sh.getLastRow();
  if (prevRows > 1) {
    sh.getRange(2, 1, prevRows - 1, cols).clearContent();
  }
  if (rows.length > 0) {
    sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
    if (typeof formatFn === "function") {
      formatFn(sh, rows.length);
    }
  }
}

// ============================================================================
// LEITURA (GET) — Carrega todo o banco de dados de Saúde
// ============================================================================
function doGet(e) {
  try {
    const token = e && e.parameter ? e.parameter.token : "";
    if (!isAuthorized(token)) {
      return jsonOut({ status: "error", message: "Token inválido ou não autorizado." });
    }
    const ss = setupDatabase();

    // Converte SAUDE_Config (chave/valor) em objeto JSON
    const configRows = readSheetObjects(ss, "SAUDE_Config");
    const config = {};
    configRows.forEach(function (row) {
      if (!row.chave) return;
      const rawVal = row.valor;
      try {
        config[row.chave] = typeof rawVal === "string" && /^[\{\[]/.test(rawVal.trim())
          ? JSON.parse(rawVal)
          : rawVal;
      } catch (_) {
        config[row.chave] = rawVal;
      }
    });

    return jsonOut({
      status: "success",
      version: 1,
      serverTime: Date.now(),
      config: config,
      diario: readSheetObjects(ss, "SAUDE_Diario_Resumo"),
      refeicoes: readSheetObjects(ss, "SAUDE_Refeicoes"),
      exercicios: readSheetObjects(ss, "SAUDE_Exercicios"),
      peso: readSheetObjects(ss, "SAUDE_Peso"),
      plano: readSheetObjects(ss, "SAUDE_Plano_Alimentar")
    });
  } catch (err) {
    return jsonOut({ status: "error", message: String(err && err.message ? err.message : err) });
  }
}

// ============================================================================
// ESCRITA (POST) — Salva snapshot completo com LockService
// ============================================================================
function doPost(e) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    return jsonOut({ status: "error", message: "Outro salvamento está em andamento. Tente novamente." });
  }
  try {
    const raw = (e && e.postData && e.postData.contents) || "{}";
    if (raw.length > 500000) {
      return jsonOut({ status: "error", message: "Payload excede o limite de 500 KB." });
    }
    const body = JSON.parse(raw);
    if (!isAuthorized(body.token)) {
      return jsonOut({ status: "error", message: "Token inválido ou não autorizado." });
    }
    const ss = setupDatabase();
    const nowIso = new Date().toISOString();

    if (body.action === "sync_all") {
      // 1) SAUDE_Config
      const cfgObj = body.config && typeof body.config === "object" ? body.config : {};
      const cfgRows = Object.keys(cfgObj).map(function (k) {
        const v = cfgObj[k];
        const serialized = (v && typeof v === "object") ? JSON.stringify(v) : String(v == null ? "" : v);
        return [sanitizeCellText(k), sanitizeCellText(serialized), nowIso];
      });
      replaceTable(ss, "SAUDE_Config", cfgRows, function (sh, n) {
        sh.getRange(2, 1, n, 2).setNumberFormat("@");
      });

      // 2) SAUDE_Diario_Resumo
      const diarioRows = (Array.isArray(body.diario) ? body.diario : []).map(function (d) {
        return [
          String(d.data || ""),
          Number(d.agua_ml) || 0,
          Number(d.passos) || 0,
          Math.round(Number(d.kcal_consumidas) || 0),
          Math.round(Number(d.kcal_queimadas) || 0),
          Math.round(Number(d.meta_kcal) || 0),
          Math.round(Number(d.meta_agua_ml) || 0),
          Math.round(Number(d.meta_passos) || 0)
        ];
      });
      replaceTable(ss, "SAUDE_Diario_Resumo", diarioRows, function (sh, n) {
        sh.getRange(2, 1, n, 1).setNumberFormat("yyyy-mm-dd");
        sh.getRange(2, 2, n, 7).setNumberFormat("#,##0");
      });

      // 3) SAUDE_Refeicoes
      const refRows = (Array.isArray(body.refeicoes) ? body.refeicoes : []).map(function (r) {
        return [
          String(r.data || ""),
          sanitizeCellText(r.refeicao),
          sanitizeCellText(r.item_id),
          sanitizeCellText(r.alimento),
          Math.round(Number(r.gramas) || 0),
          Math.round(Number(r.kcal) || 0),
          Number(r.proteina_g) || 0,
          Number(r.carbo_g) || 0,
          Number(r.gordura_g) || 0
        ];
      });
      replaceTable(ss, "SAUDE_Refeicoes", refRows, function (sh, n) {
        sh.getRange(2, 1, n, 1).setNumberFormat("yyyy-mm-dd");
        sh.getRange(2, 3, n, 1).setNumberFormat("@");
        sh.getRange(2, 5, n, 2).setNumberFormat("0");
        sh.getRange(2, 7, n, 3).setNumberFormat("0.0");
      });

      // 4) SAUDE_Exercicios
      const exRows = (Array.isArray(body.exercicios) ? body.exercicios : []).map(function (w) {
        return [
          String(w.data || ""),
          sanitizeCellText(w.treino_id),
          sanitizeCellText(w.modalidade),
          sanitizeCellText(w.nome),
          Math.round(Number(w.duracao_min) || 0),
          Math.round(Number(w.kcal) || 0),
          Number(w.distancia_km) || 0,
          sanitizeCellText(w.origem || "Manual"),
          sanitizeCellText(w.google_fit_id || "")
        ];
      });
      replaceTable(ss, "SAUDE_Exercicios", exRows, function (sh, n) {
        sh.getRange(2, 1, n, 1).setNumberFormat("yyyy-mm-dd");
        sh.getRange(2, 2, n, 1).setNumberFormat("@");
        sh.getRange(2, 5, n, 2).setNumberFormat("0");
        sh.getRange(2, 7, n, 1).setNumberFormat("0.0");
        sh.getRange(2, 9, n, 1).setNumberFormat("@");
      });

      // 5) SAUDE_Peso
      const pesoRows = (Array.isArray(body.peso) ? body.peso : []).map(function (p) {
        return [
          String(p.data || ""),
          Number(p.peso_kg) || 0,
          Number(p.imc) || 0
        ];
      });
      replaceTable(ss, "SAUDE_Peso", pesoRows, function (sh, n) {
        sh.getRange(2, 1, n, 1).setNumberFormat("yyyy-mm-dd");
        sh.getRange(2, 2, n, 2).setNumberFormat("0.0");
      });

      // 6) SAUDE_Plano_Alimentar
      const planoRows = (Array.isArray(body.plano) ? body.plano : []).map(function (pl, idx) {
        return [
          sanitizeCellText(pl.secao),
          Number(pl.ordem) || (idx + 1),
          sanitizeCellText(pl.titulo),
          sanitizeCellText(pl.conteudo)
        ];
      });
      replaceTable(ss, "SAUDE_Plano_Alimentar", planoRows, function (sh, n) {
        sh.getRange(2, 2, n, 1).setNumberFormat("0");
      });
    }

    return jsonOut({ status: "success", serverTime: Date.now() });
  } catch (err) {
    return jsonOut({ status: "error", message: String(err && err.message ? err.message : err) });
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}
```

---

## 4. Contrato JSON de Sincronização (Referência para o App)

### Leitura (`GET`)
```http
GET https://script.google.com/macros/s/<ID>/exec?token=<SECRET_TOKEN>
```

### Escrita (`POST`, `Content-Type: text/plain;charset=utf-8` para evitar preflight CORS)
```json
{
  "action": "sync_all",
  "token": "<SECRET_TOKEN>",
  "config": {
    "profile": { "sex": "male", "age": 28, "weight": 74, "height": 175, "activity": 1.375, "goal": "maintain" },
    "targets": { "kcal": 2100, "protein": 145, "carbs": 220, "fat": 65, "water": 3000, "steps": 8000 },
    "waterReminder": { "enabled": true, "start": "08:00", "end": "22:00", "bottleMl": 1000, "refills": 3, "mode": "half" }
  },
  "diario": [
    { "data": "2026-12-14", "agua_ml": 2000, "passos": 7450, "kcal_consumidas": 1820, "kcal_queimadas": 420, "meta_kcal": 2100, "meta_agua_ml": 3000, "meta_passos": 8000 }
  ],
  "refeicoes": [
    { "data": "2026-12-14", "refeicao": "cafe", "item_id": "s1", "alimento": "Ovo mexido (2 unid)", "gramas": 100, "kcal": 154, "proteina_g": 11.2, "carbo_g": 1.4, "gordura_g": 11.5 }
  ],
  "exercicios": [
    { "data": "2026-12-14", "treino_id": "ex_1", "modalidade": "corrida", "nome": "Corrida 5 km", "duracao_min": 30, "kcal": 420, "distancia_km": 5.0, "origem": "Google Fit", "google_fit_id": "sess_abc123" }
  ],
  "peso": [
    { "data": "2026-12-14", "peso_kg": 74.0, "imc": 24.2 }
  ],
  "plano": [
    { "secao": "refeicao", "ordem": 1, "titulo": "Café 07:30", "conteudo": "2 ovos mexidos, 1 pão francês, café sem açúcar" }
  ]
}
```

---

## 5. Dicas de Manutenção e Solução de Problemas

- **Editou o `Code.gs` depois de publicar?** Sempre vá em **Implantar → Gerenciar implantações → ícone de lápis (Editar) → Versão: Nova versão → Implantar**. Sem criar uma nova versão, a URL `/exec` continua executando o código antigo.
- **Erro `Token inválido ou não autorizado`:** confira se o `SECRET_TOKEN` no `Code.gs` é idêntico ao informado no app e se não sobrou espaço no início/fim.
- **Erro de permissão / página de login HTML em vez de JSON:** verifique se em **Quem pode acessar** está marcado **Qualquer pessoa** e se você copiou a URL de **App da Web** (`/exec`), e não a URL de teste (`/dev`).
- **Próximo passo no app:** assim que sua planilha e URL `/exec` estiverem prontas, basta me avisar que eu ativo o modal **Conectar Sheets** no botão do topo da aba **Saúde** (igual ao de Trabalho e Financeiro) para sincronizar automaticamente!
