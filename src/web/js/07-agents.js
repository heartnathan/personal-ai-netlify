  // ── Agent／角色（settings.agents、active_agent；權限由伺服器執行）──────────────────────
  var AGENTS = [];                         // /api/agents 的合併清單（內建＋覆寫、自訂）
  var AGENTS_SETTING = { overrides: {}, custom: [] }; // 原始設定（儲存時整份送回）
  var AGENT_TOOLS = { tools: [], servers: [] };       // 工具與 MCP 伺服器（個別權限用）
  var agentEditingId = '';                 // '' 未編輯；其他＝編輯中的 Agent id（新增時先建立自訂 Agent）
  var PERM_GROUP_LABEL = { web: '網路搜尋（web__search）', fetch: '讀取網頁（fetch 類工具）', docs_read: '文件工具：讀取', docs_write: '文件工具：寫入（新增／修改／刪除／建立資料夾）', mcp: '其他 MCP 工具' };
  var PERM_LABEL = { auto: '自動執行', ask: '每次詢問', deny: '禁止' };
  function agentLang() { try { return (window.TA && TA.lang) ? TA.lang() : 'zh-TW'; } catch(e) { return 'zh-TW'; } }
  function agentById(id) { for (var i = 0; i < AGENTS.length; i++) if (AGENTS[i].id === id) return AGENTS[i]; return null; }
  // 舊版本機「自訂角色」文字：第一次載入伺服器 Agent 時轉成自訂 Agent（只做一次）
  async function migrateLegacyCustomRole() {
    var text = '', role = '';
    try { role = localStorage.getItem('ta_prompt_role') || ''; text = (localStorage.getItem('ta_prompt_role_custom') || '').trim(); } catch(e) {}
    if (!text || localStorage.getItem('ta_custom_role_migrated') === '1') return false;
    var id = 'legacy-custom';
    if (!AGENTS_SETTING.custom.some(function(c) { return c.id === id; })) {
      AGENTS_SETTING.custom.push({ id: id, name: '自訂角色', icon: '✨', prompt: text.slice(0, 8000), permissions: {} });
      try {
        var r = await storeFetch('PUT', '/api/agents', { custom: AGENTS_SETTING.custom, lang: agentLang(), active_agent: role === 'custom' ? id : undefined });
        try { localStorage.setItem('ta_custom_role_migrated', '1'); if (role === 'custom') localStorage.setItem('ta_prompt_role', id); } catch(e) {}
        applyAgentsPayload(r, true);
        return true;
      } catch(e) { return false; }
    }
    return false;
  }
  function applyAgentsPayload(r, skipMigrate) {
    AGENTS = Array.isArray(r.agents) ? r.agents : [];
    AGENTS_SETTING = r.setting && typeof r.setting === 'object' ? r.setting : { overrides: {}, custom: [] };
    if (!AGENTS_SETTING.overrides) AGENTS_SETTING.overrides = {};
    if (!Array.isArray(AGENTS_SETTING.custom)) AGENTS_SETTING.custom = [];
    // 輸入框角色選單與專案預設角色改用伺服器清單
    if (window.TAP && TAP.setAgents) TAP.setAgents(AGENTS, r.active_agent);
    else window.TA_PENDING_AGENTS = { agents: AGENTS, active: r.active_agent };
    if (!skipMigrate) migrateLegacyCustomRole();
  }
  async function loadAgentsForComposer() {
    if (!serverMode()) return;
    try { applyAgentsPayload(await storeFetch('GET', '/api/agents?lang=' + encodeURIComponent(agentLang()))); } catch(e) { reportError('loadAgents', e); }
  }
  // 輸入框切換角色：記到伺服器（跨裝置），有預設模型就切換過去
  window.TA_AGENT_CHANGED = function(id) {
    if (!serverMode()) return;
    storeFetch('PUT', '/api/agents', { active_agent: id }).catch(function() {});
    var a = agentById(id);
    if (a && a.model && findModel(a.model.provider_id, a.model.model_id)) setModel(a.model.provider_id + '|' + a.model.model_id);
    renderAgentList();
  };
  window.TA_OPEN_AGENTS = function() { openSettingsModal('pane-agents'); };
  function setAgentStatus(text, bad) { p5Status('agent-status', text, !!bad); }
  function permSummary(a) {
    var g = (a.permissions && a.permissions.groups) || {};
    var deny = Object.keys(g).filter(function(k) { return g[k] === 'deny'; }).map(function(k) { return PERM_GROUP_LABEL[k].split('（')[0]; });
    var auto = Object.keys(g).filter(function(k) { return g[k] === 'auto' && (k === 'docs_write' || k === 'mcp' || k === 'fetch'); }).map(function(k) { return PERM_GROUP_LABEL[k].split('（')[0]; });
    var out = [];
    if (deny.length) out.push('禁止：' + deny.join('、'));
    if (auto.length) out.push('自動：' + auto.join('、'));
    return out.join('　');
  }
  function renderAgentList() {
    var box = document.getElementById('agent-list');
    if (!box) return;
    if (!serverMode()) { box.innerHTML = '<p class="settings-hint">需要伺服器儲存（DATABASE_URL）才能管理 Agent 與權限。</p>'; return; }
    var active = window.TAP && TAP._ && TAP._.currentRoleId ? TAP._.currentRoleId() : '';
    box.innerHTML = AGENTS.map(function(a) {
      var tags = '<span class="prov-tag">' + (a.builtin ? '內建' : '自訂') + '</span>' + (a.builtin && a.customized ? '<span class="prov-tag">已修改</span>' : '') +
        (a.id === active ? '<span class="prov-tag">使用中</span>' : '') + (a.hidden ? '<span class="prov-tag">已隱藏</span>' : '');
      var sub = [String(a.prompt || '（不加系統提示）').replace(/\s+/g, ' ').slice(0, 60), permSummary(a)].filter(Boolean).join('　·　');
      return '<div class="prov-card' + (a.id === agentEditingId ? ' active' : '') + (a.hidden ? ' off' : '') + '" role="listitem" tabindex="0" data-agent-id="' + escapeHtml(a.id) + '">' +
        '<div style="font-size:1.2rem;width:28px;text-align:center">' + escapeHtml(a.icon || '🤖') + '</div>' +
        '<div class="prov-card-main"><div class="prov-card-name">' + escapeHtml(a.name) + ' ' + tags + '</div><div class="prov-card-sub">' + escapeHtml(sub) + '</div></div></div>';
    }).join('');
  }
  function agentModelOptions(sel, current) {
    if (!sel) return;
    var cur = current ? current.provider_id + '|' + current.model_id : '';
    var html = '<option value="">不指定（沿用目前選的模型）</option>';
    var found = !cur;
    MODEL_GROUPS.forEach(function(g) {
      if (!g.models.length) return;
      html += '<optgroup label="' + escapeHtml(g.provider.name) + '">' + g.models.map(function(m) {
        var v = g.provider.id + '|' + m.id;
        if (v === cur) found = true;
        return '<option value="' + escapeHtml(v) + '"' + (v === cur ? ' selected' : '') + '>' + escapeHtml(m.name) + (m.caps && m.caps.vision ? ' 👁' : '') + '</option>';
      }).join('') + '</optgroup>';
    });
    if (!found) html += '<option value="' + escapeHtml(cur) + '" selected>' + escapeHtml(current.model_id) + '（已不在清單）</option>';
    sel.innerHTML = html;
  }
  function permSelect(attr, key, value, allowInherit) {
    var opts = (allowInherit ? [['', '依群組設定']] : []).concat([['auto', PERM_LABEL.auto], ['ask', PERM_LABEL.ask], ['deny', PERM_LABEL.deny]]);
    return '<select class="form-input" ' + attr + '="' + escapeHtml(key) + '">' + opts.map(function(o) { return '<option value="' + o[0] + '"' + ((value || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>';
  }
  function openAgentEditor(id) {
    agentEditingId = id || '';
    renderAgentList();
    var ed = document.getElementById('agent-editor');
    if (ed) ed.hidden = !agentEditingId;
    var a = agentById(agentEditingId);
    if (!a) return;
    var set = function(elId, v) { var el = document.getElementById(elId); if (el) el.value = v == null ? '' : v; };
    set('agent-icon', a.icon || '');
    set('agent-name', a.name || '');
    set('agent-prompt', a.prompt || '');
    set('agent-temp', a.temperature == null ? '' : a.temperature);
    set('agent-effort', a.effort || '');
    set('agent-tool-rule', a.tool_rule || '');
    agentModelOptions(document.getElementById('agent-model'), a.model);
    var title = document.getElementById('agent-editor-title');
    if (title) title.textContent = (a.builtin ? '內建角色：' : '自訂 Agent：') + a.name;
    var reset = document.getElementById('agent-reset-btn'); if (reset) reset.hidden = !a.builtin;
    var del = document.getElementById('agent-delete-btn'); if (del) del.hidden = !!a.builtin;
    var perms = a.permissions || { groups: {}, mcp: {}, tools: {} };
    var pBox = document.getElementById('agent-perms');
    if (pBox) {
      pBox.innerHTML = ['web', 'fetch', 'docs_read', 'docs_write', 'mcp'].map(function(g) {
        return '<div class="agent-perm-row"><span>' + escapeHtml(PERM_GROUP_LABEL[g]) + '</span>' + permSelect('data-perm-group', g, (perms.groups || {})[g] || 'ask', false) + '</div>';
      }).join('') + (AGENT_TOOLS.servers || []).map(function(sv) {
        return '<div class="agent-perm-row"><span>MCP：' + escapeHtml(sv.name) + '</span>' + permSelect('data-perm-mcp', sv.id, (perms.mcp || {})[sv.id] || '', true) + '</div>';
      }).join('');
    }
    var tBox = document.getElementById('agent-tool-perms');
    if (tBox) {
      var tools = AGENT_TOOLS.tools || [];
      tBox.innerHTML = tools.length ? tools.map(function(t) {
        return '<div class="agent-perm-row"><span title="' + escapeHtml(t.description || '') + '">' + escapeHtml(t.name) + '　<small class="settings-hint">' + escapeHtml(t.server_name || '') + '</small></span>' + permSelect('data-perm-tool', t.name, (perms.tools || {})[t.name] || '', true) + '</div>';
      }).join('') : '<p class="settings-hint">目前沒有可用的工具。</p>';
    }
    setAgentStatus('', false);
  }
  function agentEditorValues() {
    var get = function(id) { var el = document.getElementById(id); return el ? el.value : ''; };
    var groups = {}, mcp = {}, tools = {};
    document.querySelectorAll('#agent-perms [data-perm-group]').forEach(function(s) { groups[s.getAttribute('data-perm-group')] = s.value; });
    document.querySelectorAll('#agent-perms [data-perm-mcp]').forEach(function(s) { if (s.value) mcp[s.getAttribute('data-perm-mcp')] = s.value; });
    document.querySelectorAll('#agent-tool-perms [data-perm-tool]').forEach(function(s) { if (s.value) tools[s.getAttribute('data-perm-tool')] = s.value; });
    var mv = get('agent-model');
    var bar = mv.indexOf('|');
    var temp = get('agent-temp').trim();
    return {
      name: get('agent-name').trim().slice(0, 60), icon: get('agent-icon').trim().slice(0, 8), prompt: get('agent-prompt'),
      model: bar > 0 ? { provider_id: mv.slice(0, bar), model_id: mv.slice(bar + 1) } : null,
      temperature: temp === '' ? null : Math.min(2, Math.max(0, Number(temp) || 0)),
      effort: get('agent-effort'), tool_rule: get('agent-tool-rule'),
      permissions: { groups: groups, mcp: mcp, tools: tools }
    };
  }
  async function putAgents(extra, msg) {
    try {
      var r = await storeFetch('PUT', '/api/agents', Object.assign({ overrides: AGENTS_SETTING.overrides, custom: AGENTS_SETTING.custom, lang: agentLang() }, extra || {}));
      applyAgentsPayload(r);
      renderAgentList();
      if (agentEditingId && agentById(agentEditingId)) openAgentEditor(agentEditingId); else openAgentEditor('');
      setAgentStatus(msg || '已儲存', false);
    } catch(e) { setAgentStatus('儲存失敗：' + (e.message || ''), true); }
  }
  async function saveAgent() {
    var a = agentById(agentEditingId);
    if (!a) return;
    var v = agentEditorValues();
    if (a.builtin) {
      var o = { permissions: v.permissions, model: v.model, temperature: v.temperature, effort: v.effort, tool_rule: v.tool_rule };
      if (v.name && v.name !== a.default_name) o.name = v.name;
      if (v.icon) o.icon = v.icon;
      if (v.prompt !== a.default_prompt) o.prompt = v.prompt;
      AGENTS_SETTING.overrides[a.id] = o;
    } else {
      if (!v.name) { setAgentStatus('請輸入名稱', true); return; }
      AGENTS_SETTING.custom = AGENTS_SETTING.custom.map(function(c) { return c.id === a.id ? Object.assign({ id: a.id }, v) : c; });
    }
    await putAgents(null, '已儲存：' + (v.name || a.name));
  }
  function newAgentId() { return 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); }
  async function createAgent(from) {
    var base = from || { name: '新 Agent', icon: '🤖', prompt: '', model: null, temperature: null, effort: '', tool_rule: '', permissions: {} };
    var id = newAgentId();
    AGENTS_SETTING.custom.push(Object.assign({}, base, { id: id }));
    agentEditingId = id;
    await putAgents(null, from ? '已複製，可以開始修改。' : '已新增 Agent，填好名稱與系統提示後按「儲存」。');
  }
  async function agentButtons(ev) {
    var id = ev.target && ev.target.id;
    var a = agentById(agentEditingId);
    if (id === 'agent-new-btn') return createAgent(null);
    if (id === 'agent-back-btn') return openAgentEditor('');
    if (!a) return;
    if (id === 'agent-save-btn') return saveAgent();
    if (id === 'agent-dup-btn') { var v = agentEditorValues(); v.name = (v.name || a.name) + '（副本）'; return createAgent(v); }
    if (id === 'agent-reset-btn' && a.builtin) {
      if (!window.confirm('把「' + a.name + '」還原成預設？')) return;
      delete AGENTS_SETTING.overrides[a.id];
      return putAgents(null, '已還原預設');
    }
    if (id === 'agent-delete-btn' && !a.builtin) {
      if (!window.confirm('刪除 Agent「' + a.name + '」？')) return;
      AGENTS_SETTING.custom = AGENTS_SETTING.custom.filter(function(c) { return c.id !== a.id; });
      agentEditingId = '';
      return putAgents(null, '已刪除');
    }
  }
  async function loadAgentsPane() {
    var box = document.getElementById('agent-list');
    if (!box) return;
    var nb = document.getElementById('agent-new-btn'); if (nb) nb.disabled = !serverMode();
    if (!serverMode()) { renderAgentList(); return; }
    try {
      var r = await storeFetch('GET', '/api/agents?lang=' + encodeURIComponent(agentLang()));
      applyAgentsPayload(r);
      try { var tp = await storeFetch('GET', '/api/tool-policy'); AGENT_TOOLS = { tools: tp.tools || [], servers: tp.servers || [] }; } catch(e2) {}
      renderAgentList();
      if (agentEditingId && agentById(agentEditingId)) openAgentEditor(agentEditingId);
    } catch(e) { setAgentStatus('讀取失敗：' + (e.message || ''), true); }
  }
  function initAgentsUI() {
    var list = document.getElementById('agent-list');
    if (list && !list._bound) {
      list._bound = true;
      list.addEventListener('click', function(ev) { var c = ev.target.closest && ev.target.closest('[data-agent-id]'); if (c) openAgentEditor(c.getAttribute('data-agent-id')); });
      list.addEventListener('keydown', function(ev) { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.getAttribute('data-agent-id')) { ev.preventDefault(); openAgentEditor(ev.target.getAttribute('data-agent-id')); } });
    }
    ['agent-new-btn', 'agent-back-btn', 'agent-save-btn', 'agent-dup-btn', 'agent-reset-btn', 'agent-delete-btn'].forEach(function(id) {
      var el = document.getElementById(id); if (el) el.addEventListener('click', agentButtons);
    });
  }

