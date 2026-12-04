  function openProvidersModal() { renderCustomProviders(); openModal('modal-providers'); }
  function renderCustomProviders() {
    var box = document.getElementById('custom-conn-list');
    if (!box) return;
    if (!customProviders.length) { box.innerHTML = '<div class="empty-side">Sin webhooks propios.</div>'; return; }
    box.innerHTML = customProviders.map(function(c, i) {
      return '<div class="connector-card" style="padding:8px 10px"><div class="connector-info"><div class="connector-name">' + escapeHtml(c.name) + '</div>' +
        '<div class="connector-desc" style="font-family:var(--mono)">' + escapeHtml(c.url) + '</div></div>' +
        '<button data-del-conn-idx="' + i + '" class="del-conn-btn mini-x" style="opacity:1" type="button">✕</button></div>';
    }).join('');
  }
  function addCustomConnector() {
    var nameEl = document.getElementById('custom-conn-name');
    var urlEl = document.getElementById('custom-conn-url');
    var name = nameEl ? nameEl.value.trim() : '';
    var url = urlEl ? urlEl.value.trim() : '';
    if (!name || !url) return alert('Nombre y URL.');
    customProviders.push({ name: name, url: url, active: true });
    try { localStorage.setItem('ta_providers', JSON.stringify(customProviders)); } catch(e) {}
    if (nameEl) nameEl.value = '';
    if (urlEl) urlEl.value = '';
    renderCustomProviders();
  }
  function deleteConnector(idx) {
    customProviders.splice(idx, 1);
    try { localStorage.setItem('ta_providers', JSON.stringify(customProviders)); } catch(e) {}
    renderCustomProviders();
  }

  // projectId：undefined ＝預設目前專案；'' ＝未分類；其他＝該專案（從資料夾的「+」開啟時）
  function fillKnowledgeProjectSelect(projectId) {
    var sel = document.getElementById('train-project');
    if (!sel) return;
    var want = projectId === undefined ? (currentProjectId || '') : (projectId || '');
    sel.innerHTML = '<option value="">未分類</option>' + projects.filter(function(p) { return p && p.id; }).map(function(p) {
      return '<option value="' + escapeHtml(p.id) + '">' + escapeHtml(p.name || '未命名專案') + '</option>';
    }).join('');
    sel.value = want;
    if (sel.value !== want) sel.value = '';
    sel.setAttribute('data-filled', '1');
  }
  function knowledgeProjectId() {
    var sel = document.getElementById('train-project');
    return sel && sel.getAttribute('data-filled') ? (sel.value || null) : currentProjectId;
  }
  function openKnowledgeModal(projectId) { fillKnowledgeProjectSelect(projectId); renderKnowledgeList(); openModal('modal-knowledge'); }
  function renderKnowledgeList() {
    var count = document.getElementById('knowledge-count');
    var box = document.getElementById('knowledge-list-box');
    if (count) count.textContent = documents.length;
    if (!box) return;
    renderServerFiles();
    if (!documents.length) { box.innerHTML = '<div class="empty-side">Sin documentos.</div>'; return; }
    var row = function(item) {
      return '<div style="background:var(--elev);border:1px solid var(--line);padding:6px 8px;border-radius:8px;display:flex;justify-content:space-between;gap:8px;margin-bottom:4px">' +
        '<div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;font-size:0.75rem">' + (item.fileId ? '<span class="doc-file-tag">檔案</span>' : '') + escapeHtml(item.title) + '</div>' +
        '<button data-del-doc="' + escapeHtml(item.id) + '" class="del-rag-item-btn mini-x" style="opacity:1" type="button">✕</button></div>';
    };
    box.innerHTML = docFolders(documents).filter(function(g) { return g.docs.length; }).map(function(g) {
      return '<div class="kb-group" data-kb-folder="' + escapeHtml(g.key) + '"><div class="kb-group-title">📁 ' + escapeHtml(g.name) + '（' + g.docs.length + '）</div>' +
        g.docs.map(row).join('') + '</div>';
    }).join('');
  }
  function saveKnowledge() {
    var titleEl = document.getElementById('train-title');
    var contentEl = document.getElementById('train-content');
    var title = titleEl ? titleEl.value.trim() : '';
    var content = contentEl ? contentEl.value.trim() : '';
    if (!content) return alert('Introduce contenido.');
    addDocument({ title: title || 'Nota', content: content, type: 'note', projectId: knowledgeProjectId() });
    if (titleEl) titleEl.value = '';
    if (contentEl) contentEl.value = '';
    renderKnowledgeList();
    renderSidebar();
  }
  function deleteKnowledgeById(id) {
    var target = documents.filter(function(d) { return d.id === id; })[0];
    if (target && target.fileId && serverFilesEnabled) { deleteServerFile(target.fileId); return; }
    documents = documents.filter(function(d) { return d.id !== id; });
    saveDocuments();
    renderKnowledgeList();
    renderSidebar();
  }
  function clearAllKnowledge() {
    if (!confirm(t('confirmClear'))) return;
    documents = [];
    saveDocuments();
    renderKnowledgeList();
    renderSidebar();
  }
  async function handleImportKnowledge(e) {
    var files = e.target.files;
    if (!files || !files.length) return;
    if (serverFilesEnabled) {
      var picked = Array.prototype.slice.call(files);
      e.target.value = '';
      await uploadFilesToServer(picked, knowledgeProjectId());
      return;
    }
    for (var i = 0; i < files.length; i++) {
      var f = files[i];
      if (f.size > 200000) continue;
      var txt = await f.text();
      addDocument({ title: f.name.replace(/\.[^/.]+$/, ''), content: txt.slice(0, 8000), type: 'upload', projectId: knowledgeProjectId() });
    }
    e.target.value = '';
    renderKnowledgeList();
    renderSidebar();
  }

  async function openShareModal() {
    var chat = chats[currentChatId];
    if (!chat || !Array.isArray(chat.messages) || !chat.messages.length) return alert('No hay mensajes para compartir.');
    var input = document.getElementById('share-link-input');
    var toast = document.getElementById('share-toast');
    if (input) input.value = 'Generando enlace…';
    if (toast) toast.style.display = 'none';
    openModal('modal-share');
    try {
      var modelEl = document.getElementById('model-select');
      var res = await fetch('/api/share', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: chat.title || 'Conversación en Personal AI', messages: chat.messages, model: modelEl ? modelEl.value : 'openai/gpt-oss-120b' })
      });
      var d = await res.json();
      if (!res.ok || !d.ok) throw new Error(d.error || 'Error');
      if (input) { input.value = d.shareUrl; input.select(); }
      await navigator.clipboard.writeText(d.shareUrl).catch(function() {});
      if (toast) toast.style.display = 'block';
    } catch(e) {
      if (input) input.value = 'Error al generar enlace';
    }
  }
  function copyShareLink() {
    var input = document.getElementById('share-link-input');
    if (input && input.value && !input.value.startsWith('Error')) {
      navigator.clipboard.writeText(input.value);
      var toast = document.getElementById('share-toast');
      if (toast) toast.style.display = 'block';
      var btn = document.getElementById('share-copy-btn');
      if (btn) { btn.textContent = artT('copied'); setTimeout(function() { btn.textContent = artT('copy'); }, 1800); }
    }
  }

  async function loadSharedIfNeeded() {
    var m = location.pathname.match(/^\/share\/([^/]+)/);
    if (!m) return;
    try {
      var res = await fetch('/api/share/' + encodeURIComponent(m[1]));
      var d = await res.json();
      if (d.ok && d.chat) {
        shareReadOnly = true;
        currentChatId = 'shared_' + m[1];
        chats[currentChatId] = { title: d.chat.title || '分享的對話', messages: d.chat.messages || [], readOnly: true };
        loadChatView();
        var inp = document.getElementById('prompt-input');
        if (inp) { inp.disabled = true; inp.placeholder = '分享的對話（唯讀）'; }
      }
    } catch(e) { reportError('loadShared', e, '無法載入分享的對話'); }
  }

