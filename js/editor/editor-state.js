/**
 * OpenFishTools Studio - Editor State & Project Persistence
 * Manages currentProjectState, resMap, UndoRedoManager, auto-save, IndexedDB persistence,
 * resolution math, project settings modal, and metadata inspection.
 */
(function() {
  function clamp(val, min, max) {
    return Math.min(Math.max(val, min), max);
  }
  window.clamp = clamp;

// Canonical Resolution Matrix (Single Source of Truth across Canvas Preview & Export Engine)
    let _resMap = {
      '4K':    { '16:9': [3840, 2160], '9:16': [2160, 3840], '1:1': [2160, 2160], '4:3': [2880, 2160], '3:4': [2160, 2880], '21:9': [5120, 2160] },
      '2K':    { '16:9': [2560, 1440], '9:16': [1440, 2560], '1:1': [1440, 1440], '4:3': [1920, 1440], '3:4': [1440, 1920], '21:9': [3440, 1440] },
      '1080p': { '16:9': [1920, 1080], '9:16': [1080, 1920], '1:1': [1080, 1080], '4:3': [1440, 1080], '3:4': [1080, 1440], '21:9': [2560, 1080] },
      '720p':  { '16:9': [1280, 720],  '9:16': [720, 1280],  '1:1': [720, 720],   '4:3': [960, 720],   '3:4': [720, 960],   '21:9': [1680, 720]  },
      '480p':  { '16:9': [854, 480],   '9:16': [480, 854],   '1:1': [480, 480],   '4:3': [640, 480],   '3:4': [480, 640],   '21:9': [1120, 480]  },
      '360p':  { '16:9': [640, 360],   '9:16': [360, 640],   '1:1': [360, 360],   '4:3': [480, 360],   '3:4': [360, 480],   '21:9': [840, 360]   }
    };
    window.RES_MAP = _resMap;
    window.resMap = _resMap;

    function _dispatchEditorStateToast(msgStr, dur, type) {
      if (typeof window === 'undefined') return false;
      if (typeof window.showEditorToast === 'function') {
        window.showEditorToast(msgStr, dur, type);
        return true;
      }
      if (typeof window.showDashboardToast === 'function') {
        window.showDashboardToast(msgStr, dur, type);
        return true;
      }
      if (typeof window.showEffectsRackToast === 'function') {
        window.showEffectsRackToast(msgStr);
        return true;
      }
      return false;
    }

    window._oftToastThrottleMap = window._oftToastThrottleMap || new Map();
    window.showToast = function(message, typeOrErrorBool, durationMs) {
      if (!message) return;
      const msgStr = String(message);
      const type = (typeOrErrorBool === true || typeOrErrorBool === 'error' || typeOrErrorBool === 'warn') ? 'error' : 'info';
      const dur = durationMs || (type === 'error' ? 3500 : 2200);
      const key = type + ':' + msgStr;
      const now = Date.now();
      const map = window._oftToastThrottleMap;
      if (map) {
        const last = map.get(key);
        if (typeof last === 'number' && (now - last) < 2500) {
          return;
        }
        if (map.size > 64) {
          map.forEach((ts, k) => {
            if (now - ts >= 2500) map.delete(k);
          });
        }
        map.set(key, now);
      }
      if (!_dispatchEditorStateToast(msgStr, dur, type)) {
        if (type === 'error' && typeof console !== 'undefined' && console.warn) {
          console.warn('[Studio Toast]', msgStr);
        }
        setTimeout(() => {
          _dispatchEditorStateToast(msgStr, dur, type);
        }, 120);
      }
    };

    window.getProjectDimensions = function(res, aspect) {
      const parseDimsPair = (str, sepRegex) => {
        if (typeof str !== 'string') return null;
        const parts = str.trim().split(sepRegex);
        if (parts.length === 2) {
          const w = parseInt(parts[0], 10);
          const h = parseInt(parts[1], 10);
          if (!isNaN(w) && !isNaN(h) && w > 0 && h > 0) return [w, h];
        }
        return null;
      };

      if (typeof res === 'string' && /[xX]/.test(res)) {
        const parsedRes = parseDimsPair(res, /[xX]/);
        if (parsedRes) return parsedRes;
      }
      if (window.resMap && window.resMap[res] && window.resMap[res][aspect]) {
        return window.resMap[res][aspect];
      }
      if (res === 'Custom' || aspect === 'Custom') {
        const fromResX = parseDimsPair(res, /[xX]/);
        if (fromResX) return fromResX;
        const fromAspectX = parseDimsPair(aspect, /[xX]/);
        if (fromAspectX) return fromAspectX;
        if (res === 'Custom') {
          const fromAspectColon = parseDimsPair(aspect, /:/);
          if (fromAspectColon) return fromAspectColon;
        }
      } else if (typeof aspect === 'string') {
        const fromAspectX = parseDimsPair(aspect, /[xX]/);
        if (fromAspectX) return fromAspectX;
        if (aspect.includes(':') && !(window.resMap && window.resMap['1080p'] && window.resMap['1080p'][aspect])) {
          const fromAspectColon = parseDimsPair(aspect, /:/);
          if (fromAspectColon && fromAspectColon[0] >= 32 && fromAspectColon[1] >= 32) return fromAspectColon;
        }
      }

      if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
        window.showToast(`Resolusi proyek tidak valid '${res}' (${aspect}).`, 'error');
      } else if (typeof console !== 'undefined' && console.error) {
        console.error(`[Resolution Error] Invalid resolution '${res}' (${aspect})`);
      }
      if (window.currentProjectState && window.currentProjectState._baseW > 0 && window.currentProjectState._baseH > 0) {
        return [window.currentProjectState._baseW, window.currentProjectState._baseH];
      }
      return (window.resMap && window.resMap['1080p'] && window.resMap['1080p']['16:9']) || [1920, 1080];
    };

    window.getActiveCompDimensions = function(preferPrecomp = true) {
      if (preferPrecomp !== false && window.currentActivePrecomp) {
        const pw = Number(window.currentActivePrecomp.mediaWidth);
        const ph = Number(window.currentActivePrecomp.mediaHeight);
        if (pw > 0 && ph > 0) {
          return [Math.round(Math.abs(pw)), Math.round(Math.abs(ph))];
        }
      }
      const ps = window.currentProjectState || (typeof currentProjectState !== 'undefined' ? currentProjectState : null);
      if (ps && ps.resolution && ps.aspectRatio) {
        return window.getProjectDimensions(ps.resolution, ps.aspectRatio);
      }
      if (ps && ps._baseW > 0 && ps._baseH > 0) {
        return [ps._baseW, ps._baseH];
      }
      return [1920, 1080];
    };

    window.toggleResolutionUI = function(containerId, aspectVal) {
      let container = document.getElementById(containerId);
      if (!container) {
        container = document.getElementById('container-resolution') || document.getElementById('settings-container-resolution');
      }
      if (!container) return;
      const dropdown = container.querySelector('.custom-dropdown');
      const inputs = container.querySelector('#custom-resolution-inputs, #settings-custom-resolution-inputs, .custom-res-liquid-wrap, .custom-res-composite, .custom-resolution-inputs');
      if (aspectVal === 'Custom') {
        if (dropdown) dropdown.style.display = 'none';
        if (inputs) inputs.style.display = 'flex';
      } else {
        if (dropdown) dropdown.style.display = 'block';
        if (inputs) inputs.style.display = 'none';
      }
    };

    const editorResLocks = { new: 16/9, settings: 16/9 };
    function setupEditorResLink(btnId, wId, hId, type) {
      const btn = document.getElementById(btnId);
      const w = document.getElementById(wId);
      const h = document.getElementById(hId);
      if (!btn || !w || !h) return;

      function updateRatio() {
        const wv = parseFloat(w.value) || 1920;
        const hv = parseFloat(h.value) || 1080;
        if (hv > 0) editorResLocks[type] = wv / hv;
      }
      updateRatio();

      function syncLock() {
        const wrap = btn.closest('.custom-res-liquid-wrap');
        if (wrap) wrap.classList.toggle('is-locked', btn.classList.contains('is-locked'));
      }
      syncLock();

      if (btn._resLinkBound) return;
      btn._resLinkBound = true;

      btn.addEventListener('click', () => {
        btn.classList.toggle('is-locked');
        syncLock();
        if (btn.classList.contains('is-locked')) {
          updateRatio();
        }
      });

      w.addEventListener('input', () => {
        if (btn.classList.contains('is-locked')) {
          const wv = parseFloat(w.value);
          if (!isNaN(wv) && wv > 0 && editorResLocks[type] > 0) {
            h.value = Math.max(1, Math.round(wv / editorResLocks[type]));
          }
        }
      });

      h.addEventListener('input', () => {
        if (btn.classList.contains('is-locked')) {
          const hv = parseFloat(h.value);
          if (!isNaN(hv) && hv > 0 && editorResLocks[type] > 0) {
            w.value = Math.max(1, Math.round(hv * editorResLocks[type]));
          }
        }
      });
    }
    window.setupEditorResLink = setupEditorResLink;

    function initEditorResLinks() {
      setupEditorResLink('btn-link-res', 'custom-res-w', 'custom-res-h', 'new');
      setupEditorResLink('settings-btn-link-res', 'settings-custom-res-w', 'settings-custom-res-h', 'settings');
    }
    window.initEditorResLinks = initEditorResLinks;
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initEditorResLinks);
    } else {
      initEditorResLinks();
    }

    // --- Unified Cross-Module Shared Mutable State Initialization ---
    // All 11 editor modules share live mutable bindings via window getters and setters.
    let _currentProjectState = {
      id: '',
      name: 'New_Project',
      aspectRatio: '16:9',
      resolution: '1080p',
      fps: 60,
      bgColor: 'transparent',
      defaultDuration: 5,
      threeDEngine: 'classic',
      ambientOcclusion: 'disabled',
      shadowQuality: 'disabled',
      enableReflection: false,
      environmentMediaId: null,
      environmentName: '',
      beatmarks: []
    };
    let _compositionStack = [];
    let _currentActivePrecomp = null;
    let _isSelectorMode = false;
    let _selectedLayerIds = new Set();
    let _selectedLayerId = null;
    let _isPlaying = false;
    let _panX = 0;
    let _pixelsPerSecond = 80;
    let _currentDrawerSubview = 'main';
    let _currentRotateAxis = 'z';
    let _lastContextClickSec = null;
    let _lastGeneratedDuration = -1;
    let _layerMediaCache = (typeof window !== 'undefined' && window.layerMediaCache) || new Map();
    let _projectDirty = false;
    let _lastSaveTime = 0;

    try {
      Object.defineProperty(window, 'currentProjectState', {
        get() { return _currentProjectState; },
        set(v) { if (v && typeof v === 'object') _currentProjectState = v; },
        configurable: true
      });
      Object.defineProperty(window, 'beatmarks', {
        get() { return (_currentProjectState && Array.isArray(_currentProjectState.beatmarks)) ? _currentProjectState.beatmarks : []; },
        set(v) { if (_currentProjectState && Array.isArray(v)) _currentProjectState.beatmarks = v; },
        configurable: true
      });
      Object.defineProperty(window, 'compositionStack', {
        get() { return _compositionStack; },
        set(v) { if (Array.isArray(v)) _compositionStack = v; },
        configurable: true
      });
      Object.defineProperty(window, 'currentActivePrecomp', {
        get() { return _currentActivePrecomp; },
        set(v) { _currentActivePrecomp = v || null; },
        configurable: true
      });
      Object.defineProperty(window, 'isSelectorMode', {
        get() { return _isSelectorMode; },
        set(v) { _isSelectorMode = Boolean(v); },
        configurable: true
      });
      Object.defineProperty(window, 'selectedLayerIds', {
        get() { return _selectedLayerIds; },
        set(v) {
          if (v instanceof Set) _selectedLayerIds = v;
          else if (Array.isArray(v)) _selectedLayerIds = new Set(v);
          else if (!v) _selectedLayerIds.clear();
        },
        configurable: true
      });
      Object.defineProperty(window, 'selectedLayerId', {
        get() { return _selectedLayerId; },
        set(v) { _selectedLayerId = v || null; },
        configurable: true
      });
      Object.defineProperty(window, 'isPlaying', {
        get() { return _isPlaying; },
        set(v) {
          _isPlaying = Boolean(v);
          window.isTimelinePlaying = _isPlaying;
        },
        configurable: true
      });
      Object.defineProperty(window, 'panX', {
        get() {
          if (window.timelinePanX !== undefined && window.timelinePanX !== _panX) {
            _panX = window.timelinePanX;
          }
          return _panX;
        },
        set(v) {
          _panX = Number(v) || 0;
          window.timelinePanX = _panX;
        },
        configurable: true
      });
      Object.defineProperty(window, 'pixelsPerSecond', {
        get() {
          if (window.currentPixelsPerSecond !== undefined && window.currentPixelsPerSecond !== _pixelsPerSecond) {
            _pixelsPerSecond = window.currentPixelsPerSecond;
          }
          return _pixelsPerSecond;
        },
        set(v) {
          _pixelsPerSecond = Number(v) || 80;
          window.currentPixelsPerSecond = _pixelsPerSecond;
        },
        configurable: true
      });
      Object.defineProperty(window, 'currentDrawerSubview', {
        get() { return _currentDrawerSubview; },
        set(v) { _currentDrawerSubview = String(v || 'main'); },
        configurable: true
      });
      Object.defineProperty(window, 'currentRotateAxis', {
        get() { return _currentRotateAxis; },
        set(v) { _currentRotateAxis = String(v || 'z'); },
        configurable: true
      });
      Object.defineProperty(window, 'lastContextClickSec', {
        get() { return _lastContextClickSec; },
        set(v) { _lastContextClickSec = (v !== null && v !== undefined) ? Number(v) : null; },
        configurable: true
      });
      Object.defineProperty(window, 'lastGeneratedDuration', {
        get() { return _lastGeneratedDuration; },
        set(v) { _lastGeneratedDuration = Number(v); },
        configurable: true
      });
      Object.defineProperty(window, 'layerMediaCache', {
        get() { return _layerMediaCache; },
        set(v) { if (v instanceof Map) _layerMediaCache = v; },
        configurable: true
      });
      Object.defineProperty(window, 'resMap', {
        get() { return _resMap; },
        set(v) { if (v && typeof v === 'object') _resMap = v; },
        configurable: true
      });
    } catch (_) {}

    window.selectedLayerIds = _selectedLayerIds;
    window.selectedLayerId = _selectedLayerId;
    window.layerMediaCache = _layerMediaCache;
    window.compositionStack = _compositionStack;
    window.currentActivePrecomp = _currentActivePrecomp;
    window.isSelectorMode = _isSelectorMode;
    window.timelinePanX = _panX;
    window.currentPixelsPerSecond = _pixelsPerSecond;
    window.currentDrawerSubview = _currentDrawerSubview;
    window.currentRotateAxis = _currentRotateAxis;
    window.lastGeneratedDuration = _lastGeneratedDuration;
    window.lastContextClickSec = _lastContextClickSec;


    // Hierarchical Layer & Precompose Lookup Utilities
    function findLayerById(id, rootLayers = null) {
      if (!id) return null;
      const layers = rootLayers || (currentProjectState && currentProjectState.layers) || [];
      for (let i = 0; i < layers.length; i++) {
        const l = layers[i];
        if (l && (l.id === id || String(l.id) === String(id))) return l;
        if (l && l.type === 'precomp' && Array.isArray(l.layers)) {
          const child = findLayerById(id, l.layers);
          if (child) {
            if (!child._parentPrecomp) {
              Object.defineProperty(child, '_parentPrecomp', { value: l, enumerable: false, configurable: true, writable: true });
            }
            if (!child._parentPrecompId) child._parentPrecompId = l.id;
            return child;
          }
        }
      }
      return null;
    }
    window.findLayerById = findLayerById;
    window.getLayerById = findLayerById;

    function findLayerParentPrecomp(id, rootLayers = null) {
      if (!id) return null;
      const layers = rootLayers || (currentProjectState && currentProjectState.layers) || [];
      for (let i = 0; i < layers.length; i++) {
        const l = layers[i];
        if (l && l.type === 'precomp' && Array.isArray(l.layers)) {
          if (l.layers.some(child => child && (child.id === id || String(child.id) === String(id)))) {
            return l;
          }
          const deep = findLayerParentPrecomp(id, l.layers);
          if (deep) return deep;
        }
      }
      return null;
    }
    window.findLayerParentPrecomp = findLayerParentPrecomp;

    function attachRecursiveFind(arr) {
      if (!Array.isArray(arr)) return;
      if (!arr._hasRecursiveFind) {
        Object.defineProperty(arr, '_hasRecursiveFind', { value: true, enumerable: false, configurable: true });
        const origFind = Array.prototype.find;
        Object.defineProperty(arr, 'find', {
          enumerable: false,
          configurable: true,
          writable: true,
          value: function recursiveLayerFind(predicate, thisArg) {
            const res = origFind.call(this, predicate, thisArg);
            if (res !== undefined) return res;
            const visited = new Set([this]);
            const searchNested = (list) => {
              for (let i = 0; i < list.length; i++) {
                const l = list[i];
                if (l && l.type === 'precomp' && Array.isArray(l.layers) && !visited.has(l.layers)) {
                  visited.add(l.layers);
                  const direct = origFind.call(l.layers, predicate, thisArg);
                  if (direct !== undefined) {
                    if (direct && typeof direct === 'object') {
                      if (!direct._parentPrecomp) {
                        Object.defineProperty(direct, '_parentPrecomp', { value: l, enumerable: false, configurable: true, writable: true });
                      }
                      if (!direct._parentPrecompId) direct._parentPrecompId = l.id;
                    }
                    return direct;
                  }
                  const deep = searchNested(l.layers);
                  if (deep !== undefined) return deep;
                }
              }
              return undefined;
            };
            return searchNested(this);
          }
        });
      }
    }
    window.attachRecursiveFind = attachRecursiveFind;

    let _currentLayers = [];
    Object.defineProperty(currentProjectState, 'layers', {
      configurable: true,
      enumerable: true,
      get() { return _currentLayers; },
      set(val) {
        _currentLayers = Array.isArray(val) ? val : [];
        attachRecursiveFind(_currentLayers);
      }
    });
    currentProjectState.layers = [];
    window.currentProjectState = currentProjectState;

    try {
      const isEditorPage = !window.location.pathname.includes('desktop.html') && !window.location.pathname.includes('/desktop');
      const ua = navigator.userAgent || '';
      const isMobileDevice = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|SM-G/i.test(ua) ||
        (window.matchMedia && window.matchMedia('(pointer: coarse) and (max-width: 900px)').matches) ||
        window.innerWidth < 900;
      if (isEditorPage && isMobileDevice) {
        localStorage.setItem('oft_preferred_view', 'mobile');
      }
    } catch (_) {}




    // Composition Hierarchy Stack, Active Precomp & Multi-Selector Mode already initialized at top


    // Active Composition State Resolver (Precomp when inside one, otherwise Main Project)
    function getActiveCompState() {
      return (typeof currentActivePrecomp !== 'undefined' && currentActivePrecomp)
        ? currentActivePrecomp
        : ((typeof currentProjectState !== 'undefined' && currentProjectState) ? currentProjectState : null);
    }
    window.getActiveCompState = getActiveCompState;

    // Global Unified Project / Active Comp FPS Resolver
    function getProjectFps() {
      if (typeof currentActivePrecomp !== 'undefined' && currentActivePrecomp && currentActivePrecomp.fps) {
        const pVal = parseInt(currentActivePrecomp.fps, 10);
        if (!isNaN(pVal) && pVal > 0) {
          if (window.currentTimelineFps !== pVal) {
            window.currentTimelineFps = pVal;
          }
          return pVal;
        }
      }
      if (typeof currentProjectState !== 'undefined' && currentProjectState && currentProjectState.fps) {
        const val = parseInt(currentProjectState.fps, 10);
        if (!isNaN(val) && val > 0) {
          if (window.currentTimelineFps !== val) {
            window.currentTimelineFps = val;
          }
          return val;
        }
      }
      if (typeof window.currentTimelineFps === 'number' && window.currentTimelineFps > 0) {
        return window.currentTimelineFps;
      }
      const fpsDropdown = document.getElementById('dropdown-fps');
      if (fpsDropdown && fpsDropdown.dataset && fpsDropdown.dataset.value) {
        const val = parseInt(fpsDropdown.dataset.value, 10);
        if (!isNaN(val) && val > 0) return val;
      }
      try {
        const params = new URLSearchParams(window.location.search);
        const fpsParam = params.get('fps');
        if (fpsParam) {
          const val = parseInt(fpsParam, 10);
          if (!isNaN(val) && val > 0) return val;
        }
      } catch (_) {}
      return 60;
    }
    window.getProjectFps = getProjectFps;

    // Global Playback State Helper
    function isAnyPlaybackActive() {
      return !!(
        window.isTimelinePlaying ||
        (typeof window.isPlaying !== 'undefined' && window.isPlaying) ||
        (window.FishTemplateEditor && window.FishTemplateEditor.isPlaying)
      );
    }
    window.isAnyPlaybackActive = isAnyPlaybackActive;

    // Universal Root Function Delegates (prevents lexical closure ReferenceErrors & circular self-calls)
    function renderTimelineLayers(...args) {
      if (typeof window.renderTimelineLayers === 'function' && window.renderTimelineLayers !== renderTimelineLayers) {
        return window.renderTimelineLayers.apply(this, args);
      }
    }
    function selectTimelineLayer(...args) {
      if (typeof window.selectTimelineLayer === 'function' && window.selectTimelineLayer !== selectTimelineLayer) {
        return window.selectTimelineLayer.apply(this, args);
      }
    }
    function deselectTimelineLayer(...args) {
      if (typeof window.deselectTimelineLayer === 'function' && window.deselectTimelineLayer !== deselectTimelineLayer) {
        return window.deselectTimelineLayer.apply(this, args);
      }
    }
    function centerSelectedTimelineLayer(...args) {
      if (typeof window.centerSelectedTimelineLayer === 'function' && window.centerSelectedTimelineLayer !== centerSelectedTimelineLayer) {
        return window.centerSelectedTimelineLayer.apply(this, args);
      }
    }
    function updateEditorHeaderMode(...args) {
      if (typeof window.updateEditorHeaderMode === 'function' && window.updateEditorHeaderMode !== updateEditorHeaderMode) {
        return window.updateEditorHeaderMode.apply(this, args);
      }
    }
    function updatePlayButtonUI(...args) {
      if (typeof window.updatePlayButtonUI === 'function' && window.updatePlayButtonUI !== updatePlayButtonUI) {
        return window.updatePlayButtonUI.apply(this, args);
      }
    }
    function updateGraphEditorUI(...args) {
      if (typeof window.updateGraphEditorUI === 'function' && window.updateGraphEditorUI !== updateGraphEditorUI) {
        return window.updateGraphEditorUI.apply(this, args);
      }
    }
    function syncLayerKeyframeMarkersInPlace(...args) {
      if (typeof window.syncLayerKeyframeMarkersInPlace === 'function' && window.syncLayerKeyframeMarkersInPlace !== syncLayerKeyframeMarkersInPlace) {
        return window.syncLayerKeyframeMarkersInPlace.apply(this, args);
      }
    }
    function syncBeatmarkDrawerUI(...args) {
      if (typeof window.syncBeatmarkDrawerUI === 'function' && window.syncBeatmarkDrawerUI !== syncBeatmarkDrawerUI) {
        return window.syncBeatmarkDrawerUI.apply(this, args);
      }
    }
    function navigateBeatmark(...args) {
      if (typeof window.navigateBeatmark === 'function' && window.navigateBeatmark !== navigateBeatmark) {
        return window.navigateBeatmark.apply(this, args);
      }
    }
    function renderAudioClipWaveform(...args) {
      if (typeof window.renderAudioClipWaveform === 'function' && window.renderAudioClipWaveform !== renderAudioClipWaveform) {
        return window.renderAudioClipWaveform.apply(this, args);
      }
    }
    function updateVolumeAndSpeedBtnState(...args) {
      if (typeof window.updateVolumeAndSpeedBtnState === 'function' && window.updateVolumeAndSpeedBtnState !== updateVolumeAndSpeedBtnState) {
        return window.updateVolumeAndSpeedBtnState.apply(this, args);
      }
    }
    function enterPrecompose(...args) {
      if (typeof window.enterPrecompose === 'function' && window.enterPrecompose !== enterPrecompose) {
        return window.enterPrecompose.apply(this, args);
      }
    }
    function exitPrecompose(...args) {
      if (typeof window.exitPrecompose === 'function' && window.exitPrecompose !== exitPrecompose) {
        return window.exitPrecompose.apply(this, args);
      }
    }
    function toggleBeatmarkAtCurrentTime(...args) {
      if (typeof window.toggleBeatmarkAtCurrentTime === 'function' && window.toggleBeatmarkAtCurrentTime !== toggleBeatmarkAtCurrentTime) {
        return window.toggleBeatmarkAtCurrentTime.apply(this, args);
      }
    }
    function seekTimelineToTime(...args) {
      if (typeof window.seekTimelineToTime === 'function' && window.seekTimelineToTime !== seekTimelineToTime) {
        return window.seekTimelineToTime.apply(this, args);
      }
    }
    function updateGraphPlayheadLine(...args) {
      if (typeof window.updateGraphPlayheadLine === 'function' && window.updateGraphPlayheadLine !== updateGraphPlayheadLine) {
        return window.updateGraphPlayheadLine.apply(this, args);
      }
    }
    function updateBeatmarkPlayheadNeedle(...args) {
      if (typeof window.updateBeatmarkPlayheadNeedle === 'function' && window.updateBeatmarkPlayheadNeedle !== updateBeatmarkPlayheadNeedle) {
        return window.updateBeatmarkPlayheadNeedle.apply(this, args);
      }
    }
    function pausePlayback(...args) {
      if (typeof window.pausePlayback === 'function' && window.pausePlayback !== pausePlayback) {
        return window.pausePlayback.apply(this, args);
      }
    }
    function formatTransformNumber(val) {
      if (typeof window.formatTransformNumber === 'function' && window.formatTransformNumber !== formatTransformNumber) {
        return window.formatTransformNumber(val);
      }
      if (val === null || val === undefined || isNaN(val)) return '0';
      const n = Number(val);
      if (Math.abs(n - Math.round(n)) < 0.01) return Math.round(n).toString();
      return n.toFixed(1);
    }
    window.formatTransformNumber = formatTransformNumber;
    function findSnapTarget(val, targets, threshold) {
      if (typeof window.findSnapTarget === 'function' && window.findSnapTarget !== findSnapTarget) {
        return window.findSnapTarget(val, targets, threshold);
      }
      if (!targets || !targets.length) return null;
      let closest = null;
      let minDiff = threshold;
      for (let i = 0; i < targets.length; i++) {
        const diff = Math.abs(val - targets[i]);
        if (diff < minDiff) {
          minDiff = diff;
          closest = targets[i];
        }
      }
      return closest;
    }
    window.findSnapTarget = findSnapTarget;
    function renderMediaGrid(...args) {
      if (typeof window.renderMediaGrid === 'function' && window.renderMediaGrid !== renderMediaGrid) {
        return window.renderMediaGrid.apply(this, args);
      }
    }
    function decodeAudioFromBlob(...args) {
      if (typeof window.decodeAudioFromBlob === 'function' && window.decodeAudioFromBlob !== decodeAudioFromBlob) {
        return window.decodeAudioFromBlob.apply(this, args);
      }
    }
    function audioBufferToMp3(...args) {
      if (typeof window.audioBufferToMp3 === 'function' && window.audioBufferToMp3 !== audioBufferToMp3) {
        return window.audioBufferToMp3.apply(this, args);
      }
    }
    

    // 100% Functional Undo / Redo Manager
    const UndoRedoManager = {
      stack: [],
      index: -1,
      maxSteps: 30,
      isApplying: false,
      _eventsBound: false,

      init(maxSteps = 30) {
        this.maxSteps = maxSteps;
        this.updateUI();
        this.bindEvents();
      },

      setMaxSteps(steps) {
        this.maxSteps = Math.max(5, parseInt(steps, 10) || 30);
        while (this.stack.length > this.maxSteps + 1) {
          this.stack.shift();
          this.index = Math.max(0, this.index - 1);
        }
        this.updateUI();
      },

      _isSkippedCloneKey(k) {
        return typeof k === 'string' && k.startsWith('_') &&
          k !== '_userResized' && k !== '_userTrimmed' &&
          k !== '_defaultEasing' && k !== '_defaultEasingConfig';
      },

      _isRuntimeObject(v) {
        if (!v || typeof v !== 'object') return false;
        if (typeof Element !== 'undefined' && v instanceof Element) return true;
        if (typeof Node !== 'undefined' && v instanceof Node) return true;
        if (typeof Window !== 'undefined' && v instanceof Window) return true;
        if (typeof OffscreenCanvas !== 'undefined' && v instanceof OffscreenCanvas) return true;
        if (typeof CanvasRenderingContext2D !== 'undefined' && v instanceof CanvasRenderingContext2D) return true;
        if (typeof WebGLRenderingContext !== 'undefined' && v instanceof WebGLRenderingContext) return true;
        if (typeof WebGL2RenderingContext !== 'undefined' && v instanceof WebGL2RenderingContext) return true;
        if (typeof ImageBitmap !== 'undefined' && v instanceof ImageBitmap) return true;
        if (typeof VideoFrame !== 'undefined' && v instanceof VideoFrame) return true;
        if (typeof AudioContext !== 'undefined' && v instanceof AudioContext) return true;
        if (typeof MediaStream !== 'undefined' && v instanceof MediaStream) return true;
        if (typeof Event !== 'undefined' && v instanceof Event) return true;
        return false;
      },

      _safeClone(obj) {
        if (!obj) return obj;
        try {
          const self = this;
          const ancestors = [];
          const serialized = JSON.stringify(obj, function(k, v) {
            if (self._isSkippedCloneKey(k)) return undefined;
            if (typeof v === 'function' || typeof v === 'symbol') return undefined;
            if (typeof v === 'bigint') return Number(v);
            if (v !== null && typeof v === 'object') {
              if (self._isRuntimeObject(v)) return undefined;
              while (ancestors.length > 0 && ancestors[ancestors.length - 1] !== this) {
                ancestors.pop();
              }
              if (ancestors.indexOf(v) !== -1) return undefined;
              ancestors.push(v);
            }
            return v;
          });
          if (serialized === undefined) {
            return Array.isArray(obj) ? (obj.length > 0 ? null : []) : {};
          }
          return JSON.parse(serialized);
        } catch (e) {
          console.warn('[UndoRedo] Clone failed:', e);
          if (Array.isArray(obj) && obj.length > 0) {
            return null;
          }
          return Array.isArray(obj) ? [] : {};
        }
      },

      // Zero-allocation dual 32-bit FNV-1a streaming hasher for fast Undo/Redo fingerprinting & structural sharing
      _hashMixStr(st, str) {
        let h1 = st.h1;
        let h2 = st.h2;
        const s = String(str);
        for (let i = 0; i < s.length; i++) {
          const c = s.charCodeAt(i);
          h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
          h2 = Math.imul(h2 ^ ((c << 1) | 1), 0x85ebca6b) >>> 0;
        }
        st.h1 = h1;
        st.h2 = h2;
      },

      _hashMixNum(st, num) {
        const n = Number(num);
        const bits = Number.isFinite(n) ? Math.round(n * 10000) : 0x7fffffff;
        st.h1 = Math.imul(st.h1 ^ (bits & 0xffffffff), 0x01000193) >>> 0;
        st.h2 = Math.imul(st.h2 ^ (((bits / 4294967296) | 0) ^ 0x9e3779b9), 0x85ebca6b) >>> 0;
      },

      _hashAny(st, val, depth = 0) {
        if (depth > 8 || val === undefined || typeof val === 'function') {
          this._hashMixNum(st, 0);
          return;
        }
        if (val === null) {
          this._hashMixNum(st, 1);
          return;
        }
        const t = typeof val;
        if (t === 'number') {
          this._hashMixNum(st, val);
          return;
        }
        if (t === 'boolean') {
          this._hashMixNum(st, val ? 3 : 2);
          return;
        }
        if (t === 'string') {
          this._hashMixStr(st, val);
          return;
        }
        if (Array.isArray(val)) {
          this._hashMixNum(st, val.length + 17);
          for (let i = 0; i < val.length; i++) {
            this._hashAny(st, val[i], depth + 1);
          }
          return;
        }
        if (t === 'object') {
          if (this._isRuntimeObject(val)) {
            return;
          }
          const keys = Object.keys(val);
          this._hashMixNum(st, keys.length + 31);
          for (let i = 0; i < keys.length; i++) {
            const k = keys[i];
            if (this._isSkippedCloneKey(k)) continue;
            this._hashMixStr(st, k);
            this._hashAny(st, val[k], depth + 1);
          }
        }
      },

      _computeLayerSignature(l) {
        if (!l || typeof l !== 'object') return '0:0';
        const st = { h1: 0x811c9dc5, h2: 0x27d4eb2d };
        this._hashMixStr(st, l.id || '');
        this._hashMixStr(st, l.name || '');
        this._hashMixStr(st, l.type || '');
        this._hashMixNum(st, l.startSec);
        this._hashMixNum(st, l.durationSec);
        this._hashMixNum(st, l.sourceOffsetSec || 0);
        this._hashMixNum(st, l.speed !== undefined ? l.speed : 1);
        this._hashMixStr(st, l.speedMode || '');
        this._hashMixNum(st, l.posX);
        this._hashMixNum(st, l.posY);
        this._hashMixNum(st, l.posZ || 0);
        this._hashMixNum(st, l.anchorX || 0);
        this._hashMixNum(st, l.anchorY || 0);
        this._hashMixNum(st, l.scaleW);
        this._hashMixNum(st, l.scaleH);
        this._hashMixNum(st, l.scaleZ || 0);
        this._hashMixNum(st, l.transformScaleZ || 1);
        this._hashMixNum(st, l.rotation);
        this._hashMixNum(st, l.rotX || 0);
        this._hashMixNum(st, l.rotY || 0);
        this._hashMixNum(st, l.rotZ || 0);
        this._hashMixNum(st, l.skewX || l.skew || 0);
        this._hashMixNum(st, l.skewY || 0);
        this._hashMixNum(st, l.opacity);
        this._hashMixNum(st, l.volume !== undefined ? l.volume : 1);
        this._hashMixNum(st, (l.hidden ? 1 : 0) | (l.locked ? 2 : 0) | (l.isMuted ? 4 : 0) | (l.is3D ? 8 : 0) | (l.motionBlur ? 16 : 0) | (l.collapseTransformations ? 32 : 0) | (l.scaleLinked !== false ? 64 : 0));
        this._hashMixStr(st, l.blendMode || '');
        this._hashMixStr(st, l.parentId || '');
        this._hashMixStr(st, l.text || '');
        this._hashMixStr(st, l.fillColor || l.color || '');
        this._hashMixStr(st, l.mediaId || '');
        this._hashMixStr(st, l.fillMediaId || '');
        this._hashMixNum(st, l.roundness || 0);
        if (l.keyframes) this._hashAny(st, l.keyframes, 1);
        if (l.effects) this._hashAny(st, l.effects, 1);
        if (l.audioEffects) this._hashAny(st, l.audioEffects, 1);
        if (l.expressions) this._hashAny(st, l.expressions, 1);
        if (l.shapeProps) this._hashAny(st, l.shapeProps, 1);
        if (l.textProps) this._hashAny(st, l.textProps, 1);
        if (l.defaultEasing || l._defaultEasing) this._hashAny(st, l.defaultEasing || l._defaultEasing, 1);
        if (l.defaultEasingConfig || l._defaultEasingConfig) this._hashAny(st, l.defaultEasingConfig || l._defaultEasingConfig, 1);
        if (l.groupType) this._hashMixStr(st, l.groupType);
        if (Array.isArray(l.layers)) {
          this._hashMixNum(st, l.layers.length + 97);
          for (let i = 0; i < l.layers.length; i++) {
            this._hashMixStr(st, this._computeLayerSignature(l.layers[i]));
          }
        }
        return st.h1.toString(36) + ':' + st.h2.toString(36);
      },

      _cloneLayersForSnapshot(layers, visited = new Set(), prevLayerMap = null) {
        if (!layers || !layers.length) return [];
        const prevSnapshot = (!prevLayerMap && this.index >= 0 && this.index < this.stack.length) ? this.stack[this.index] : null;
        if (!prevLayerMap && prevSnapshot && prevSnapshot._layerById instanceof Map) {
          prevLayerMap = prevSnapshot._layerById;
        }
        return layers.map(l => {
          if (!l || visited.has(l) || (l.id && visited.has(l.id))) return null;
          if (l.id) visited.add(l.id);
          visited.add(l);

          const sig = this._computeLayerSignature(l);
          // Structural sharing: reuse immutable snapshot clone if this exact layer has not changed since previous snapshot
          if (prevLayerMap && l.id && prevLayerMap.has(l.id)) {
            const prevClone = prevLayerMap.get(l.id);
            if (prevClone && prevClone._undoSig === sig) {
              return prevClone;
            }
          }

          const c = {};
          for (const k in l) {
            if (this._isSkippedCloneKey(k)) continue;
            if (typeof l[k] === 'function' || this._isRuntimeObject(l[k])) continue;
            c[k] = l[k];
          }
          if (l.keyframes) c.keyframes = this._safeClone(l.keyframes);
          if (l.expressions) c.expressions = this._safeClone(l.expressions);
          if (l.defaultEasing) c.defaultEasing = this._safeClone(l.defaultEasing);
          if (l._defaultEasing) c._defaultEasing = this._safeClone(l._defaultEasing);
          if (l.defaultEasingConfig) c.defaultEasingConfig = this._safeClone(l.defaultEasingConfig);
          if (l._defaultEasingConfig) c._defaultEasingConfig = this._safeClone(l._defaultEasingConfig);
          if (l.effects) c.effects = this._safeClone(l.effects) || [];
          if (l.audioEffects) c.audioEffects = this._safeClone(l.audioEffects) || [];
          if (l.shapeProps) c.shapeProps = this._safeClone(l.shapeProps);
          if (l.textProps) c.textProps = this._safeClone(l.textProps);
          if (l.parentBind) c.parentBind = this._safeClone(l.parentBind);
          if (Array.isArray(l.layers)) {
            const nestedPrevMap = (prevLayerMap && l.id && prevLayerMap.has(l.id) && prevLayerMap.get(l.id)._childById)
              ? prevLayerMap.get(l.id)._childById
              : null;
            c.layers = this._cloneLayersForSnapshot(l.layers, visited, nestedPrevMap);
            const childMap = new Map();
            for (let ci = 0; ci < c.layers.length; ci++) {
              if (c.layers[ci] && c.layers[ci].id) childMap.set(c.layers[ci].id, c.layers[ci]);
            }
            Object.defineProperty(c, '_childById', { value: childMap, enumerable: false, configurable: true });
          }
          Object.defineProperty(c, '_undoSig', { value: sig, enumerable: false, configurable: true });
          return c;
        }).filter(Boolean);
      },

      _computeFingerprint(layers, beatmarks, markerNames = {}) {
        try {
          const st = { h1: 0x811c9dc5, h2: 0x27d4eb2d };
          const list = Array.isArray(layers) ? layers : [];
          this._hashMixNum(st, list.length);
          for (let i = 0; i < list.length; i++) {
            const l = list[i];
            if (!l || typeof l !== 'object') continue;
            this._hashMixStr(st, this._computeLayerSignature(l));
          }
          const bList = Array.isArray(beatmarks) ? beatmarks : [];
          this._hashMixNum(st, bList.length);
          for (let b = 0; b < bList.length; b++) {
            this._hashMixNum(st, bList[b]);
          }
          if (markerNames && typeof markerNames === 'object') {
            this._hashAny(st, markerNames, 1);
          }
          return st.h1.toString(36) + ':' + st.h2.toString(36);
        } catch (e) {
          console.warn('[UndoRedo] Fingerprint error:', e);
          return Date.now().toString();
        }
      },

      _collectPrecompMediaMap(layers, map = new Map(), visited = new Set()) {
        if (!Array.isArray(layers)) return map;
        for (let i = 0; i < layers.length; i++) {
          const l = layers[i];
          if (!l || typeof l !== 'object' || visited.has(l)) continue;
          visited.add(l);
          if (l.type === 'precomp' && l.mediaId && !map.has(l.mediaId)) {
            const projDims = (typeof window.getProjectDimensions === 'function')
              ? window.getProjectDimensions(currentProjectState.resolution || '1080p', currentProjectState.aspectRatio || '16:9')
              : null;
            map.set(l.mediaId, {
              id: l.mediaId,
              projectId: currentProjectState.id,
              name: l.name || 'Pre-comp',
              type: 'precomp',
              groupType: l.groupType || 'normal',
              precompId: l.id,
              duration: l.durationSec || 4,
              width: l.mediaWidth || l.scaleW || (projDims ? projDims[0] : undefined),
              height: l.mediaHeight || l.scaleH || (projDims ? projDims[1] : undefined),
              layers: this._safeClone(Array.isArray(l.layers) ? l.layers : []) || []
            });
          }
          if (Array.isArray(l.layers)) {
            this._collectPrecompMediaMap(l.layers, map, visited);
          }
        }
        return map;
      },

      async _syncPrecompMediaPool(prevLayers, nextLayers) {
        if (!window.FishDatabase || !currentProjectState.id) return;
        const prevMap = this._collectPrecompMediaMap(prevLayers);
        const nextMap = this._collectPrecompMediaMap(nextLayers);
        let changed = false;

        // Delete precomp media assets that no longer exist after Undo/Redo
        if (typeof window.FishDatabase.deleteMedia === 'function') {
          for (const mediaId of prevMap.keys()) {
            if (!nextMap.has(mediaId)) {
              try {
                await window.FishDatabase.deleteMedia(mediaId);
                changed = true;
              } catch (_) {}
            }
          }
        }

        // Restore precomp media assets that reappeared after Undo/Redo
        if (typeof window.FishDatabase.saveMedia === 'function') {
          for (const [mediaId, item] of nextMap.entries()) {
            if (!prevMap.has(mediaId)) {
              try {
                await window.FishDatabase.saveMedia(item);
                changed = true;
              } catch (_) {}
            }
          }
        }

        if (changed && typeof window.refreshProjectMediaGrid === 'function') {
          try { window.refreshProjectMediaGrid(); } catch (_) {}
        }
      },

      recordSnapshot() {
        try {
          if (this.isApplying) return;
          const beatmarksCopy = Array.isArray(currentProjectState.beatmarks) ? [...currentProjectState.beatmarks] : [];
          const markerNamesCopy = (currentProjectState.markerNames && typeof currentProjectState.markerNames === 'object') ? { ...currentProjectState.markerNames } : {};
          const compScopeId = (window.currentActivePrecomp && window.currentActivePrecomp.id) ? window.currentActivePrecomp.id : 'root';
          const fingerprint = `${compScopeId}|` + this._computeFingerprint(currentProjectState.layers || [], beatmarksCopy, markerNamesCopy);

          // Avoid duplicate consecutive states
          if (this.index >= 0 && this.index < this.stack.length) {
            if (this.stack[this.index].fingerprint === fingerprint) {
              return;
            }
          }

          const layersCopy = this._cloneLayersForSnapshot(currentProjectState.layers || []);
          const layerById = new Map();
          for (let li = 0; li < layersCopy.length; li++) {
            if (layersCopy[li] && layersCopy[li].id) layerById.set(layersCopy[li].id, layersCopy[li]);
          }

          // Cut off redo branch
          this.stack = this.stack.slice(0, this.index + 1);

          const snapRecord = {
            layers: layersCopy,
            beatmarks: beatmarksCopy,
            markerNames: markerNamesCopy,
            compScopeId,
            fingerprint
          };
          Object.defineProperty(snapRecord, '_layerById', { value: layerById, enumerable: false, configurable: true });
          this.stack.push(snapRecord);

          // Enforce max undo limit (dropping oldest)
          if (this.stack.length > this.maxSteps + 1) {
            this.stack.shift();
          }
          this.index = this.stack.length - 1;
          this.updateUI();
        } catch (err) {
          console.warn('[UndoRedo] recordSnapshot failed:', err);
        }
      },

      canUndo() {
        return this.index > 0;
      },

      canRedo() {
        return this.index < this.stack.length - 1;
      },

      async undo() {
        if (!this.canUndo()) return;
        this.index--;
        await this.applySnapshot(this.stack[this.index]);
        this.updateUI();
      },

      async redo() {
        if (!this.canRedo()) return;
        this.index++;
        await this.applySnapshot(this.stack[this.index]);
        this.updateUI();
      },

      async applySnapshot(snapshot) {
        if (!snapshot) return;
        this.isApplying = true;
        try {
          const targetScope = snapshot.compScopeId || 'root';
          // If restoring a root snapshot while inside a precompose, exit back to root first
          if (targetScope === 'root' && window.currentActivePrecomp && typeof window.exitPrecompose === 'function') {
            let guard = 0;
            while (window.currentActivePrecomp && guard < 16) {
              window.exitPrecompose(true);
              guard++;
            }
          }

          const prevLayers = Array.isArray(currentProjectState.layers) ? currentProjectState.layers : [];
          const srcSnapshotLayers = Array.isArray(snapshot.layers) ? snapshot.layers : [];
          const clonedSnapshotLayers = this._safeClone(srcSnapshotLayers);
          if (srcSnapshotLayers.length > 0 && (!Array.isArray(clonedSnapshotLayers) || clonedSnapshotLayers.length === 0)) {
            console.error('[UndoRedo] Aborting applySnapshot: failed to clone non-empty layers array');
            if (typeof window.showToast === 'function') {
              window.showToast('Gagal memulihkan langkah Undo/Redo: data layer tidak valid.', 'error');
            }
            return;
          }
          currentProjectState.layers = Array.isArray(clonedSnapshotLayers) ? clonedSnapshotLayers : [];

          // Keep active precomp reference synced when undoing inside a precompose
          if (targetScope !== 'root' && window.currentActivePrecomp && window.currentActivePrecomp.id === targetScope) {
            window.currentActivePrecomp.layers = currentProjectState.layers;
            window.currentActivePrecomp._dirty = true;
            window.currentActivePrecomp._precompBufferCanvas = null;
          }

          // Sync precomp Media Pool entries (delete orphaned precomps on Undo, restore on Redo)
          await this._syncPrecompMediaPool(prevLayers, currentProjectState.layers);

          // Prune stale layer selection (e.g. deleted precomp ID after undoing Precompose)
          const validIds = new Set();
          (function collectIds(arr) {
            if (!Array.isArray(arr)) return;
            for (let i = 0; i < arr.length; i++) {
              const l = arr[i];
              if (l && l.id) validIds.add(l.id);
              if (l && Array.isArray(l.layers)) collectIds(l.layers);
            }
          })(currentProjectState.layers);

          if (window.selectedLayerIds && typeof window.selectedLayerIds.forEach === 'function') {
            Array.from(window.selectedLayerIds).forEach(id => {
              if (!validIds.has(id)) window.selectedLayerIds.delete(id);
            });
          }
          if (window.selectedLayerId && !validIds.has(window.selectedLayerId)) {
            window.selectedLayerId = null;
            if (typeof selectedLayerId !== 'undefined') selectedLayerId = null;
            if (typeof window.closeLayerDrawer === 'function') {
              try { window.closeLayerDrawer(); } catch (_) {}
            }
          }

          if (Array.isArray(snapshot.beatmarks)) {
            currentProjectState.beatmarks = [...snapshot.beatmarks];
          }
          if (snapshot.markerNames && typeof snapshot.markerNames === 'object') {
            currentProjectState.markerNames = { ...snapshot.markerNames };
          } else {
            currentProjectState.markerNames = {};
          }
          if (Array.isArray(window.selectedKeyframes) && window.selectedKeyframes.length > 0) {
            window.selectedKeyframes.forEach(item => {
              const freshLayer = (currentProjectState.layers || []).find(l => l.id === item.layerId);
              if (freshLayer) {
                item.layer = freshLayer;
                if (freshLayer.keyframes && Array.isArray(freshLayer.keyframes[item.prop])) {
                  const matchTime = (item.kf && item.kf.time !== undefined) ? item.kf.time : item.time;
                  const freshKf = freshLayer.keyframes[item.prop].find(k => Math.abs(k.time - matchTime) < 0.005);
                  if (freshKf) item.kf = freshKf;
                }
              }
            });
          }
          if (typeof window.renderTimelineBeatmarks === 'function') {
            window.renderTimelineBeatmarks();
          }
          if (typeof window.syncDesktopMarkerLabels === 'function') {
            window.syncDesktopMarkerLabels();
          }
          if (typeof window.renderTimelineLayers === 'function') {
            window.renderTimelineLayers();
          }
          if (typeof window.updateEditorHeaderMode === 'function') {
            window.updateEditorHeaderMode();
          }
          if (typeof window.updateTimelineDuration === 'function') {
            window.updateTimelineDuration(true);
          }
          if (typeof window.syncTransformControllerValues === 'function') {
            window.syncTransformControllerValues();
          }
          if (typeof window.updateTransformKeyframeBtnState === 'function') {
            window.updateTransformKeyframeBtnState();
          }
          if (typeof window.updateSpeedKeyframeBtnState === 'function') {
            window.updateSpeedKeyframeBtnState();
          }
          if (typeof window.syncSpeedControllerValues === 'function') {
            window.syncSpeedControllerValues();
          }
          if (typeof window.updateGraphEditorUI === 'function') {
            window.updateGraphEditorUI();
          }
          if (window.PreviewCacheManager) {
            window.PreviewCacheManager.clearAll();
          }
          if (typeof window.invalidateEffectivePropsCache === 'function') {
            window.invalidateEffectivePropsCache();
          }
          // Layers/effects are brand-new objects now: force the effects rack to rebuild so cards and
          // scrubbers stop referencing the pre-undo (orphaned) layer/effect objects.
          const fxRackList = document.getElementById('effects-rack-list');
          if (fxRackList) fxRackList.dataset.currentLayerId = '';
          if (typeof window.syncEffectsRackUI === 'function') {
            window.syncEffectsRackUI();
          }
          if (typeof redrawComposition === 'function') {
            redrawComposition('undo-redo');
          }
          await saveCurrentProjectLayers(true);
        } finally {
          this.isApplying = false;
        }
      },

      updateUI() {
        const undoBtn = document.getElementById('editor-btn-undo');
        const redoBtn = document.getElementById('editor-btn-redo');

        const canU = this.canUndo();
        const canR = this.canRedo();

        if (undoBtn) {
          undoBtn.disabled = !canU;
          undoBtn.classList.toggle('is-disabled', !canU);
        }
        if (redoBtn) {
          redoBtn.disabled = !canR;
          redoBtn.classList.toggle('is-disabled', !canR);
        }
      },

      bindEvents() {
        if (this._eventsBound) return;
        this._eventsBound = true;

        const undoBtn = document.getElementById('editor-btn-undo');
        if (undoBtn) {
          undoBtn.addEventListener('click', () => this.undo());
        }
        const redoBtn = document.getElementById('editor-btn-redo');
        if (redoBtn) {
          redoBtn.addEventListener('click', () => this.redo());
        }

        window.addEventListener('keydown', (e) => {
          if (e.target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || e.target.isContentEditable)) {
            return;
          }
          if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'z' || e.key === 'Z')) {
            e.preventDefault();
            this.undo();
          } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'z' || e.key === 'Z')) {
            e.preventDefault();
            this.redo();
          } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 's' || e.key === 'S') && window.OFTSNative) {
            e.preventDefault();
            var curProjId = window.currentProjectState && window.currentProjectState.id;
            if (curProjId && window.FishDatabase && typeof window.FishDatabase.exportProjectToOFTS === 'function') {
              var existingPath =
                window.OFTSNative.platform !== 'android' && typeof window.OFTSNative.getProjectPath === 'function'
                  ? window.OFTSNative.getProjectPath(curProjId)
                  : null;
              window.FishDatabase.exportProjectToOFTS(
                curProjId,
                existingPath ? { targetPath: existingPath } : undefined
              ).catch(function (saveErr) {
                console.warn('[OFTSNative] Ctrl+S save failed:', saveErr);
              });
            }
          }
        });
      }
    };
    window.UndoRedoManager = UndoRedoManager;

    // Interaction-session dedupe for preview cache invalidation.
    // During a drag (rotate dial, move pad, scrubbers...) pointermove fires 60-120x/s and every
    // handler calls invalidatePreviewCacheForLayer(). The cached RAM preview range only needs to be
    // purged ONCE per layer per drag (PreviewCacheManager never caches while interacting), plus a
    // final purge when the drag ends. Effective-props cache is still cleared on every call.
    const _interactionTouchedLayers = new Map();

    (function installTransformInteractionFlag() {
      try {
        const desc = Object.getOwnPropertyDescriptor(window, 'isTransformInteracting');
        if (desc && typeof desc.set === 'function') return;
        let flagValue = !!(desc && desc.value);
        Object.defineProperty(window, 'isTransformInteracting', {
          configurable: true,
          enumerable: true,
          get() { return flagValue; },
          set(v) {
            const next = !!v;
            const wasInteracting = flagValue;
            flagValue = next;
            if (wasInteracting && !next && _interactionTouchedLayers.size > 0) {
              const touched = Array.from(_interactionTouchedLayers.values());
              _interactionTouchedLayers.clear();
              touched.forEach(l => {
                try { invalidatePreviewCacheForLayer(l); } catch (_) {}
              });
            }
          }
        });
      } catch (_) {}
    })();

    // Fast selective preview cache invalidation for a specific layer's timeline range (or union with prior range)
    function invalidatePreviewCacheForLayer(layer, customStartSec = null, customEndSec = null) {
      if (!window.PreviewCacheManager) return;
      const pps = window.currentPixelsPerSecond || 80;
      const fps = (typeof getProjectFps === 'function') ? getProjectFps() : (parseInt(currentProjectState.fps, 10) || 60);

      // Drag fast path: range already purged this session and layer timing unchanged → skip heavy work
      if (window.isTransformInteracting && layer && layer.id !== undefined &&
          (customStartSec === null || customStartSec === undefined) &&
          (customEndSec === null || customEndSec === undefined)) {
        const curStartFast = layer.startSec !== undefined ? layer.startSec : ((layer.startPx || 0) / pps);
        const curDurFast = layer.durationSec !== undefined ? layer.durationSec : ((layer.widthPx || 400) / pps);
        const timingUnchanged = (layer._cachedStartSec === curStartFast && layer._cachedEndSec === curStartFast + curDurFast);
        if (_interactionTouchedLayers.has(layer.id) && timingUnchanged) {
          const parentPrecomp = layer._parentPrecomp || (typeof findLayerParentPrecomp === 'function' ? findLayerParentPrecomp(layer.id) : null);
          if (parentPrecomp) {
            parentPrecomp._dirty = true;
            if (parentPrecomp._precompBufferCanvas) parentPrecomp._precompBufferCanvas._lastRenderKey = null;
          }
          if (layer.type === 'text') {
            layer._textDirty = true;
            if (layer._textBufferCanvas) layer._textBufferCanvas._lastRenderKey = null;
          }
          if (layer.type === 'precomp' && layer._forceBakeInvalidation) {
            layer._forceBakeInvalidation = false;
            layer._dirty = true;
            if (layer._precompBufferCanvas) layer._precompBufferCanvas._lastRenderKey = null;
          }
          if (layer.type === 'shape') {
            layer._shapeDirty = true;
            layer._fillDirty = true;
            if (layer._shapeBufferCanvas) layer._shapeBufferCanvas._lastShapeKey = null;
            if (layer._fillBufferCanvas) layer._fillBufferCanvas._lastRenderKey = null;
          }
          if (typeof invalidateEffectivePropsCache === 'function') invalidateEffectivePropsCache();
          return;
        }
        _interactionTouchedLayers.set(layer.id, layer);
      }

      let minStart = Infinity;
      let maxEnd = -Infinity;

      if (customStartSec !== null && customStartSec !== undefined && customEndSec !== null && customEndSec !== undefined) {
        minStart = Math.min(customStartSec, customEndSec);
        maxEnd = Math.max(customStartSec, customEndSec);
      }

      if (layer) {
        if (layer.type === 'audio') return; // Audio produces no canvas pixels — never invalidate canvas RAM preview cache!
        const parentPrecomp = layer._parentPrecomp || (typeof findLayerParentPrecomp === 'function' ? findLayerParentPrecomp(layer.id) : null);
        if (parentPrecomp) {
          parentPrecomp._dirty = true;
          if (parentPrecomp._precompBufferCanvas) parentPrecomp._precompBufferCanvas._lastRenderKey = null;
        }
        if (layer.type === 'text') {
          layer._textDirty = true;
          if (layer._textBufferCanvas) layer._textBufferCanvas._lastRenderKey = null;
        }
        if (layer.type === 'precomp' && layer._forceBakeInvalidation) {
          layer._forceBakeInvalidation = false;
          layer._dirty = true;
          if (layer._precompBufferCanvas) layer._precompBufferCanvas._lastRenderKey = null;
        }
        if (layer.type === 'shape') {
          layer._shapeDirty = true;
          layer._fillDirty = true;
          if (layer._shapeBufferCanvas) layer._shapeBufferCanvas._lastShapeKey = null;
          if (layer._fillBufferCanvas) layer._fillBufferCanvas._lastRenderKey = null;
        }
        if (layer.type === 'text') {
          layer._textDirty = true;
          if (layer._textBufferCanvas) layer._textBufferCanvas._lastRenderKey = null;
        }
        const curStart = layer.startSec !== undefined ? layer.startSec : ((layer.startPx || 0) / pps);
        const curDur = layer.durationSec !== undefined ? layer.durationSec : ((layer.widthPx || 400) / pps);
        const curEnd = curStart + curDur;

        // Union with previously recorded cached span to guarantee trimmed-away or moved spans are purged
        const prevStart = (layer._cachedStartSec !== undefined) ? layer._cachedStartSec : curStart;
        const prevEnd = (layer._cachedEndSec !== undefined) ? layer._cachedEndSec : curEnd;

        minStart = Math.min(minStart, curStart, prevStart);
        maxEnd = Math.max(maxEnd, curEnd, prevEnd);

        layer._cachedStartSec = curStart;
        layer._cachedEndSec = curEnd;

        // If this layer has children (e.g. Null linked to camera or layers), include all descendants spans
        if (Array.isArray(currentProjectState.layers)) {
          const visitedDescendants = new Set([layer.id]);
          const findDescendants = (parentId) => {
            if (!parentId) return [];
            const list = [];
            currentProjectState.layers.forEach(l => {
              if (l && l.parentId === parentId && !visitedDescendants.has(l.id)) {
                visitedDescendants.add(l.id);
                list.push(l);
                list.push(...findDescendants(l.id));
              }
            });
            return list;
          };
          const descendants = findDescendants(layer.id);
          descendants.forEach(ch => {
            const chStart = ch.startSec !== undefined ? ch.startSec : ((ch.startPx || 0) / pps);
            const chDur = ch.durationSec !== undefined ? ch.durationSec : ((ch.widthPx || 400) / pps);
            minStart = Math.min(minStart, chStart);
            maxEnd = Math.max(maxEnd, chStart + chDur);
          });

          // Invalidate layers whose effects reference this layer (e.g. Fluid Fish firstLayer / destLayer)
          const lIdStr = String(layer.id);
          currentProjectState.layers.forEach(referencingLayer => {
            if (!referencingLayer || referencingLayer === layer) return;
            const hasRef = Array.isArray(referencingLayer.effects) && referencingLayer.effects.some(f => {
              if (!f || f.disabled) return false;
              return String(f.firstLayer || '') === lIdStr || String(f.destLayer || '') === lIdStr;
            });
            if (hasRef) {
              const refStart = referencingLayer.startSec !== undefined ? referencingLayer.startSec : ((referencingLayer.startPx || 0) / pps);
              const refDur = referencingLayer.durationSec !== undefined ? referencingLayer.durationSec : ((referencingLayer.widthPx || 400) / pps);
              minStart = Math.min(minStart, refStart);
              maxEnd = Math.max(maxEnd, refStart + refDur);
            }
          });
        }
      }

      if (isFinite(minStart) && isFinite(maxEnd) && minStart <= maxEnd) {
        window.PreviewCacheManager.invalidateRange(Math.max(0, minStart - 0.2), maxEnd + 0.2, fps);

        if (layer && layer.type === 'precomp') {
          const dur = layer.durationSec !== undefined ? layer.durationSec : ((layer.widthPx || 400) / pps);
          window.PreviewCacheManager.invalidateRange(0, dur + 0.2, fps, layer.id);
        }

        // If inside precompose, selectively invalidate affected range in parent pool and current precomp pool
        if (currentActivePrecomp) {
          window.PreviewCacheManager.invalidateRange(Math.max(0, minStart - 0.2), maxEnd + 0.2, fps, currentActivePrecomp.id);
          if (compositionStack && compositionStack.length > 0) {
            const parentCompId = compositionStack[compositionStack.length - 1].parentPrecomp?.id || 'root';
            const pStart = (currentActivePrecomp.startSec || 0) + minStart - (currentActivePrecomp.sourceOffsetSec || 0);
            const pEnd = (currentActivePrecomp.startSec || 0) + maxEnd - (currentActivePrecomp.sourceOffsetSec || 0);
            window.PreviewCacheManager.invalidateRange(Math.max(0, pStart - 0.2), pEnd + 0.2, fps, parentCompId);
            currentActivePrecomp._precompBufferCanvas = null;
          }
        }
      }
      if (typeof invalidateEffectivePropsCache === 'function') {
        invalidateEffectivePropsCache();
      }
    }
    window.invalidatePreviewCacheForLayer = invalidatePreviewCacheForLayer;

    // Sync a layer's base properties with its current effective animated properties at currentSec
    function syncLayerWithEffectiveProps(layer) {
      if (!layer) return;
      const pps = window.currentPixelsPerSecond || 80;
      const currentPanX = window.timelinePanX !== undefined ? window.timelinePanX : 0;
      const currentSec = Math.abs(currentPanX) / pps;
      const eff = (typeof getLayerEffectivePropsAtTime === 'function') ? getLayerEffectivePropsAtTime(layer, currentSec, null, null, true) : null;
      if (!eff) return;

      if (eff.posX !== undefined) layer.posX = eff.posX;
      if (eff.posY !== undefined) layer.posY = eff.posY;
      if (eff.posZ !== undefined) layer.posZ = eff.posZ;
      if (eff.anchorX !== undefined) layer.anchorX = eff.anchorX;
      if (eff.anchorY !== undefined) layer.anchorY = eff.anchorY;
      if (eff.anchorZ !== undefined) layer.anchorZ = eff.anchorZ;
      if (eff.rotZ !== undefined) {
        layer.rotZ = eff.rotZ;
        layer.rotation = eff.rotZ;
      }
      if (eff.rotX !== undefined) layer.rotX = eff.rotX;
      if (eff.rotY !== undefined) layer.rotY = eff.rotY;
      if (eff.scaleW !== undefined) layer.scaleW = eff.scaleW;
      if (eff.scaleH !== undefined) layer.scaleH = eff.scaleH;
      if (eff.scaleZ !== undefined) layer.scaleZ = eff.scaleZ;
      if (eff.skewX !== undefined) layer.skewX = eff.skewX;
      if (eff.skewY !== undefined) layer.skewY = eff.skewY;
      if (eff.opacity !== undefined) layer.opacity = eff.opacity;
      if (eff.volume !== undefined) layer.volume = eff.volume;
      if (eff.speed !== undefined) layer.speed = eff.speed;
      if (eff.timeRemap !== undefined) layer.timeRemap = eff.timeRemap;
      if (Array.isArray(eff.vectorPoints) && layer.type === 'shape' && layer.shapeType === 'vector') {
        if (!layer.shapeProps) layer.shapeProps = {};
        layer.shapeProps.points = eff.vectorPoints.map(pt => ({ ...pt }));
        if (typeof window.syncVectorLayerBounds === 'function') {
          window.syncVectorLayerBounds(layer, eff.scaleW === undefined && eff.scaleH === undefined);
        }
      }
      if (Array.isArray(eff.effects) && Array.isArray(layer.effects)) {
        layer.effects.forEach(fx => {
          const effFx = eff.effects.find(f => f.id === fx.id);
          if (effFx) {
            getEffectParamIds(fx).forEach(p => {
              if (effFx[p] !== undefined) fx[p] = effFx[p];
            });
          }
        });
        if (layer.effects[0]) {
          layer.brightness = layer.effects[0].brightness;
          layer.contrast = layer.effects[0].contrast;
        }
      }
    }
    function getEffectParamIds(fx) {
      if (!fx) return [];
      if (window.FishEffects && typeof window.FishEffects.getParamIds === 'function') {
        return window.FishEffects.getParamIds(fx);
      }
      return ['brightness', 'contrast'];
    }
    window.getEffectParamIds = getEffectParamIds;
    window.syncLayerWithEffectiveProps = syncLayerWithEffectiveProps;


    let _projectLoadFailed = false;

    function resolveRootProjectLayers() {
      if (currentActivePrecomp) {
        currentActivePrecomp.layers = currentProjectState.layers;
        if (compositionStack && compositionStack.length > 0 && Array.isArray(compositionStack[0].layers)) {
          return compositionStack[0].layers;
        }
        if (Array.isArray(window._mainProjectLayersBackup)) {
          return window._mainProjectLayersBackup;
        }
      }
      if (compositionStack && compositionStack.length > 0 && Array.isArray(compositionStack[0].layers)) {
        return compositionStack[0].layers;
      }
      if (Array.isArray(window._mainProjectLayersBackup) && currentActivePrecomp) {
        return window._mainProjectLayersBackup;
      }
      return currentProjectState.layers || [];
    }

    let saveLayersDebounceTimer = null;

    function captureProjectThumbnailPreview() {
      try {
        const canvas = document.getElementById('editor-active-canvas');
        if (!canvas || !canvas.width || !canvas.height) return null;
        const maxDim = 200;
        let thumbW = maxDim;
        let thumbH = Math.max(1, Math.round(maxDim * (canvas.height / canvas.width)));
        if (canvas.height > canvas.width) {
          thumbH = maxDim;
          thumbW = Math.max(1, Math.round(maxDim * (canvas.width / canvas.height)));
        }
        const off = document.createElement('canvas');
        off.width = thumbW;
        off.height = thumbH;
        const ctx = off.getContext('2d');
        ctx.fillStyle = (getComputedStyle(document.documentElement).getPropertyValue('--bg-canvas').trim() || 'transparent');
        ctx.fillRect(0, 0, thumbW, thumbH);
        ctx.drawImage(canvas, 0, 0, thumbW, thumbH);
        return off.toDataURL('image/jpeg', 0.55);
      } catch (e) {
        return null;
      }
    }
    window.captureProjectThumbnailPreview = captureProjectThumbnailPreview;

    function saveCurrentProjectLayers(immediate = false) {
      if (saveLayersDebounceTimer) {
        clearTimeout(saveLayersDebounceTimer);
        saveLayersDebounceTimer = null;
      }

      const doSave = async () => {
        if (window.UndoRedoManager && !window.UndoRedoManager.isApplying && !window.isTransformInteracting) {
          window.UndoRedoManager.recordSnapshot();
        }
        // Safety net: check all layers for timing/duration shifts against cached spans
        (currentProjectState.layers || []).forEach(l => {
          const pps = window.currentPixelsPerSecond || 80;
          const curStart = l.startSec !== undefined ? l.startSec : ((l.startPx || 0) / pps);
          const curDur = l.durationSec !== undefined ? l.durationSec : ((l.widthPx || 400) / pps);
          const curEnd = curStart + curDur;
          if (l._cachedStartSec !== undefined && (Math.abs(l._cachedStartSec - curStart) > 0.001 || Math.abs(l._cachedEndSec - curEnd) > 0.001)) {
            invalidatePreviewCacheForLayer(l);
          }
        });

        // Break any circular or self-referencing parentId before saving
        if (Array.isArray(currentProjectState.layers)) {
          const layerMap = new Map();
          currentProjectState.layers.forEach(l => { if (l && l.id) layerMap.set(l.id, l); });
          currentProjectState.layers.forEach(l => {
            if (!l || !l.parentId) return;
            if (l.parentId === l.id) {
              l.parentId = null;
              return;
            }
            const seenParents = new Set([l.id]);
            let curr = layerMap.get(l.parentId);
            while (curr) {
              if (seenParents.has(curr.id)) {
                l.parentId = null;
                break;
              }
              seenParents.add(curr.id);
              curr = curr.parentId ? layerMap.get(curr.parentId) : null;
            }
          });
        }

        if (!window.FishDatabase) return false;
        if (_projectLoadFailed && (!Array.isArray(currentProjectState.layers) || currentProjectState.layers.length === 0)) {
          return false;
        }
        if (Array.isArray(currentProjectState.layers) && currentProjectState.layers.length > 0) {
          _projectLoadFailed = false;
        }
        try {
          let prj = null;
          if (currentProjectState.id) {
            try {
              prj = await window.FishDatabase.getProject(currentProjectState.id);
            } catch (_) {
              prj = null;
            }
          }
          if (!prj) {
            prj = {
              id: currentProjectState.id || ('prj_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6)),
              name: currentProjectState.name || 'New_Project',
              aspectRatio: currentProjectState.aspectRatio || '16:9',
              resolution: currentProjectState.resolution || '1080p',
              fps: String(currentProjectState.fps || 60),
              defaultDuration: currentProjectState.defaultDuration || 5,
              bgColor: currentProjectState.bgColor || 'transparent',
              threeDEngine: currentProjectState.threeDEngine || 'classic',
              ambientOcclusion: currentProjectState.ambientOcclusion || 'disabled',
              shadowQuality: currentProjectState.shadowQuality || 'disabled',
              enableReflection: Boolean(currentProjectState.enableReflection),
              environmentMediaId: currentProjectState.environmentMediaId || null,
              environmentName: currentProjectState.environmentName || '',
              previewCacheEnabled: typeof currentProjectState.previewCacheEnabled === 'boolean' ? currentProjectState.previewCacheEnabled : (window.isPreviewCacheEnabled !== false),
              motionBlur: currentProjectState.motionBlur ? (window.UndoRedoManager && window.UndoRedoManager._safeClone ? window.UndoRedoManager._safeClone(currentProjectState.motionBlur) : (Array.isArray(currentProjectState.motionBlur) ? [] : {})) : undefined,
              layers: []
            };
            currentProjectState.id = prj.id;
          }

          if (prj && prj.id) {
            prj.beatmarks = Array.isArray(currentProjectState.beatmarks) ? [...currentProjectState.beatmarks] : [];
            prj.markerNames = (currentProjectState.markerNames && typeof currentProjectState.markerNames === 'object') ? { ...currentProjectState.markerNames } : {};
            prj.pixelsPerSecond = window.currentPixelsPerSecond || 80;
            currentProjectState.pixelsPerSecond = prj.pixelsPerSecond;

            const layersToSave = resolveRootProjectLayers();

            const visitedSerialize = new Set();
            function serializeLayer(l) {
              if (!l || visitedSerialize.has(l) || (l.id && visitedSerialize.has(l.id))) return null;
              if (l.id) visitedSerialize.add(l.id);
              visitedSerialize.add(l);
              const safeCloneHelper = (v) => (window.UndoRedoManager && window.UndoRedoManager._safeClone) ? window.UndoRedoManager._safeClone(v) : v;
              const clonedEffects = Array.isArray(l.effects) ? safeCloneHelper(l.effects) : undefined;
              const clonedGradStops = Array.isArray(l.fillGradStops) ? safeCloneHelper(l.fillGradStops) : undefined;
              const clonedAudioEffects = Array.isArray(l.audioEffects) ? safeCloneHelper(l.audioEffects) : undefined;
              const clonedMaterialSlots = Array.isArray(l.materialSlots) ? safeCloneHelper(l.materialSlots) : undefined;
              const rawDefEaseCfg = l.defaultEasingConfig || l._defaultEasingConfig;
              const clonedDefEaseCfg = rawDefEaseCfg ? safeCloneHelper(rawDefEaseCfg) : undefined;
              return {
                id: l.id,
                sourceLayerId: l.sourceLayerId || undefined,
                mediaId: l.mediaId,
                name: l.name,
                type: l.type,
                groupType: l.groupType || undefined,
                hasAudio: l.hasAudio !== undefined ? Boolean(l.hasAudio) : undefined,
                parentId: l.parentId || null,
                parentBind: l.parentBind ? safeCloneHelper(l.parentBind) : undefined,
                startPx: l.startPx,
                startSec: l.startSec,
                durationSec: l.durationSec,
                widthPx: l.widthPx,
                sourceOffsetSec: l.sourceOffsetSec || 0,
                mediaDuration: l.mediaDuration || null,
                isDurationExplicit: !!l.isDurationExplicit,
                isMuted: !!l.isMuted,
                normX: l.normX,
                normY: l.normY,
                normW: l.normW,
                normH: l.normH,
                posX: l.posX,
                posY: l.posY,
                posZ: l.posZ,
                anchorX: l.anchorX || 0,
                anchorY: l.anchorY || 0,
                anchorZ: l.anchorZ || 0,
                scaleW: l.scaleW,
                scaleH: l.scaleH,
                scaleZ: l.scaleZ !== undefined ? l.scaleZ : undefined,
                depth: l.depth !== undefined ? l.depth : undefined,
                rotation: l.rotation,
                rotX: l.rotX || 0,
                rotY: l.rotY || 0,
                rotZ: l.rotZ || 0,
                skewX: l.skewX,
                skewY: l.skewY,
                opacity: l.opacity !== undefined ? l.opacity : 1.0,
                blendMode: l.blendMode || 'normal',
                hasBrightnessContrast: !!l.hasBrightnessContrast,
                brightness: l.brightness !== undefined ? l.brightness : 0,
                contrast: l.contrast !== undefined ? l.contrast : 0,
                effectsDisabled: !!l.effectsDisabled,
                effects: Array.isArray(clonedEffects) ? clonedEffects : undefined,
                thumbUrl: '',
                dataUrl: (l.mediaId || (typeof l.dataUrl === 'string' && l.dataUrl.startsWith('blob:'))) ? '' : (l.dataUrl || ''),
                mediaWidth: l.mediaWidth || null,
                mediaHeight: l.mediaHeight || null,
                _userResized: !!l._userResized,
                _userTrimmed: !!(l._userTrimmed || l.userTrimmed),
                userTrimmed: !!(l._userTrimmed || l.userTrimmed),
                hidden: !!l.hidden,
                motionBlur: (l.type === 'precomp' && l.motionBlur && typeof l.motionBlur === 'object')
                  ? safeCloneHelper(l.motionBlur)
                  : !!l.motionBlur,
                is3D: !!l.is3D,
                collapseTransformations: !!l.collapseTransformations,
                // Precomposition-specific Composition Settings (Format & Canvas, 3D Engine)
                aspectRatio: l.type === 'precomp' ? (l.aspectRatio || undefined) : undefined,
                resolution: l.type === 'precomp' ? (l.resolution || undefined) : undefined,
                fps: l.type === 'precomp' ? (l.fps || undefined) : undefined,
                bgColor: l.type === 'precomp' ? (l.bgColor || 'transparent') : undefined,
                threeDEngine: l.type === 'precomp' ? (l.threeDEngine || undefined) : undefined,
                ambientOcclusion: l.type === 'precomp' ? (l.ambientOcclusion || undefined) : undefined,
                shadowQuality: l.type === 'precomp' ? (l.shadowQuality || undefined) : undefined,
                enableReflection: (l.type === 'precomp' && l.enableReflection !== undefined) ? Boolean(l.enableReflection) : undefined,
                environmentMediaId: l.type === 'precomp' ? (l.environmentMediaId || undefined) : undefined,
                environmentName: l.type === 'precomp' ? (l.environmentName || undefined) : undefined,
                keyframes: l.keyframes ? safeCloneHelper(l.keyframes) : undefined,
                expressions: (l.expressions && typeof l.expressions === 'object' && Object.keys(l.expressions).length > 0) ? safeCloneHelper(l.expressions) : undefined,
                defaultEasing: (l.defaultEasing || l._defaultEasing) ? safeCloneHelper(l.defaultEasing || l._defaultEasing) : undefined,
                _defaultEasing: (l.defaultEasing || l._defaultEasing) ? safeCloneHelper(l.defaultEasing || l._defaultEasing) : undefined,
                defaultEasingConfig: clonedDefEaseCfg || undefined,
                _defaultEasingConfig: clonedDefEaseCfg || undefined,
                // Recursively serialize precompose child layers to prevent DataCloneError and strip temporary canvas buffers
                layers: Array.isArray(l.layers) ? l.layers.map(serializeLayer).filter(Boolean) : undefined,
                // Fill & Replaced Media properties
                fillType: l.fillType || undefined,
                fillColor: l.fillColor || undefined,
                fillGradType: l.fillGradType || undefined,
                fillGradAngle: l.fillGradAngle !== undefined ? l.fillGradAngle : undefined,
                fillGradColor1: l.fillGradColor1 || undefined,
                fillGradColor2: l.fillGradColor2 || undefined,
                fillGradStops: Array.isArray(clonedGradStops) ? clonedGradStops : undefined,
                fillMediaId: l.fillMediaId || undefined,
                fillMediaName: l.fillMediaName || undefined,
                fillMediaUrl: ((l.fillMediaId || l.mediaId) && typeof l.fillMediaUrl === 'string' && (l.fillMediaUrl.startsWith('data:') || l.fillMediaUrl.startsWith('blob:')))
                  ? ''
                  : ((typeof l.fillMediaUrl === 'string' && l.fillMediaUrl.startsWith('blob:')) ? '' : (l.fillMediaUrl || undefined)),
                isSolid: !!l.isSolid,
                transformScaleX: (typeof l.transformScaleX === 'number' && !isNaN(l.transformScaleX)) ? l.transformScaleX : 1.0,
                transformScaleY: (typeof l.transformScaleY === 'number' && !isNaN(l.transformScaleY)) ? l.transformScaleY : 1.0,
                transformScaleZ: (typeof l.transformScaleZ === 'number' && !isNaN(l.transformScaleZ)) ? l.transformScaleZ : undefined,
                // Shape & Roundness settings
                shapeType: l.shapeType || undefined,
                shapeProps: l.shapeProps ? safeCloneHelper(l.shapeProps) : undefined,
                roundness: l.roundness !== undefined ? l.roundness : undefined,
                // Text specific settings
                textProps: l.textProps ? safeCloneHelper(l.textProps) : undefined,
                // Image 3D Extrude & Bevel settings
                image3DExtrude: l.image3DExtrude ? true : undefined,
                image3DSideMode: l.image3DSideMode || undefined,
                image3DSideColor: l.image3DSideColor || undefined,
                image3DFrontTexture: l.image3DFrontTexture !== undefined ? Boolean(l.image3DFrontTexture) : undefined,
                strokeColor: l.strokeColor || undefined,
                strokeWidth: l.strokeWidth !== undefined ? l.strokeWidth : undefined,
                // Camera specific settings
                cameraLens: l.cameraLens !== undefined ? l.cameraLens : undefined,
                cameraLensPreset: l.cameraLensPreset || undefined,
                cameraZoom: l.cameraZoom !== undefined ? l.cameraZoom : undefined,
                cameraBlurEnabled: !!l.cameraBlurEnabled,
                cameraFocusMode: l.cameraFocusMode || undefined,
                cameraFocusDistance: l.cameraFocusDistance !== undefined ? l.cameraFocusDistance : undefined,
                cameraFocusTargetLayerId: l.cameraFocusTargetLayerId || undefined,
                cameraBlurAmount: l.cameraBlurAmount !== undefined ? l.cameraBlurAmount : undefined,
                cameraBlurNearFar: l.cameraBlurNearFar !== undefined ? l.cameraBlurNearFar : undefined,
                cameraBlurBalance: l.cameraBlurBalance !== undefined ? l.cameraBlurBalance : undefined,
                // Overlap layer type flags - MUST be persisted or leapfrog behavior is lost on reload
                isOverlapCamera: l.isOverlapCamera ? true : undefined,
                isOverlapNull: l.isOverlapNull ? true : undefined,
                // Audio & Volume settings
                volume: l.volume !== undefined ? l.volume : 1.0,
                audioEffects: Array.isArray(clonedAudioEffects) ? clonedAudioEffects : undefined,
                // Speed & Video Interpolation settings
                speed: l.speed !== undefined ? l.speed : 1.0,
                speedMode: l.speedMode || undefined,
                timeRemap: l.timeRemap !== undefined ? l.timeRemap : undefined,
                speedInterpolation: l.speedInterpolation || 'none',
                preservePitch: l.preservePitch !== undefined ? l.preservePitch : true,
                // Light & 3D Material properties
                lightType: l.lightType || undefined,
                intensity: l.intensity !== undefined ? l.intensity : undefined,
                radius: l.radius !== undefined ? l.radius : undefined,
                color: l.color || undefined,
                acceptsLights: l.acceptsLights !== undefined ? l.acceptsLights : undefined,
                materialOptions: (l.materialOptions && typeof l.materialOptions === 'object') ? safeCloneHelper(l.materialOptions) : undefined,
                materialSlots: Array.isArray(clonedMaterialSlots) ? clonedMaterialSlots : undefined,
                modelMediaId: l.modelMediaId || undefined
              };
            }

            // Cleanly clone layers to prevent DataCloneError and keep IDB write ultra-lightweight (<2ms)
            prj.layers = (layersToSave || []).map(serializeLayer).filter(Boolean);
            if (typeof window.getProjectTotalDuration === 'function') {
              prj.duration = window.getProjectTotalDuration();
              currentProjectState.duration = prj.duration;
            }
            if (currentProjectState.motionBlur) {
              prj.motionBlur = (window.UndoRedoManager && window.UndoRedoManager._safeClone ? window.UndoRedoManager._safeClone(currentProjectState.motionBlur) : Object.assign({}, currentProjectState.motionBlur));
            }
            if (currentProjectState.customEasingPresets) {
              const clonedCe = window.UndoRedoManager && window.UndoRedoManager._safeClone ? window.UndoRedoManager._safeClone(currentProjectState.customEasingPresets) : currentProjectState.customEasingPresets;
              if (Array.isArray(clonedCe)) prj.customEasingPresets = clonedCe;
            }
            prj.isTemplate = !!currentProjectState.isTemplate;
            prj.threeDEngine = currentProjectState.threeDEngine || 'classic';
            prj.ambientOcclusion = currentProjectState.ambientOcclusion || 'disabled';
            prj.shadowQuality = currentProjectState.shadowQuality || 'disabled';
            prj.enableReflection = Boolean(currentProjectState.enableReflection);
            prj.environmentMediaId = currentProjectState.environmentMediaId || null;
            prj.environmentName = currentProjectState.environmentName || '';
            if (typeof currentProjectState.previewCacheEnabled === 'boolean') {
              prj.previewCacheEnabled = currentProjectState.previewCacheEnabled;
            } else if (typeof window.isPreviewCacheEnabled === 'boolean') {
              prj.previewCacheEnabled = window.isPreviewCacheEnabled;
            }

            // Auto-capture project thumbnail (throttled to at most once every 10s unless immediate save)
            // Avoids synchronous GPU readback (toDataURL) stutter on every slider/drag release!
            const nowThumbTs = Date.now();
            const shouldCaptureThumb = immediate || !currentProjectState.thumbnail || (nowThumbTs - (window._lastAutoThumbCaptureTs || 0) > 10000);
            const thumb = shouldCaptureThumb ? captureProjectThumbnailPreview() : null;
            if (thumb) {
              window._lastAutoThumbCaptureTs = nowThumbTs;
              prj.thumbnail = thumb;
              currentProjectState.thumbnail = thumb;
            } else if (currentProjectState.thumbnail) {
              prj.thumbnail = currentProjectState.thumbnail;
            }

            // Synchronous active project backup to ensure zero loss if tab unloads
            try {
              localStorage.setItem('oft_active_project_backup_' + prj.id, JSON.stringify(prj));
            } catch (_) {}

            await window.FishDatabase.saveProject(prj);

            _projectDirty = false;
            _lastSaveTime = Date.now();
            try { localStorage.removeItem('fishtool_emergency_layers'); } catch (_) {}

            // Guarantee URL always has project ID so F5 refresh never loses project
            if (prj.id) {
              try {
                const url = new URL(window.location.href);
                if (url.searchParams.get('id') !== prj.id) {
                  url.searchParams.set('id', prj.id);
                  window.history.replaceState({}, '', url.toString());
                }
              } catch (_) {}
            }
            return true;
          }
          return false;
        } catch (err) {
          console.warn('Failed saving project layers to DB:', err);
          _projectDirty = true;
          if (typeof writeEmergencySnapshot === 'function') {
            writeEmergencySnapshot();
          }
          if (typeof window.showToast === 'function') {
            window.showToast('Gagal menyimpan proyek ke database: penyimpanan penuh atau terkunci.', 'error');
          }
          return false;
        }
      };

      if (immediate) {
        return doSave();
      } else {
        return new Promise(resolve => {
          saveLayersDebounceTimer = setTimeout(async () => {
            const ok = await doSave();
            resolve(ok);
          }, 350);
        });
      }
    }
    // ──────────────── ROBUST AUTO-SAVE SYSTEM ────────────────
    // Tracks dirty state and ensures no data loss on refresh/close
    const _AUTO_SAVE_INTERVAL = 3000; // auto-save every 3s if dirty


    // Mark project dirty whenever saveCurrentProjectLayers is called
    const _origSave = saveCurrentProjectLayers;
    saveCurrentProjectLayers = function(immediate) {
      _projectDirty = true;
      return _origSave(immediate);
    };
    window.saveCurrentProjectLayers = saveCurrentProjectLayers;
    window.saveCurrentLayersToDb = saveCurrentProjectLayers;

    // After doSave completes successfully, mark clean
    const _origDoSaveRef = saveCurrentProjectLayers;

    // Emergency localStorage snapshot key
    const _EMERGENCY_KEY = 'fishtool_emergency_layers';

    function writeEmergencySnapshot() {
      if (!currentProjectState.id) return;
      if (_projectLoadFailed && (!Array.isArray(currentProjectState.layers) || currentProjectState.layers.length === 0)) {
        return;
      }
      try {
        // Sync active precomp's layers and ALWAYS snapshot the ROOT composition layers,
        // never the inner precomp layers (otherwise refresh gets stuck inside the precomp!).
        const rootLayers = resolveRootProjectLayers();
        const clonedRootLayers = (window.UndoRedoManager && window.UndoRedoManager._safeClone
          ? window.UndoRedoManager._safeClone(rootLayers)
          : (Array.isArray(rootLayers) ? [] : {}));
        if (Array.isArray(rootLayers) && rootLayers.length > 0 && (!Array.isArray(clonedRootLayers) || clonedRootLayers.length === 0)) {
          return;
        }
        const clonedMb = currentProjectState.motionBlur
          ? (window.UndoRedoManager && window.UndoRedoManager._safeClone
              ? window.UndoRedoManager._safeClone(currentProjectState.motionBlur)
              : Object.assign({}, currentProjectState.motionBlur))
          : undefined;
        const previewCacheFlag = typeof currentProjectState.previewCacheEnabled === 'boolean'
          ? currentProjectState.previewCacheEnabled
          : (typeof window.isPreviewCacheEnabled === 'boolean' ? window.isPreviewCacheEnabled : undefined);
        const markerNamesSnapshot = (currentProjectState.markerNames && typeof currentProjectState.markerNames === 'object')
          ? Object.assign({}, currentProjectState.markerNames)
          : {};
        const snapshot = {
          projectId: currentProjectState.id,
          timestamp: Date.now(),
          layers: Array.isArray(clonedRootLayers) ? clonedRootLayers : [],
          threeDEngine: currentProjectState.threeDEngine || 'classic',
          ambientOcclusion: currentProjectState.ambientOcclusion || 'disabled',
          shadowQuality: currentProjectState.shadowQuality || 'disabled',
          enableReflection: Boolean(currentProjectState.enableReflection),
          environmentMediaId: currentProjectState.environmentMediaId || null,
          environmentName: currentProjectState.environmentName || '',
          motionBlur: clonedMb,
          markerNames: markerNamesSnapshot,
          previewCacheEnabled: previewCacheFlag
        };
        localStorage.setItem(_EMERGENCY_KEY, JSON.stringify(snapshot));
        const activeProj = {
          id: currentProjectState.id,
          name: currentProjectState.name || 'New_Project',
          aspectRatio: currentProjectState.aspectRatio || '16:9',
          resolution: currentProjectState.resolution || '1080p',
          fps: String(currentProjectState.fps || 60),
          defaultDuration: currentProjectState.defaultDuration || 5,
          bgColor: currentProjectState.bgColor || 'transparent',
          threeDEngine: currentProjectState.threeDEngine || 'classic',
          ambientOcclusion: currentProjectState.ambientOcclusion || 'disabled',
          shadowQuality: currentProjectState.shadowQuality || 'disabled',
          enableReflection: Boolean(currentProjectState.enableReflection),
          environmentMediaId: currentProjectState.environmentMediaId || null,
          environmentName: currentProjectState.environmentName || '',
          motionBlur: clonedMb,
          markerNames: markerNamesSnapshot,
          previewCacheEnabled: previewCacheFlag,
          layers: Array.isArray(clonedRootLayers) ? clonedRootLayers : [],
          beatmarks: Array.isArray(currentProjectState.beatmarks) ? [...currentProjectState.beatmarks] : [],
          pixelsPerSecond: window.currentPixelsPerSecond || 80,
          thumbnail: currentProjectState.thumbnail || '',
          updatedAt: new Date().toISOString()
        };
        localStorage.setItem('oft_active_project_backup_' + currentProjectState.id, JSON.stringify(activeProj));
      } catch (e) {
        // localStorage full or quota exceeded - silent fail
      }
    }
    window.writeEmergencySnapshot = writeEmergencySnapshot;

    function clearEmergencySnapshot() {
      try { localStorage.removeItem(_EMERGENCY_KEY); } catch (_) {}
    }
    window.clearEmergencySnapshot = clearEmergencySnapshot;

    // Patch doSave to clear dirty flag and emergency snapshot on successful DB write
    const _patchedDoSaveOrig = saveCurrentProjectLayers;

    // 1) VISIBILITY CHANGE: save when user switches tabs or minimizes
    // This is MORE reliable than beforeunload for async saves
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        if (_projectLoadFailed && (!Array.isArray(currentProjectState.layers) || currentProjectState.layers.length === 0)) {
          return;
        }
        if (saveLayersDebounceTimer) {
          clearTimeout(saveLayersDebounceTimer);
          saveLayersDebounceTimer = null;
        }
        // Fire immediate save + emergency snapshot
        writeEmergencySnapshot();
        _origSave(true).then((savedOk) => {
          if (savedOk !== false) {
            _projectDirty = false;
            _lastSaveTime = Date.now();
            clearEmergencySnapshot();
          }
        }).catch(() => {});
      }
    });

    // 2) BEFOREUNLOAD & PAGEHIDE: write synchronous localStorage snapshot as last resort
    // IndexedDB async can NOT complete during unload - localStorage CAN
    window.addEventListener('beforeunload', () => {
      if (_projectLoadFailed && (!Array.isArray(currentProjectState.layers) || currentProjectState.layers.length === 0)) {
        return;
      }
      if (saveLayersDebounceTimer) {
        clearTimeout(saveLayersDebounceTimer);
        saveLayersDebounceTimer = null;
      }
      writeEmergencySnapshot();
      _origSave(true);
    });

    window.addEventListener('pagehide', () => {
      if (_projectLoadFailed && (!Array.isArray(currentProjectState.layers) || currentProjectState.layers.length === 0)) {
        return;
      }
      if (saveLayersDebounceTimer) {
        clearTimeout(saveLayersDebounceTimer);
        saveLayersDebounceTimer = null;
      }
      writeEmergencySnapshot();
    });

    // 3) PERIODIC AUTO-SAVE: catch any missed saves every 3s
    if (window._editorAutoSaveIntervalId) {
      clearInterval(window._editorAutoSaveIntervalId);
    }
    window._editorAutoSaveIntervalId = setInterval(() => {
      if (_projectDirty && !saveLayersDebounceTimer) {
        const now = Date.now();
        if (now - _lastSaveTime > _AUTO_SAVE_INTERVAL) {
          _origSave(true).then((savedOk) => {
            if (savedOk !== false) {
              _projectDirty = false;
              _lastSaveTime = now;
              clearEmergencySnapshot();
            }
          }).catch(() => {});
        }
      }
    }, _AUTO_SAVE_INTERVAL);

    // 4) ON LOAD: Restore emergency snapshot if DB save was lost
    (async function restoreEmergencySnapshot() {
      try {
        const raw = localStorage.getItem(_EMERGENCY_KEY);
        if (!raw) return;
        const snapshot = JSON.parse(raw);
        if (!snapshot || !snapshot.projectId || !snapshot.timestamp) {
          clearEmergencySnapshot();
          return;
        }
        // Only restore if snapshot matches current project
        const age = Date.now() - snapshot.timestamp;
        if (age > 86400000) {
          clearEmergencySnapshot();
          return;
        }
        // Wait for project to initialize
        await new Promise(r => setTimeout(r, 400));

        if (currentProjectState.id && currentProjectState.id === snapshot.projectId) {
          const dbLayers = currentProjectState.layers || [];
          const snapLayers = snapshot.layers || [];
          let shouldRestore = false;

          if (snapLayers.length > dbLayers.length) {
            shouldRestore = true;
          } else if (snapLayers.length > 0 && dbLayers.length === 0) {
            shouldRestore = true;
          } else {
            for (let i = 0; i < Math.min(dbLayers.length, snapLayers.length); i++) {
              const dbL = dbLayers[i] || {};
              const snapL = snapLayers[i] || {};
              if (snapL.type === 'shape' && (!dbL.shapeProps || !dbL.shapeType)) {
                shouldRestore = true;
                break;
              }
              const dbFx = Array.isArray(dbL.effects) ? dbL.effects : [];
              const snapFx = Array.isArray(snapL.effects) ? snapL.effects : [];
              if (snapFx.length > dbFx.length) {
                shouldRestore = true;
                break;
              }
              for (let j = 0; j < Math.min(dbFx.length, snapFx.length); j++) {
                const dbKeys = Object.keys(dbFx[j] || {}).length;
                const snapKeys = Object.keys(snapFx[j] || {}).length;
                if (snapKeys > dbKeys) {
                  shouldRestore = true;
                  break;
                }
              }
              if (shouldRestore) break;
            }
          }

          if (shouldRestore) {
            currentProjectState.layers = snapLayers;
            console.info('[AutoSave] Restored emergency snapshot: unsaved changes recovered');
            if (typeof renderTimelineLayers === 'function') renderTimelineLayers();
            if (typeof syncEffectsRackUI === 'function') syncEffectsRackUI();
            if (typeof redrawComposition === 'function') redrawComposition('emergency-restore');
            // Immediately persist the recovered state to DB
            _origSave(true).then((savedOk) => {
              if (savedOk !== false) {
                clearEmergencySnapshot();
              }
            }).catch(() => {});
          } else {
            clearEmergencySnapshot();
          }
        } else {
          clearEmergencySnapshot();
        }
      } catch (_) {
        clearEmergencySnapshot();
      }
    })();

    // Save project as .ofts zip file
    async function exportCurrentProjectOFTSAction() {
      if (currentProjectState.id && window.FishDatabase) {
        await saveCurrentProjectLayers(true);
        if (window.Modal) {
          window.Modal.close();
        }
        await window.FishDatabase.exportProjectToOFTS(currentProjectState.id);
      }
    }
    window.exportCurrentProjectOFTSAction = exportCurrentProjectOFTSAction;

    // Proportional Media Fit: Adjusts layer scale and bounds to match natural media aspect ratio without stretching
    function fitLayerToComposition(layer, naturalW, naturalH) {
      if (!layer || !naturalW || !naturalH || layer.type === 'shape' || layer.type === 'text') return;

      let baseW = (window.currentProjectState && (window.currentProjectState._baseW || window.currentProjectState.baseW || window.currentProjectState.width)) || 0;
      let baseH = (window.currentProjectState && (window.currentProjectState._baseH || window.currentProjectState.baseH || window.currentProjectState.height)) || 0;

      if (window.currentActivePrecomp) {
        baseW = Math.round(Math.abs(window.currentActivePrecomp.mediaWidth || baseW || 0));
        baseH = Math.round(Math.abs(window.currentActivePrecomp.mediaHeight || baseH || 0));
      }

      if (!baseW || !baseH) {
        const aspect = (window.currentProjectState && window.currentProjectState.aspectRatio) || '16:9';
        const res = (window.currentProjectState && window.currentProjectState.resolution) || '1080p';
        const baseDims = window.getProjectDimensions ? window.getProjectDimensions(res, aspect) : [1920, 1080];
        baseW = baseDims[0];
        baseH = baseDims[1];
      }

      const canvasAspect = baseW / baseH;
      const mediaAspect = naturalW / naturalH;

      let dw, dh, dx, dy;
      if (canvasAspect > mediaAspect) {
        // Canvas is wider than media -> fit height, pillarbox horizontally
        dh = baseH;
        dw = baseH * mediaAspect;
        dx = (baseW - dw) / 2;
        dy = 0;
      } else {
        // Canvas is taller than media -> fit width, letterbox vertically
        dw = baseW;
        dh = baseW / mediaAspect;
        dx = 0;
        dy = (baseH - dh) / 2;
      }

      layer.normX = Number((dx / baseW).toFixed(4));
      layer.normY = Number((dy / baseH).toFixed(4));
      layer.normW = Number((dw / baseW).toFixed(4));
      layer.normH = Number((dh / baseH).toFixed(4));
      layer.posX = Number((baseW / 2).toFixed(2));
      layer.posY = Number((baseH / 2).toFixed(2));
      layer.scaleW = Number(dw.toFixed(1));
      layer.scaleH = Number(dh.toFixed(1));
    }
    window.fitLayerToComposition = fitLayerToComposition;

    // Layer Media Element Cache (mediaId/layerId -> { type, el, poster, isReady })

    function openProjectSettingsModal() {
      const modal = document.getElementById('modal-project-settings');
      if (!modal) return;

      const titleEl = document.getElementById('modal-project-settings-title');
      const rowUndo = document.getElementById('row-settings-max-undo');
      const rowIdle = document.getElementById('row-settings-idle-caching');
      const btnSaveOfts = document.getElementById('btn-settings-save-ofts');

      const isPrecomp = !!currentActivePrecomp;
      if (titleEl) {
        titleEl.textContent = isPrecomp ? 'Precompose Settings' : 'Project Settings';
      }
      modal.setAttribute('aria-label', isPrecomp ? 'Precompose Settings Dialog' : 'Project Settings Dialog');
      if (rowUndo) rowUndo.classList.toggle('settings-precomp-hidden', isPrecomp);
      if (rowIdle) rowIdle.classList.toggle('settings-precomp-hidden', isPrecomp);
      if (btnSaveOfts) btnSaveOfts.classList.toggle('settings-precomp-hidden', isPrecomp);

      const isLegacyPrecomp3D = isPrecomp && !currentActivePrecomp.threeDEngine;
      const targetState = isPrecomp ? {
        aspectRatio: currentActivePrecomp.aspectRatio || currentProjectState.aspectRatio || '16:9',
        resolution: currentActivePrecomp.resolution || currentProjectState.resolution || '1080p',
        fps: currentActivePrecomp.fps || currentProjectState.fps || 60,
        defaultDuration: currentActivePrecomp.durationSec || currentProjectState.defaultDuration || 5,
        bgColor: currentActivePrecomp.bgColor || 'transparent',
        motionBlur: (currentActivePrecomp.motionBlur && typeof currentActivePrecomp.motionBlur === 'object')
          ? currentActivePrecomp.motionBlur
          : ((isLegacyPrecomp3D && currentProjectState.motionBlur && typeof currentProjectState.motionBlur === 'object')
              ? { ...currentProjectState.motionBlur }
              : { enabled: false, shutterAngle: 180, shutterPhase: 0, samples: 16 }),
        threeDEngine: currentActivePrecomp.threeDEngine || currentProjectState.threeDEngine || 'classic',
        ambientOcclusion: isLegacyPrecomp3D
          ? (currentActivePrecomp.ambientOcclusion || currentProjectState.ambientOcclusion || 'disabled')
          : (currentActivePrecomp.ambientOcclusion || 'disabled'),
        shadowQuality: isLegacyPrecomp3D
          ? (currentActivePrecomp.shadowQuality || currentProjectState.shadowQuality || 'disabled')
          : (currentActivePrecomp.shadowQuality || 'disabled'),
        enableReflection: isLegacyPrecomp3D
          ? (currentActivePrecomp.enableReflection !== undefined ? Boolean(currentActivePrecomp.enableReflection) : Boolean(currentProjectState.enableReflection))
          : Boolean(currentActivePrecomp.enableReflection),
        environmentMediaId: isLegacyPrecomp3D
          ? (currentActivePrecomp.environmentMediaId !== undefined ? currentActivePrecomp.environmentMediaId : (currentProjectState.environmentMediaId || null))
          : (currentActivePrecomp.environmentMediaId || null),
        environmentName: isLegacyPrecomp3D
          ? (currentActivePrecomp.environmentName !== undefined ? currentActivePrecomp.environmentName : (currentProjectState.environmentName || ''))
          : (currentActivePrecomp.environmentName || '')
      } : currentProjectState;

      // 1. Sync Aspect Ratio Frame selection
      modal.querySelectorAll('.aspect-ratio-frame').forEach(f => {
        f.classList.toggle('is-selected', f.dataset.val === targetState.aspectRatio);
      });

      // 2. Sync Resolution Dropdown / Custom Inputs
      const resVal = String(targetState.resolution || '1080p');
      const resDropdown = document.getElementById('dropdown-resolution');
      if (targetState.aspectRatio === 'Custom' || resVal.includes('x')) {
        const parts = resVal.split('x');
        const w = document.getElementById('custom-res-w') || document.getElementById('settings-custom-res-w');
        const h = document.getElementById('custom-res-h') || document.getElementById('settings-custom-res-h');
        if (w && parts[0]) w.value = parts[0];
        if (h && parts[1]) h.value = parts[1];
        if (typeof window.toggleResolutionUI === 'function') {
          window.toggleResolutionUI('container-resolution', 'Custom');
          window.toggleResolutionUI('settings-container-resolution', 'Custom');
        }
      } else {
        if (typeof window.toggleResolutionUI === 'function') {
          window.toggleResolutionUI('container-resolution', targetState.aspectRatio);
          window.toggleResolutionUI('settings-container-resolution', targetState.aspectRatio);
        }
        if (resDropdown) {
          resDropdown.dataset.value = resVal;
          const label = resDropdown.querySelector('.custom-dropdown-label');
          if (label) label.textContent = resVal;
          resDropdown.querySelectorAll('.custom-dropdown-item').forEach(item => {
            item.classList.toggle('is-selected', item.dataset.val === resVal);
          });
        }
      }

      // 3. Sync FPS Input
      const fpsInput = document.getElementById('input-fps') || document.getElementById('settings-input-fps');
      if (fpsInput) {
        fpsInput.value = String(targetState.fps || 60);
      }

      // 4. Sync Default Duration Dropdown
      const durDropdown = document.getElementById('dropdown-duration');
      if (durDropdown) {
        const durVal = targetState.defaultDuration || 5;
        durDropdown.dataset.value = String(durVal);
        const label = durDropdown.querySelector('.custom-dropdown-label');
        if (label) label.textContent = `${durVal}s`;
        durDropdown.querySelectorAll('.custom-dropdown-item').forEach(item => {
          item.classList.toggle('is-selected', parseFloat(item.dataset.val) === parseFloat(durVal));
        });
      }

      // 5. Sync Max Undo Steps Dropdown
      const maxUndoDropdown = document.getElementById('dropdown-max-undo');
      if (maxUndoDropdown && !isPrecomp) {
        const undoVal = currentProjectState.maxUndo || parseInt(localStorage.getItem('oft_max_undo') || '30', 10) || 30;
        maxUndoDropdown.dataset.value = String(undoVal);
        const label = maxUndoDropdown.querySelector('.custom-dropdown-label');
        if (label) label.textContent = `${undoVal} Steps`;
        maxUndoDropdown.querySelectorAll('.custom-dropdown-item').forEach(item => {
          item.classList.toggle('is-selected', parseInt(item.dataset.val, 10) === undoVal);
        });
      }

      // 6. Sync Background Idle Caching Dropdown
      const idleDropdown = document.getElementById('dropdown-idle-caching');
      if (idleDropdown && !isPrecomp) {
        const idleVal = currentProjectState.idleCache !== undefined ? currentProjectState.idleCache : (localStorage.getItem('oft_idle_cache') === 'true');
        idleDropdown.dataset.value = idleVal ? 'true' : 'false';
        const label = idleDropdown.querySelector('.custom-dropdown-label');
        if (label) label.textContent = idleVal ? 'Enabled' : 'Disabled';
        idleDropdown.querySelectorAll('.custom-dropdown-item').forEach(item => {
          item.classList.toggle('is-selected', (item.dataset.val === 'true') === idleVal);
        });
      }

      // 7. Sync Motion Blur Settings Dropdowns
      const mb = targetState.motionBlur || {};
      const mbAngle = (typeof mb.shutterAngle === 'number') ? mb.shutterAngle : 180;
      const mbPhase = (typeof mb.shutterPhase === 'number') ? mb.shutterPhase : 0;
      const mbSamples = (typeof mb.samples === 'number') ? mb.samples : 16;

      const angleDropdown = document.getElementById('dropdown-mb-shutter-angle');
      if (angleDropdown) {
        angleDropdown.dataset.value = String(mbAngle);
        const label = angleDropdown.querySelector('.custom-dropdown-label');
        const activeItem = angleDropdown.querySelector(`.custom-dropdown-item[data-val="${mbAngle}"]`);
        if (label) label.textContent = activeItem ? activeItem.textContent : `${mbAngle}°`;
        angleDropdown.querySelectorAll('.custom-dropdown-item').forEach(item => {
          item.classList.toggle('is-selected', parseFloat(item.dataset.val) === mbAngle);
        });
      }

      const phaseDropdown = document.getElementById('dropdown-mb-shutter-phase');
      if (phaseDropdown) {
        phaseDropdown.dataset.value = String(mbPhase);
        const label = phaseDropdown.querySelector('.custom-dropdown-label');
        const activeItem = phaseDropdown.querySelector(`.custom-dropdown-item[data-val="${mbPhase}"]`);
        if (label) label.textContent = activeItem ? activeItem.textContent : `${mbPhase}°`;
        phaseDropdown.querySelectorAll('.custom-dropdown-item').forEach(item => {
          item.classList.toggle('is-selected', parseFloat(item.dataset.val) === mbPhase);
        });
      }

      const samplesDropdown = document.getElementById('dropdown-mb-samples');
      if (samplesDropdown) {
        samplesDropdown.dataset.value = String(mbSamples);
        const label = samplesDropdown.querySelector('.custom-dropdown-label');
        const activeItem = samplesDropdown.querySelector(`.custom-dropdown-item[data-val="${mbSamples}"]`);
        if (label) label.textContent = activeItem ? activeItem.textContent : `${mbSamples}`;
        samplesDropdown.querySelectorAll('.custom-dropdown-item').forEach(item => {
          item.classList.toggle('is-selected', parseInt(item.dataset.val, 10) === mbSamples);
        });
      }

      // 8. Sync Background Color Swatches
      modal.querySelectorAll('.modal-color-swatch').forEach(s => {
        s.classList.toggle('is-selected', s.dataset.val === targetState.bgColor);
      });
      // Stored custom color: reflect it on the custom swatch when no preset matches
      if (!modal.querySelector('.modal-color-swatches .modal-color-swatch.is-selected') &&
          /^#[0-9a-f]{6}$/i.test(targetState.bgColor || '')) {
        const custom = modal.querySelector('.modal-color-swatches .swatch-custom');
        if (custom) {
          custom.dataset.val = targetState.bgColor;
          custom.style.backgroundColor = targetState.bgColor;
          custom.classList.add('is-selected', 'is-picked');
        }
      }

      // 8b. Sync 3D Engine Settings Dropdowns
      const engineVal = targetState.threeDEngine || 'classic';
      const aoVal = targetState.ambientOcclusion || 'disabled';
      const shadowVal = targetState.shadowQuality || 'disabled';

      const engineDropdown = document.getElementById('dropdown-3d-engine');
      if (engineDropdown) {
        engineDropdown.dataset.value = engineVal;
        const label = engineDropdown.querySelector('.custom-dropdown-label');
        if (label) label.textContent = engineVal === 'advance' ? 'Advance 3D' : 'Classic 3D';
        engineDropdown.querySelectorAll('.custom-dropdown-item').forEach(item => {
          item.classList.toggle('is-selected', item.dataset.val === engineVal);
        });
      }

      const advanceOptions = document.getElementById('settings-advance-3d-options');
      if (advanceOptions) {
        advanceOptions.classList.toggle('is-hidden', engineVal !== 'advance');
      }

      const aoDropdown = document.getElementById('dropdown-ambient-occlusion');
      if (aoDropdown) {
        aoDropdown.dataset.value = aoVal;
        const label = aoDropdown.querySelector('.custom-dropdown-label');
        const activeItem = aoDropdown.querySelector(`.custom-dropdown-item[data-val="${aoVal}"]`);
        if (label) label.textContent = activeItem ? activeItem.textContent : aoVal;
        aoDropdown.querySelectorAll('.custom-dropdown-item').forEach(item => {
          item.classList.toggle('is-selected', item.dataset.val === aoVal);
        });
      }

      const shadowDropdown = document.getElementById('dropdown-shadow-quality');
      if (shadowDropdown) {
        shadowDropdown.dataset.value = shadowVal;
        const label = shadowDropdown.querySelector('.custom-dropdown-label');
        const activeItem = shadowDropdown.querySelector(`.custom-dropdown-item[data-val="${shadowVal}"]`);
        if (label) label.textContent = activeItem ? activeItem.textContent : shadowVal;
        shadowDropdown.querySelectorAll('.custom-dropdown-item').forEach(item => {
          item.classList.toggle('is-selected', item.dataset.val === shadowVal);
        });
      }

      if (typeof window.syncEnvironmentPickerTrigger === 'function') {
        window.syncEnvironmentPickerTrigger(targetState.environmentMediaId || null, targetState.environmentName || '');
      }

      const reflToggle = document.getElementById('toggle-enable-reflection');
      if (reflToggle) {
        const reflOn = Boolean(targetState && targetState.enableReflection);
        reflToggle.classList.toggle('is-active', reflOn);
        reflToggle.setAttribute('aria-checked', reflOn ? 'true' : 'false');
        if (!reflToggle.dataset.boundReflectionToggle) {
          reflToggle.dataset.boundReflectionToggle = '1';
          reflToggle.addEventListener('click', () => {
            const next = !reflToggle.classList.contains('is-active');
            reflToggle.classList.toggle('is-active', next);
            reflToggle.setAttribute('aria-checked', next ? 'true' : 'false');
            if (typeof window.updateProjectSettingsSummaries === 'function') {
              window.updateProjectSettingsSummaries();
            }
          });
        }
      }

      // 9. Reset category accordion default collapsed states (Motion Blur unexpanded by default)
      const catCanvas = document.getElementById('cat-settings-canvas');
      const catMb = document.getElementById('cat-settings-motion-blur');
      const cat3d = document.getElementById('cat-settings-3d-engine');
      const catAdvanced = document.getElementById('cat-settings-advanced');
      const isCollapsedPrecomp = Boolean(
        isPrecomp &&
        currentActivePrecomp.collapseTransformations &&
        !(Array.isArray(currentActivePrecomp.layers) && currentActivePrecomp.layers.some(l => l && l.type === 'camera' && !l.hidden))
      );

      if (catCanvas) {
        catCanvas.classList.remove('is-collapsed');
        catCanvas.querySelector('.settings-category-header')?.setAttribute('aria-expanded', 'true');
      }
      if (catMb) {
        catMb.classList.toggle('settings-precomp-hidden', isCollapsedPrecomp);
        catMb.classList.add('is-collapsed');
        catMb.querySelector('.settings-category-header')?.setAttribute('aria-expanded', 'false');
      }
      if (cat3d) {
        cat3d.classList.toggle('settings-precomp-hidden', isCollapsedPrecomp);
        cat3d.classList.add('is-collapsed');
        cat3d.querySelector('.settings-category-header')?.setAttribute('aria-expanded', 'false');
      }
      if (catAdvanced) {
        catAdvanced.classList.toggle('settings-precomp-hidden', isPrecomp);
        catAdvanced.classList.add('is-collapsed');
        catAdvanced.querySelector('.settings-category-header')?.setAttribute('aria-expanded', 'false');
      }
      const catTheme = document.getElementById('cat-settings-theme');
      if (catTheme) {
        catTheme.classList.toggle('settings-precomp-hidden', isPrecomp);
        catTheme.classList.add('is-collapsed');
        catTheme.querySelector('.settings-category-header')?.setAttribute('aria-expanded', 'false');
      }
      renderEditorThemePicker();
      try { initEditorUiScaleSlider(); } catch (_) {}
      try { updateEditorStorageUI(); } catch (_) {}

      // Sync Tablet Split View state
      try {
        const isTabletSplitActive = !document.documentElement.classList.contains('force-mobile-view');
        const tabletViewDd = document.getElementById('dropdown-tablet-view');
        const tabletViewVal = document.getElementById('tablet-view-val');
        if (tabletViewDd) {
          tabletViewDd.dataset.value = isTabletSplitActive ? 'true' : 'false';
          const lbl = tabletViewDd.querySelector('.custom-dropdown-label');
          if (lbl) lbl.textContent = isTabletSplitActive ? 'Enabled' : 'Disabled';
          tabletViewDd.querySelectorAll('.custom-dropdown-item').forEach(it => {
            it.classList.toggle('is-selected', it.dataset.val === (isTabletSplitActive ? 'true' : 'false'));
          });
        }
        if (tabletViewVal) tabletViewVal.textContent = isTabletSplitActive ? 'Enabled' : 'Disabled';
        if (tabletViewDd && !tabletViewDd._tabletChangeBound) {
          tabletViewDd._tabletChangeBound = true;
          const tabletMenu = tabletViewDd.querySelector('.custom-dropdown-menu') || tabletViewDd;
          tabletMenu.addEventListener('click', (e) => {
            const item = e.target.closest('.custom-dropdown-item');
            if (item) {
              const val = item.dataset.val !== 'false';
              if (tabletViewVal) tabletViewVal.textContent = val ? 'Enabled' : 'Disabled';
              applyTabletSplitViewSetting(val);
            }
          });
        }
      } catch (_) {}

      // 10. Update dynamic summaries on category headers
      updateProjectSettingsSummaries();

      if (window.Modal) {
        window.Modal.open('modal-project-settings');
      }
    }
    window.openProjectSettingsModal = openProjectSettingsModal;

    // Helper: Update dynamic summary indicators on composition settings categories
    function updateProjectSettingsSummaries() {
      const modal = document.getElementById('modal-project-settings');
      if (!modal) return;
      const ratio = modal.querySelector('.aspect-ratio-frame.is-selected')?.dataset.val || '16:9';
      const res = document.getElementById('dropdown-resolution')?.dataset.value || '1080p';
      const fps = document.getElementById('input-fps')?.value || document.getElementById('settings-input-fps')?.value || document.getElementById('dropdown-fps')?.dataset.value || '60';
      const summaryCanvas = document.getElementById('summary-settings-canvas');
      if (summaryCanvas) {
        summaryCanvas.textContent = `${ratio} • ${res} • ${fps} FPS`;
      }

      const angle = document.getElementById('dropdown-mb-shutter-angle')?.dataset.value || '180';
      const samples = document.getElementById('dropdown-mb-samples')?.dataset.value || '16';
      const summaryMb = document.getElementById('summary-settings-mb');
      if (summaryMb) {
        summaryMb.textContent = `${angle}° • ${samples} Samples`;
      }

      const engine = document.getElementById('dropdown-3d-engine')?.dataset.value || 'classic';
      const envId = document.getElementById('btn-settings-environment-picker')?.dataset.mediaId || '';
      const summary3d = document.getElementById('summary-settings-3d-engine');
      if (summary3d) {
        summary3d.textContent = engine === 'advance' ? (envId ? 'Advance 3D • Env' : 'Advance 3D') : 'Classic 3D';
      }
      const advanceOpts = document.getElementById('settings-advance-3d-options');
      if (advanceOpts) {
        advanceOpts.classList.toggle('is-hidden', engine !== 'advance');
      }

      const undo = document.getElementById('dropdown-max-undo')?.dataset.value || '30';
      const idle = document.getElementById('dropdown-idle-caching')?.dataset.value === 'true';
      const summaryAdv = document.getElementById('summary-settings-advanced');
      if (summaryAdv) {
        summaryAdv.textContent = `${undo} Steps • ${idle ? 'Cache On' : 'Cache Off'}`;
      }

      const curTheme = localStorage.getItem('oft_theme') || 'default';
      const summaryTheme = document.getElementById('summary-settings-theme');
      if (summaryTheme) {
        const foundTheme = EDITOR_STUDIO_THEMES.find(t => t.id === curTheme) || EDITOR_STUDIO_THEMES[0];
        summaryTheme.textContent = foundTheme.name;
      }
    }
    window.updateProjectSettingsSummaries = updateProjectSettingsSummaries;

    const EDITOR_STUDIO_THEMES = [
      { id: 'default', name: 'Studio Sage' },
      { id: 'amoled', name: 'AMOLED' },
      { id: 'amoled-matcha', name: 'AMOLED Matcha' },
      { id: 'graphite', name: 'Graphite' },
      { id: 'matcha-tea', name: 'Matcha Tea' },
      { id: 'mint-pop', name: 'Mint Pop' },
      { id: 'sky-candy', name: 'Sky Candy' },
      { id: 'lavender-night', name: 'Lavender' },
      { id: 'sakura-milk', name: 'Sakura Milk' },
      { id: 'crimson-noir', name: 'Crimson' },
      { id: 'peach-glow', name: 'Peach Glow' },
      { id: 'lemon-soda', name: 'Lemon Soda' },
      { id: 'light-sage', name: 'Light Sage' },
      { id: 'paper-white', name: 'Paper White' },
      { id: 'cloud-blue', name: 'Cloud Blue' },
      { id: 'sakura-latte', name: 'Sakura Latte' },
      { id: 'lavender-mist', name: 'Lavender Mist' },
      { id: 'warm-sand', name: 'Warm Sand' }
    ];

    function renderEditorThemePicker() {
      const grid = document.getElementById('editor-settings-theme-grid');
      if (!grid) return;
      const cur = localStorage.getItem('oft_theme') || 'default';
      grid.innerHTML = EDITOR_STUDIO_THEMES.map(t => {
        const isSel = t.id === cur;
        return `
          <button type="button" class="theme-card-item ${isSel ? 'is-selected' : ''}" data-theme-val="${t.id}" title="${t.name}" aria-label="${t.name}" role="option" aria-selected="${isSel ? 'true' : 'false'}">
            <span class="theme-palette-strips" aria-hidden="true">
              <span class="theme-swatch-bg"></span>
              <span class="theme-swatch-surface"></span>
              <span class="theme-swatch-accent">
                <svg class="theme-card-check" viewBox="0 0 24 24" width="13" height="13">
                  <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/>
                </svg>
              </span>
            </span>
          </button>
        `;
      }).join('');

      const summaryTheme = document.getElementById('summary-settings-theme');

      grid.querySelectorAll('.theme-card-item').forEach(btn => {
        btn.addEventListener('mouseenter', () => {
          if (!summaryTheme) return;
          const val = btn.getAttribute('data-theme-val');
          const hovered = EDITOR_STUDIO_THEMES.find(x => x.id === val);
          if (hovered) summaryTheme.textContent = hovered.name;
        });
        btn.addEventListener('mouseleave', () => {
          if (!summaryTheme) return;
          const activeId = localStorage.getItem('oft_theme') || 'default';
          const activeTheme = EDITOR_STUDIO_THEMES.find(x => x.id === activeId) || EDITOR_STUDIO_THEMES[0];
          summaryTheme.textContent = activeTheme.name;
        });
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const val = btn.getAttribute('data-theme-val');
          if (!val) return;
          try {
            localStorage.setItem('oft_theme', val);
          } catch (_) {}
          try {
            if (window.FishDatabase && typeof window.FishDatabase.getSettings === 'function') {
              window.FishDatabase.getSettings().then(s => {
                s = s || {};
                s.config = s.config || {};
                s.config.accent = val;
                return window.FishDatabase.saveSettings(s);
              }).catch(() => {});
            }
          } catch (_) {}
          if (val && val !== 'default') {
            document.documentElement.setAttribute('data-theme', val);
          } else {
            document.documentElement.removeAttribute('data-theme');
          }
          try {
            const metaTheme = document.querySelector('meta[name="theme-color"]');
            if (metaTheme) {
              const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg-canvas').trim();
              if (bg) metaTheme.setAttribute('content', bg);
            }
          } catch (_) {}
          grid.querySelectorAll('.theme-card-item').forEach(c => {
            const selected = c.getAttribute('data-theme-val') === val;
            c.classList.toggle('is-selected', selected);
            c.setAttribute('aria-selected', selected ? 'true' : 'false');
          });
          if (summaryTheme) {
            const found = EDITOR_STUDIO_THEMES.find(x => x.id === val) || EDITOR_STUDIO_THEMES[0];
            summaryTheme.textContent = found.name;
          }
          if (window.PreviewCacheManager) {
            window.PreviewCacheManager._cachedPrimaryColor = null;
            if (typeof window.PreviewCacheManager.renderRuler === 'function') {
              window.PreviewCacheManager.renderRuler();
            }
          }
          if (window.CanvasOverlay && typeof window.CanvasOverlay.scheduleRedraw === 'function') {
            window.CanvasOverlay.scheduleRedraw();
          }
          if (typeof redrawComposition === 'function') {
            redrawComposition('themeChange');
          }
          window.dispatchEvent(new CustomEvent('theme-changed', { detail: { theme: val } }));
        });
      });
    }

    // — UI Scale for Editor/Desktop (default 100%) + simple Storage bar —
    function detectEditorUiScalePage() {
      try {
        const p = (window.location && window.location.pathname) || '';
        if (p.indexOf('desktop') !== -1) return 'desktop';
        if (p.indexOf('editor') !== -1) return 'editor';
      } catch (_) {}
      return 'editor';
    }

    function clampEditorUiScale(v) {
      const n = parseInt(v, 10);
      if (isNaN(n)) return 100;
      return Math.max(80, Math.min(130, n));
    }

    function getEditorUiScale(page) {
      try {
        const raw = localStorage.getItem('oft_ui_scale_' + page);
        if (raw !== null && raw !== '') return clampEditorUiScale(raw);
      } catch (_) {}
      return 100;
    }

    function applyEditorUiScale(page, val) {
      const scale = clampEditorUiScale(val);
      try {
        const factor = scale / 100;
        document.documentElement.style.setProperty('--oft-ui-scale', String(factor));
        if (scale === 100) {
          document.documentElement.style.fontSize = '';
        } else {
          document.documentElement.style.fontSize = `${(16 * factor).toFixed(3)}px`;
        }

        window.dispatchEvent(new Event('oft-ui-scale-changed'));
        // Refit preview canvas to the rescaled layout viewport (ratios stay
        // valid, but available layout px changed).
        try {
          if (typeof fitPreviewCanvasBox === 'function') fitPreviewCanvasBox();
          else if (typeof window.fitPreviewCanvasBox === 'function') window.fitPreviewCanvasBox();
        } catch (_) {}
        try {
          if (typeof window.syncDesktopLayout === 'function') window.syncDesktopLayout();
        } catch (_) {}
      } catch (_) {}
      return scale;
    }

    function initEditorUiScaleSlider() {
      const page = detectEditorUiScalePage();
      const sliderId = page === 'desktop' ? 'ui-scale-desktop' : 'ui-scale-editor';
      const labelId = sliderId + '-val';
      const slider = document.getElementById(sliderId);
      const label = document.getElementById(labelId);
      const v = getEditorUiScale(page);

      function updateEditorTrackFill(sl) {
        if (!sl) return;
        const min = parseFloat(sl.min) || 80;
        const max = parseFloat(sl.max) || 130;
        const val = parseFloat(sl.value) || 100;
        const pct = Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100));
        sl.style.setProperty('--slider-fill', pct.toFixed(1) + '%');
      }

      if (slider) {
        updateEditorTrackFill(slider);
        if (!slider._oftWired) {
          slider._oftWired = true;
          try { slider.value = String(v); } catch (_) {}
          updateEditorTrackFill(slider);

          slider.addEventListener('input', () => {
            const nv = clampEditorUiScale(slider.value);
            if (label) label.textContent = nv + '%';
            updateEditorTrackFill(slider);
          });
          slider.addEventListener('change', () => {
            const nv = clampEditorUiScale(slider.value);
            try { localStorage.setItem('oft_ui_scale_' + page, String(nv)); } catch (_) {}
            try {
              if (window.FishDatabase && typeof window.FishDatabase.getSettings === 'function') {
                window.FishDatabase.getSettings().then(s => {
                  s = s || {};
                  s.config = s.config || {};
                  s.config['uiScale_' + page] = nv;
                  return window.FishDatabase.saveSettings(s);
                }).catch(() => {});
              }
            } catch (_) {}
            applyEditorUiScale(page, nv);
            updateEditorTrackFill(slider);
          });
        } else {
          try { slider.value = String(v); } catch (_) {}
          updateEditorTrackFill(slider);
        }
      }
      if (label) label.textContent = v + '%';
      // Validate stored theme id against supported palette list.
      try {
        const cur = localStorage.getItem('oft_theme') || 'default';
        const isKnown = EDITOR_STUDIO_THEMES.some(t => t.id === cur);
        if (!isKnown) {
          localStorage.setItem('oft_theme', 'default');
          document.documentElement.removeAttribute('data-theme');
        }
        const metaTheme = document.querySelector('meta[name="theme-color"]');
        if (metaTheme) {
          const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg-canvas').trim();
          if (bg) metaTheme.setAttribute('content', bg);
        }
      } catch (_) {}
    }

    async function updateEditorStorageUI() {
      const statusEl = document.getElementById('editor-settings-storage-status');
      const fillEl = document.getElementById('editor-settings-storage-fill');
      if (!statusEl && !fillEl) return;
      function fmt(b) {
        if (typeof b !== 'number' || isNaN(b) || b <= 0) return '0 MB';
        const mb = b / (1024 * 1024);
        if (mb < 1024) return mb.toFixed(1) + ' MB';
        return (mb / 1024).toFixed(2) + ' GB';
      }
      try {
        if (!window.FishDatabase || typeof window.FishDatabase.checkStoragePersistence !== 'function') {
          if (statusEl) statusEl.textContent = 'Storage ready';
          if (fillEl) fillEl.style.width = '0%';
          return;
        }
        const info = await window.FishDatabase.checkStoragePersistence();
        if (info && info.usage && info.quota) {
          const pct = (info.usage / info.quota) * 100;
          if (statusEl) statusEl.textContent = fmt(info.usage) + ' of ' + fmt(info.quota) + ' • ' + pct.toFixed(1) + '%';
          if (fillEl) fillEl.style.width = Math.max(0, Math.min(100, pct)).toFixed(1) + '%';
        } else if (info && info.usage) {
          if (statusEl) statusEl.textContent = fmt(info.usage) + ' used';
          if (fillEl) fillEl.style.width = '0%';
        } else {
          if (statusEl) statusEl.textContent = 'Storage ready';
          if (fillEl) fillEl.style.width = '0%';
        }
      } catch (_) {
        if (statusEl) statusEl.textContent = 'Storage ready';
      }
    }
    function applyTabletSplitViewSetting(enabled) {
      const isEnabled = enabled !== false;
      const forceMobile = !isEnabled;
      document.documentElement.classList.toggle('force-mobile-view', forceMobile);
      if (document.body) document.body.classList.toggle('force-mobile-view', forceMobile);
      try {
        localStorage.setItem('oft_tablet_split_view', isEnabled ? 'true' : 'false');
        localStorage.setItem('oft_always_mobile', forceMobile ? 'true' : 'false');
      } catch (_) {}
      try {
        if (window.FishDatabase && typeof window.FishDatabase.getSettings === 'function') {
          window.FishDatabase.getSettings().then(s => {
            s = s || {};
            s.config = s.config || {};
            s.config.alwaysMobile = forceMobile;
            s.config.tabletSplitView = isEnabled;
            return window.FishDatabase.saveSettings(s);
          }).catch(() => {});
        }
      } catch (_) {}
      const valLabel = document.getElementById('tablet-view-val');
      if (valLabel) valLabel.textContent = isEnabled ? 'Enabled' : 'Disabled';
      const dd = document.getElementById('dropdown-tablet-view');
      if (dd) {
        dd.dataset.value = isEnabled ? 'true' : 'false';
        const labelSpan = dd.querySelector('.custom-dropdown-label');
        if (labelSpan) labelSpan.textContent = isEnabled ? 'Enabled' : 'Disabled';
        dd.querySelectorAll('.custom-dropdown-item').forEach(it => {
          it.classList.toggle('is-selected', it.dataset.val === (isEnabled ? 'true' : 'false'));
        });
      }
      window.dispatchEvent(new Event('resize'));
      if (typeof fitPreviewCanvasBox === 'function') {
        fitPreviewCanvasBox();
      }
    }
    window.applyTabletSplitViewSetting = applyTabletSplitViewSetting;

    // Initialize Always Mobile / Tablet Split View preference early
    try {
      const savedAlwaysMobile = localStorage.getItem('oft_always_mobile');
      const savedTabletPref = localStorage.getItem('oft_tablet_split_view');
      const shouldForceMobile = savedAlwaysMobile === 'true' || (savedAlwaysMobile === null && savedTabletPref === 'false');
      if (shouldForceMobile) {
        document.documentElement.classList.add('force-mobile-view');
        if (document.body) document.body.classList.add('force-mobile-view');
      } else if (savedAlwaysMobile === null && savedTabletPref === null && window.FishDatabase && typeof window.FishDatabase.getSettings === 'function') {
        window.FishDatabase.getSettings().then(s => {
          if (s && s.config) {
            const fm = s.config.alwaysMobile === true || s.config.tabletSplitView === false;
            if (fm) {
              applyTabletSplitViewSetting(false);
            }
          }
        }).catch(() => {});
      }
    } catch (_) {}

    window.renderEditorThemePicker = renderEditorThemePicker;
    window.detectEditorUiScalePage = detectEditorUiScalePage;
    window.clampEditorUiScale = clampEditorUiScale;
    window.getEditorUiScale = getEditorUiScale;
    window.applyEditorUiScale = applyEditorUiScale;
    window.initEditorUiScaleSlider = initEditorUiScaleSlider;
    window.updateEditorStorageUI = updateEditorStorageUI;

    // Save project settings action (persisting to FishDatabase & live updating Canvas and Timeline)
    async function saveProjectSettingsAction() {
      const modal = document.getElementById('modal-project-settings');
      if (!modal) return;

      const selectedRatio = modal.querySelector('.modal-aspect-grid .aspect-ratio-frame.is-selected')?.dataset.val || '16:9';
      let selectedRes = '';
      if (selectedRatio === 'Custom') {
        const wVal = (document.getElementById('custom-res-w') || document.getElementById('settings-custom-res-w'))?.value;
        const hVal = (document.getElementById('custom-res-h') || document.getElementById('settings-custom-res-h'))?.value;
        const w = parseInt(wVal, 10);
        const h = parseInt(hVal, 10);
        if (isNaN(w) || isNaN(h) || w <= 0 || h <= 0) {
          if (typeof showEditorToast === 'function') {
            showEditorToast('Invalid custom resolution. Enter valid width and height values.', 3000, 'error');
          }
          return;
        }
        selectedRes = `${w}x${h}`;
      } else {
        selectedRes = document.getElementById('dropdown-resolution')?.dataset.value;
        if (!selectedRes) {
          if (typeof showEditorToast === 'function') {
            showEditorToast('Please select a valid project resolution.', 3000, 'error');
          }
          return;
        }
      }
      const selectedFps = parseInt(document.getElementById('input-fps')?.value || document.getElementById('settings-input-fps')?.value || document.getElementById('dropdown-fps')?.dataset.value || '60', 10);
      const selectedDur = parseFloat(document.getElementById('dropdown-duration')?.dataset.value || '5');
      const selectedBg = modal.querySelector('.modal-color-swatches .modal-color-swatch.is-selected')?.dataset.val || 'transparent';
      const selectedMbAngle = parseFloat(document.getElementById('dropdown-mb-shutter-angle')?.dataset.value || '180');
      const rawMbPhaseVal = document.getElementById('dropdown-mb-shutter-phase')?.dataset.value;
      const parsedMbPhaseVal = parseFloat(rawMbPhaseVal !== undefined && rawMbPhaseVal !== '' ? rawMbPhaseVal : '0');
      const selectedMbPhase = !isNaN(parsedMbPhaseVal) ? parsedMbPhaseVal : 0;
      const selectedMbSamples = parseInt(document.getElementById('dropdown-mb-samples')?.dataset.value || '16', 10);
      const selected3dEngine = document.getElementById('dropdown-3d-engine')?.dataset.value || 'classic';
      const selectedAO = document.getElementById('dropdown-ambient-occlusion')?.dataset.value || 'disabled';
      const selectedShadowQuality = document.getElementById('dropdown-shadow-quality')?.dataset.value || 'disabled';
      const selectedEnableReflection = Boolean(document.getElementById('toggle-enable-reflection')?.classList.contains('is-active'));
      const envTriggerBtn = document.getElementById('btn-settings-environment-picker');
      const selectedEnvMediaId = (envTriggerBtn && envTriggerBtn.dataset.mediaId) ? envTriggerBtn.dataset.mediaId : null;
      const selectedEnvName = (envTriggerBtn && envTriggerBtn.dataset.mediaName) ? envTriggerBtn.dataset.mediaName : '';

      if (currentActivePrecomp) {
        currentActivePrecomp.aspectRatio = selectedRatio;
        currentActivePrecomp.resolution = selectedRes;
        currentActivePrecomp.fps = selectedFps;
        currentActivePrecomp.durationSec = selectedDur;
        currentActivePrecomp.bgColor = selectedBg;
        currentActivePrecomp.motionBlur = (currentActivePrecomp.motionBlur && typeof currentActivePrecomp.motionBlur === 'object')
          ? currentActivePrecomp.motionBlur
          : {};
        currentActivePrecomp.motionBlur.shutterAngle = selectedMbAngle;
        currentActivePrecomp.motionBlur.shutterPhase = selectedMbPhase;
        currentActivePrecomp.motionBlur.samples = selectedMbSamples;

        currentActivePrecomp.threeDEngine = selected3dEngine;
        currentActivePrecomp.ambientOcclusion = selectedAO;
        currentActivePrecomp.shadowQuality = selectedShadowQuality;
        currentActivePrecomp.enableReflection = selectedEnableReflection;
        currentActivePrecomp.environmentMediaId = selectedEnvMediaId;
        currentActivePrecomp.environmentName = selectedEnvName;
        if (typeof window.syncProjectEnvironmentTexture === 'function') {
          window.syncProjectEnvironmentTexture();
        }
        if (typeof window.refreshImported3DModelsGrid === 'function') {
          window.refreshImported3DModelsGrid();
        }

        const baseDims = window.getProjectDimensions(selectedRes, selectedRatio);
        currentActivePrecomp.mediaWidth = baseDims[0];
        currentActivePrecomp.mediaHeight = baseDims[1];
        currentActivePrecomp.scaleW = baseDims[0];
        currentActivePrecomp.scaleH = baseDims[1];
        currentActivePrecomp._precompBufferCanvas = null;
        currentActivePrecomp._dirty = true;

        const pps = window.currentPixelsPerSecond || 80;
        currentActivePrecomp.widthPx = Math.round(selectedDur * pps);

        if (window.PreviewCacheManager) {
          window.PreviewCacheManager.clearCompCache(currentActivePrecomp.id);
          window.PreviewCacheManager.setFps(selectedFps);
        }

        window.currentTimelineFps = selectedFps;
        if (typeof window.setTimelineFps === 'function') {
          window.setTimelineFps(selectedFps);
        }
        if (typeof window.updateTimelineDuration === 'function') {
          window.updateTimelineDuration(true);
        }
        if (typeof fitPreviewCanvasBox === 'function') {
          fitPreviewCanvasBox();
        }
        if (typeof window.syncInspectorState === 'function') {
          window.syncInspectorState();
        }
        if (typeof window.syncTextControllerUI === 'function') {
          window.syncTextControllerUI();
        }
        if (typeof redrawComposition === 'function') {
          redrawComposition('savePrecompSettings');
          redrawComposition('engineChange');
        }
        if (typeof renderTimelineLayers === 'function') {
          renderTimelineLayers();
        }
        if (window.Modal) {
          window.Modal.close();
        }
        await saveCurrentProjectLayers(true);
        return;
      }

      const selectedMaxUndo = parseInt(document.getElementById('dropdown-max-undo')?.dataset.value || '30', 10);
      const selectedIdle = document.getElementById('dropdown-idle-caching')?.dataset.value === 'true';

      currentProjectState.aspectRatio = selectedRatio;
      currentProjectState.resolution = selectedRes;
      currentProjectState.fps = selectedFps;
      currentProjectState.defaultDuration = selectedDur;
      currentProjectState.maxUndo = selectedMaxUndo;
      currentProjectState.idleCache = selectedIdle;
      currentProjectState.bgColor = selectedBg;
      currentProjectState.threeDEngine = selected3dEngine;
      currentProjectState.ambientOcclusion = selectedAO;
      currentProjectState.shadowQuality = selectedShadowQuality;
      currentProjectState.enableReflection = selectedEnableReflection;
      currentProjectState.environmentMediaId = selectedEnvMediaId;
      currentProjectState.environmentName = selectedEnvName;
      if (typeof window.syncProjectEnvironmentTexture === 'function') {
        window.syncProjectEnvironmentTexture();
      }
      if (typeof window.refreshImported3DModelsGrid === 'function') {
        window.refreshImported3DModelsGrid();
      }
      currentProjectState.motionBlur = currentProjectState.motionBlur || {};
      currentProjectState.motionBlur.shutterAngle = selectedMbAngle;
      currentProjectState.motionBlur.shutterPhase = selectedMbPhase;
      currentProjectState.motionBlur.samples = selectedMbSamples;

      if (window.UndoRedoManager) {
        window.UndoRedoManager.setMaxSteps(selectedMaxUndo);
      }
      try {
        localStorage.setItem('oft_max_undo', String(selectedMaxUndo));
        localStorage.setItem('oft_idle_cache', selectedIdle ? 'true' : 'false');
        const tabletSplitDdVal = document.getElementById('dropdown-tablet-view')?.dataset.value;
        if (tabletSplitDdVal !== undefined) {
          applyTabletSplitViewSetting(tabletSplitDdVal !== 'false');
        }
      } catch (_) {}

      window.currentTimelineFps = selectedFps;
      if (window.PreviewCacheManager) {
        window.PreviewCacheManager.setFps(selectedFps);
        window.PreviewCacheManager.setIdleCacheEnabled(selectedIdle);
      }

      // 1. Close Modal immediately for instantaneous UX feedback
      if (window.Modal) {
        window.Modal.close();
      }

      // 2. Synchronize URL query params
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('aspect', selectedRatio);
        url.searchParams.set('resolution', selectedRes);
        url.searchParams.set('fps', String(selectedFps));
        url.searchParams.set('duration', String(selectedDur));
        url.searchParams.set('bg', selectedBg);
        window.history.replaceState({ modalOpen: false }, '', url.toString());
      } catch (_) {}

      setTimeout(() => {
        // 3. Apply to Preview Canvas
        if (typeof updatePreviewCanvas === 'function') {
          updatePreviewCanvas(selectedRatio, selectedRes, selectedFps, selectedBg);
        } else if (typeof window.updatePreviewCanvas === 'function') {
          window.updatePreviewCanvas(selectedRatio, selectedRes, selectedFps, selectedBg);
        }

        // 4. Apply to Timeline
        window.currentTimelineFps = selectedFps;
        if (typeof window.setTimelineFps === 'function') {
          window.setTimelineFps(selectedFps);
        }
        if (typeof window.updateTimelineDuration === 'function') {
          window.updateTimelineDuration(true);
        }
        if (window.PreviewCacheManager) {
          window.PreviewCacheManager.clearAll();
        }
        if (typeof invalidateEffectivePropsCache === 'function') {
          invalidateEffectivePropsCache();
        }
        if (typeof window.syncAddLightButtons === 'function') {
          window.syncAddLightButtons();
        }
        if (typeof window.syncInspectorState === 'function') {
          window.syncInspectorState();
        }
        if (typeof window.syncTextControllerUI === 'function') {
          window.syncTextControllerUI();
        }
        if (typeof redrawComposition === 'function') {
          redrawComposition('saveProjectSettings');
          redrawComposition('engineChange');
        }

        // 5. Asynchronously persist to FishDatabase in background without blocking UI
        if (currentProjectState.id && window.FishDatabase) {
          window.FishDatabase.getProject(currentProjectState.id).then(proj => {
            if (proj) {
              proj.aspectRatio = selectedRatio;
              proj.resolution = selectedRes;
              proj.fps = String(selectedFps);
              proj.defaultDuration = selectedDur;
              proj.bgColor = selectedBg;
              proj.threeDEngine = selected3dEngine;
              proj.ambientOcclusion = selectedAO;
              proj.shadowQuality = selectedShadowQuality;
              proj.enableReflection = selectedEnableReflection;
              proj.environmentMediaId = selectedEnvMediaId;
              proj.environmentName = selectedEnvName;
              if (currentProjectState.motionBlur) {
                proj.motionBlur = (window.UndoRedoManager && window.UndoRedoManager._safeClone ? window.UndoRedoManager._safeClone(currentProjectState.motionBlur) : (Array.isArray(currentProjectState.motionBlur) ? [] : {}));
              }
              return window.FishDatabase.saveProject(proj);
            } else {
              const safeRootLayers = resolveRootProjectLayers();
              return window.FishDatabase.saveProject(Object.assign({}, currentProjectState, { layers: safeRootLayers }));
            }
          }).catch(() => {
            try {
              const safeRootLayers = resolveRootProjectLayers();
              window.FishDatabase.saveProject(Object.assign({}, currentProjectState, { layers: safeRootLayers })).catch(() => {});
            } catch (_) {}
          });
        }
      }, 16);
    }
    window.saveProjectSettingsAction = saveProjectSettingsAction;

    // ── Debug State Helper: Multi-Layer Fetch & Duration Analysis ──────────────
    window.getSelectedLayerDebugState = function() {
      const host = window;
      const pState = host.currentProjectState || (window.parent && window.parent.currentProjectState);
      const layers = (pState && pState.layers) || [];

      // Collect all selected layer IDs (supports single & multi-selection)
      const selectedIds = new Set();
      const selIdsSource = host.selectedLayerIds || (window.parent && window.parent.selectedLayerIds);
      if (selIdsSource) {
        if (typeof selIdsSource.forEach === 'function') {
          selIdsSource.forEach(id => { if (id) selectedIds.add(id); });
        } else if (Array.isArray(selIdsSource)) {
          selIdsSource.forEach(id => { if (id) selectedIds.add(id); });
        }
      }
      const selIdSingle = host.selectedLayerId || (window.parent && window.parent.selectedLayerId);
      if (selIdSingle) {
        selectedIds.add(selIdSingle);
      }

      const selectedLayers = layers.filter(l => selectedIds.has(l.id));
      if (selectedLayers.length === 0) return null;

      // Project FPS & Timing
      const fps = (typeof host.getProjectFps === 'function')
        ? host.getProjectFps()
        : (window.parent && typeof window.parent.getProjectFps === 'function')
          ? window.parent.getProjectFps()
          : (parseInt(pState && pState.fps, 10) || 60);

      const pps = host.currentPixelsPerSecond || (window.parent && window.parent.currentPixelsPerSecond) || 80;
      const timelinePanX = (host.timelinePanX !== undefined)
        ? host.timelinePanX
        : (window.parent && window.parent.timelinePanX !== undefined ? window.parent.timelinePanX : 0);
      const currentPanX = Math.min(0, timelinePanX);

      const currentSecRaw = (typeof host.getCurrentPlayheadTime === 'function')
        ? host.getCurrentPlayheadTime()
        : (window.parent && typeof window.parent.getCurrentPlayheadTime === 'function')
          ? window.parent.getCurrentPlayheadTime()
          : (host.currentSec !== undefined)
            ? host.currentSec
            : Math.max(0, -currentPanX) / pps;

      const currentPlayheadSec = Number(currentSecRaw.toFixed(4));
      const currentPlayheadFrame = Math.round(currentPlayheadSec * fps);

      // Sort selected layers by timeline startSec ascending
      const sortedLayers = [...selectedLayers].sort((a, b) => {
        const startA = a.startSec !== undefined ? Number(a.startSec) : ((Number(a.startPx) || 0) / pps);
        const startB = b.startSec !== undefined ? Number(b.startSec) : ((Number(b.startPx) || 0) / pps);
        return startA - startB;
      });

      // Timecode helper
      function formatTimecode(frame, rate) {
        const totalSec = Math.max(0, Math.floor(frame / rate));
        const f = Math.max(0, frame % rate);
        const h = String(Math.floor(totalSec / 3600)).padStart(2, '0');
        const m = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
        const s = String(totalSec % 60).padStart(2, '0');
        return `${h}:${m}:${s}:${String(f).padStart(2, '0')}`;
      }

      // Compute sequential & span timing
      let concatenatedTotalSec = 0;
      let concatenatedTotalFrames = 0;
      let earliestSpanStartSec = Infinity;
      let latestSpanEndSec = -Infinity;

      const layersTimeline = sortedLayers.map((l, index) => {
        const startSec = l.startSec !== undefined ? Number(l.startSec) : ((Number(l.startPx) || 0) / pps);
        const durSec = l.durationSec !== undefined ? Number(l.durationSec) : ((Number(l.widthPx) || 400) / pps);
        const endSec = startSec + durSec;
        const startFrame = Math.round(startSec * fps);
        const durFrames = Math.round(durSec * fps);
        const endFrame = startFrame + durFrames;

        if (startSec < earliestSpanStartSec) earliestSpanStartSec = startSec;
        if (endSec > latestSpanEndSec) latestSpanEndSec = endSec;

        const seqStartSec = concatenatedTotalSec;
        const seqEndSec = seqStartSec + durSec;
        const seqStartFrame = concatenatedTotalFrames;
        const seqEndFrame = seqStartFrame + durFrames;

        concatenatedTotalSec += durSec;
        concatenatedTotalFrames += durFrames;

        const isCurrentInside = (currentPlayheadSec >= startSec && currentPlayheadSec <= endSec);
        const localSec = currentPlayheadSec - startSec;
        const localFrame = Math.round(localSec * fps);
        const localProgress = durSec > 0
          ? Math.max(0, Math.min(100, (localSec / durSec) * 100)).toFixed(2) + '%'
          : '0%';

        const width = Math.round(Math.abs(l.mediaWidth || l.scaleW || l.widthPx || 1920));
        const height = Math.round(Math.abs(l.mediaHeight || l.scaleH || 1080));

        const clampedLocalSec = Math.max(0, Math.min(durSec, localSec));
        const clampedLocalFrame = Math.max(0, Math.min(durFrames, localFrame));
        const posInConcatenatedSec = seqStartSec + clampedLocalSec;
        const posInConcatenatedFrame = seqStartFrame + clampedLocalFrame;
        const posInConcatenatedProgress = (concatenatedTotalSec + durSec) > 0
          ? ((posInConcatenatedSec / (seqEndSec || 1)) * 100).toFixed(2) + '%'
          : '0%';

        return {
          index,
          id: l.id,
          name: l.name || `Layer ${index + 1}`,
          type: l.type || 'unknown',
          dimensions: {
            width,
            height,
            scaleW: l.scaleW !== undefined ? l.scaleW : 1,
            scaleH: l.scaleH !== undefined ? l.scaleH : 1
          },
          timeline: {
            startSec: Number(startSec.toFixed(3)),
            durationSec: Number(durSec.toFixed(3)),
            endSec: Number(endSec.toFixed(3)),
            startFrame,
            durationFrames: durFrames,
            endFrame
          },
          concatenatedSequence: {
            seqStartSec: Number(seqStartSec.toFixed(3)),
            seqDurationSec: Number(durSec.toFixed(3)),
            seqEndSec: Number(seqEndSec.toFixed(3)),
            seqStartFrame,
            seqDurationFrames: durFrames,
            seqEndFrame
          },
          playhead: {
            isCurrentFrameInside: isCurrentInside,
            localSec: Number(localSec.toFixed(3)),
            localFrame,
            localProgressPercent: localProgress,
            positionInConcatenated: isCurrentInside ? {
              sec: Number(posInConcatenatedSec.toFixed(3)),
              frame: posInConcatenatedFrame,
              progressPercent: concatenatedTotalSec > 0
                ? ((posInConcatenatedSec / concatenatedTotalSec) * 100).toFixed(2) + '%'
                : '0%'
            } : null
          }
        };
      });

      if (earliestSpanStartSec === Infinity) earliestSpanStartSec = 0;
      if (latestSpanEndSec === -Infinity) latestSpanEndSec = 0;
      const spanDurationSec = Math.max(0, latestSpanEndSec - earliestSpanStartSec);
      const spanDurationFrames = Math.round(spanDurationSec * fps);
      const spanCurrentSec = currentPlayheadSec - earliestSpanStartSec;
      const spanCurrentFrame = currentPlayheadFrame - Math.round(earliestSpanStartSec * fps);
      const spanProgressPercent = spanDurationSec > 0
        ? Math.max(0, Math.min(100, (spanCurrentSec / spanDurationSec) * 100)).toFixed(2) + '%'
        : '0%';

      // Determine active layers and sequence playhead position
      const activeLayers = layersTimeline.filter(item => item.playhead.isCurrentFrameInside);
      let primaryActiveLayer = activeLayers.length > 0 ? activeLayers[activeLayers.length - 1] : null;
      let seqCurrentSec = 0;
      let seqCurrentFrame = 0;
      let playheadStatus = '';

      if (primaryActiveLayer) {
        const clampedLocalSec = Math.max(0, Math.min(primaryActiveLayer.timeline.durationSec, primaryActiveLayer.playhead.localSec));
        const clampedLocalFrame = Math.max(0, Math.min(primaryActiveLayer.timeline.durationFrames, primaryActiveLayer.playhead.localFrame));
        seqCurrentSec = primaryActiveLayer.concatenatedSequence.seqStartSec + clampedLocalSec;
        seqCurrentFrame = primaryActiveLayer.concatenatedSequence.seqStartFrame + clampedLocalFrame;
        const progressInSeq = concatenatedTotalSec > 0
          ? ((seqCurrentSec / concatenatedTotalSec) * 100).toFixed(1) + '%'
          : '0%';
        playheadStatus = `In "${primaryActiveLayer.name}" (layer ${primaryActiveLayer.index + 1}/${sortedLayers.length}), frame ${clampedLocalFrame}/${primaryActiveLayer.timeline.durationFrames} | Sequence: frame ${seqCurrentFrame}/${concatenatedTotalFrames} (${progressInSeq})`;
      } else if (currentPlayheadSec < earliestSpanStartSec) {
        seqCurrentSec = 0;
        seqCurrentFrame = 0;
        const offsetSec = (earliestSpanStartSec - currentPlayheadSec).toFixed(3);
        const offsetFrames = Math.round((earliestSpanStartSec - currentPlayheadSec) * fps);
        playheadStatus = `Before selected layers span (-${offsetSec}s / -${offsetFrames}f)`;
      } else if (currentPlayheadSec > latestSpanEndSec) {
        seqCurrentSec = concatenatedTotalSec;
        seqCurrentFrame = concatenatedTotalFrames;
        const offsetSec = (currentPlayheadSec - latestSpanEndSec).toFixed(3);
        const offsetFrames = Math.round((currentPlayheadSec - latestSpanEndSec) * fps);
        playheadStatus = `After selected layers span (+${offsetSec}s / +${offsetFrames}f)`;
      } else {
        let prev = null;
        for (const item of layersTimeline) {
          if (item.timeline.endSec <= currentPlayheadSec) prev = item;
        }
        if (prev) {
          seqCurrentSec = prev.concatenatedSequence.seqEndSec;
          seqCurrentFrame = prev.concatenatedSequence.seqEndFrame;
          playheadStatus = `In timeline gap after "${prev.name}"`;
        } else {
          seqCurrentSec = 0;
          seqCurrentFrame = 0;
          playheadStatus = 'In timeline gap before layers';
        }
      }

      const seqProgressPercent = concatenatedTotalSec > 0
        ? Math.max(0, Math.min(100, (seqCurrentSec / concatenatedTotalSec) * 100)).toFixed(2) + '%'
        : '0%';

      // Sanitize layer properties (strip heavy binary fields, keep all keyframes, effects, etc.)
      const SKIP_KEYS = new Set(['dataUrl', 'thumbUrl', 'audioPcmData', '_precompBufferCanvas',
                                  '_cachedImageBitmap', '_bitmapCache']);
      const cleanLayers = sortedLayers.map(layer => {
        const clone = {};
        for (const k of Object.keys(layer)) {
          if (SKIP_KEYS.has(k)) {
            clone[k] = '[omitted]';
          } else if (layer[k] && typeof layer[k] === 'object' && !Array.isArray(layer[k]) &&
                     !(layer[k] instanceof HTMLElement) &&
                     !(layer[k] instanceof HTMLCanvasElement)) {
            try { clone[k] = (window.UndoRedoManager && window.UndoRedoManager._safeClone ? window.UndoRedoManager._safeClone(layer[k]) : (Array.isArray(layer[k]) ? [] : {})); } catch (_) { clone[k] = String(layer[k]); }
          } else if (Array.isArray(layer[k])) {
            try { clone[k] = (window.UndoRedoManager && window.UndoRedoManager._safeClone ? window.UndoRedoManager._safeClone(layer[k]) : (Array.isArray(layer[k]) ? [] : {})); } catch (_) { clone[k] = '[array]'; }
          } else {
            clone[k] = layer[k];
          }
        }
        return clone;
      });

      const analysis = {
        selectedLayersCount: sortedLayers.length,
        projectFps: fps,
        currentPlayhead: {
          sec: currentPlayheadSec,
          frame: currentPlayheadFrame,
          timecode: formatTimecode(currentPlayheadFrame, fps)
        },
        concatenatedDuration: {
          totalDurationSec: Number(concatenatedTotalSec.toFixed(3)),
          totalDurationFrames: concatenatedTotalFrames,
          currentPositionSec: Number(seqCurrentSec.toFixed(3)),
          currentPositionFrame: seqCurrentFrame,
          progressPercent: seqProgressPercent,
          activeLayerIndex: primaryActiveLayer ? primaryActiveLayer.index : null,
          activeLayerName: primaryActiveLayer ? primaryActiveLayer.name : null,
          activeLayers: activeLayers.map(a => ({ index: a.index, name: a.name })),
          status: playheadStatus
        },
        timelineSpan: {
          earliestStartSec: Number(earliestSpanStartSec.toFixed(3)),
          latestEndSec: Number(latestSpanEndSec.toFixed(3)),
          totalDurationSec: Number(spanDurationSec.toFixed(3)),
          totalDurationFrames: spanDurationFrames,
          currentOffsetSec: Number(spanCurrentSec.toFixed(3)),
          currentOffsetFrame: spanCurrentFrame,
          progressPercent: spanProgressPercent
        },
        layersOverview: layersTimeline
      };

      const cleanPayload = {
        analysis,
        layers: cleanLayers
      };

      return {
        layer: sortedLayers[0],
        layers: sortedLayers,
        clean: cleanPayload,
        cleanLayers,
        analysis,
        playheadStatus
      };
    };

    // If debug card DOM elements exist locally in main window, bind them
    (function initDebugCard() {
      const fetchBtn = document.getElementById('btn-debug-fetch-layer');
      const copyBtn  = document.getElementById('btn-debug-copy-layer');
      const output   = document.getElementById('debug-layer-output');
      const status   = document.getElementById('debug-layer-status');
      if (!fetchBtn || !output) return;

      fetchBtn.addEventListener('click', () => {
        const res = window.getSelectedLayerDebugState();
        if (!res || !res.layers || res.layers.length === 0) {
          output.value = '';
          if (status) status.textContent = '⚠ No layer selected — select one or more layers on the timeline first.';
          return;
        }
        try {
          output.value = JSON.stringify(res.clean, null, 2);
          if (status) {
            const an = res.analysis;
            if (an && an.selectedLayersCount > 1) {
              status.textContent = `✓ Fetched ${an.selectedLayersCount} layers | Combined: ${an.concatenatedDuration.totalDurationSec}s (${an.concatenatedDuration.totalDurationFrames}f) | ${an.concatenatedDuration.status}`;
            } else if (an && an.selectedLayersCount === 1) {
              const l0 = an.layersOverview[0];
              status.textContent = `✓ Fetched: ${l0.name} (${l0.type}) | Dur: ${l0.timeline.durationSec}s (${l0.timeline.durationFrames}f) | Frame ${l0.playhead.localFrame}/${l0.timeline.durationFrames}`;
            } else {
              status.textContent = `✓ Fetched: ${res.layer.name || res.layer.id}`;
            }
          }
        } catch (e) {
          output.value = String(e);
          if (status) status.textContent = '✗ Serialization error';
        }
      });

      if (copyBtn) {
        copyBtn.addEventListener('click', () => {
          if (!output.value) {
            if (status) status.textContent = '⚠ Nothing to copy — fetch layer(s) first.';
            return;
          }
          try {
            navigator.clipboard.writeText(output.value).then(() => {
              if (status) status.textContent = '✓ Copied to clipboard!';
              copyBtn.style.color = 'var(--color-primary)';
              setTimeout(() => {
                if (status) status.textContent = '';
                copyBtn.style.color = '';
              }, 1800);
            });
          } catch (_) {
            output.select();
            document.execCommand('copy');
            if (status) status.textContent = '✓ Copied (fallback)';
          }
        });
      }
    })();
    // ─────────────────────────────────────────────────────────────────────────

    // URL Query Params & FishDatabase project loader
    (async function initEditorParams() {
      const params = new URLSearchParams(window.location.search);
      const idParam = params.get('id');
      const nameParam = params.get('name');
      const aspectParam = params.get('aspect');
      const resParam = params.get('resolution');
      const fpsParam = params.get('fps');
      const durParam = params.get('duration');
      const bgParam = params.get('bg');
      const nameInput = document.getElementById('editor-project-name');

      // Fast synchronous cache discovery to immediately show project title & prevent 30s placeholder freeze
      let fastProject = null;
      if (idParam) {
        try {
          const backupRaw = localStorage.getItem('oft_active_project_backup_' + idParam);
          if (backupRaw) fastProject = JSON.parse(backupRaw);
          if (!fastProject) {
            const rawProjects = localStorage.getItem('fishtools_projects');
            if (rawProjects) {
              const list = JSON.parse(rawProjects);
              if (Array.isArray(list)) {
                fastProject = list.find(p => p && p.id === idParam) || null;
              }
            }
          }
        } catch (_) {}
      }

      const initialProjectName = (fastProject && fastProject.name) || nameParam || '';
      if (nameInput && initialProjectName) {
        nameInput.value = initialProjectName;
        document.title = `${initialProjectName} - OpenFishTools Studio`;
      if (window.OFTSNative && typeof window.OFTSNative.setWindowTitle === 'function') {
        window.OFTSNative.setWindowTitle(initialProjectName);
      }
      }
      const loadingTitleEl = document.getElementById('editor-loading-title');
      if (loadingTitleEl && initialProjectName) {
        loadingTitleEl.textContent = `Loading "${initialProjectName}"...`;
      }

      // Clean up all non-essential studio caches in background (non-blocking, deferred)
      if (typeof window.cleanupAllStudioCaches === 'function') {
        setTimeout(() => {
          window.cleanupAllStudioCaches('project_open').catch(() => {});
        }, 1000);
      }

      let dbLoadError = null;
      const dbProjectPromise = (idParam && window.FishDatabase)
        ? window.FishDatabase.getProject(idParam).catch(err => {
            dbLoadError = err || new Error('Database getProject error');
            return null;
          })
        : Promise.resolve(null);

      try {
        // Ensure all editor subsystem scripts (up to desktop.js / extension-manager.js) have executed
        if (document.readyState === 'loading') {
          await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
        }

        // Only treat fastProject as a full project if it actually carries a layers array (never use Stage-3 metadata stub!)
        let currentProject = (fastProject && Array.isArray(fastProject.layers)) ? fastProject : null;
        if (idParam && window.FishDatabase) {
          const dbProj = await dbProjectPromise;
          if (dbProj) {
            currentProject = dbProj;
          }
          // Fallback 1: check active project backup in localStorage (must contain layers array)
          if (!currentProject && idParam) {
            try {
              const backupRaw = localStorage.getItem('oft_active_project_backup_' + idParam);
              if (backupRaw) {
                const parsedBk = JSON.parse(backupRaw);
                if (parsedBk && Array.isArray(parsedBk.layers)) {
                  currentProject = parsedBk;
                }
              }
            } catch (_) {}
          }
          // Fallback 2: check emergency layers snapshot
          if (!currentProject && idParam) {
            try {
              const snapRaw = localStorage.getItem('fishtool_emergency_layers');
              if (snapRaw) {
                const snap = JSON.parse(snapRaw);
                if (snap && snap.projectId === idParam && Array.isArray(snap.layers)) {
                  currentProject = {
                    id: idParam,
                    name: (fastProject && fastProject.name) || nameParam || 'Project',
                    aspectRatio: (fastProject && fastProject.aspectRatio) || aspectParam || '16:9',
                    resolution: (fastProject && fastProject.resolution) || resParam || '1080p',
                    fps: (fastProject && fastProject.fps) || fpsParam || '60',
                    bgColor: (fastProject && fastProject.bgColor) || bgParam || 'transparent',
                    threeDEngine: snap.threeDEngine || 'classic',
                    ambientOcclusion: snap.ambientOcclusion || 'disabled',
                    shadowQuality: snap.shadowQuality || 'disabled',
                    enableReflection: Boolean(snap.enableReflection),
                    environmentMediaId: snap.environmentMediaId || null,
                    environmentName: snap.environmentName || '',
                    motionBlur: snap.motionBlur,
                    markerNames: snap.markerNames,
                    previewCacheEnabled: snap.previewCacheEnabled,
                    layers: snap.layers
                  };
                }
              }
            } catch (_) {}
          }

          if (dbLoadError && !currentProject) {
            // getProject threw a DB error: toast error and NEVER overwrite the existing project ID with layers: []!
            _projectLoadFailed = true;
            console.error('[Editor] Database error while loading project:', dbLoadError);
            if (typeof window.showToast === 'function') {
              window.showToast('Gagal memuat proyek dari database: penyimpanan terkunci atau bermasalah.', 'error');
            }
            currentProject = {
              id: idParam,
              name: (fastProject && fastProject.name) || nameParam || 'Project',
              aspectRatio: (fastProject && fastProject.aspectRatio) || aspectParam || '16:9',
              resolution: (fastProject && fastProject.resolution) || resParam || '1080p',
              fps: (fastProject && fastProject.fps) || fpsParam || '60',
              bgColor: (fastProject && fastProject.bgColor) || bgParam || 'transparent',
              layers: []
            };
          } else if (!currentProject && idParam) {
            // Local project ID in URL genuinely not found in DB
            currentProject = {
              id: idParam,
              name: (fastProject && fastProject.name) || nameParam || (aspectParam || resParam ? 'New_Project' : 'Project'),
              aspectRatio: (fastProject && fastProject.aspectRatio) || aspectParam || '16:9',
              resolution: (fastProject && fastProject.resolution) || resParam || '1080p',
              fps: (fastProject && fastProject.fps) || fpsParam || '60',
              bgColor: (fastProject && fastProject.bgColor) || bgParam || 'transparent',
              layers: []
            };
            if (!fastProject && window.FishDatabase && typeof window.FishDatabase.saveProject === 'function') {
              window.FishDatabase.saveProject(currentProject).catch(() => {});
            }
          } else if (currentProject && !dbProj && Array.isArray(currentProject.layers) && window.FishDatabase && typeof window.FishDatabase.saveProject === 'function') {
            // Re-sync recovered local backup project into database
            window.FishDatabase.saveProject(currentProject).catch(() => {});
          }
        }

      currentProjectState.id = idParam || (currentProject && currentProject.id) || '';
      currentProjectState.source = (currentProject && currentProject.source) || 'local';
      currentProjectState.isTemplate = !!(currentProject && currentProject.isTemplate);

      currentProjectState.name = (currentProject && currentProject.name) || nameParam || 'New_Project';
      currentProjectState.aspectRatio = (currentProject && currentProject.aspectRatio) || aspectParam || '16:9';
      currentProjectState.resolution = (currentProject && currentProject.resolution) || resParam || '1080p';
      // Sync _baseW/_baseH immediately from the loaded project's dimensions BEFORE any resize/updatePreviewCanvas
      // call so stale boot-default 16:9 dimensions never trigger a bogus camera scaleW/scaleH stretch.
      if (typeof window.getProjectDimensions === 'function') {
        const initDims = window.getProjectDimensions(currentProjectState.resolution, currentProjectState.aspectRatio);
        if (initDims && initDims[0] > 0 && initDims[1] > 0) {
          currentProjectState._baseW = initDims[0];
          currentProjectState._baseH = initDims[1];
          currentProjectState.baseW = initDims[0];
          currentProjectState.baseH = initDims[1];
        }
      }
      currentProjectState.fps = parseInt((currentProject && currentProject.fps) || fpsParam || 60, 10);
      currentProjectState.defaultDuration = parseFloat((currentProject && currentProject.defaultDuration) || durParam || 5);
      currentProjectState.bgColor = (currentProject && currentProject.bgColor) || bgParam || 'transparent';
      currentProjectState.layers = (currentProject && Array.isArray(currentProject.layers)) ? currentProject.layers : [];
      // Auto-heal camera layers previously stretched by the boot-default 16:9 -> non-16:9 double-rescale bug
      if (currentProjectState._baseW > 0 && currentProjectState._baseH > 0) {
        const bw = currentProjectState._baseW;
        const bh = currentProjectState._baseH;
        const compAspect = bw / bh;
        const defaultAspect = 16 / 9;
        if (Math.abs(compAspect - defaultAspect) > 0.05) {
          const factor = compAspect / defaultAspect; // e.g. (9/16)/(16/9) = 0.3164
          const knownDistortions = [factor, factor * factor, 1 / factor, 1 / (factor * factor)];
          const healCameras = (list) => {
            if (!Array.isArray(list)) return;
            list.forEach(l => {
              if (!l) return;
              if (l.type === 'camera' && typeof l.scaleW === 'number' && typeof l.scaleH === 'number' && l.scaleW > 0 && l.scaleH > 0) {
                const kfs = l.keyframes || {};
                const hasScaleKf = (Array.isArray(kfs.scaleW) && kfs.scaleW.length > 0) || (Array.isArray(kfs.scaleH) && kfs.scaleH.length > 0);
                if (!hasScaleKf) {
                  const rx = l.scaleW / bw;
                  const ry = l.scaleH / bh;
                  const aniso = rx / ry;
                  if (knownDistortions.some(d => Math.abs(aniso - d) / Math.max(0.01, d) < 0.03)) {
                    const uniformZoom = Math.sqrt(rx * ry);
                    l.scaleW = Number((bw * uniformZoom).toFixed(2));
                    l.scaleH = Number((bh * uniformZoom).toFixed(2));
                  }
                }
              }
              if (Array.isArray(l.layers)) healCameras(l.layers);
            });
          };
          healCameras(currentProjectState.layers);
        }
      }
      const hydrateLayerTrims = (layerList) => {
        if (!Array.isArray(layerList)) return;
        layerList.forEach(l => {
          if (!l) return;
          if (l.userTrimmed || l._userTrimmed) {
            l._userTrimmed = true;
            l.userTrimmed = true;
          }
          if (Array.isArray(l.layers)) hydrateLayerTrims(l.layers);
        });
      };
      hydrateLayerTrims(currentProjectState.layers);
      // Build a recursive mediaId -> layers index across the entire layer tree so nested precomp copies
      // (e.g. Pre-comp 1 copies inside Pre-comp 4) always hydrate from their populated sibling.
      const precompLayersByMediaId = new Map();
      const indexPopulatedPrecomps = (layerList) => {
        if (!Array.isArray(layerList)) return;
        layerList.forEach(l => {
          if (!l) return;
          if (l.type === 'precomp' && l.mediaId && Array.isArray(l.layers) && l.layers.length > 0 && !precompLayersByMediaId.has(l.mediaId)) {
            precompLayersByMediaId.set(l.mediaId, l.layers);
          }
          if (Array.isArray(l.layers)) indexPopulatedPrecomps(l.layers);
        });
      };
      indexPopulatedPrecomps(currentProjectState.layers);
      if (currentProject && Array.isArray(currentProject.media)) {
        currentProject.media.forEach(m => {
          if (m && m.id && Array.isArray(m.layers) && m.layers.length > 0 && !precompLayersByMediaId.has(m.id)) {
            precompLayersByMediaId.set(m.id, m.layers);
          }
        });
      }
      const hydratePrecompLayers = (layerList) => {
        if (!Array.isArray(layerList)) return;
        layerList.forEach(l => {
          if (!l) return;
          if (l.type === 'precomp' && (!Array.isArray(l.layers) || l.layers.length === 0)) {
            if (l.mediaId && precompLayersByMediaId.has(l.mediaId)) {
              l.layers = precompLayersByMediaId.get(l.mediaId);
            }
          }
          if (Array.isArray(l.layers)) hydratePrecompLayers(l.layers);
        });
      };
      hydratePrecompLayers(currentProjectState.layers);
      currentProjectState.beatmarks = (currentProject && Array.isArray(currentProject.beatmarks)) ? currentProject.beatmarks.slice().sort((a, b) => a - b) : [];
      currentProjectState.markerNames = (currentProject && currentProject.markerNames && typeof currentProject.markerNames === 'object') ? { ...currentProject.markerNames } : {};
      currentProjectState.isTemplate = !!(currentProject && currentProject.isTemplate);
      const loadedPps = (currentProject && typeof currentProject.pixelsPerSecond === 'number' && currentProject.pixelsPerSecond > 0) ? currentProject.pixelsPerSecond : 80;
      currentProjectState.pixelsPerSecond = loadedPps;
      if (currentProject && currentProject.motionBlur) {
        currentProjectState.motionBlur = (window.UndoRedoManager && window.UndoRedoManager._safeClone ? window.UndoRedoManager._safeClone(currentProject.motionBlur) : (Array.isArray(currentProject.motionBlur) ? [] : {}));
      } else {
        const storedGlobalMb = (typeof localStorage !== 'undefined') ? (localStorage.getItem('oft_global_motion_blur') === 'true') : false;
        if (!currentProjectState.motionBlur) {
          currentProjectState.motionBlur = {
            enabled: storedGlobalMb,
            shutterAngle: 180,
            shutterPhase: 0,
            samples: 16
          };
        } else if (storedGlobalMb) {
          currentProjectState.motionBlur.enabled = true;
        }
      }
      currentProjectState.threeDEngine = (currentProject && currentProject.threeDEngine) || 'classic';
      currentProjectState.ambientOcclusion = (currentProject && currentProject.ambientOcclusion) || 'disabled';
      currentProjectState.shadowQuality = (currentProject && currentProject.shadowQuality) || 'disabled';
      currentProjectState.enableReflection = Boolean(currentProject && currentProject.enableReflection);
      currentProjectState.environmentMediaId = (currentProject && currentProject.environmentMediaId) || null;
      currentProjectState.environmentName = (currentProject && currentProject.environmentName) || '';
      // Auto-convert legacy precomps (pre-v0.8.6) on project load so existing imported .ofts files
      // immediately recover Advance 3D, Ambient Occlusion, Environment Map, and Motion Blur inside Pre-comps.
      if (window.FishDatabase && typeof window.FishDatabase.migrateLegacyPrecompSettings === 'function') {
        const migratedPrecomps = window.FishDatabase.migrateLegacyPrecompSettings(currentProjectState);
        if (migratedPrecomps > 0 && currentProject && typeof window.FishDatabase.saveProject === 'function') {
          currentProject.layers = currentProjectState.layers;
          window.FishDatabase.saveProject(currentProject).catch(() => {});
        }
      }
      if (currentProject && typeof currentProject.previewCacheEnabled === 'boolean') {
        currentProjectState.previewCacheEnabled = currentProject.previewCacheEnabled;
      } else {
        const storedPreviewCache = localStorage.getItem('oft_preview_cache_enabled');
        if (storedPreviewCache === 'true' || storedPreviewCache === 'false') {
          currentProjectState.previewCacheEnabled = (storedPreviewCache === 'true');
        }
      }
      if (typeof window.syncAddLightButtons === 'function') {
        window.syncAddLightButtons();
      }
      if (typeof window.syncProjectEnvironmentTexture === 'function') {
        window.syncProjectEnvironmentTexture();
      }
      if (typeof window.refreshImported3DModelsGrid === 'function') {
        window.refreshImported3DModelsGrid();
      }
      if (currentProject && Array.isArray(currentProject.customEasingPresets)) {
        currentProjectState.customEasingPresets = currentProject.customEasingPresets;
        try {
          const raw = localStorage.getItem('fishtool_custom_easing_presets');
          const localList = raw ? JSON.parse(raw) : [];
          const merged = Array.isArray(localList) ? [...localList] : [];
          currentProject.customEasingPresets.forEach(item => {
            if (!merged.some(m => m.name === item.name && JSON.stringify(m.easing) === JSON.stringify(item.easing))) {
              merged.push(item);
            }
          });
          localStorage.setItem('fishtool_custom_easing_presets', JSON.stringify(merged));
        } catch (_) {}
      }

      // Sanitize dangling parentId references to non-existent layers
      const existingLayerIdSet = new Set(currentProjectState.layers.map(l => l.id));
      currentProjectState.layers.forEach(l => {
        if (typeof l.opacity === 'number' && l.opacity > 1.0) {
          l.opacity = Number((l.opacity / 100).toFixed(2));
        }
        if (!l.type && (l.shapeType || l.shapeProps || (l.id && (l.id.startsWith('layer_shape_') || l.id.startsWith('layer_solid_'))))) {
          l.type = 'shape';
        }
        if (l.type === 'shape') {
          if (!l.fillType) l.fillType = 'color';
          if (!l.shapeType) l.shapeType = 'rectangle';
          if (!l.shapeProps) l.shapeProps = { sizeX: Number(l.scaleW) || 300, sizeY: Number(l.scaleH) || 300 };
          if (!l.fillColor) l.fillColor = '#98ce7b';
        }
        if (!l.type && l.id && l.id.startsWith('layer_light_')) {
          l.type = 'light';
        }
        if (l.type === 'light') {
          if (!l.lightType) l.lightType = 'point';
          if (l.intensity === undefined) l.intensity = 100;
          if (l.radius === undefined) l.radius = 600;
          if (!l.color) l.color = '#ffffff';
          if (l.acceptsLights === undefined) l.acceptsLights = false;
        }
        if (l.parentId && !existingLayerIdSet.has(l.parentId)) {
          l.parentId = null;
          delete l.parentBind;
        }
      });

      // Seed preview cache boundaries for all loaded layers and ensure unique effect IDs
      const initPps = currentProjectState.pixelsPerSecond || window.currentPixelsPerSecond || 80;
      currentProjectState.layers.forEach(l => {
        if (typeof ensureLayerEffects === 'function') ensureLayerEffects(l);
        if (l.startSec !== undefined) {
          l.startPx = Math.round(l.startSec * initPps);
        } else {
          l.startSec = (l.startPx || 0) / initPps;
          l.startPx = Math.round(l.startSec * initPps);
        }
        if (l.durationSec !== undefined) {
          l.widthPx = Math.max(16, Math.round(l.durationSec * initPps));
        } else {
          l.durationSec = Math.max(0.1, (l.widthPx || 320) / initPps);
          l.widthPx = Math.max(16, Math.round(l.durationSec * initPps));
        }
        l._cachedStartSec = l.startSec;
        l._cachedEndSec = l.startSec + l.durationSec;
      });

      // Media pre-warming is deferred until hydrateMediaFromPool() restores fresh IndexedDB Blob URLs
      // so we avoid premature 404/blob errors and duplicate VideoStreamManager initializations.

      // Ensure valid project ID for media persistence
      if (!currentProjectState.id && window.FishDatabase) {
        try {
          const created = await window.FishDatabase.createProject({
            name: currentProjectState.name,
            aspectRatio: currentProjectState.aspectRatio,
            resolution: currentProjectState.resolution,
            fps: currentProjectState.fps,
            defaultDuration: currentProjectState.defaultDuration,
            bgColor: currentProjectState.bgColor,
            motionBlur: currentProjectState.motionBlur ? (window.UndoRedoManager && window.UndoRedoManager._safeClone ? window.UndoRedoManager._safeClone(currentProjectState.motionBlur) : (Array.isArray(currentProjectState.motionBlur) ? [] : {})) : undefined
          });
          if (created && created.id) {
            currentProjectState.id = created.id;
            const url = new URL(window.location.href);
            url.searchParams.set('id', created.id);
            window.history.replaceState({}, '', url.toString());
          }
        } catch (_) {}
      }

      if (nameInput) {
        nameInput.value = currentProjectState.name;
        document.title = `${currentProjectState.name} - OpenFishTools Studio`;
        if (window.OFTSNative && typeof window.OFTSNative.setWindowTitle === 'function') {
          window.OFTSNative.setWindowTitle(currentProjectState.name);
        }
        if (!nameInput._renameWired) {
          nameInput._renameWired = true;
          nameInput.addEventListener('change', async () => {
            const updatedName = nameInput.value.trim() || 'Untitled_Project';
            nameInput.value = updatedName;
            currentProjectState.name = updatedName;
            document.title = `${updatedName} - OpenFishTools Studio`;
            if (window.OFTSNative && typeof window.OFTSNative.setWindowTitle === 'function') {
              window.OFTSNative.setWindowTitle(updatedName);
            }
            if (currentProjectState.id && window.FishDatabase) {
              await window.FishDatabase.renameProject(currentProjectState.id, updatedName);
            }
          });
        }
      }

      // Compute size ONLY once on project open (non-blocking; falls back to '-' on error)
      const refreshSingleProjectSize = (pid, maxWaitMs = 0) => {
        if (!pid || !window.FishDatabase || typeof window.FishDatabase.getProjectTotalSize !== 'function') {
          return Promise.resolve();
        }
        const task = window.FishDatabase.getProjectTotalSize(pid)
          .then(res => {
            if (res && res.formatted && typeof window.FishDatabase.updateProjectSize === 'function') {
              return window.FishDatabase.updateProjectSize(pid, res.formatted, res.bytes);
            }
            if (!currentProjectState.size && typeof window.FishDatabase.updateProjectSize === 'function') {
              return window.FishDatabase.updateProjectSize(pid, '-', 0);
            }
          })
          .catch(() => {
            if (!currentProjectState.size && typeof window.FishDatabase.updateProjectSize === 'function') {
              try { window.FishDatabase.updateProjectSize(pid, '-', 0); } catch (_) {}
            }
          });
        if (maxWaitMs > 0) {
          return Promise.race([task, new Promise(r => setTimeout(r, maxWaitMs))]);
        }
        return task;
      };
      if (currentProjectState.id) {
        setTimeout(() => { refreshSingleProjectSize(currentProjectState.id); }, 800);
      }

      // Synchronous Save & Exit Trapping on Back Button
      const projectBackBtn = document.getElementById('editor-project-back-btn');
      if (projectBackBtn && !projectBackBtn._backSaveWired) {
        projectBackBtn._backSaveWired = true;
        projectBackBtn.addEventListener('click', async (e) => {
          e.preventDefault();
          e.stopPropagation();

          if (typeof writeEmergencySnapshot === 'function') {
            writeEmergencySnapshot();
          }

          const exitThumb = (typeof captureProjectThumbnailPreview === 'function') ? captureProjectThumbnailPreview() : null;
          if (exitThumb) {
            currentProjectState.thumbnail = exitThumb;
          }

          if (currentProjectState.id && !(_projectLoadFailed && (!Array.isArray(currentProjectState.layers) || currentProjectState.layers.length === 0))) {
            try {
              const rootLayersForExit = resolveRootProjectLayers();
              const clonedExitLayers = (window.UndoRedoManager && window.UndoRedoManager._safeClone)
                ? window.UndoRedoManager._safeClone(rootLayersForExit)
                : rootLayersForExit;
              if (!Array.isArray(rootLayersForExit) || rootLayersForExit.length === 0 || (Array.isArray(clonedExitLayers) && clonedExitLayers.length > 0)) {
                const clonedExitMb = currentProjectState.motionBlur
                  ? (window.UndoRedoManager && window.UndoRedoManager._safeClone
                      ? window.UndoRedoManager._safeClone(currentProjectState.motionBlur)
                      : Object.assign({}, currentProjectState.motionBlur))
                  : undefined;
                const previewCacheFlag = typeof currentProjectState.previewCacheEnabled === 'boolean'
                  ? currentProjectState.previewCacheEnabled
                  : (typeof window.isPreviewCacheEnabled === 'boolean' ? window.isPreviewCacheEnabled : undefined);
                const activeProj = {
                  id: currentProjectState.id,
                  name: currentProjectState.name || 'New_Project',
                  aspectRatio: currentProjectState.aspectRatio || '16:9',
                  resolution: currentProjectState.resolution || '1080p',
                  fps: String(currentProjectState.fps || 60),
                  defaultDuration: currentProjectState.defaultDuration || 5,
                  bgColor: currentProjectState.bgColor || 'transparent',
                  threeDEngine: currentProjectState.threeDEngine || 'classic',
                  ambientOcclusion: currentProjectState.ambientOcclusion || 'disabled',
                  shadowQuality: currentProjectState.shadowQuality || 'disabled',
                  enableReflection: Boolean(currentProjectState.enableReflection),
                  environmentMediaId: currentProjectState.environmentMediaId || null,
                  environmentName: currentProjectState.environmentName || '',
                  motionBlur: clonedExitMb,
                  markerNames: (currentProjectState.markerNames && typeof currentProjectState.markerNames === 'object') ? Object.assign({}, currentProjectState.markerNames) : {},
                  previewCacheEnabled: previewCacheFlag,
                  layers: Array.isArray(clonedExitLayers) ? clonedExitLayers : [],
                  beatmarks: Array.isArray(currentProjectState.beatmarks) ? [...currentProjectState.beatmarks] : [],
                  pixelsPerSecond: window.currentPixelsPerSecond || 80,
                  thumbnail: currentProjectState.thumbnail || exitThumb || '',
                  updatedAt: new Date().toISOString()
                };
                localStorage.setItem('oft_active_project_backup_' + currentProjectState.id, JSON.stringify(activeProj));
              }
            } catch (_) {}
          }

          try {
            if (typeof saveCurrentProjectLayers === 'function') {
              await saveCurrentProjectLayers(true);
            }
            if (typeof window.teardownEditor === 'function') {
              window.teardownEditor({ flushSave: false, revokeAllObjectUrls: true });
            }
          } catch (err) {
            console.warn('[Editor] Error flushing project before back navigation:', err);
          }

          // Compute size once on project close (capped at 450ms; fallback '-' on failure)
          if (currentProjectState.id) {
            await refreshSingleProjectSize(currentProjectState.id, 450);
          }

          window.location.href = 'index.html';
        });
      }

      // Restore More Settings toggle states (default: both disabled)
      let isDraftActive = false;
      try {
        const gridBtn = document.getElementById('editor-icon-grid');
        const draftBtn = document.getElementById('editor-icon-low-quality');
        const savedGrid = localStorage.getItem('oft_more_settings_grid');
        if (savedGrid === 'true') {
          gridBtn?.classList.add('is-active');
        } else {
          gridBtn?.classList.remove('is-active');
        }

        const savedDraft = localStorage.getItem('oft_more_settings_draft');
        if (savedDraft === 'true') {
          draftBtn?.classList.add('is-active');
          isDraftActive = true;
        } else {
          draftBtn?.classList.remove('is-active');
        }

        const globalMbBtn = document.getElementById('editor-icon-motion-blur');
        const targetCompState = currentActivePrecomp || currentProjectState;
        const isMbOn = !!(targetCompState && targetCompState.motionBlur && targetCompState.motionBlur.enabled);
        if (globalMbBtn) {
          globalMbBtn.classList.toggle('is-active', isMbOn);
        }

        const savedSnap = localStorage.getItem('oft_timeline_snap_enabled');
        if (savedSnap !== null) {
          window.isTimelineSnapEnabled = (savedSnap === 'true');
        } else if (window.isTimelineSnapEnabled === undefined) {
          window.isTimelineSnapEnabled = true;
        }
        const magnetBtn = document.getElementById('editor-icon-magnet');
        if (magnetBtn) {
          magnetBtn.classList.toggle('is-active', window.isTimelineSnapEnabled !== false);
        }
        const desktopMagnetBtn = document.getElementById('editor-btn-magnet');
        if (desktopMagnetBtn) {
          desktopMagnetBtn.classList.toggle('is-active', window.isTimelineSnapEnabled !== false);
        }
      } catch (e) {
        console.warn('Could not restore more settings from localStorage:', e);
      }

      // Initialize RAM Preview Cache BEFORE initial preview canvas rendering
      const storedPreviewCache = localStorage.getItem('oft_preview_cache_enabled');
      const savedPreviewCache = (typeof currentProjectState.previewCacheEnabled === 'boolean')
        ? currentProjectState.previewCacheEnabled
        : (storedPreviewCache !== null ? (storedPreviewCache === 'true') : true);
      window.isPreviewCacheEnabled = savedPreviewCache;
      currentProjectState.previewCacheEnabled = savedPreviewCache;
      const savedIdleCache = savedPreviewCache && (localStorage.getItem('oft_idle_cache') === 'true');
      currentProjectState.idleCache = savedIdleCache;
      const initialFps = currentProjectState.fps || 60;
      window.currentTimelineFps = initialFps;
      if (window.PreviewCacheManager) {
        window.PreviewCacheManager.clearAll('all');
        window.PreviewCacheManager.init({ defaultFps: initialFps });
        window.PreviewCacheManager.setDraftMode(isDraftActive);
        window.PreviewCacheManager.setIdleCacheEnabled(savedIdleCache);
        if (!savedPreviewCache) {
          window.PreviewCacheManager.stopIdleWorker();
        }
        window.PreviewCacheManager.updateRulerUI();
      }
      if (typeof window.syncPlaySettingsUI === 'function') {
        window.syncPlaySettingsUI();
      }

      if (typeof updatePreviewCanvas === 'function') {
        updatePreviewCanvas(
          currentProjectState.aspectRatio,
          currentProjectState.resolution,
          currentProjectState.fps,
          currentProjectState.bgColor,
          { isInitialLoad: true }
        );
      } else if (typeof window.updatePreviewCanvas === 'function') {
        window.updatePreviewCanvas(
          currentProjectState.aspectRatio,
          currentProjectState.resolution,
          currentProjectState.fps,
          currentProjectState.bgColor,
          { isInitialLoad: true }
        );
      }

      if (typeof window.setTimelineFps === 'function') {
        window.setTimelineFps(currentProjectState.fps);
      }
      if (typeof window.setTimelineZoom === 'function' && currentProjectState.pixelsPerSecond) {
        window.setTimelineZoom(currentProjectState.pixelsPerSecond);
      }

      // Initialize project media pool
      if (typeof initProjectMediaPool === 'function') {
        initProjectMediaPool();
      } else if (typeof window.initProjectMediaPool === 'function') {
        window.initProjectMediaPool();
      }

      if (typeof window.renderTimelineLayers === 'function') {
        window.renderTimelineLayers();
      }
      if (typeof window.renderTimelineBeatmarks === 'function') {
        window.renderTimelineBeatmarks();
      }
      // Force-sync timeline CSS transform immediately after project load.
      if (typeof window.updateTimelinePosition === 'function') {
        window.updateTimelinePosition(window.timelinePanX || 0, true);
      }

      // Sanitize 3D effects, load modular effects & pre-warm GPU shaders, hydrate media/3D/fonts, and paint initial frame
      const loadingSubEl = document.getElementById('editor-loading-sub');

      if (document.readyState !== 'complete') {
        if (loadingSubEl) loadingSubEl.textContent = 'Loading workspace & stylesheets...';
        await new Promise(resolve => window.addEventListener('load', resolve, { once: true }));
      }
      if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
        try { await document.fonts.ready; } catch (_) {}
      }

      if (loadingSubEl) {
        loadingSubEl.textContent = 'Pre-warming effects engine...';
      }
      if (typeof window.autoFetchAndLoadEffects === 'function') {
        try {
          await window.autoFetchAndLoadEffects();
        } catch (_) {}
      } else if (window.FishEffectsReady && typeof window.FishEffectsReady.then === 'function') {
        try {
          await window.FishEffectsReady;
        } catch (_) {}
      }

      // Sanitize 3D effects across all project layers after effects registry & editor-effects are ready
      const sanitizeAllLayers3D = (list) => {
        if (!Array.isArray(list)) return;
        for (let i = 0; i < list.length; i++) {
          const l = list[i];
          if (!l) continue;
          if (typeof sanitizeLayer3DEffects === 'function') sanitizeLayer3DEffects(l);
          if (Array.isArray(l.layers)) sanitizeAllLayers3D(l.layers);
        }
      };
      sanitizeAllLayers3D(currentProjectState.layers);

      if (loadingSubEl) {
        loadingSubEl.textContent = 'Loading project media & assets...';
      }
      if (typeof hydrateMediaFromPool === 'function') {
        await hydrateMediaFromPool();
      }
      if (typeof window.refreshImported3DModelsGrid === 'function') {
        try { await window.refreshImported3DModelsGrid(); } catch (_) {}
      }
      if (typeof window.syncAddLightButtons === 'function') {
        window.syncAddLightButtons();
      }
      if (typeof window.syncProjectEnvironmentTexture === 'function') {
        try { await window.syncProjectEnvironmentTexture(); } catch (_) {}
      }

      // Pre-decode any PBR material slot textures referenced by 3D layers
      const warmMaterialSlotTextures = (list) => {
        if (!Array.isArray(list) || typeof window.getMaterialMediaImage !== 'function') return;
        for (let i = 0; i < list.length; i++) {
          const l = list[i];
          if (!l) continue;
          if (Array.isArray(l.materialSlots)) {
            for (let s = 0; s < l.materialSlots.length; s++) {
              const slot = l.materialSlots[s];
              if (slot && slot.mediaId) window.getMaterialMediaImage(slot.mediaId);
            }
          }
          if (Array.isArray(l.layers)) warmMaterialSlotTextures(l.layers);
        }
      };
      warmMaterialSlotTextures(currentProjectState.layers);
      if (typeof window.waitPending3DMaterialTextures === 'function') {
        try { await window.waitPending3DMaterialTextures(); } catch (_) {}
      }

      // Initialize Undo/Redo Engine with fully hydrated layer dimensions & durations
      const savedMaxUndo = parseInt(localStorage.getItem('oft_max_undo') || '30', 10) || 30;
      currentProjectState.maxUndo = savedMaxUndo;
      if (window.UndoRedoManager) {
        window.UndoRedoManager.init(savedMaxUndo);
        window.UndoRedoManager.recordSnapshot();
      }

      // Finalize timeline, desktop split layout, and initial canvas render, then flush paint before dismissing overlay
      if (typeof window.renderTimelineLayers === 'function') {
        window.renderTimelineLayers();
      }
      if (typeof window.renderTimelineBeatmarks === 'function') {
        window.renderTimelineBeatmarks();
      }
      if (typeof window.updateTimelinePosition === 'function') {
        window.updateTimelinePosition(window.timelinePanX || 0, true);
      }
      if (typeof window.syncDesktopLayout === 'function') {
        window.syncDesktopLayout();
      }
      if (typeof redrawComposition === 'function') {
        redrawComposition('initProjectLoaded');
      }

      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      // Auto-open Template Editor for imported projects or templates
      const isTemplateParam = params.get('template') === '1';
      const isTemplateProject = isTemplateParam || (currentProject && currentProject.isTemplate) || (currentProjectState && currentProjectState.isTemplate);
      if (isTemplateProject) {
        const tryOpenTemplate = (attempts = 0) => {
          if (window.FishTemplateEditor && typeof window.FishTemplateEditor.open === 'function') {
            window.FishTemplateEditor.open();
          } else if (attempts < 30) {
            setTimeout(() => tryOpenTemplate(attempts + 1), 100);
          }
        };
        setTimeout(() => tryOpenTemplate(), 150);

        // Turn off isTemplate in project state and IndexedDB so it only opens once on initial import
        if (currentProject) {
          currentProject.isTemplate = false;
        }
        currentProjectState.isTemplate = false;

        if (window.FishDatabase && currentProjectState.id) {
          window.FishDatabase.getProject(currentProjectState.id).then(prj => {
            if (prj && prj.isTemplate) {
              prj.isTemplate = false;
              window.FishDatabase.saveProject(prj).catch(() => {});
            }
          }).catch(() => {});
        }

        // Clean up URL query param so refresh (F5/Cmd+R) won't re-trigger it
        try {
          const url = new URL(window.location.href);
          if (url.searchParams.has('template')) {
            url.searchParams.delete('template');
            window.history.replaceState(window.history.state || {}, document.title, url.pathname + url.search);
          }
        } catch (_) {}
      }
      } finally {
        if (typeof window._dismissLoadingOverlay === 'function') {
          window._dismissLoadingOverlay();
        }
      }
    })();

    // MP4 ISO BMFF Binary Box Parser (Fast timescale, duration, dimensions, and FPS extraction from moov/mvhd/trak/tkhd/mdhd/stts)
    function parseMp4Metadata(buffer, isMoovPayloadOnly = false) {
      if (!buffer || buffer.byteLength < 16) return null;
      const view = new DataView(buffer);
      const len = buffer.byteLength;
      let timescale = null;
      let duration = null;
      let fps = null;
      let width = 0;
      let height = 0;
      let rotation = 0;

      function findBox(start, end, targetType) {
        let p = start;
        while (p + 8 <= end) {
          const size = view.getUint32(p);
          const type = String.fromCharCode(
            view.getUint8(p + 4),
            view.getUint8(p + 5),
            view.getUint8(p + 6),
            view.getUint8(p + 7)
          );
          const boxSize = size === 1 ? (p + 16 <= end ? Number(view.getBigUint64(p + 8)) : 0) : (size === 0 ? end - p : size);
          const headerSize = size === 1 ? 16 : 8;
          if (boxSize < headerSize) break;
          if (type === targetType) {
            return { start: p + headerSize, end: Math.min(end, p + boxSize), size: boxSize };
          }
          p += boxSize;
        }
        return null;
      }

      try {
        const moov = isMoovPayloadOnly ? { start: 0, end: len, size: len } : findBox(0, len, 'moov');
        if (!moov) return null;

        const mvhd = findBox(moov.start, moov.end, 'mvhd');
        if (mvhd) {
          const version = view.getUint8(mvhd.start);
          let mvhdTimescale = 0;
          let mvhdDuration = 0;
          if (version === 1) {
            if (mvhd.start + 28 <= mvhd.end) {
              mvhdTimescale = view.getUint32(mvhd.start + 20);
              mvhdDuration = Number(view.getBigUint64(mvhd.start + 24));
            }
          } else {
            if (mvhd.start + 20 <= mvhd.end) {
              mvhdTimescale = view.getUint32(mvhd.start + 12);
              mvhdDuration = view.getUint32(mvhd.start + 16);
            }
          }
          if (mvhdTimescale > 0 && mvhdDuration > 0) {
            timescale = mvhdTimescale;
            duration = mvhdDuration / mvhdTimescale;
          }
        }

        let trakP = moov.start;
        while (trakP + 8 <= moov.end) {
          const trak = findBox(trakP, moov.end, 'trak');
          if (!trak) break;
          trakP = trak.end;

          let trakW = 0;
          let trakH = 0;
          let trakRot = 0;
          const tkhd = findBox(trak.start, trak.end, 'tkhd');
          if (tkhd) {
            const tkVer = view.getUint8(tkhd.start);
            const matOffset = tkVer === 1 ? tkhd.start + 52 : tkhd.start + 40;
            const dimOffset = tkVer === 1 ? tkhd.start + 88 : tkhd.start + 76;
            if (matOffset + 36 <= tkhd.end) {
              const a = view.getInt32(matOffset) / 65536;
              const b = view.getInt32(matOffset + 4) / 65536;
              const deg = ((Math.round((Math.atan2(b, a) * 180) / Math.PI) % 360) + 360) % 360;
              const snapped = (Math.round(deg / 90) * 90) % 360;
              trakRot = (snapped === 90 || snapped === 180 || snapped === 270) ? snapped : 0;
            }
            if (dimOffset + 8 <= tkhd.end) {
              trakW = Math.round(view.getUint32(dimOffset) / 65536);
              trakH = Math.round(view.getUint32(dimOffset + 4) / 65536);
            }
          }

          const mdia = findBox(trak.start, trak.end, 'mdia');
          if (mdia) {
            const hdlr = findBox(mdia.start, mdia.end, 'hdlr');
            let isVideoTrack = false;
            if (hdlr && hdlr.start + 12 <= hdlr.end) {
              const handlerType = String.fromCharCode(
                view.getUint8(hdlr.start + 8),
                view.getUint8(hdlr.start + 9),
                view.getUint8(hdlr.start + 10),
                view.getUint8(hdlr.start + 11)
              );
              isVideoTrack = handlerType === 'vide';
            }
            if (isVideoTrack) {
              rotation = trakRot;
              if (trakW > 0 && trakH > 0) {
                const swap = (trakRot === 90 || trakRot === 270);
                width = swap ? trakH : trakW;
                height = swap ? trakW : trakH;
              }
            }

            const mdhd = findBox(mdia.start, mdia.end, 'mdhd');
            let trakTimescale = 0;
            let trakDuration = 0;
            if (mdhd) {
              const version = view.getUint8(mdhd.start);
              if (version === 1) {
                if (mdhd.start + 28 <= mdhd.end) {
                  trakTimescale = view.getUint32(mdhd.start + 20);
                  trakDuration = Number(view.getBigUint64(mdhd.start + 24));
                }
              } else {
                if (mdhd.start + 20 <= mdhd.end) {
                  trakTimescale = view.getUint32(mdhd.start + 12);
                  trakDuration = view.getUint32(mdhd.start + 16);
                }
              }
              if (trakTimescale > 0 && trakDuration > 0 && !duration) {
                duration = trakDuration / trakTimescale;
              }
            }

            const minf = findBox(mdia.start, mdia.end, 'minf');
            if (minf && (isVideoTrack || !hdlr)) {
              const stbl = findBox(minf.start, minf.end, 'stbl');
              if (stbl) {
                if ((!width || !height)) {
                  const stsd = findBox(stbl.start, stbl.end, 'stsd');
                  if (stsd && stsd.start + 44 <= stsd.end) {
                    const stsdW = view.getUint16(stsd.start + 8 + 32);
                    const stsdH = view.getUint16(stsd.start + 8 + 34);
                    if (stsdW > 0 && stsdH > 0) {
                      const swap = (trakRot === 90 || trakRot === 270);
                      width = swap ? stsdH : stsdW;
                      height = swap ? stsdW : stsdH;
                    }
                  }
                }
                const stts = findBox(stbl.start, stbl.end, 'stts');
                if (stts && stts.start + 16 <= stts.end) {
                  const entryCount = view.getUint32(stts.start + 4);
                  if (entryCount > 0) {
                    const sampleDelta = view.getUint32(stts.start + 12);
                    const effectiveTimescale = trakTimescale || timescale;
                    if (effectiveTimescale > 0 && sampleDelta > 0) {
                      const rawFps = effectiveTimescale / sampleDelta;
                      if (rawFps >= 10 && rawFps <= 240) {
                        fps = rawFps;
                      }
                    }
                  }
                }
              }
            }
          }
          if (fps && width > 0 && height > 0) break;
        }
      } catch (_) {}

      if (fps) {
        const standardFps = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 120];
        for (const std of standardFps) {
          if (Math.abs(fps - std) < 0.15) {
            fps = Math.round(std);
            break;
          }
        }
        fps = Math.round(fps);
      }

      return { duration, fps, timescale, width, height, rotation };
    }
    window.parseMp4Metadata = parseMp4Metadata;

    // Locate MP4/MOV moov atom at any offset in multi-GB files by walking 16-byte box headers
    async function extractMp4MetadataFromBlob(file) {
      if (!file || typeof file.slice !== 'function' || file.size < 16) return null;
      try {
        let pos = 0;
        let guard = 0;
        const maxBoxes = 64;
        while (pos + 8 <= file.size && guard++ < maxBoxes) {
          const hdrBuf = await file.slice(pos, Math.min(file.size, pos + 16)).arrayBuffer();
          if (hdrBuf.byteLength < 8) break;
          const hv = new DataView(hdrBuf);
          const rawSize = hv.getUint32(0);
          const boxType = String.fromCharCode(hv.getUint8(4), hv.getUint8(5), hv.getUint8(6), hv.getUint8(7));
          let boxSize = rawSize;
          let headerLen = 8;
          if (rawSize === 1) {
            if (hdrBuf.byteLength < 16) break;
            boxSize = Number(hv.getBigUint64(8));
            headerLen = 16;
          } else if (rawSize === 0) {
            boxSize = file.size - pos;
          }
          if (boxSize < headerLen) break;
          if (boxType === 'moov') {
            const payloadStart = pos + headerLen;
            const payloadEnd = Math.min(file.size, pos + Math.min(boxSize, 16 * 1024 * 1024));
            const moovBuf = await file.slice(payloadStart, payloadEnd).arrayBuffer();
            return parseMp4Metadata(moovBuf, true);
          }
          pos += boxSize;
        }
      } catch (_) {}
      return null;
    }

    // Comprehensive Video Metadata Inspector (Instant Duration, Native FPS, Dims, Poster)
    function inspectVideoMetadata(file, dataUrl) {
      return new Promise(async (resolve) => {
        let detectedDuration = null;
        let detectedFps = null;
        let width = 0;
        let height = 0;
        let thumbUrl = '';

        // 1. Fast binary MP4/MOV box walk via 16-byte slices (<1ms even on multi-GB files with tail moov)
        if (file && file.size > 16) {
          const meta = await extractMp4MetadataFromBlob(file);
          if (meta) {
            if (meta.duration && meta.duration > 0) detectedDuration = meta.duration;
            if (meta.fps && meta.fps > 0) detectedFps = meta.fps;
            if (meta.width > 0) width = meta.width;
            if (meta.height > 0) height = meta.height;
          }
        }

        // 2. Offscreen hardware-accelerated video element for exact dimensions and thumbnail grab
        let resolved = false;
        let blobUrl = null;
        let timeoutTimer = null;

        // Use dataUrl if already provided to prevent duplicate blob URL collisions in Safari
        if (!dataUrl && file) {
          try { blobUrl = URL.createObjectURL(file); } catch (_) {}
        }
        const src = dataUrl || blobUrl;
        if (!src) {
          resolve({ duration: detectedDuration, fps: detectedFps, width: 0, height: 0, thumbUrl: '' });
          return;
        }

        const video = document.createElement('video');
        video.muted = true;
        video.playsInline = true;
        video.preload = 'metadata';
        video.style.cssText = 'position:fixed;bottom:0;right:0;width:16px;height:16px;opacity:0.001;pointer-events:none;z-index:-9999;';
        const mountPool = document.getElementById('editor-video-mount-pool') || document.body;
        mountPool.appendChild(video);

        function cleanup() {
          if (timeoutTimer) clearTimeout(timeoutTimer);
          try {
            video.pause();
            video.removeAttribute('src');
            video.load();
          } catch (_) {}
          if (video.parentNode) {
            try { video.parentNode.removeChild(video); } catch (_) {}
          }
          if (blobUrl) {
            setTimeout(() => {
              try { URL.revokeObjectURL(blobUrl); } catch (_) {}
            }, 10000);
          }
        }

        function finish() {
          if (resolved) return;
          resolved = true;
          cleanup();
          const vidDur = (isFinite(video.duration) && video.duration > 0) ? video.duration : null;
          const finalDur = vidDur || ((detectedDuration && isFinite(detectedDuration) && detectedDuration > 0) ? detectedDuration : null);
          const finalMeta = {
            duration: finalDur,
            fps: (detectedFps && isFinite(detectedFps) && detectedFps > 0) ? detectedFps : null,
            width: width || (video.videoWidth > 0 ? video.videoWidth : 0),
            height: height || (video.videoHeight > 0 ? video.videoHeight : 0),
            thumbUrl: thumbUrl || ''
          };
          window.lastCapturedVideoDims = finalMeta;
          resolve(finalMeta);
        }

        // Fast fail-safe timeout (max 1200ms so tablet/mobile decoders finish loadedmetadata)
        timeoutTimer = setTimeout(finish, 1200);

        function captureThumb() {
          if (thumbUrl) return;
          try {
            const vw = video.videoWidth;
            const vh = video.videoHeight;
            if (vw > 0 && vh > 0) {
              width = vw;
              height = vh;
              const canvas = document.createElement('canvas');
              canvas.width = 48;
              canvas.height = Math.max(1, Math.round(48 * (vh / vw)));
              const ctx = canvas.getContext('2d', { alpha: false });
              ctx.imageSmoothingQuality = 'low';
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const t = canvas.toDataURL('image/jpeg', 0.45);
              if (t && t.length > 50) thumbUrl = t;
            }
          } catch (_) {}
        }

        video.onloadedmetadata = () => {
          if (video.videoWidth > 0) width = video.videoWidth;
          if (video.videoHeight > 0) height = video.videoHeight;
          if (isFinite(video.duration) && video.duration > 0) {
            detectedDuration = video.duration;
          }
          captureThumb();
          if (thumbUrl) {
            finish();
          }
        };

        // As soon as first frame data is decoded (readyState >= 2), grab thumb and finish immediately!
        video.onloadeddata = () => {
          captureThumb();
          finish();
        };

        video.onerror = () => finish();

        video.src = src;
        video.load();
      });
    }
    window.inspectVideoMetadata = inspectVideoMetadata;

    // Comprehensive Editor Teardown Lifecycle
    function teardownEditor({ flushSave = true, revokeAllObjectUrls = true } = {}) {
      // 1. Flush pending save
      if (flushSave && typeof window.saveCurrentProjectLayers === 'function') {
        try { window.saveCurrentProjectLayers(true); } catch (_) {}
      }

      // 2. Stop transport playback
      if (typeof window.pausePlayback === 'function') {
        try { window.pausePlayback(false); } catch (_) {}
      }

      // 3. Clear auto-save interval
      if (window._editorAutoSaveIntervalId) {
        clearInterval(window._editorAutoSaveIntervalId);
        window._editorAutoSaveIntervalId = null;
      }

      // 4. Clear pending debounced timers
      if (saveLayersDebounceTimer) {
        clearTimeout(saveLayersDebounceTimer);
        saveLayersDebounceTimer = null;
      }
      if (window._saveLayersDebounceTimer) {
        clearTimeout(window._saveLayersDebounceTimer);
        window._saveLayersDebounceTimer = null;
      }
      if (window._parkAudioTimer) {
        clearTimeout(window._parkAudioTimer);
        window._parkAudioTimer = null;
      }
      if (window._saveBeatmarksDebounceTimer) {
        clearTimeout(window._saveBeatmarksDebounceTimer);
        window._saveBeatmarksDebounceTimer = null;
      }
      if (window._timelineEmptyLpTimer) {
        clearTimeout(window._timelineEmptyLpTimer);
        window._timelineEmptyLpTimer = null;
      }
      if (window._playLongPressTimer) {
        clearTimeout(window._playLongPressTimer);
        window._playLongPressTimer = null;
      }

      // 5. Cancel active animation frames
      if (window._canvasRedrawRaf) {
        cancelAnimationFrame(window._canvasRedrawRaf);
        window._canvasRedrawRaf = null;
      }
      if (window._desktopRAF) {
        cancelAnimationFrame(window._desktopRAF);
        window._desktopRAF = null;
      }
      if (window._mobileRAF) {
        cancelAnimationFrame(window._mobileRAF);
        window._mobileRAF = null;
      }
      if (window._playAnimationId) {
        cancelAnimationFrame(window._playAnimationId);
        window._playAnimationId = null;
      }

      // 6. Stop audio playback and pause all audio elements
      if (window.FishAudioEngine) {
        try { window.FishAudioEngine.pauseAll(); } catch (_) {}
      }

      // 7. Release all layer media elements and empty DOM video mount pool
      if (window.layerMediaCache) {
        for (const [key, media] of window.layerMediaCache.entries()) {
          if (media && media.videoEl && media.videoEl !== media.el) {
            try { media.videoEl.pause(); media.videoEl.removeAttribute('src'); media.videoEl.load(); } catch (_) {}
            if (media.videoEl.parentNode) {
              try { media.videoEl.parentNode.removeChild(media.videoEl); } catch (_) {}
            }
            media.videoEl = null;
          }
          if (media && media.el) {
            if (typeof media.el.pause === 'function') {
              try { media.el.pause(); } catch (_) {}
            }
            try { media.el.src = ''; } catch (_) {}
            if (window.FishAudioEngine) {
              try { window.FishAudioEngine.detachMediaElement(media.el); } catch (_) {}
            }
            if (media.el.parentNode) {
              try { media.el.parentNode.removeChild(media.el); } catch (_) {}
            }
            if (media.freezeCanvas) {
              media.freezeCanvas.width = 0;
              media.freezeCanvas.height = 0;
              media.freezeCanvas = null;
            }
          }
        }
        window.layerMediaCache.clear();
      }

      const mountPool = document.getElementById('editor-video-mount-pool');
      if (mountPool) mountPool.innerHTML = '';

      // 8. Release layer scratch canvas buffers
      const layers = (window.currentProjectState && window.currentProjectState.layers) || [];
      const cleanLayerBuffers = (list) => {
        (list || []).forEach(l => {
          if (!l) return;
          if (l._textBufferCanvas) { l._textBufferCanvas.width = 0; l._textBufferCanvas.height = 0; l._textBufferCanvas = null; }
          if (l._shapeBufferCanvas) { l._shapeBufferCanvas.width = 0; l._shapeBufferCanvas.height = 0; l._shapeBufferCanvas = null; }
          if (l._precompBufferCanvas) { l._precompBufferCanvas.width = 0; l._precompBufferCanvas.height = 0; l._precompBufferCanvas = null; }
          if (l._fillBufferCanvas) { l._fillBufferCanvas.width = 0; l._fillBufferCanvas.height = 0; l._fillBufferCanvas = null; }
          if (Array.isArray(l.layers)) cleanLayerBuffers(l.layers);
        });
      };
      cleanLayerBuffers(layers);

      // 9. RAM Preview Cache & Video Frame Extractor Teardown
      if (window.PreviewCacheManager) {
        try {
          if (typeof window.PreviewCacheManager.stopIdleWorker === 'function') {
            window.PreviewCacheManager.stopIdleWorker();
          }
          if (window.PreviewCacheManager.idleTimer) {
            clearTimeout(window.PreviewCacheManager.idleTimer);
            window.PreviewCacheManager.idleTimer = null;
          }
          if (typeof window.PreviewCacheManager.clearAll === 'function') {
            window.PreviewCacheManager.clearAll('all');
          }
        } catch (_) {}
      }
      if (window.VideoStreamManager && typeof window.VideoStreamManager.releaseAll === 'function') {
        try {
          window.VideoStreamManager.releaseAll();
        } catch (_) {}
      }

      // 10. Effective Props Cache Invalidation
      if (typeof window.invalidateEffectivePropsCache === 'function') {
        window.invalidateEffectivePropsCache();
      }

      // 11. Revoke all tracked Object URLs
      if (revokeAllObjectUrls && window._studioObjectUrls) {
        for (const url of window._studioObjectUrls) {
          try { URL.revokeObjectURL(url); } catch (_) {}
        }
        window._studioObjectUrls.clear();
      }
    }
    window.teardownEditor = teardownEditor;

    // Fast Video Thumbnail Capture Utility (Backwards-compatible wrapper)
    async function captureVideoThumbnail(file, dataUrl) {
      const meta = await inspectVideoMetadata(file, dataUrl);
      return (meta && meta.thumbUrl) || '';
    }
    window.captureVideoThumbnail = captureVideoThumbnail;

    // Full layer media hydration & decoding from IndexedDB Media Pool
    async function hydrateMediaFromPool() {
      if (!currentProjectState) return;
      try {
        let projectMedias = [];
        if (currentProjectState.id && window.FishDatabase) {
          try {
            const res = await window.FishDatabase.getProjectMedia(currentProjectState.id);
            if (Array.isArray(res)) projectMedias = res;
          } catch (_) {}
        }

        window._activeMediaMap = window._activeMediaMap || new Map();
        if (projectMedias.length > 0) {
          for (let i = 0; i < projectMedias.length; i++) {
            const m = projectMedias[i];
            if (!m) continue;
            if (!m.dataUrl && m.buffer) {
              try {
                m.blob = new Blob([m.buffer], { type: m.mimeType || '' });
                const blobUrl = URL.createObjectURL(m.blob);
                m.dataUrl = (typeof window.trackStudioObjectUrl === 'function') ? window.trackStudioObjectUrl(blobUrl) : blobUrl;
              } catch (_) {}
            } else if (!m.dataUrl && m.blob) {
              try {
                const blobUrl = URL.createObjectURL(m.blob);
                m.dataUrl = (typeof window.trackStudioObjectUrl === 'function') ? window.trackStudioObjectUrl(blobUrl) : blobUrl;
              } catch (_) {}
            }
            if (!m.thumbUrl && m.thumbBlob) {
              try {
                const blobUrl = URL.createObjectURL(m.thumbBlob);
                m.thumbUrl = (typeof window.trackStudioObjectUrl === 'function') ? window.trackStudioObjectUrl(blobUrl) : blobUrl;
              } catch (_) {}
            } else if (!m.thumbUrl && m.thumbBuffer) {
              try {
                m.thumbBlob = new Blob([m.thumbBuffer], { type: 'image/jpeg' });
                const blobUrl = URL.createObjectURL(m.thumbBlob);
                m.thumbUrl = (typeof window.trackStudioObjectUrl === 'function') ? window.trackStudioObjectUrl(blobUrl) : blobUrl;
              } catch (_) {}
            }
            if (m.id && (m.dataUrl || m.type === '3d_model' || m.type === 'precomp')) {
              window._activeMediaMap.set(m.id, m);
            }
          }

          const mediaMap = new Map(projectMedias.map(m => [m.id, m]));
          const hydrateLayer = (l) => {
            if (!l) return;
            let m = l.mediaId ? mediaMap.get(l.mediaId) : null;
            if (!m && l.name && (l.type === 'video' || l.type === 'image' || l.type === 'audio')) {
              m = projectMedias.find(item => item && item.name === l.name && item.type === l.type) || null;
              if (m) l.mediaId = m.id;
            }
            if (m) {
              if (m.dataUrl) l.dataUrl = m.dataUrl;
              const isBloatedMThumb = m.type === 'image' && typeof m.thumbUrl === 'string' && m.thumbUrl.startsWith('data:') && m.thumbUrl.length > 65536 && m.dataUrl && !m.dataUrl.startsWith('data:');
              if (isBloatedMThumb) l.thumbUrl = m.dataUrl;
              else if (m.thumbUrl) l.thumbUrl = m.thumbUrl;
              if (!l.mediaDuration && m.duration) l.mediaDuration = m.duration;
              if (!l.mediaWidth && m.width) l.mediaWidth = m.width;
              if (!l.mediaHeight && m.height) l.mediaHeight = m.height;

              // Sync with any media element already mounted in layerMediaCache
              const cacheKey = l.type === 'video' ? l.id : (l.mediaId || l.id);
              if (window.layerMediaCache && window.layerMediaCache.has(cacheKey)) {
                const entry = window.layerMediaCache.get(cacheKey);
                if (entry && entry.el && l.dataUrl && entry.el.src !== l.dataUrl) {
                  entry.el.src = l.dataUrl;
                  if (typeof entry.el.load === 'function') entry.el.load();
                }
              }
            }
            if (l.type === 'precomp' && m && Array.isArray(m.layers)) {
              if (!Array.isArray(l.layers) || l.layers.length === 0) {
                l.layers = (window.UndoRedoManager && window.UndoRedoManager._safeClone ? window.UndoRedoManager._safeClone(m.layers) : (Array.isArray(m.layers) ? [] : {}));
              }
              if (l.collapseTransformations === undefined && m.collapseTransformations !== undefined) {
                l.collapseTransformations = !!m.collapseTransformations;
              }
              if (l.is3D === undefined && m.is3D !== undefined) {
                l.is3D = !!m.is3D;
              }
            }
            const targetFillMediaId = l.fillMediaId || (l.fillType === 'media' ? (l.mediaId || null) : null);
            let fm = targetFillMediaId ? mediaMap.get(targetFillMediaId) : null;
            if (!fm && l.fillType === 'media') {
              fm = projectMedias.find(item => item.id === l.fillMediaId || item.name === l.fillMediaName || item.name === l.name);
            }
            if (fm) {
              l.fillMediaId = fm.id;
              const isBloatedFmThumb = fm.type === 'image' && typeof fm.thumbUrl === 'string' && fm.thumbUrl.startsWith('data:') && fm.thumbUrl.length > 65536 && fm.dataUrl && !fm.dataUrl.startsWith('data:');
              const freshUrl = isBloatedFmThumb ? fm.dataUrl : (fm.thumbUrl || fm.dataUrl);
              if (freshUrl) {
                l.fillMediaUrl = freshUrl;
                if (!l.dataUrl || l.dataUrl.startsWith('blob:') || l.dataUrl.startsWith('data:')) l.dataUrl = fm.dataUrl || freshUrl;
                if (!l.thumbUrl || l.thumbUrl.startsWith('blob:') || l.thumbUrl.startsWith('data:')) l.thumbUrl = isBloatedFmThumb ? fm.dataUrl : (fm.thumbUrl || freshUrl);
              }
              if (fm.name) l.fillMediaName = fm.name;
              l._fillDirty = true;
              delete l._fillMediaImg;
              delete l._fillBufferCanvas;
              if (l._shapeBufferCanvas) l._shapeBufferCanvas._lastShapeKey = null;
            }
            if (Array.isArray(l.layers)) {
              l.layers.forEach(hydrateLayer);
            }
          };
          if (Array.isArray(currentProjectState.layers)) {
            currentProjectState.layers.forEach(hydrateLayer);
          }
          if (window.layerMediaCache) {
            for (const [k, v] of window.layerMediaCache.entries()) {
              if (!v || (v.el && !v.el.getAttribute('src') && !v.el.src)) {
                window.layerMediaCache.delete(k);
              }
            }
          }
        }

        // Wait for all layer media elements (images, shape media fills, audio metadata/waveforms, video streams & playhead frame)
        const waitImageReady = (img) => {
          if (!img || !img.src) return Promise.resolve();
          if (img.complete) {
            return (img.naturalWidth > 0 && typeof img.decode === 'function')
              ? img.decode().catch(() => {})
              : Promise.resolve();
          }
          return new Promise(resolve => {
            const done = () => {
              img.removeEventListener('load', onLoad);
              img.removeEventListener('error', onErr);
              resolve();
            };
            const onLoad = () => {
              if (img.naturalWidth > 0 && typeof img.decode === 'function') {
                img.decode().catch(() => {}).then(done);
              } else {
                done();
              }
            };
            const onErr = () => done();
            img.addEventListener('load', onLoad, { once: true });
            img.addEventListener('error', onErr, { once: true });
          });
        };

        const waitMediaMetadata = (el) => {
          if (!el || !el.src || el.readyState >= 1) return Promise.resolve();
          return new Promise(resolve => {
            const done = () => {
              el.removeEventListener('loadedmetadata', done);
              el.removeEventListener('error', done);
              resolve();
            };
            el.addEventListener('loadedmetadata', done, { once: true });
            el.addEventListener('error', done, { once: true });
          });
        };

        const assetPromises = [];
        const mountAndCollectLayerAssets = (layers) => {
          if (!Array.isArray(layers)) return;
          for (let i = 0; i < layers.length; i++) {
            const l = layers[i];
            if (!l) continue;
            if ((l.type === 'image' || l.type === 'video' || l.type === 'audio') && l.dataUrl && typeof getOrLoadLayerMedia === 'function') {
              const entry = getOrLoadLayerMedia(l);
              if (entry) {
                if (l.type === 'image' && entry.el) {
                  assetPromises.push(waitImageReady(entry.el));
                } else if (l.type === 'video') {
                  if (entry.poster) assetPromises.push(waitImageReady(entry.poster));
                  if (entry.el) assetPromises.push(waitMediaMetadata(entry.el));
                } else if (l.type === 'audio' && entry.el) {
                  assetPromises.push(waitMediaMetadata(entry.el));
                }
              }
            }
            if (l.type === 'audio' && (l.dataUrl || l.mediaId) && typeof window.getAudioPeaksForLayer === 'function') {
              assetPromises.push(window.getAudioPeaksForLayer(l, 800).catch(() => {}));
            }
            if (l.type === 'shape' && l.fillType === 'media') {
              const mediaUrl = l.fillMediaUrl || l.dataUrl || l.thumbUrl || '';
              if (mediaUrl) {
                if (!l._fillMediaImg || l._fillMediaImg.src !== mediaUrl) {
                  const fillImg = new Image();
                  if (!mediaUrl.startsWith('blob:')) fillImg.crossOrigin = 'anonymous';
                  fillImg.src = mediaUrl;
                  l._fillMediaImg = fillImg;
                }
                assetPromises.push(waitImageReady(l._fillMediaImg));
              }
            }
            if (Array.isArray(l.layers)) {
              mountAndCollectLayerAssets(l.layers);
            }
          }
        };

        if (Array.isArray(currentProjectState.layers)) {
          mountAndCollectLayerAssets(currentProjectState.layers);
          if (window.FishAudioScheduler) {
            if (typeof window.FishAudioScheduler.clearFailed === 'function') {
              window.FishAudioScheduler.clearFailed();
            }
            if (typeof window.FishAudioScheduler.prefetch === 'function') {
              window.FishAudioScheduler.prefetch(currentProjectState.layers);
            }
          }
        }

        if (window.VideoStreamManager && typeof window.VideoStreamManager.ensureLayersLoaded === 'function' && Array.isArray(currentProjectState.layers)) {
          await window.VideoStreamManager.ensureLayersLoaded(currentProjectState.layers);
          const vsm = window.VideoStreamManager;
          if (vsm.isSupported) {
            const pps = window.currentPixelsPerSecond || 80;
            const initSec = Math.abs(window.timelinePanX || 0) / pps;
            const framePromises = [];
            const queuePlayheadFrames = (layers, compSec) => {
              if (!Array.isArray(layers)) return;
              for (let i = 0; i < layers.length; i++) {
                const vl = layers[i];
                if (!vl || vl.hidden) continue;
                const start = vl.startSec !== undefined ? vl.startSec : ((vl.startPx || 0) / pps);
                const dur = vl.durationSec !== undefined ? vl.durationSec : ((vl.widthPx || 400) / pps);
                if (compSec < start || compSec >= start + dur) continue;
                const eff = (typeof window.getLayerEffectivePropsAtTime === 'function') ? window.getLayerEffectivePropsAtTime(vl, compSec) : vl;
                const spd = (eff && eff.speed !== undefined) ? eff.speed : (vl.speed !== undefined && vl.speed > 0 ? vl.speed : 1);
                let clipTime = 0;
                if (window.VideoCompEngine && typeof window.VideoCompEngine.computeLayerClipTime === 'function') {
                  clipTime = window.VideoCompEngine.computeLayerClipTime(vl, compSec, start, spd, vl.sourceOffsetSec || 0);
                } else {
                  clipTime = Math.max(0, (vl.sourceOffsetSec || 0) + (compSec - start) * spd);
                }
                if (vl.type === 'video') {
                  const key = vsm.getSourceKey(vl);
                  if (key && vsm.hasStream(key)) {
                    framePromises.push(vsm.getFrameAsync(key, clipTime).catch(() => null));
                  }
                } else if (vl.type === 'precomp' && Array.isArray(vl.layers)) {
                  queuePlayheadFrames(vl.layers, clipTime);
                }
              }
            };
            queuePlayheadFrames(currentProjectState.layers, initSec);
            if (framePromises.length > 0) await Promise.all(framePromises);
          }
        }

        if (assetPromises.length > 0) {
          await Promise.all(assetPromises);
        }

        if (typeof window.renderMediaGrid === 'function') {
          await window.renderMediaGrid(true);
        }

        if (typeof saveCurrentProjectLayers === 'function' && Array.isArray(currentProjectState.layers) && currentProjectState.layers.length > 0) {
          saveCurrentProjectLayers();
        }
        if (typeof redrawComposition === 'function') {
          redrawComposition('mediaHydrated');
        }
        if (typeof window.renderTimelineLayers === 'function') {
          window.renderTimelineLayers();
        }
      } catch (e) {
        console.warn('Hydrating layers from media pool warning:', e);
      }
    }
    window.hydrateMediaFromPool = hydrateMediaFromPool;
})();
