  function toggleSidebar(open) {
    var sb = document.getElementById('sidebar');
    var ov = document.getElementById('sidebar-overlay');
    var closeBtn = document.getElementById('sidebar-close-btn');
    if (!sb) return;
    if (open) { sb.classList.add('open'); if (ov) ov.classList.add('active'); if (closeBtn) closeBtn.style.display = 'flex'; }
    else { sb.classList.remove('open'); if (ov) ov.classList.remove('active'); if (closeBtn) closeBtn.style.display = 'none'; }
  }

  function dayBucket(ts) {
    var d = new Date(Number(ts));
    var now = new Date();
    var start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    if (d.getTime() >= start) return t('today');
    if (d.getTime() >= start - 86400000) return t('yesterday');
    if (d.getTime() >= start - 6 * 86400000) return t('week');
    return t('older');
  }

  // sidebarView 現在代表「主畫面開著哪個完整頁面」：'chats' = 沒有開頁面（顯示聊天）。
  // 側邊欄永遠顯示最近專案捷徑＋依日期分組的聊天記錄；專案／文件／Prompts 在主畫面開。
  var MAIN_PAGES = ['projects', 'docs', 'prompts', 'artifacts'];
  function setSidebarView(view) {
    if (MAIN_PAGES.indexOf(view) >= 0) openMainPage(view);
    else closeMainPage();
  }
  function pageTitle(view) {
    var nb = document.getElementById('tab-' + view);
    var lbl = nb && nb.querySelector('span');
    return (lbl && lbl.textContent) || (view === 'prompts' ? 'Prompts' : t(view));
  }
  function openMainPage(view) {
    sidebarView = view;
    var main = document.querySelector('.ta-main');
    var page = document.getElementById('main-page');
    MAIN_PAGES.forEach(function(v) {
      var el = document.getElementById('tab-' + v);
      if (el) { el.classList.toggle('active', v === view); if (v === view) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current'); }
    });
    if (main) main.classList.add('page-open');
    if (page) page.hidden = false;
    var ttl = document.getElementById('main-page-title');
    if (ttl) ttl.textContent = pageTitle(view);
    var q = document.getElementById('main-page-search');
    if (q) q.value = '';
    if (window.innerWidth <= 860) toggleSidebar(false);
    if (view === 'artifacts') loadPublishedArtifacts();
    else renderSidebar();
  }
  // noRender：呼叫端稍後自己會 renderSidebar（例如切換聊天）
  function closeMainPage(noRender) {
    var wasOpen = sidebarView !== 'chats';
    sidebarView = 'chats';
    var main = document.querySelector('.ta-main');
    var page = document.getElementById('main-page');
    if (main) main.classList.remove('page-open');
    if (page) page.hidden = true;
    MAIN_PAGES.forEach(function(v) {
      var el = document.getElementById('tab-' + v);
      if (el) { el.classList.remove('active'); el.removeAttribute('aria-current'); }
    });
    if (!noRender) renderSidebar();
    if (wasOpen) { var pi = document.getElementById('prompt-input'); if (pi && window.innerWidth > 860) pi.focus(); }
  }
  function renderMainPage() {
    var list = document.getElementById('main-page-list');
    if (!list || sidebarView === 'chats') return;
    var q = document.getElementById('main-page-search');
    var filterText = ((q && q.value) || '').trim().toLowerCase();
    list.innerHTML = '';
    if (sidebarView === 'projects') return renderProjectsList(list, filterText);
    if (sidebarView === 'docs') return renderDocsList(list, filterText);
    if (sidebarView === 'artifacts') return renderArtifactsList(list, filterText);
    if (sidebarView === 'prompts') { if (window.TAP) TAP.renderSidebar(list, filterText); }
  }
  window.TA_PAGE_RERENDER = function(view) { if (sidebarView === view) renderMainPage(); };

  function renderSidebar(filterText) {
    filterText = (filterText || (document.getElementById('history-search') && document.getElementById('history-search').value) || '').trim().toLowerCase();
    var list = document.getElementById('history-list');
    if (list) {
      list.innerHTML = '';
      renderHistoryList(list, filterText);
    }
    renderMainPage();
  }

  // 側邊欄上方的最近專案捷徑（最多 5 個，依最近對話時間），完整清單在「專案」頁面
  var RECENT_PROJECTS = 5;
  function renderRecentProjects(list) {
    if (!Array.isArray(projects) || !projects.length) return;
    var last = {};
    Object.keys(chats).forEach(function(k) {
      var c = chats[k];
      if (c && c.projectId) last[c.projectId] = Math.max(last[c.projectId] || 0, Number((c.updatedAt || c.updated)) || Number(k) || 0);
    });
    var recent = projects.filter(Boolean).slice().sort(function(a, b) { return (last[b.id] || 0) - (last[a.id] || 0); }).slice(0, RECENT_PROJECTS);
    var h = document.createElement('div');
    h.className = 'history-section-title sb-section-head';
    h.innerHTML = '<span>' + escapeHtml(t('projects')) + '</span>' +
      (projects.length > RECENT_PROJECTS ? '<button type="button" class="sb-section-link" id="recent-projects-all">' + escapeHtml(t('seeAll')) + '</button>' : '');
    list.appendChild(h);
    var all = h.querySelector('#recent-projects-all');
    if (all) all.onclick = function() { openMainPage('projects'); };
    recent.forEach(function(p) {
      var item = document.createElement('button');
      item.type = 'button';
      item.className = 'history-item proj-shortcut' + (p.id === currentProjectId ? ' active' : '');
      item.setAttribute('data-proj-shortcut', p.id);
      item.title = p.name || '';
      item.innerHTML = PROJ_ICON + '<span class="history-title">' + escapeHtml(p.name || '—') + '</span>';
      item.onclick = function() { switchProject(p.id); if (window.innerWidth <= 860) toggleSidebar(false); };
      list.appendChild(item);
    });
  }

  // ---- 側邊欄：桌面版收合與拖曳調整寬度（存在 localStorage）----
  var SB_MIN = 220, SB_MAX = 480;
  function isDesktop() { return window.innerWidth > 860; }
  function setSidebarCollapsed(on) {
    document.documentElement.classList.toggle('sb-collapsed', !!on);
    try { if (on) localStorage.setItem('ta_sb_collapsed', '1'); else localStorage.removeItem('ta_sb_collapsed'); } catch(e) {}
  }
  function setSidebarWidth(px, save) {
    var w = Math.max(SB_MIN, Math.min(SB_MAX, Math.round(px)));
    document.documentElement.style.setProperty('--sb', w + 'px');
    if (save) { try { localStorage.setItem('ta_sb_width', String(w)); } catch(e) {} }
    return w;
  }
  function resetSidebarWidth() {
    document.documentElement.style.removeProperty('--sb');
    try { localStorage.removeItem('ta_sb_width'); } catch(e) {}
  }
  function showHistorySearch(focus) {
    var box = document.getElementById('history-search-box');
    var btn = document.getElementById('history-search-btn');
    if (box) box.hidden = false;
    if (btn) btn.setAttribute('aria-expanded', 'true');
    var inp = document.getElementById('history-search');
    if (focus && inp) inp.focus();
  }
  function hideHistorySearch() {
    var box = document.getElementById('history-search-box');
    var btn = document.getElementById('history-search-btn');
    var inp = document.getElementById('history-search');
    if (inp && inp.value) { inp.value = ''; renderSidebar(''); }
    if (box) box.hidden = true;
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }
  var sidebarLayoutReady = false;
  function initSidebarLayout() {
    if (sidebarLayoutReady) return; // 初始化可能被呼叫兩次（DOMContentLoaded＋load），避免重複掛事件
    sidebarLayoutReady = true;
    try {
      if (localStorage.getItem('ta_sb_collapsed') === '1') document.documentElement.classList.add('sb-collapsed');
      var sw = Number(localStorage.getItem('ta_sb_width'));
      if (sw) setSidebarWidth(sw, false);
    } catch(e) {}
    var collapseBtn = document.getElementById('sidebar-collapse-btn');
    if (collapseBtn) collapseBtn.addEventListener('click', function() {
      if (isDesktop()) setSidebarCollapsed(true); else toggleSidebar(false);
    });
    var searchBtn = document.getElementById('history-search-btn');
    if (searchBtn) searchBtn.addEventListener('click', function() {
      var box = document.getElementById('history-search-box');
      if (box && !box.hidden) hideHistorySearch(); else showHistorySearch(true);
    });
    var hs = document.getElementById('history-search');
    if (hs) hs.addEventListener('keydown', function(e) { if (e.key === 'Escape') { e.preventDefault(); hideHistorySearch(); } });
    document.querySelectorAll('.sb-nav-btn').forEach(function(b) {
      b.addEventListener('click', function() {
        var v = b.getAttribute('data-page');
        if (sidebarView === v) closeMainPage(); else openMainPage(v);
      });
    });
    var pq = document.getElementById('main-page-search');
    if (pq) pq.addEventListener('input', renderMainPage);
    var pc = document.getElementById('main-page-close');
    if (pc) pc.addEventListener('click', function() { closeMainPage(); });
    document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape' && sidebarView !== 'chats' && !document.querySelector('dialog[open], .modal.open, .tap-dialog[open]')) closeMainPage();
    });
    var rz = document.getElementById('sb-resizer');
    var sb = document.getElementById('sidebar');
    if (rz && sb) {
      var dragging = false;
      rz.addEventListener('pointerdown', function(e) {
        if (!isDesktop()) return;
        dragging = true;
        try { rz.setPointerCapture(e.pointerId); } catch(err) {}
        document.documentElement.classList.add('sb-resizing');
        e.preventDefault();
      });
      rz.addEventListener('pointermove', function(e) {
        if (!dragging) return;
        setSidebarWidth(e.clientX - sb.getBoundingClientRect().left, false);
      });
      var end = function(e) {
        if (!dragging) return;
        dragging = false;
        document.documentElement.classList.remove('sb-resizing');
        setSidebarWidth(sb.getBoundingClientRect().width, true);
      };
      rz.addEventListener('pointerup', end);
      rz.addEventListener('pointercancel', end);
      rz.addEventListener('dblclick', resetSidebarWidth);
      rz.addEventListener('keydown', function(e) {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        setSidebarWidth(sb.getBoundingClientRect().width + (e.key === 'ArrowRight' ? 16 : -16), true);
      });
    }
  }

  async function loadPublishedArtifacts() {
    if (!authToken) {
      publishedArtifacts = [];
      renderSidebar();
      return;
    }
    try {
      var res = await fetch('/api/artifact', { headers: { 'Authorization': 'Bearer ' + authToken } });
      var data = await res.json().catch(function() { return {}; });
      publishedArtifacts = Array.isArray(data.artifacts) ? data.artifacts : [];
      if (data.handle && currentUser) {
        currentUser.handle = data.handle;
        try { localStorage.setItem('personal_ai_user', JSON.stringify(currentUser)); } catch (e2) {}
        updateUserUI();
      }
    } catch (e) {
      publishedArtifacts = [];
    }
    renderSidebar();
  }

  async function openPublishedArtifact(slug, dest) {
    if (!authToken || !slug) return;
    try {
      var res = await fetch('/api/artifact/' + encodeURIComponent(slug) + '?dest=' + encodeURIComponent(dest || 'artifact'), {
        headers: { 'Authorization': 'Bearer ' + authToken }
      });
      var data = await res.json().catch(function() { return {}; });
      if (!res.ok || !data.artifact) throw new Error(data.error || 'No se pudo abrir');
      var rec = data.artifact;
      openArtifact({
        title: rec.title,
        content: rec.content,
        lang: rec.lang || 'markdown',
        slug: rec.slug,
        url: rec.url,
        dest: rec.dest || 'artifact',
        handle: rec.handle || '',
        extras: rec.extras || { sources: [], resources: [], widgets: [] }
      }, { focus: true });
    } catch (err) {
      alert(err.message || 'No se pudo abrir el artifact');
    }
  }

  function renderArtifactsList(list, filterText) {
    var neu = document.createElement('button');
    neu.type = 'button';
    neu.className = 'new-chat-btn';
    neu.style.margin = '4px 4px 6px';
    neu.innerHTML = '<span>+ Nuevo artifact</span>';
    neu.addEventListener('click', function() {
      openArtifact({ title: 'Artifact', content: '', lang: 'markdown' }, { focus: true });
    });
    list.appendChild(neu);
    var head = document.createElement('a');
    head.href = '/artifact';
    head.target = '_blank';
    head.rel = 'noopener';
    head.className = 'new-chat-btn ghost';
    head.style.margin = '0 4px 10px';
    head.style.textDecoration = 'none';
    head.innerHTML = '<span>Ver página pública</span>';
    list.appendChild(head);
    if (!authToken) {
      var need = document.createElement('div');
      need.className = 'empty-side';
      need.textContent = 'Crea una cuenta o inicia sesión. Solo verás lo tuyo, firmado con @usuario.';
      list.appendChild(need);
      return;
    }
    var filtered = publishedArtifacts.filter(function(a) {
      if (!filterText) return true;
      return (a.title || '').toLowerCase().includes(filterText) || (a.slug || '').toLowerCase().includes(filterText);
    });
    if (!filtered.length) {
      var emptyA = document.createElement('div');
      emptyA.className = 'empty-side';
      emptyA.textContent = 'Aún no has publicado artifacts.';
      list.appendChild(emptyA);
      return;
    }
    filtered.forEach(function(a) {
      var item = document.createElement('div');
      item.className = 'doc-item art-row';
      var top = document.createElement('div');
      var title = document.createElement('span');
      title.className = 'doc-title';
      title.textContent = a.title || a.slug;
      top.appendChild(title);
      item.appendChild(top);
      var slugEl = document.createElement('div');
      slugEl.className = 'art-row-slug';
      var destLabel = a.dest === 'guide' ? 'Guides' : 'Library';
      slugEl.innerHTML = '<span class="art-row-dest">' + destLabel + '</span> · ' +
        escapeHtml((a.handle ? '@' + a.handle + '/' : '') + a.slug);
      item.appendChild(slugEl);
      var actions = document.createElement('div');
      actions.className = 'art-row-actions';
      var openPub = document.createElement('button');
      openPub.type = 'button';
      openPub.className = 'topbar-action-btn';
      openPub.textContent = 'Abrir';
      openPub.addEventListener('click', function(e) {
        e.stopPropagation();
        window.open(a.url || (a.dest === 'guide'
          ? ('https://guides.personal-ai.workers.dev/u/@' + (a.handle || '') + '/' + a.slug)
          : ('/library/' + a.slug)), '_blank', 'noopener');
      });
      var preview = document.createElement('button');
      preview.type = 'button';
      preview.className = 'topbar-action-btn';
      preview.textContent = 'Ver';
      preview.addEventListener('click', function(e) {
        e.stopPropagation();
        openPublishedArtifact(a.slug, a.dest);
      });
      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'topbar-action-btn';
      del.textContent = 'Despublicar';
      del.addEventListener('click', function(e) {
        e.stopPropagation();
        currentArtifact = { title: a.title, slug: a.slug, url: a.url, content: '', lang: a.lang, dest: a.dest || 'artifact', handle: a.handle };
        unpublishArtifact().then(function() { loadPublishedArtifacts(); });
      });
      actions.appendChild(preview);
      actions.appendChild(openPub);
      actions.appendChild(del);
      item.appendChild(actions);
      item.addEventListener('click', function() { openPublishedArtifact(a.slug, a.dest); });
      list.appendChild(item);
    });
  }

  function renderHistoryList(list, filterText) {
    var keys = Object.keys(chats).sort(function(a, b) {
      var pa = chats[a] && chats[a].pinned ? 1 : 0;
      var pb = chats[b] && chats[b].pinned ? 1 : 0;
      if (pa !== pb) return pb - pa;
      return Number(b) - Number(a);
    });
    keys = keys.filter(function(k) {
      var c = chats[k];
      if (!c) return false;
      if (currentProjectId && c.projectId !== currentProjectId) return false;
      if (!!c.archived !== showArchived) return false;
      if (filterText && !(c.title || '').toLowerCase().includes(filterText)) return false;
      return true;
    });
    var archCount = Object.keys(chats).filter(function(k) { return chats[k] && chats[k].archived; }).length;
    if (archCount || showArchived) {
      var archBar = document.createElement('div');
      archBar.className = 'hist-bar';
      archBar.innerHTML = '<button type="button" class="hist-bar-btn" id="toggle-archived">' +
        (showArchived ? '← ' + t('chats') : t('archived') + (archCount ? ' (' + archCount + ')' : '')) + '</button>';
      list.appendChild(archBar);
    }
    if (currentProjectId) {
      var proj = projects.find(function(p) { return p.id === currentProjectId; });
      var bar = document.createElement('div');
      bar.className = 'proj-bar';
      bar.innerHTML = PROJ_ICON + '<span class="proj-bar-name">' + escapeHtml((proj && proj.name) || '—') + '</span>' +
        '<button type="button" class="hist-bar-btn" id="clear-project-filter">' + escapeHtml(pt('exit')) + '</button>';
      list.appendChild(bar);
    }
    if (!currentProjectId && !showArchived && !filterText) renderRecentProjects(list);
    if (!keys.length) {
      var emptyH = document.createElement('div');
      emptyH.className = 'empty-side';
      emptyH.textContent = t('noChats');
      list.appendChild(emptyH);
      return;
    }
    var lastBucket = '';
    keys.forEach(function(k) {
      var bucket = dayBucket(k);
      if (bucket !== lastBucket) {
        var h = document.createElement('div');
        h.className = 'history-section-title';
        h.textContent = bucket;
        list.appendChild(h);
        lastBucket = bucket;
      }
      var item = document.createElement('div');
      item.className = 'history-item' + (k === currentChatId ? ' active' : '');
      item.innerHTML = '<span class="history-title">' + (chats[k].pinned ? '• ' : '') + escapeHtml(chats[k].title || t('chats')) + '</span>' +
        '<button class="history-del-btn" data-arch-id="' + k + '" title="' + (chats[k].archived ? t('unarchive') : t('archive')) + '">▭</button>' +
        '<button class="history-del-btn" data-pin-id="' + k + '" title="' + t('pin') + '">*</button>' +
        '<button class="history-del-btn" data-del-id="' + k + '" title="✕">✕</button>';
      item.onclick = function(e) {
        if (e.target.getAttribute('data-arch-id')) {
          chats[k].archived = !chats[k].archived;
          saveChats();
          renderSidebar();
          return;
        }
        if (e.target.getAttribute('data-pin-id')) {
          chats[k].pinned = !chats[k].pinned;
          saveChats();
          renderSidebar();
          return;
        }
        if (e.target.classList.contains('history-del-btn')) {
          var delId = e.target.getAttribute('data-del-id') || k;
          if (localStorage.getItem('ta_confirm_del') !== '0' && !confirm(t('confirmDeleteOne'))) return;
          delete chats[delId];
          saveChats();
          if (delId === currentChatId) startNewChat();
          else renderSidebar();
          return;
        }
        if (chats[k].projectId && projectById(chats[k].projectId) && chats[k].projectId !== currentProjectId) {
          switchProject(chats[k].projectId);
          if (window.innerWidth <= 860) toggleSidebar(false);
          return;
        }
        closeMainPage(true);
        currentChatId = k;
        loadChatView();
        renderSidebar();
        updateTempBadge();
        if (window.innerWidth <= 860) toggleSidebar(false);
      };
      list.appendChild(item);
    });
  }

  var PROJ_ICON = '<svg class="proj-ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.5h7.5A2.5 2.5 0 0 1 21 10v6.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5z"/></svg>';
  var PROJ_EDIT_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>';
  var PROJ_DEL_ICON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>';
  var PROJ_I18N = {
    es: { emptyTitle: 'Aún no hay proyectos', newProject: 'Nuevo proyecto', editProject: 'Editar proyecto', name: 'Nombre', namePh: 'Ej.: Lanzamiento de la web', desc: 'Descripción', descPh: '¿De qué trata este proyecto?', instr: 'Instrucciones', instrPh: 'Cómo debe responder el asistente en este proyecto: contexto, tono, formato…', role: 'Rol por defecto', files: 'Archivos', filesHint: 'Texto, Markdown, CSV, JSON o código · máx. 200 KB por archivo. Se usan como contexto en los chats del proyecto.', addFiles: 'Añadir archivos', noFiles: 'Sin archivos todavía', remove: 'Quitar', cancel: 'Cancelar', save: 'Guardar', create: 'Crear proyecto', del: 'Eliminar', delTitle: '¿Eliminar el proyecto?', delBody: 'Se eliminarán «{n}» y sus archivos. Las conversaciones se conservan, sin proyecto.', edit: 'Editar', exit: 'Salir', label: 'Proyecto', chatsN: '{n} chats', chat1: '1 chat', filesN: '{n} archivos', file1: '1 archivo', empty: 'Agrupa chats, instrucciones y archivos por tema.', nameReq: 'Ponle un nombre al proyecto.', tooBig: '{f}: demasiado grande (máx. 200 KB)', notText: '{f}: formato no compatible', created: 'Proyecto creado', saved: 'Proyecto guardado', deleted: 'Proyecto eliminado', switched: 'Proyecto activo: {n}', left: 'Sin proyecto activo', ctxHead: 'Contexto del proyecto «{n}»', instrHead: 'Instrucciones del proyecto' },
    en: { emptyTitle: 'No projects yet', newProject: 'New project', editProject: 'Edit project', name: 'Name', namePh: 'e.g. Website launch', desc: 'Description', descPh: 'What is this project about?', instr: 'Instructions', instrPh: 'How the assistant should answer in this project: context, tone, format…', role: 'Default role', files: 'Files', filesHint: 'Text, Markdown, CSV, JSON or code · max 200 KB per file. Used as context in this project’s chats.', addFiles: 'Add files', noFiles: 'No files yet', remove: 'Remove', cancel: 'Cancel', save: 'Save', create: 'Create project', del: 'Delete', delTitle: 'Delete project?', delBody: '“{n}” and its files will be deleted. Conversations are kept, without a project.', edit: 'Edit', exit: 'Exit', label: 'Project', chatsN: '{n} chats', chat1: '1 chat', filesN: '{n} files', file1: '1 file', empty: 'Group chats, instructions and files by topic.', nameReq: 'Give the project a name.', tooBig: '{f}: too large (max 200 KB)', notText: '{f}: unsupported format', created: 'Project created', saved: 'Project saved', deleted: 'Project deleted', switched: 'Active project: {n}', left: 'No active project', ctxHead: 'Context for project “{n}”', instrHead: 'Project instructions' },
    ca: { emptyTitle: 'Encara no hi ha projectes', newProject: 'Nou projecte', editProject: 'Edita el projecte', name: 'Nom', namePh: 'P. ex.: Llançament del web', desc: 'Descripció', descPh: 'De què tracta aquest projecte?', instr: 'Instruccions', instrPh: 'Com ha de respondre l’assistent en aquest projecte: context, to, format…', role: 'Rol per defecte', files: 'Fitxers', filesHint: 'Text, Markdown, CSV, JSON o codi · màx. 200 KB per fitxer. S’usen com a context als xats del projecte.', addFiles: 'Afegeix fitxers', noFiles: 'Encara no hi ha fitxers', remove: 'Treu', cancel: 'Cancel·la', save: 'Desa', create: 'Crea el projecte', del: 'Elimina', delTitle: 'Vols eliminar el projecte?', delBody: 'S’eliminaran «{n}» i els seus fitxers. Les converses es conserven, sense projecte.', edit: 'Edita', exit: 'Surt', label: 'Projecte', chatsN: '{n} xats', chat1: '1 xat', filesN: '{n} fitxers', file1: '1 fitxer', empty: 'Agrupa xats, instruccions i fitxers per tema.', nameReq: 'Posa un nom al projecte.', tooBig: '{f}: massa gran (màx. 200 KB)', notText: '{f}: format no compatible', created: 'Projecte creat', saved: 'Projecte desat', deleted: 'Projecte eliminat', switched: 'Projecte actiu: {n}', left: 'Cap projecte actiu', ctxHead: 'Context del projecte «{n}»', instrHead: 'Instruccions del projecte' },
    'zh-TW': { emptyTitle: '還沒有專案', newProject: '新專案', editProject: '編輯專案', name: '名稱', namePh: '例：網站上線', desc: '說明', descPh: '這個專案在做什麼？', instr: '指示', instrPh: '助理在這個專案中應如何回答：背景、語氣、格式…', role: '預設角色', files: '檔案', filesHint: '文字、Markdown、CSV、JSON 或程式碼・每個檔案最多 200 KB，會作為本專案對話的背景資料。', addFiles: '新增檔案', noFiles: '還沒有檔案', remove: '移除', cancel: '取消', save: '儲存', create: '建立專案', del: '刪除', delTitle: '要刪除專案嗎？', delBody: '「{n}」和它的檔案會被刪除。對話會保留，但不再屬於任何專案。', edit: '編輯', exit: '離開', label: '專案', chatsN: '{n} 個對話', chat1: '1 個對話', filesN: '{n} 個檔案', file1: '1 個檔案', empty: '依主題整理對話、指示與檔案。', nameReq: '請替專案取個名字。', tooBig: '{f}：檔案太大（最多 200 KB）', notText: '{f}：不支援的格式', created: '專案已建立', saved: '專案已儲存', deleted: '專案已刪除', switched: '目前專案：{n}', left: '未選擇專案', ctxHead: '專案「{n}」的背景資料', instrHead: '專案指示' },
    zh: { emptyTitle: '还没有项目', newProject: '新项目', editProject: '编辑项目', name: '名称', namePh: '例：网站上线', desc: '说明', descPh: '这个项目是做什么的？', instr: '指示', instrPh: '助手在这个项目中应如何回答：背景、语气、格式…', role: '默认角色', files: '文件', filesHint: '文本、Markdown、CSV、JSON 或代码・每个文件最多 200 KB，会作为本项目对话的背景资料。', addFiles: '添加文件', noFiles: '还没有文件', remove: '移除', cancel: '取消', save: '保存', create: '创建项目', del: '删除', delTitle: '要删除项目吗？', delBody: '「{n}」及其文件将被删除。对话会保留，但不再属于任何项目。', edit: '编辑', exit: '退出', label: '项目', chatsN: '{n} 个对话', chat1: '1 个对话', filesN: '{n} 个文件', file1: '1 个文件', empty: '按主题整理对话、指示与文件。', nameReq: '请给项目起个名字。', tooBig: '{f}：文件太大（最多 200 KB）', notText: '{f}：不支持的格式', created: '项目已创建', saved: '项目已保存', deleted: '项目已删除', switched: '当前项目：{n}', left: '未选择项目', ctxHead: '项目「{n}」的背景资料', instrHead: '项目指示' }
  };
