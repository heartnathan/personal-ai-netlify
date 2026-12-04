  function t(k) { return (window.TA && TA.t) ? TA.t(k) : k; }
  var THEME_COLORS = { dark: '#000000', gray: '#18181b', dim: '#0d1117', navy: '#0b1220', light: '#f4f4f5', paper: '#f4efe6', hacker: '#000000', cyberpunk: '#0d021a', sunset: '#1f101d', ocean: '#061325', forest: '#07130e', rose: '#fff1f2', lavender: '#f8f6fc' };
  var ACCENT_OK = { 'auto': 1, '#38bdf8': 1, '#a1a1aa': 1, '#34d399': 1, '#2dd4bf': 1, '#818cf8': 1, '#a78bfa': 1, '#f59e0b': 1, '#fb7185': 1 };
  function applyAppearance() {
    var theme = localStorage.getItem('ta_theme') || 'dark';
    var resolved = theme;
    if (theme === 'system') {
      resolved = (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) ? 'light' : 'dark';
    }
    if (!THEME_COLORS[resolved]) resolved = 'dark';
    var accent = localStorage.getItem('ta_accent') || 'auto';
    if (!ACCENT_OK[accent]) accent = 'auto';
    document.documentElement.setAttribute('data-theme', resolved);
    if (accent === 'auto') document.documentElement.style.removeProperty('--blue');
    else document.documentElement.style.setProperty('--blue', accent);
    document.documentElement.setAttribute('data-font', localStorage.getItem('ta_font') || 'md');
    document.documentElement.classList.toggle('compact-sb', localStorage.getItem('ta_compact_sb') === '1');
    document.documentElement.classList.toggle('reduce-motion', localStorage.getItem('ta_reduce_motion') === '1');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_COLORS[resolved] || '#000000');
  }
  applyAppearance();
  if (window.matchMedia) {
    try { window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', applyAppearance); } catch (e) {}
  }
  if (localStorage.getItem('ta_ephemeral') === '1') chats = {};
  var SEND_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
  var STOP_ICON = '<svg width="14" height="14" viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor"/></svg>';
  var currentArtifact = null;
  var artPreviewTimer = 0;
  var artifactDest = 'artifact';
  var shareReadOnly = false;
  var showArchived = false;

  function escapeHtml(str) {
    return (str || '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }

  function parseMarkdownFull(src) {
    if (!src) return '';
    var text = src;
    var codeBlocks = [];
    text = text.replace(/```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g, function(match, lang, code) {
      var placeholder = '§§CODEBLOCK_' + codeBlocks.length + '§§';
      var safeLang = lang.trim() || 'code';
      var html = '<div class="code-block-box"><div class="code-block-header"><span>' + escapeHtml(safeLang) + '</span>' +
        '<button class="code-copy-btn" data-code="' + encodeURIComponent(code) + '">' + artT('copy') + '</button></div>' +
        '<pre class="code-block-pre"><code>' + escapeHtml(code) + '</code></pre></div>';
      codeBlocks.push(html);
      return placeholder;
    });
    text = escapeHtml(text);
    text = text.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, function(match, alt, url) {
      return '<div class="ai-image-card"><img src="' + url + '" alt="' + alt + '" class="ai-image-img" data-img-url="' + url + '" loading="lazy">' +
        '<div class="ai-image-footer"><span style="font-size:0.75rem;font-weight:600">' + alt + '</span>' +
        '<a href="' + url + '" target="_blank" download="personal-ai-visual.jpg" class="topbar-action-btn" style="text-decoration:none;padding:3px 8px;font-size:0.7rem">' + artT('download') + '</a></div></div>';
    });
    text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" style="color:var(--blue);text-decoration:none">$1</a>');
    var lines = text.split(/\r?\n/);
    var inTable = false; var tableRows = []; var newLines = [];
    function buildHtmlTable(rows) {
      if (!rows.length) return '';
      var hasSep = rows.some(function(r) { return r.type === 'sep'; });
      var html = '<div class="table-wrapper"><table class="ta-table">';
      var headerDone = false; var tbodyOpen = false;
      for (var r = 0; r < rows.length; r++) {
        var item = rows[r];
        if (item.type === 'sep') { headerDone = true; continue; }
        if (!headerDone && hasSep && r === 0) {
          html += '<thead><tr>';
          for (var c = 0; c < item.cells.length; c++) html += '<th>' + item.cells[c] + '</th>';
          html += '</tr></thead>';
        } else {
          if (!tbodyOpen) { html += '<tbody>'; tbodyOpen = true; }
          html += '<tr>';
          for (var c2 = 0; c2 < item.cells.length; c2++) html += '<td>' + item.cells[c2] + '</td>';
          html += '</tr>';
        }
      }
      if (tbodyOpen) html += '</tbody>';
      return html + '</table></div>';
    }
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (line.startsWith('|') && line.endsWith('|')) {
        if (!inTable) inTable = true;
        if (/^\|(\s*[-:]+[-| :]*)\|$/.test(line)) tableRows.push({ type: 'sep' });
        else tableRows.push({ type: 'row', cells: line.slice(1, -1).split('|').map(function(c) { return c.trim(); }) });
      } else {
        if (inTable) { newLines.push(buildHtmlTable(tableRows)); tableRows = []; inTable = false; }
        newLines.push(lines[i]);
      }
    }
    if (inTable) newLines.push(buildHtmlTable(tableRows));
    text = newLines.join('\n');
    text = text.replace(/(?:^|\n)(?:&gt;|>)\s*([\s\S]*?)(?=\n\n|\n(?!&gt;|>)|$)/g, function(match, quoteContent) {
      return '\n<blockquote class="ta-blockquote">' + quoteContent.replace(/^(?:&gt;|>)\s?/gm, '') + '</blockquote>\n';
    });
    text = text.replace(/^(?:---|___|\*\*\*)\s*$/gm, '<hr class="ta-hr">');
    text = text.replace(/^#### (.*$)/gim, '<h4>$1</h4>').replace(/^### (.*$)/gim, '<h3>$1</h3>').replace(/^## (.*$)/gim, '<h2>$1</h2>').replace(/^# (.*$)/gim, '<h1>$1</h1>');
    text = text.replace(/`([^`]+)`/g, '<code class="ta-inline-code">$1</code>');
    text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    text = text.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
    text = text.replace(/(?:^|\n)[-•*]\s+([\s\S]*?)(?=\n\n|\n[^-•*\s]|$)/g, function(match) {
      var items = match.trim().split(/\n[-•*]\s+/);
      var listHtml = '<ul class="ta-ul">';
      for (var k = 0; k < items.length; k++) {
        var it = items[k].replace(/^[-•*]\s+/, '').trim();
        if (it) listHtml += '<li>' + it + '</li>';
      }
      return '\n' + listHtml + '</ul>\n';
    });
    text = text.replace(/(?:^|\n)\d+\.\s+([\s\S]*?)(?=\n\n|\n(?!\d+\.)|$)/g, function(match) {
      var items = match.trim().split(/\n\d+\.\s+/);
      var listHtml = '<ol class="ta-ol">';
      for (var k = 0; k < items.length; k++) {
        var it = items[k].replace(/^\d+\.\s+/, '').trim();
        if (it) listHtml += '<li>' + it + '</li>';
      }
      return '\n' + listHtml + '</ol>\n';
    });
    var blocks = text.split(/\n{2,}/);
    text = blocks.map(function(b) {
      var trimmed = b.trim();
      if (!trimmed) return '';
      if (/^<(div|table|blockquote|ul|ol|h[1-6]|hr|pre)/i.test(trimmed) || /^§§CODEBLOCK_\d+§§$/.test(trimmed)) return trimmed;
      return '<p>' + trimmed.replace(/\n/g, '<br>') + '</p>';
    }).join('\n\n');
    for (var c = 0; c < codeBlocks.length; c++) text = text.replace('§§CODEBLOCK_' + c + '§§', codeBlocks[c]);
    return text;
  }

  // Allowlist HTML sanitizer for model/shared content rendered with innerHTML.
  var SAFE_TAGS = { A:1, ABBR:1, B:1, BLOCKQUOTE:1, BR:1, BUTTON:1, CODE:1, DEL:1, DETAILS:1, DIV:1, EM:1, H1:1, H2:1, H3:1, H4:1, H5:1, H6:1, HR:1, I:1, IMG:1, INPUT:1, KBD:1, LI:1, MARK:1, OL:1, P:1, PRE:1, S:1, SMALL:1, SPAN:1, STRONG:1, SUB:1, SUMMARY:1, SUP:1, TABLE:1, TBODY:1, TD:1, TFOOT:1, TH:1, THEAD:1, TR:1, U:1, UL:1 };
  var DROP_TAGS = { SCRIPT:1, STYLE:1, IFRAME:1, OBJECT:1, EMBED:1, LINK:1, META:1, BASE:1, FORM:1, TEXTAREA:1, SELECT:1, SVG:1, MATH:1, TEMPLATE:1, NOSCRIPT:1, FRAME:1, FRAMESET:1, AUDIO:1, VIDEO:1, SOURCE:1, PORTAL:1 };
  var SAFE_ATTRS = { href:1, src:1, alt:1, title:1, 'class':1, style:1, target:1, rel:1, download:1, loading:1, colspan:1, rowspan:1, align:1, start:1, type:1, checked:1, disabled:1, open:1 };
  function safeUrl(v, isImg) {
    var u = String(v || '').replace(/[\u0000-\u0020\u007f-\u009f]+/g, '');
    if (/^(https?:|mailto:|#|\/(?!\/)|\.\/)/i.test(u)) return true;
    if (isImg && /^(data:image\/(png|jpe?g|gif|webp);|blob:)/i.test(u)) return true;
    return !/^[a-z][a-z0-9+.\-]*:/i.test(u) && u.indexOf('//') !== 0;
  }
  function sanitizeHtml(html) {
    // DOMParser documents have no browsing context: nothing runs or loads while we clean.
    var doc = new DOMParser().parseFromString('<!DOCTYPE html><body>' + String(html || ''), 'text/html');
    var root = doc.body;
    (function walk(node) {
      var kids = Array.prototype.slice.call(node.childNodes);
      for (var i = 0; i < kids.length; i++) {
        var el = kids[i];
        if (el.nodeType === 8) { el.remove(); continue; }
        if (el.nodeType !== 1) continue;
        var tag = el.tagName;
        if (DROP_TAGS[tag]) { el.remove(); continue; }
        if (!SAFE_TAGS[tag]) { walk(el); while (el.firstChild) el.parentNode.insertBefore(el.firstChild, el); el.remove(); continue; }
        Array.prototype.slice.call(el.attributes).forEach(function (a) {
          var n = a.name.toLowerCase();
          if (!(SAFE_ATTRS[n] || /^data-[\w-]+$/.test(n))) { el.removeAttribute(a.name); return; }
          if ((n === 'href' || n === 'src') && !safeUrl(a.value, tag === 'IMG')) { el.removeAttribute(a.name); return; }
          if (n.indexOf('data-') === 0 && /^\s*javascript:/i.test(a.value)) { el.removeAttribute(a.name); return; }
          if (n === 'style' && /url\s*\(|expression|@import|position\s*:\s*fixed/i.test(a.value)) el.removeAttribute(a.name);
        });
        if (tag === 'INPUT' && (el.getAttribute('type') || '').toLowerCase() !== 'checkbox') { el.remove(); continue; }
        if (tag === 'INPUT') el.setAttribute('disabled', '');
        if (tag === 'BUTTON') el.setAttribute('type', 'button');
        if (tag === 'A' && el.getAttribute('target')) el.setAttribute('rel', 'noopener noreferrer');
        walk(el);
      }
    })(root);
    return root.innerHTML;
  }
  function renderMarkdown(text) {
    if (!text) return '';
    if (typeof marked !== 'undefined' && typeof marked.parse === 'function') {
      try {
        var rawHtml = marked.parse(text, { gfm: true, breaks: true });
        rawHtml = rawHtml.replace(/<table>([\s\S]*?)<\/table>/g, '<div class="table-wrapper"><table class="ta-table">$1</table></div>');
        rawHtml = rawHtml.replace(/<pre><code(?:\s+class="language-([^"]*)")?>([\s\S]*?)<\/code><\/pre>/g, function(match, lang, code) {
          var safeLang = (lang || 'code').trim();
          var rawCode = code.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#039;/g, "'");
          return '<div class="code-block-box"><div class="code-block-header"><span>' + escapeHtml(safeLang) + '</span>' +
            '<button class="code-copy-btn" data-code="' + encodeURIComponent(rawCode) + '">' + artT('copy') + '</button></div>' +
            '<pre class="code-block-pre"><code>' + code + '</code></pre></div>';
        });
        rawHtml = rawHtml.replace(/<img\s+src="([^"]*)"\s+alt="([^"]*)"[^>]*>/g, function(match, src, alt) {
          return '<div class="ai-image-card"><img src="' + src + '" alt="' + alt + '" class="ai-image-img" data-img-url="' + src + '" loading="lazy">' +
            '<div class="ai-image-footer"><span style="font-size:0.75rem;font-weight:600">' + alt + '</span>' +
            '<a href="' + src + '" target="_blank" download="personal-ai-visual.jpg" class="topbar-action-btn" style="text-decoration:none;padding:3px 8px;font-size:0.7rem">' + artT('download') + '</a></div></div>';
        });
        return sanitizeHtml(rawHtml);
      } catch(e) { reportError('renderMarkdown', e); }
    }
    return sanitizeHtml(parseMarkdownFull(text));
  }

  var currentUtterance = null;
  var speakKeepAlive = null;
  var speakQueue = [];
  var speakActiveBtn = null;

  function resetSpeakButtons() {
    document.querySelectorAll('.speak-msg-btn').forEach(function(b) {
      b.classList.remove('speaking');
      b.innerHTML = '<span>' + t('listen') + '</span>';
    });
    var dockSpeak = document.getElementById('speak-last-btn');
    if (dockSpeak) dockSpeak.classList.remove('speaking');
  }

  function stopSpeakKeepAlive() {
    if (speakKeepAlive) { clearInterval(speakKeepAlive); speakKeepAlive = null; }
  }

  function startSpeakKeepAlive() {
    stopSpeakKeepAlive();
    speakKeepAlive = setInterval(function() {
      if (!window.speechSynthesis || !window.speechSynthesis.speaking) {
        stopSpeakKeepAlive();
        return;
      }
      window.speechSynthesis.pause();
      window.speechSynthesis.resume();
    }, 8000);
  }

  function uiLangBcp47() {
    var id = (window.TA && TA.lang) ? TA.lang() : 'es';
    var map = {
      es: 'es-ES', en: 'en-US', pt: 'pt-PT', fr: 'fr-FR', de: 'de-DE', it: 'it-IT', ca: 'ca-ES',
      zh: 'zh-CN', 'zh-TW': 'zh-TW', ja: 'ja-JP', ko: 'ko-KR', ar: 'ar-SA', hi: 'hi-IN', ru: 'ru-RU',
      nl: 'nl-NL', pl: 'pl-PL', tr: 'tr-TR', vi: 'vi-VN', th: 'th-TH', uk: 'uk-UA', he: 'he-IL',
      sv: 'sv-SE', da: 'da-DK', fi: 'fi-FI', nb: 'nb-NO', cs: 'cs-CZ', hu: 'hu-HU', ro: 'ro-RO',
      el: 'el-GR', id: 'id-ID', ms: 'ms-MY', fil: 'fil-PH', hr: 'hr-HR', bg: 'bg-BG', fa: 'fa-IR',
      ur: 'ur-PK', bn: 'bn-IN', ta: 'ta-IN', te: 'te-IN', mr: 'mr-IN'
    };
    return map[id] || 'es-ES';
  }
  function pickUiVoice() {
    var want = uiLangBcp47().toLowerCase();
    var prefix = want.slice(0, 2);
    var voices = Array.prototype.slice.call(window.speechSynthesis.getVoices() || []);
    var exact = voices.filter(function(v) { return (v.lang || '').toLowerCase() === want; });
    if (exact.length) return exact[0];
    var pref = voices.filter(function(v) { return (v.lang || '').toLowerCase().indexOf(prefix) === 0; });
    if (pref.length) return pref[0];
    for (var j = 0; j < voices.length; j++) {
      if (voices[j].default) return voices[j];
    }
    return voices[0] || null;
  }

  function splitSpeakChunks(text) {
    var max = 180;
    var parts = [];
    var rest = (text || '').replace(/\s+/g, ' ').trim();
    while (rest.length > max) {
      var slice = rest.slice(0, max);
      var cut = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('? '), slice.lastIndexOf('! '), slice.lastIndexOf(', '), slice.lastIndexOf(' '));
      if (cut < 40) cut = max;
      parts.push(rest.slice(0, cut + 1).trim());
      rest = rest.slice(cut + 1).trim();
    }
    if (rest) parts.push(rest);
    return parts;
  }

  function stopSpeaking() {
    speakQueue = [];
    speakActiveBtn = null;
    currentUtterance = null;
    stopSpeakKeepAlive();
    try { window.speechSynthesis.cancel(); } catch (e) {}
    resetSpeakButtons();
  }

  function speakNextChunk() {
    if (!speakQueue.length) {
      stopSpeakKeepAlive();
      resetSpeakButtons();
      currentUtterance = null;
      speakActiveBtn = null;
      return;
    }
    var chunk = speakQueue.shift();
    var ut = new SpeechSynthesisUtterance(chunk);
    var voice = pickUiVoice();
    if (voice) {
      ut.voice = voice;
      ut.lang = voice.lang;
    } else {
      ut.lang = uiLangBcp47();
    }
    ut.rate = 1.02;
    ut.volume = 1;
    currentUtterance = ut;
    ut.onend = function() {
      if (speakActiveBtn) speakNextChunk();
    };
    ut.onerror = function() {
      if (speakQueue.length) speakNextChunk();
      else {
        stopSpeakKeepAlive();
        resetSpeakButtons();
        currentUtterance = null;
        speakActiveBtn = null;
      }
    };
    startSpeakKeepAlive();
    window.speechSynthesis.speak(ut);
  }

  function speakText(text, btn) {
    if (!('speechSynthesis' in window)) return alert('Este navegador no puede leer en voz alta.');
    if (speakActiveBtn && btn && speakActiveBtn === btn && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) {
      stopSpeaking();
      return;
    }
    stopSpeaking();
    var clean = (text || '')
      .replace(/```[\s\S]*?```/g, ' bloque de código omitido. ')
      .replace(/!\[[^\]]*\]\([^)]+\)/g, ' imagen. ')
      .replace(/https?:\/\/\S+/g, ' enlace. ')
      .replace(/[#*_>`]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean) return;
    speakActiveBtn = btn;
    speakQueue = splitSpeakChunks(clean);
    if (btn) {
      btn.classList.add('speaking');
      if (!btn.classList.contains('dock-btn')) {
        btn.innerHTML = '<span>' + t('stopListen') + '</span>';
      }
    }
    window.speechSynthesis.getVoices();
    setTimeout(function() {
      if (!speakActiveBtn) return;
      try { window.speechSynthesis.cancel(); } catch (e) {}
      setTimeout(speakNextChunk, 60);
    }, 40);
  }

  if (window.speechSynthesis) {
    window.speechSynthesis.getVoices();
    window.speechSynthesis.onvoiceschanged = function() { window.speechSynthesis.getVoices(); };
  }

