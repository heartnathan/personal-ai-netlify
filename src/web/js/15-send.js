  async function handleSend() {
    if (isGenerating || shareReadOnly) return;
    var input = document.getElementById('prompt-input');
    if (!input) return;
    var promptText = input.value.trim();
    if (!promptText && !attachedFile) return;
    if (window.TAP && promptText && !TAP.beforeSend(promptText)) return;
    isGenerating = true;
    abortCtl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    setGenerating(true);
    var nl = String.fromCharCode(10);
    var fullPrompt = promptText;
    var pendingImage = null;
    var pendingImageName = '';
    if (attachedFile) {
      if (attachedFile.kind === 'image') {
        pendingImage = attachedFile.dataUrl;
        pendingImageName = attachedFile.name || '';
        fullPrompt = promptText || t('imageAttached');
      } else {
        fullPrompt = '[DOCUMENTO ADJUNTO: ' + attachedFile.name + ']:' + nl + attachedFile.content + nl + nl + (promptText || 'Analiza este documento.');
        addDocument({ title: attachedFile.name, content: attachedFile.content, type: 'upload' });
      }
      removeAttachedFile();
    }
    input.value = '';
    autoResize(input);
    if (!chats[currentChatId] || typeof chats[currentChatId] !== 'object') {
      chats[currentChatId] = { title: promptText.slice(0, 42) || 'Conversación', messages: [], projectId: currentProjectId };
    }
    if (!Array.isArray(chats[currentChatId].messages)) chats[currentChatId].messages = [];
    if (chats[currentChatId].title === 'Nueva conversación' && promptText) chats[currentChatId].title = promptText.slice(0, 42);
    var userLabel = promptText || (pendingImage ? t('imageAttached') : 'Documento adjunto');
    var userMid = newMid(), aiMid = newMid(), userAt = Date.now();
    chats[currentChatId].messages.push({ role: 'user', content: userLabel, at: userAt, image: pendingImage || undefined, mid: userMid });
    saveChats();
    renderSidebar();
    addMessageToDOM('user', userLabel, null, Date.now(), chats[currentChatId].messages.length - 1, null, pendingImage);
    var isImgRequest = isImageMode || /^(genera una imagen|dibuja|crea una imagen|haz una foto|imagen de|generate image)/i.test(promptText);
    var msgDom = addMessageToDOM('ai', '');
    var textContainer = msgDom.textContainer;
    var contentCol = msgDom.contentCol;
    if (textContainer) textContainer.innerHTML = '<span class="pulse-cursor"></span>';
    var fullText = '';
    var sources = [];
    var rememberedFacts = [];
    var toolCalls = [];
    try {
      if (isImgRequest) {
        if (textContainer) textContainer.innerHTML = '<span style="color:var(--purple);font-weight:600;font-size:0.85rem">' + t('genImage') + '</span><span class="pulse-cursor"></span>';
        var imgRes = await fetch('/api/image', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: abortCtl ? abortCtl.signal : undefined, body: JSON.stringify({ prompt: promptText }) });
        var imgData = await imgRes.json();
        if (imgData.ok && imgData.imageUrl) {
          var imgMd = '![' + (promptText.slice(0, 60) || 'Imagen') + '](' + (imgData.proxyUrl || imgData.imageUrl) + ')';
          if (textContainer) textContainer.innerHTML = renderMarkdown(imgMd);
          chats[currentChatId].messages.push({ role: 'ai', content: imgMd, sources: [], at: Date.now() });
          saveChats();
        } else {
          throw new Error(imgData.error || 'Error al generar imagen');
        }
        return;
      }
      var customPrompt = localStorage.getItem('ta_custom_prompt') || '';
      var provider = activeProvider();
      var useServerProvider = serverMode() && !!selectedProviderId;
      if (serverMode() ? (!useServerProvider || !selectedModel || (MODEL_GROUPS.length && !findModel(selectedProviderId, selectedModel))) : !provider) throw new Error(NO_MODEL_MSG);
      // 圖片只送給支援視覺（👁）的模型；伺服器也會再檢查
      if (pendingImage && !currentModelVision()) throw new Error(NO_VISION_MSG);
      var headers = { 'Content-Type': 'application/json' };
      var snippets = [];
      if (localStorage.getItem('ta_use_docs') !== '0' && serverMode() && documents.length) {
        // 伺服器知識庫檢索（中文斷詞 BM25 或二字組，視設定；可再合併語意），只帶最相關的段落
        try {
          var sr = await storeFetch('GET', '/api/documents/search?q=' + encodeURIComponent(String(promptText || '').slice(0, 300)) + (currentProjectId ? '&project_id=' + encodeURIComponent(currentProjectId) : ''));
          snippets = (sr.results || []).map(function(r) { return { title: r.title, content: String(r.content || '').slice(0, 2500) }; });
        } catch(eDocs) { snippets = []; }
      }
      if (localStorage.getItem('ta_use_docs') !== '0' && !snippets.length) {
        snippets = documents.filter(function(d) {
          return !currentProjectId || d.projectId === currentProjectId || !d.projectId;
        }).sort(function(x, y) { return (x.projectId === currentProjectId ? 1 : 0) - (y.projectId === currentProjectId ? 1 : 0); }).slice(-6).map(function(d) { return { title: d.title, content: String(d.content || '').slice(0, 2500) }; });
      }
      var langInstr = t('replyLang');
      var toneInstr = TONES[localStorage.getItem('ta_tone') || 'auto'] || '';
      var tzVal = localStorage.getItem('ta_timezone');
      var resolvedTz = (tzVal && tzVal !== 'auto') ? tzVal : (function() {
        try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Taipei'; } catch(e) { return 'Asia/Taipei'; }
      })();
      var resolvedModel = useServerProvider ? selectedModel : (provider.model || selectedModel);
      var temperature = Number(localStorage.getItem('ta_temperature') || 0.7);
      if (!Number.isFinite(temperature)) temperature = 0.7;
      temperature = Math.min(2, Math.max(0, temperature));
      var payload = {
          prompt: fullPrompt,
          model: resolvedModel,
          temperature: temperature,
          // Agent／角色：伺服器模式送 agent_id，由伺服器從設定載入系統提示與權限；本機模式沿用前端角色文字
          custom_prompt: [projectContext(), (window.TAP && !currentAgentId() ? TAP.roleContext() : ''), langInstr, toneInstr, customPrompt].filter(Boolean).join('\n'),
          knowledge_snippets: snippets,
          search_web: isWebSearch && !pendingImage,
          // 歷史訊息不重送圖片：伺服器會把有圖片的訊息標成「[圖片]」
          chat_history: chats[currentChatId].messages.slice(-8).map(function(m) {
            return m.image ? { role: m.role, content: m.content, image: true } : { role: m.role, content: m.content };
          }),
          length_mode: currentLength,
          locale: (window.TA && TA.lang) ? TA.lang() : 'es',
          timezone: resolvedTz,
          client_time: new Date().toISOString(),
          adapt: adaptEnabled(),
          profile: adaptEnabled() ? loadLocalProfile() : undefined
        };
      serverContextPayload(payload);
      if (useServerProvider) payload.provider_id = selectedProviderId;
      if (currentAgentId()) payload.agent_id = currentAgentId();
      // 伺服器端保存回答：關掉或重新整理頁面，回答仍會寫進對話（以 mid 去重）
      if (serverMode() && localStorage.getItem('ta_ephemeral') !== '1' && !chats[currentChatId].ephemeral && /^[A-Za-z0-9_-]{1,100}$/.test(String(currentChatId))) {
        payload.persist = { conversation_id: String(currentChatId), title: chats[currentChatId].title || '', project_id: chats[currentChatId].projectId || null,
          user: { mid: userMid, content: userLabel, at: userAt, attachments: pendingImage ? [{ type: 'image', name: pendingImageName || 'image.jpg', mime: 'image/jpeg' }] : undefined }, assistant_mid: aiMid };
      }
      else if (provider) payload.provider = { baseUrl: provider.baseUrl, apiKey: provider.apiKey, model: provider.model || selectedModel };
      if (window.TAP) { var tapPreset = TAP.rolePreset(); if (tapPreset) payload.role_preset = tapPreset; }
      // 圖片只放在本輪（OpenAI content parts，由伺服器組裝）；資料庫只存「有圖片」的標記，不存 base64
      if (pendingImage) payload.images = [pendingImage];
      toolRun.policies = null; toolRun.maxRounds = MAX_TOOL_ROUNDS; toolRun.parallel = true;
      var response = await fetch('/api/chat', {
        method: 'POST',
        headers: headers,
        signal: abortCtl ? abortCtl.signal : undefined,
        body: JSON.stringify(payload)
      });
      if (!response.ok) {
        var errJson = await response.json().catch(function() { return {}; });
        throw new Error(errJson.message || errJson.error || ('HTTP ' + response.status));
      }
      readToolHeaders(response);
      var reader = response.body.getReader();
      var decoder = new TextDecoder();
      var buffer = '';
      var srcHeader = response.headers.get('x-sources') || '';
      var cutByLength = false; // finish_reason=length：回答被輸出上限截斷
      var streamDone = false; // 收到 [DONE] 或 finish_reason：用來分辨正常結束與半路斷線
      var streamErr = null; // 串流中的供應商錯誤：之前被 try/catch 吞掉，畫面只剩空白回答
      var searchCtx = null; // 首輪網頁搜尋結果（伺服器以 SSE 事件送來），工具回合原樣回傳
      var firstSearchStatus = response.headers.get('x-search-status') || '';
      if (srcHeader) {
        try { sources = JSON.parse(decodeURIComponent(srcHeader)) || []; } catch(eSrc) {}
      }
      while (true) {
        var chunkRes = await reader.read();
        if (chunkRes.done) break;
        buffer += decoder.decode(chunkRes.value, { stream: true });
        var lines = buffer.split(nl);
        buffer = lines.pop() || '';
        for (var i = 0; i < lines.length; i++) {
          var trimmed = lines[i].trim();
          if (!trimmed || !trimmed.startsWith('data:')) continue;
          var dataStr = trimmed.replace(/^data:\s*/, '');
          if (dataStr === '[DONE]') { streamDone = true; continue; }
          var p;
          try { p = JSON.parse(dataStr); } catch(eParse) { continue; } // 非 JSON 的 keep-alive 等，略過
          try {
            if (p.choices && p.choices[0] && p.choices[0].finish_reason) { streamDone = true; if (p.choices[0].finish_reason === 'length') cutByLength = true; }
            if (p.sources) sources = p.sources;
            if (Array.isArray(p.search_context)) searchCtx = p.search_context;
            if (p.profile) saveLocalProfile(p.profile);
            if (p.remembered && p.remembered.length) rememberedFacts = p.remembered;
            var delta = p.content;
            if (!delta && p.choices && p.choices[0]) {
              var choice = p.choices[0];
              delta = (choice.delta && (choice.delta.content || choice.delta.text)) || (choice.message && choice.message.content) || '';
              if (choice.delta && Array.isArray(choice.delta.tool_calls)) mergeToolCallDeltas(toolCalls, choice.delta.tool_calls);
            }
            if (p.error) { streamErr = new Error(typeof p.error === 'string' ? p.error : (p.error.message || '供應商錯誤')); break; }
            if (delta) {
              fullText += delta;
              if (textContainer) {
                textContainer.innerHTML = renderMarkdown(fullText) + '<span class="pulse-cursor"></span>';
                scrollToEnd();
              }
            }
          } catch(eLine) { reportError('streamLine', eLine); }
        }
        if (streamErr) break;
      }
      if (streamErr) {
        // 已經收到部分回答時保留它，錯誤附在後面，不讓整段消失
        if (fullText && chats[currentChatId]) {
          chats[currentChatId].messages.push({ role: 'ai', content: fullText, sources: sources || [], at: Date.now(), mid: aiMid });
          saveChats();
          if (textContainer) textContainer.innerHTML = renderMarkdown(fullText) + '<div style="color:var(--red);font-weight:600;margin-top:8px">' + t('error') + ': ' + escapeHtml(streamErr.message) + '</div>';
          textContainer = null;
        }
        throw streamErr;
      }
      if (!streamDone) {
        reportError('streamTruncated', new Error('stream ended without [DONE] or finish_reason'));
        if (!fullText && !toolCalls.length) throw new Error('連線在回答完成前中斷（可能是伺服器逾時或網路不穩），請重試');
      }
      if (!fullText && !toolCalls.filter(Boolean).length) throw new Error('模型沒有回傳任何內容。可換一個模型，或檢查供應商設定與額度');
      if (textContainer) textContainer.innerHTML = renderMarkdown(fullText) + (!streamDone ? '<div class="msg-time" style="color:var(--red)">連線提早結束，回答可能不完整</div>' : cutByLength ? '<div class="msg-time" style="color:var(--red)">' + LENGTH_CUT_NOTE + '</div>' : '');
      if (toolCalls.length) {
        // 工具：唯讀文件工具直接執行，其餘顯示確認卡；結果送回模型繼續回答（最多 8 回合，用完強制回答）
        if (fullText) { chats[currentChatId].messages.push({ role: 'ai', content: fullText, sources: [], at: Date.now(), mid: aiMid }); saveChats(); }
        var loopOut = await runToolLoop(payload, fullText, toolCalls.filter(Boolean), contentCol, textContainer, searchCtx);
        fullText = loopOut.text; contentCol = loopOut.contentCol; textContainer = loopOut.textContainer; aiMid = loopOut.mid || aiMid;
        if (loopOut.response) response = loopOut.response;
        if (loopOut.sources) sources = mergeSources(sources, loopOut.sources);
      }
      if (rememberedFacts.length && contentCol) {
        var memNote = document.createElement('div');
        memNote.className = 'msg-time';
        memNote.textContent = t('adaptRemembered') + ' ' + rememberedFacts[0];
        contentCol.appendChild(memNote);
      }
      // 只顯示回答裡實際引用到的來源（網址或網域出現在回答中）；模型沒有引用任何一個時不顯示來源框
      if (sources && sources.length) sources = citedSources(sources, fullText);
      if (sources && sources.length > 0 && contentCol) {
        var srcBox = document.createElement('div');
        srcBox.className = 'sources-box';
        srcBox.innerHTML = '<div class="sources-title">' + t('sources') + '</div><div class="sources-list">' +
          sources.map(function(s) { return '<a href="' + escapeHtml(s.url) + '" target="_blank" rel="noopener" class="source-tag">' + escapeHtml(s.title) + '</a>'; }).join('') +
          '</div>';
        contentCol.appendChild(srcBox);
      }
      chats[currentChatId].messages.push({ role: 'ai', content: fullText, sources: sources, at: Date.now(), mid: aiMid });
      saveChats();
      showAppliedContext(contentCol, response);
      if (payload.search_web) showSearchStatus(contentCol, firstSearchStatus);
      if (fullText) suggestMemories(contentCol, chats[currentChatId].messages.slice(), useServerProvider ? selectedProviderId : '', resolvedModel);
      if (window.TAP && fullText && promptText) { try { TAP.recordSent(promptText); } catch (eTap2) {} }
      var art = extractArtifact(fullText);
      if (art) {
        var artPanelEl = document.getElementById('art-panel');
        if (currentArtifact && artPanelEl && artPanelEl.classList.contains('open') && artifactKind(currentArtifact) === artifactKind(art) && currentArtifact.content !== art.content && !currentArtifact.url) {
          readArtifactDraft();
          artPushVersion(currentArtifact, currentArtifact.content || '');
          art.versions = (currentArtifact.versions || []).slice();
        }
        appendArtifactChip(contentCol, art);
        openArtifact(art);
      }
      if (localStorage.getItem('ta_auto_read') === '1' && fullText) {
        var lastSpeak = document.querySelector('.msg-row.ai:last-child .speak-msg-btn');
        speakText(fullText, lastSpeak);
      }
    } catch(err) {
      var aborted = err && (err.name === 'AbortError' || /abort/i.test(err.message || ''));
      if (aborted) {
        if (fullText && chats[currentChatId]) {
          chats[currentChatId].messages.push({ role: 'ai', content: fullText, sources: sources || [], at: Date.now(), mid: aiMid });
          saveChats();
          if (textContainer) textContainer.innerHTML = renderMarkdown(fullText);
        } else if (textContainer) {
          textContainer.innerHTML = '<span style="color:var(--dim)">' + t('stopped') + '</span>';
        }
      } else if (textContainer) {
        textContainer.innerHTML = '<span style="color:var(--red);font-weight:600">' + t('error') + ': ' + escapeHtml(err.message) + '</span>';
      }
    } finally {
      isGenerating = false;
      abortCtl = null;
      setGenerating(false);
      scrollToEnd();
    }
  }

