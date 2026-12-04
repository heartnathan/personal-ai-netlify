  function addMessageToDOM(role, content, sources, at, msgIndex, feedback, image) {
    sources = sources || [];
    var container = document.getElementById('chat-container');
    if (!container) return { row: null, textContainer: null, contentCol: null };
    var hero = container.querySelector('.ta-hero');
    if (hero) hero.remove();
    var row = document.createElement('div');
    row.className = 'msg-row ' + (role === 'user' ? 'user' : 'ai');
    var textContainer, contentCol, bubble;
    var showTime = localStorage.getItem('ta_show_time') === '1';
    if (role === 'user') {
      var holder = document.createElement('div');
      holder.style.cssText = 'display:flex;flex-direction:column;align-items:flex-end;max-width:78%';
      bubble = document.createElement('div');
      bubble.className = 'user-bubble';
      bubble.style.maxWidth = '100%';
      if (image) {
        var im = document.createElement('img');
        im.src = image;
        im.alt = t('imageAttached') === 'imageAttached' ? 'Imagen' : t('imageAttached');
        im.style.cssText = 'max-width:220px;max-height:180px;object-fit:cover;border-radius:10px;margin:0 0 6px;display:block';
        holder.appendChild(im);
      }
      bubble.textContent = content || '';
      if (!content && image) bubble.style.display = 'none';
      holder.appendChild(bubble);
      var userActs = document.createElement('div');
      userActs.className = 'msg-actions';
      userActs.style.justifyContent = 'flex-end';
      var uCopy = document.createElement('button');
      uCopy.className = 'msg-action-btn';
      uCopy.textContent = t('copy');
      uCopy.onclick = function() {
        navigator.clipboard.writeText(content || '');
        uCopy.textContent = t('copied');
        setTimeout(function() { uCopy.textContent = t('copy'); }, 1800);
      };
      userActs.appendChild(uCopy);
      if (typeof msgIndex === 'number' && !shareReadOnly) {
        var uEdit = document.createElement('button');
        uEdit.className = 'msg-action-btn';
        uEdit.textContent = t('edit');
        uEdit.onclick = function() { editUserAt(msgIndex); };
        userActs.appendChild(uEdit);
      }
      holder.appendChild(userActs);
      if (showTime) {
        var tm = document.createElement('div');
        tm.className = 'msg-time';
        tm.textContent = formatMsgTime(at);
        holder.appendChild(tm);
      }
      row.appendChild(holder);
    } else {
      var avatarCol = document.createElement('div');
      avatarCol.className = 'ai-avatar-col';
      avatarCol.innerHTML = '<img src="__AVATAR_URI__" alt="Personal AI" class="ai-avatar-img">';
      contentCol = document.createElement('div');
      contentCol.className = 'ai-content-col';
      textContainer = document.createElement('div');
      textContainer.className = 'prose-ai';
      textContainer.innerHTML = renderMarkdown(content || '');
      contentCol.appendChild(textContainer);
      if (sources && sources.length > 0) {
        var srcBox = document.createElement('div');
        srcBox.className = 'sources-box';
        srcBox.innerHTML = '<div class="sources-title">' + t('sources') + '</div><div class="sources-list">' +
          sources.map(function(s) { return '<a href="' + escapeHtml(s.url) + '" target="_blank" rel="noopener" class="source-tag">' + escapeHtml(s.title) + '</a>'; }).join('') +
          '</div>';
        contentCol.appendChild(srcBox);
      }
      var actions = document.createElement('div');
      actions.className = 'msg-actions';
      var copyBtn = document.createElement('button');
      copyBtn.className = 'msg-action-btn';
      copyBtn.innerHTML = '<span>' + t('copy') + '</span>';
      copyBtn.onclick = function() {
        navigator.clipboard.writeText(content || '');
        copyBtn.innerHTML = '<span style="color:var(--green)">' + t('copied') + '</span>';
        setTimeout(function() { copyBtn.innerHTML = '<span>' + t('copy') + '</span>'; }, 1800);
      };
      actions.appendChild(copyBtn);
      var voiceBtn = document.createElement('button');
      voiceBtn.className = 'msg-action-btn speak-msg-btn';
      voiceBtn.innerHTML = '<span>' + t('listen') + '</span>';
      voiceBtn.onclick = function() { speakText(content || '', voiceBtn); };
      actions.appendChild(voiceBtn);
      var regenBtn = document.createElement('button');
      regenBtn.className = 'msg-action-btn';
      regenBtn.innerHTML = '<span>' + t('regenerate') + '</span>';
      regenBtn.onclick = function() { regenerateLast(); };
      actions.appendChild(regenBtn);
      if (typeof msgIndex === 'number' && !shareReadOnly) {
        var up = document.createElement('button');
        up.className = 'msg-action-btn' + (feedback === 'up' ? ' on' : '');
        up.textContent = t('useful');
        up.onclick = function() { setFeedback(msgIndex, 'up'); };
        var down = document.createElement('button');
        down.className = 'msg-action-btn' + (feedback === 'down' ? ' on' : '');
        down.textContent = t('notUseful');
        down.onclick = function() { setFeedback(msgIndex, 'down'); };
        actions.appendChild(up);
        actions.appendChild(down);
      }
      contentCol.appendChild(actions);
      if (showTime) {
        var tmAi = document.createElement('div');
        tmAi.className = 'msg-time';
        tmAi.textContent = formatMsgTime(at);
        contentCol.appendChild(tmAi);
      }
      row.appendChild(avatarCol);
      row.appendChild(contentCol);
    }
    container.appendChild(row);
    scrollToEnd();
    return { row: row, textContainer: textContainer, contentCol: contentCol };
  }

