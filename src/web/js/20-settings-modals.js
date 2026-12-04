  function openModal(id) { var m = document.getElementById(id); if (m) m.classList.add('active'); }
  function closeModal(id) { var m = document.getElementById(id); if (m) m.classList.remove('active'); }
  function showSettingsPane(id) {
    if (id === 'pane-skills') loadSkills();
    if (id === 'pane-memory') loadMemories();
    if (id === 'pane-providers') { if (serverMode()) loadServerProviders().catch(function() {}); else refreshProviderSelect(); }
    if (id === 'pane-search') { loadWebSearchPane(); loadDocToolsSetting(); }
    if (id === 'pane-mcp') loadMcpPane();
    if (id === 'pane-kb') { loadEmbeddingPane(); loadKeywordPane(); loadDocToolsSetting(); }
    if (id === 'pane-agents') loadAgentsPane();
    if (id === 'pane-tool-rules') loadToolRulesPane();
    if (id === 'pane-data') { loadKeyStatus(); var bc = document.getElementById('backup-card'); if (bc) bc.style.display = serverMode() ? '' : 'none'; }
    document.querySelectorAll('.settings-pane').forEach(function(p) { p.classList.toggle('active', p.id === id); });
    document.querySelectorAll('.settings-nav-btn').forEach(function(b) { b.classList.toggle('active', b.getAttribute('data-pane') === id); });
  }
  function setChoice(pref, value) {
    document.querySelectorAll('[data-pref="' + pref + '"]').forEach(function(b) {
      b.classList.toggle('active', b.getAttribute('data-value') === value);
    });
  }
  function planLabel() {
    if (currentUser && currentUser.tier === 'enterprise') return 'ENTERPRISE';
    return 'FREE';
  }
  function refreshUsagePane() {}
  var ideaCat = 'feat';
  function submitIdea() {
    var textEl = document.getElementById('idea-text');
    var mailEl = document.getElementById('idea-email');
    var status = document.getElementById('idea-status');
    var text = textEl ? textEl.value.trim() : '';
    if (text.length < 8) {
      if (status) status.textContent = t('ideaTooShort');
      return;
    }
    var btn = document.getElementById('idea-send-btn');
    if (btn) btn.disabled = true;
    if (btn && btn.getAttribute('data-ticket')) {
      fetch('/api/mail/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticket: btn.getAttribute('data-ticket'), website: (document.getElementById('idea-website') || {}).value || '' })
      }).then(function(r) { return r.json().then(function(d) { return { ok: r.ok, d: d }; }); })
        .then(function(res) {
          if (status) status.textContent = res.ok ? t('ideasOk') : (res.d.error || t('ideasErr'));
          if (res.ok && textEl) textEl.value = '';
          if (btn) { btn.removeAttribute('data-ticket'); btn.textContent = t('ideasSend') || 'Enviar a Owner'; }
        })
        .catch(function() { if (status) status.textContent = t('ideasErr'); })
        .then(function() { if (btn) btn.disabled = false; });
      return;
    }
    fetch('/api/ideas', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idea: text,
        email: (mailEl && mailEl.value) || (currentUser && currentUser.email) || '',
        name: (currentUser && currentUser.name) || '',
        cat: ideaCat,
        website: (document.getElementById('idea-website') || {}).value || ''
      })
    }).then(function(r) { return r.json().then(function(d) { return { ok: r.ok, d: d }; }); })
      .then(function(res) {
        if (res.ok && res.d && res.d.needsClick && res.d.ticket) {
          if (btn) { btn.setAttribute('data-ticket', res.d.ticket); btn.textContent = 'Haz clic para enviar el correo'; btn.disabled = false; }
          if (status) status.textContent = 'Confirma que eres una persona: pulsa el botón otra vez para enviar.';
          return;
        }
        if (status) status.textContent = res.ok ? t('ideasOk') : (res.d.message || t('ideasErr'));
        if (res.ok && textEl) textEl.value = '';
        if (btn) btn.disabled = false;
      })
      .catch(function() { if (status) status.textContent = t('ideasErr'); if (btn) btn.disabled = false; });
  }
  function openSettingsModal(tab) {
    if (typeof tab !== 'string') tab = 'pane-general';
    var pEl = document.getElementById('custom-system-prompt');
    if (pEl) pEl.value = localStorage.getItem('ta_custom_prompt') || '';
    var enterEl = document.getElementById('set-enter-send');
    var autoEl = document.getElementById('set-auto-search');
    if (enterEl) enterEl.checked = localStorage.getItem('ta_enter_send') !== '0';
    if (autoEl) autoEl.checked = localStorage.getItem('ta_auto_search') === '1';
    var autoReadEl = document.getElementById('set-auto-read');
    if (autoReadEl) autoReadEl.checked = localStorage.getItem('ta_auto_read') === '1';
    var ideaMail = document.getElementById('idea-email');
    if (ideaMail && currentUser && currentUser.email && !ideaMail.value) ideaMail.value = currentUser.email;
    var timeEl = document.getElementById('set-show-time');
    var confEl = document.getElementById('set-confirm-del');
    var compactEl = document.getElementById('set-compact-sb');
    var motionEl = document.getElementById('set-reduce-motion');
    var docsEl = document.getElementById('set-use-docs');
    var ephEl = document.getElementById('set-ephemeral');
    if (timeEl) timeEl.checked = localStorage.getItem('ta_show_time') === '1';
    if (confEl) confEl.checked = localStorage.getItem('ta_confirm_del') !== '0';
    if (compactEl) compactEl.checked = localStorage.getItem('ta_compact_sb') === '1';
    if (motionEl) motionEl.checked = localStorage.getItem('ta_reduce_motion') === '1';
    if (docsEl) docsEl.checked = localStorage.getItem('ta_use_docs') !== '0';
    var tempEl = document.getElementById('set-temperature');
    if (tempEl) tempEl.value = localStorage.getItem('ta_temperature') || '0.7';
    var tempValEl = document.getElementById('temp-value');
    if (tempValEl && tempEl) tempValEl.textContent = tempEl.value;
    var adaptEl = document.getElementById('set-adapt');
    if (adaptEl) adaptEl.checked = adaptEnabled();
    pullProfile();
    if (ephEl) ephEl.checked = localStorage.getItem('ta_ephemeral') === '1';
    setChoice('ta_theme', localStorage.getItem('ta_theme') || 'dark');
    setChoice('ta_accent', localStorage.getItem('ta_accent') || 'auto');
    setChoice('ta_font', localStorage.getItem('ta_font') || 'md');
    setChoice('ta_len_mode', localStorage.getItem('ta_len_mode') || 'normal');
    setChoice('ta_tone', localStorage.getItem('ta_tone') || 'auto');
    if (window.TA && TA.mountPicker) TA.mountPicker(document.getElementById('set-lang'));
    fillDefaultModelSelect();
    var guest = document.getElementById('account-guest');
    var authed = document.getElementById('account-authed');
    if (currentUser && authToken) {
      if (guest) guest.style.display = 'none';
      if (authed) authed.style.display = 'block';
      var nameIn = document.getElementById('set-display-name');
      if (nameIn) nameIn.value = currentUser.name || '';
      var emailIn = document.getElementById('account-email-display');
      if (emailIn) emailIn.textContent = currentUser.email || '';
      var np = document.getElementById('set-notify-product');
      var ns = document.getElementById('set-notify-security');
      if (np) np.checked = currentUser.notifyProduct !== false;
      if (ns) ns.checked = currentUser.notifySecurity !== false;
      var nd = document.getElementById('set-notify-digest');
      if (nd) nd.checked = currentUser.notifyDigest === true;
      var curPass = document.getElementById('set-cur-pass');
      var neu = document.getElementById('set-new-pass');
      if (curPass) { curPass.value = ''; curPass.placeholder = t('currentPassword'); }
      if (neu) { neu.value = ''; neu.placeholder = t('newPassword'); }
      var passWrap = document.getElementById('password-fields');
      var oauthHint = document.getElementById('oauth-pass-hint');
      var oauthOnly = !currentUser.hasPassword && currentUser.provider && currentUser.provider !== 'email';
      if (passWrap) passWrap.style.display = oauthOnly ? 'none' : 'block';
      if (oauthHint) {
        oauthHint.style.display = oauthOnly ? 'block' : 'none';
        oauthHint.textContent = currentUser.provider === 'x' ? t('linkedX') : t('linkedGoogle');
      }
    } else {
      if (guest) guest.style.display = 'block';
      if (authed) authed.style.display = 'none';
    }
    var st = document.getElementById('settings-status');
    if (st) st.style.display = 'none';
    refreshUsagePane();
    showSettingsPane(tab || 'pane-general');
    openModal('modal-settings');
  }
  async function saveSettings() {
    var pEl = document.getElementById('custom-system-prompt');
    var p = pEl ? pEl.value.trim() : '';
    if (p) localStorage.setItem('ta_custom_prompt', p); else localStorage.removeItem('ta_custom_prompt');
    var enterEl = document.getElementById('set-enter-send');
    var autoEl = document.getElementById('set-auto-search');
    localStorage.setItem('ta_enter_send', enterEl && enterEl.checked ? '1' : '0');
    localStorage.setItem('ta_auto_search', autoEl && autoEl.checked ? '1' : '0');
    var autoReadEl = document.getElementById('set-auto-read');
    localStorage.setItem('ta_auto_read', autoReadEl && autoReadEl.checked ? '1' : '0');
    var timeEl = document.getElementById('set-show-time');
    var confEl = document.getElementById('set-confirm-del');
    var compactEl = document.getElementById('set-compact-sb');
    var motionEl = document.getElementById('set-reduce-motion');
    var docsEl = document.getElementById('set-use-docs');
    var ephEl = document.getElementById('set-ephemeral');
    var tempEl = document.getElementById('set-temperature');
    localStorage.setItem('ta_show_time', timeEl && timeEl.checked ? '1' : '0');
    localStorage.setItem('ta_confirm_del', confEl && confEl.checked ? '1' : '0');
    localStorage.setItem('ta_compact_sb', compactEl && compactEl.checked ? '1' : '0');
    localStorage.setItem('ta_reduce_motion', motionEl && motionEl.checked ? '1' : '0');
    localStorage.setItem('ta_use_docs', docsEl && docsEl.checked ? '1' : '0');
    localStorage.setItem('ta_ephemeral', ephEl && ephEl.checked ? '1' : '0');
    localStorage.setItem('ta_temperature', tempEl ? tempEl.value : '0.7');
    var modelSel = document.getElementById('set-default-model');
    if (modelSel && modelSel.value) setModel(modelSel.value);
    applyAppearance();
    if (ephEl && ephEl.checked) saveChats();
    if (autoEl) isWebSearch = !!autoEl.checked;
    var webBtn = document.getElementById('web-search-pill');
    if (webBtn) { if (isWebSearch) webBtn.classList.add('active'); else webBtn.classList.remove('active'); }
    updateUserUI();
    scheduleSync();
    var st = document.getElementById('settings-status');
    if (st) { st.textContent = t('saved'); st.style.display = 'block'; }
    setTimeout(function() { closeModal('modal-settings'); }, 500);
  }
  async function changePasswordFromSettings() {
    if (!authToken) return;
    var cur = (document.getElementById('set-cur-pass') || {}).value || '';
    var neu = (document.getElementById('set-new-pass') || {}).value || '';
    if (neu.length < 6) return alert(t('newPassword'));
    try {
      var res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + authToken },
        body: JSON.stringify({ currentPassword: cur, newPassword: neu })
      });
      var data = await res.json();
      if (!res.ok) throw new Error(data.error || t('error'));
      document.getElementById('set-cur-pass').value = '';
      document.getElementById('set-new-pass').value = '';
      var st = document.getElementById('settings-status');
      if (st) { st.textContent = t('saved'); st.style.display = 'block'; }
    } catch (err) { alert(err.message); }
  }
  async function deleteAccountFromSettings() {
    if (!authToken) return;
    if (!confirm(t('deleteConfirm'))) return;
    var oauthOnly = currentUser && !currentUser.hasPassword && currentUser.provider && currentUser.provider !== 'email';
    var pw = oauthOnly ? '' : (prompt(t('currentPassword')) || '');
    try {
      var res = await fetch('/api/auth/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + authToken },
        body: JSON.stringify({ password: pw })
      });
      var data = await res.json();
      if (!res.ok) throw new Error(data.error || t('error'));
      logout();
    } catch (err) { alert(err.message); }
  }
  function openProfileModal() {
    openSettingsModal('pane-account');
  }
  function logout() {
    authToken = ''; currentUser = null;
    publishedArtifacts = [];
    try { fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }).catch(function() {}); } catch (e) {}
    setTimeout(function() { location.href = '/login'; }, 120);
  }
  function updateUserUI() {
    var nameEl = document.getElementById('user-display-name');
    var tierEl = document.getElementById('user-display-tier');
    var topText = document.getElementById('topbar-auth-text');
    var letter = document.getElementById('user-letter');
    var topLetter = document.getElementById('topbar-letter');
    var topBtn = document.getElementById('topbar-auth-btn');
    if (currentUser && authToken) {
      var name = currentUser.name || currentUser.email;
      if (nameEl) nameEl.textContent = name;
      if (tierEl) {
        if (currentUser.handle) tierEl.textContent = '@' + currentUser.handle;
        else tierEl.textContent = currentUser.tier === 'enterprise' ? 'Enterprise' : t('verified');
      }
      if (topText) topText.textContent = name.split(' ')[0];
      if (letter) letter.textContent = (name[0] || 'T').toUpperCase();
      if (topLetter) { topLetter.hidden = false; topLetter.textContent = (name[0] || 'T').toUpperCase(); }
      if (topBtn) { topBtn.classList.remove('primary'); topBtn.classList.add('topbar-user-btn'); }
      var navOut = document.getElementById('nav-logout-btn');
      if (navOut) navOut.hidden = false;
    } else {
      if (nameEl) nameEl.textContent = t('guest');
      if (tierEl) tierEl.textContent = t('tokensDay');
      if (topText) topText.textContent = t('access');
      if (letter) letter.textContent = 'T';
      if (topLetter) topLetter.hidden = true;
      if (topBtn) { topBtn.classList.add('primary'); topBtn.classList.remove('topbar-user-btn'); }
      var navOut2 = document.getElementById('nav-logout-btn');
      if (navOut2) navOut2.hidden = true;
    }
  }

