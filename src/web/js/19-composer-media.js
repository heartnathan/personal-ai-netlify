  function scrollToEnd() {
    var s = document.getElementById('chat-scroll');
    if (s) s.scrollTop = s.scrollHeight;
  }

  function paintAttachedBadge(file) {
    var nameEl = document.getElementById('attached-name');
    var kindEl = document.getElementById('attached-kind');
    var thumb = document.getElementById('attached-thumb');
    var badge = document.getElementById('attached-badge');
    if (nameEl) nameEl.textContent = file.name;
    if (kindEl) kindEl.textContent = file.kind === 'image' ? t('image') : t('attached');
    if (thumb) {
      if (file.kind === 'image' && file.dataUrl) {
        thumb.src = file.dataUrl;
        thumb.hidden = false;
      } else {
        thumb.removeAttribute('src');
        thumb.hidden = true;
      }
    }
    if (badge) badge.classList.add('active');
  }
  function compressImageFile(file, maxDim, quality) {
    return new Promise(function(resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function() {
        var scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        var w = Math.max(1, Math.round(img.width * scale));
        var h = Math.max(1, Math.round(img.height * scale));
        var canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = function() {
        URL.revokeObjectURL(url);
        reject(new Error('image'));
      };
      img.src = url;
    });
  }
  function attachDroppedFile(f) {
    if (!f) return;
    if (/^image\//.test(f.type)) {
      if (f.size > 8 * 1024 * 1024) return alert(t('maxImage'));
      // 只有支援視覺（👁）的模型能附加圖片
      if (!currentModelVision()) { showComposerNotice(NO_VISION_MSG); return; }
      compressImageFile(f, 1568, 0.85).then(function(dataUrl) {
        attachedFile = { name: f.name, kind: 'image', dataUrl: dataUrl, mime: 'image/jpeg' };
        paintAttachedBadge(attachedFile);
      }).catch(function() { alert(t('error')); });
      return;
    }
    if (f.size > 250000) return alert('Tamaño máximo: 250 KB.');
    var reader = new FileReader();
    reader.onload = function(ev) {
      attachedFile = { name: f.name, kind: 'text', content: ev.target.result };
      paintAttachedBadge(attachedFile);
    };
    reader.readAsText(f);
  }
  function handleFileUpload(e) {
    var f = e.target.files[0];
    attachDroppedFile(f);
  }
  function showComposerNotice(text) {
    var host = document.getElementById('attached-badge') || document.getElementById('prompt-input');
    var note = document.getElementById('vision-notice');
    if (!note && host && host.parentNode) {
      note = document.createElement('div');
      note.id = 'vision-notice';
      note.className = 'vision-notice';
      note.setAttribute('role', 'alert');
      host.parentNode.insertBefore(note, host.nextSibling);
    }
    if (note) {
      note.textContent = text;
      clearTimeout(note._t);
      note._t = setTimeout(function() { if (note.parentNode && !(attachedFile && attachedFile.kind === 'image' && !currentModelVision())) note.remove(); }, 6000);
    }
  }
  function removeAttachedFile() {
    var vn = document.getElementById('vision-notice'); if (vn) vn.remove();
    attachedFile = null;
    var badge = document.getElementById('attached-badge');
    if (badge) badge.classList.remove('active');
    var thumb = document.getElementById('attached-thumb');
    if (thumb) { thumb.hidden = true; thumb.removeAttribute('src'); }
    var up = document.getElementById('file-uploader');
    if (up) up.value = '';
  }

  var speechRec = null;
  var mediaRec = null;
  var mediaChunks = [];
  var mediaStream = null;
  function stopMicVisual() {
    var btn = document.getElementById('mic-btn');
    if (btn) btn.classList.remove('recording');
  }
  function appendTranscript(text) {
    if (!text) return;
    var inp = document.getElementById('prompt-input');
    if (!inp) return;
    inp.value = (inp.value ? inp.value.replace(/\s+$/, '') + ' ' : '') + text;
    autoResize(inp);
  }
  async function transcribeBlob(blob) {
    var headers = {};
    if (authToken) headers['Authorization'] = 'Bearer ' + authToken;
    var fd = new FormData();
    fd.append('file', blob, 'voice.webm');
    var lang = (window.TA && TA.lang) ? TA.lang() : 'es';
    var res = await fetch('/api/transcribe?lang=' + encodeURIComponent(lang), { method: 'POST', headers: headers, body: fd });
    var data = await res.json().catch(function() { return {}; });
    if (!res.ok) throw new Error(data.error || t('error'));
    return data.text || '';
  }
  function toggleSpeech() {
    var btn = document.getElementById('mic-btn');
    if (speechRec || mediaRec) {
      if (speechRec) { try { speechRec.stop(); } catch (e) {} speechRec = null; }
      if (mediaRec && mediaRec.state !== 'inactive') { try { mediaRec.stop(); } catch (e) {} }
      return;
    }
    stopSpeaking();
    var liveText = '';
    var SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRec) {
      speechRec = new SpeechRec();
      speechRec.lang = uiLangBcp47();
      speechRec.interimResults = true;
      speechRec.continuous = true;
      speechRec.onstart = function() { if (btn) btn.classList.add('recording'); };
      speechRec.onresult = function(ev) {
        var out = '';
        for (var i = ev.resultIndex; i < ev.results.length; i++) {
          if (ev.results[i].isFinal) out += ev.results[i][0].transcript;
        }
        if (out) { liveText += (liveText ? ' ' : '') + out; appendTranscript(out); }
      };
      speechRec.onerror = function() {};
      try { speechRec.start(); } catch (e) { speechRec = null; }
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (!speechRec) alert(t('voiceUnsupported'));
      return;
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function(stream) {
      mediaStream = stream;
      mediaChunks = [];
      var mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : 'audio/webm';
      mediaRec = new MediaRecorder(stream);
      mediaRec.ondataavailable = function(ev) { if (ev.data && ev.data.size) mediaChunks.push(ev.data); };
      mediaRec.onstart = function() { if (btn) btn.classList.add('recording'); };
      mediaRec.onstop = function() {
        stopMicVisual();
        if (mediaStream) mediaStream.getTracks().forEach(function(tr) { tr.stop(); });
        mediaStream = null;
        mediaRec = null;
        if (speechRec) { try { speechRec.stop(); } catch (e2) {} speechRec = null; }
        if (liveText.trim()) return;
        if (!mediaChunks.length) return;
        var blob = new Blob(mediaChunks, { type: mime });
        mediaChunks = [];
        var inp = document.getElementById('prompt-input');
        if (inp) inp.placeholder = t('transcribing');
        transcribeBlob(blob).then(function(text) {
          appendTranscript(text);
          if (inp) inp.placeholder = t('askPh');
        }).catch(function() {
          if (inp) inp.placeholder = t('askPh');
          alert(t('error'));
        });
      };
      mediaRec.start();
      setTimeout(function() {
        if (mediaRec && mediaRec.state === 'recording') mediaRec.stop();
      }, 45000);
    }).catch(function() {
      if (!speechRec) alert(t('voiceUnsupported'));
    });
  }
  function speakLastReply() {
    var chat = chats[currentChatId];
    if (!chat || !chat.messages) return;
    for (var i = chat.messages.length - 1; i >= 0; i--) {
      if (chat.messages[i].role === 'ai' || chat.messages[i].role === 'assistant') {
        var btn = document.getElementById('speak-last-btn');
        speakText(chat.messages[i].content || '', btn);
        return;
      }
    }
  }

