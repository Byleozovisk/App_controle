(function () {
  "use strict";

  var KNOWN_KEYS = [
    "controle-vida-theme",
    "controle-vida-tab",
    "controle-vida-sidebar-collapsed",
    "controle-vida-home-widgets-v1",
    "metas-eficiencia-v2",
    "leads-eficiencia-v3",
    "agendamentos-v1",
    "premio-rv-v1",
    "sheets-sync-cfg-v1",
    "metas-pessoais-v1",
    "notas-drive-sync-cfg-v1",
    "notas-drive-images-v1",
    "notas-diarias-v1",
    "notas-pastas-v1",
    "financeiro_previsao_v2",
    "financeiro_sheets_url",
    "financeiro_last_sync",
    "fin_sheets_url",
    "fin_sheets_token",
    "fin_sheets_last_sync",
    "fin_open_finance_v1",
    "fin_open_finance_cfg_v1",
    "controle_vida_financeiro_v1",
    "app_do_breno_v1",
    "saude_controle_v1",
    "saude_gemini_cfg_v1",
    "saude_gfit_cfg_v1",
    "saude_ghealth_cfg_v1",
    "saude_sheets_url",
    "saude_sheets_token",
    "saude_sheets_last_sync",
    "segue_a_nutri_v2"
  ];

  var SECRET_KEYS = [
    "sheets-sync-cfg-v1",
    "notas-drive-sync-cfg-v1",
    "financeiro_sheets_url",
    "fin_sheets_url",
    "fin_sheets_token",
    "fin_open_finance_cfg_v1",
    "saude_gemini_cfg_v1",
    "saude_gfit_cfg_v1",
    "saude_ghealth_cfg_v1",
    "saude_sheets_url",
    "saude_sheets_token"
  ];

  function collectAllData(includeSecrets) {
    var data = {};
    var secretMap = {};
    SECRET_KEYS.forEach(function (k) { secretMap[k] = true; });
    var knownMap = {};
    KNOWN_KEYS.forEach(function (k) { knownMap[k] = true; });
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k || !knownMap[k]) continue;
        if (!includeSecrets && secretMap[k]) continue;
        data[k] = localStorage.getItem(k);
      }
    } catch (e) {
      KNOWN_KEYS.forEach(function (k) {
        if (!includeSecrets && secretMap[k]) return;
        try {
          var v = localStorage.getItem(k);
          if (v !== null) data[k] = v;
        } catch (err) {}
      });
    }
    return data;
  }

  function exportJson(includeSecrets) {
    var payload = {
      app: "Controle Vida",
      version: 1,
      includesSecrets: !!includeSecrets,
      exportedAt: new Date().toISOString(),
      storage: collectAllData(!!includeSecrets)
    };
    var blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    var date = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = "controle-vida-backup-" + date + ".json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    return Object.keys(payload.storage).length;
  }

  function importJsonText(text) {
    var parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || !parsed.storage || typeof parsed.storage !== "object") {
      throw new Error("Arquivo de backup inválido.");
    }
    var allowed = {};
    KNOWN_KEYS.forEach(function (k) { allowed[k] = true; });
    var count = 0;
    Object.keys(parsed.storage).forEach(function (k) {
      if (!allowed[k]) return;
      var val = parsed.storage[k];
      if (typeof val === "string") {
        localStorage.setItem(k, val);
        count++;
      }
    });
    return count;
  }

  window.CVBackup = {
    KNOWN_KEYS: KNOWN_KEYS,
    collect: collectAllData,
    exportJson: exportJson,
    importJsonText: importJsonText
  };
})();
