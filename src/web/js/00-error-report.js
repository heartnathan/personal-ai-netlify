(function() {

  // ── 錯誤回報 ─────────────────────────────────────────
  // 以前很多 try/catch 直接吞掉錯誤，畫面只剩空白或「出錯了」，無從追查。
  // reportError：寫進主控台、送到 /api/client-error（Netlify 日誌可查），visible=true 時在畫面下方顯示一條提示。
  var errQueue = [], errSent = 0, errTimer = null, errSeen = {};
  function errText(e) { return e && e.message ? String(e.message) : String(e || '未知錯誤'); }
  function showErrorBanner(msg) {
    try {
      var bar = document.getElementById('ta-error-banner');
      if (!bar) {
        bar = document.createElement('div');
        bar.id = 'ta-error-banner';
        bar.setAttribute('role', 'alert');
        bar.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);max-width:min(92vw,640px);z-index:99999;background:var(--elev,#222);color:var(--text,#fff);border:1px solid var(--red,#f87171);border-radius:10px;padding:10px 36px 10px 14px;font-size:0.85rem;box-shadow:0 6px 24px rgba(0,0,0,.35);word-break:break-word';
        var x = document.createElement('button');
        x.type = 'button'; x.textContent = '×'; x.setAttribute('aria-label', '關閉');
        x.style.cssText = 'position:absolute;right:8px;top:6px;background:none;border:0;color:inherit;font-size:1.1rem;cursor:pointer';
        x.onclick = function() { bar.style.display = 'none'; };
        var span = document.createElement('span'); span.className = 'ta-error-text';
        bar.appendChild(span); bar.appendChild(x);
        document.body.appendChild(bar);
      }
      bar.querySelector('.ta-error-text').textContent = msg;
      bar.style.display = 'block';
      clearTimeout(bar._t);
      bar._t = setTimeout(function() { bar.style.display = 'none'; }, 12000);
    } catch (e2) {}
  }
  function flushErrors() {
    errTimer = null;
    if (!errQueue.length || errSent >= 30) { errQueue = []; return; }
    var batch = errQueue.splice(0, 20);
    errSent += batch.length;
    try {
      fetch('/api/client-error', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ errors: batch }), keepalive: true }).catch(function() {});
    } catch (e3) {}
  }
  function reportError(where, e, visible) {
    var msg = errText(e);
    try { console.error('[' + where + ']', e); } catch (e1) {}
    var key = where + '|' + msg;
    if (!errSeen[key]) {
      errSeen[key] = 1;
      var v = '';
      try { var sc = document.querySelector('script[src*="app.js"]'); v = sc ? (/[?&]v=([^&]+)/.exec(sc.getAttribute('src')) || [])[1] || '' : ''; } catch (e4) {}
      errQueue.push({ where: where, message: msg, stack: e && e.stack ? String(e.stack) : '', url: location.pathname, v: v, at: new Date().toISOString() });
      if (!errTimer) errTimer = setTimeout(flushErrors, 1500);
    }
    if (visible) showErrorBanner((typeof visible === 'string' ? visible : '發生錯誤') + '：' + msg);
  }
  window.TA_REPORT_ERROR = reportError;
  window.addEventListener('error', function(ev) {
    if (!ev || !ev.error) return; // 圖片等資源載入失敗沒有 error 物件，不提示
    reportError('window', ev.error, '程式錯誤');
  });
  window.addEventListener('unhandledrejection', function(ev) {
    var r = ev && ev.reason;
    if (r && (r.name === 'AbortError' || /abort/i.test(r.message || ''))) return;
    reportError('promise', r, '程式錯誤');
  });

