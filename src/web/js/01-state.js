  var currentChatId = Date.now().toString();
  var chats = {};
  try {
    var raw = localStorage.getItem('ta_ai_chats');
    if (raw) chats = JSON.parse(raw);
    if (!chats || typeof chats !== 'object' || Array.isArray(chats)) chats = {};
  } catch(e) { chats = {}; }

  var isGenerating = false;
  var isWebSearch = localStorage.getItem('ta_auto_search') === '1';
  var isImageMode = false;
  var currentLength = localStorage.getItem('ta_len_mode') || 'normal';
  var attachedFile = null;
  var currentUser = { name: 'Owner' };
  var authToken = 'cookie';
  (function consumeSocialCallback() {
    try {
      var params = new URLSearchParams(location.search);
      var state = params.get('state') || '';
      if (params.get('auth') !== 'x_callback' && state.indexOf('x_oauth_') !== 0) return;
      var code = params.get('code');
      history.replaceState({}, document.title, '/');
      if (!code) return;
      fetch('/api/auth/x', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code, redirectUri: location.origin + '/?auth=x_callback' })
      }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          if (!res.ok || !res.d.token) return;
          localStorage.setItem('personal_ai_token', res.d.token);
          localStorage.setItem('personal_ai_user', JSON.stringify(res.d.user));
          location.reload();
        }).catch(function () {});
    } catch (e) {}
  })();
  var knowledge = [];
  try {
    var rawK = localStorage.getItem('ta_knowledge');
    if (rawK) knowledge = JSON.parse(rawK);
    if (!Array.isArray(knowledge)) knowledge = [];
  } catch(e) { knowledge = []; }
  var customProviders = [];
  try {
    var rawC = localStorage.getItem('ta_providers');
    if (rawC) customProviders = JSON.parse(rawC);
    if (!Array.isArray(customProviders)) customProviders = [];
  } catch(e) { customProviders = []; }

  var documents = [];
  try {
    var rawD = localStorage.getItem('ta_documents');
    if (rawD) documents = JSON.parse(rawD);
    if (!Array.isArray(documents)) documents = [];
  } catch(e) { documents = []; }
  if (!documents.length && knowledge.length) {
    documents = knowledge.map(function(k, i) {
      return { id: 'doc_mig_' + i, title: k.title || 'Nota', content: k.content || '', type: 'note', created: Date.now(), projectId: null };
    });
  }

  var projects = [];
  try {
    var rawP = localStorage.getItem('ta_projects');
    if (rawP) projects = JSON.parse(rawP);
    if (!Array.isArray(projects)) projects = [];
  } catch(e) { projects = []; }
  var currentProjectId = null;
  try {
    var savedProj = localStorage.getItem('ta_project_active');
    if (savedProj && projects.some(function(p) { return p && p.id === savedProj; })) currentProjectId = savedProj;
  } catch(eAp) {}
  var sidebarView = 'chats';
  var publishedArtifacts = [];
  var abortCtl = null;
  // 沒有預設模型：使用者在設定選了才有（provider_id + model）
  var selectedModel = localStorage.getItem('ta_model') || '';
  try { localStorage.removeItem('ta_custom_key'); } catch(e) {} // 舊版瀏覽器 BYOK 欄位已移除
  // 沒有內建模型：舊的瀏覽器模式只列使用者自己加的模型（ensureModel）。
  var MODELS = [];
  var NO_MODEL_MSG = '請先在設定中新增供應商並選擇模型';
  var PROVIDERS_KEY = 'ta_providers_v1';
  var PROVIDER_ACTIVE_KEY = 'ta_provider_active';
  // 伺服器模式（Netlify + Neon）：供應商與 Key 存在伺服器（Key 加密、不回傳），模型選單依供應商分組。
  // 環境變數供應商（id env-N，source 'env'）唯讀：Key 只在伺服器環境變數，面板只顯示名稱、Base URL 與模型。
  var SERVER_PROVIDERS = [];   // [{id, name, base_url, has_key, api_key_hint, source, readonly, models:[{model_id, display_name}], embed_models:[...]}]
  var MODEL_GROUPS = [];       // [{provider:{id,name,source,readonly,has_key}, models:[{id,name}]}]（只有聊天模型）
  var ENV_PROVIDER_ERRORS = []; // [{index, error}]：PROVIDER_N_* 設定錯誤
  var selectedProviderId = '';
  try { selectedProviderId = localStorage.getItem(PROVIDER_ACTIVE_KEY) || ''; } catch(e) {}
  function serverMode() { return !!(syncMeta && syncMeta.enabled); }
  function findModel(pid, mid) {
    for (var i = 0; i < MODEL_GROUPS.length; i++) {
      var g = MODEL_GROUPS[i];
      if (g.provider.id !== pid) continue;
      for (var j = 0; j < g.models.length; j++) if (g.models[j].id === mid) return { group: g, model: g.models[j] };
    }
    return null;
  }
  async function loadServerProviders() {
    if (!serverMode()) return;
    var r = await storeFetch('GET', '/api/providers');
    SERVER_PROVIDERS = Array.isArray(r.providers) ? r.providers : [];
    ENV_PROVIDER_ERRORS = Array.isArray(r.env_errors) ? r.env_errors : [];
    var g = await storeFetch('GET', '/api/models/grouped');
    MODEL_GROUPS = Array.isArray(g.groups) ? g.groups : [];
    // 不自動選模型：預設模型由使用者在設定中選擇
    refreshProviderSelect();
    renderModelPicker();
    fillDefaultModelSelect();
  }
  function readProviders() {
    if (serverMode()) {
      return SERVER_PROVIDERS.map(function(p) {
        return { id: p.id, name: p.name, baseUrl: p.base_url, apiKey: '', hasKey: !!p.has_key, keyHint: p.api_key_hint || '',
          readonly: !!p.readonly, source: p.source || 'db', note: p.note || '',
          models: (p.models || []).map(function(m) { return m.model_id; }), model: p.models && p.models[0] ? p.models[0].model_id : '',
          embedModels: (p.embed_models || []).map(function(m) { return m.model_id; }) };
      });
    }
    try {
      var list = JSON.parse(localStorage.getItem(PROVIDERS_KEY) || '[]');
      return Array.isArray(list) ? list.filter(function(p) { return p && p.id && p.baseUrl; }) : [];
    } catch(e) { return []; }
  }
  function writeProviders(list) {
    try { localStorage.setItem(PROVIDERS_KEY, JSON.stringify(list)); } catch(e) {}
  }
  function providerById(id) {
    var list = readProviders();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  // 只用於舊的「瀏覽器保存 Key」模式；伺服器模式回傳 null，聊天改送 provider_id。
  function activeProvider() {
    if (serverMode()) return null;
    var list = readProviders();
    if (!list.length) return null;
    var id = localStorage.getItem(PROVIDER_ACTIVE_KEY) || '';
    return providerById(id) || list[0];
  }
  function ensureModel(id) {
    if (!id || serverMode()) return;
    for (var i = 0; i < MODELS.length; i++) if (MODELS[i].id === id) return;
    MODELS.push({ id: id, name: id, desc: '' });
  }
  function parseModelList(text) {
    var seen = {}, out = [];
    String(text || '').split(/[,\n]/).forEach(function(s) { s = s.trim(); if (s && !seen[s] && s.length <= 200) { seen[s] = true; out.push(s); } });
    return out.slice(0, 200);
  }
