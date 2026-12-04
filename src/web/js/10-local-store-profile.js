  function saveChats() {
    try {
      if (!syncMeta.applying && currentChatId && chats[currentChatId]) chats[currentChatId].updatedAt = Date.now();
      if (localStorage.getItem('ta_ephemeral') === '1') { localStorage.removeItem('ta_ai_chats'); return; }
      var persist = {};
      Object.keys(chats).forEach(function(k) {
        if (chats[k] && !chats[k].ephemeral) persist[k] = chats[k];
      });
      var dump = JSON.parse(JSON.stringify(persist));
      var kept = 0;
      Object.keys(dump).sort(function(a, b) { return Number(b) - Number(a); }).forEach(function(k) {
        var msgs = dump[k] && dump[k].messages;
        if (!Array.isArray(msgs)) return;
        for (var i = msgs.length - 1; i >= 0; i--) {
          if (msgs[i] && msgs[i].image) {
            kept++;
            if (kept > 4) delete msgs[i].image;
          }
        }
      });
      localStorage.setItem('ta_ai_chats', JSON.stringify(dump));
    } catch(e) {
      var quota = e && (e.name === 'QuotaExceededError' || /quota/i.test(e.message || ''));
      reportError('saveChats', e, quota ? '本機儲存空間已滿，對話只存在伺服器' : '儲存對話失敗');
    }
    scheduleSync();
  }
  function emptyLocalProfile() {
    return { enabled: true, name: '', notes: [], topics: {}, summary: '', turns: 0 };
  }
  function loadLocalProfile() {
    try {
      var raw = localStorage.getItem('ta_profile');
      if (!raw) return emptyLocalProfile();
      var p = JSON.parse(raw);
      return p && typeof p === 'object' ? p : emptyLocalProfile();
    } catch (e) { return emptyLocalProfile(); }
  }
  function saveLocalProfile(p) {
    try { localStorage.setItem('ta_profile', JSON.stringify(p || emptyLocalProfile())); } catch (e) {}
  }
  function adaptEnabled() { return localStorage.getItem('ta_adapt') !== '0'; }
  function renderAdaptPane() {
    var p = loadLocalProfile();
    var sum = document.getElementById('adapt-summary');
    var box = document.getElementById('adapt-notes');
    var toggle = document.getElementById('set-adapt');
    if (toggle) toggle.checked = adaptEnabled();
    if (sum) {
      var bits = [];
      if (p.name) bits.push(p.name);
      if (p.summary) bits.push(p.summary);
      else if (p.notes && p.notes.length) bits.push((p.notes.length) + ' ' + t('adaptAdd').toLowerCase());
      sum.textContent = bits.join(' · ') || t('adaptEmpty');
    }
    if (!box) return;
    box.innerHTML = '';
    (p.notes || []).slice().reverse().forEach(function(n) {
      var row = document.createElement('div');
      row.className = 'settings-kv';
      var meta = [n.category, n.expiresAt ? ('hasta ' + new Date(n.expiresAt).toISOString().slice(0, 10)) : '']
        .filter(Boolean).join(' · ');
      row.innerHTML = '<div><div class="settings-kv-sub" style="color:var(--text)">' + escapeHtml(n.fact || n.text || '') + '</div>' +
        (meta ? '<div class="settings-hint">' + escapeHtml(meta) + '</div>' : '') + '</div>' +
        '<button type="button" class="mini-x" data-del-note="' + escapeHtml(n.id || '') + '">✕</button>';
      box.appendChild(row);
    });
  }
  function postProfile(body) {
    // Personal AI stores the adaptation profile only in this browser. It is
    // optional context for chat, not account data and not a server profile.
    var p = loadLocalProfile();
    body = body && typeof body === 'object' ? body : {};
    if (body.enabled === false) p.enabled = false;
    else if (body.enabled === true) p.enabled = true;
    if (body.forgetAll) p = emptyLocalProfile();
    if (body.note) {
      p.notes = Array.isArray(p.notes) ? p.notes : [];
      p.notes.push({ id: String(Date.now()), text: String(body.note), fact: String(body.note) });
      if (p.notes.length > 50) p.notes = p.notes.slice(-50);
    }
    if (body.deleteNoteId && Array.isArray(p.notes)) {
      p.notes = p.notes.filter(function(n) { return n && n.id !== body.deleteNoteId; });
    }
    saveLocalProfile(p);
    renderAdaptPane();
    return Promise.resolve({ profile: p });
  }
  function pullProfile() {
    renderAdaptPane();
    return Promise.resolve({ profile: loadLocalProfile() });
  }
  function isTempChat() {
    return !!(chats[currentChatId] && chats[currentChatId].ephemeral);
  }
  function updateTempBadge() {
    var badge = document.getElementById('temp-badge');
    if (badge) badge.classList.toggle('on', isTempChat() || localStorage.getItem('ta_ephemeral') === '1');
  }
  function startTempChat() {
    if (shareReadOnly) { shareReadOnly = false; history.replaceState({}, '', '/'); }
    currentChatId = Date.now().toString();
    chats[currentChatId] = { title: t('tempChat'), messages: [], ephemeral: true, projectId: currentProjectId };
    closeMainPage(true);
    loadChatView();
    renderSidebar();
    updateTempBadge();
    if (window.innerWidth <= 860) toggleSidebar(false);
    var pi = document.getElementById('prompt-input');
    if (pi) pi.focus();
  }
  function saveDocuments() {
    var now = Date.now();
    if (!syncMeta.applying) documents.forEach(function(d) { if (d) d.updatedAt = now; });
    try { localStorage.setItem('ta_documents', JSON.stringify(documents)); } catch(e) {}
    knowledge = documents.map(function(d) { return { title: d.title, content: d.content }; });
    try { localStorage.setItem('ta_knowledge', JSON.stringify(knowledge)); } catch(e) {}
    scheduleSync();
  }
  function saveProjects() {
    var now = Date.now();
    if (!syncMeta.applying) projects.forEach(function(pr) { if (pr) pr.updatedAt = now; });
    try { localStorage.setItem('ta_projects', JSON.stringify(projects)); } catch(e) {}
    scheduleSync();
  }

