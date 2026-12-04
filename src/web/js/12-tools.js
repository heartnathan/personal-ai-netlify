  // 合併串流中的 tool_calls 片段。
  // 部分供應商（例如 Gemini 的 OpenAI 相容端點、部分 vLLM／代理）平行呼叫多個工具時全部用 index 0 或不給 index，
  // 舊寫法會把名稱與參數接成一筆（web__searchweb__search…、{..}{..}），導致「找不到這個網路工具」。
  // 規則：遇到不同的 id，或目前這筆參數已是完整 JSON 又來一個新名稱，就開新的一筆；重複送同一名稱不再串接。
  function toolArgsComplete(s) {
    s = String(s || '').trim();
    if (!s) return false;
    try { JSON.parse(s); return true; } catch(e) { return false; }
  }
  function mergeToolCallDeltas(acc, deltas) {
    if (!acc._map) { acc._map = {}; acc._last = -1; }
    deltas.forEach(function(d, k) {
      if (!d) return;
      var fn = d.function || {};
      var key = typeof d.index === 'number' ? d.index : null;
      var slot = key != null && acc._map[key] != null ? acc._map[key] : (key == null && acc._last >= 0 ? acc._last : -1);
      var c = slot >= 0 ? acc[slot] : null;
      var isNew = !c || (d.id && c.id
        ? d.id !== c.id || (fn.name && c.name && fn.name !== c.name)
        : !!(fn.name && c.name && toolArgsComplete(c.arguments)));
      if (isNew) {
        slot = (key != null && acc._map[key] == null && !acc[key]) ? key : acc.length;
        c = acc[slot] = { id: '', name: '', arguments: '' };
      }
      if (key != null) acc._map[key] = slot;
      acc._last = slot;
      if (d.id) c.id = d.id;
      if (fn.name && !c.name) c.name = fn.name;
      if (fn.arguments) {
        var a = typeof fn.arguments === 'string' ? fn.arguments : JSON.stringify(fn.arguments);
        // 有些供應商每個片段都重送完整參數：已完整且內容相同就不再串接
        if (!(toolArgsComplete(c.arguments) && c.arguments.trim() === a.trim())) c.arguments += a;
      }
    });
  }
  function toolLabel(name) {
    if (/^docs__/.test(String(name || ''))) return { server: '文件', tool: String(name).slice(6) };
    if (/^web__/.test(String(name || ''))) return { server: '網路', tool: String(name).slice(5) };
    var m = String(name || '').match(/^(mcp[0-9a-f]+)__(.*)$/);
    if (!m) return { server: '', tool: name };
    var sv = null;
    for (var i = 0; i < mcpServersCache.length; i++) if (mcpServersCache[i].id === m[1]) sv = mcpServersCache[i];
    return { server: sv ? sv.name : 'MCP', tool: m[2] };
  }
  // 文件工具：docs__list / docs__search / docs__read 免確認；docs__save 一律顯示確認卡
  // 網路搜尋工具 web__search：唯讀、無副作用，同樣免確認並在同輪去重
  var DOC_READ_TOOLS = { docs__list: 1, docs__search: 1, docs__read: 1, web__search: 1, docs__create_folder: 1 };
  var DOC_WRITE_TOOLS = { docs__save: 1, docs__edit: 1, docs__delete: 1 };
  function isAutoTool(name) { return !!DOC_READ_TOOLS[name]; }
  // 伺服器依目前 Agent 權限回報每個工具的核准方式（X-Tool-Policies：auto＝自動執行、ask＝每次詢問；禁止的工具不會提供給模型）
  var toolRun = { policies: null, maxRounds: 8, parallel: true };
  function readToolHeaders(resp) {
    if (!resp || !resp.headers) return;
    var pol = resp.headers.get('x-tool-policies');
    if (pol) { try { toolRun.policies = JSON.parse(decodeURIComponent(pol)) || null; } catch(e) {} }
    var mr = Number(resp.headers.get('x-tool-max-rounds'));
    if (mr >= 1 && mr <= 20) toolRun.maxRounds = Math.floor(mr);
    var par = resp.headers.get('x-tool-parallel');
    if (par === '0' || par === '1') toolRun.parallel = par === '1';
  }
  function toolPolicy(name) {
    if (toolRun.policies && (toolRun.policies[name] === 'auto' || toolRun.policies[name] === 'ask')) return toolRun.policies[name];
    return isAutoTool(name) ? 'auto' : 'ask';
  }
  function docSaveConfirmHtml(call) {
    var a = {};
    try { a = JSON.parse(call.arguments || '{}') || {}; } catch(e) { a = {}; }
    var existing = null;
    if (a.id) for (var i = 0; i < documents.length; i++) if (documents[i] && documents[i].id === String(a.id)) existing = documents[i];
    var isNew = !a.id;
    var action = isNew ? '新增文件' : (a.mode === 'append' ? '修改文件（附加到文末）' : '修改文件（取代全文）');
    var title = a.title ? String(a.title) : (existing ? existing.title : '');
    var proj = '';
    if (a.project_id != null && String(a.project_id).trim()) {
      var pv = String(a.project_id).trim(), pr = projectById(pv);
      if (!pr) for (var k = 0; k < projects.length; k++) if (projects[k] && String(projects[k].name || '').toLowerCase() === pv.toLowerCase()) pr = projects[k];
      proj = pr ? pr.name : pv + '（找不到時會失敗）';
    } else if (!isNew && existing && existing.projectId) { var ep = projectById(existing.projectId); proj = ep ? ep.name + '（不變）' : ''; }
    var content = typeof a.content === 'string' ? a.content : '';
    var preview = content.slice(0, 500) + (content.length > 500 ? '\n…（共 ' + content.length + ' 字）' : '');
    return '<div class="sources-title">要' + escapeHtml(isNew ? '新增' : '修改') + '文件嗎？</div>' +
      '<div class="doc-save-meta" style="font-size:0.85rem;margin:4px 0;line-height:1.6">' +
        '<div>動作：<b>' + escapeHtml(action) + '</b></div>' +
        '<div>標題：<b>' + escapeHtml(title || '（未提供）') + '</b></div>' +
        '<div>專案：' + escapeHtml(proj || '（無）') + '</div>' +
      '</div>' +
      '<pre class="doc-save-preview" style="max-height:220px;overflow:auto;font-size:0.75rem;white-space:pre-wrap;margin:4px 0">' + escapeHtml(preview || '（空白）') + '</pre>' +
      '<div style="display:flex;gap:6px"><button type="button" class="topbar-action-btn primary" data-act="allow">允許</button><button type="button" class="topbar-action-btn" data-act="deny">拒絕</button></div>';
  }
  // 工具新增／修改文件後，立即把該文件放進本機快取並刷新列表（不觸發回寫）
  function applyServerDoc(sd) {
    if (!sd || !sd.id) return;
    var nd = docFromServer(sd), idx = -1;
    for (var i = 0; i < documents.length; i++) if (documents[i] && documents[i].id === sd.id) idx = i;
    if (idx >= 0) documents[idx] = nd; else documents.unshift(nd);
    syncMeta.hashes['doc:' + sd.id] = storeHash(docForHash(nd));
    syncMeta.srv['doc:' + sd.id] = sd.updated_at;
    syncMeta.applying = true;
    try { saveDocuments(); } finally { syncMeta.applying = false; }
    saveSyncMeta();
    try { renderKnowledgeList(); } catch(e) { reportError('renderKnowledgeList', e); }
    try { renderSidebar(); } catch(e) { reportError('renderSidebar', e); }
    try { maybeBackfillEmbeddings(); } catch(e) { reportError('maybeBackfillEmbeddings', e); }
  }
  function docEditConfirmHtml(call) {
    var a = {};
    try { a = JSON.parse(call.arguments || '{}') || {}; } catch(e) { a = {}; }
    var doc = null;
    for (var i = 0; i < documents.length; i++) if (documents[i] && documents[i].id === String(a.id)) doc = documents[i];
    var title = doc ? doc.title : String(a.id || '');
    var buttons = '<div style="display:flex;gap:6px"><button type="button" class="topbar-action-btn primary" data-act="allow">允許</button><button type="button" class="topbar-action-btn" data-act="deny">拒絕</button></div>';
    if (call.name === 'docs__delete') {
      return '<div class="sources-title">要刪除文件嗎？</div><div style="font-size:0.85rem;margin:4px 0">文件：<b>' + escapeHtml(title || '（未指定）') + '</b></div>' + buttons;
    }
    var cut = function(v) { v = typeof v === 'string' ? v : ''; return v.length > 400 ? v.slice(0, 400) + '…' : v; };
    return '<div class="sources-title">要修改文件嗎？</div><div style="font-size:0.85rem;margin:4px 0">文件：<b>' + escapeHtml(title || '（未指定）') + '</b>' + (a.replace_all ? '（全部取代）' : '') + '</div>' +
      '<pre class="doc-save-preview" style="max-height:160px;overflow:auto;font-size:0.75rem;white-space:pre-wrap;margin:4px 0;text-decoration:line-through;opacity:.7">' + escapeHtml(cut(a.old_text) || '（空白）') + '</pre>' +
      '<pre class="doc-save-preview" style="max-height:160px;overflow:auto;font-size:0.75rem;white-space:pre-wrap;margin:4px 0">' + escapeHtml(cut(a.new_text) || '（刪除）') + '</pre>' + buttons;
  }
  function removeLocalDoc(id) {
    documents = documents.filter(function(d) { return !d || d.id !== id; });
    delete syncMeta.hashes['doc:' + id]; delete syncMeta.srv['doc:' + id];
    syncMeta.applying = true;
    try { saveDocuments(); } finally { syncMeta.applying = false; }
    saveSyncMeta();
    try { renderKnowledgeList(); } catch(e) { reportError('renderKnowledgeList', e); }
    try { renderSidebar(); } catch(e) { reportError('renderSidebar', e); }
  }
  // 工具建立資料夾（專案）後，放進本機專案清單（不觸發回寫）
  function applyServerProject(sp) {
    if (!sp || !sp.id) return;
    var np = projectFromServer(sp), idx = -1;
    for (var i = 0; i < projects.length; i++) if (projects[i] && projects[i].id === sp.id) idx = i;
    if (idx >= 0) projects[idx] = np; else projects.unshift(np);
    syncMeta.hashes['project:' + sp.id] = storeHash(projectForHash(np));
    syncMeta.srv['project:' + sp.id] = sp.updated_at;
    syncMeta.applying = true;
    try { saveProjects(); } finally { syncMeta.applying = false; }
    saveSyncMeta();
    try { renderSidebar(); } catch(e) { reportError('renderSidebar', e); }
  }
  // 設定頁：網路搜尋工具開關（settings 的 tools.web，未設定＝開啟）；設定值由 loadDocToolsSetting 一起讀取（只打一次 /api/settings）
  function bindWebToolsToggle(st) {
    var cb = document.getElementById('web-tools-toggle');
    var card = document.getElementById('web-tools-card');
    if (!cb || !card) return;
    card.style.display = serverMode() ? '' : 'none';
    if (!serverMode()) return;
    if (!cb._bound) {
      cb._bound = true;
      cb.addEventListener('change', async function() {
        try {
          await storeFetch('PUT', '/api/settings', { 'tools.web': !!cb.checked });
          p5Status('web-tools-status', cb.checked ? '已開啟網路搜尋工具。' : '已關閉網路搜尋工具，模型將無法自行搜尋網路。', false);
        } catch(e) { cb.checked = !cb.checked; p5Status('web-tools-status', '儲存失敗：' + (e.message || ''), true); }
      });
    }
    if (st) {
      var v = st['tools.web'];
      cb.checked = !(v === false || v === 0 || v === '0' || String(v).toLowerCase() === 'false' || String(v).toLowerCase() === 'off');
    }
  }
  async function loadDocToolsSetting() {
    var cb = document.getElementById('doc-tools-toggle');
    var card = document.getElementById('doc-tools-card');
    if (!cb || !card) return;
    card.style.display = serverMode() ? '' : 'none';
    bindWebToolsToggle(null);
    if (!serverMode()) return;
    if (!cb._bound) {
      cb._bound = true;
      cb.addEventListener('change', async function() {
        try {
          await storeFetch('PUT', '/api/settings', { 'tools.docs': !!cb.checked });
          p5Status('doc-tools-status', cb.checked ? '已開啟文件工具。' : '已關閉文件工具，模型將無法讀寫文件。', false);
        } catch(e) { cb.checked = !cb.checked; p5Status('doc-tools-status', '儲存失敗：' + (e.message || ''), true); }
      });
    }
    try {
      var st = (await storeFetch('GET', '/api/settings')).settings || {};
      var v = st['tools.docs'];
      cb.checked = !(v === false || v === 0 || v === '0' || String(v).toLowerCase() === 'false' || String(v).toLowerCase() === 'off');
      bindWebToolsToggle(st);
    } catch(e) { p5Status('doc-tools-status', '讀取失敗：' + (e.message || ''), true); bindWebToolsToggle(null); }
  }
  function askToolPermission(container, call) {
    return new Promise(function(resolve) {
      var lb = toolLabel(call.name);
      var args = call.arguments || '{}';
      try { args = JSON.stringify(JSON.parse(args), null, 2); } catch(e) {}
      var box = document.createElement('div');
      box.className = 'sources-box mcp-confirm';
      if (call.name === 'docs__save') box.innerHTML = docSaveConfirmHtml(call);
      else if (call.name === 'docs__edit' || call.name === 'docs__delete') box.innerHTML = docEditConfirmHtml(call);
      else box.innerHTML = '<div class="sources-title">要執行工具嗎？</div>' +
        '<div style="font-size:0.85rem;margin:4px 0"><b>' + escapeHtml(lb.tool) + '</b>' + (lb.server ? '（' + escapeHtml(lb.server) + '）' : '') + '</div>' +
        '<pre style="max-height:220px;overflow:auto;font-size:0.75rem;white-space:pre-wrap;margin:4px 0">' + escapeHtml(args) + '</pre>' +
        '<div style="display:flex;gap:6px"><button type="button" class="topbar-action-btn primary" data-act="allow">允許</button><button type="button" class="topbar-action-btn" data-act="deny">拒絕</button></div>';
      if (container) container.appendChild(box);
      scrollToEnd();
      box.addEventListener('click', function(ev) {
        var act = ev.target.getAttribute && ev.target.getAttribute('data-act');
        if (!act) return;
        box.querySelectorAll('button').forEach(function(b) { b.disabled = true; });
        resolve({ allowed: act === 'allow', box: box });
      });
      if (abortCtl && abortCtl.signal) abortCtl.signal.addEventListener('abort', function() { resolve({ allowed: false, box: box, aborted: true }); });
    });
  }
  var LENGTH_CUT_NOTE = '回答達到輸出長度上限而被截斷。可請模型「繼續」，或提高 CHAT_MAX_TOKENS';
  function newMid() { return 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
  // 工具回合上限：第 MAX_TOOL_ROUNDS 回合的後續請求不再送工具（tools_exhausted），強制模型根據已取得的結果回答
  var MAX_TOOL_ROUNDS = 8;
  var MAX_TOOL_ROUNDS_CAP = 20; // 「工具規則」可調整回合上限（伺服器以 X-Tool-Max-Rounds 告知）
  var DUP_TOOL_NOTE = '（與先前相同的呼叫，結果同上，請直接使用先前結果）';
  // 參數 JSON 正規化（鍵排序、去空白）；不是 JSON 時用原字串
  function canonJson(v) {
    if (Array.isArray(v)) return '[' + v.map(canonJson).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map(function(k) { return JSON.stringify(k) + ':' + canonJson(v[k]); }).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  function toolCallKey(name, args) {
    var a = args;
    if (typeof a === 'string') { try { a = a.trim() ? JSON.parse(a) : {}; } catch(e) { return String(name) + '|' + a.trim(); } }
    return String(name) + '|' + canonJson(a || {});
  }
  // 工具小字：工具名與重點參數（列出文件／搜尋：關鍵字／讀取：標題）
  function toolCallLabel(name, args) {
    var a = {};
    try { a = (typeof args === 'string' ? JSON.parse(args || '{}') : args) || {}; } catch(e) { a = {}; }
    var short = function(v, n) { v = String(v == null ? '' : v); return v.length > (n || 40) ? v.slice(0, n || 40) + '…' : v; };
    var projName = function(v) {
      if (v == null || !String(v).trim()) return '';
      var pr = projectById(String(v));
      if (!pr) for (var k = 0; k < projects.length; k++) if (projects[k] && String(projects[k].name || '').toLowerCase() === String(v).toLowerCase()) pr = projects[k];
      return pr ? pr.name : String(v);
    };
    if (name === 'docs__list') {
      var bits = [];
      if (projName(a.project_id)) bits.push('資料夾「' + short(projName(a.project_id), 30) + '」');
      if (a.query) bits.push('標題含「' + short(a.query, 30) + '」');
      return '列出文件' + (bits.length ? '：' + bits.join('，') : '');
    }
    if (name === 'docs__search') return '搜尋：' + short(a.query) + (projName(a.project_id) ? '（' + short(projName(a.project_id), 30) + '）' : '');
    if (name === 'docs__read') {
      var title = '';
      for (var i = 0; i < documents.length; i++) if (documents[i] && documents[i].id === String(a.id)) title = documents[i].title;
      return '讀取：' + short(title || a.id || '（未指定）') + (a.offset ? '（從第 ' + a.offset + ' 字）' : '');
    }
    if (name === 'docs__save') return (a.id ? '修改文件：' : '儲存：') + short(a.title || a.id || '');
    if (name === 'docs__edit' || name === 'docs__delete') {
      var et = '';
      for (var ei = 0; ei < documents.length; ei++) if (documents[ei] && documents[ei].id === String(a.id)) et = documents[ei].title;
      return (name === 'docs__edit' ? '局部修改：' : '刪除文件：') + short(et || a.id || '');
    }
    if (name === 'docs__create_folder') return '建立資料夾：' + short(a.name || '');
    if (name === 'web__search') return '網路搜尋：' + short(a.query || '（未指定）');
    var lb = toolLabel(name);
    return '工具：' + lb.tool + (lb.server ? '（' + lb.server + '）' : '');
  }
  async function streamToolRound(payload, tc) {
    var resp = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: abortCtl ? abortCtl.signal : undefined, body: JSON.stringify(payload) });
    if (!resp.ok) { var ej = await resp.json().catch(function() { return {}; }); throw new Error(ej.message || ej.error || ('HTTP ' + resp.status)); }
    var reader = resp.body.getReader(), dec = new TextDecoder(), buf = '', text = '', calls = [], done = false, cut = false;
    while (true) {
      var ch = await reader.read();
      if (ch.done) break;
      buf += dec.decode(ch.value, { stream: true });
      var lines = buf.split(String.fromCharCode(10)); buf = lines.pop() || '';
      for (var j = 0; j < lines.length; j++) {
        var tr = lines[j].trim();
        if (!tr.startsWith('data:')) continue;
        var ds = tr.replace(/^data:\s*/, '');
        if (ds === '[DONE]') { done = true; continue; }
        var p; try { p = JSON.parse(ds); } catch(e) { continue; }
        if (p.choices && p.choices[0] && p.choices[0].finish_reason) { done = true; if (p.choices[0].finish_reason === 'length') cut = true; }
        if (p.error) throw new Error(typeof p.error === 'string' ? p.error : (p.error.message || '供應商錯誤'));
        var d = p.content;
        if (!d && p.choices && p.choices[0]) {
          var cc = p.choices[0];
          d = (cc.delta && cc.delta.content) || (cc.message && cc.message.content) || '';
          if (cc.delta && Array.isArray(cc.delta.tool_calls)) mergeToolCallDeltas(calls, cc.delta.tool_calls);
        }
        if (d) { text += d; if (tc) { tc.innerHTML = renderMarkdown(text) + '<span class="pulse-cursor"></span>'; scrollToEnd(); } }
      }
    }
    if (!done) {
      reportError('toolRoundTruncated', new Error('stream ended without [DONE] or finish_reason'));
      if (!text && !calls.filter(Boolean).length) throw new Error('連線在工具回合完成前中斷（可能是伺服器逾時或網路不穩），請重試');
    }
    if (tc) tc.innerHTML = renderMarkdown(text) + (!done ? '<div class="msg-time" style="color:var(--red)">連線提早結束，回答可能不完整</div>' : cut ? '<div class="msg-time" style="color:var(--red)">' + LENGTH_CUT_NOTE + '</div>' : '');
    return { resp: resp, text: text, calls: calls.filter(Boolean) };
  }
  function mergeSources(a, b) {
    var out = (a || []).slice(), have = {};
    out.forEach(function(s) { if (s && s.url) have[s.url] = 1; });
    (b || []).forEach(function(s) { if (s && s.url && /^https?:\/\//i.test(s.url) && !have[s.url]) { have[s.url] = 1; out.push({ title: String(s.title || s.url), url: String(s.url) }); } });
    return out;
  }
  // 網路搜尋未執行時的小字（X-Search-Status）
  function searchStatusNote(status) {
    var st = String(status || '');
    if (!st || st === 'off' || st === 'ok' || st === 'cached' || st === 'reused') return '';
    if (st === 'no_key') return '網路搜尋未執行：未設定搜尋 Key（設定 →「網路搜尋」）';
    if (st === 'skipped') return '網路搜尋未執行：訊息太短或不需要搜尋';
    if (st === 'timeout') return '網路搜尋失敗：逾時';
    var m = /^search_http_(\d+)$/.exec(st);
    if (m) return '網路搜尋失敗：搜尋服務回應 HTTP ' + m[1] + (m[1] === '401' || m[1] === '403' ? '（Key 無效）' : (m[1] === '429' || m[1] === '402' || m[1] === '432' ? '（額度用完或過於頻繁）' : ''));
    return '網路搜尋失敗：' + st;
  }
  function showSearchStatus(contentCol, status) {
    var text = searchStatusNote(status);
    if (!text || !contentCol) return;
    var note = document.createElement('div');
    note.className = 'msg-time search-status-note';
    note.textContent = text;
    contentCol.appendChild(note);
  }
  async function runToolLoop(basePayload, firstText, firstCalls, contentCol, textContainer, searchCtx) {
    var turns = [], roundMid = '';
    var seen = {}; // 同一輪問答的工具呼叫去重：key → 先前結果
    var text = firstText, calls = firstCalls, col = contentCol, tc = textContainer, resp = null, srcs = null;
    var agentId = basePayload.agent_id || undefined;
    for (var round = 0; calls.length; round++) {
      var results = [];
      for (var i = 0; i < calls.length; i++) {
        var c = calls[i];
        if (!c.id) c.id = 'call_' + round + '_' + i;
        // 工具規則：不允許一次呼叫多個工具時，只執行第一個
        if (i > 0 && !toolRun.parallel) { results.push({ id: c.id, content: '一次只能執行一個工具；請根據第一個工具的結果再決定下一步。' }); continue; }
        var key = toolCallKey(c.name, c.arguments);
        var pol = toolPolicy(c.name);
        var dedupe = pol === 'auto' || isAutoTool(c.name) || !!DOC_WRITE_TOOLS[c.name];
        if (pol === 'auto') {
          // 唯讀文件工具：不顯示確認卡，只留一行小字（工具名＋重點參數）
          var label = toolCallLabel(c.name, c.arguments);
          var line = document.createElement('div');
          line.className = 'settings-hint doc-tool-line';
          line.textContent = label + '…';
          if (col) col.appendChild(line);
          if (seen[key]) {
            results.push({ id: c.id, content: DUP_TOOL_NOTE });
            line.textContent = label + ' → 重複呼叫，沿用先前結果';
            continue;
          }
          try {
            var ra = await storeFetch('POST', '/api/tools/call', { name: c.name, arguments: c.arguments, agent_id: agentId });
            results.push({ id: c.id, content: (ra.result.is_error ? '工具回報錯誤：' : '') + ra.result.content });
            line.textContent = label + ' → ' + (ra.result.summary || (ra.result.is_error ? '工具回報錯誤。' : '完成'));
            if (!ra.result.is_error) seen[key] = 1;
            if (!ra.result.is_error && ra.result.project) applyServerProject(ra.result.project);
            // Agent 設為「自動執行」的寫入工具：同樣更新本機文件快取
            if (!ra.result.is_error && ra.result.item) applyServerDoc(ra.result.item);
            if (!ra.result.is_error && ra.result.deleted_id) removeLocalDoc(ra.result.deleted_id);
            // 網路搜尋結果的來源：併入回答下方的來源框（之後只顯示回答中實際引用的）
            if (!ra.result.is_error && Array.isArray(ra.result.sources)) srcs = mergeSources(srcs, ra.result.sources);
          } catch(e) {
            results.push({ id: c.id, content: '工具執行失敗：' + (e.message || '') });
            line.textContent = label + ' → 執行失敗：' + (e.message || '');
          }
          continue;
        }
        if (dedupe && seen[key]) {
          // docs__save 相同內容：不再詢問、不重複寫入
          var dl = document.createElement('div');
          dl.className = 'settings-hint doc-tool-line';
          dl.textContent = toolCallLabel(c.name, c.arguments) + ' → 重複呼叫，未再執行';
          if (col) col.appendChild(dl);
          results.push({ id: c.id, content: seen[key] === 'denied' ? '使用者已拒絕過相同的呼叫，請不要再嘗試，直接回答使用者。' : DUP_TOOL_NOTE });
          continue;
        }
        var ans = await askToolPermission(col, c);
        var note = document.createElement('div');
        note.className = 'settings-hint';
        if (ans.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
        if (!ans.allowed) {
          results.push({ id: c.id, content: '使用者拒絕執行這個工具。' });
          note.textContent = '已拒絕。';
          if (dedupe) seen[key] = 'denied';
        } else {
          note.textContent = '執行中…';
          ans.box.appendChild(note);
          try {
            var r = await storeFetch('POST', '/api/tools/call', { name: c.name, arguments: c.arguments, agent_id: agentId });
            results.push({ id: c.id, content: (r.result.is_error ? '工具回報錯誤：' : '') + r.result.content });
            note.textContent = r.result.is_error ? ('工具回報錯誤' + (r.result.content ? '：' + String(r.result.content).slice(0, 200) : '。')) : (r.result.summary || '已執行。');
            if (!r.result.is_error && r.result.item) applyServerDoc(r.result.item);
            if (!r.result.is_error && r.result.deleted_id) removeLocalDoc(r.result.deleted_id);
            if (dedupe && !r.result.is_error) seen[key] = 1;
          } catch(e) {
            results.push({ id: c.id, content: '工具執行失敗：' + (e.message || '') });
            note.textContent = '執行失敗：' + (e.message || '');
          }
        }
        if (!note.parentNode) ans.box.appendChild(note);
      }
      turns.push({ content: text || '', tool_calls: calls.map(function(c) { return { id: c.id, name: c.name, arguments: c.arguments || '{}' }; }), results: results });
      // 已用完回合：最後這次請求不送工具，伺服器把工具結果轉成文字並要求直接回答
      var lastRound = round >= Math.min(MAX_TOOL_ROUNDS_CAP, toolRun.maxRounds || MAX_TOOL_ROUNDS) - 1;
      roundMid = newMid();
      // 沿用首輪的 search_web；首輪搜尋結果（search_context）一起送回，伺服器不重新搜尋（不重複計費）
      var payload2 = Object.assign({}, basePayload, { tool_turns: turns, search_web: !!basePayload.search_web });
      if (basePayload.search_web && searchCtx && searchCtx.length) payload2.search_context = searchCtx;
      else delete payload2.search_context;
      if (lastRound) { payload2.use_tools = false; payload2.tools_exhausted = true; }
      if (basePayload.persist) payload2.persist = Object.assign({}, basePayload.persist, { user: null, assistant_mid: roundMid });
      var dom = addMessageToDOM('ai', '');
      col = dom.contentCol; tc = dom.textContainer;
      if (tc) tc.innerHTML = '<span class="pulse-cursor"></span>';
      var out = await streamToolRound(payload2, tc);
      resp = out.resp; text = out.text; calls = out.calls;
      readToolHeaders(resp);
      if (lastRound) {
        calls = [];
        if (!text.trim()) {
          text = '（模型在工具使用次數用完後沒有給出回答。）';
          if (tc) tc.innerHTML = '<p class="settings-hint tool-final-error">' + escapeHtml(text) + '</p>';
        }
        break;
      }
      if (calls.length && text) { chats[currentChatId].messages.push({ role: 'ai', content: text, sources: [], at: Date.now(), mid: roundMid }); saveChats(); }
    }
    return { text: text, contentCol: col, textContainer: tc, response: resp, sources: srcs, mid: roundMid };
  }
  function citedSources(list, text) {
    var body = String(text || '').toLowerCase();
    return (list || []).filter(function(s) {
      var u = String(s && s.url || '').toLowerCase().replace(/\/+$/, '');
      if (!u) return false;
      if (body.indexOf(u) >= 0) return true;
      var host = u.replace(/^https?:\/\//, '').split('/')[0].replace(/^www\./, '');
      return !!host && body.indexOf(host) >= 0;
    });
  }
