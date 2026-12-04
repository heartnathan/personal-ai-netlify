  function pt(k) {
    var d = uiLangDict(PROJ_I18N);
    return d[k] != null ? d[k] : PROJ_I18N.en[k];
  }
  function projectById(id) { if (!id) return null; for (var i = 0; i < projects.length; i++) if (projects[i] && projects[i].id === id) return projects[i]; return null; }
  function projectDocs(id) { return documents.filter(function(d) { return d.projectId === id; }); }
  function projCount(n, one, many) { return n === 1 ? pt(one) : pt(many).replace('{n}', n); }
  function projAnnounce(msg) { try { if (window.TAP && TAP._ && TAP._.announce) TAP._.announce(msg); } catch(eA) {} }
  function projectContext() {
    var p = projectById(currentProjectId);
    if (!p) return '';
    var parts = [pt('ctxHead').replace('{n}', p.name), '目前專案（資料夾）id：' + p.id + '。使用者說「這個專案／這個資料夾」時，文件工具的 project_id 用這個 id；新文件預設存進這裡。'];
    if (p.description) parts.push(String(p.description).slice(0, 300));
    if (p.instructions) parts.push(pt('instrHead') + ':\n' + String(p.instructions).slice(0, 4000));
    return parts.join('\n');
  }
  function projectHeroHtml() {
    var p = projectById(currentProjectId);
    if (!p) return '';
    return '<div class="proj-hero">' + PROJ_ICON + '<span class="proj-hero-label">' + escapeHtml(pt('label')) + '</span>' +
      '<strong class="proj-hero-name">' + escapeHtml(p.name) + '</strong>' +
      '<button type="button" class="hist-bar-btn" id="proj-hero-edit">' + escapeHtml(pt('edit')) + '</button>' +
      '<button type="button" class="hist-bar-btn" id="proj-hero-exit">' + escapeHtml(pt('exit')) + '</button></div>';
  }
  // 一個專案＝一個對話：回傳該專案唯一的對話 key。
  // 舊資料若同一專案有多個對話，依建立順序把訊息併進最早那個（其他的刪除，伺服器端軟刪除），不遺失任何訊息。
  function projectChatKey(pid) {
    if (!pid) return null;
    var keys = Object.keys(chats).filter(function(k) {
      var c = chats[k];
      return c && !c.ephemeral && !c.readOnly && c.projectId === pid;
    }).sort(function(a, b) { return (Number(a) || 0) - (Number(b) || 0); });
    if (!keys.length) return null;
    var main = keys[0];
    if (keys.length > 1) {
      var merged = [], seenMid = {};
      keys.forEach(function(k) {
        (chats[k].messages || []).forEach(function(m) {
          if (!m) return;
          if (m.mid) { if (seenMid[m.mid]) return; seenMid[m.mid] = 1; }
          merged.push(m);
        });
      });
      chats[main].messages = merged;
      chats[main].archived = false;
      keys.slice(1).forEach(function(k) { delete chats[k]; });
      saveChats();
    }
    var proj = projectById(pid);
    if (proj && chats[main].title !== proj.name) { chats[main].title = proj.name; saveChats(); }
    return main;
  }
  // 進入專案：直接載入這個專案的完整對話歷史（沒有就準備一個空白的專案對話，第一則訊息送出時才建立）
  function openProjectChat(pid) {
    var key = projectChatKey(pid);
    var cur = chats[currentChatId];
    if (key) currentChatId = key;
    else if (!cur || (cur.messages && cur.messages.length) || cur.projectId !== pid) currentChatId = Date.now().toString();
    loadChatView();
    renderSidebar();
    updateTempBadge();
  }
  function switchProject(id) {
    var p = projectById(id);
    currentProjectId = p ? p.id : null;
    try { if (currentProjectId) localStorage.setItem('ta_project_active', currentProjectId); else localStorage.removeItem('ta_project_active'); } catch(eS) {}
    if (p && p.role && window.TAP && TAP._ && TAP._.setRole) { try { TAP._.setRole(p.role); } catch(eR) {} }
    sidebarView = 'chats';
    setSidebarView('chats');
    if (p) openProjectChat(p.id);
    else {
      // 離開專案：回到一般的新對話
      var cur = chats[currentChatId];
      if (cur && cur.projectId) currentChatId = Date.now().toString();
      loadChatView();
      renderSidebar();
    }
    projAnnounce(p ? pt('switched').replace('{n}', p.name) : pt('left'));
  }

  function renderProjectsList(list, filterText) {
    var head = document.createElement('button');
    head.type = 'button';
    head.className = 'new-chat-btn proj-new-btn';
    head.id = 'new-project-btn';
    head.innerHTML = '<span class="nc-main"><svg class="nc-ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>' + escapeHtml(pt('newProject')) + '</span></span>';
    head.onclick = function() { openProjectModal(null); };
    list.appendChild(head);
    var filtered = projects.filter(function(p) {
      if (!p) return false;
      if (!filterText) return true;
      return ((p.name || '') + ' ' + (p.description || '')).toLowerCase().includes(filterText);
    });
    if (!filtered.length) {
      var emptyP = document.createElement('div');
      emptyP.className = 'empty-side proj-empty';
      emptyP.innerHTML = '<strong>' + escapeHtml(pt('emptyTitle')) + '</strong><span>' + escapeHtml(pt('empty')) + '</span>';
      list.appendChild(emptyP);
      return;
    }
    var wrap = document.createElement('div');
    wrap.className = 'proj-cards';
    wrap.setAttribute('role', 'list');
    filtered.forEach(function(p) {
      var nChats = Object.keys(chats).filter(function(k) { return chats[k] && chats[k].projectId === p.id; }).length;
      var nFiles = projectDocs(p.id).length;
      var active = currentProjectId === p.id;
      var card = document.createElement('div');
      card.className = 'proj-card' + (active ? ' active' : '');
      card.setAttribute('role', 'listitem');
      card.setAttribute('data-proj', p.id);
      var main = document.createElement('button');
      main.type = 'button';
      main.className = 'proj-card-main';
      if (active) main.setAttribute('aria-current', 'true');
      main.innerHTML = '<span class="proj-card-ico">' + PROJ_ICON + '</span><span class="proj-card-body">' +
        '<span class="proj-card-name">' + escapeHtml(p.name) + '</span>' +
        (p.description ? '<span class="proj-card-desc">' + escapeHtml(p.description) + '</span>' : '') +
        '<span class="proj-card-meta">' + escapeHtml(projCount(nChats, 'chat1', 'chatsN') + ' · ' + projCount(nFiles, 'file1', 'filesN')) + '</span></span>';
      main.onclick = function() { switchProject(p.id); if (window.innerWidth <= 860) toggleSidebar(false); };
      var acts = document.createElement('div');
      acts.className = 'proj-card-acts';
      var eb = document.createElement('button');
      eb.type = 'button'; eb.className = 'proj-act'; eb.setAttribute('data-proj-edit', p.id);
      eb.setAttribute('aria-label', pt('edit') + ': ' + p.name); eb.title = pt('edit');
      eb.innerHTML = PROJ_EDIT_ICON;
      eb.onclick = function(e) { e.stopPropagation(); openProjectModal(p); };
      var db = document.createElement('button');
      db.type = 'button'; db.className = 'proj-act'; db.setAttribute('data-proj-del', p.id);
      db.setAttribute('aria-label', pt('del') + ': ' + p.name); db.title = pt('del');
      db.innerHTML = PROJ_DEL_ICON;
      db.onclick = function(e) { e.stopPropagation(); confirmDeleteProject(p); };
      acts.appendChild(eb); acts.appendChild(db);
      card.appendChild(main); card.appendChild(acts);
      wrap.appendChild(card);
    });
    list.appendChild(wrap);
  }

  function deleteProject(id) {
    projects = projects.filter(function(x) { return x && x.id !== id; });
    Object.keys(chats).forEach(function(k) { if (chats[k] && chats[k].projectId === id) chats[k].projectId = null; });
    documents = documents.filter(function(d) { return d.projectId !== id; });
    if (currentProjectId === id) { currentProjectId = null; try { localStorage.removeItem('ta_project_active'); } catch(eD) {} }
    saveProjects(); saveChats(); saveDocuments();
    renderSidebar();
    var c = chats[currentChatId];
    if (!c || !c.messages || !c.messages.length) loadChatView();
    var nb = document.getElementById('new-project-btn'); if (nb && sidebarView === 'projects') nb.focus();
    projAnnounce(pt('deleted'));
  }

  function confirmDeleteProject(p) {
    if (!(window.TAP && TAP._ && TAP._.dialog)) { if (window.confirm(pt('delTitle'))) deleteProject(p.id); return; }
    var U = TAP._;
    var d;
    var cancel = U.btn(pt('cancel'), '', function() { d.close(); });
    var del = U.btn(pt('del'), 'primary danger', function() { d.close('ok'); deleteProject(p.id); });
    del.id = 'proj-del-confirm';
    d = U.dialog({
      title: pt('delTitle'),
      body: U.el('p', { class: 'proj-del-body', text: pt('delBody').replace('{n}', p.name) }),
      buttons: [cancel, del],
      initialFocus: cancel,
      returnFocus: document.getElementById('tab-projects') || undefined
    });
    d.card.classList.add('proj-dialog-sm');
  }

  var PROJ_TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|html?|css|js|mjs|ts|tsx|jsx|py|rb|go|rs|java|c|cpp|h|sh|xml|ya?ml|toml|ini|sql|log)$/i;
  function openProjectModal(p) {
    if (!(window.TAP && TAP._ && TAP._.dialog)) {
      var nm = prompt(t('projName'));
      if (!nm || !nm.trim()) return;
      var np = { id: 'p_' + Date.now(), name: nm.trim().slice(0, 60), description: '', instructions: '', role: '', created: Date.now() };
      projects.unshift(np); saveProjects(); switchProject(np.id);
      return;
    }
    var U = TAP._;
    var editing = !!p;
    var name = U.el('input', { class: 'form-input', type: 'text', maxlength: '60', placeholder: pt('namePh'), autocomplete: 'off', id: 'proj-f-name', required: true });
    var desc = U.el('textarea', { class: 'form-textarea proj-desc', rows: '2', maxlength: '300', placeholder: pt('descPh'), id: 'proj-f-desc' });
    var instr = U.el('textarea', { class: 'form-textarea', rows: '5', maxlength: '4000', placeholder: pt('instrPh'), id: 'proj-f-instr' });
    var role = U.el('select', { class: 'form-input proj-role', id: 'proj-f-role' });
    var roleList = [];
    try { roleList = (U.roles() || []).filter(function(r) { return r.id !== 'custom'; }); } catch(eRl) {}
    roleList.forEach(function(r) { role.appendChild(U.el('option', { value: r.id === 'none' ? '' : r.id, text: r.name })); });
    if (editing) { name.value = p.name || ''; desc.value = p.description || ''; instr.value = p.instructions || ''; role.value = p.role || ''; }
    var err = U.el('p', { class: 'proj-err', role: 'alert', id: 'proj-f-err' });
    var keep = editing ? projectDocs(p.id).map(function(d) { return { id: d.id, title: d.title, size: String(d.content || '').length }; }) : [];
    var removed = {};
    var added = [];
    var fileList = U.el('ul', { class: 'proj-files', id: 'proj-f-files' });
    function paintFiles() {
      fileList.innerHTML = '';
      var items = keep.filter(function(f) { return !removed[f.id]; }).concat(added);
      if (!items.length) { fileList.appendChild(U.el('li', { class: 'proj-file-empty', text: pt('noFiles') })); return; }
      items.forEach(function(f) {
        var kb = Math.max(1, Math.round((f.size || 0) / 1024)) + ' KB';
        var x = U.el('button', { type: 'button', class: 'proj-file-x', 'aria-label': pt('remove') + ': ' + f.title, title: pt('remove'), text: '✕', onclick: function() {
          if (f.id) removed[f.id] = true; else added = added.filter(function(a) { return a !== f; });
          paintFiles();
        } });
        fileList.appendChild(U.el('li', { class: 'proj-file' }, [U.el('span', { class: 'proj-file-name', text: f.title }), U.el('span', { class: 'proj-file-size', text: kb }), x]));
      });
    }
    paintFiles();
    var picker = U.el('input', { type: 'file', multiple: true, class: 'proj-file-input', id: 'proj-f-input', tabindex: '-1', 'aria-hidden': 'true',
      accept: (serverFilesEnabled ? '.pdf,.docx,' : '') + '.txt,.md,.markdown,.csv,.tsv,.json,.html,.htm,.css,.js,.mjs,.ts,.tsx,.jsx,.py,.rb,.go,.rs,.java,.c,.cpp,.h,.sh,.xml,.yaml,.yml,.toml,.ini,.sql,.log,text/*' });
    picker.addEventListener('change', function() {
      var fs = Array.prototype.slice.call(picker.files || []);
      var msgs = [];
      if (serverFilesEnabled) {
        // 伺服器模式：先暫存 File，按「儲存」後直傳物件儲存並抽文字
        fs.forEach(function(f) {
          if (f.size > serverMaxUploadMb * 1048576) { msgs.push(f.name + ' 超過 ' + serverMaxUploadMb + ' MB'); return; }
          added.push({ title: f.name.slice(0, 120), size: f.size, file: f });
        });
        picker.value = ''; err.textContent = msgs.join(' · '); paintFiles();
        return;
      }
      var jobs = fs.map(function(f) {
        if (f.size > 200 * 1024) { msgs.push(pt('tooBig').replace('{f}', f.name)); return Promise.resolve(); }
        if (!(PROJ_TEXT_EXT.test(f.name) || /^text\//.test(f.type || ''))) { msgs.push(pt('notText').replace('{f}', f.name)); return Promise.resolve(); }
        return f.text().then(function(txt) {
          if (txt.indexOf('\u0000') !== -1) { msgs.push(pt('notText').replace('{f}', f.name)); return; }
          added.push({ title: f.name.slice(0, 120), content: txt.slice(0, 20000), size: Math.min(txt.length, 20000), lang: (f.name.split('.').pop() || '').toLowerCase() });
        }).catch(function() { msgs.push(pt('notText').replace('{f}', f.name)); });
      });
      Promise.all(jobs).then(function() { picker.value = ''; err.textContent = msgs.join(' · '); paintFiles(); });
    });
    var addBtn = U.el('button', { type: 'button', class: 'settings-foot-btn proj-add-files', id: 'proj-f-add', text: '+ ' + pt('addFiles'), onclick: function() { picker.click(); } });
    var filesGroup = U.el('div', { class: 'form-group proj-files-group' }, [
      U.el('span', { class: 'form-label', id: 'proj-f-files-l', text: pt('files') }),
      U.el('p', { class: 'proj-hint', text: pt('filesHint') }),
      fileList, addBtn, picker
    ]);
    fileList.setAttribute('aria-labelledby', 'proj-f-files-l');
    var rowTop = U.el('div', { class: 'proj-row' }, [U.field(pt('name'), name), roleList.length ? U.field(pt('role'), role) : null]);
    var body = U.el('div', { class: 'proj-form' }, [rowTop, U.field(pt('desc'), desc), U.field(pt('instr'), instr), filesGroup, err]);
    var d;
    function save() {
      var n = name.value.trim();
      if (!n) { err.textContent = pt('nameReq'); name.setAttribute('aria-invalid', 'true'); name.focus(); return; }
      var obj = editing ? p : { id: 'p_' + Date.now() + Math.random().toString(36).slice(2, 6), created: Date.now() };
      obj.name = n.slice(0, 60);
      obj.description = desc.value.trim().slice(0, 300);
      obj.instructions = instr.value.trim().slice(0, 4000);
      obj.role = role.value || '';
      obj.updated = Date.now();
      if (!editing) projects.unshift(obj);
      var rawFiles = added.filter(function(a) { return a.file; }).map(function(a) { return a.file; });
      added = added.filter(function(a) { return !a.file; });
      documents.forEach(function(x) { if (removed[x.id] && x.fileId && serverFilesEnabled) deleteServerFile(x.fileId, true); });
      documents = documents.filter(function(x) { return !removed[x.id] || (x.fileId && serverFilesEnabled); });
      added.forEach(function(f, i) {
        documents.push({ id: 'doc_' + Date.now() + '_' + i, title: f.title, content: f.content, type: 'file', lang: f.lang, created: Date.now(), projectId: obj.id });
      });
      while (!serverMode() && documents.length > 40) {
        var idx = documents.findIndex(function(x) { return !x.projectId; });
        documents.splice(idx === -1 ? 0 : idx, 1);
      }
      saveProjects(); saveDocuments();
      if (rawFiles.length) {
        // 專案要先存在伺服器（檔案的 project_id 才有效），再上傳
        projAnnounce('上傳 ' + rawFiles.length + ' 個檔案中…');
        pushSync().then(function() {
          return uploadFilesToServer(rawFiles, obj.id, function(msg) { projAnnounce(msg); });
        });
      }
      d.close('ok');
      if (!editing) { switchProject(obj.id); if (window.innerWidth <= 860) toggleSidebar(false); }
      else {
        if (currentProjectId === obj.id && obj.role && window.TAP && TAP._ && TAP._.setRole) { try { TAP._.setRole(obj.role); } catch(eR2) {} }
        renderSidebar();
        var cc = chats[currentChatId];
        if (!cc || !cc.messages || !cc.messages.length) loadChatView();
      }
      projAnnounce(editing ? pt('saved') : pt('created'));
    }
    var saveBtn = U.btn(editing ? pt('save') : pt('create'), 'primary', save);
    saveBtn.id = 'proj-f-save';
    var buttons = [U.btn(pt('cancel'), 'proj-cancel', function() { d.close(); }), saveBtn];
    if (editing) {
      var delBtn = U.btn(pt('del'), 'proj-del-link', function() { d.close('del'); confirmDeleteProject(p); });
      buttons.unshift(delBtn);
    }
    name.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); save(); } });
    d = U.dialog({ title: editing ? pt('editProject') : pt('newProject'), body: body, buttons: buttons, initialFocus: name, wide: false });
    d.card.classList.add('proj-dialog');
    d.card.id = 'proj-dialog';
  }

  // 文件依專案分組：專案即資料夾；沒有專案（或專案已不存在）的放「未分類」
  function docFolders(docs) {
    var groups = [], byKey = {};
    projects.forEach(function(p) {
      if (!p || !p.id) return;
      var g = { key: p.id, projectId: p.id, name: p.name || '未命名專案', docs: [] };
      byKey[p.id] = g; groups.push(g);
    });
    var none = { key: '__none', projectId: null, name: '未分類', docs: [] };
    docs.forEach(function(d) { (d.projectId && byKey[d.projectId] ? byKey[d.projectId] : none).docs.push(d); });
    groups.push(none);
    return groups;
  }
  function docFolderState() {
    try { var v = JSON.parse(localStorage.getItem('ta_doc_folders') || '{}'); return v && typeof v === 'object' ? v : {}; } catch(e) { return {}; }
  }
  function setDocFolderOpen(key, open) {
    var st = docFolderState(); st[key] = !!open;
    try { localStorage.setItem('ta_doc_folders', JSON.stringify(st)); } catch(e) {}
  }
  function renderDocsList(list, filterText) {
    var head = document.createElement('button');
    head.type = 'button';
    head.className = 'new-chat-btn';
    head.style.margin = '4px 4px 10px';
    head.innerHTML = '<span>+ ' + t('addDoc') + '</span>';
    head.onclick = function() { openKnowledgeModal(); };
    list.appendChild(head);
    var filtered = documents.filter(function(d) {
      if (currentProjectId && d.projectId && d.projectId !== currentProjectId) return false;
      if (filterText && !(d.title || '').toLowerCase().includes(filterText)) return false;
      return true;
    });
    var folders = docFolders(filtered).filter(function(g) {
      if (currentProjectId && g.projectId && g.projectId !== currentProjectId) return false;
      // 搜尋時只顯示有符合文件的資料夾；未分類沒有文件時也不顯示
      if (filterText || !g.projectId) return g.docs.length > 0;
      return true;
    });
    if (!filtered.length && !folders.length) {
      var emptyD = document.createElement('div');
      emptyD.className = 'empty-side';
      emptyD.textContent = t('noDocs');
      list.appendChild(emptyD);
      return;
    }
    var st = docFolderState();
    folders.forEach(function(g) {
      var open = filterText ? true : (st[g.key] !== undefined ? !!st[g.key] : (g.projectId ? g.projectId === currentProjectId : true));
      var box = document.createElement('div');
      box.className = 'doc-folder' + (open ? ' open' : '');
      box.setAttribute('data-folder', g.key);
      var row = document.createElement('div');
      row.className = 'doc-folder-row';
      var hb = document.createElement('button');
      hb.type = 'button';
      hb.className = 'doc-folder-head';
      hb.setAttribute('aria-expanded', open ? 'true' : 'false');
      hb.innerHTML = '<span class="doc-folder-caret" aria-hidden="true">▸</span>' +
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>' +
        '<span class="doc-folder-name">' + escapeHtml(g.name) + '</span><span class="doc-folder-count">' + g.docs.length + '</span>';
      hb.onclick = function() {
        var now = !box.classList.contains('open');
        box.classList.toggle('open', now);
        hb.setAttribute('aria-expanded', now ? 'true' : 'false');
        setDocFolderOpen(g.key, now);
      };
      var add = document.createElement('button');
      add.type = 'button';
      add.className = 'doc-folder-add';
      add.setAttribute('data-folder-add', g.key);
      add.title = '在「' + g.name + '」新增文件';
      add.setAttribute('aria-label', add.title);
      add.textContent = '+';
      add.onclick = function(e) { e.stopPropagation(); openKnowledgeModal(g.projectId || ''); };
      row.appendChild(hb); row.appendChild(add);
      var body = document.createElement('div');
      body.className = 'doc-folder-body';
      if (!g.docs.length) {
        var em = document.createElement('div');
        em.className = 'doc-folder-empty';
        em.textContent = '（沒有文件）';
        body.appendChild(em);
      }
      g.docs.slice().reverse().forEach(function(d) {
        var item = document.createElement('div');
        item.className = 'doc-item';
        item.setAttribute('data-doc', d.id);
        item.innerHTML = '<span class="doc-title">' + (d.fileId ? '<span class="doc-file-tag">檔案</span>' : '') + escapeHtml(d.title || 'Documento') + '</span>' +
          '<button class="mini-x" data-del-doc="' + escapeHtml(d.id) + '">✕</button>';
        item.onclick = function(e) {
          if (e.target.getAttribute('data-del-doc')) {
            if (d.fileId && serverFilesEnabled) { deleteServerFile(d.fileId); return; }
            documents = documents.filter(function(x) { return x.id !== d.id; });
            saveDocuments();
            renderSidebar();
            return;
          }
          openArtifact({ title: d.title, content: d.content, lang: d.lang || 'text' }, { focus: true });
        };
        body.appendChild(item);
      });
      box.appendChild(row); box.appendChild(body);
      list.appendChild(box);
    });
  }

  function createProject() { openProjectModal(null); }

  function addDocument(doc) {
    documents.push({
      id: 'doc_' + Date.now(),
      title: doc.title || 'Documento',
      content: String(doc.content || '').slice(0, serverMode() ? 200000 : 20000),
      type: doc.type || 'note',
      lang: doc.lang || '',
      created: Date.now(),
      projectId: doc.projectId !== undefined ? (doc.projectId || null) : currentProjectId
    });
    while (!serverMode() && documents.length > 40) {
      var evict = documents.findIndex(function(x) { return !x.projectId; });
      documents.splice(evict === -1 ? 0 : evict, 1);
    }
    saveDocuments();
  }

