  function setGenerating(on) {
    isGenerating = on;
    var sendBtn = document.getElementById('send-btn');
    if (!sendBtn) return;
    sendBtn.innerHTML = on ? STOP_ICON : SEND_ICON;
    sendBtn.title = on ? t('stopGen') : t('send');
    sendBtn.classList.toggle('stopping', !!on);
    sendBtn.disabled = false;
  }
  function abortGeneration() {
    if (abortCtl) abortCtl.abort();
  }
  var NO_VISION_MSG = '目前模型不支援圖片，請改選有 👁 的模型';
  // 目前模型是否支援影像輸入（模型能力 caps.vision；本機模式交給伺服器判斷）
  function currentModelVision() {
    if (!serverMode() || !MODEL_GROUPS.length) return true;
    var f = findModel(selectedProviderId, selectedModel);
    return !!(f && f.model.caps && f.model.caps.vision);
  }
  // 目前 Agent（伺服器模式且角色清單來自伺服器時才送 agent_id）
  function currentAgentId() {
    try { return serverMode() && window.TAP && TAP.agentId ? (TAP.agentId() || '') : ''; } catch(e) { return ''; }
  }
  function modelCapsHtml(m) {
    var c = m && m.caps;
    if (!c) return '';
    var out = '';
    if (c.vision) out += '<span class="model-cap" title="支援圖片輸入">👁 視覺</span>';
    if (c.tools === false) out += '<span class="model-cap" title="不支援工具呼叫">🛠✕</span>';
    if (c.reasoning === false) out += '<span class="model-cap" title="不送推理參數">🧠✕</span>';
    return out;
  }
  // 已附加圖片但換成不支援視覺的模型：提示使用者
  function paintVisionNotice() {
    var host = document.getElementById('attached-badge');
    var note = document.getElementById('vision-notice');
    var need = !!(attachedFile && attachedFile.kind === 'image' && !currentModelVision());
    if (!need) { if (note) note.remove(); return; }
    if (!note && host && host.parentNode) {
      note = document.createElement('div');
      note.id = 'vision-notice';
      note.className = 'vision-notice';
      note.setAttribute('role', 'alert');
      host.parentNode.insertBefore(note, host.nextSibling);
    }
    if (note) note.textContent = NO_VISION_MSG;
  }
  function currentModelMeta() {
    if (MODEL_GROUPS.length) {
      var f = findModel(selectedProviderId, selectedModel);
      if (f) return { id: f.model.id, name: f.model.name, desc: f.group.provider.name };
    }
    if (serverMode() || !selectedModel) return { id: '', name: '選擇模型', desc: '' };
    for (var i = 0; i < MODELS.length; i++) if (MODELS[i].id === selectedModel) return MODELS[i];
    return { id: selectedModel, name: selectedModel, desc: '' };
  }
  function renderModelPicker() {
    var label = document.getElementById('model-picker-label');
    var menu = document.getElementById('model-menu');
    var meta = currentModelMeta();
    if (label) label.textContent = meta.name;
    if (!menu) return;
    if (MODEL_GROUPS.length) {
      // 依供應商分組：每個環境變數供應商與設定面板供應商各自一組（沒有內建組）
      menu.innerHTML = MODEL_GROUPS.map(function(g) {
        var head = '<div class="model-group-label" role="presentation">' + escapeHtml(g.provider.name) + (g.provider.has_key ? '' : ' · 無 Key') + '</div>';
        if (!g.models.length) return head + '<div class="model-option-desc model-group-empty">尚未設定模型</div>';
        return head + g.models.map(function(m) {
          var active = g.provider.id === selectedProviderId && m.id === selectedModel;
          var desc = m.name !== m.id ? m.id : '';
          return '<button type="button" class="model-option' + (active ? ' active' : '') + '" data-model="' + escapeHtml(g.provider.id + '|' + m.id) + '" role="option">' +
            '<div class="model-option-name">' + escapeHtml(m.name) + modelCapsHtml(m) + '</div>' + (desc ? '<div class="model-option-desc">' + escapeHtml(desc) + '</div>' : '') + '</button>';
        }).join('');
      }).join('');
      return;
    }
    if (!MODELS.length) { menu.innerHTML = '<div class="model-option-desc model-group-empty">' + escapeHtml(NO_MODEL_MSG) + '</div>'; return; }
    menu.innerHTML = MODELS.map(function(m) {
      return '<button type="button" class="model-option' + (m.id === selectedModel ? ' active' : '') + '" data-model="' + escapeHtml(m.id) + '" role="option">' +
        '<div class="model-option-name">' + escapeHtml(m.name) + '</div>' +
        (m.desc ? '<div class="model-option-desc">' + escapeHtml(m.desc) + '</div>' : '') + '</button>';
    }).join('');
  }
  function setModel(id) {
    id = String(id || '');
    var bar = id.indexOf('|');
    if (bar > 0) {
      selectedProviderId = id.slice(0, bar);
      id = id.slice(bar + 1);
      try { localStorage.setItem(PROVIDER_ACTIVE_KEY, selectedProviderId); } catch(e) {}
    }
    selectedModel = id;
    try { localStorage.setItem('ta_model', id); } catch(e) {}
    scheduleSync();
    renderModelPicker();
    try { paintVisionNotice(); } catch(e) {}
    var picker = document.getElementById('model-picker');
    if (picker) picker.classList.remove('open');
    var btn = document.getElementById('model-picker-btn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }
  function fillDefaultModelSelect() {
    var modelSel = document.getElementById('set-default-model');
    if (!modelSel) return;
    if (MODEL_GROUPS.length) {
      var hasSel = !!findModel(selectedProviderId, selectedModel);
      modelSel.innerHTML = (hasSel ? '' : '<option value="" selected>— 請選擇模型 —</option>') + MODEL_GROUPS.filter(function(g) { return g.models.length; }).map(function(g) {
        return '<optgroup label="' + escapeHtml(g.provider.name) + '">' + g.models.map(function(m) {
          var v = g.provider.id + '|' + m.id;
          var sel = g.provider.id === selectedProviderId && m.id === selectedModel;
          return '<option value="' + escapeHtml(v) + '"' + (sel ? ' selected' : '') + '>' + escapeHtml(m.name) + '</option>';
        }).join('') + '</optgroup>';
      }).join('');
      return;
    }
    if (!MODELS.length) { modelSel.innerHTML = '<option value="">尚未設定供應商</option>'; return; }
    modelSel.innerHTML = MODELS.map(function(m) {
      return '<option value="' + escapeHtml(m.id) + '"' + (m.id === selectedModel ? ' selected' : '') + '>' + escapeHtml(m.name) + '</option>';
    }).join('');
  }
  function applyI18n() {
    document.querySelectorAll('[data-i18n]').forEach(function(el) {
      var k = el.getAttribute('data-i18n');
      var attr = el.getAttribute('data-i18n-attr');
      if (attr) {
        el.setAttribute(attr, t(k));
        if (attr === 'title') el.setAttribute('aria-label', t(k));
      } else el.textContent = t(k);
    });
    try { if (window.TAP && TAP.localizeRewrite) TAP.localizeRewrite(); } catch (e) {}
    try { localizeDockMenu(); } catch (e) {}
    renderModelPicker();
    var chat = chats[currentChatId];
    if (currentProjectId && (!chat || !chat.messages || !chat.messages.length) && projectChatKey(currentProjectId)) openProjectChat(currentProjectId);
    else if (!chat || !chat.messages || !chat.messages.length) loadChatView();
    renderSidebar();
    updateUserUI();
    fillLangSelect();
  }
  window.TA_applyI18n = applyI18n;
  function fillLangSelect() {
    if (!window.TA || !TA.mountPicker) return;
    TA.mountPicker(document.getElementById('lang-select'));
    TA.mountPicker(document.getElementById('set-lang'));
  }
  function exportChat() {
    var chat = chats[currentChatId];
    if (!chat || !chat.messages || !chat.messages.length) return;
    var md = '# ' + (chat.title || 'Personal AI') + '\n\n';
    chat.messages.forEach(function(m) {
      md += '## ' + (m.role === 'user' ? 'User' : 'Personal AI') + '\n\n' + (m.content || '') + '\n\n';
    });
    var blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (chat.title || 'personal-ai').replace(/[^\w\-]+/g, '_').slice(0, 40) + '.md';
    a.click();
    setTimeout(function() { URL.revokeObjectURL(a.href); }, 1500);
  }
  function commandItems() {
    return [
      { id: 'new', label: t('newChat'), hint: '⌘K', run: startNewChat },
      { id: 'temp', label: t('tempChat'), hint: '⌘⇧N', run: startTempChat },
      { id: 'settings', label: t('settings'), hint: '⌘,', run: function() { openSettingsModal('pane-general'); } },
      { id: 'export', label: t('exportChat'), run: exportChat },
      { id: 'search', label: t('searchPh'), run: function() { if (isDesktop()) setSidebarCollapsed(false); else toggleSidebar(true); showHistorySearch(true); } }
    ];
  }
  function renderCommandPalette(q) {
    var list = document.getElementById('cmd-list');
    if (!list) return;
    q = (q || '').trim().toLowerCase();
    var items = commandItems().filter(function(c) { return !q || (c.label || '').toLowerCase().indexOf(q) !== -1; });
    list.innerHTML = '';
    items.forEach(function(c, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'cmd-item' + (i === 0 ? ' active' : '');
      b.innerHTML = '<span>' + escapeHtml(c.label) + '</span>' + (c.hint ? '<kbd>' + escapeHtml(c.hint) + '</kbd>' : '');
      b.onclick = function() { closeCommandPalette(); c.run(); };
      list.appendChild(b);
    });
  }
  function openCommandPalette() {
    var ov = document.getElementById('cmd-overlay');
    var inp = document.getElementById('cmd-input');
    if (!ov) return;
    ov.classList.add('open');
    renderCommandPalette('');
    if (inp) { inp.value = ''; inp.focus(); }
  }
  function closeCommandPalette() {
    var ov = document.getElementById('cmd-overlay');
    if (ov) ov.classList.remove('open');
  }
  function regenerateLast() {
    if (isGenerating) return;
    var chat = chats[currentChatId];
    if (!chat || !chat.messages || chat.messages.length < 2) return;
    var last = chat.messages[chat.messages.length - 1];
    if (last.role === 'ai' || last.role === 'assistant') chat.messages.pop();
    var userMsg = chat.messages[chat.messages.length - 1];
    if (!userMsg || userMsg.role !== 'user') return;
    chat.messages.pop();
    saveChats();
    var inp = document.getElementById('prompt-input');
    if (inp) inp.value = userMsg.content || '';
    handleSend();
  }
  function editUserAt(index) {
    if (isGenerating || shareReadOnly) return;
    var chat = chats[currentChatId];
    if (!chat || !chat.messages || !chat.messages[index] || chat.messages[index].role !== 'user') return;
    var text = chat.messages[index].content || '';
    chat.messages = chat.messages.slice(0, index);
    saveChats();
    loadChatView();
    var inp = document.getElementById('prompt-input');
    if (inp) {
      inp.value = text;
      autoResize(inp);
      inp.focus();
    }
  }
  function setFeedback(index, value) {
    var chat = chats[currentChatId];
    if (!chat || !chat.messages || !chat.messages[index]) return;
    chat.messages[index].feedback = chat.messages[index].feedback === value ? '' : value;
    saveChats();
    loadChatView();
  }
  function autoResize(el) {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = (el.value.trim() ? Math.min(el.scrollHeight, 180) : 44) + 'px';
  }
  function setLengthMode(mode) {
    currentLength = mode;
    try { localStorage.setItem('ta_len_mode', mode); } catch(e) {}
    ['corto', 'normal', 'extendido'].forEach(function(m) {
      var btn = document.getElementById('len-btn-' + m);
      if (btn) { if (m === mode) btn.classList.add('active'); else btn.classList.remove('active'); }
    });
  }
  var DPM_I18N = {
    es: { more: 'Más opciones', attach: 'Adjuntar archivo', web: 'Buscar en la web', image: 'Crear imagen', providers: 'Conectores' },
    en: { more: 'More options', attach: 'Attach a file', web: 'Search the web', image: 'Create an image', providers: 'Providers' },
    ca: { more: 'Més opcions', attach: 'Adjunta un fitxer', web: 'Cerca al web', image: 'Crea una imatge', providers: 'Providers' },
    'zh-TW': { more: '更多選項', attach: '附加檔案', web: '搜尋網路', image: '產生圖片', providers: '供應商' },
    zh: { more: '更多选项', attach: '附加文件', web: '搜索网络', image: '生成图片', providers: '供应商' }
  };
  function localizeDockMenu() {
    var d = uiLangDict(DPM_I18N);
    document.querySelectorAll('.dpm-item').forEach(function(it) {
      var lab = it.querySelector('.dpm-label');
      if (lab) lab.textContent = d[it.getAttribute('data-dpm')] || lab.textContent;
    });
    var b = document.getElementById('dock-plus-btn');
    if (b) { b.title = d.more; b.setAttribute('aria-label', d.more); }
  }
  function syncDockMenu() {
    var w = document.querySelector('.dpm-item[data-dpm="web"]');
    var im = document.querySelector('.dpm-item[data-dpm="image"]');
    if (w) w.setAttribute('aria-checked', isWebSearch ? 'true' : 'false');
    if (im) im.setAttribute('aria-checked', isImageMode ? 'true' : 'false');
    var dc = document.querySelector('.dock-controls');
    if (dc) dc.classList.toggle('has-mode', !!(isWebSearch || isImageMode));
  }
  function setDockMenu(open) {
    var m = document.getElementById('dock-plus-menu');
    var b = document.getElementById('dock-plus-btn');
    if (!m || !b) return;
    m.hidden = !open;
    b.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) { syncDockMenu(); var f = m.querySelector('.dpm-item'); if (f) f.focus(); }
  }
  function initDockMenu() {
    var b = document.getElementById('dock-plus-btn');
    var m = document.getElementById('dock-plus-menu');
    if (!b || !m) return;
    localizeDockMenu();
    b.addEventListener('click', function(e) { e.stopPropagation(); setDockMenu(m.hidden); });
    m.addEventListener('click', function(e) {
      var it = e.target.closest('.dpm-item');
      if (!it) return;
      var k = it.getAttribute('data-dpm');
      setDockMenu(false);
      var map = { attach: 'attach-file-btn', web: 'web-search-pill', image: 'image-gen-pill', providers: 'quick-providers-pill' };
      var tgt = document.getElementById(map[k]);
      if (tgt) tgt.click();
      syncDockMenu();
      if (k !== 'attach' && k !== 'providers') b.focus();
    });
    m.addEventListener('keydown', function(e) {
      var items = Array.prototype.slice.call(m.querySelectorAll('.dpm-item'));
      var i = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setDockMenu(false); b.focus(); }
      else if (e.key === 'Tab') { setDockMenu(false); }
    });
    document.addEventListener('click', function(e) { if (!m.hidden && !e.target.closest('#dock-plus')) setDockMenu(false); });
    ['web-search-pill', 'image-gen-pill'].forEach(function(id) {
      var p = document.getElementById(id);
      if (p) p.addEventListener('click', function() { setTimeout(syncDockMenu, 0); });
    });
  }
  function toggleWebSearch() {
    isWebSearch = !isWebSearch;
    var btn = document.getElementById('web-search-pill');
    if (btn) { if (isWebSearch) btn.classList.add('active'); else btn.classList.remove('active'); }
  }
  function toggleImageMode() {
    isImageMode = !isImageMode;
    var btn = document.getElementById('image-gen-pill');
    var inp = document.getElementById('prompt-input');
    if (btn) {
      if (isImageMode) { btn.classList.add('active-purple'); if (inp) inp.placeholder = 'Describe la imagen…'; }
      else { btn.classList.remove('active-purple'); if (inp) inp.placeholder = 'Pregunta lo que quieras…'; }
    }
  }
