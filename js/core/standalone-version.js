/**
 * OpenFishTools Studio - Standalone Version Detector & Update Compatibility Guard
 *
 * Studio (web runtime) and Standalone (native Tauri wrapper) maintain independent
 * semantic versions. This module detects the installed Standalone app version,
 * checks compatibility against Studio's MIN_STANDALONE_VERSION, surfaces a
 * theme-adaptive update notification banner on version mismatch, and renders
 * Standalone version info inside both Home Settings and Editor/Desktop Settings.
 */
(function (global) {
  'use strict';

  const STUDIO_VERSION = '0.9.8';
  const MIN_STANDALONE_VERSION = '1.0.0';
  const STANDALONE_RELEASES_URL = 'https://github.com/openfishtools/Standalone/releases/latest';
  const DISMISS_STORAGE_KEY = 'oft_standalone_mismatch_dismissed';

  function parseSemver(raw) {
    const clean = String(raw || '').trim().replace(/^v/i, '').split('-')[0];
    if (!clean) return null;
    const parts = clean.split('.');
    if (parts.length === 0) return null;
    const major = parseInt(parts[0], 10);
    const minor = parts.length > 1 ? parseInt(parts[1], 10) : 0;
    const patch = parts.length > 2 ? parseInt(parts[2], 10) : 0;
    if (isNaN(major) || isNaN(minor) || isNaN(patch)) return null;
    return [major, minor, patch];
  }

  function compareSemver(a, b) {
    const pa = parseSemver(a);
    const pb = parseSemver(b);
    if (!pa || !pb) return 0;
    for (let i = 0; i < 3; i++) {
      if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
    }
    return 0;
  }

  function formatPlatformLabel(platform) {
    const p = String(platform || '').toLowerCase();
    if (p === 'macos' || p === 'darwin') return 'macOS';
    if (p === 'windows' || p === 'win32') return 'Windows';
    if (p === 'android') return 'Android';
    if (p === 'linux') return 'Linux';
    return 'Desktop';
  }

  function isStandaloneEnvironment() {
    return Boolean(
      global.__OFT_NATIVE_APP__ ||
      (global.OFTSNative && global.OFTSNative.isNative) ||
      (global.__TAURI__ && global.__TAURI__.core && typeof global.__TAURI__.core.invoke === 'function')
    );
  }

  async function fetchStandaloneAppInfo() {
    try {
      if (global.OFTSNative && typeof global.OFTSNative.getInfo === 'function') {
        const info = await global.OFTSNative.getInfo();
        if (info && info.version) return info;
      }
    } catch (_) {}
    try {
      if (global.__TAURI__ && global.__TAURI__.core && typeof global.__TAURI__.core.invoke === 'function') {
        const info = await global.__TAURI__.core.invoke('app_info');
        if (info && info.version) return info;
      }
    } catch (_) {}
    return null;
  }

  function openStandaloneReleasePage() {
    try {
      if (global.OFTSNative && typeof global.OFTSNative.openExternal === 'function') {
        global.OFTSNative.openExternal(STANDALONE_RELEASES_URL);
        return;
      }
    } catch (_) {}
    try {
      if (global.__TAURI__ && global.__TAURI__.core && typeof global.__TAURI__.core.invoke === 'function') {
        global.__TAURI__.core.invoke('open_external_url', { url: STANDALONE_RELEASES_URL }).catch(function () {});
        return;
      }
    } catch (_) {}
    if (typeof global.open === 'function') {
      global.open(STANDALONE_RELEASES_URL, '_blank', 'noopener,noreferrer');
    }
  }

  async function triggerStandaloneUpdate(btnEl) {
    const origLabel = btnEl ? btnEl.textContent : '';
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = 'Checking...';
    }
    try {
      if (global.OFTSNative && typeof global.OFTSNative.checkAppUpdate === 'function') {
        const res = await global.OFTSNative.checkAppUpdate(true);
        if (res && res.updateAvailable) {
          removeMismatchBanner();
          if (global.Modal && typeof global.Modal.close === 'function') {
            try { global.Modal.close('modal-settings'); } catch (_) {}
            try { global.Modal.close('modal-project-settings'); } catch (_) {}
          }
          if (btnEl) {
            btnEl.disabled = false;
            btnEl.textContent = 'Update ' + res.latestVersion;
          }
          return res;
        }
        if (res && !res.updateAvailable) {
          const cached = detector._lastResult;
          if (cached && cached.isMismatch) {
            openStandaloneReleasePage();
          }
          if (btnEl) {
            btnEl.disabled = false;
            btnEl.textContent = (cached && cached.isMismatch) ? 'Opening Releases...' : 'Up to Date';
            setTimeout(function () {
              if (btnEl) btnEl.textContent = origLabel || 'Check App Update';
            }, 2500);
          }
          return res;
        }
      }
      openStandaloneReleasePage();
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.textContent = 'Opening Releases...';
        setTimeout(function () {
          if (btnEl) btnEl.textContent = origLabel || 'Update Standalone';
        }, 2000);
      }
      return null;
    } catch (_) {
      openStandaloneReleasePage();
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.textContent = origLabel || 'Update Standalone';
      }
      return null;
    }
  }

  function openRuntimeAndCache() {
    try {
      if (global.OFTSNative && typeof global.OFTSNative.openUpdater === 'function') {
        global.OFTSNative.openUpdater();
        return;
      }
      if (global.__TAURI__ && global.__TAURI__.core && typeof global.__TAURI__.core.invoke === 'function') {
        global.__TAURI__.core.invoke('open_updater_ui').catch(function () {});
      }
    } catch (_) {}
  }

  function removeMismatchBanner() {
    if (typeof document === 'undefined') return;
    const existing = document.getElementById('standalone-mismatch-banner');
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
  }

  function showMismatchBanner(info) {
    if (typeof document === 'undefined' || !document.body) return;
    if (!info || !info.isStandalone || !info.isMismatch) return;

    removeMismatchBanner();

    const banner = document.createElement('div');
    banner.id = 'standalone-mismatch-banner';
    banner.className = 'standalone-mismatch-banner';
    banner.setAttribute('role', 'alert');

    const iconWrap = document.createElement('div');
    iconWrap.className = 'standalone-mismatch-icon';
    iconWrap.setAttribute('aria-hidden', 'true');
    iconWrap.innerHTML =
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">' +
      '<path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/>' +
      '</svg>';

    const body = document.createElement('div');
    body.className = 'standalone-mismatch-content';

    const title = document.createElement('div');
    title.className = 'standalone-mismatch-title';
    title.textContent = 'Update Aplikasi Standalone Diperlukan';

    const desc = document.createElement('div');
    desc.className = 'standalone-mismatch-desc';
    desc.textContent =
      'Studio v' + info.studioVersion +
      ' membutuhkan Standalone v' + info.requiredVersion + '+ ' +
      '(terpasang v' + info.installedVersion + '). Update Standalone agar semua fitur berjalan normal.';

    body.appendChild(title);
    body.appendChild(desc);

    const actions = document.createElement('div');
    actions.className = 'standalone-mismatch-actions';

    const updateBtn = document.createElement('button');
    updateBtn.type = 'button';
    updateBtn.className = 'standalone-mismatch-btn-primary';
    updateBtn.textContent = 'Update Standalone';
    updateBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      triggerStandaloneUpdate(updateBtn);
    });

    const dismissBtn = document.createElement('button');
    dismissBtn.type = 'button';
    dismissBtn.className = 'standalone-mismatch-btn-dismiss';
    dismissBtn.setAttribute('aria-label', 'Tutup notifikasi');
    dismissBtn.textContent = 'Nanti';
    dismissBtn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      try {
        sessionStorage.setItem(DISMISS_STORAGE_KEY, info.installedVersion + '->' + info.requiredVersion);
      } catch (_) {}
      removeMismatchBanner();
    });

    actions.appendChild(updateBtn);
    actions.appendChild(dismissBtn);

    banner.appendChild(iconWrap);
    banner.appendChild(body);
    banner.appendChild(actions);
    document.body.appendChild(banner);
  }

  function applyStandaloneBadge(el, info) {
    if (!el) return;
    el.classList.remove('is-compatible', 'is-outdated', 'is-hidden');
    if (!info || !info.isStandalone || !info.installedVersion) {
      el.classList.add('is-hidden');
      el.textContent = '';
      return;
    }
    if (info.isMismatch) {
      el.classList.add('is-outdated');
      el.textContent = 'Min v' + info.requiredVersion;
      el.title = 'Studio v' + info.studioVersion + ' memerlukan Standalone minimal v' + info.requiredVersion;
    } else {
      el.classList.add('is-compatible');
      el.textContent = 'Compatible';
      el.title = 'Standalone cocok dengan Studio v' + info.studioVersion;
    }
  }

  function syncSettingsUI(overrideInfo) {
    if (typeof document === 'undefined') return;
    const info = overrideInfo || detector._lastResult || {
      isStandalone: isStandaloneEnvironment(),
      studioVersion: STUDIO_VERSION,
      requiredVersion: MIN_STANDALONE_VERSION,
      installedVersion: null,
      platformLabel: '',
      isMismatch: false,
      status: isStandaloneEnvironment() ? 'unknown' : 'web'
    };

    // Remove legacy bridge-injected rows so Standalone version is never duplicated
    const legacyRows = document.getElementById('ofts-native-settings-rows');
    if (legacyRows && legacyRows.parentNode && document.getElementById('settings-standalone-version-row')) {
      legacyRows.parentNode.removeChild(legacyRows);
    }

    const versionText = info.installedVersion
      ? ('v' + info.installedVersion + (info.platformLabel ? (' (' + info.platformLabel + ')') : ''))
      : (info.isStandalone ? 'Detecting...' : 'Web Browser');

    // 1. Home Dashboard Settings (#modal-settings)
    const homeRow = document.getElementById('settings-standalone-version-row');
    const homeVal = document.getElementById('settings-standalone-version-val');
    const homeBadge = document.getElementById('settings-standalone-version-badge');
    const homeActions = document.getElementById('settings-standalone-actions-row');
    const homeUpdateBtn = document.getElementById('btn-settings-standalone-update');
    const homeCacheBtn = document.getElementById('btn-settings-standalone-cache');

    if (homeRow) {
      homeRow.classList.toggle('is-hidden', !info.isStandalone);
    }
    if (homeVal && info.isStandalone) {
      homeVal.textContent = versionText;
    }
    applyStandaloneBadge(homeBadge, info);
    if (homeActions) {
      homeActions.classList.toggle('is-hidden', !info.isStandalone);
    }
    if (homeUpdateBtn && info.isStandalone) {
      homeUpdateBtn.textContent = info.isMismatch ? ('Update ke v' + info.requiredVersion + '+') : 'Check App Update';
      homeUpdateBtn.classList.toggle('is-primary-update', Boolean(info.isMismatch));
      if (!homeUpdateBtn._standaloneBound) {
        homeUpdateBtn._standaloneBound = true;
        homeUpdateBtn.addEventListener('click', function (e) {
          e.preventDefault();
          triggerStandaloneUpdate(homeUpdateBtn);
        });
      }
    }
    if (homeCacheBtn && info.isStandalone && !homeCacheBtn._standaloneBound) {
      homeCacheBtn._standaloneBound = true;
      homeCacheBtn.addEventListener('click', function (e) {
        e.preventDefault();
        openRuntimeAndCache();
      });
    }

    // 2. Editor / Desktop Project Settings (#modal-project-settings)
    const edStudioVer = document.getElementById('editor-settings-studio-version');
    if (edStudioVer) {
      edStudioVer.textContent = 'v' + info.studioVersion;
    }
    const edRow = document.getElementById('editor-settings-standalone-row');
    const edVal = document.getElementById('editor-settings-standalone-version');
    const edBadge = document.getElementById('editor-settings-standalone-badge');
    const edActions = document.getElementById('editor-settings-standalone-actions');
    const edUpdateBtn = document.getElementById('btn-editor-standalone-update');
    const edCacheBtn = document.getElementById('btn-editor-standalone-cache');

    if (edRow) {
      edRow.classList.toggle('is-hidden', !info.isStandalone);
    }
    if (edVal && info.isStandalone) {
      edVal.textContent = versionText;
    }
    applyStandaloneBadge(edBadge, info);
    if (edActions) {
      edActions.classList.toggle('is-hidden', !info.isStandalone);
    }
    if (edUpdateBtn && info.isStandalone) {
      edUpdateBtn.textContent = info.isMismatch ? ('Update ke v' + info.requiredVersion + '+') : 'Check App Update';
      edUpdateBtn.classList.toggle('is-primary-update', Boolean(info.isMismatch));
      if (!edUpdateBtn._standaloneBound) {
        edUpdateBtn._standaloneBound = true;
        edUpdateBtn.addEventListener('click', function (e) {
          e.preventDefault();
          triggerStandaloneUpdate(edUpdateBtn);
        });
      }
    }
    if (edCacheBtn && info.isStandalone && !edCacheBtn._standaloneBound) {
      edCacheBtn._standaloneBound = true;
      edCacheBtn.addEventListener('click', function (e) {
        e.preventDefault();
        openRuntimeAndCache();
      });
    }
  }

  const detector = {
    STUDIO_VERSION: STUDIO_VERSION,
    MIN_STANDALONE_VERSION: MIN_STANDALONE_VERSION,
    STANDALONE_RELEASES_URL: STANDALONE_RELEASES_URL,
    _lastResult: null,
    _inFlight: null,

    compareSemver: compareSemver,
    isStandalone: isStandaloneEnvironment,
    getCachedResult: function () {
      return this._lastResult;
    },
    syncSettingsUI: syncSettingsUI,
    triggerStandaloneUpdate: triggerStandaloneUpdate,
    openRuntimeAndCache: openRuntimeAndCache,
    showMismatchBanner: showMismatchBanner,
    removeMismatchBanner: removeMismatchBanner,

    async detect(force) {
      if (!force && this._lastResult) {
        syncSettingsUI(this._lastResult);
        return this._lastResult;
      }
      if (!force && this._inFlight) {
        return this._inFlight;
      }

      const run = (async () => {
        const isNative = isStandaloneEnvironment();
        if (!isNative) {
          const webRes = {
            isStandalone: false,
            studioVersion: STUDIO_VERSION,
            requiredVersion: MIN_STANDALONE_VERSION,
            installedVersion: null,
            platform: null,
            platformLabel: 'Web',
            arch: null,
            isMismatch: false,
            status: 'web'
          };
          this._lastResult = webRes;
          syncSettingsUI(webRes);
          return webRes;
        }

        const appInfo = await fetchStandaloneAppInfo();
        const installedVersion = (appInfo && appInfo.version)
          ? String(appInfo.version).trim().replace(/^v/i, '')
          : null;
        const platform = (appInfo && appInfo.platform) ? String(appInfo.platform) : ((global.OFTSNative && global.OFTSNative.platform) || '');
        const arch = (appInfo && appInfo.arch) ? String(appInfo.arch) : null;
        const isMismatch = Boolean(installedVersion && compareSemver(installedVersion, MIN_STANDALONE_VERSION) < 0);
        const result = {
          isStandalone: true,
          studioVersion: STUDIO_VERSION,
          requiredVersion: MIN_STANDALONE_VERSION,
          installedVersion: installedVersion,
          platform: platform || null,
          platformLabel: formatPlatformLabel(platform),
          arch: arch,
          isMismatch: isMismatch,
          status: !installedVersion ? 'unknown' : (isMismatch ? 'outdated' : 'compatible')
        };

        this._lastResult = result;
        syncSettingsUI(result);

        if (result.isMismatch) {
          let dismissedPair = null;
          try {
            dismissedPair = sessionStorage.getItem(DISMISS_STORAGE_KEY);
          } catch (_) {}
          const pairKey = result.installedVersion + '->' + result.requiredVersion;
          if (force || dismissedPair !== pairKey) {
            showMismatchBanner(result);
          }
        } else {
          removeMismatchBanner();
        }

        if (typeof global.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
          try {
            global.dispatchEvent(new CustomEvent('standalone-version-checked', { detail: result }));
          } catch (_) {}
        }
        return result;
      })();

      this._inFlight = run;
      try {
        return await run;
      } finally {
        if (this._inFlight === run) this._inFlight = null;
      }
    }
  };

  global.FishStandaloneDetector = detector;

  if (typeof document !== 'undefined') {
    const boot = function () {
      detector.detect(false);
      // Re-sync shortly after load in case legacy ofts-native.js or dynamic settings modals mount late
      setTimeout(function () {
        detector.syncSettingsUI();
      }, 600);
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', boot, { once: true });
    } else {
      boot();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
