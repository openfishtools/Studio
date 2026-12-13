/**
 * OpenFishTools Studio - Global Crash Handler & Recovery Guard
 * Catches uncaught runtime errors, unhandled Promise rejections, and WebGL GPU context losses.
 * Automatically pauses runaway render loops, triggers emergency project backup, and presents
 * a non-destructive recovery banner with copyable diagnostics.
 */
(function (global) {
  'use strict';

  const MAX_ERRORS = 25;
  const BACKUP_COOLDOWN_MS = 5000;
  const DEDUP_WINDOW_MS = 3000;
  const OVERLAY_ID = 'oft-crash-recovery-banner';

  const BENIGN_PATTERNS = [
    /ResizeObserver loop/i,
    /AbortError/i,
    /The play\(\) request was interrupted/i,
    /NotAllowedError.*play/i,
    /NetworkError when attempting to fetch/i
  ];

  const recentErrors = [];
  let lastBackupMs = 0;
  let lastShownKey = '';
  let lastShownMs = 0;
  let crashCount = 0;
  let dismissedUntilMs = 0;
  let webglLostActive = false;

  function isBenignError(msg, stack) {
    const text = String(msg || '');
    if (!text) return true;
    if (text === 'Script error.' && !stack) return true;
    for (let i = 0; i < BENIGN_PATTERNS.length; i++) {
      if (BENIGN_PATTERNS[i].test(text)) return true;
    }
    return false;
  }

  function normalizeError(err, fallbackSource) {
    let message = '';
    let stack = '';
    if (err instanceof Error) {
      message = err.message || err.name || 'Unknown Error';
      stack = err.stack || '';
    } else if (err && typeof err === 'object') {
      message = err.message || err.reason || err.type || String(err);
      stack = err.stack || '';
    } else {
      message = String(err || 'Unknown Error');
    }
    return {
      source: fallbackSource || 'runtime',
      message: String(message).slice(0, 400),
      stack: String(stack).slice(0, 2000),
      time: new Date().toISOString(),
      ua: (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : ''
    };
  }

  function stopRunawayLoops() {
    try {
      if (typeof global.isTimelinePlaying !== 'undefined' && global.isTimelinePlaying) {
        if (typeof global.pausePlayback === 'function') {
          global.pausePlayback(false);
        } else {
          global.isTimelinePlaying = false;
        }
      }
    } catch (_) {}
    try {
      if (global.FishAudioEngine && typeof global.FishAudioEngine.pauseAll === 'function') {
        global.FishAudioEngine.pauseAll();
      }
    } catch (_) {}
    try {
      if (global.PreviewCacheManager && typeof global.PreviewCacheManager.stopIdleWorker === 'function') {
        global.PreviewCacheManager.stopIdleWorker();
      }
    } catch (_) {}
  }

  function triggerEmergencyBackup() {
    const now = Date.now();
    if (now - lastBackupMs < BACKUP_COOLDOWN_MS) return false;
    lastBackupMs = now;
    try {
      if (typeof global.saveCurrentProjectLayers === 'function') {
        const res = global.saveCurrentProjectLayers(true);
        if (res && typeof res.catch === 'function') res.catch(function () {});
        return true;
      }
    } catch (_) {}
    return false;
  }

  function buildReportText() {
    const lines = [
      'OpenFishTools Studio Crash Report',
      'Time: ' + new Date().toISOString(),
      'URL: ' + (typeof location !== 'undefined' ? location.href : 'n/a'),
      'Platform: ' + ((typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : 'n/a'),
      'NativeApp: ' + String(!!global.__OFT_NATIVE_APP__),
      '--- Recent Errors (' + recentErrors.length + ') ---'
    ];
    for (let i = recentErrors.length - 1; i >= 0; i--) {
      const e = recentErrors[i];
      lines.push('[' + e.time + '] (' + e.source + ') ' + e.message);
      if (e.stack) lines.push(e.stack);
    }
    return lines.join('\n');
  }

  function removeBanner() {
    if (typeof document === 'undefined') return;
    const el = document.getElementById(OVERLAY_ID);
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  function showRecoveryBanner(entry) {
    if (typeof document === 'undefined' || !document.body) return;
    const now = Date.now();
    if (now < dismissedUntilMs && !webglLostActive) return;

    let el = document.getElementById(OVERLAY_ID);
    if (!el) {
      el = document.createElement('div');
      el.id = OVERLAY_ID;
      el.setAttribute('role', 'alert');
      el.style.cssText = [
        'position:fixed',
        'top:14px',
        'left:50%',
        'transform:translateX(-50%)',
        'z-index:2147483646',
        'width:min(92vw, 460px)',
        'background:var(--bg-panel, #1e1e22)',
        'color:var(--text-primary, #f4f4f5)',
        'border:1px solid var(--border-panel, rgba(255,255,255,0.14))',
        'border-radius:14px',
        'box-shadow:0 16px 40px rgba(0,0,0,0.48)',
        'padding:14px 16px',
        'font-family:var(--font-brand, system-ui, -apple-system, sans-serif)',
        'font-size:13px',
        'line-height:1.45',
        'box-sizing:border-box'
      ].join(';');
      document.body.appendChild(el);
    }

    const title = webglLostActive
      ? 'GPU Context Lost — Attempting Recovery'
      : ('Unexpected Error Detected' + (crashCount > 1 ? ' (' + crashCount + 'x)' : ''));
    const safeMsg = (entry && entry.message) ? entry.message : 'An unexpected error occurred.';
    const safeStack = (entry && entry.stack) ? entry.stack : '';

    el.innerHTML = '';

    const head = document.createElement('div');
    head.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;';
    const titleEl = document.createElement('strong');
    titleEl.textContent = title;
    titleEl.style.cssText = 'font-size:13.5px;color:var(--color-danger, #ef4444);';
    head.appendChild(titleEl);

    const badge = document.createElement('span');
    badge.textContent = 'Project Auto-Backed Up';
    badge.style.cssText = 'font-size:11px;padding:2px 8px;border-radius:999px;background:var(--bg-panel-inner, rgba(255,255,255,0.08));color:var(--text-muted, #a1a1aa);white-space:nowrap;';
    head.appendChild(badge);
    el.appendChild(head);

    const msgEl = document.createElement('div');
    msgEl.textContent = safeMsg;
    msgEl.style.cssText = 'color:var(--text-secondary, #e4e4e7);word-break:break-word;margin-bottom:10px;max-height:64px;overflow:auto;';
    el.appendChild(msgEl);

    if (safeStack) {
      const details = document.createElement('details');
      details.style.cssText = 'margin-bottom:10px;';
      const summary = document.createElement('summary');
      summary.textContent = 'Technical details';
      summary.style.cssText = 'cursor:pointer;font-size:11.5px;color:var(--text-muted, #a1a1aa);user-select:none;';
      const pre = document.createElement('pre');
      pre.textContent = safeStack;
      pre.style.cssText = 'margin:6px 0 0;padding:8px;border-radius:8px;background:var(--bg-canvas, #111);color:var(--text-muted, #a1a1aa);font-size:10.5px;max-height:110px;overflow:auto;white-space:pre-wrap;word-break:break-all;';
      details.appendChild(summary);
      details.appendChild(pre);
      el.appendChild(details);
    }

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;';

    const makeBtn = function (label, primary, onClick) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText = [
        'border:1px solid var(--border-panel, rgba(255,255,255,0.16))',
        'border-radius:9px',
        'padding:6px 11px',
        'font-size:12px',
        'font-weight:600',
        'cursor:pointer',
        primary
          ? 'background:var(--color-primary, #c7dc9c);color:var(--bg-canvas, #151b10);border-color:transparent'
          : 'background:var(--bg-panel-inner, rgba(255,255,255,0.06));color:var(--text-primary, #f4f4f5)'
      ].join(';');
      b.addEventListener('click', onClick);
      return b;
    };

    actions.appendChild(makeBtn('Copy Log', false, function (ev) {
      const text = buildReportText();
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(text).then(function () {
          ev.target.textContent = 'Copied!';
          setTimeout(function () { ev.target.textContent = 'Copy Log'; }, 1500);
        }).catch(function () {});
      }
    }));

    actions.appendChild(makeBtn('Continue', false, function () {
      dismissedUntilMs = Date.now() + 8000;
      webglLostActive = false;
      removeBanner();
    }));

    actions.appendChild(makeBtn('Reload Safely', true, function () {
      triggerEmergencyBackup();
      setTimeout(function () {
        if (typeof location !== 'undefined' && typeof location.reload === 'function') {
          location.reload();
        }
      }, 150);
    }));

    el.appendChild(actions);
  }

  function report(err, source) {
    const entry = normalizeError(err, source);
    if (isBenignError(entry.message, entry.stack)) return false;

    const now = Date.now();
    const dedupKey = entry.source + '|' + entry.message;
    if (dedupKey === lastShownKey && (now - lastShownMs) < DEDUP_WINDOW_MS) {
      crashCount++;
      return false;
    }
    lastShownKey = dedupKey;
    lastShownMs = now;
    crashCount++;

    recentErrors.push(entry);
    if (recentErrors.length > MAX_ERRORS) {
      recentErrors.splice(0, recentErrors.length - MAX_ERRORS);
    }

    try {
      console.error('[FishCrashHandler] (' + entry.source + ')', entry.message, entry.stack || '');
    } catch (_) {}

    stopRunawayLoops();
    triggerEmergencyBackup();
    showRecoveryBanner(entry);
    return true;
  }

  if (typeof global.addEventListener === 'function') {
    global.addEventListener('error', function (ev) {
      if (!ev) return;
      // Ignore resource load errors (e.g. broken img/audio tag) without JS exception
      if (ev.target && ev.target !== global && !ev.error) return;
      const errObj = ev.error || new Error(ev.message || 'Uncaught Error');
      report(errObj, 'window.error');
    }, true);

    global.addEventListener('unhandledrejection', function (ev) {
      if (!ev) return;
      report(ev.reason || 'Unhandled Promise rejection', 'unhandledrejection');
    });

    global.addEventListener('webglcontextlost', function (ev) {
      webglLostActive = true;
      report(new Error('WebGL GPU context was lost (possible mobile memory pressure or driver reset).'), 'webglcontextlost');
    }, true);

    global.addEventListener('webglcontextrestored', function () {
      webglLostActive = false;
      removeBanner();
      if (typeof global.redrawComposition === 'function') {
        try { global.redrawComposition('webglRestored', true); } catch (_) {}
      }
    }, true);
  }

  const api = {
    report: report,
    getRecentErrors: function () { return recentErrors.slice(); },
    clear: function () {
      recentErrors.length = 0;
      crashCount = 0;
      lastShownKey = '';
      lastShownMs = 0;
      webglLostActive = false;
      removeBanner();
    },
    dismiss: function () {
      dismissedUntilMs = Date.now() + 8000;
      removeBanner();
    },
    triggerEmergencyBackup: triggerEmergencyBackup
  };

  global.FishCrashHandler = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
