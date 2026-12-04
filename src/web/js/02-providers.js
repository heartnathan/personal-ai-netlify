  // ── 供應商面板：上方列出全部供應商（卡片），點選後在下方編輯連線與管理模型 ─────────────
  // provEditingId：'' ＝沒有打開編輯；'__new' ＝新增中；其他＝編輯中的供應商 id
  var provEditingId = '';
  // 模型管理器狀態：chat／embed 為已加入的模型 {model_id, display_name, enabled, caps}；available 為「抓取模型」結果
  var MM = { pid: '', chat: [], embed: [], available: [], checked: {}, fetched: false };
  var CAP_LABEL = { vision: '👁 視覺', tools: '🛠 工具', reasoning: '🧠 推理' };
  var CAP_SRC = { meta: '供應商資料', heuristic: '名稱推測', probe: '已測試', manual: '手動' };
  function providerFormValues() {
    var get = function(id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; };
    var clr = document.getElementById('provider-clear-key');
    return { name: get('provider-name'), baseUrl: get('provider-base'), apiKey: get('provider-key'), clearKey: !!(clr && clr.checked) };
  }
  function setProviderStatus(text, bad) {
    var el = document.getElementById('provider-status');
    if (!el) return;
    el.textContent = text || '';
    el.style.color = bad ? 'var(--red)' : 'var(--green)';
  }
  function editingProviderId() {
    return provEditingId && provEditingId !== '__new' ? provEditingId : '';
  }
  function serverProviderRaw(id) {
    for (var i = 0; i < SERVER_PROVIDERS.length; i++) if (SERVER_PROVIDERS[i].id === id) return SERVER_PROVIDERS[i];
    return null;
  }
  function providerHost(url) { try { return new URL(url).host; } catch(e) { return String(url || ''); } }
  function renderProviderList() {
    var box = document.getElementById('provider-list');
    if (!box) return;
    var list = readProviders();
    if (!list.length) { box.innerHTML = '<p class="settings-hint" style="margin:4px 0">尚未新增任何供應商。按「＋ 新增供應商」開始。</p>'; return; }
    var dbCount = list.filter(function(p) { return !p.readonly; }).length;
    var dbIdx = 0;
    box.innerHTML = list.map(function(p) {
      var raw = serverMode() ? serverProviderRaw(p.id) : null;
      var enabled = !raw || raw.enabled !== false;
      var nChat = serverMode() ? ((raw && raw.models) || []).length : (p.models && p.models.length ? p.models.length : (p.model ? 1 : 0));
      var nEmbed = serverMode() ? ((raw && raw.embed_models) || []).length : 0;
      var key = p.readonly ? (p.hasKey ? 'Key：環境變數' : '無 Key') : serverMode() ? (p.hasKey ? 'Key ' + (p.keyHint || '已設定') : '無 Key') : (p.apiKey ? 'Key 已設定' : '無 Key');
      var tags = (p.readonly ? '<span class="prov-tag">環境變數</span>' : '') + (serverMode() && p.id === selectedProviderId ? '<span class="prov-tag">使用中</span>' : '');
      var actions = '';
      if (!p.readonly && serverMode()) {
        var i = dbIdx++;
        actions = '<label class="settings-hint" title="停用後不會出現在模型選單" style="display:flex;align-items:center;gap:4px;margin:0"><input type="checkbox" data-prov-toggle="' + escapeHtml(p.id) + '"' + (enabled ? ' checked' : '') + '>啟用</label>' +
          '<button type="button" class="topbar-action-btn" data-prov-move="' + escapeHtml(p.id) + '" data-dir="-1" title="往前移"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
          '<button type="button" class="topbar-action-btn" data-prov-move="' + escapeHtml(p.id) + '" data-dir="1" title="往後移"' + (i === dbCount - 1 ? ' disabled' : '') + '>↓</button>';
      }
      return '<div class="prov-card' + (p.id === provEditingId ? ' active' : '') + (enabled ? '' : ' off') + '" role="listitem" data-provider-id="' + escapeHtml(p.id) + '" tabindex="0">' +
        '<div class="prov-card-main"><div class="prov-card-name">' + escapeHtml(p.name || providerHost(p.baseUrl)) + ' ' + tags + '</div>' +
        '<div class="prov-card-sub">' + escapeHtml(providerHost(p.baseUrl)) + '　·　' + escapeHtml(key) + '　·　' + nChat + ' 個聊天模型' + (nEmbed ? '、' + nEmbed + ' 個嵌入模型' : '') + '</div></div>' +
        '<div class="prov-card-actions">' + actions + '</div></div>';
    }).join('');
  }
  function capsOf(m) { return m && m.caps ? m.caps : { vision: false, tools: true, reasoning: true, effort: '', source: 'heuristic' }; }
  function mmLoadFrom(p, keepAvailable) {
    if (!keepAvailable) {
      MM.available = []; MM.checked = {}; MM.fetched = false;
      var av = document.getElementById('mm-available'); if (av) av.hidden = true;
    }
    MM.pid = p ? p.id : '';
    if (!p) { MM.chat = []; MM.embed = []; return; }
    if (serverMode()) {
      var raw = serverProviderRaw(p.id) || {};
      MM.chat = (raw.models || []).map(function(m) { return { model_id: m.model_id, display_name: m.display_name || '', enabled: m.enabled !== false, caps: m.caps || null }; });
      MM.embed = (raw.embed_models || []).map(function(m) { return { model_id: m.model_id, display_name: m.display_name || '', enabled: m.enabled !== false }; });
    } else {
      var ids = p.models && p.models.length ? p.models : (p.model ? [p.model] : []);
      MM.chat = ids.map(function(id) { return { model_id: id, display_name: '', enabled: true }; });
      MM.embed = [];
    }
  }
  function loadProviderForm(id) {
    var p = id && id !== '__new' ? providerById(id) : null;
    var detail = document.getElementById('provider-detail');
    if (detail) detail.hidden = !id;
    var set = function(elId, value) { var el = document.getElementById(elId); if (el) el.value = value || ''; };
    set('provider-name', p ? p.name : '');
    set('provider-base', p ? p.baseUrl : '');
    set('provider-key', serverMode() ? '' : (p ? p.apiKey : ''));
    var ro = !!(p && p.readonly);
    ['provider-name', 'provider-base', 'provider-key'].forEach(function(elId) { var el = document.getElementById(elId); if (el) el.readOnly = ro; });
    ['provider-save-btn', 'provider-delete-btn', 'mm-manual-add', 'mm-manual-id', 'mm-add-selected', 'mm-add-selected-embed'].forEach(function(elId) { var el = document.getElementById(elId); if (el) el.disabled = ro; });
    var del = document.getElementById('provider-delete-btn'); if (del) del.hidden = !p;
    ['provider-up-btn', 'provider-down-btn'].forEach(function(elId) { var el = document.getElementById(elId); if (el) el.hidden = !p || ro || !serverMode(); });
    var note = document.getElementById('provider-env-note');
    if (note) { note.style.display = ro ? '' : 'none'; note.textContent = ro ? (p.note || '由環境變數管理') + '：要修改連線或模型清單請到部署平台的 PROVIDER_N_* 環境變數，Key 不會傳到瀏覽器；模型能力（👁／🛠／🧠）仍可在下方調整。' : ''; }
    var keyEl = document.getElementById('provider-key');
    if (keyEl) keyEl.placeholder = ro ? (p.hasKey ? '由環境變數提供' : '未設定 Key') : serverMode() && p ? (p.hasKey ? ('已加密保存（' + p.keyHint + '），留空表示不變') : '未設定 Key（可留空）') : 'sk-…（自建模型可留空）';
    var clr = document.getElementById('provider-clear-key');
    if (clr) { clr.checked = false; clr.disabled = ro || !(serverMode() && p && p.hasKey); }
    var title = document.getElementById('provider-detail-title');
    if (title) title.textContent = p ? (p.name || p.baseUrl) : '新增供應商';
    var embedOpt = document.querySelector('#mm-manual-kind option[value="embed"]'); if (embedOpt) embedOpt.disabled = !serverMode();
    mmLoadFrom(p);
    renderModelManager();
    setProviderStatus(ro ? ('由環境變數管理：' + (p.name || p.baseUrl)) : p ? ('編輯中：' + (p.name || p.baseUrl)) : (id ? '新增供應商：填好連線資料、加入模型後按「儲存」' : ''), false);
    var errEl = document.getElementById('provider-env-errors');
    if (errEl) {
      errEl.style.display = ENV_PROVIDER_ERRORS.length ? '' : 'none';
      errEl.textContent = ENV_PROVIDER_ERRORS.length ? '環境變數供應商設定有誤（已略過）：' + ENV_PROVIDER_ERRORS.map(function(e) { return e.error; }).join('；') : '';
    }
  }
  function openProvider(id) {
    provEditingId = id || '';
    renderProviderList();
    loadProviderForm(provEditingId);
    var d = document.getElementById('provider-detail');
    if (d && provEditingId && d.scrollIntoView) { try { d.scrollIntoView({ block: 'nearest' }); } catch(e) {} }
  }
  // 舊名稱保留：其他程式（loadServerProviders 等）在資料更新後呼叫
  function refreshProviderSelect() {
    var list = readProviders();
    if (provEditingId && provEditingId !== '__new' && !list.some(function(p) { return p.id === provEditingId; })) provEditingId = '';
    renderProviderList();
    var id = editingProviderId();
    if (id && MM.pid === id) {
      // 同一個供應商的資料更新（例如加入模型、改能力）：只更新模型清單，保留表單輸入與抓取結果
      mmLoadFrom(providerById(id), true);
      renderModelManager();
      return;
    }
    loadProviderForm(provEditingId);
  }
  // 供應商排序：只調整資料庫中的供應商（環境變數供應商唯讀），把 sort_order 依新順序重寫
  async function moveProvider(delta, pid) {
    var id = pid || editingProviderId();
    if (!serverMode() || !id) return;
    var db = SERVER_PROVIDERS.filter(function(p) { return !p.readonly && p.source !== 'env'; });
    var i = -1;
    for (var k = 0; k < db.length; k++) if (db[k].id === id) i = k;
    if (i < 0) { setProviderStatus('環境變數供應商無法排序', true); return; }
    var j = i + delta;
    if (j < 0 || j >= db.length) return;
    var tmp = db[i]; db[i] = db[j]; db[j] = tmp;
    try {
      for (var n = 0; n < db.length; n++) {
        if (db[n].sort_order !== n) await storeFetch('PATCH', '/api/providers/' + encodeURIComponent(db[n].id), { sort_order: n });
      }
      await loadServerProviders();
      setProviderStatus('已調整順序', false);
    } catch (e) { setProviderStatus(e.message || '排序失敗', true); }
  }
  async function toggleProviderEnabled(id, on) {
    try {
      await storeFetch('PATCH', '/api/providers/' + encodeURIComponent(id), { enabled: !!on });
      await loadServerProviders();
      setProviderStatus(on ? '已啟用' : '已停用（不會出現在模型選單）', false);
    } catch(e) { setProviderStatus(e.message || '儲存失敗', true); renderProviderList(); }
  }
  function mmModelsBody() {
    var pack = function(list) { return list.map(function(m) { return { model_id: m.model_id, display_name: m.display_name || null, enabled: m.enabled !== false }; }); };
    return { models: pack(MM.chat), embed_models: pack(MM.embed) };
  }
  // 已存在的資料庫供應商：模型變更立即寫回；新增中：等按「儲存」一起送出
  async function mmPersist(msg) {
    renderModelManager();
    var id = editingProviderId();
    var p = id ? providerById(id) : null;
    if (!p || p.readonly) { if (!p) setProviderStatus('記得按「儲存」建立供應商。', false); return; }
    if (!serverMode()) {
      var list = readProviders();
      for (var i = 0; i < list.length; i++) if (list[i].id === id) { list[i].models = MM.chat.map(function(m) { return m.model_id; }); list[i].model = list[i].models[0] || ''; ensureModel(list[i].model); }
      writeProviders(list);
      renderProviderList();
      setProviderStatus(msg || '已更新模型清單', false);
      return;
    }
    try {
      await storeFetch('PUT', '/api/providers/' + encodeURIComponent(id) + '/models', mmModelsBody());
      await loadServerProviders();
      setProviderStatus(msg || '已更新模型清單', false);
    } catch(e) { setProviderStatus(e.message || '儲存模型失敗', true); }
  }
  function capBadges(m, kindChat, editable) {
    if (!kindChat || !serverMode()) return '';
    var c = capsOf(m);
    return ['vision', 'tools', 'reasoning'].map(function(k) {
      var on = k === 'vision' ? !!c.vision : c[k] !== false;
      return '<button type="button" class="cap-badge' + (on ? ' on' : '') + (editable ? '' : ' static') + '"' + (editable ? ' data-cap="' + k + '" data-model-id="' + escapeHtml(m.model_id) + '"' : ' tabindex="-1"') + ' title="' + (on ? '支援' : '不支援') + '（' + (CAP_SRC[c.source] || c.source || '') + '）' + (editable ? '，點一下切換' : '') + '">' + CAP_LABEL[k] + (on ? '' : ' ✕') + '</button>';
    }).join('');
  }
  function renderModelManager() {
    var box = document.getElementById('mm-added');
    if (!box) return;
    var id = editingProviderId();
    var p = id ? providerById(id) : null;
    var ro = !!(p && p.readonly);
    var canCaps = serverMode() && !!p; // 能力存在伺服器：新增中的供應商先儲存才能調整
    var cnt = document.getElementById('mm-count');
    if (cnt) cnt.textContent = '（聊天 ' + MM.chat.length + (serverMode() ? '、嵌入 ' + MM.embed.length : '') + '）';
    var rows = [];
    MM.chat.forEach(function(m) { rows.push(mmAddedRow(m, 'chat', ro, canCaps)); });
    MM.embed.forEach(function(m) { rows.push(mmAddedRow(m, 'embed', ro, canCaps)); });
    box.innerHTML = rows.length ? rows.join('') : '<p class="settings-hint" style="margin:2px 0">還沒有模型：按「抓取模型」從供應商取得清單，或在下方手動輸入模型 ID。</p>';
    renderAvailableModels();
  }
  function mmAddedRow(m, kind, ro, canCaps) {
    var c = capsOf(m);
    var mid = escapeHtml(m.model_id);
    var tools = '';
    if (kind === 'chat' && serverMode()) {
      tools += capBadges(m, true, canCaps);
      if (canCaps) {
        tools += '<select class="form-input" data-mm-effort="' + mid + '" title="推理強度（只在模型支援推理時送出）">' +
          [['', '推理：預設'], ['off', '推理：關'], ['low', '推理：低'], ['medium', '推理：中'], ['high', '推理：高']].map(function(o) { return '<option value="' + o[0] + '"' + ((c.effort || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>' +
          '<button type="button" class="topbar-action-btn" data-mm-probe="vision" data-model-id="' + mid + '" title="送一張紅色小圖給模型，看它能否認出顏色">測試視覺</button>' +
          '<button type="button" class="topbar-action-btn" data-mm-probe="tools" data-model-id="' + mid + '" title="送一個測試工具，看模型是否回傳工具呼叫">測試工具</button>';
        tools += '<span class="cap-src">' + escapeHtml(CAP_SRC[c.source] || '') + '</span>';
      }
    }
    if (!ro) {
      tools += '<label class="settings-hint" style="display:flex;align-items:center;gap:3px;margin:0"><input type="checkbox" data-mm-enable="' + mid + '" data-kind="' + kind + '"' + (m.enabled !== false ? ' checked' : '') + '>啟用</label>' +
        '<button type="button" class="topbar-action-btn" data-mm-remove="' + mid + '" data-kind="' + kind + '" title="移除這個模型">移除</button>';
    }
    return '<div class="mm-row' + (m.enabled === false ? ' off' : '') + '" data-mm-row="' + mid + '">' +
      '<div class="mm-row-main">' + (ro ? '<div class="mm-row-name">' + escapeHtml(m.display_name || m.model_id) + '</div>'
        : '<input class="mm-row-name" data-mm-name="' + mid + '" data-kind="' + kind + '" value="' + escapeHtml(m.display_name || '') + '" placeholder="' + mid + '" title="顯示名稱（留空＝用模型 ID）" maxlength="200">') +
      '<div class="mm-row-id">' + mid + '　<span class="prov-tag">' + (kind === 'embed' ? '嵌入' : '聊天') + '</span></div></div>' +
      '<div class="mm-row-tools">' + tools + '</div></div>';
  }
  function mmHas(id, kind) {
    var list = kind === 'embed' ? MM.embed : MM.chat;
    for (var i = 0; i < list.length; i++) if (list[i].model_id === id) return true;
    return false;
  }
  function availableFiltered() {
    var q = ((document.getElementById('mm-filter') || {}).value || '').trim().toLowerCase();
    var cap = (document.getElementById('mm-cap-filter') || {}).value || '';
    var st = (document.getElementById('mm-state-filter') || {}).value || '';
    return MM.available.filter(function(it) {
      if (q && (it.id + ' ' + (it.name || '')).toLowerCase().indexOf(q) < 0) return false;
      var c = it.caps || {};
      if (cap === 'vision' && !c.vision) return false;
      if (cap === 'tools' && c.tools === false) return false;
      if (cap === 'reasoning' && c.reasoning === false) return false;
      if (cap === 'embed' && !it.embed) return false;
      var added = mmHas(it.id, 'chat') || mmHas(it.id, 'embed');
      if (st === 'new' && added) return false;
      if (st === 'added' && !added) return false;
      return true;
    });
  }
  function renderAvailableModels() {
    var wrap = document.getElementById('mm-available');
    var box = document.getElementById('mm-avail-list');
    if (!wrap || !box) return;
    wrap.hidden = !MM.fetched;
    if (!MM.fetched) return;
    var id = editingProviderId();
    var p = id ? providerById(id) : null;
    var ro = !!(p && p.readonly);
    var list = availableFiltered();
    var cnt = document.getElementById('mm-avail-count');
    if (cnt) cnt.textContent = '供應商共 ' + MM.available.length + ' 個模型，顯示 ' + Math.min(list.length, 300) + ' 個';
    box.innerHTML = list.length ? list.slice(0, 300).map(function(it) {
      var mid = escapeHtml(it.id);
      var inChat = mmHas(it.id, 'chat'), inEmbed = mmHas(it.id, 'embed');
      var c = it.caps || {};
      var badges = it.embed ? '<span class="cap-badge static on">嵌入</span>' : ['vision', 'tools', 'reasoning'].map(function(k) {
        var on = k === 'vision' ? !!c.vision : c[k] !== false;
        return on ? '<span class="cap-badge static on" title="' + escapeHtml(CAP_SRC[c.source] || '') + '">' + CAP_LABEL[k] + '</span>' : '';
      }).join('');
      var btns = ro ? '' : (inChat ? '<span class="prov-tag">已加入聊天</span>' : '<button type="button" class="topbar-action-btn" data-mm-add="chat" data-model-id="' + mid + '">加入聊天</button>') +
        (serverMode() ? (inEmbed ? '<span class="prov-tag">已加入嵌入</span>' : '<button type="button" class="topbar-action-btn" data-mm-add="embed" data-model-id="' + mid + '">加入嵌入</button>') : '');
      return '<div class="mm-row">' + (ro ? '' : '<input type="checkbox" data-mm-check="' + mid + '"' + (MM.checked[it.id] ? ' checked' : '') + ' aria-label="勾選 ' + mid + '">') +
        '<div class="mm-row-main"><div class="mm-row-name">' + escapeHtml(it.name || it.id) + '</div>' + (it.name ? '<div class="mm-row-id">' + mid + '</div>' : '') + '</div>' +
        '<div class="mm-row-tools">' + badges + btns + '</div></div>';
    }).join('') : '<p class="settings-hint">沒有符合條件的模型。</p>';
  }
  function mmAdd(ids, kind) {
    var added = 0;
    ids.forEach(function(id) {
      id = String(id || '').trim();
      if (!id || id.length > 200 || mmHas(id, kind)) return;
      var it = null;
      for (var i = 0; i < MM.available.length; i++) if (MM.available[i].id === id) it = MM.available[i];
      var row = { model_id: id, display_name: it && it.name ? it.name : '', enabled: true };
      if (kind === 'chat') { row.caps = it && it.caps ? { vision: !!it.caps.vision, tools: it.caps.tools !== false, reasoning: it.caps.reasoning !== false, effort: '', source: it.caps.source } : null; MM.chat.push(row); }
      else MM.embed.push(row);
      added++;
    });
    return added;
  }
  async function mmProbe(btn, modelId, kind) {
    var id = editingProviderId();
    if (!id || !serverMode()) return;
    btn.disabled = true;
    var orig = btn.textContent;
    btn.textContent = '測試中…';
    try {
      var r = await storeFetch('POST', '/api/providers/' + encodeURIComponent(id) + '/models/probe', { model_id: modelId, kind: kind });
      var label = kind === 'vision' ? '視覺' : '工具呼叫';
      if (r.supported === true) setProviderStatus(modelId + '：支援' + label + '。' + (r.detail ? '（' + r.detail + '）' : ''), false);
      else if (r.supported === false) setProviderStatus(modelId + '：不支援' + label + '。' + (r.detail ? '（' + r.detail + '）' : ''), true);
      else setProviderStatus(modelId + '：無法判斷' + label + '支援（' + (r.detail || '') + '），可手動切換徽章。', true);
      await loadServerProviders();
    } catch(e) { setProviderStatus('測試失敗：' + (e.message || ''), true); }
    finally { btn.disabled = false; btn.textContent = orig; }
  }
  async function mmSetCaps(modelId, patch, msg) {
    var id = editingProviderId();
    if (!id || !serverMode()) return;
    try {
      await storeFetch('PUT', '/api/providers/' + encodeURIComponent(id) + '/models/caps', Object.assign({ model_id: modelId }, patch));
      await loadServerProviders();
      setProviderStatus(msg || '已更新模型能力', false);
    } catch(e) { setProviderStatus(e.message || '儲存失敗', true); }
  }
  async function modelManagerClick(ev) {
    var t = ev.target.closest ? ev.target.closest('button,input') : ev.target;
    if (!t) return;
    var mid = t.getAttribute('data-model-id');
    if (t.hasAttribute('data-cap') && mid) {
      var k = t.getAttribute('data-cap');
      var m = null;
      for (var i = 0; i < MM.chat.length; i++) if (MM.chat[i].model_id === mid) m = MM.chat[i];
      var c = capsOf(m);
      var on = k === 'vision' ? !!c.vision : c[k] !== false;
      var patch = {}; patch[k] = !on;
      await mmSetCaps(mid, patch, mid + '：' + CAP_LABEL[k] + (on ? ' 已設為不支援' : ' 已設為支援'));
    } else if (t.hasAttribute('data-mm-probe') && mid) {
      await mmProbe(t, mid, t.getAttribute('data-mm-probe'));
    } else if (t.hasAttribute('data-mm-remove')) {
      var rid = t.getAttribute('data-mm-remove'), kind = t.getAttribute('data-kind');
      if (kind === 'embed') MM.embed = MM.embed.filter(function(x) { return x.model_id !== rid; });
      else MM.chat = MM.chat.filter(function(x) { return x.model_id !== rid; });
      await mmPersist('已移除：' + rid);
    } else if (t.hasAttribute('data-mm-add') && mid) {
      if (mmAdd([mid], t.getAttribute('data-mm-add'))) await mmPersist('已加入：' + mid);
    }
  }
  async function modelManagerChange(ev) {
    var t = ev.target;
    var id;
    if ((id = t.getAttribute('data-mm-enable'))) {
      var list = t.getAttribute('data-kind') === 'embed' ? MM.embed : MM.chat;
      list.forEach(function(m) { if (m.model_id === id) m.enabled = !!t.checked; });
      await mmPersist(t.checked ? '已啟用：' + id : '已停用：' + id);
    } else if ((id = t.getAttribute('data-mm-name'))) {
      var l2 = t.getAttribute('data-kind') === 'embed' ? MM.embed : MM.chat;
      l2.forEach(function(m) { if (m.model_id === id) m.display_name = t.value.trim().slice(0, 200); });
      await mmPersist('已更新顯示名稱');
    } else if ((id = t.getAttribute('data-mm-effort'))) {
      await mmSetCaps(id, { effort: t.value }, '已設定推理強度');
    } else if ((id = t.getAttribute('data-mm-check'))) {
      if (t.checked) MM.checked[id] = true; else delete MM.checked[id];
    }
  }
  async function addCheckedModels(kind) {
    var ids = Object.keys(MM.checked);
    if (!ids.length) { setProviderStatus('請先勾選要加入的模型', true); return; }
    var n = mmAdd(ids, kind);
    MM.checked = {};
    if (n) await mmPersist('已加入 ' + n + ' 個' + (kind === 'embed' ? '嵌入' : '聊天') + '模型');
    else { renderModelManager(); setProviderStatus('勾選的模型都已加入', false); }
  }
  async function addManualModel() {
    var el = document.getElementById('mm-manual-id');
    var kindEl = document.getElementById('mm-manual-kind');
    var ids = parseModelList(el ? el.value : '');
    if (!ids.length) { setProviderStatus('請輸入模型 ID', true); return; }
    var kind = kindEl && kindEl.value === 'embed' && serverMode() ? 'embed' : 'chat';
    var n = mmAdd(ids, kind);
    if (el) el.value = '';
    if (n) await mmPersist('已加入：' + ids.join('、'));
    else setProviderStatus('這些模型已在清單中', false);
  }
  async function saveProvider() {
    var v = providerFormValues();
    var currentId = editingProviderId();
    var editing = currentId ? providerById(currentId) : null;
    if (editing && editing.readonly) { setProviderStatus('此供應商由環境變數管理，無法在這裡修改', true); return; }
    if (!v.name) v.name = '供應商';
    if (!/^https:\/\//i.test(v.baseUrl)) { setProviderStatus('Base URL 必須是 HTTPS', true); return; }
    try { new URL(v.baseUrl); } catch(e) { setProviderStatus('Base URL 格式不正確', true); return; }
    // 輸入框還有沒按「加入」的模型 ID：一起加入
    var pendingEl = document.getElementById('mm-manual-id');
    if (pendingEl && pendingEl.value.trim()) { mmAdd(parseModelList(pendingEl.value), (document.getElementById('mm-manual-kind') || {}).value === 'embed' && serverMode() ? 'embed' : 'chat'); pendingEl.value = ''; renderModelManager(); }
    if (!serverMode() && !MM.chat.length) { setProviderStatus('請加入至少一個模型（按「抓取模型」或手動輸入）', true); return; }
    // API Key 可以留空：自建模型或不需驗證的相容閘道。
    if (serverMode()) {
      var body = { name: v.name, base_url: v.baseUrl.replace(/\/+$/, '') };
      if (!currentId) Object.assign(body, mmModelsBody());
      if (v.apiKey) body.api_key = v.apiKey;
      else if (currentId && v.clearKey) { body.api_key = ''; body.clear_key = true; }
      setProviderStatus('儲存中…', false);
      try {
        var r = currentId ? await storeFetch('PATCH', '/api/providers/' + encodeURIComponent(currentId), body)
                          : await storeFetch('POST', '/api/providers', body);
        var saved = r.provider;
        if (saved) provEditingId = saved.id;
        await loadServerProviders();
        if (saved && !currentId && saved.models && saved.models.length && !selectedModel) setModel(saved.id + '|' + saved.models[0].model_id);
        var keyEl = document.getElementById('provider-key'); if (keyEl) keyEl.value = '';
        setProviderStatus('已儲存：' + v.name + (saved && saved.has_key ? '（Key 已加密）' : '（無 Key）') + (saved && !saved.models.length && !saved.embed_models.length ? '。接著按「抓取模型」加入模型。' : ''), false);
      } catch(e) { setProviderStatus(e && e.message ? e.message : '儲存失敗', true); }
      return;
    }
    var list = readProviders();
    var existing = currentId ? providerById(currentId) : null;
    var ids = MM.chat.map(function(m) { return m.model_id; });
    var item = { id: existing ? existing.id : ('p' + Date.now()), name: v.name, baseUrl: v.baseUrl.replace(/\/+$/, ''), apiKey: v.apiKey, model: ids[0], models: ids };
    if (existing) {
      for (var i = 0; i < list.length; i++) if (list[i].id === existing.id) list[i] = item;
    } else list.push(item);
    writeProviders(list);
    localStorage.setItem(PROVIDER_ACTIVE_KEY, item.id);
    ids.forEach(ensureModel);
    provEditingId = item.id;
    setModel(item.model);
    renderProviderList();
    setProviderStatus('已儲存：' + item.name, false);
  }
  async function deleteProvider() {
    var id = editingProviderId();
    if (!id) { setProviderStatus('目前沒有可刪除的供應商', true); return; }
    var target = providerById(id);
    if (target && target.readonly) { setProviderStatus('此供應商由環境變數管理，無法刪除', true); return; }
    if (!confirm('刪除這個供應商設定？')) return;
    if (serverMode()) {
      try { await storeFetch('DELETE', '/api/providers/' + encodeURIComponent(id)); } catch(e) { setProviderStatus(e.message || '刪除失敗', true); return; }
      provEditingId = '';
      await loadServerProviders();
      setProviderStatus('已刪除', false);
      return;
    }
    var list = readProviders().filter(function(p) { return p.id !== id; });
    writeProviders(list);
    localStorage.setItem(PROVIDER_ACTIVE_KEY, list[0] ? list[0].id : '');
    provEditingId = '';
    refreshProviderSelect();
    setProviderStatus('已刪除', false);
  }
  // 測試連線（apply=false）或抓取模型清單（apply=true，顯示在可搜尋的清單中供勾選加入）
  async function fetchProviderModels(apply) {
    var v = providerFormValues();
    var currentId = editingProviderId();
    var current = currentId ? providerById(currentId) : null;
    var ro = !!(current && current.readonly);
    if (!v.baseUrl) { setProviderStatus('請先填寫 Base URL', true); return; }
    setProviderStatus('正在連線…', false);
    try {
      var data;
      if (serverMode() && currentId && (ro || !v.apiKey)) {
        // 已儲存的供應商：由伺服器解密 Key（或讀環境變數 Key）後代為查詢，Key 不經過瀏覽器
        data = await storeFetch('POST', '/api/providers/' + encodeURIComponent(currentId) + '/discover', {});
      } else {
        var res = await fetch('/api/models', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ baseUrl: v.baseUrl, apiKey: v.apiKey }) });
        data = await res.json().catch(function() { return {}; });
        if (!res.ok) throw new Error(data.message || data.error || ('HTTP ' + res.status));
      }
      var items = Array.isArray(data.items) ? data.items : (Array.isArray(data.models) ? data.models : []).map(function(id) { return { id: id, name: '', caps: null, embed: /embed/i.test(id) }; });
      if (apply) {
        MM.available = items; MM.checked = {}; MM.fetched = true;
        renderModelManager();
        // 中繼資料能力已由伺服器記下：重新整理已加入模型的徽章
        if (serverMode() && currentId) { try { await loadServerProviders(); } catch(e) { reportError('loadServerProviders', e); } }
      }
      setProviderStatus('連線成功，取得 ' + items.length + ' 個模型' + (apply ? (ro ? '（環境變數供應商的模型清單請改 PROVIDER_N_MODELS / PROVIDER_N_EMBED_MODELS）' : '，在下方搜尋、篩選並勾選要加入的模型') : ''), false);
    } catch(e) {
      setProviderStatus(e && e.message ? e.message : '連線失敗', true);
    }
  }
  function initProviderUI() {
    refreshProviderSelect();
    var bind = function(id, fn) { var el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    var list = document.getElementById('provider-list');
    if (list) {
      list.addEventListener('click', function(ev) {
        var t = ev.target;
        var mv = t.closest && t.closest('[data-prov-move]');
        if (mv) { ev.stopPropagation(); moveProvider(Number(mv.getAttribute('data-dir')) || 0, mv.getAttribute('data-prov-move')); return; }
        if (t.hasAttribute && (t.hasAttribute('data-prov-toggle') || (t.closest && t.closest('label')))) return;
        var card = t.closest && t.closest('[data-provider-id]');
        if (card) openProvider(card.getAttribute('data-provider-id'));
      });
      list.addEventListener('change', function(ev) {
        var id = ev.target.getAttribute && ev.target.getAttribute('data-prov-toggle');
        if (id) toggleProviderEnabled(id, ev.target.checked);
      });
      list.addEventListener('keydown', function(ev) {
        if (ev.key !== 'Enter' && ev.key !== ' ') return;
        var card = ev.target.getAttribute && ev.target.getAttribute('data-provider-id');
        if (card) { ev.preventDefault(); openProvider(card); }
      });
    }
    bind('provider-up-btn', function() { moveProvider(-1); });
    bind('provider-down-btn', function() { moveProvider(1); });
    bind('provider-new-btn', function() { openProvider('__new'); var n = document.getElementById('provider-name'); if (n && n.focus) n.focus(); });
    bind('provider-back-btn', function() { openProvider(''); });
    bind('provider-save-btn', saveProvider);
    bind('provider-delete-btn', deleteProvider);
    bind('provider-test-btn', function() { fetchProviderModels(false); });
    bind('provider-models-btn', function() { fetchProviderModels(true); });
    bind('mm-manual-add', addManualModel);
    bind('mm-add-selected', function() { addCheckedModels('chat'); });
    bind('mm-add-selected-embed', function() { addCheckedModels('embed'); });
    var manual = document.getElementById('mm-manual-id');
    if (manual) manual.addEventListener('keydown', function(ev) { if (ev.key === 'Enter') { ev.preventDefault(); addManualModel(); } });
    var mmBox = document.getElementById('model-manager');
    if (mmBox) { mmBox.addEventListener('click', modelManagerClick); mmBox.addEventListener('change', modelManagerChange); }
    ['mm-filter', 'mm-cap-filter', 'mm-state-filter'].forEach(function(id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener(id === 'mm-filter' ? 'input' : 'change', renderAvailableModels);
    });
    var active = activeProvider();
    if (active) { ensureModel(active.model); (active.models || []).forEach(ensureModel); if (active.model) setModel(active.model); }
  }
