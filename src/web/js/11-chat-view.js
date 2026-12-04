  function startNewChat() {
    if (shareReadOnly) { shareReadOnly = false; history.replaceState({}, '', '/'); }
    // 專案只有一個對話：在專案裡按「新對話」＝離開專案、開一般對話
    if (currentProjectId) { currentProjectId = null; try { localStorage.removeItem('ta_project_active'); } catch(eNp) {} }
    currentChatId = Date.now().toString();
    closeMainPage(true);
    loadChatView();
    renderSidebar();
    updateTempBadge();
    if (window.innerWidth <= 860) toggleSidebar(false);
  }

  var CHIP_STOP = {
    el:1, la:1, los:1, las:1, un:1, una:1, de:1, del:1, en:1, y:1, o:1, que:1, para:1, con:1, por:1,
    the:1, a:1, an:1, of:1, to:1, and:1, or:1, is:1, it:1, this:1, that:1, hola:1, hey:1, ok:1, si:1,
    me:1, mi:1, tu:1, su:1, al:1, lo:1, se:1, es:1, da:1, um:1, le:1, les:1, des:1, du:1, et:1,
    you:1, we:1, i:1, my:1, your:1, how:1, what:1, why:1, can:1, please:1, gracias:1, como:1
  };

  function chatStamp(id, chat) {
    return Number((chat && (chat.updatedAt || chat.updated)) || id) || 0;
  }

  function firstUserText(chat) {
    if (!chat || !Array.isArray(chat.messages)) return '';
    for (var i = 0; i < chat.messages.length; i++) {
      if (chat.messages[i] && chat.messages[i].role === 'user' && chat.messages[i].content) {
        return String(chat.messages[i].content).replace(/\s+/g, ' ').trim();
      }
    }
    return '';
  }

  function chipTokens(text) {
    return String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/https?:\/\/\S+/g, ' ')
      .split(/[^a-z0-9$]+/)
      .filter(function(w) { return w.length > 2 && !CHIP_STOP[w]; });
  }

  function isGenericChipTitle(title) {
    var s = String(title || '').trim().toLowerCase();
    if (!s || s.length < 3) return true;
    return /^(conversaci[oó]n|nueva conversaci[oó]n|new chat|chat|untitled|sin t[ií]tulo|nova conversa)$/i.test(s);
  }

  function recentChatsForRecs(n) {
    return Object.keys(chats)
      .map(function(id) { return chats[id] ? { id: id, c: chats[id] } : null; })
      .filter(function(x) {
        return x && x.c && !x.c.ephemeral && !x.c.archived && x.c.messages && x.c.messages.length;
      })
      .sort(function(a, b) { return chatStamp(b.id, b.c) - chatStamp(a.id, a.c); })
      .slice(0, n)
      .map(function(x) { return x.c; });
  }

  function genericHeroChips() {
    return [
      { label: t('chipDoc'), prompt: t('chipDoc') },
      { label: t('chipArch'), prompt: t('chipArch') },
      { label: t('chipBtc'), prompt: t('chipBtc') },
      { label: t('chipImage'), prompt: t('chipImage') }
    ];
  }

  function recommendHeroChips() {
    var generic = genericHeroChips();
    var recent = recentChatsForRecs(5);
    if (!recent.length) return generic;
    var recs = [];
    var seen = {};
    recent.forEach(function(c) {
      var first = firstUserText(c);
      var title = String(c.title || '').replace(/\s+/g, ' ').trim();
      var label = !isGenericChipTitle(title) ? title.slice(0, 48) : first.slice(0, 48);
      if (!label) return;
      var sig = chipTokens(label).slice(0, 4).join(' ');
      if (!sig || seen[sig]) return;
      seen[sig] = 1;
      var prompt = first
        ? (first.length <= 220 ? first : ((t('chipContinue') || 'Continúa con esto:') + ' ' + label))
        : label;
      recs.push({ label: label, prompt: prompt });
    });
    generic.forEach(function(g) {
      if (recs.length >= 4) return;
      recs.push(g);
    });
    return recs.slice(0, 4);
  }

  function renderHeroChips() {
    return recommendHeroChips().map(function(c) {
      return '<button type="button" class="hero-chip" data-prompt="' + escapeHtml(c.prompt) + '">' + escapeHtml(c.label) + '</button>';
    }).join('');
  }

  function loadChatView() {
    var container = document.getElementById('chat-container');
    if (!container) return;
    var chat = chats[currentChatId];
    if (!chat || !Array.isArray(chat.messages) || chat.messages.length === 0) {
      container.innerHTML = '<div class="ta-hero">' +
        projectHeroHtml() +
        '<img src="__AVATAR_URI__" alt="Personal AI" class="hero-logo-img">' +
        '<h1 class="hero-heading">' + t('heroTitle') + '</h1>' +
        '<p class="hero-subheading">' + t('heroSub') + '</p>' +
        '<div class="hero-chips">' + renderHeroChips() + '</div></div>';
      if (window.TAP) { try { TAP.mountHero(); } catch (eTap) {} }
      var phEdit = document.getElementById('proj-hero-edit');
      if (phEdit) phEdit.onclick = function() { var cp = projectById(currentProjectId); if (cp) openProjectModal(cp); };
      var phExit = document.getElementById('proj-hero-exit');
      if (phExit) phExit.onclick = function() { switchProject(null); };
      return;
    }
    container.innerHTML = '';
    chat.messages.forEach(function(m, i) {
      if (m && m.content) {
        try {
          var refs = addMessageToDOM(m.role, m.content, m.sources, m.at, i, m.feedback, m.image);
          if (m.role !== 'user' && refs && refs.contentCol) {
            var hArt = extractArtifact(m.content);
            if (hArt) appendArtifactChip(refs.contentCol, hArt);
          }
        } catch(e) { reportError('renderHistoryMessage', e, '有一則訊息無法顯示'); }
      }
    });
    scrollToEnd();
  }

  function sendQuick(text) {
    var inp = document.getElementById('prompt-input');
    if (!inp) return;
    inp.value = text;
    handleSend();
  }

  function formatMsgTime(at) {
    var d = at ? new Date(at) : new Date();
    if (isNaN(d.getTime())) d = new Date();
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
