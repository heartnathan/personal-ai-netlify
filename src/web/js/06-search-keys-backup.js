  // ── 語意檢索、金鑰、備份（第五階段）──────────────────────────
  var embedRunning = false;
  function p5Status(id, text, bad) {
    var el = document.getElementById(id);
    if (!el) return;
    el.textContent = text || '';
    el.style.color = bad ? 'var(--red)' : 'var(--muted)';
  }
  function embedStatusText(st) {
    if (!st.vector_available) return '資料庫尚未啟用 pgvector（需套用 0002_vectors）。';
    if (!st.configured) return '未使用：知識庫只用關鍵字檢索。要開啟語意檢索，請選擇供應商與嵌入模型後按「儲存並測試」。';
    return '已索引 ' + st.embedded + ' / ' + st.total + ' 段' + (st.pending ? '，' + st.pending + ' 段待處理' : '') + '（' + st.model + (st.dims ? '，' + st.dims + ' 維' : '') + '）';
  }
  function kwStatusText(st) {
    var eng = st.engine === 'bm25' ? '目前使用：中文斷詞＋BM25' : '目前使用：二字組';
    if (st.mode !== 'bigram' && !st.bm25_available) eng += '（資料庫尚未啟用 BM25，需在 Neon 套用 0004_cjk_bm25）';
    return eng;
  }
  async function loadKeywordPane() {
    var card = document.getElementById('kw-card');
    if (!card) return;
    card.style.display = serverMode() ? '' : 'none';
    if (!serverMode()) return;
    try {
      var st = (await storeFetch('GET', '/api/search/status')).status;
      document.getElementById('kw-mode').value = st.mode || 'auto';
      p5Status('kw-status', kwStatusText(st), st.mode !== 'bigram' && !st.bm25_available);
    } catch(e) { p5Status('kw-status', '讀取失敗：' + (e.message || ''), true); }
  }
  async function saveKeywordMode() {
    var mode = document.getElementById('kw-mode').value;
    try {
      var r = await storeFetch('PUT', '/api/search/config', { keyword: mode });
      p5Status('kw-status', '已儲存。' + kwStatusText(r.status), r.status.mode !== 'bigram' && !r.status.bm25_available);
    } catch(e) { p5Status('kw-status', '儲存失敗：' + (e.message || ''), true); }
  }
  function wsStatusText(st) {
    var parts = (st.providers || []).map(function(p) {
      return p.label + '：' + (p.has_key ? '已設定 ' + (p.hint || '') : (p.env_key ? '環境變數' : '未設定'));
    });
    var act = st.active ? ('目前使用 ' + (st.active === 'jina' ? 'Jina' : 'Tavily')) : '目前沒有可用的搜尋服務';
    if (!st.encryption) act += '（伺服器未設定 ENCRYPTION_KEY，無法儲存 Key）';
    return act + '。' + parts.join('，') + '。';
  }
  function fillWsForm(st) {
    document.getElementById('ws-provider').value = st.provider || '';
    if (st.provider === 'jina' || st.provider === 'tavily') document.getElementById('ws-key-provider').value = st.provider;
    var l = st.limits || {};
    document.getElementById('ws-max').value = l.maxResults || 3;
    document.getElementById('ws-snippet').value = l.snippetChars || 400;
    document.getElementById('ws-context').value = l.contextChars || 1500;
    document.getElementById('ws-key').value = '';
  }
  async function loadWebSearchPane() {
    var card = document.getElementById('ws-card');
    if (!card) return;
    card.style.display = serverMode() ? '' : 'none';
    if (!serverMode()) return;
    try {
      var st = (await storeFetch('GET', '/api/search/web')).status;
      fillWsForm(st);
      p5Status('ws-status', wsStatusText(st), !st.active);
    } catch(e) { p5Status('ws-status', '讀取失敗：' + (e.message || ''), true); }
  }
  async function saveWebSearch(clearKey) {
    var body = {
      provider: document.getElementById('ws-provider').value || null,
      maxResults: document.getElementById('ws-max').value,
      snippetChars: document.getElementById('ws-snippet').value,
      contextChars: document.getElementById('ws-context').value
    };
    var key = document.getElementById('ws-key').value.trim();
    if (clearKey === true) {
      if (!window.confirm('刪除這個搜尋服務的 Key？')) return;
      body.api_key = ''; body.key_provider = document.getElementById('ws-key-provider').value;
    } else if (key) {
      body.api_key = key; body.key_provider = document.getElementById('ws-key-provider').value;
    }
    try {
      var r = await storeFetch('PUT', '/api/search/web', body);
      fillWsForm(r.status);
      p5Status('ws-status', '已儲存。' + wsStatusText(r.status), !r.status.active);
    } catch(e) { p5Status('ws-status', '儲存失敗：' + (e.message || ''), true); }
  }
  var mcpServersCache = [];
  function mcpServerHtml(sv) {
    var off = {}; (sv.disabled_tools || []).forEach(function(n) { off[n] = 1; });
    var tools = (sv.tools || []).map(function(t) {
      return '<label style="display:flex;gap:6px;align-items:flex-start;font-size:0.78rem;margin:2px 0"><input type="checkbox" data-mcp-tool="' + escapeHtml(sv.id) + '" value="' + escapeHtml(t.name) + '"' + (off[t.name] ? '' : ' checked') + '><span><b>' + escapeHtml(t.name) + '</b>' + (t.readOnly ? '（唯讀）' : '') + (t.description ? ' — ' + escapeHtml(String(t.description).slice(0, 140)) : '') + '</span></label>';
    }).join('');
    var state = sv.tools_error ? '<span style="color:var(--red)">連線失敗：' + escapeHtml(sv.tools_error) + '</span>' : (sv.tools || []).length + ' 個工具';
    return '<div class="mcp-server" style="border:1px solid var(--line);border-radius:10px;padding:8px 10px;margin-bottom:6px">' +
      '<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">' +
        '<label style="display:flex;gap:6px;align-items:center;flex:1;min-width:160px"><input type="checkbox" data-mcp-enable="' + escapeHtml(sv.id) + '"' + (sv.enabled ? ' checked' : '') + '><b>' + escapeHtml(sv.name) + '</b></label>' +
        '<button type="button" class="topbar-action-btn" data-mcp-move="' + escapeHtml(sv.id) + '" data-dir="up" title="往前移">↑</button>' +
        '<button type="button" class="topbar-action-btn" data-mcp-move="' + escapeHtml(sv.id) + '" data-dir="down" title="往後移">↓</button>' +
        '<button type="button" class="topbar-action-btn" data-mcp-refresh="' + escapeHtml(sv.id) + '">重新連線</button>' +
        '<button type="button" class="topbar-action-btn" data-mcp-token="' + escapeHtml(sv.id) + '">換 Token</button>' +
        '<button type="button" class="topbar-action-btn" data-mcp-del="' + escapeHtml(sv.id) + '">刪除</button>' +
      '</div>' +
      '<div class="settings-hint" style="margin:4px 0">' + escapeHtml(sv.url) + (sv.has_token ? '　Token ' + escapeHtml(sv.token_hint || '已設定') : '　無 Token') + '　' + state + '</div>' +
      (tools ? '<details><summary class="settings-hint" style="cursor:pointer">工具（取消勾選＝不提供給模型）</summary>' + tools + '</details>' : '') +
    '</div>';
  }
  function renderMcpList() {
    var box = document.getElementById('mcp-list');
    if (!box) return;
    box.innerHTML = mcpServersCache.length ? mcpServersCache.map(mcpServerHtml).join('') : '<p class="settings-hint">尚未新增 MCP 伺服器。</p>';
  }
  function mcpReplace(sv) {
    var found = false;
    mcpServersCache = mcpServersCache.map(function(x) { if (x.id === sv.id) { found = true; return sv; } return x; });
    if (!found) mcpServersCache.push(sv);
    renderMcpList();
  }
  async function loadMcpPane() {
    var card = document.getElementById('mcp-card');
    if (!card) return;
    var authBox = document.getElementById('mcp-auth');
    if (authBox && !authBox._bound) { authBox._bound = true; authBox.addEventListener('change', function() { document.getElementById('mcp-auth-fields').style.display = authBox.checked ? '' : 'none'; }); }
    card.style.display = serverMode() ? '' : 'none';
    if (!serverMode()) return;
    try {
      var r = await storeFetch('GET', '/api/mcp/servers');
      mcpServersCache = r.servers || [];
      renderMcpList();
      p5Status('mcp-status', r.encryption ? '' : '伺服器未設定 ENCRYPTION_KEY，無法儲存 Token。', !r.encryption);
    } catch(e) { p5Status('mcp-status', '讀取失敗：' + (e.message || ''), true); }
  }
  async function addMcpServer() {
    var body = {
      name: document.getElementById('mcp-name').value.trim(),
      url: document.getElementById('mcp-url').value.trim(),
      header_name: (document.getElementById('mcp-auth').checked && document.getElementById('mcp-header').value.trim()) || 'Authorization',
      token: document.getElementById('mcp-auth').checked ? document.getElementById('mcp-token').value.trim() : ''
    };
    if (document.getElementById('mcp-auth').checked && !body.token) { p5Status('mcp-status', '已勾選需要認證，請填 Token。', true); return; }
    if (!body.url) { p5Status('mcp-status', '請填寫 MCP 網址', true); return; }
    p5Status('mcp-status', '正在連線…', false);
    try {
      var r = await storeFetch('POST', '/api/mcp/servers', body);
      mcpReplace(r.server);
      ['mcp-name', 'mcp-url', 'mcp-header', 'mcp-token'].forEach(function(id) { document.getElementById(id).value = ''; });
      document.getElementById('mcp-auth').checked = false; document.getElementById('mcp-auth-fields').style.display = 'none';
      p5Status('mcp-status', r.server.tools_error ? '已新增，但連線失敗，請檢查網址或 Token。' : '已新增，取得 ' + (r.server.tools || []).length + ' 個工具。', !!r.server.tools_error);
    } catch(e) { p5Status('mcp-status', '新增失敗：' + (e.message || ''), true); }
  }
  async function mcpListClick(ev) {
    var t = ev.target;
    var id;
    try {
      if ((id = t.getAttribute('data-mcp-move'))) {
        var dir = t.getAttribute('data-dir') === 'up' ? 'up' : 'down';
        var rm = await storeFetch('PATCH', '/api/mcp/servers/' + encodeURIComponent(id), { move: dir });
        if (Array.isArray(rm.order)) {
          var byId = {}; mcpServersCache.forEach(function(x) { byId[x.id] = x; });
          mcpServersCache = rm.order.map(function(x) { return byId[x]; }).filter(Boolean);
        }
        renderMcpList();
      } else if ((id = t.getAttribute('data-mcp-refresh'))) {
        p5Status('mcp-status', '正在連線…', false);
        var r = await storeFetch('POST', '/api/mcp/servers/' + encodeURIComponent(id) + '/refresh');
        mcpReplace(r.server);
        p5Status('mcp-status', r.server.tools_error ? '連線失敗。' : '已更新工具清單。', !!r.server.tools_error);
      } else if ((id = t.getAttribute('data-mcp-del'))) {
        if (!window.confirm('刪除這個 MCP 伺服器與它的 Token？')) return;
        await storeFetch('DELETE', '/api/mcp/servers/' + encodeURIComponent(id));
        mcpServersCache = mcpServersCache.filter(function(x) { return x.id !== id; });
        renderMcpList();
        p5Status('mcp-status', '已刪除。', false);
      } else if ((id = t.getAttribute('data-mcp-token'))) {
        var tok = window.prompt('貼上新的 Token（留空＝刪除 Token）', '');
        if (tok === null) return;
        var r2 = await storeFetch('PATCH', '/api/mcp/servers/' + encodeURIComponent(id), { token: tok.trim() });
        mcpReplace(r2.server);
        p5Status('mcp-status', 'Token 已更新。', false);
      }
    } catch(e) { p5Status('mcp-status', '操作失敗：' + (e.message || ''), true); }
  }
  async function mcpListChange(ev) {
    var t = ev.target;
    var id;
    try {
      if ((id = t.getAttribute('data-mcp-enable'))) {
        var r = await storeFetch('PATCH', '/api/mcp/servers/' + encodeURIComponent(id), { enabled: !!t.checked });
        mcpReplace(r.server);
      } else if ((id = t.getAttribute('data-mcp-tool'))) {
        var off = [];
        document.querySelectorAll('[data-mcp-tool="' + id + '"]').forEach(function(cb) { if (!cb.checked) off.push(cb.value); });
        var r2 = await storeFetch('PATCH', '/api/mcp/servers/' + encodeURIComponent(id), { disabled_tools: off });
        mcpReplace(r2.server);
      }
    } catch(e) { p5Status('mcp-status', '儲存失敗：' + (e.message || ''), true); }
  }
