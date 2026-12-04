  // ── 工具規則（settings.tool_policy）─────────────────────────
  var TP = null; // {policy, default_rule, tools, servers}
  var TP_ORDER = [];
  var TP_ROLE_LABEL = { '': '自動', search: '搜尋', fetch: '讀取網頁', code: '執行程式', docs: '文件', other: '其他' };
  function tpRoleSelect(key, value, autoRole) {
    return '<select class="form-input" data-tp-role="' + escapeHtml(key) + '" title="分類">' + ['', 'search', 'fetch', 'code', 'docs', 'other'].map(function(r) {
      var label = r ? TP_ROLE_LABEL[r] : '自動' + (autoRole ? '（' + (TP_ROLE_LABEL[autoRole] || '其他') + '）' : '');
      return '<option value="' + r + '"' + ((value || '') === r ? ' selected' : '') + '>' + escapeHtml(label) + '</option>';
    }).join('') + '</select>';
  }
  function renderToolRules() {
    var box = document.getElementById('tp-tools');
    if (!box || !TP) return;
    var ov = (TP.policy && TP.policy.role_overrides) || {};
    var byName = {};
    (TP.tools || []).forEach(function(t) { byName[t.name] = t; });
    var servers = (TP.servers || []).map(function(sv) {
      return '<div class="tp-row"><div class="tp-row-main"><b>MCP 伺服器：' + escapeHtml(sv.name) + '</b><small>套用到這個伺服器的全部工具</small></div>' + tpRoleSelect(sv.id, ov[sv.id] || '', '') + '</div>';
    }).join('');
    var rows = TP_ORDER.filter(function(n) { return byName[n]; }).map(function(n, i, arr) {
      var t = byName[n];
      return '<div class="tp-row" data-tp-row="' + escapeHtml(n) + '"><div class="tp-row-main">' + escapeHtml(n) + '<small>' + escapeHtml((t.server_name ? t.server_name + '・' : '') + (t.description || '')) + '</small></div>' +
        tpRoleSelect(n, ov[n] || '', t.auto_role === 'other' ? '' : t.auto_role) +
        '<button type="button" class="topbar-action-btn" data-tp-move="' + escapeHtml(n) + '" data-dir="-1" title="提高優先"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
        '<button type="button" class="topbar-action-btn" data-tp-move="' + escapeHtml(n) + '" data-dir="1" title="降低優先"' + (i === arr.length - 1 ? ' disabled' : '') + '>↓</button></div>';
    }).join('');
    box.innerHTML = servers + (rows || '<p class="settings-hint">目前沒有可用的工具（文件工具、網路搜尋或 MCP 都未開啟）。</p>');
  }
  async function loadToolRulesPane() {
    if (!document.getElementById('tp-tools')) return;
    var save = document.getElementById('tp-save-btn'); if (save) save.disabled = !serverMode();
    if (!serverMode()) { p5Status('tp-status', '需要伺服器儲存（DATABASE_URL）才能設定工具規則。', true); return; }
    try {
      TP = await storeFetch('GET', '/api/tool-policy');
      var p = TP.policy || {};
      var set = function(id, v) { var el = document.getElementById(id); if (el) el.value = v; };
      set('tp-mode', p.mode || 'auto');
      set('tp-max-rounds', p.max_rounds || 8);
      var par = document.getElementById('tp-parallel'); if (par) par.checked = p.parallel !== false;
      set('tp-rule', p.rule_text || TP.default_rule || '');
      var ruleEl = document.getElementById('tp-rule');
      if (ruleEl) ruleEl.placeholder = TP.default_rule ? '' : '目前的工具組合不需要額外規則；可自行輸入，例如「抓網頁優先用 X」。';
      var pri = Array.isArray(p.priority) ? p.priority : [];
      var names = (TP.tools || []).map(function(t) { return t.name; });
      TP_ORDER = pri.filter(function(n) { return names.indexOf(n) >= 0; }).concat(names.filter(function(n) { return pri.indexOf(n) < 0; }));
      renderToolRules();
      p5Status('tp-status', '', false);
    } catch(e) { p5Status('tp-status', '讀取失敗：' + (e.message || ''), true); }
  }
  async function saveToolRules() {
    if (!TP) return;
    var get = function(id) { var el = document.getElementById(id); return el ? el.value : ''; };
    var ov = {};
    document.querySelectorAll('#tp-tools [data-tp-role]').forEach(function(s) { if (s.value) ov[s.getAttribute('data-tp-role')] = s.value; });
    var rule = get('tp-rule');
    var body = {
      mode: get('tp-mode') || 'auto',
      max_rounds: Math.min(20, Math.max(1, Math.floor(Number(get('tp-max-rounds')) || 8))),
      parallel: !!(document.getElementById('tp-parallel') || {}).checked,
      // 與預設規則相同就存空字串：之後會隨可用工具自動更新
      rule_text: rule.trim() === String(TP.default_rule || '').trim() ? '' : rule,
      role_overrides: ov,
      priority: TP_ORDER.slice(0, 100)
    };
    try {
      TP = await storeFetch('PUT', '/api/tool-policy', body);
      var set = function(id, v) { var el = document.getElementById(id); if (el) el.value = v; };
      set('tp-rule', TP.policy.rule_text || TP.default_rule || '');
      renderToolRules();
      p5Status('tp-status', '已儲存工具規則。', false);
    } catch(e) { p5Status('tp-status', '儲存失敗：' + (e.message || ''), true); }
  }
  function initToolRulesUI() {
    var box = document.getElementById('tp-tools');
    if (box && !box._bound) {
      box._bound = true;
      box.addEventListener('click', function(ev) {
        var b = ev.target.closest && ev.target.closest('[data-tp-move]');
        if (!b) return;
        var n = b.getAttribute('data-tp-move'), d = Number(b.getAttribute('data-dir')) || 0;
        var i = TP_ORDER.indexOf(n), j = i + d;
        if (i < 0 || j < 0 || j >= TP_ORDER.length) return;
        TP_ORDER[i] = TP_ORDER[j]; TP_ORDER[j] = n;
        // 保留畫面上尚未儲存的分類選擇
        if (TP && TP.policy) {
          var ov = {};
          document.querySelectorAll('#tp-tools [data-tp-role]').forEach(function(s) { if (s.value) ov[s.getAttribute('data-tp-role')] = s.value; });
          TP.policy.role_overrides = ov;
        }
        renderToolRules();
      });
    }
    var reset = document.getElementById('tp-rule-reset');
    if (reset) reset.addEventListener('click', function() { var el = document.getElementById('tp-rule'); if (el && TP) el.value = TP.default_rule || ''; p5Status('tp-status', '已填入預設規則，按「儲存工具規則」生效。', false); });
    var save = document.getElementById('tp-save-btn');
    if (save) save.addEventListener('click', saveToolRules);
  }
  async function loadEmbeddingPane() {
    var card = document.getElementById('embed-card');
    if (!card) return;
    card.style.display = serverMode() ? '' : 'none';
    if (!serverMode()) return;
    var sel = document.getElementById('embed-provider');
    var st;
    try { st = (await storeFetch('GET', '/api/embeddings/status')).status; }
    catch(e) { p5Status('embed-status', '讀取失敗：' + (e.message || ''), true); return; }
    // 每個供應商（環境變數與面板）只列它的嵌入模型；聊天模型不出現在這裡。也可以自由輸入。
    var opts = (Array.isArray(st.options) ? st.options : []).map(function(o) {
      return { id: o.provider.id, name: o.provider.name + (o.provider.readonly ? '（環境變數）' : ''), models: o.models || [] };
    });
    sel.innerHTML = '<option value="">不使用（只用關鍵字）</option>' + opts.map(function(p) {
      return '<option value="' + escapeHtml(p.id) + '"' + (st.provider_id === p.id ? ' selected' : '') + '>' + escapeHtml(p.name) + '</option>';
    }).join('');
    var fillEmbedModels = function(fillFirst) {
      var o = null;
      for (var i = 0; i < opts.length; i++) if (opts[i].id === sel.value) o = opts[i];
      var dl = document.getElementById('embed-model-list');
      if (dl) dl.innerHTML = (o ? o.models : []).map(function(m) { return '<option value="' + escapeHtml(m) + '"></option>'; }).join('');
      var input = document.getElementById('embed-model');
      if (fillFirst && input && o && o.models.length && o.models.indexOf(input.value) < 0) input.value = o.models[0];
    };
    sel.onchange = function() { fillEmbedModels(true); };
    document.getElementById('embed-model').value = st.model || '';
    fillEmbedModels(false);
    document.getElementById('embed-run-btn').disabled = !st.configured || !st.pending;
    p5Status('embed-status', embedStatusText(st), !st.vector_available);
  }
  async function saveEmbeddingConfig() {
    var pid = document.getElementById('embed-provider').value;
    var model = document.getElementById('embed-model').value.trim();
    if (pid && !model) return p5Status('embed-status', '請輸入嵌入模型名稱，例如 text-embedding-3-small', true);
    p5Status('embed-status', pid ? '測試嵌入模型…' : '關閉中…');
    try {
      var r = await storeFetch('PUT', '/api/embeddings/config', { provider_id: pid || null, model: model });
      p5Status('embed-status', embedStatusText(r.status));
      if (r.config && r.status.pending) runEmbeddingBackfill(false);
      else loadEmbeddingPane();
    } catch(e) { p5Status('embed-status', '設定失敗：' + (e.message || ''), true); }
  }
  // 前端迴圈：每次請求伺服器最多處理約 40 秒，直到沒有待處理段落
  async function runEmbeddingBackfill(silent) {
    if (embedRunning || !serverMode()) return;
    embedRunning = true;
    try {
      for (var round = 0; round < 500; round++) {
        var r = await storeFetch('POST', '/api/embeddings/backfill', {});
        if (!silent) p5Status('embed-status', '建立索引中… 剩 ' + r.remaining + ' / ' + r.total + ' 段');
        if (!r.remaining || !r.done) break;
      }
      if (!silent) loadEmbeddingPane();
    } catch(e) {
      if (!silent) p5Status('embed-status', '建立索引失敗：' + (e.message || ''), true);
    } finally { embedRunning = false; }
  }
  async function maybeBackfillEmbeddings() {
    if (!serverMode()) return;
    try {
      var st = (await storeFetch('GET', '/api/embeddings/status')).status;
      if (st.configured && st.pending) runEmbeddingBackfill(true);
    } catch(e) { reportError('embeddingsStatus', e); }
  }

  async function loadKeyStatus() {
    var card = document.getElementById('keys-card');
    if (!card) return;
    card.style.display = serverMode() ? '' : 'none';
    if (!serverMode()) return;
    try {
      var k = (await storeFetch('GET', '/api/admin/keys')).keys;
      var parts = Object.keys(k.versions).map(function(v) { return v + '：' + k.versions[v] + ' 個'; });
      var text = '目前金鑰版本 ' + k.current + '。' + (parts.length ? '已加密的 Key：' + parts.join('、') + '。' : '尚無已儲存的 Key。');
      if (k.unreadable.length) text += ' 無法解密的版本：' + k.unreadable.join('、') + '（請設定 ENCRYPTION_KEY_PREVIOUS）。';
      else if (k.outdated) text += ' 有 ' + k.outdated + ' 個 Key 使用舊金鑰，可重新加密。';
      p5Status('keys-status', text, !!k.unreadable.length);
      document.getElementById('rekey-btn').style.display = k.outdated && !k.unreadable.length ? '' : 'none';
    } catch(e) { p5Status('keys-status', '讀取失敗：' + (e.message || ''), true); }
  }
  async function rekeyNow() {
    try {
      var r = await storeFetch('POST', '/api/admin/rekey', {});
      p5Status('keys-status', '已重新加密 ' + r.rekeyed + ' 個 Key' + (r.failed.length ? '，' + r.failed.length + ' 個失敗' : '') + '。', !!r.failed.length);
      setTimeout(loadKeyStatus, 1200);
    } catch(e) { p5Status('keys-status', '重新加密失敗：' + (e.message || ''), true); }
  }

  var BACKUP_BATCH_BYTES = 3000000;
  async function downloadServerBackup() {
    var btn = document.getElementById('backup-download-btn');
    btn.disabled = true;
    try {
      var meta = await storeFetch('GET', '/api/backup');
      var out = { format: meta.format, version: meta.version, exported_at: new Date().toISOString(), tables: {} };
      for (var i = 0; i < meta.tables.length; i++) {
        var table = meta.tables[i];
        out.tables[table] = [];
        var cursor = '';
        do {
          p5Status('backup-status', '匯出 ' + table + '…（' + out.tables[table].length + ' 列）');
          var page = await storeFetch('GET', '/api/backup?table=' + encodeURIComponent(table) + '&cursor=' + encodeURIComponent(cursor || ''));
          Array.prototype.push.apply(out.tables[table], page.rows || []);
          cursor = page.next_cursor;
        } while (cursor);
      }
      var blob = new Blob([JSON.stringify(out)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'personal-ai-backup-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a);
      a.click();
      setTimeout(function() { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      var total = 0;
      Object.keys(out.tables).forEach(function(t) { total += out.tables[t].length; });
      p5Status('backup-status', '備份完成：' + total + ' 列。API Key 不含在備份中，還原後需重新輸入。');
    } catch(e) { p5Status('backup-status', '匯出失敗：' + (e.message || ''), true); }
    finally { btn.disabled = false; }
  }
  async function restoreServerBackup(file) {
    if (!file) return;
    var data;
    try { data = JSON.parse(await file.text()); } catch(e) { return p5Status('backup-status', '檔案不是有效的 JSON', true); }
    if (!data || data.format !== 'personal-ai-backup' || !data.tables) return p5Status('backup-status', '這不是 Personal AI 的備份檔', true);
    if (!confirm('從備份還原？相同 id 的資料會被備份內容覆寫，其他資料保留。')) return;
    try {
      var meta = await storeFetch('GET', '/api/backup');
      var count = 0;
      for (var i = 0; i < meta.tables.length; i++) {
        var table = meta.tables[i];
        var rows = data.tables[table] || [];
        var batch = [], bytes = 0;
        var flush = async function() {
          if (!batch.length) return;
          var r = await storeFetch('POST', '/api/backup/restore', { table: table, rows: batch });
          count += r.restored || 0;
          batch = []; bytes = 0;
          p5Status('backup-status', '還原 ' + table + '…（共 ' + count + ' 列）');
        };
        for (var j = 0; j < rows.length; j++) {
          var size = JSON.stringify(rows[j]).length * 3;
          if (batch.length && (bytes + size > BACKUP_BATCH_BYTES || batch.length >= 500)) await flush();
          batch.push(rows[j]); bytes += size;
        }
        await flush();
      }
      p5Status('backup-status', '還原完成：' + count + ' 列。重新整理頁面以載入。');
      maybeBackfillEmbeddings();
    } catch(e) { p5Status('backup-status', '還原失敗：' + (e.message || ''), true); }
  }

  var TONES = {
    auto: '',
    direct: 'Responde de forma directa y sin rodeos.',
    technical: 'Prioriza precisión técnica, nombres de APIs y código.',
    concise: 'Responde en el mínimo de palabras útil.'
  };
