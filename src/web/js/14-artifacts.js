  function extractArtifact(markdown) {
    if (!markdown) return null;
    var cands = [];
    var re = /```([a-zA-Z0-9_+-]*)[^\n]*\r?\n([\s\S]*?)(?:```|$(?![\s\S]))/g;
    var m;
    while ((m = re.exec(markdown))) {
      var body = (m[2] || '').replace(/\s+$/, '');
      var lang = (m[1] || 'text').trim() || 'text';
      var kind = artifactKind({ lang: lang, content: body });
      var rich = kind === 'html' || kind === 'svg' || kind === 'mermaid';
      if (body.split('\n').length >= 10 || body.length > 360 || (rich && body.length > 80)) {
        cands.push({ lang: lang, content: body, rich: rich, title: guessArtTitle(lang, body) });
      }
      if (m[0].length === 0) re.lastIndex++;
    }
    var best = null;
    cands.forEach(function(c) {
      if (!best || (c.rich && !best.rich) || (c.rich === best.rich && c.content.length > best.content.length)) best = c;
    });
    if (best) {
      var heading = (markdown.match(/^#{1,3}\s+(.+)/m) || [])[1];
      if (heading && /^[<!{\[]/.test((best.title || '').trim())) best.title = clampArtTitle(heading);
      if (/^(<!doctype|<html)/i.test(best.title || '')) {
        var tt = best.content.match(/<title[^>]*>([^<]{1,120})<\/title>/i);
        best.title = clampArtTitle(tt ? tt[1] : (heading || 'HTML · Personal'));
      }
      delete best.rich;
    }
    if (!best && /^#\s+.+/m.test(markdown) && markdown.length > 500) {
      best = { lang: 'markdown', content: markdown, title: clampArtTitle((markdown.match(/^#\s+(.+)/m) || [,'Documento'])[1]) };
    }
    return best;
  }
  function guessArtTitle(lang, body) {
    var first = (body.split('\n').find(function(l) { return l.trim(); }) || '').replace(/^[#/*\s-]+/, '');
    return clampArtTitle(first) || ((lang || 'documento') + ' · Personal');
  }
  function clampArtTitle(value) {
    var s = String(value || '').replace(/\s+/g, ' ').trim();
    if (s.length <= 72) return s;
    var cut = s.slice(0, 72);
    var sp = cut.lastIndexOf(' ');
    return (sp >= 36 ? cut.slice(0, sp) : cut).replace(/[–—:,.-]+$/, '').trim();
  }
  function parseExtraLines(text, kind) {
    return String(text || '').split(/\n/).map(function(line) {
      line = line.trim();
      if (!line) return null;
      if (kind === 'widget') {
        var q = line.match(/^(?:quote|chart):?\s*\$?([A-Za-z0-9.=^-]{1,12})$/i);
        if (q) return { type: /^chart/i.test(line) ? 'chart' : 'quote', symbol: q[1].toUpperCase(), label: q[1].toUpperCase() };
        if (/^\$[A-Za-z]/.test(line)) return { type: 'quote', symbol: line.replace(/^\$/, '').toUpperCase().slice(0, 12) };
        if (/^note:\s*/i.test(line)) return { type: 'note', text: line.replace(/^note:\s*/i, '').slice(0, 280) };
        if (/^https?:\/\//i.test(line)) return { type: 'embed', url: line };
        var wp = line.split('|');
        if (wp.length >= 2) return { type: 'link', label: wp[0].trim(), url: wp.slice(1).join('|').trim() };
        return { type: 'note', text: line.slice(0, 280) };
      }
      var parts = line.split('|');
      if (parts.length >= 2) return { title: clampArtTitle(parts[0]), url: parts.slice(1).join('|').trim() };
      if (/^https?:\/\//i.test(line)) return { title: line, url: line };
      return { title: clampArtTitle(line), url: '' };
    }).filter(Boolean);
  }
  function extrasToText(list, kind) {
    return (list || []).map(function(it) {
      if (kind === 'widget') {
        if (it.type === 'quote' || it.type === 'chart') return (it.type === 'chart' ? 'chart:' : 'quote:') + (it.symbol || '');
        if (it.type === 'note') return 'note:' + (it.text || '');
        if (it.url && it.label) return it.label + ' | ' + it.url;
        return it.url || it.text || '';
      }
      if (it.title && it.url) return it.title + ' | ' + it.url;
      return it.url || it.title || '';
    }).join('\n');
  }
  function readArtExtras() {
    return {
      sources: parseExtraLines((document.getElementById('art-sources') || {}).value, 'source'),
      resources: parseExtraLines((document.getElementById('art-resources') || {}).value, 'resource'),
      widgets: parseExtraLines((document.getElementById('art-widgets') || {}).value, 'widget')
    };
  }
  function fillArtExtras(extras) {
    extras = extras || { sources: [], resources: [], widgets: [] };
    var s = document.getElementById('art-sources');
    var r = document.getElementById('art-resources');
    var w = document.getElementById('art-widgets');
    if (s) s.value = extrasToText(extras.sources, 'source');
    if (r) r.value = extrasToText(extras.resources, 'resource');
    if (w) w.value = extrasToText(extras.widgets, 'widget');
  }
  function updateTitleCount() {
    var title = document.getElementById('art-title');
    var count = document.getElementById('art-title-count');
    if (!title || !count) return;
    var n = (title.value || '').length;
    count.textContent = n + '/72';
  }
  var ART_FORMATS = [
    { id: 'html', label: 'HTML' },
    { id: 'markdown', label: 'Markdown' },
    { id: 'plaintext', label: 'Texto' },
    { id: 'code', label: 'Código' },
    { id: 'javascript', label: 'JavaScript' },
    { id: 'python', label: 'Python' },
    { id: 'json', label: 'JSON' },
    { id: 'csv', label: 'CSV / tabla' },
    { id: 'svg', label: 'SVG' },
    { id: 'mermaid', label: 'Mermaid' }
  ];
  function artifactKind(art) {
    var l = String((art && art.lang) || '').toLowerCase();
    var map = { html:'html', htm:'html', react:'html', jsx:'html', markdown:'markdown', md:'markdown', plaintext:'plaintext', text:'plaintext', txt:'plaintext', code:'code', javascript:'javascript', js:'javascript', ts:'javascript', typescript:'javascript', python:'python', py:'python', json:'json', csv:'csv', tsv:'csv', svg:'svg', mermaid:'mermaid', mmd:'mermaid' };
    if (map[l]) return map[l];
    var c = String((art && art.content) || '').trim();
    if (/^<svg[\s>]/i.test(c)) return 'svg';
    if (/^<!doctype html/i.test(c) || /^<html[\s>]/i.test(c)) return 'html';
    if (/^(graph|flowchart|sequenceDiagram|classDiagram|erDiagram|pie |gantt|mindmap)\b/m.test(c)) return 'mermaid';
    if (/^[\[{]/.test(c)) {
      try { JSON.parse(c); return 'json'; } catch (e) {}
    }
    return 'markdown';
  }
  function fillArtFormatSelect() {
    var sel = document.getElementById('art-format');
    if (!sel || sel.options.length) return;
    ART_FORMATS.forEach(function(f) {
      var o = document.createElement('option');
      o.value = f.id;
      o.textContent = f.label;
      sel.appendChild(o);
    });
  }
  function readArtifactDraft() {
    if (!currentArtifact) currentArtifact = { title: 'Artifact', content: '', lang: 'markdown' };
    var title = document.getElementById('art-title');
    var editor = document.getElementById('art-editor');
    var sel = document.getElementById('art-format');
    if (title) currentArtifact.title = clampArtTitle(title.value || '');
    currentArtifact.extras = readArtExtras();
    if (editor) currentArtifact.content = editor.value || '';
    if (sel && sel.value) currentArtifact.lang = sel.value;
    return currentArtifact;
  }
  function artPreviewShell(body, extraCss) {
    return '<!DOCTYPE html><html><head><meta charset="UTF-8"><style>html,body{margin:0;padding:0;background:#fff;color:#0f172a;font-family:Inter,ui-sans-serif,system-ui,sans-serif}body{padding:18px 20px;line-height:1.6}' +
      (extraCss || '') + '</style></head><body>' + body + '</body></html>';
  }
  function artCsvTable(text) {
    var rows = String(text || '').trim().split(/\r?\n/).filter(Boolean);
    if (!rows.length) return '<p>CSV vacío</p>';
    var cells = function(line, tag) {
      return line.split(',').map(function(cell) {
        return '<' + tag + '>' + escapeHtml(cell.trim()) + '</' + tag + '>';
      }).join('');
    };
    var html = '<table style="width:100%;border-collapse:collapse;font-size:13px"><thead><tr>' + cells(rows[0], 'th') + '</tr></thead><tbody>';
    rows.slice(1).forEach(function(r) { html += '<tr>' + cells(r, 'td') + '</tr>'; });
    return html + '</tbody></table>';
  }
  function artPreviewSrcdoc(kind, content) {
    var raw = content || '';
    if (kind === 'html') return raw;
    if (kind === 'svg') {
      return '<!DOCTYPE html><html><head><meta charset="UTF-8"><style>html,body{margin:0;height:100%;background:#fff;display:flex;align-items:center;justify-content:center}svg{max-width:96%;max-height:96%}</style></head><body>' + raw + '</body></html>';
    }
    if (kind === 'mermaid') {
      return '<!DOCTYPE html><html><head><meta charset="UTF-8"><script src="https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js"><\/script></head><body style="background:#080c14;margin:16px"><pre class="mermaid">' +
        String(raw).replace(/</g, '&lt;') + '</pre><script>mermaid.initialize({startOnLoad:true,theme:"dark",securityLevel:"strict"});<\/script></body></html>';
    }
    if (kind === 'markdown') {
      var html = raw;
      try {
        if (window.marked && typeof marked.parse === 'function') html = sanitizeHtml(marked.parse(raw));
        else html = '<pre>' + escapeHtml(raw) + '</pre>';
      } catch (e) { html = '<pre>' + escapeHtml(raw) + '</pre>'; }
      return artPreviewShell(html, 'pre{background:#0f172a;color:#e2e8f0;padding:12px;border-radius:8px;overflow:auto}code{font-family:ui-monospace,monospace}a{color:#0284c7}h1,h2,h3{margin:1.1em 0 .4em}th,td{border:1px solid #e2e8f0;padding:6px 8px}');
    }
    if (kind === 'csv') {
      return artPreviewShell(artCsvTable(raw), 'th,td{border:1px solid #e2e8f0;padding:6px 8px;text-align:left}th{background:#f8fafc}');
    }
    if (kind === 'json') {
      var pretty = raw;
      try { pretty = JSON.stringify(JSON.parse(raw), null, 2); } catch (e) {}
      return '<!DOCTYPE html><html><head><meta charset="UTF-8"><style>body{margin:0;background:#0c1220;color:#e2e8f0}pre{margin:0;padding:16px;font:13px/1.55 ui-monospace,monospace;white-space:pre-wrap}</style></head><body><pre>' + escapeHtml(pretty) + '</pre></body></html>';
    }
    if (kind === 'plaintext') {
      return artPreviewShell('<p style="white-space:pre-wrap;margin:0">' + escapeHtml(raw) + '</p>');
    }
    return '';
  }
  // Artifact previews load an isolated document from /sandbox/frame (own strict CSP,
  // opaque origin because the iframe sandbox lacks allow-same-origin) and receive
  // their HTML by postMessage. srcdoc would inherit the app's nonce CSP.
  var artFrameSeq = 0;
  function setPreviewFrame(frame, html) {
    if (!frame) return;
    frame._taHtml = typeof html === 'string' ? html : '';
    frame.removeAttribute('srcdoc');
    if (!frame._taHtml) { frame.src = 'about:blank'; return; }
    artFrameSeq += 1;
    frame.src = '/sandbox/frame?n=' + artFrameSeq;
  }
  window.addEventListener('message', function(e) {
    var d = e.data;
    if (!d || d.type !== 'ta-preview-ready') return;
    var frames = document.querySelectorAll('iframe.art-preview, iframe[data-ta-preview]');
    for (var i = 0; i < frames.length; i++) {
      var f = frames[i];
      if (f.contentWindow && e.source === f.contentWindow && typeof f._taHtml === 'string' && f._taHtml) {
        f.contentWindow.postMessage({ type: 'ta-preview', html: f._taHtml }, '*');
      }
    }
  });
  var artView = 'preview';
  var ART_I18N = {
    es: { preview: 'Vista previa', code: 'Código', download: 'Descargar', fullscreen: 'Pantalla completa', exitfs: 'Salir de pantalla completa', copied: 'Copiado', copy: 'Copiar', version: 'Versión', open: 'Abrir artifact', save: 'Guardar', close: 'Cerrar', extras: 'Fuentes, recursos y widgets', sources: 'Fuentes propias (una por línea: Título | https://…)', resources: 'Recursos (una por línea)', titlePh: 'Título corto (máx. 72)', editorPh: 'Escribe aquí el contenido. La IA genera una base; tú la editas.' },
    en: { preview: 'Preview', code: 'Code', download: 'Download', fullscreen: 'Full screen', exitfs: 'Exit full screen', copied: 'Copied', copy: 'Copy', version: 'Version', open: 'Open artifact', save: 'Save', close: 'Close', extras: 'Sources, resources and widgets', sources: 'Your sources (one per line: Title | https://…)', resources: 'Resources (one per line)', titlePh: 'Short title (max. 72)', editorPh: 'Write the content here. The AI drafts a base; you edit it.' },
    'zh-TW': { preview: '預覽', code: '程式碼', download: '下載', fullscreen: '全螢幕', exitfs: '離開全螢幕', copied: '已複製', copy: '複製', version: '版本', open: '開啟 artifact', save: '儲存', close: '關閉', extras: '來源、資源與小工具', sources: '自訂來源（每行一筆：標題 | https://…）', resources: '資源（每行一筆）', titlePh: '短標題（最多 72 字）', editorPh: '在這裡輸入內容。AI 先產生初稿，你再編輯。' },
    zh: { preview: '预览', code: '代码', download: '下载', fullscreen: '全屏', exitfs: '退出全屏', copied: '已复制', copy: '复制', version: '版本', open: '打开 artifact', save: '保存', close: '关闭', extras: '来源、资源与小组件', sources: '自定义来源（每行一条：标题 | https://…）', resources: '资源（每行一条）', titlePh: '短标题（最多 72 字）', editorPh: '在这里输入内容。AI 先生成初稿，你再编辑。' },
    ca: { preview: 'Vista prèvia', code: 'Codi', download: 'Baixa', fullscreen: 'Pantalla completa', exitfs: 'Surt de pantalla completa', copied: 'Copiat', copy: 'Copia', version: 'Versió', open: 'Obre l\'artifact' }
  };
  // 依介面語言挑字典：完整 id（zh-TW）→ 前兩碼（zh）→ 英文（其他語言不再退回西班牙文）
  function uiLangDict(dicts) {
    var l = (window.TA && TA.lang) ? String(TA.lang()) : String(document.documentElement.lang || 'en');
    if (l === 'zh-Hant') l = 'zh-TW';
    return dicts[l] || dicts[l.slice(0, 2)] || dicts.en;
  }
  function artT(k) {
    var d = uiLangDict(ART_I18N);
    return d[k] || ART_I18N.en[k] || k;
  }
  function localizeArtPanel() {
    document.querySelectorAll('[data-art-i18n]').forEach(function(el) { el.textContent = artT(el.getAttribute('data-art-i18n')); });
    document.querySelectorAll('[data-art-i18n-title]').forEach(function(el) {
      var v = artT(el.getAttribute('data-art-i18n-title'));
      el.title = v; el.setAttribute('aria-label', v);
    });
    document.querySelectorAll('[data-art-i18n-ph]').forEach(function(el) { el.placeholder = artT(el.getAttribute('data-art-i18n-ph')); });
    var vs = document.getElementById('art-version');
    if (vs) vs.setAttribute('aria-label', artT('version'));
    var fs = document.getElementById('art-fs-btn');
    var panel = document.getElementById('art-panel');
    if (fs && panel && panel.classList.contains('fs')) { fs.title = artT('exitfs'); fs.setAttribute('aria-label', artT('exitfs')); }
  }
  function artIsLive(kind) {
    return kind === 'html' || kind === 'svg' || kind === 'mermaid' || kind === 'markdown' || kind === 'json' || kind === 'csv' || kind === 'plaintext';
  }
  function setArtView(view) {
    var live = artIsLive(artifactKind(currentArtifact));
    artView = (view === 'code' || !live) ? 'code' : 'preview';
    var split = document.getElementById('art-split');
    if (split) {
      split.classList.toggle('view-code', artView === 'code');
      split.classList.toggle('view-preview', artView === 'preview');
    }
    document.querySelectorAll('.art-view-btn').forEach(function(b) {
      var on = b.getAttribute('data-view') === artView;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      if (b.getAttribute('data-view') === 'preview') b.disabled = !live;
    });
    if (artView === 'preview') {
      if (artPreviewTimer) { clearTimeout(artPreviewTimer); artPreviewTimer = 0; }
      readArtifactDraft();
      refreshArtifactPreview();
    }
  }
  function artPushVersion(art, content) {
    if (!art) return;
    if (!Array.isArray(art.versions)) art.versions = [];
    var last = art.versions[art.versions.length - 1];
    if (last && last.content === content) return;
    art.versions.push({ at: Date.now(), content: content });
    if (art.versions.length > 20) art.versions.shift();
  }
  function renderArtVersions() {
    var sel = document.getElementById('art-version');
    if (!sel) return;
    var vs = (currentArtifact && currentArtifact.versions) || [];
    sel.hidden = vs.length < 2;
    sel.innerHTML = '';
    vs.forEach(function(v, i) {
      var o = document.createElement('option');
      o.value = String(i);
      var d = new Date(v.at);
      o.textContent = 'v' + (i + 1) + ' · ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      sel.appendChild(o);
    });
    var cur = currentArtifact ? currentArtifact.content : '';
    var idx = vs.length - 1;
    for (var i = vs.length - 1; i >= 0; i--) { if (vs[i].content === cur) { idx = i; break; } }
    if (vs.length) sel.value = String(idx);
  }
  var ART_EXT = { html: ['html', 'text/html'], svg: ['svg', 'image/svg+xml'], markdown: ['md', 'text/markdown'], json: ['json', 'application/json'], csv: ['csv', 'text/csv'], mermaid: ['mmd', 'text/plain'], python: ['py', 'text/x-python'], javascript: ['js', 'text/javascript'], plaintext: ['txt', 'text/plain'], code: ['txt', 'text/plain'] };
  function downloadArtifact() {
    readArtifactDraft();
    if (!currentArtifact) return;
    var kind = artifactKind(currentArtifact);
    var ext = ART_EXT[kind] || ['txt', 'text/plain'];
    var name = (slugifyArtifact(currentArtifact.title) || 'artifact') + '.' + ext[0];
    var blob = new Blob([currentArtifact.content || ''], { type: ext[1] + ';charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function() { URL.revokeObjectURL(url); }, 1500);
  }
  function setArtFullscreen(on) {
    var panel = document.getElementById('art-panel');
    var btn = document.getElementById('art-fs-btn');
    if (!panel) return;
    panel.classList.toggle('fs', !!on);
    if (btn) {
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      var v = artT(on ? 'exitfs' : 'fullscreen');
      btn.title = v; btn.setAttribute('aria-label', v);
    }
  }
  function appendArtifactChip(container, art) {
    if (!container || !art) return;
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'art-chip';
    var kind = artifactKind(art);
    b.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>' +
      '<span class="art-chip-title"></span><span class="art-chip-kind"></span>';
    b.querySelector('.art-chip-title').textContent = art.title || 'Artifact';
    b.querySelector('.art-chip-kind').textContent = kind;
    b.setAttribute('aria-label', artT('open') + ': ' + (art.title || 'Artifact'));
    b.addEventListener('click', function() { openArtifact(art); });
    container.appendChild(b);
  }
  function refreshArtifactPreview() {
    var kind = artifactKind(currentArtifact);
    var live = artIsLive(kind);
    var preview = document.getElementById('art-preview');
    var split = document.getElementById('art-split');
    if (split) split.classList.toggle('no-preview', !live);
    if (!preview) return;
    if (!live) {
      preview.hidden = true;
      setPreviewFrame(preview, '');
      return;
    }
    preview.hidden = false;
    if (artView === 'code') { setPreviewFrame(preview, ''); return; }
    setPreviewFrame(preview, artPreviewSrcdoc(kind, (currentArtifact && currentArtifact.content) || ''));
  }
  function scheduleArtifactPreview() {
    if (artPreviewTimer) clearTimeout(artPreviewTimer);
    artPreviewTimer = setTimeout(function() {
      artPreviewTimer = 0;
      readArtifactDraft();
      refreshArtifactPreview();
    }, 220);
  }
  function requireAccount(action) {
    if (authToken && currentUser && (currentUser.email || currentUser.id)) return true;
    alert('Crea una cuenta o inicia sesión para ' + (action || 'publicar') + '. Las publicaciones van a tu @usuario y no se mezclan con las de otros.');
    if (typeof openSettingsModal === 'function') openSettingsModal('pane-account');
    return false;
  }
  function myHandle() {
    return (currentUser && currentUser.handle) || '';
  }
  function setArtifactDest(dest, persist) {
    artifactDest = dest === 'guide' ? 'guide' : 'artifact';
    if (persist && currentArtifact) currentArtifact.dest = artifactDest;
    document.querySelectorAll('.art-dest-btn').forEach(function(btn) {
      btn.classList.toggle('active', btn.getAttribute('data-dest') === artifactDest);
    });
    var hint = document.getElementById('art-dest-hint');
    var h = myHandle() || 'usuario';
    if (hint) {
      hint.textContent = artifactDest === 'guide'
        ? 'Se publica en Guides: guides.personal-ai.workers.dev/g/slug (URL automática).'
        : 'Se publica en Library: ai.personal-ai.workers.dev/library/slug (URL automática, sin @usuario).';
    }
  }
  function syncArtifactActions() {
    var openBtn = document.getElementById('art-open-btn');
    var unBtn = document.getElementById('art-unpublish-btn');
    var pubBtn = document.getElementById('art-publish-btn');
    var published = !!(currentArtifact && currentArtifact.url);
    if (openBtn) { openBtn.hidden = false; openBtn.disabled = !published; }
    if (unBtn) { unBtn.hidden = false; unBtn.disabled = !published; }
    if (pubBtn) { pubBtn.hidden = false; pubBtn.textContent = published ? 'Actualizar' : 'Publicar'; }
    setArtifactDest((currentArtifact && currentArtifact.dest) || artifactDest, false);
  }
  function openArtifact(art, opts) {
    currentArtifact = art || { title: 'Artifact', content: '', lang: 'markdown', dest: artifactDest };
    if (!currentArtifact.dest) currentArtifact.dest = artifactDest;
    setArtifactDest(currentArtifact.dest, false);
    fillArtFormatSelect();
    var kind = artifactKind(currentArtifact);
    currentArtifact.lang = kind;
    var panel = document.getElementById('art-panel');
    var title = document.getElementById('art-title');
    var editor = document.getElementById('art-editor');
    var sel = document.getElementById('art-format');
    if (title) title.value = clampArtTitle(currentArtifact.title || 'Artifact');
    if (editor) editor.value = currentArtifact.content || '';
    fillArtExtras(currentArtifact.extras);
    updateTitleCount();
    if (sel) sel.value = kind;
    artPushVersion(currentArtifact, currentArtifact.content || '');
    renderArtVersions();
    localizeArtPanel();
    artView = (opts && opts.view) || (artIsLive(kind) ? 'preview' : 'code');
    setArtView(artView);
    syncArtifactActions();
    if (panel) panel.classList.add('open');
    if (opts && opts.focus && editor) {
      editor.focus();
    }
  }
  function closeArtifact() {
    readArtifactDraft();
    var panel = document.getElementById('art-panel');
    var preview = document.getElementById('art-preview');
    if (preview) setPreviewFrame(preview, '');
    setArtFullscreen(false);
    if (panel) panel.classList.remove('open');
  }
  function slugifyArtifact(value) {
    return String(value || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
  }
  async function publishArtifact() {
    readArtifactDraft();
    if (!currentArtifact) return;
    if (!requireAccount('publicar')) return;
    if (!(currentArtifact.content || '').trim()) {
      alert('Escribe algo en el editor antes de publicar.');
      return;
    }
    var dest = artifactDest === 'guide' ? 'guide' : 'artifact';
    currentArtifact.dest = dest;
    currentArtifact.title = clampArtTitle(currentArtifact.title || '');
    var handle = myHandle() || 'usuario';
    var btn = document.getElementById('art-publish-btn');
    if (btn) { btn.disabled = true; btn.textContent = 'Publicando…'; }
    try {
      var res = await fetch('/api/artifact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + authToken },
        body: JSON.stringify({
          title: currentArtifact.title,
          slug: currentArtifact.slug || '',
          content: currentArtifact.content,
          lang: currentArtifact.lang || 'markdown',
          dest: dest,
          extras: currentArtifact.extras || readArtExtras()
        })
      });
      var data = await res.json().catch(function() { return {}; });
      if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
      currentArtifact.slug = data.slug || slug;
      currentArtifact.url = data.url;
      currentArtifact.dest = data.dest || dest;
      currentArtifact.handle = data.handle || handle;
      if (data.user) {
        currentUser = data.user;
        try { localStorage.setItem('personal_ai_user', JSON.stringify(currentUser)); } catch (e) {}
        updateUserUI();
      }
      syncArtifactActions();
      if (data.url && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(data.url).catch(function() {});
      }
      if (data.url) window.open(data.url, '_blank', 'noopener');
      if (sidebarView === 'artifacts') loadPublishedArtifacts();
    } catch (err) {
      alert(err.message || 'No se pudo publicar');
      if (btn) btn.textContent = 'Publicar';
    } finally {
      if (btn) btn.disabled = false;
      syncArtifactActions();
    }
  }
  async function unpublishArtifact() {
    if (!currentArtifact || !currentArtifact.slug) return;
    if (!requireAccount('despublicar')) return;
    var dest = currentArtifact.dest === 'guide' ? 'guide' : 'artifact';
    if (!window.confirm('¿Despublicar ' + (currentArtifact.url || currentArtifact.slug) + '?')) return;
    var btn = document.getElementById('art-unpublish-btn');
    if (btn) btn.disabled = true;
    try {
      var res = await fetch('/api/artifact/' + encodeURIComponent(currentArtifact.slug) + '?dest=' + dest, {
        method: 'DELETE',
        headers: { 'Authorization': 'Bearer ' + authToken }
      });
      var data = await res.json().catch(function() { return {}; });
      if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
      currentArtifact.url = '';
      currentArtifact.slug = '';
      syncArtifactActions();
      if (sidebarView === 'artifacts') loadPublishedArtifacts();
    } catch (err) {
      alert(err.message || 'No se pudo despublicar');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

