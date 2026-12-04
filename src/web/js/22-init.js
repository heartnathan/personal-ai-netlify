  function initApp() {
    try {
      setLengthMode(currentLength);
      fillLangSelect();
      renderModelPicker();
      initProviderUI();
      initAgentsUI();
      initToolRulesUI();
      applyI18n();
      var syncBtn = document.getElementById('sync-now-btn');
      if (syncBtn) syncBtn.addEventListener('click', syncNow);
      fetch('/api/me', { credentials: 'same-origin' })
        .then(function(r) {
          if (r.status === 401) { location.href = '/login'; return null; }
          return r.json();
        })
        .then(function(d) {
          if (d && d.user) {
            currentUser = d.user;
            syncMeta.enabled = !!(d.config && d.config.storage);
            serverFilesEnabled = !!(d.config && d.config.files);
            serverMaxUploadMb = (d.config && d.config.max_upload_mb) || 25;
            updateUserUI();
            setArtifactDest(artifactDest, false);
            syncBootstrap();
          }
        }).catch(function() {});
      if (isWebSearch) {
        var wsb = document.getElementById('web-search-pill');
        if (wsb) wsb.classList.add('active');
      }
      loadSharedIfNeeded();
    } catch(initErr) { console.error('Init error:', initErr); }

    var newChatBtn = document.getElementById('new-chat-btn');
    if (newChatBtn) newChatBtn.addEventListener('click', startNewChat);
    var tempChatBtn = document.getElementById('temp-chat-btn');
    if (tempChatBtn) tempChatBtn.addEventListener('click', startTempChat);
    var cmdOpenBtn = document.getElementById('cmd-open-btn');
    if (cmdOpenBtn) cmdOpenBtn.addEventListener('click', openCommandPalette);
    var cmdOverlay = document.getElementById('cmd-overlay');
    if (cmdOverlay) cmdOverlay.addEventListener('click', function(e) { if (e.target === cmdOverlay) closeCommandPalette(); });
    var cmdInput = document.getElementById('cmd-input');
    if (cmdInput) {
      cmdInput.addEventListener('input', function() { renderCommandPalette(this.value); });
      cmdInput.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') { e.preventDefault(); closeCommandPalette(); }
        if (e.key === 'Enter') {
          e.preventDefault();
          var first = document.querySelector('#cmd-list .cmd-item');
          if (first) first.click();
        }
      });
    }
    updateTempBadge();
    var historySearch = document.getElementById('history-search');
    if (historySearch) historySearch.addEventListener('input', function() { renderSidebar(this.value.trim()); });
    var sidebarToggleBtn = document.getElementById('sidebar-toggle-btn');
    if (sidebarToggleBtn) sidebarToggleBtn.addEventListener('click', function() { toggleSidebar(true); });
    var sidebarCloseBtn = document.getElementById('sidebar-close-btn');
    if (sidebarCloseBtn) sidebarCloseBtn.addEventListener('click', function() { toggleSidebar(false); });
    var sidebarOverlay = document.getElementById('sidebar-overlay');
    if (sidebarOverlay) sidebarOverlay.addEventListener('click', function() { toggleSidebar(false); });
    document.querySelectorAll('.sb-tab').forEach(function(t) {
      t.addEventListener('click', function() { setSidebarView(this.getAttribute('data-view')); });
    });
    document.addEventListener('click', function(e) {
      var n = e.target && e.target.closest ? e.target.closest('[data-open-settings]') : null;
      if (!n) return;
      e.preventDefault();
      var tab = n.getAttribute('data-open-settings') || 'pane-general';
      if (n.id === 'topbar-auth-btn' && !(currentUser && authToken)) {
        window.location.href = '/login';
        return;
      }
      openSettingsModal(tab);
    });
    var openProvidersBtn = document.getElementById('open-providers-btn');
    if (openProvidersBtn) openProvidersBtn.addEventListener('click', openProvidersModal);
    var openRewriteBtn = document.getElementById('open-rewrite-btn');
    if (openRewriteBtn) openRewriteBtn.addEventListener('click', function() { openModal('modal-rewrite'); });
    var quickProvidersPill = document.getElementById('quick-providers-pill');
    if (quickProvidersPill) quickProvidersPill.addEventListener('click', openProvidersModal);
    var openShareBtn = document.getElementById('open-share-btn');
    if (openShareBtn) openShareBtn.addEventListener('click', openShareModal);
    var sendBtn = document.getElementById('send-btn');
    if (sendBtn) sendBtn.addEventListener('click', function() {
      if (isGenerating) abortGeneration();
      else handleSend();
    });
    var exportBtn = document.getElementById('export-chat-btn');
    if (exportBtn) exportBtn.addEventListener('click', exportChat);
    var pickerBtn = document.getElementById('model-picker-btn');
    var picker = document.getElementById('model-picker');
    if (pickerBtn && picker) {
      pickerBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        var open = picker.classList.toggle('open');
        pickerBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (open) {
          // 開啟時把目前選中的模型捲到可見範圍
          var menuEl = document.getElementById('model-menu');
          var act = menuEl && menuEl.querySelector('.model-option.active');
          if (menuEl && act) {
            var top = act.offsetTop - menuEl.clientHeight / 2 + act.offsetHeight / 2;
            menuEl.scrollTop = Math.max(0, top);
          }
        }
      });
    }
    var promptInput = document.getElementById('prompt-input');
    if (promptInput) {
      promptInput.addEventListener('keydown', function(e) {
        var enterSends = localStorage.getItem('ta_enter_send') !== '0';
        if (e.key === 'Enter' && !e.shiftKey) {
          if (enterSends && !e.ctrlKey && !e.metaKey) { e.preventDefault(); handleSend(); }
          else if (!enterSends && (e.ctrlKey || e.metaKey)) { e.preventDefault(); handleSend(); }
        }
      });
      promptInput.addEventListener('input', function() { autoResize(this); });
    }
    var webSearchPill = document.getElementById('web-search-pill');
    if (webSearchPill) webSearchPill.addEventListener('click', toggleWebSearch);
    var imageGenPill = document.getElementById('image-gen-pill');
    if (imageGenPill) imageGenPill.addEventListener('click', toggleImageMode);
    initDockMenu();
    var attachFileBtn = document.getElementById('attach-file-btn');
    var fileUploader = document.getElementById('file-uploader');
    if (attachFileBtn && fileUploader) {
      attachFileBtn.addEventListener('click', function() { fileUploader.click(); });
      fileUploader.addEventListener('change', handleFileUpload);
    }
    var removeFileBtn = document.getElementById('remove-file-btn');
    if (removeFileBtn) removeFileBtn.addEventListener('click', removeAttachedFile);
    var micBtn = document.getElementById('mic-btn');
    if (micBtn) micBtn.addEventListener('click', toggleSpeech);
    var speakLastBtn = document.getElementById('speak-last-btn');
    if (speakLastBtn) speakLastBtn.addEventListener('click', speakLastReply);
    var ideaSend = document.getElementById('idea-send-btn');
    if (ideaSend) ideaSend.addEventListener('click', submitIdea);
    document.querySelectorAll('[data-idea-cat]').forEach(function(b) {
      b.addEventListener('click', function() {
        ideaCat = b.getAttribute('data-idea-cat') || 'feat';
        document.querySelectorAll('[data-idea-cat]').forEach(function(x) { x.classList.toggle('active', x === b); });
      });
    });
    var openIdeas = document.getElementById('open-ideas-btn');
    if (openIdeas) openIdeas.addEventListener('click', function() { openSettingsModal('pane-ideas'); });
    var adaptToggle = document.getElementById('set-adapt');
    if (adaptToggle) adaptToggle.addEventListener('change', function() {
      localStorage.setItem('ta_adapt', this.checked ? '1' : '0');
      postProfile({ enabled: this.checked });
    });
    var adaptAddBtn = document.getElementById('adapt-note-btn');
    if (adaptAddBtn) adaptAddBtn.addEventListener('click', function() {
      var inp = document.getElementById('adapt-note-input');
      var text = inp ? inp.value.trim() : '';
      if (text.length < 8) return;
      postProfile({ note: text }).then(function() { if (inp) inp.value = ''; });
    });
    var adaptForget = document.getElementById('adapt-forget-btn');
    if (adaptForget) adaptForget.addEventListener('click', function() {
      if (!confirm(t('adaptForget'))) return;
      postProfile({ forgetAll: true });
      saveLocalProfile(emptyLocalProfile());
      renderAdaptPane();
    });
    var adaptNotes = document.getElementById('adapt-notes');
    if (adaptNotes) adaptNotes.addEventListener('click', function(e) {
      var id = e.target && e.target.getAttribute('data-del-note');
      if (!id) return;
      postProfile({ deleteNoteId: id });
    });
    var autoReadLive = document.getElementById('set-auto-read');
    if (autoReadLive) autoReadLive.addEventListener('change', function() {
      localStorage.setItem('ta_auto_read', this.checked ? '1' : '0');
    });
    var capsule = document.querySelector('.capsule-box');
    if (capsule) {
      ;['dragenter', 'dragover'].forEach(function(ev) {
        capsule.addEventListener(ev, function(e) { e.preventDefault(); capsule.classList.add('drag-over'); });
      });
      ;['dragleave', 'drop'].forEach(function(ev) {
        capsule.addEventListener(ev, function(e) { e.preventDefault(); capsule.classList.remove('drag-over'); });
      });
      capsule.addEventListener('drop', function(e) {
        var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
        if (f) attachDroppedFile(f);
      });
      capsule.addEventListener('paste', function(e) {
        var items = e.clipboardData && e.clipboardData.items;
        if (!items) return;
        for (var i = 0; i < items.length; i++) {
          if (items[i].type.indexOf('image') === 0) {
            var f = items[i].getAsFile();
            if (f) { e.preventDefault(); attachDroppedFile(f); }
            break;
          }
        }
      });
    }
    var saveSettingsBtn = document.getElementById('save-settings-btn');
    if (saveSettingsBtn) saveSettingsBtn.addEventListener('click', saveSettings);
    document.querySelectorAll('.settings-nav-btn[data-pane]').forEach(function(btn) {
      btn.addEventListener('click', function() { showSettingsPane(this.getAttribute('data-pane')); });
    });
    document.querySelectorAll('.choice-pill[data-pref], .theme-card[data-pref], .accent-dot[data-pref]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var pref = btn.getAttribute('data-pref');
        var val = btn.getAttribute('data-value');
        localStorage.setItem(pref, val);
        setChoice(pref, val);
        if (pref === 'ta_theme' || pref === 'ta_font' || pref === 'ta_accent') applyAppearance();
        if (pref === 'ta_len_mode') setLengthMode(val);
      });
    });
    var compactEl = document.getElementById('set-compact-sb');
    if (compactEl) compactEl.addEventListener('change', function() {
      localStorage.setItem('ta_compact_sb', this.checked ? '1' : '0');
      applyAppearance();
    });
    var motionEl = document.getElementById('set-reduce-motion');
    if (motionEl) motionEl.addEventListener('change', function() {
      localStorage.setItem('ta_reduce_motion', this.checked ? '1' : '0');
      applyAppearance();
    });
    function doLogout() {
      if (!confirm(t('logoutConfirm'))) return;
      logout();
    }
    var settingsLogout = document.getElementById('settings-logout-btn');
    if (settingsLogout) settingsLogout.addEventListener('click', doLogout);
    var navLogout = document.getElementById('nav-logout-btn');
    if (navLogout) navLogout.addEventListener('click', doLogout);
    var exportBtnAll = document.getElementById('btn-export-all');
    if (exportBtnAll) exportBtnAll.addEventListener('click', function() {
      var payload = { exportedAt: new Date().toISOString(), chats: chats, documents: documents, projects: projects };
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'personal-ai-export.json';
      a.click();
      var st = document.getElementById('settings-status');
      if (st) { st.textContent = t('exportOk'); st.style.display = 'block'; }
    });
    var clearChatsBtn = document.getElementById('btn-clear-chats');
    if (clearChatsBtn) clearChatsBtn.addEventListener('click', function() {
      if (!confirm(t('clearChatsConfirm'))) return;
      chats = {};
      saveChats();
      startNewChat();
      var st = document.getElementById('settings-status');
      if (st) { st.textContent = t('clearChatsOk'); st.style.display = 'block'; }
    });
    var clearDocsBtn = document.getElementById('btn-clear-docs');
    if (clearDocsBtn) clearDocsBtn.addEventListener('click', clearAllKnowledge);
    var changePassBtn = document.getElementById('change-pass-btn');
    if (changePassBtn) changePassBtn.addEventListener('click', changePasswordFromSettings);
    var delAccBtn = document.getElementById('delete-account-btn');
    if (delAccBtn) delAccBtn.addEventListener('click', deleteAccountFromSettings);
    var testEmailBtn = document.getElementById('test-email-btn');
    if (testEmailBtn) testEmailBtn.addEventListener('click', async function() {
      if (!authToken) return;
      var st = document.getElementById('settings-status');
      try {
        if (testEmailBtn.getAttribute('data-ticket')) {
          var sent = await fetch('/api/mail/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + authToken },
            body: JSON.stringify({ ticket: testEmailBtn.getAttribute('data-ticket') })
          });
          var sentData = await sent.json();
          if (!sent.ok) throw new Error(sentData.error || t('error'));
          testEmailBtn.removeAttribute('data-ticket');
          testEmailBtn.textContent = t('testEmail') || 'Enviar correo de prueba';
          if (st) { st.textContent = t('testEmailOk'); st.style.display = 'block'; }
          return;
        }
        var res = await fetch('/api/auth/test-email', { method: 'POST', headers: { 'Authorization': 'Bearer ' + authToken, 'Content-Type': 'application/json' }, body: '{}' });
        var data = await res.json();
        if (!res.ok) throw new Error(data.error || t('error'));
        if (data.needsClick && data.ticket) {
          testEmailBtn.setAttribute('data-ticket', data.ticket);
          testEmailBtn.textContent = 'Haz clic para enviar el correo';
          if (st) { st.textContent = 'Confirma que eres una persona y pulsa otra vez.'; st.style.display = 'block'; }
          return;
        }
        if (st) { st.textContent = t('testEmailOk'); st.style.display = 'block'; }
      } catch (err) { alert(err.message); }
    });
    var saveKnowledgeBtn = document.getElementById('save-knowledge-btn');
    if (saveKnowledgeBtn) saveKnowledgeBtn.addEventListener('click', saveKnowledge);
    var clearRagBtn = document.getElementById('clear-rag-btn');
    if (clearRagBtn) clearRagBtn.addEventListener('click', clearAllKnowledge);
    var importRagFile = document.getElementById('import-rag-file');
    if (importRagFile) importRagFile.addEventListener('change', handleImportKnowledge);
    var importDocsBtn = document.getElementById('import-docs-btn');
    if (importDocsBtn && importRagFile) importDocsBtn.addEventListener('click', function() { importRagFile.click(); });
    var addCustomConnBtn = document.getElementById('add-custom-conn-btn');
    if (addCustomConnBtn) addCustomConnBtn.addEventListener('click', addCustomConnector);
    (function bindPhase5() {
      var byId = function(id) { return document.getElementById(id); };
      if (byId('embed-save-btn')) byId('embed-save-btn').addEventListener('click', saveEmbeddingConfig);
      if (byId('embed-run-btn')) byId('embed-run-btn').addEventListener('click', function() { runEmbeddingBackfill(false); });
      if (byId('kw-save-btn')) byId('kw-save-btn').addEventListener('click', saveKeywordMode);
      if (byId('ws-save-btn')) byId('ws-save-btn').addEventListener('click', function() { saveWebSearch(false); });
      if (byId('ws-key-clear-btn')) byId('ws-key-clear-btn').addEventListener('click', function() { saveWebSearch(true); });
      if (byId('mcp-add-btn')) byId('mcp-add-btn').addEventListener('click', addMcpServer);
      if (byId('mcp-list')) { byId('mcp-list').addEventListener('click', mcpListClick); byId('mcp-list').addEventListener('change', mcpListChange); }
      if (byId('rekey-btn')) byId('rekey-btn').addEventListener('click', rekeyNow);
      if (byId('backup-download-btn')) byId('backup-download-btn').addEventListener('click', downloadServerBackup);
      if (byId('backup-restore-btn')) byId('backup-restore-btn').addEventListener('click', function() { byId('backup-restore-input').click(); });
      if (byId('backup-restore-input')) byId('backup-restore-input').addEventListener('change', function() { var f = this.files && this.files[0]; this.value = ''; restoreServerBackup(f); });
    })();
    (function bindSkillsMemory() {
      var byId = function(id) { return document.getElementById(id); };
      if (byId('skill-f-save')) byId('skill-f-save').addEventListener('click', saveSkillForm);
      if (byId('skill-f-cancel')) byId('skill-f-cancel').addEventListener('click', function() { fillSkillForm(null); smSetStatus('skills-status', ''); });
      if (byId('skill-f-trigger')) byId('skill-f-trigger').addEventListener('change', syncSkillKeywordField);
      if (byId('set-use-skills')) byId('set-use-skills').addEventListener('change', function() { setPref('ta_use_skills', this.checked); renderSkillPill(); });
      if (byId('set-use-memory')) byId('set-use-memory').addEventListener('change', function() { setPref('ta_use_memory', this.checked); renderMemoryPane(); });
      if (byId('set-mem-suggest')) byId('set-mem-suggest').addEventListener('change', function() { setPref('ta_mem_suggest', this.checked); });
      if (byId('mem-f-save')) byId('mem-f-save').addEventListener('click', saveMemoryForm);
      if (byId('skill-pill')) byId('skill-pill').addEventListener('change', function() {
        if (this.value) localStorage.setItem('ta_active_skill', this.value); else localStorage.removeItem('ta_active_skill');
        this.classList.toggle('active', !!this.value);
      });
      var sl = byId('skills-list');
      if (sl) {
        sl.addEventListener('click', function(e) {
          var ed = e.target.closest('[data-skill-edit]'); if (ed) { fillSkillForm(skillsCache.filter(function(x) { return x.id === ed.getAttribute('data-skill-edit'); })[0]); return; }
          var dl = e.target.closest('[data-skill-del]'); if (dl) { deleteSkill(dl.getAttribute('data-skill-del')); }
        });
        sl.addEventListener('change', function(e) {
          var tg = e.target.closest('[data-skill-toggle]'); if (tg) toggleSkill(tg.getAttribute('data-skill-toggle'), tg.checked);
        });
      }
      var ml = byId('memory-list');
      if (ml) ml.addEventListener('click', function(e) {
        var pn = e.target.closest('[data-mem-pin]'); if (pn) { pinMemory(pn.getAttribute('data-mem-pin')); return; }
        var ed = e.target.closest('[data-mem-edit]'); if (ed) { editMemory(ed.getAttribute('data-mem-edit')); return; }
        var dl = e.target.closest('[data-mem-del]'); if (dl) deleteMemory(dl.getAttribute('data-mem-del'));
      });
    })();
    var shareCopyBtn = document.getElementById('share-copy-btn');
    if (shareCopyBtn) shareCopyBtn.addEventListener('click', copyShareLink);
    document.getElementById('art-close-btn').addEventListener('click', closeArtifact);
    document.getElementById('art-copy-btn').addEventListener('click', function() {
      readArtifactDraft();
      if (!currentArtifact) return;
      var cb = this;
      var done = function() { cb.textContent = artT('copied'); setTimeout(function() { cb.textContent = artT('copy'); }, 1400); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(currentArtifact.content || '').then(done, function() {});
    });
    document.querySelectorAll('.art-view-btn').forEach(function(btn) {
      btn.addEventListener('click', function() { setArtView(btn.getAttribute('data-view')); });
    });
    document.getElementById('art-download-btn').addEventListener('click', downloadArtifact);
    document.getElementById('art-fs-btn').addEventListener('click', function() {
      var panel = document.getElementById('art-panel');
      setArtFullscreen(!(panel && panel.classList.contains('fs')));
    });
    document.getElementById('art-version').addEventListener('change', function() {
      if (!currentArtifact || !currentArtifact.versions) return;
      var v = currentArtifact.versions[Number(this.value)];
      if (!v) return;
      var ed = document.getElementById('art-editor');
      if (ed) ed.value = v.content;
      currentArtifact.content = v.content;
      refreshArtifactPreview();
    });
    document.getElementById('art-save-btn').addEventListener('click', function() {
      readArtifactDraft();
      if (!currentArtifact) return;
      artPushVersion(currentArtifact, currentArtifact.content || '');
      renderArtVersions();
      addDocument({ title: currentArtifact.title, content: currentArtifact.content, type: 'artifact', lang: currentArtifact.lang });
      renderSidebar();
    });
    fillArtFormatSelect();
    document.querySelectorAll('.art-dest-btn').forEach(function(btn) {
      btn.addEventListener('click', function() { setArtifactDest(btn.getAttribute('data-dest'), true); });
    });
    var artFormat = document.getElementById('art-format');
    if (artFormat) {
      artFormat.addEventListener('change', function() {
        readArtifactDraft();
        refreshArtifactPreview();
      });
    }
    var artTitle = document.getElementById('art-title');
    if (artTitle) {
      artTitle.addEventListener('input', function() {
        if (artTitle.value.length > 72) artTitle.value = artTitle.value.slice(0, 72);
        updateTitleCount();
        readArtifactDraft();
      });
    }
    var extrasToggle = document.getElementById('art-extras-toggle');
    var extrasBody = document.getElementById('art-extras-body');
    if (extrasToggle && extrasBody) {
      extrasToggle.addEventListener('click', function() {
        extrasBody.hidden = !extrasBody.hidden;
      });
    }
    ['art-sources', 'art-resources', 'art-widgets'].forEach(function(id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('input', function() { readArtifactDraft(); });
    });
    var artEditor = document.getElementById('art-editor');
    if (artEditor) {
      artEditor.addEventListener('input', scheduleArtifactPreview);
    }
    var artPublishBtn = document.getElementById('art-publish-btn');
    if (artPublishBtn) artPublishBtn.addEventListener('click', publishArtifact);
    var artUnpublishBtn = document.getElementById('art-unpublish-btn');
    if (artUnpublishBtn) artUnpublishBtn.addEventListener('click', unpublishArtifact);
    var artOpenBtn = document.getElementById('art-open-btn');
    if (artOpenBtn) artOpenBtn.addEventListener('click', function() {
      if (currentArtifact && currentArtifact.url) window.open(currentArtifact.url, '_blank', 'noopener');
    });
    syncArtifactActions();
    document.querySelectorAll('.length-opt-btn').forEach(function(btn) {
      btn.addEventListener('click', function() { var mode = this.getAttribute('data-len'); if (mode) setLengthMode(mode); });
    });
    document.addEventListener('click', function(e) {
      var modelOpt = e.target.closest('.model-option');
      if (modelOpt) { setModel(modelOpt.getAttribute('data-model')); return; }
      var pickerEl = document.getElementById('model-picker');
      if (pickerEl && !pickerEl.contains(e.target)) pickerEl.classList.remove('open');
      if (e.target && e.target.id === 'clear-project-filter') { switchProject(null); return; }
      if (e.target && e.target.id === 'toggle-archived') { showArchived = !showArchived; renderSidebar(); return; }
      var closeBtn = e.target.closest('[data-modal]');
      if (closeBtn && closeBtn.tagName === 'BUTTON') { var mId = closeBtn.getAttribute('data-modal'); if (mId) closeModal(mId); return; }
      if (e.target && e.target.id === 'logout-btn') { logout(); return; }
      var chipBtn = e.target.closest('.hero-chip');
      if (chipBtn) { var p = chipBtn.getAttribute('data-prompt'); if (p) sendQuick(p); return; }
      var imgEl = e.target.closest('.ai-image-img');
      if (imgEl) { var u = imgEl.getAttribute('data-img-url'); if (u) window.open(u, '_blank'); return; }
      var codeCopy = e.target.closest('.code-copy-btn');
      if (codeCopy) {
        navigator.clipboard.writeText(decodeURIComponent(codeCopy.getAttribute('data-code') || '')).then(function() {
          codeCopy.textContent = artT('copied');
          setTimeout(function() { codeCopy.textContent = artT('copy'); }, 1800);
        }).catch(function() {});
        return;
      }
      var delRag = e.target.closest('.del-rag-item-btn');
      if (delRag) { var id = delRag.getAttribute('data-del-doc'); if (id) deleteKnowledgeById(id); return; }
      var fileDl = e.target.closest('[data-file-dl]');
      if (fileDl) { downloadServerFile(fileDl.getAttribute('data-file-dl')); return; }
      var fileDel = e.target.closest('[data-file-del]');
      if (fileDel) { deleteServerFile(fileDel.getAttribute('data-file-del')); return; }
      var delConn = e.target.closest('.del-conn-btn');
      if (delConn) { var cIdx = parseInt(delConn.getAttribute('data-del-conn-idx'), 10); if (!isNaN(cIdx)) deleteConnector(cIdx); return; }
    });
    document.addEventListener('keydown', function(e) {
      if ((e.ctrlKey || e.metaKey) && e.key === ',') { e.preventDefault(); openSettingsModal('pane-general'); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') { e.preventDefault(); openCommandPalette(); return; }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'n') { e.preventDefault(); startTempChat(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') { e.preventDefault(); startNewChat(); }
      if (e.key === 'Escape') {
        var openM = document.querySelectorAll('.modal-backdrop.active');
        if (openM.length) { openM[openM.length - 1].classList.remove('active'); return; }
        closeCommandPalette();
        var artP = document.getElementById('art-panel');
        if (artP && artP.classList.contains('fs')) { setArtFullscreen(false); return; }
        closeArtifact();
        var p = document.getElementById('model-picker');
        if (p) p.classList.remove('open');
        if (isGenerating) abortGeneration();
      }
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && document.activeElement && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
        e.preventDefault();
        var pi = document.getElementById('prompt-input');
        if (pi) pi.focus();
      }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initApp);
  else initApp();
})();
