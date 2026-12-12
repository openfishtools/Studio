/**
 * OpenFishTools Studio — Browser MCP Command Executor
 * Executes MCP Full Creative Suite commands directly against Studio's live runtime:
 * currentProjectState, UndoRedoManager, FishEffectsRegistry, Fish3DText, CardBuilder,
 * FishCustomFonts, FishTemplateEditor, FishExportEngine, and FishDatabase.
 */
(function (global) {
  'use strict';

  const EASING_PRESETS = Object.freeze({
    linear:    [0.0, 0.0, 1.0, 1.0],
    ease:      [0.25, 0.1, 0.25, 1.0],
    easeIn:    [0.42, 0.0, 1.0, 1.0],
    easeOut:   [0.0, 0.0, 0.58, 1.0],
    easeInOut: [0.42, 0.0, 0.58, 1.0],
    expoOut:   [0.16, 1.0, 0.3, 1.0],
    expoInOut: [0.87, 0.0, 0.13, 1.0],
    backOut:   [0.34, 1.56, 0.64, 1.0]
  });

  const READ_ONLY_COMMANDS = new Set([
    'get_project_state',
    'list_projects',
    'list_layers',
    'get_layer',
    'list_media',
    'get_media',
    'list_effects',
    'list_fonts',
    'capture_frame',
    'control_playback'
  ]);

  function getComp() {
    const ps = global.currentActivePrecomp || global.currentProjectState || null;
    if (!ps) throw new Error('No active Studio project loaded in this tab. Open a project in editor.html or desktop.html first.');
    if (!Array.isArray(ps.layers)) ps.layers = [];
    return ps;
  }

  function getCompDimensions() {
    if (typeof global.getActiveCompDimensions === 'function') {
      const dims = global.getActiveCompDimensions(true);
      if (Array.isArray(dims) && dims[0] > 0 && dims[1] > 0) return dims;
    }
    const ps = global.currentProjectState || {};
    if (typeof global.getProjectDimensions === 'function') {
      const dims = global.getProjectDimensions(ps.resolution || '1080p', ps.aspectRatio || '16:9');
      if (Array.isArray(dims) && dims[0] > 0 && dims[1] > 0) return dims;
    }
    return [1920, 1080];
  }

  function getPps() {
    return (typeof global.currentPixelsPerSecond === 'number' && global.currentPixelsPerSecond > 0)
      ? global.currentPixelsPerSecond
      : 80;
  }

  function getPlayheadSec() {
    if (typeof global.currentSec === 'number' && Number.isFinite(global.currentSec)) return global.currentSec;
    if (typeof global.currentPlaybackSec === 'number' && Number.isFinite(global.currentPlaybackSec)) return global.currentPlaybackSec;
    return 0;
  }

  function getProjectFpsSafe() {
    if (typeof global.getProjectFps === 'function') {
      const f = Number(global.getProjectFps());
      if (Number.isFinite(f) && f > 0) return f;
    }
    const ps = global.currentProjectState;
    const f = Number(global.currentTimelineFps || (ps && ps.fps) || 60);
    return Number.isFinite(f) && f > 0 ? f : 60;
  }

  function lookupMarkerMeta(map, timeSec, tolerance) {
    if (!map || typeof map !== 'object') return '';
    const roundedKey = String(Number(timeSec.toFixed(4)));
    const exactCandidates = [timeSec, String(timeSec), roundedKey];
    for (let i = 0; i < exactCandidates.length; i++) {
      const k = exactCandidates[i];
      if (map[k] !== undefined && map[k] !== null && String(map[k]).trim() !== '') {
        return String(map[k]).trim();
      }
    }
    const keys = Object.keys(map);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const kt = parseFloat(k);
      if (Number.isFinite(kt) && Math.abs(kt - timeSec) <= tolerance && map[k] !== undefined && map[k] !== null) {
        const s = String(map[k]).trim();
        if (s !== '') return s;
      }
    }
    return '';
  }

  function readTimelineMarkers() {
    const ps = global.currentProjectState;
    const fps = getProjectFpsSafe();
    const tol = Math.max(0.002, 0.5 / fps);
    const rawBeatmarks = (ps && Array.isArray(ps.beatmarks))
      ? ps.beatmarks
      : (Array.isArray(global.beatmarks) ? global.beatmarks : []);
    const markerNames = (ps && ps.markerNames && typeof ps.markerNames === 'object') ? ps.markerNames : {};
    const markerColors = (ps && ps.markerColors && typeof ps.markerColors === 'object') ? ps.markerColors : {};

    const times = [];
    const addUniqueTime = (val) => {
      const n = Number(val);
      if (!Number.isFinite(n) || n < 0) return;
      const rounded = Number(n.toFixed(4));
      if (!times.some(ex => Math.abs(ex - rounded) <= tol)) {
        times.push(rounded);
      }
    };

    for (let i = 0; i < rawBeatmarks.length; i++) {
      const item = rawBeatmarks[i];
      addUniqueTime(typeof item === 'object' && item !== null ? (item.time !== undefined ? item.time : item.timeSec) : item);
    }
    // Also surface any named markers present in markerNames even if not yet mirrored in beatmarks
    Object.keys(markerNames).forEach(k => {
      if (markerNames[k] !== undefined && markerNames[k] !== null && String(markerNames[k]).trim() !== '') {
        addUniqueTime(parseFloat(k));
      }
    });

    times.sort((a, b) => a - b);
    return times.map(t => {
      const name = lookupMarkerMeta(markerNames, t, tol);
      const color = lookupMarkerMeta(markerColors, t, tol);
      const entry = {
        time: t,
        timeSec: t,
        source: 'timeline',
        layerId: null
      };
      if (name) {
        entry.name = name;
        entry.label = name;
      }
      if (color) {
        entry.color = color;
      }
      return entry;
    });
  }

  function readLayerMarkers(layer) {
    if (!layer || !Array.isArray(layer.markers) || layer.markers.length === 0) return [];
    const out = [];
    for (let i = 0; i < layer.markers.length; i++) {
      const m = layer.markers[i];
      let rawT = NaN;
      let name = '';
      let color = '';
      if (typeof m === 'number' || typeof m === 'string') {
        rawT = Number(m);
      } else if (m && typeof m === 'object') {
        rawT = Number(m.time !== undefined ? m.time : m.timeSec);
        const rawName = m.name !== undefined ? m.name : m.label;
        if (rawName !== undefined && rawName !== null) name = String(rawName).trim();
        if (m.color !== undefined && m.color !== null) color = String(m.color).trim();
      }
      if (!Number.isFinite(rawT) || rawT < 0) continue;
      const t = Number(rawT.toFixed(4));
      const entry = {
        time: t,
        timeSec: t,
        source: 'layer',
        layerId: layer.id,
        layerName: layer.name || layer.type || 'Layer'
      };
      if (name) {
        entry.name = name;
        entry.label = name;
      }
      if (color) {
        entry.color = color;
      }
      out.push(entry);
    }
    out.sort((a, b) => a.time - b.time);
    return out;
  }

  function collectAllLayerMarkers(layers, targetLayerId = null) {
    const collected = [];
    const walk = (arr) => {
      if (!Array.isArray(arr)) return;
      for (let i = 0; i < arr.length; i++) {
        const l = arr[i];
        if (!l) continue;
        if (!targetLayerId || l.id === targetLayerId) {
          const lm = readLayerMarkers(l);
          for (let j = 0; j < lm.length; j++) collected.push(lm[j]);
        }
        if (Array.isArray(l.layers) && l.layers.length > 0) {
          walk(l.layers);
        }
      }
    };
    walk(layers);
    collected.sort((a, b) => a.time - b.time);
    return collected;
  }

  function mergeTimelineAndLayerMarkers(timelineMarkers, layerMarkers) {
    const fps = getProjectFpsSafe();
    const tol = Math.max(0.005, 0.5 / fps);
    const merged = timelineMarkers.map(m => Object.assign({}, m));

    for (let i = 0; i < layerMarkers.length; i++) {
      const lm = layerMarkers[i];
      const existing = merged.find(m => Math.abs(m.time - lm.time) <= tol);
      if (existing) {
        if (!existing.name && lm.name) {
          existing.name = lm.name;
          existing.label = lm.name;
        }
        if (!existing.color && lm.color) {
          existing.color = lm.color;
        }
        if (lm.layerId) {
          if (!Array.isArray(existing.alsoOnLayerIds)) existing.alsoOnLayerIds = [];
          if (!existing.alsoOnLayerIds.includes(lm.layerId)) existing.alsoOnLayerIds.push(lm.layerId);
        }
      } else {
        merged.push(Object.assign({}, lm));
      }
    }
    merged.sort((a, b) => a.time - b.time);
    return merged;
  }

  function parseMarkerInputs(rawMarkers) {
    if (!Array.isArray(rawMarkers)) return [];
    const out = [];
    for (let i = 0; i < rawMarkers.length; i++) {
      const item = rawMarkers[i];
      let rawT = NaN;
      let name = undefined;
      let color = undefined;
      if (typeof item === 'number' || typeof item === 'string') {
        rawT = Number(item);
      } else if (item && typeof item === 'object') {
        rawT = Number(item.time !== undefined ? item.time : item.timeSec);
        const rawName = item.name !== undefined ? item.name : item.label;
        if (rawName !== undefined && rawName !== null) {
          name = String(rawName).trim();
        }
        if (item.color !== undefined && item.color !== null) {
          color = String(item.color).trim();
        }
      }
      if (!Number.isFinite(rawT) || rawT < 0) continue;
      out.push({
        time: Number(rawT.toFixed(4)),
        name,
        color
      });
    }
    return out;
  }

  function serializeLayerMarker(entry) {
    if ((entry.name && entry.name !== '') || (entry.color && entry.color !== '')) {
      const obj = { time: entry.time };
      if (entry.name) {
        obj.name = entry.name;
        obj.label = entry.name;
      }
      if (entry.color) {
        obj.color = entry.color;
      }
      return obj;
    }
    return entry.time;
  }

  function syncTimelineMarkersUI(skipPersist) {
    if (typeof global.renderTimelineBeatmarks === 'function') {
      try { global.renderTimelineBeatmarks(); } catch (_) {}
    }
    if (typeof global.syncTimelineMarkerLabels === 'function') {
      try { global.syncTimelineMarkerLabels(); } catch (_) {}
    } else if (typeof global.syncDesktopMarkerLabels === 'function') {
      try { global.syncDesktopMarkerLabels(); } catch (_) {}
    }
    if (typeof global.updateTimeBadgeBeatmarkState === 'function') {
      try { global.updateTimeBadgeBeatmarkState(); } catch (_) {}
    }
    if (typeof global.syncBeatmarkDrawerUI === 'function') {
      try { global.syncBeatmarkDrawerUI(); } catch (_) {}
    }
    if (!skipPersist && typeof global.saveCurrentProjectBeatmarks === 'function') {
      try { global.saveCurrentProjectBeatmarks(true); } catch (_) {}
    }
  }

  let _cachedNativeStorageDir = undefined;

  function getMcpHttpBaseUrl() {
    try {
      if (global.FishMCPBridge && typeof global.FishMCPBridge.getEndpointUrl === 'function') {
        const ep = global.FishMCPBridge.getEndpointUrl();
        if (typeof ep === 'string' && ep) {
          return ep.replace(/\/mcp\/?$/, '');
        }
      }
    } catch (_) {}
    return null;
  }

  async function getNativeStorageDirCached() {
    if (_cachedNativeStorageDir !== undefined) return _cachedNativeStorageDir;
    try {
      if (global.OFTSNative && global.OFTSNative.storage && typeof global.OFTSNative.storage.getConfig === 'function') {
        const cfg = await global.OFTSNative.storage.getConfig();
        if (cfg && typeof cfg.storage_dir === 'string' && cfg.storage_dir.trim()) {
          _cachedNativeStorageDir = cfg.storage_dir.trim().replace(/[\\/]+$/, '');
          return _cachedNativeStorageDir;
        }
      }
    } catch (_) {}
    _cachedNativeStorageDir = null;
    return null;
  }

  function inferMediaKind(item) {
    if (!item) return 'image';
    const rawType = String(item.type || '').toLowerCase();
    if (rawType === 'image' || rawType === 'video' || rawType === 'audio' || rawType === '3d_model') {
      return rawType;
    }
    const mime = String(item.mimeType || '').toLowerCase();
    if (mime.startsWith('video/')) return 'video';
    if (mime.startsWith('audio/')) return 'audio';
    if (mime.startsWith('model/') || item._hasModelBin || item.modelData) return '3d_model';
    return 'image';
  }

  function collectMediaUsageMap(ps) {
    const usage = new Map();
    const record = (mediaId, ownerId) => {
      if (!mediaId || typeof mediaId !== 'string') return;
      if (!usage.has(mediaId)) usage.set(mediaId, []);
      const arr = usage.get(mediaId);
      if (arr.indexOf(ownerId) === -1) arr.push(ownerId);
    };
    if (ps && ps.environmentMediaId) {
      record(ps.environmentMediaId, 'project:environment');
    }
    const walk = (layers) => {
      if (!Array.isArray(layers)) return;
      for (let i = 0; i < layers.length; i++) {
        const l = layers[i];
        if (!l) continue;
        if (l.mediaId) record(l.mediaId, l.id);
        if (l.fillMediaId) record(l.fillMediaId, l.id);
        if (l.environmentMediaId) record(l.environmentMediaId, l.id);
        if (l.textProps && l.textProps.fillMediaId) record(l.textProps.fillMediaId, l.id);
        if (l.shapeProps && l.shapeProps.fillMediaId) record(l.shapeProps.fillMediaId, l.id);
        if (l.material3D && Array.isArray(l.material3D.slots)) {
          for (let j = 0; j < l.material3D.slots.length; j++) {
            const slot = l.material3D.slots[j];
            if (slot && slot.mediaId) record(slot.mediaId, l.id);
          }
        }
        if (Array.isArray(l.layers)) walk(l.layers);
      }
    };
    if (ps && Array.isArray(ps.layers)) walk(ps.layers);
    return usage;
  }

  function summarizeMediaItem(item, usageMap, httpBaseUrl, storageDir) {
    const id = String(item.id || '');
    const type = inferMediaKind(item);
    const storedOnDisk = Boolean(
      item._storedOnDisk ||
      item._hasModelBin ||
      (typeof item.dataUrl === 'string' && item.dataUrl.startsWith('/local-media/'))
    );
    const filePath = (storedOnDisk && storageDir && id)
      ? `${storageDir}/media/${id}.bin`
      : null;
    const httpUrl = (httpBaseUrl && storedOnDisk && id)
      ? `${httpBaseUrl}/local-media/${encodeURIComponent(id)}`
      : null;
    let thumbUrl = null;
    if (httpUrl) {
      if (type === 'image') thumbUrl = httpUrl;
      else if (type === 'video' || type === '3d_model') thumbUrl = `${httpUrl}?thumb=1`;
    } else if (typeof item.thumbUrl === 'string' && /^https?:\/\//i.test(item.thumbUrl)) {
      thumbUrl = item.thumbUrl;
    }
    const rawDuration = (typeof item.duration === 'number' && Number.isFinite(item.duration) && item.duration > 0)
      ? Number(item.duration.toFixed(4))
      : null;
    return {
      id,
      mediaId: id,
      projectId: item.projectId || null,
      name: item.name || id,
      type,
      mimeType: item.mimeType || null,
      size: (typeof item.size === 'number' && Number.isFinite(item.size)) ? item.size : null,
      width: (typeof item.width === 'number' && item.width > 0) ? item.width : null,
      height: (typeof item.height === 'number' && item.height > 0) ? item.height : null,
      duration: type === 'image' ? null : rawDuration,
      fps: (typeof item.fps === 'number' && item.fps > 0) ? item.fps : null,
      createdAt: item.createdAt || null,
      usedByLayerIds: (usageMap && usageMap.get(id)) ? usageMap.get(id).slice() : [],
      storedOnDisk,
      httpUrl,
      thumbUrl,
      filePath
    };
  }

  async function collectProjectMediaPool(projectId, opts) {
    const options = opts || {};
    const includeAll = Boolean(options.includeAllProjects);
    const ps = global.currentProjectState || null;
    const targetProjectId = projectId || (ps ? ps.id : null);
    const usageMap = collectMediaUsageMap(ps);
    const merged = new Map();

    const mergeItem = (m) => {
      if (!m || !m.id) return;
      const id = String(m.id);
      const prev = merged.get(id);
      if (!prev) {
        merged.set(id, m);
      } else {
        merged.set(id, Object.assign({}, prev, m, {
          width: m.width || prev.width || null,
          height: m.height || prev.height || null,
          duration: m.duration || prev.duration || null,
          mimeType: m.mimeType || prev.mimeType || null,
          size: m.size || prev.size || null
        }));
      }
    };

    try {
      if (includeAll && global.OFTSNative && global.OFTSNative.storage && typeof global.OFTSNative.storage.listMedia === 'function') {
        const allNative = (await global.OFTSNative.storage.listMedia(null, false)) || [];
        allNative.forEach(mergeItem);
      } else if (targetProjectId && global.FishDatabase && typeof global.FishDatabase.getProjectMedia === 'function') {
        const dbItems = (await global.FishDatabase.getProjectMedia(targetProjectId, false)) || [];
        dbItems.forEach(mergeItem);
      }
    } catch (_) {}

    if (global._activeMediaMap && typeof global._activeMediaMap.forEach === 'function') {
      global._activeMediaMap.forEach((m) => {
        if (!m || !m.id) return;
        const mid = String(m.id);
        const matchesProject = includeAll || !targetProjectId || !m.projectId || m.projectId === targetProjectId || usageMap.has(mid);
        if (matchesProject) mergeItem(m);
      });
    }

    // Ensure any media referenced by current layers is included even if stored under another projectId
    if (global.FishDatabase && typeof global.FishDatabase.getMedia === 'function') {
      for (const refId of usageMap.keys()) {
        if (merged.has(refId)) continue;
        if (refId.startsWith('mtex_') || refId.startsWith('builtin_env:')) continue;
        try {
          const rec = await global.FishDatabase.getMedia(refId, false);
          if (rec && rec.id) mergeItem(rec);
        } catch (_) {}
      }
    }

    const httpBaseUrl = getMcpHttpBaseUrl();
    const storageDir = await getNativeStorageDirCached();
    const typeFilter = (options.type && options.type !== 'all') ? String(options.type).toLowerCase() : null;
    const searchNeedle = options.search ? String(options.search).trim().toLowerCase() : '';

    let summaries = [];
    merged.forEach((item) => {
      const s = summarizeMediaItem(item, usageMap, httpBaseUrl, storageDir);
      if (typeFilter && s.type !== typeFilter) return;
      if (searchNeedle && !s.name.toLowerCase().includes(searchNeedle) && !s.id.toLowerCase().includes(searchNeedle)) return;
      summaries.push(s);
    });

    summaries.sort((a, b) => {
      const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
      const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
      if (ta !== tb) return (ta || 0) - (tb || 0);
      return a.id.localeCompare(b.id);
    });

    return summaries;
  }

  async function resolveMediaItemById(mediaId, hydrateBlob) {
    if (!mediaId) return null;
    const id = String(mediaId);
    let item = (global._activeMediaMap && global._activeMediaMap.get(id)) || null;
    if (item && (!hydrateBlob || item.blob || (typeof item.dataUrl === 'string' && item.dataUrl))) {
      return item;
    }
    if (global.FishDatabase && typeof global.FishDatabase.getMedia === 'function') {
      try {
        const rec = await global.FishDatabase.getMedia(id, Boolean(hydrateBlob));
        if (rec) {
          item = item ? Object.assign({}, item, rec) : rec;
        }
      } catch (_) {}
    }
    if (!item && global.FishDatabase && typeof global.FishDatabase.getProjectMedia === 'function' && global.currentProjectState) {
      try {
        const list = (await global.FishDatabase.getProjectMedia(global.currentProjectState.id, Boolean(hydrateBlob))) || [];
        item = list.find(m => m && String(m.id) === id) || null;
      } catch (_) {}
    }
    return item;
  }

  async function renderMediaPreviewBase64(item, maxDim) {
    if (!item || typeof document === 'undefined') return null;
    const kind = inferMediaKind(item);
    if (kind === 'audio') return null;
    const cap = Math.max(64, Math.min(1920, Number(maxDim) || 640));

    const drawImageUrl = async (srcUrl) => {
      if (!srcUrl || typeof Image === 'undefined') return null;
      return await new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          try {
            const natW = img.naturalWidth || img.width || 0;
            const natH = img.naturalHeight || img.height || 0;
            if (!natW || !natH) { resolve(null); return; }
            const scale = Math.min(1, cap / Math.max(natW, natH));
            const outW = Math.max(16, Math.round(natW * scale));
            const outH = Math.max(16, Math.round(natH * scale));
            const cv = document.createElement('canvas');
            cv.width = outW;
            cv.height = outH;
            const c = cv.getContext('2d');
            c.drawImage(img, 0, 0, outW, outH);
            const dataUrl = cv.toDataURL('image/png');
            const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
            resolve({
              base64,
              mimeType: 'image/png',
              previewWidth: outW,
              previewHeight: outH,
              naturalWidth: natW,
              naturalHeight: natH
            });
          } catch (_) {
            resolve(null);
          }
        };
        img.onerror = () => resolve(null);
        img.src = srcUrl;
      });
    };

    if (kind === '3d_model') {
      if (typeof item.thumbUrl === 'string' && item.thumbUrl.startsWith('data:image/')) {
        return await drawImageUrl(item.thumbUrl);
      }
      return null;
    }

    let objUrl = null;
    try {
      let src = null;
      if (item.blob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        objUrl = URL.createObjectURL(item.blob);
        src = objUrl;
      } else if (typeof item.dataUrl === 'string' && item.dataUrl) {
        src = item.dataUrl;
      } else if (item._storedOnDisk && item.id) {
        src = '/local-media/' + encodeURIComponent(String(item.id));
      }

      if (kind === 'image') {
        return await drawImageUrl(src);
      }

      if (kind === 'video') {
        if (typeof item.thumbUrl === 'string' && item.thumbUrl.startsWith('data:image/')) {
          const thumbRes = await drawImageUrl(item.thumbUrl);
          if (thumbRes) return thumbRes;
        }
        if (!src) return null;
        return await new Promise((resolve) => {
          const vid = document.createElement('video');
          vid.preload = 'auto';
          vid.muted = true;
          vid.playsInline = true;
          vid.crossOrigin = 'anonymous';
          let settled = false;
          const done = (val) => {
            if (settled) return;
            settled = true;
            try { vid.pause(); vid.removeAttribute('src'); vid.load(); } catch (_) {}
            resolve(val);
          };
          const timer = setTimeout(() => done(null), 5000);
          const grab = () => {
            clearTimeout(timer);
            try {
              const natW = vid.videoWidth || 0;
              const natH = vid.videoHeight || 0;
              if (!natW || !natH) { done(null); return; }
              const scale = Math.min(1, cap / Math.max(natW, natH));
              const outW = Math.max(16, Math.round(natW * scale));
              const outH = Math.max(16, Math.round(natH * scale));
              const cv = document.createElement('canvas');
              cv.width = outW;
              cv.height = outH;
              cv.getContext('2d').drawImage(vid, 0, 0, outW, outH);
              const dataUrl = cv.toDataURL('image/png');
              done({
                base64: dataUrl.replace(/^data:image\/png;base64,/, ''),
                mimeType: 'image/png',
                previewWidth: outW,
                previewHeight: outH,
                naturalWidth: natW,
                naturalHeight: natH
              });
            } catch (_) {
              done(null);
            }
          };
          vid.onloadeddata = () => {
            if (vid.readyState >= 2) grab();
          };
          vid.onseeked = grab;
          vid.onerror = () => { clearTimeout(timer); done(null); };
          vid.src = src;
        });
      }
    } finally {
      if (objUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        try { URL.revokeObjectURL(objUrl); } catch (_) {}
      }
    }
    return null;
  }

  function findLayer(layerId) {
    if (!layerId) throw new Error('layerId is required');
    if (typeof global.findLayerById === 'function') {
      const found = global.findLayerById(layerId);
      if (found) return found;
    }
    const comp = getComp();
    const walk = (arr) => {
      if (!Array.isArray(arr)) return null;
      for (let i = 0; i < arr.length; i++) {
        const l = arr[i];
        if (!l) continue;
        if (l.id === layerId) return l;
        if (Array.isArray(l.layers)) {
          const hit = walk(l.layers);
          if (hit) return hit;
        }
      }
      return null;
    };
    const found = walk(comp.layers);
    if (!found) throw new Error(`Layer not found: "${layerId}"`);
    return found;
  }

  function snapshotUndo(skip) {
    if (skip) return;
    if (global.UndoRedoManager && typeof global.UndoRedoManager.recordSnapshot === 'function') {
      try { global.UndoRedoManager.recordSnapshot(); } catch (_) {}
    }
  }

  function commitUI(reason, affectedLayer, skipPersist = false) {
    if (typeof global.invalidateEffectivePropsCache === 'function') {
      global.invalidateEffectivePropsCache(affectedLayer && affectedLayer.id);
    }
    if (affectedLayer && typeof global.invalidatePreviewCacheForLayer === 'function') {
      global.invalidatePreviewCacheForLayer(affectedLayer);
    }
    if (global.PreviewCacheManager) {
      try {
        if (!affectedLayer || reason === 'delete_layers' || reason === 'create_layer' || reason === 'batch_operations' || reason === 'reorder_layer' || reason === 'group_layers' || reason === 'update_project_settings') {
          if (typeof global.PreviewCacheManager.clearAll === 'function') global.PreviewCacheManager.clearAll('all');
          else if (typeof global.PreviewCacheManager.clear === 'function') global.PreviewCacheManager.clear();
        }
        if (typeof global.PreviewCacheManager.syncStateWithProject === 'function') {
          global.PreviewCacheManager.syncStateWithProject();
        }
      } catch (_) {}
    }
    if (affectedLayer && global.Fish3DText && typeof global.Fish3DText.invalidateLayerMesh === 'function') {
      if (affectedLayer.type === 'text' || (affectedLayer.type === 'image' && affectedLayer.image3DExtrude)) {
        affectedLayer._text3dInvalGen = (affectedLayer._text3dInvalGen || 0) + 1;
        global.Fish3DText.invalidateLayerMesh(affectedLayer);
      }
    }
    if (typeof global.renderTimelineLayers === 'function') {
      try { global.renderTimelineLayers(); } catch (_) {}
    }
    if (typeof global.syncInspectorState === 'function') {
      try { global.syncInspectorState(); } catch (_) {}
    }
    if (typeof global.redrawComposition === 'function') {
      global.redrawComposition('projectMutated', true);
    }
    if (!skipPersist && typeof global.saveCurrentProjectLayers === 'function') {
      try { global.saveCurrentProjectLayers(); } catch (_) {}
    }
  }

  function notifyToast(msg) {
    if (typeof global.showToast === 'function') {
      global.showToast(msg, 'info', 2000);
    } else if (typeof global.showEditorToast === 'function') {
      global.showEditorToast(msg, 2000);
    }
  }

  function summarizeLayer(layer, includeNested = true) {
    const [cw, ch] = getCompDimensions();
    const isCam = (layer.type === 'camera');
    const out = {
      id: layer.id,
      name: layer.name || layer.type || 'Layer',
      type: layer.type || 'unknown',
      shapeType: layer.shapeType || undefined,
      lightType: layer.lightType || undefined,
      visible: layer.hidden !== true,
      locked: Boolean(layer.locked),
      is3D: Boolean(layer.is3D),
      startSec: Number(layer.startSec || 0),
      durationSec: Number(layer.durationSec || 0),
      parentId: layer.parentId || null,
      posX: layer.posX !== undefined ? Number(layer.posX) : (isCam ? 0 : cw / 2),
      posY: layer.posY !== undefined ? Number(layer.posY) : (isCam ? 0 : ch / 2),
      posZ: Number(layer.posZ || 0),
      scaleW: layer.scaleW,
      scaleH: layer.scaleH,
      scaleZ: layer.scaleZ !== undefined ? Number(layer.scaleZ) : undefined,
      rotation: Number(layer.rotZ !== undefined ? layer.rotZ : (layer.rotation || 0)),
      rotX: Number(layer.rotX || 0),
      rotY: Number(layer.rotY || 0),
      opacity: layer.opacity !== undefined ? Number(layer.opacity) : 1,
      effectsCount: Array.isArray(layer.effects) ? layer.effects.length : 0,
      markersCount: Array.isArray(layer.markers) ? layer.markers.length : 0,
      keyframeProps: layer.keyframes ? Object.keys(layer.keyframes).filter(k => Array.isArray(layer.keyframes[k]) && layer.keyframes[k].length > 0) : [],
      expressionProps: layer.expressions ? Object.keys(layer.expressions).filter(k => layer.expressions[k]) : []
    };
    if (out.markersCount > 0) {
      out.markers = readLayerMarkers(layer);
    }
    if (isCam) {
      out.cameraLens = layer.cameraLens !== undefined ? Number(layer.cameraLens) : 50;
      out.cameraZoom = layer.cameraZoom !== undefined ? Number(layer.cameraZoom) : 100;
    }
    if (layer.type === 'light') {
      out.color = layer.color || '#ffffff';
      out.intensity = layer.intensity !== undefined ? Number(layer.intensity) : 100;
      if (layer.radius !== undefined) out.radius = Number(layer.radius);
    }
    if (layer.type === 'text' && layer.textProps) {
      out.text = layer.textProps.text || '';
      out.fontFamily = layer.textProps.fontFamily;
      out.fontSize = layer.textProps.fontSize;
    }
    if (layer.type === 'image') {
      out.mediaId = layer.mediaId || layer.fillMediaId || null;
      out.image3DExtrude = Boolean(layer.image3DExtrude);
    }
    if (includeNested && Array.isArray(layer.layers) && layer.layers.length > 0) {
      out.children = layer.layers.map(c => summarizeLayer(c, true));
    }
    return out;
  }

  function sanitizeLayerDetail(layer) {
    const out = {};
    for (const key of Object.keys(layer)) {
      if (key.startsWith('_')) continue;
      const v = layer[key];
      if (typeof v === 'function') continue;
      if (typeof HTMLElement !== 'undefined' && v instanceof HTMLElement) continue;
      if (key === 'dataUrl' || key === 'thumbUrl' || key === 'fillMediaUrl') {
        if (typeof v === 'string' && v.length > 160) {
          out[key] = v.slice(0, 64) + `...[omitted ${v.length} chars]`;
          continue;
        }
      }
      if (key === 'layers' && Array.isArray(v)) {
        out.layers = v.map(c => summarizeLayer(c, true));
        continue;
      }
      try {
        out[key] = JSON.parse(JSON.stringify(v));
      } catch (_) {}
    }
    return out;
  }

  function normalizeOpacity(val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return 1;
    return n > 1 ? Math.max(0, Math.min(1, n / 100)) : Math.max(0, Math.min(1, n));
  }

  function applyTransformAndProps(layer, patch) {
    if (!layer || !patch || typeof patch !== 'object') return;
    const [cw, ch] = getCompDimensions();
    const pps = getPps();

    // Apply scale first so normX/normY use the final dimensions
    const isCam = (layer.type === 'camera');
    let dimsChanged = false;
    if (patch.scaleW !== undefined) {
      layer.scaleW = Number(patch.scaleW);
      if (!isCam) layer.normW = Math.abs(layer.scaleW) / cw;
      layer._userResized = true;
      dimsChanged = true;
    }
    if (patch.scaleH !== undefined) {
      layer.scaleH = Number(patch.scaleH);
      if (!isCam) layer.normH = Math.abs(layer.scaleH) / ch;
      layer._userResized = true;
      dimsChanged = true;
    }
    if (patch.scaleZ !== undefined) layer.scaleZ = Number(patch.scaleZ);

    // Friendly center-offset x/y/z OR direct posX/posY/posZ
    // Note: Camera layers use (0,0,0) as composition center; visual layers use (cw/2, ch/2, 0)
    if (patch.posX !== undefined) {
      layer.posX = Number(patch.posX);
      if (!isCam) layer.normX = (layer.posX - (Number(layer.scaleW) || 0) / 2) / cw;
    } else if (patch.x !== undefined) {
      layer.posX = isCam ? Number(patch.x) : ((cw / 2) + Number(patch.x));
      if (!isCam) layer.normX = (layer.posX - (Number(layer.scaleW) || 0) / 2) / cw;
    } else if (dimsChanged && !isCam && layer.posX !== undefined) {
      layer.normX = (Number(layer.posX) - (Number(layer.scaleW) || 0) / 2) / cw;
    }
    if (patch.posY !== undefined) {
      layer.posY = Number(patch.posY);
      if (!isCam) layer.normY = (layer.posY - (Number(layer.scaleH) || 0) / 2) / ch;
    } else if (patch.y !== undefined) {
      layer.posY = isCam ? Number(patch.y) : ((ch / 2) + Number(patch.y));
      if (!isCam) layer.normY = (layer.posY - (Number(layer.scaleH) || 0) / 2) / ch;
    } else if (dimsChanged && !isCam && layer.posY !== undefined) {
      layer.normY = (Number(layer.posY) - (Number(layer.scaleH) || 0) / 2) / ch;
    }
    if (patch.posZ !== undefined) layer.posZ = Number(patch.posZ);
    else if (patch.z !== undefined) layer.posZ = Number(patch.z);

    if (patch.anchorX !== undefined) layer.anchorX = Number(patch.anchorX);
    if (patch.anchorY !== undefined) layer.anchorY = Number(patch.anchorY);
    if (patch.anchorZ !== undefined) layer.anchorZ = Number(patch.anchorZ);

    if (patch.rotZ !== undefined) {
      layer.rotZ = Number(patch.rotZ);
      layer.rotation = layer.rotZ;
    } else if (patch.rotation !== undefined) {
      layer.rotation = Number(patch.rotation);
      layer.rotZ = layer.rotation;
    }
    if (patch.rotX !== undefined) layer.rotX = Number(patch.rotX);
    else if (patch.rotationX !== undefined) layer.rotX = Number(patch.rotationX);
    if (patch.rotY !== undefined) layer.rotY = Number(patch.rotY);
    else if (patch.rotationY !== undefined) layer.rotY = Number(patch.rotationY);

    if (patch.skewX !== undefined) layer.skewX = Number(patch.skewX);
    if (patch.skewY !== undefined) layer.skewY = Number(patch.skewY);
    if (patch.opacity !== undefined) layer.opacity = normalizeOpacity(patch.opacity);

    if (patch.name !== undefined) layer.name = String(patch.name);
    if (patch.visible !== undefined) layer.hidden = !patch.visible;
    if (patch.hidden !== undefined) layer.hidden = Boolean(patch.hidden);
    if (patch.locked !== undefined) layer.locked = Boolean(patch.locked);
    if (patch.is3D !== undefined) layer.is3D = Boolean(patch.is3D);
    if (patch.blendMode !== undefined) layer.blendMode = String(patch.blendMode);
    if (patch.parentId !== undefined) layer.parentId = patch.parentId || null;

    if (patch.startSec !== undefined) {
      layer.startSec = Math.max(0, Number(patch.startSec));
      layer.startPx = Math.round(layer.startSec * pps);
    }
    if (patch.durationSec !== undefined) {
      layer.durationSec = Math.max(0.05, Number(patch.durationSec));
      layer.widthPx = Math.max(20, Math.round(layer.durationSec * pps));
      layer.isDurationExplicit = true;
    }

    if (patch.fillType !== undefined) layer.fillType = String(patch.fillType);
    if (patch.fillColor !== undefined) {
      layer.fillColor = String(patch.fillColor);
      layer.color = layer.fillColor;
      layer._fillDirty = true;
    }

    // 3D Image Extrude & Bevel options
    if (patch.image3DExtrude !== undefined) {
      layer.image3DExtrude = Boolean(patch.image3DExtrude);
      if (layer.image3DExtrude) layer.is3D = true;
    }
    if (patch.image3DSideMode !== undefined) layer.image3DSideMode = String(patch.image3DSideMode);
    if (patch.image3DSideColor !== undefined) layer.image3DSideColor = String(patch.image3DSideColor);
    if (patch.image3DFrontTexture !== undefined) layer.image3DFrontTexture = Boolean(patch.image3DFrontTexture);

    // Light & Camera options
    if (patch.lightType !== undefined) layer.lightType = String(patch.lightType);
    if (patch.lightIntensity !== undefined) layer.lightIntensity = Number(patch.lightIntensity);
    if (patch.lightColor !== undefined) {
      layer.lightColor = String(patch.lightColor);
      layer.fillColor = layer.lightColor;
    }
    if (patch.cameraZoom !== undefined) layer.cameraZoom = Number(patch.cameraZoom);
    if (patch.cameraLens !== undefined) layer.cameraLens = Number(patch.cameraLens);

    // Deep merge textProps / shapeProps / lightProps / cameraProps
    if (patch.text !== undefined) {
      if (!layer.textProps) {
        layer.textProps = (global.FishTextEngine && typeof global.FishTextEngine.getDefaultProps === 'function')
          ? global.FishTextEngine.getDefaultProps()
          : {};
      }
      layer.textProps.text = String(patch.text);
      layer._textDirty = true;
    }
    if (patch.textProps && typeof patch.textProps === 'object') {
      if (!layer.textProps) {
        layer.textProps = (global.FishTextEngine && typeof global.FishTextEngine.getDefaultProps === 'function')
          ? global.FishTextEngine.getDefaultProps()
          : {};
      }
      Object.assign(layer.textProps, patch.textProps);
      layer._textDirty = true;
      if (layer._textBufferCanvas) layer._textBufferCanvas._lastRenderKey = null;
      layer._textMbCanvas = null;
      if (layer.type === 'text' && global.FishTextEngine && typeof global.FishTextEngine.getNaturalSize === 'function' && patch.scaleW === undefined && patch.scaleH === undefined) {
        try {
          const nat = global.FishTextEngine.getNaturalSize(layer);
          if (nat && nat.width > 0 && nat.height > 0) {
            const tx = (typeof layer.transformScaleX === 'number' && layer.transformScaleX > 0) ? layer.transformScaleX : 1;
            const ty = (typeof layer.transformScaleY === 'number' && layer.transformScaleY > 0) ? layer.transformScaleY : 1;
            layer.scaleW = Math.round(nat.width * tx);
            layer.scaleH = Math.round(nat.height * ty);
            layer.mediaWidth = nat.width;
            layer.mediaHeight = nat.height;
            layer.normW = Math.abs(layer.scaleW) / cw;
            layer.normH = Math.abs(layer.scaleH) / ch;
          }
        } catch (_) {}
      }
    }
    if (patch.shapeProps && typeof patch.shapeProps === 'object') {
      layer.shapeProps = Object.assign({}, layer.shapeProps || {}, patch.shapeProps);
      if (layer._shapeBufferCanvas) layer._shapeBufferCanvas._lastShapeKey = null;
    }
    if (patch.lightProps && typeof patch.lightProps === 'object') {
      layer.lightProps = Object.assign({}, layer.lightProps || {}, patch.lightProps);
    }
    if (patch.cameraProps && typeof patch.cameraProps === 'object') {
      layer.cameraProps = Object.assign({}, layer.cameraProps || {}, patch.cameraProps);
    }
  }

  function resolveEasingArray(kf) {
    if (Array.isArray(kf.bezier) && kf.bezier.length === 4) {
      return kf.bezier.map(Number);
    }
    if (Array.isArray(kf.easing) && kf.easing.length === 4) {
      return kf.easing.map(Number);
    }
    const easeName = typeof kf.ease === 'string' ? kf.ease : (typeof kf.easing === 'string' ? kf.easing : '');
    if (easeName) {
      const normalized = easeName.replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      if (EASING_PRESETS[easeName]) return EASING_PRESETS[easeName].slice();
      if (EASING_PRESETS[normalized]) return EASING_PRESETS[normalized].slice();
    }
    return EASING_PRESETS.easeOut.slice();
  }

  function applyKeyframesToLayer(layer, property, keyframes, replaceExisting = false) {
    if (!layer || !property || !Array.isArray(keyframes)) return;
    if (!layer.keyframes || typeof layer.keyframes !== 'object') layer.keyframes = {};
    const [cw, ch] = getCompDimensions();

    // Map friendly single-axis aliases into Studio's native compound keyframe properties
    const isCam = (layer.type === 'camera');
    const axisMap = {
      x: { compound: 'move', field: 'posX', offset: isCam ? 0 : cw / 2 },
      posX: { compound: 'move', field: 'posX', offset: 0 },
      y: { compound: 'move', field: 'posY', offset: isCam ? 0 : ch / 2 },
      posY: { compound: 'move', field: 'posY', offset: 0 },
      z: { compound: 'move', field: 'posZ', offset: 0 },
      posZ: { compound: 'move', field: 'posZ', offset: 0 },
      anchorX: { compound: 'move', field: 'anchorX', offset: 0 },
      anchorY: { compound: 'move', field: 'anchorY', offset: 0 },
      anchorZ: { compound: 'move', field: 'anchorZ', offset: 0 },
      rotation: { compound: 'rotate', field: 'rotZ', offset: 0 },
      rotZ: { compound: 'rotate', field: 'rotZ', offset: 0 },
      rotationX: { compound: 'rotate', field: 'rotX', offset: 0 },
      rotX: { compound: 'rotate', field: 'rotX', offset: 0 },
      rotationY: { compound: 'rotate', field: 'rotY', offset: 0 },
      rotY: { compound: 'rotate', field: 'rotY', offset: 0 },
      scaleW: { compound: 'scale', field: 'scaleW', offset: 0 },
      scaleH: { compound: 'scale', field: 'scaleH', offset: 0 },
      scaleZ: { compound: 'scale', field: 'scaleZ', offset: 0 },
      skewX: { compound: 'skew', field: 'skewX', offset: 0 },
      skewY: { compound: 'skew', field: 'skewY', offset: 0 },
      opacity: { compound: 'opacity', field: 'opacity', normalizeOp: true }
    };

    const mapped = axisMap[property];
    const targetProp = mapped ? mapped.compound : property;

    if (replaceExisting || !Array.isArray(layer.keyframes[targetProp])) {
      layer.keyframes[targetProp] = [];
    }
    const list = layer.keyframes[targetProp];

    const getDefaultCompoundVal = () => {
      if (targetProp === 'move') {
        return {
          posX: layer.posX !== undefined ? Number(layer.posX) : (isCam ? 0 : cw / 2),
          posY: layer.posY !== undefined ? Number(layer.posY) : (isCam ? 0 : ch / 2),
          posZ: Number(layer.posZ || 0),
          anchorX: Number(layer.anchorX || 0),
          anchorY: Number(layer.anchorY || 0),
          anchorZ: Number(layer.anchorZ || 0)
        };
      }
      if (targetProp === 'rotate') {
        return {
          rotZ: Number(layer.rotZ !== undefined ? layer.rotZ : (layer.rotation || 0)),
          rotX: Number(layer.rotX || 0),
          rotY: Number(layer.rotY || 0)
        };
      }
      if (targetProp === 'scale') {
        return {
          scaleW: Number(layer.scaleW || 400),
          scaleH: Number(layer.scaleH || 400),
          scaleZ: Number(layer.scaleZ || 200)
        };
      }
      if (targetProp === 'skew') {
        return { skewX: Number(layer.skewX || 0), skewY: Number(layer.skewY || 0) };
      }
      if (targetProp === 'opacity') {
        return { opacity: layer.opacity !== undefined ? Number(layer.opacity) : 1 };
      }
      return {};
    };

    for (const kf of keyframes) {
      const rawTime = kf.time !== undefined ? kf.time : (kf.timeSec !== undefined ? kf.timeSec : 0);
      const t = Math.max(0, Number(rawTime) || 0);
      const easing = resolveEasingArray(kf);
      let existing = list.find(item => Math.abs(item.time - t) < 0.002);

      if (mapped) {
        const rawVal = mapped.normalizeOp ? normalizeOpacity(kf.value) : (Number(kf.value) + (mapped.offset || 0));
        if (existing) {
          existing.value = Object.assign(getDefaultCompoundVal(), existing.value || {});
          existing.value[mapped.field] = rawVal;
          if (mapped.field === 'rotZ') existing.value.rotation = rawVal;
          existing.easing = easing;
        } else {
          const valObj = getDefaultCompoundVal();
          valObj[mapped.field] = rawVal;
          if (mapped.field === 'rotZ') valObj.rotation = rawVal;
          list.push({ time: t, value: valObj, easing });
        }
      } else {
        // Compound object value or effect param scalar value
        let valObj;
        if (kf.value && typeof kf.value === 'object') {
          valObj = Object.assign(getDefaultCompoundVal(), kf.value);
        } else if (targetProp.includes(':')) {
          const paramId = targetProp.split(':').slice(1).join(':');
          valObj = { [paramId]: Number(kf.value) };
        } else {
          valObj = { value: Number(kf.value) };
        }
        if (existing) {
          existing.value = Object.assign({}, existing.value || {}, valObj);
          existing.easing = easing;
        } else {
          list.push({ time: t, value: valObj, easing });
        }
      }
    }

    list.sort((a, b) => a.time - b.time);
    list._isSorted = true;
    return { property: targetProp, count: list.length, keyframes: list };
  }

  function addEffectDirect(layer, effectType, params = {}) {
    const reg = (global.FishEffects && global.FishEffects.registry) || global.FishEffectsRegistry;
    const def = reg && typeof reg.get === 'function' ? reg.get(effectType) : null;
    if (!def) {
      throw new Error(`Unknown effect type "${effectType}". Call list_effects to see all registered effect IDs.`);
    }
    if (!Array.isArray(layer.effects)) layer.effects = [];
    const fx = {
      id: 'fx_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      type: def.id || effectType,
      name: def.name || def.label || effectType,
      disabled: false
    };
    if (Array.isArray(def.params)) {
      def.params.forEach(p => {
        if (p && p.id !== undefined && p.default !== undefined) {
          fx[p.id] = p.default;
        }
      });
    }
    if (params && typeof params === 'object') {
      Object.assign(fx, params);
    }
    layer.effects.push(fx);
    return fx;
  }

  function resolveInterpolatedArgs(obj, prevResult, resultsList) {
    if (typeof obj === 'string') {
      if (obj.startsWith('$prev.')) {
        const pathKeys = obj.slice(6).split('.');
        let cur = prevResult;
        for (const k of pathKeys) cur = cur && cur[k];
        return cur !== undefined ? cur : obj;
      }
      const m = obj.match(/^\$op(\d+)\.(.+)$/);
      if (m) {
        let cur = resultsList[Number(m[1])];
        for (const k of m[2].split('.')) cur = cur && cur[k];
        return cur !== undefined ? cur : obj;
      }
      return obj;
    }
    if (Array.isArray(obj)) {
      return obj.map(item => resolveInterpolatedArgs(item, prevResult, resultsList));
    }
    if (obj && typeof obj === 'object') {
      const next = {};
      for (const k of Object.keys(obj)) {
        next[k] = resolveInterpolatedArgs(obj[k], prevResult, resultsList);
      }
      return next;
    }
    return obj;
  }

  async function dataUrlToFile(dataUrl, filename, fallbackMime) {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    return new File([blob], filename || 'media.png', { type: blob.type || fallbackMime || 'application/octet-stream' });
  }

  async function saveBlobToLocalServer(blob, filename, outputPath) {
    if (
      global.FishMCPBridge &&
      global.FishMCPBridge.transport &&
      typeof global.FishMCPBridge.transport.saveExport === 'function'
    ) {
      return await global.FishMCPBridge.transport.saveExport(blob, filename, outputPath);
    }
    throw new Error('Saving exports directly to disk is exclusive to OpenFishTools Studio Standalone.');
  }

  // =========================================================================
  // COMMAND HANDLERS
  // =========================================================================
  const HANDLERS = {
    async get_project_state() {
      const ps = global.currentProjectState;
      if (!ps) {
        return {
          inEditor: false,
          page: global.location ? global.location.pathname : '',
          message: 'Currently on Home/Projects hub (no project open in editor). Use list_projects / open_project / create_project.'
        };
      }
      const [w, h] = getCompDimensions();
      const comp = getComp();
      const timelineMarkers = readTimelineMarkers();
      const namedMarkers = timelineMarkers.filter(m => Boolean(m.name));
      const allLayerMarkers = collectAllLayerMarkers(comp.layers);
      let mediaPool = [];
      try {
        mediaPool = await collectProjectMediaPool(ps.id);
      } catch (_) {
        mediaPool = [];
      }
      return {
        inEditor: true,
        id: ps.id,
        name: ps.name,
        aspectRatio: ps.aspectRatio || '16:9',
        resolution: ps.resolution || '1080p',
        width: w,
        height: h,
        fps: typeof global.getProjectFps === 'function' ? global.getProjectFps() : (ps.fps || 60),
        duration: typeof global.getProjectTotalDuration === 'function' ? global.getProjectTotalDuration() : (ps.duration || 5),
        bgColor: ps.bgColor || '#000000',
        threeDEngine: ps.threeDEngine || 'classic',
        enableReflection: Boolean(ps.enableReflection),
        aoMode: ps.aoMode || 'off',
        environmentMediaId: ps.environmentMediaId || null,
        currentTime: getPlayheadSec(),
        isPlaying: Boolean(global.isTimelinePlaying),
        activePrecomp: global.currentActivePrecomp ? { id: global.currentActivePrecomp.id, name: global.currentActivePrecomp.name } : null,
        selectedLayerIds: global.selectedLayerIds ? Array.from(global.selectedLayerIds) : (global.selectedLayerId ? [global.selectedLayerId] : []),
        beatmarksCount: timelineMarkers.length,
        beatmarks: timelineMarkers.map(m => m.time),
        markerNames: (ps.markerNames && typeof ps.markerNames === 'object') ? Object.assign({}, ps.markerNames) : {},
        markers: timelineMarkers,
        namedMarkers: namedMarkers,
        layerMarkersCount: allLayerMarkers.length,
        mediaPoolCount: mediaPool.length,
        mediaPool: mediaPool,
        coordinateSystem: {
          canvasWidth: w,
          canvasHeight: h,
          canvasCenter: { posX: w / 2, posY: h / 2, posZ: 0 },
          axes: '+X right, +Y down, +Z closer to camera, -Z deeper into scene (farther from camera)',
          visualLayers: 'posX/posY use absolute canvas coordinates (0..width, 0..height; center is width/2, height/2). Shorthand x/y are offsets from canvas center.',
          cameraLayer: 'Camera posX/posY/posZ are offsets from composition center (0, 0, 0). Camera eye sits at world (width/2 + posX, height/2 + posY, posZ + D) looking toward -Z, where D = 1000 * (cameraLens / 50). Positive posZ pulls camera BACK (wider view); negative posZ pushes camera FORWARD (closer). Positive rotY pans RIGHT; negative rotX tilts DOWN. Keep camera scaleW=width and scaleH=height for undistorted framing.',
          lightLayer: 'Lights use the same world coordinates as visual layers: (width/2, height/2, 0) is canvas center, -Z is deeper into the scene.'
        },
        layersCount: comp.layers.length,
        layers: comp.layers.map(l => summarizeLayer(l, false))
      };
    },

    async list_projects() {
      if (!global.FishDatabase || typeof global.FishDatabase.getProjects !== 'function') {
        throw new Error('FishDatabase is not available on this page.');
      }
      const projects = (await global.FishDatabase.getProjects()) || [];
      return {
        count: projects.length,
        projects: projects.map(p => ({
          id: p.id,
          name: p.name,
          aspectRatio: p.aspectRatio,
          resolution: p.resolution,
          fps: p.fps,
          duration: p.duration,
          bgColor: p.bgColor,
          updatedAt: p.updatedAt || p.createdAt || null
        }))
      };
    },

    async create_project(args) {
      if (!global.FishDatabase || typeof global.FishDatabase.saveProject !== 'function') {
        throw new Error('FishDatabase is not available.');
      }
      const id = 'prj_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
      const name = String(args.name || 'AI Project');
      const aspectRatio = args.aspectRatio || '16:9';
      const resolution = args.resolution || '1080p';
      const fps = Number(args.fps) || 60;
      const duration = Number(args.duration) || 5;
      const bgColor = args.bgColor || '#000000';
      const threeDEngine = args.threeDEngine || 'advance';

      const project = {
        id,
        name,
        aspectRatio,
        resolution,
        fps,
        duration,
        bgColor,
        threeDEngine,
        layers: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      await global.FishDatabase.saveProject(project);

      const openNow = args.openInEditor !== false;
      const targetPage = args.view === 'desktop'
        ? 'desktop.html'
        : (args.view === 'editor'
          ? 'editor.html'
          : (global.location.pathname.includes('desktop') ? 'desktop.html' : 'editor.html'));

      if (openNow) {
        const qs = new URLSearchParams({
          id,
          name,
          aspect: aspectRatio,
          resolution,
          fps: String(fps),
          duration: String(duration),
          bg: bgColor
        });
        setTimeout(() => {
          global.location.href = `${targetPage}?${qs.toString()}`;
        }, 80);
      }

      return { id, name, aspectRatio, resolution, fps, duration, bgColor, threeDEngine, navigating: openNow, targetPage };
    },

    async open_project(args) {
      if (!args.projectId) throw new Error('projectId is required');
      const targetPage = args.view === 'desktop'
        ? 'desktop.html'
        : (args.view === 'editor'
          ? 'editor.html'
          : (global.location.pathname.includes('desktop') ? 'desktop.html' : 'editor.html'));
      setTimeout(() => {
        global.location.href = `${targetPage}?id=${encodeURIComponent(args.projectId)}`;
      }, 80);
      return { ok: true, projectId: args.projectId, targetPage, navigating: true };
    },

    async update_project_settings(args, ctx) {
      const ps = global.currentProjectState;
      if (!ps) throw new Error('No active project open in editor.');
      snapshotUndo(ctx && ctx.inBatch);

      if (args.name !== undefined) {
        ps.name = String(args.name);
        const titleInput = document.getElementById('editor-project-title-input');
        if (titleInput) titleInput.value = ps.name;
      }
      if (args.aspectRatio !== undefined) ps.aspectRatio = String(args.aspectRatio);
      if (args.resolution !== undefined) ps.resolution = String(args.resolution);
      if (args.fps !== undefined) {
        ps.fps = Number(args.fps);
        global.currentTimelineFps = ps.fps;
      }
      if (args.duration !== undefined) ps.duration = Math.max(0.5, Number(args.duration));
      if (args.bgColor !== undefined) ps.bgColor = String(args.bgColor);
      if (args.threeDEngine !== undefined) ps.threeDEngine = args.threeDEngine === 'advance' ? 'advance' : 'classic';
      if (args.enableReflection !== undefined) ps.enableReflection = Boolean(args.enableReflection);
      if (args.aoMode !== undefined) ps.aoMode = String(args.aoMode);
      if (args.environmentMediaId !== undefined) {
        ps.environmentMediaId = args.environmentMediaId || null;
        if (typeof global.applyProjectEnvironmentMedia === 'function') {
          try { await global.applyProjectEnvironmentMedia(ps.environmentMediaId); } catch (_) {}
        }
      }

      if (global.FishDatabase && typeof global.FishDatabase.saveProject === 'function') {
        try { await global.FishDatabase.saveProject(ps); } catch (_) {}
      }
      if (typeof global.syncEdit3DInspector === 'function' && global.selectedLayerId) {
        try { global.syncEdit3DInspector(findLayer(global.selectedLayerId)); } catch (_) {}
      }
      commitUI('update_project_settings', null, ctx && ctx.inBatch);
      return await HANDLERS.get_project_state();
    },

    async list_layers(args) {
      const comp = getComp();
      const includeNested = args.includeNested !== false;
      return {
        count: comp.layers.length,
        layers: comp.layers.map(l => summarizeLayer(l, includeNested))
      };
    },

    async get_layer(args) {
      const layer = findLayer(args.layerId);
      const detail = sanitizeLayerDetail(layer);
      const layerMarkers = readLayerMarkers(layer);
      const timelineMarkers = readTimelineMarkers();
      detail.markers = layerMarkers;
      detail.markersCount = layerMarkers.length;
      detail.timelineMarkers = timelineMarkers;
      detail.namedTimelineMarkers = timelineMarkers.filter(m => Boolean(m.name));
      detail.effectiveMarkers = layerMarkers.length > 0 ? layerMarkers : timelineMarkers;
      return detail;
    },

    async select_layers(args) {
      const ids = Array.isArray(args.layerIds) ? args.layerIds.filter(Boolean) : [];
      if (ids.length === 0) {
        if (typeof global.deselectTimelineLayer === 'function') global.deselectTimelineLayer();
        return { selectedLayerIds: [] };
      }
      if (ids.length === 1 && typeof global.selectTimelineLayer === 'function') {
        global.selectTimelineLayer(ids[0]);
      } else if (typeof global.selectTimelineLayers === 'function') {
        global.selectTimelineLayers(ids);
      } else {
        global.selectedLayerId = ids[0];
        if (global.selectedLayerIds) {
          global.selectedLayerIds.clear();
          ids.forEach(id => global.selectedLayerIds.add(id));
        }
      }
      return { selectedLayerIds: ids };
    },

    async create_layer(args, ctx) {
      const comp = getComp();
      snapshotUndo(ctx && ctx.inBatch);

      const beforeIds = new Set(comp.layers.map(l => l.id));
      const startSec = args.startSec !== undefined ? Math.max(0, Number(args.startSec)) : getPlayheadSec();
      const durSec = args.durationSec !== undefined ? Math.max(0.05, Number(args.durationSec)) : 4;
      const opts = { targetSec: startSec, durationSec: durSec };

      let created = null;

      if (args.type === 'text' && typeof global.addTextLayer === 'function') {
        created = global.addTextLayer('default', opts);
      } else if (args.type === 'shape' && typeof global.addShapeLayer === 'function') {
        created = global.addShapeLayer(args.shapeType || 'rectangle', opts);
      } else if (args.type === 'null' && typeof global.addNullLayer === 'function') {
        created = global.addNullLayer(false, opts);
      } else if (args.type === 'camera' && typeof global.addCameraLayer === 'function') {
        created = global.addCameraLayer(durSec, startSec);
        if (created) {
          const [cw, ch] = getCompDimensions();
          created.scaleW = cw;
          created.scaleH = ch;
        }
      } else if (args.type === 'light' && typeof global.addLightLayer === 'function') {
        const lt = args.lightType === 'directional' ? 'sun' : (args.lightType || 'point');
        created = global.addLightLayer(lt, opts);
      } else if (args.type === 'image' || args.type === 'video' || args.type === 'audio') {
        if (!args.mediaId) throw new Error(`type="${args.type}" requires mediaId (from list_media, import_media, or Media Pool).`);
        let mediaItem = await resolveMediaItemById(args.mediaId, false);
        if (!mediaItem) throw new Error(`Media Pool item not found: "${args.mediaId}"`);
        global._activeMediaMap = global._activeMediaMap || new Map();
        if (!global._activeMediaMap.has(mediaItem.id)) {
          global._activeMediaMap.set(mediaItem.id, mediaItem);
        }
        if (args.type === 'image' && (!mediaItem.width || !mediaItem.height) && typeof Image !== 'undefined' && mediaItem.dataUrl) {
          await new Promise((resolve) => {
            const probe = new Image();
            probe.onload = () => {
              if (probe.naturalWidth > 0 && probe.naturalHeight > 0) {
                mediaItem.width = probe.naturalWidth;
                mediaItem.height = probe.naturalHeight;
              }
              resolve();
            };
            probe.onerror = () => resolve();
            probe.src = mediaItem.dataUrl;
          });
        }
        const [cw, ch] = getCompDimensions();
        const pps = getPps();
        const w = mediaItem.width || 500;
        const h = mediaItem.height || 500;
        const scaleFit = Math.min(1, (cw * 0.7) / Math.max(1, w), (ch * 0.7) / Math.max(1, h));
        const sw = Math.round(w * scaleFit);
        const sh = Math.round(h * scaleFit);
        created = {
          id: 'layer_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
          name: args.name || mediaItem.name || args.type,
          type: args.type,
          mediaId: mediaItem.id,
          fillType: 'media',
          fillMediaId: mediaItem.id,
          fillMediaName: mediaItem.name || args.type,
          fillMediaUrl: mediaItem.thumbUrl || mediaItem.dataUrl || '',
          dataUrl: mediaItem.dataUrl || '',
          thumbUrl: mediaItem.thumbUrl || mediaItem.dataUrl || '',
          mediaWidth: w,
          mediaHeight: h,
          startSec,
          durationSec: durSec,
          startPx: Math.round(startSec * pps),
          widthPx: Math.max(20, Math.round(durSec * pps)),
          posX: cw / 2,
          posY: ch / 2,
          posZ: 0,
          normX: 0.5,
          normY: 0.5,
          scaleW: sw,
          scaleH: sh,
          normW: sw / cw,
          normH: sh / ch,
          rotation: 0,
          rotZ: 0,
          rotX: 0,
          rotY: 0,
          opacity: 1,
          effects: [],
          keyframes: {},
          expressions: {}
        };
        comp.layers.unshift(created);
      }

      // If factory didn't return the layer directly, locate the newly added layer in comp.layers
      if (!created || !created.id) {
        created = comp.layers.find(l => l && !beforeIds.has(l.id)) || comp.layers[0];
      }
      if (!created) throw new Error(`Failed to create layer of type "${args.type}"`);

      // Optional stack positioning
      if (typeof args.insertIndex === 'number') {
        const curIdx = comp.layers.indexOf(created);
        if (curIdx !== -1) {
          comp.layers.splice(curIdx, 1);
          const clamped = Math.max(0, Math.min(comp.layers.length, Math.round(args.insertIndex)));
          comp.layers.splice(clamped, 0, created);
        }
      }

      // Apply all initial properties (transform, textProps, timing, 3D, fill)
      applyTransformAndProps(created, args);

      // Attach optional initial effects
      if (Array.isArray(args.effects)) {
        for (const fxSpec of args.effects) {
          if (fxSpec && fxSpec.type) {
            addEffectDirect(created, fxSpec.type, fxSpec.params || {});
          }
        }
      }

      // Attach optional initial keyframes
      if (args.keyframes && typeof args.keyframes === 'object') {
        for (const propKey of Object.keys(args.keyframes)) {
          const list = args.keyframes[propKey];
          if (Array.isArray(list) && list.length > 0) {
            applyKeyframesToLayer(created, propKey, list, false);
          }
        }
      }

      commitUI('create_layer', created, ctx && ctx.inBatch);
      return {
        layerId: created.id,
        layer: summarizeLayer(created, false)
      };
    },

    async update_layer(args, ctx) {
      const layer = findLayer(args.layerId);
      snapshotUndo(ctx && ctx.inBatch);
      applyTransformAndProps(layer, args.patch || {});
      commitUI('update_layer', layer, ctx && ctx.inBatch);
      return {
        layerId: layer.id,
        layer: summarizeLayer(layer, false)
      };
    },

    async delete_layers(args, ctx) {
      const comp = getComp();
      const idSet = new Set(Array.isArray(args.layerIds) ? args.layerIds : []);
      if (idSet.size === 0) throw new Error('layerIds must be a non-empty array');
      snapshotUndo(ctx && ctx.inBatch);

      const deleted = [];
      const removeFrom = (arr) => {
        for (let i = arr.length - 1; i >= 0; i--) {
          const l = arr[i];
          if (l && idSet.has(l.id)) {
            if (typeof global.invalidatePreviewCacheForLayer === 'function') {
              try { global.invalidatePreviewCacheForLayer(l); } catch (_) {}
            }
            if (typeof global.releaseLayerMediaElement === 'function') {
              try { global.releaseLayerMediaElement(l); } catch (_) {}
            }
            deleted.push(l.id);
            arr.splice(i, 1);
          } else if (l && Array.isArray(l.layers)) {
            removeFrom(l.layers);
          }
        }
      };
      removeFrom(comp.layers);

      if (global.selectedLayerId && idSet.has(global.selectedLayerId)) {
        if (typeof global.deselectTimelineLayer === 'function') global.deselectTimelineLayer();
      }
      commitUI('delete_layers', null, ctx && ctx.inBatch);
      return { deletedIds: deleted, remainingCount: comp.layers.length };
    },

    async duplicate_layers(args, ctx) {
      const comp = getComp();
      const ids = Array.isArray(args.layerIds) ? args.layerIds : [];
      if (ids.length === 0) throw new Error('layerIds must be a non-empty array');
      snapshotUndo(ctx && ctx.inBatch);

      const createdIds = [];
      for (const id of ids) {
        const idx = comp.layers.findIndex(l => l && l.id === id);
        if (idx === -1) continue;
        const src = comp.layers[idx];
        const clone = (global.UndoRedoManager && typeof global.UndoRedoManager._safeClone === 'function')
          ? global.UndoRedoManager._safeClone(src)
          : JSON.parse(JSON.stringify(src));
        clone.id = 'layer_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
        clone.name = (src.name || 'Layer') + ' Copy';
        comp.layers.splice(idx, 0, clone);
        createdIds.push(clone.id);
      }

      if (createdIds.length > 0 && typeof global.selectTimelineLayer === 'function') {
        global.selectTimelineLayer(createdIds[0]);
      }
      commitUI('duplicate_layers', null, ctx && ctx.inBatch);
      return { duplicatedIds: createdIds };
    },

    async reorder_layer(args, ctx) {
      const comp = getComp();
      const idx = comp.layers.findIndex(l => l && l.id === args.layerId);
      if (idx === -1) throw new Error(`Layer "${args.layerId}" not found in active composition root.`);
      snapshotUndo(ctx && ctx.inBatch);

      const [moved] = comp.layers.splice(idx, 1);
      const targetIdx = Math.max(0, Math.min(comp.layers.length, Math.round(Number(args.newIndex) || 0)));
      comp.layers.splice(targetIdx, 0, moved);
      commitUI('reorder_layer', moved, ctx && ctx.inBatch);
      return { layerId: moved.id, oldIndex: idx, newIndex: targetIdx };
    },

    async group_layers(args, ctx) {
      const comp = getComp();
      const ids = Array.isArray(args.layerIds) ? args.layerIds.filter(Boolean) : [];
      if (ids.length < 1) throw new Error('layerIds must contain at least 1 layer ID');
      snapshotUndo(ctx && ctx.inBatch);

      const idSet = new Set(ids);
      const members = [];
      let insertAt = comp.layers.length;
      for (let i = comp.layers.length - 1; i >= 0; i--) {
        if (comp.layers[i] && idSet.has(comp.layers[i].id)) {
          members.unshift(comp.layers[i]);
          insertAt = Math.min(insertAt, i);
          comp.layers.splice(i, 1);
        }
      }
      if (members.length === 0) throw new Error('No matching layers found to group.');

      const minStart = Math.min(...members.map(m => Number(m.startSec || 0)));
      const maxEnd = Math.max(...members.map(m => Number(m.startSec || 0) + Number(m.durationSec || 4)));
      const dur = Math.max(0.1, maxEnd - minStart);
      const [cw, ch] = getCompDimensions();
      const pps = getPps();

      const precomp = {
        id: 'precomp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        name: args.name || 'Group',
        type: 'precomp',
        layers: members,
        startSec: minStart,
        durationSec: dur,
        startPx: Math.round(minStart * pps),
        widthPx: Math.max(20, Math.round(dur * pps)),
        posX: cw / 2,
        posY: ch / 2,
        posZ: 0,
        scaleW: cw,
        scaleH: ch,
        mediaWidth: cw,
        mediaHeight: ch,
        normX: 0.5,
        normY: 0.5,
        normW: 1,
        normH: 1,
        rotation: 0,
        rotZ: 0,
        opacity: 1,
        effects: [],
        keyframes: {},
        expressions: {}
      };
      comp.layers.splice(Math.min(insertAt, comp.layers.length), 0, precomp);
      if (typeof global.selectTimelineLayer === 'function') global.selectTimelineLayer(precomp.id);
      commitUI('group_layers', precomp, ctx && ctx.inBatch);
      return { layerId: precomp.id, memberIds: members.map(m => m.id), layer: summarizeLayer(precomp, true) };
    },

    async set_keyframes(args, ctx) {
      const layer = findLayer(args.layerId);
      snapshotUndo(ctx && ctx.inBatch);
      const replaceExisting = Boolean(args.replaceExisting !== undefined ? args.replaceExisting : args.replace);
      const res = applyKeyframesToLayer(layer, args.property, args.keyframes, replaceExisting);
      commitUI('set_keyframes', layer, ctx && ctx.inBatch);
      return Object.assign({ layerId: layer.id }, res);
    },

    async delete_keyframes(args, ctx) {
      const layer = findLayer(args.layerId);
      snapshotUndo(ctx && ctx.inBatch);
      if (!layer.keyframes) return { layerId: layer.id, removed: 0 };

      const propAlias = { x: 'move', y: 'move', z: 'move', posX: 'move', posY: 'move', posZ: 'move', rotation: 'rotate', rotX: 'rotate', rotY: 'rotate', rotZ: 'rotate', rotationX: 'rotate', rotationY: 'rotate', scaleW: 'scale', scaleH: 'scale', scaleZ: 'scale' };
      const prop = layer.keyframes[args.property] ? args.property : (propAlias[args.property] || args.property);
      const list = layer.keyframes[prop];
      if (!Array.isArray(list)) return { layerId: layer.id, property: prop, removed: 0 };

      let removed = 0;
      if (Array.isArray(args.times) && args.times.length > 0) {
        const before = list.length;
        layer.keyframes[prop] = list.filter(kf => !args.times.some(t => Math.abs(kf.time - Number(t)) < 0.02));
        removed = before - layer.keyframes[prop].length;
      } else {
        removed = list.length;
        delete layer.keyframes[prop];
      }
      commitUI('delete_keyframes', layer, ctx && ctx.inBatch);
      return { layerId: layer.id, property: prop, removed };
    },

    async set_expression(args, ctx) {
      const layer = findLayer(args.layerId);
      snapshotUndo(ctx && ctx.inBatch);
      if (!layer.expressions || typeof layer.expressions !== 'object') layer.expressions = {};
      const code = (args.expression === null || args.expression === undefined) ? '' : String(args.expression).trim();
      if (!code) {
        delete layer.expressions[args.property];
      } else {
        layer.expressions[args.property] = code;
      }
      commitUI('set_expression', layer, ctx && ctx.inBatch);
      return { layerId: layer.id, property: args.property, expression: code || null };
    },

    async list_effects(args) {
      const reg = (global.FishEffects && global.FishEffects.registry) || global.FishEffectsRegistry;
      if (!reg) return { count: 0, effects: [] };
      let all = [];
      if (typeof reg.getAll === 'function') all = reg.getAll();
      else if (typeof reg.list === 'function') all = reg.list();
      else if (reg._map && reg._map instanceof Map) all = Array.from(reg._map.values());

      const q = args && args.query ? String(args.query).toLowerCase().trim() : '';
      const cat = args && args.category ? String(args.category).toLowerCase().trim() : '';

      const filtered = all.filter(d => {
        if (!d) return false;
        if (cat && String(d.category || '').toLowerCase() !== cat) return false;
        if (q) {
          const hay = `${d.id || ''} ${d.name || ''} ${d.label || ''} ${d.category || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      return {
        count: filtered.length,
        effects: filtered.map(d => ({
          id: d.id,
          name: d.name || d.label || d.id,
          category: d.category || 'General',
          params: Array.isArray(d.params) ? d.params.map(p => ({
            id: p.id,
            label: p.label || p.id,
            type: p.type || 'number',
            min: p.min,
            max: p.max,
            default: p.default,
            options: p.options
          })) : []
        }))
      };
    },

    async manage_layer_effects(args, ctx) {
      const layer = findLayer(args.layerId);
      snapshotUndo(ctx && ctx.inBatch);
      if (!Array.isArray(layer.effects)) layer.effects = [];

      const findFxIdx = () => {
        if (args.effectId) {
          const idx = layer.effects.findIndex(f => f && f.id === args.effectId);
          if (idx !== -1) return idx;
        }
        if (typeof args.effectIndex === 'number' && args.effectIndex >= 0 && args.effectIndex < layer.effects.length) {
          return args.effectIndex;
        }
        return -1;
      };

      let result = {};
      if (args.action === 'add') {
        if (!args.effectType) throw new Error('effectType is required for action="add"');
        const fx = addEffectDirect(layer, args.effectType, args.params || {});
        result = { added: fx };
      } else if (args.action === 'update') {
        const idx = findFxIdx();
        if (idx === -1) throw new Error('Target effect not found on layer.');
        if (args.params && typeof args.params === 'object') Object.assign(layer.effects[idx], args.params);
        if (args.disabled !== undefined) layer.effects[idx].disabled = Boolean(args.disabled);
        result = { updated: layer.effects[idx] };
      } else if (args.action === 'toggle') {
        const idx = findFxIdx();
        if (idx === -1) throw new Error('Target effect not found on layer.');
        layer.effects[idx].disabled = args.disabled !== undefined ? Boolean(args.disabled) : !layer.effects[idx].disabled;
        result = { effectId: layer.effects[idx].id, disabled: layer.effects[idx].disabled };
      } else if (args.action === 'remove') {
        const idx = findFxIdx();
        if (idx === -1) throw new Error('Target effect not found on layer.');
        const [removed] = layer.effects.splice(idx, 1);
        result = { removedId: removed && removed.id };
      } else if (args.action === 'reorder') {
        const idx = findFxIdx();
        if (idx === -1) throw new Error('Target effect not found on layer.');
        const [moved] = layer.effects.splice(idx, 1);
        const nextIdx = Math.max(0, Math.min(layer.effects.length, Math.round(Number(args.newIndex) || 0)));
        layer.effects.splice(nextIdx, 0, moved);
        result = { effectId: moved.id, newIndex: nextIdx };
      } else if (args.action === 'clear') {
        const count = layer.effects.length;
        layer.effects = [];
        result = { cleared: count };
      } else {
        throw new Error(`Unsupported action: "${args.action}"`);
      }

      if (typeof global.syncEffectsRackUI === 'function' && global.selectedLayerId === layer.id) {
        try { global.syncEffectsRackUI(); } catch (_) {}
      }
      commitUI('manage_layer_effects', layer, ctx && ctx.inBatch);
      return Object.assign({ layerId: layer.id, effectsCount: layer.effects.length }, result);
    },

    async update_3d_material(args, ctx) {
      const layer = findLayer(args.layerId);
      snapshotUndo(ctx && ctx.inBatch);

      if (!Array.isArray(layer.materialSlots) || layer.materialSlots.length === 0) {
        layer.materialSlots = [{
          id: 'surface', name: 'Surface', surfaceMode: 'inherit', color: null, gradient: null, mediaId: null,
          acceptsLights: true, glossy: 0, metallic: 0, roughness: 50, diffuse: 100, specular: 50, envReflection: 100
        }];
      }

      if (args.splitFaces === true && layer.materialSlots.length <= 1) {
        const base = Object.assign({}, layer.materialSlots[0]);
        layer.materialSlots = [
          Object.assign({}, base, { id: 'front', name: 'Front' }),
          Object.assign({}, base, { id: 'bevel', name: 'Bevel' }),
          Object.assign({}, base, { id: 'side', name: 'Side' }),
          Object.assign({}, base, { id: 'back', name: 'Back' })
        ];
      } else if (args.splitFaces === false && layer.materialSlots.length > 1) {
        layer.materialSlots = [Object.assign({}, layer.materialSlots[0], { id: 'surface', name: 'Surface' })];
      }

      if (args.material && typeof args.material === 'object') {
        let targets = layer.materialSlots;
        if (args.slotId) {
          targets = layer.materialSlots.filter(s => s && s.id === args.slotId);
          if (targets.length === 0) throw new Error(`Material slot "${args.slotId}" not found on layer.`);
        } else if (typeof args.slotIndex === 'number') {
          const s = layer.materialSlots[args.slotIndex];
          if (!s) throw new Error(`Material slotIndex ${args.slotIndex} out of range.`);
          targets = [s];
        }
        targets.forEach(s => Object.assign(s, args.material));
      }

      if (typeof global.syncTexture3DUI === 'function' && global.selectedLayerId === layer.id) {
        try { global.syncTexture3DUI(layer); } catch (_) {}
      }
      commitUI('update_3d_material', layer, ctx && ctx.inBatch);
      return { layerId: layer.id, materialSlots: layer.materialSlots };
    },

    async run_extension_tool(args, ctx) {
      if (!global.CardBuilder) throw new Error('CardBuilder extension registry is not available.');
      if (args.listOnly || !args.toolName) {
        const tools = typeof global.CardBuilder.listTools === 'function' ? global.CardBuilder.listTools() : [];
        return { count: tools.length, tools };
      }

      snapshotUndo(ctx && ctx.inBatch);
      if (Array.isArray(args.selectLayerIds) && args.selectLayerIds.length > 0) {
        await HANDLERS.select_layers({ layerIds: args.selectLayerIds });
      }
      const toolArgs = Array.isArray(args.args) ? args.args : [];
      const res = (typeof global.executeFishTool === 'function')
        ? await global.executeFishTool(args.toolName, ...toolArgs)
        : await global.CardBuilder.runTool(args.toolName, ...toolArgs);

      commitUI('run_extension_tool:' + args.toolName, null, ctx && ctx.inBatch);
      return { toolName: args.toolName, ok: true, result: (res && typeof res === 'object') ? res : { value: res } };
    },

    async manage_beatmarks(args, ctx) {
      const comp = getComp();
      const ps = global.currentProjectState || comp;
      const action = String((args && args.action) || 'get').toLowerCase();
      const rawScope = args && args.scope !== undefined && args.scope !== null
        ? String(args.scope).toLowerCase().trim()
        : '';

      if (rawScope && rawScope !== 'all' && rawScope !== 'timeline' && rawScope !== 'layer') {
        throw new Error(`Unsupported manage_beatmarks scope: "${args.scope}". Use "all", "timeline", or "layer".`);
      }

      // Resolve default scope:
      // - "get", "remove", "clear" default to "all" so AI never misses UI timeline/named markers or stale layer markers.
      // - "set", "add" default to "timeline" when layerId is omitted, or "layer" when layerId is explicitly specified.
      let scope = rawScope;
      if (!scope) {
        if (action === 'get' || action === 'remove' || action === 'clear') {
          scope = 'all';
        } else {
          scope = (args && args.layerId) ? 'layer' : 'timeline';
        }
      }

      const resolveTargetLayer = (required) => {
        if (args && args.layerId) {
          return findLayer(args.layerId);
        }
        const found = comp.layers.find(l => l && l.type === 'audio')
          || comp.layers.find(l => l && Array.isArray(l.markers) && l.markers.length > 0)
          || null;
        if (!found && required) {
          throw new Error('No audio layer found in active composition. Pass layerId explicitly or use scope: "timeline".');
        }
        return found;
      };

      const buildResponse = (effectiveScope, targetLayer) => {
        const timelineMarkers = readTimelineMarkers();
        const explicitLayerId = (args && args.layerId) ? String(args.layerId) : null;
        const layerMarkers = explicitLayerId
          ? readLayerMarkers(targetLayer || findLayer(explicitLayerId))
          : collectAllLayerMarkers(comp.layers, null);

        let markers;
        if (effectiveScope === 'timeline') {
          markers = timelineMarkers;
        } else if (effectiveScope === 'layer') {
          markers = layerMarkers;
        } else {
          markers = mergeTimelineAndLayerMarkers(timelineMarkers, layerMarkers);
        }

        const namedMarkers = markers.filter(m => Boolean(m.name));
        return {
          scope: effectiveScope,
          layerId: targetLayer ? targetLayer.id : null,
          layerName: targetLayer ? (targetLayer.name || targetLayer.type) : null,
          count: markers.length,
          namedCount: namedMarkers.length,
          timestamps: markers.map(m => m.time),
          markers,
          namedMarkers,
          timelineCount: timelineMarkers.length,
          layerCount: layerMarkers.length,
          timelineMarkers,
          layerMarkers
        };
      };

      if (action === 'get') {
        const targetLayer = (args && args.layerId)
          ? findLayer(args.layerId)
          : (comp.layers.find(l => l && l.type === 'audio') || null);
        return buildResponse(scope, targetLayer);
      }

      if (action !== 'set' && action !== 'add' && action !== 'remove' && action !== 'clear') {
        throw new Error(`Unsupported manage_beatmarks action: "${action}"`);
      }

      const affectsTimeline = (scope === 'timeline' || scope === 'all');
      const affectsLayer = (scope === 'layer' || scope === 'all');
      const targetLayer = affectsLayer ? resolveTargetLayer(scope === 'layer') : null;
      const inputMarks = parseMarkerInputs(args && args.markers);
      const fps = getProjectFpsSafe();
      const tol = Math.max(0.015, 0.5 / fps);
      const removeTol = Math.max(0.025, 0.5 / fps);

      snapshotUndo(ctx && ctx.inBatch);

      // 1. Mutate timeline / composition markers (currentProjectState.beatmarks + markerNames + markerColors)
      if (affectsTimeline && ps) {
        const existingTimeline = readTimelineMarkers();
        let nextTimeline = existingTimeline.map(m => ({
          time: m.time,
          name: m.name || '',
          color: m.color || ''
        }));

        if (action === 'set') {
          nextTimeline = [];
          for (let i = 0; i < inputMarks.length; i++) {
            const im = inputMarks[i];
            const dup = nextTimeline.find(ex => Math.abs(ex.time - im.time) <= tol);
            if (dup) {
              if (im.name !== undefined) dup.name = im.name;
              if (im.color !== undefined) dup.color = im.color;
            } else {
              nextTimeline.push({ time: im.time, name: im.name || '', color: im.color || '' });
            }
          }
          nextTimeline.sort((a, b) => a.time - b.time);
        } else if (action === 'add') {
          for (let i = 0; i < inputMarks.length; i++) {
            const im = inputMarks[i];
            const existing = nextTimeline.find(ex => Math.abs(ex.time - im.time) <= tol);
            if (existing) {
              if (im.name !== undefined) existing.name = im.name;
              if (im.color !== undefined) existing.color = im.color;
            } else {
              nextTimeline.push({ time: im.time, name: im.name || '', color: im.color || '' });
            }
          }
          nextTimeline.sort((a, b) => a.time - b.time);
        } else if (action === 'remove') {
          if (inputMarks.length > 0) {
            nextTimeline = nextTimeline.filter(ex => !inputMarks.some(im => Math.abs(ex.time - im.time) <= removeTol));
          }
          if (args && (args.minSec !== undefined || args.maxSec !== undefined)) {
            const lo = args.minSec !== undefined ? Number(args.minSec) : -Infinity;
            const hi = args.maxSec !== undefined ? Number(args.maxSec) : Infinity;
            nextTimeline = nextTimeline.filter(ex => ex.time < lo || ex.time > hi);
          }
        } else if (action === 'clear') {
          nextTimeline = [];
        }

        ps.beatmarks = nextTimeline.map(m => m.time);
        const nextNames = {};
        const nextColors = {};
        for (let i = 0; i < nextTimeline.length; i++) {
          const item = nextTimeline[i];
          const key = String(item.time);
          if (item.name) nextNames[key] = item.name;
          if (item.color) nextColors[key] = item.color;
        }
        ps.markerNames = nextNames;
        if (Object.keys(nextColors).length > 0 || (ps.markerColors && typeof ps.markerColors === 'object')) {
          ps.markerColors = nextColors;
        }
      }

      // 2. Mutate layer markers (layer.markers)
      const affectedLayers = [];
      if (affectsLayer) {
        const layersToMutate = [];
        if (args && args.layerId) {
          if (targetLayer) layersToMutate.push(targetLayer);
        } else if (scope === 'all' && (action === 'remove' || action === 'clear')) {
          // For remove/clear with scope="all" and no explicit layerId, clean every layer carrying markers
          const collectMarkerLayers = (arr) => {
            if (!Array.isArray(arr)) return;
            for (let i = 0; i < arr.length; i++) {
              const l = arr[i];
              if (!l) continue;
              if (Array.isArray(l.markers) && l.markers.length > 0) layersToMutate.push(l);
              if (Array.isArray(l.layers)) collectMarkerLayers(l.layers);
            }
          };
          collectMarkerLayers(comp.layers);
        } else if (targetLayer) {
          layersToMutate.push(targetLayer);
        }

        for (let li = 0; li < layersToMutate.length; li++) {
          const lyr = layersToMutate[li];
          let nextLayer = readLayerMarkers(lyr).map(m => ({
            time: m.time,
            name: m.name || '',
            color: m.color || ''
          }));

          if (action === 'set') {
            nextLayer = [];
            for (let i = 0; i < inputMarks.length; i++) {
              const im = inputMarks[i];
              const dup = nextLayer.find(ex => Math.abs(ex.time - im.time) <= tol);
              if (dup) {
                if (im.name !== undefined) dup.name = im.name;
                if (im.color !== undefined) dup.color = im.color;
              } else {
                nextLayer.push({ time: im.time, name: im.name || '', color: im.color || '' });
              }
            }
            nextLayer.sort((a, b) => a.time - b.time);
          } else if (action === 'add') {
            for (let i = 0; i < inputMarks.length; i++) {
              const im = inputMarks[i];
              const existing = nextLayer.find(ex => Math.abs(ex.time - im.time) <= tol);
              if (existing) {
                if (im.name !== undefined) existing.name = im.name;
                if (im.color !== undefined) existing.color = im.color;
              } else {
                nextLayer.push({ time: im.time, name: im.name || '', color: im.color || '' });
              }
            }
            nextLayer.sort((a, b) => a.time - b.time);
          } else if (action === 'remove') {
            if (inputMarks.length > 0) {
              nextLayer = nextLayer.filter(ex => !inputMarks.some(im => Math.abs(ex.time - im.time) <= removeTol));
            }
            if (args && (args.minSec !== undefined || args.maxSec !== undefined)) {
              const lo = args.minSec !== undefined ? Number(args.minSec) : -Infinity;
              const hi = args.maxSec !== undefined ? Number(args.maxSec) : Infinity;
              nextLayer = nextLayer.filter(ex => ex.time < lo || ex.time > hi);
            }
          } else if (action === 'clear') {
            nextLayer = [];
          }

          lyr.markers = nextLayer.map(serializeLayerMarker);
          delete lyr._cachedMarkerObj;
          delete lyr._cachedMarkerLen;
          delete lyr._cachedMarkerLast;
          affectedLayers.push(lyr);
        }
      }

      if (typeof global.invalidateEffectivePropsCache === 'function') {
        try { global.invalidateEffectivePropsCache(); } catch (_) {}
      }
      if (affectsTimeline) {
        syncTimelineMarkersUI(ctx && ctx.inBatch);
      }
      commitUI('manage_beatmarks', affectedLayers[0] || null, ctx && ctx.inBatch);
      return buildResponse(scope, targetLayer);
    },

    async list_fonts() {
      const builtIn = [
        'Cal Sans', 'Inter', 'System UI', 'Helvetica', 'Arial', 'Verdana',
        'Trebuchet MS', 'Impact', 'Georgia', 'Times New Roman', 'Courier New', 'Comic Sans MS'
      ];
      const custom = (global.FishCustomFonts && typeof global.FishCustomFonts.getAll === 'function')
        ? global.FishCustomFonts.getAll().map(f => ({ id: f.id, family: f.family, fileName: f.fileName }))
        : [];
      return { builtIn, custom };
    },

    async list_media(args) {
      const a = args || {};
      const ps = global.currentProjectState || null;
      const targetProjectId = a.projectId || (ps ? ps.id : null);
      if (!targetProjectId && !a.includeAllProjects) {
        throw new Error('No active project open in editor. Pass projectId or includeAllProjects=true, or open a project first.');
      }
      const media = await collectProjectMediaPool(targetProjectId, {
        type: a.type || 'all',
        search: a.search || '',
        includeAllProjects: Boolean(a.includeAllProjects)
      });
      const countsByType = { image: 0, video: 0, audio: 0, '3d_model': 0 };
      for (let i = 0; i < media.length; i++) {
        const t = media[i].type;
        if (countsByType[t] !== undefined) countsByType[t]++;
      }
      return {
        projectId: targetProjectId,
        count: media.length,
        countsByType,
        media
      };
    },

    async get_media(args) {
      const a = args || {};
      const mediaId = a.mediaId || a.id;
      if (!mediaId) throw new Error('get_media requires mediaId (from list_media or get_project_state.mediaPool).');
      const includePreview = a.includePreview !== false;
      const item = await resolveMediaItemById(mediaId, includePreview || Boolean(a.saveToDisk || a.outputPath));
      if (!item) throw new Error(`Media Pool item not found: "${mediaId}"`);

      const ps = global.currentProjectState || null;
      const usageMap = collectMediaUsageMap(ps);
      const httpBaseUrl = getMcpHttpBaseUrl();
      const storageDir = await getNativeStorageDirCached();
      const summary = summarizeMediaItem(item, usageMap, httpBaseUrl, storageDir);

      let preview = null;
      if (includePreview) {
        preview = await renderMediaPreviewBase64(item, a.maxDimension || 640);
        if (preview) {
          if (!summary.width && preview.naturalWidth) summary.width = preview.naturalWidth;
          if (!summary.height && preview.naturalHeight) summary.height = preview.naturalHeight;
        }
      }

      let savedExport = null;
      if (a.saveToDisk || a.outputPath) {
        let outBlob = null;
        if (item.blob && typeof item.blob.arrayBuffer === 'function') {
          outBlob = item.blob;
        } else if (typeof item.dataUrl === 'string' && item.dataUrl && typeof fetch === 'function') {
          const resp = await fetch(item.dataUrl);
          if (resp.ok) outBlob = await resp.blob();
        } else if (preview && preview.base64 && typeof Blob !== 'undefined') {
          const bin = atob(preview.base64);
          const u8 = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
          outBlob = new Blob([u8], { type: preview.mimeType || 'image/png' });
        }
        if (outBlob && outBlob.size > 0) {
          const outName = summary.name || (summary.id + '.png');
          savedExport = await saveBlobToLocalServer(outBlob, outName, a.outputPath || null);
        }
      }

      const result = Object.assign({}, summary, {
        previewWidth: preview ? preview.previewWidth : null,
        previewHeight: preview ? preview.previewHeight : null,
        savedPath: savedExport ? savedExport.savedPath : null
      });
      if (preview && preview.base64) {
        result.base64 = preview.base64;
        result.previewMimeType = preview.mimeType;
      }
      return result;
    },

    async import_media(args, ctx) {
      if (!args.dataUrl) throw new Error('import_media requires either filePath (on localhost) or dataUrl.');
      const ps = global.currentProjectState;
      if (!ps || !ps.id) throw new Error('No active project open in editor.');
      snapshotUndo(ctx && ctx.inBatch);

      const mediaId = 'med_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
      const name = args.name || 'imported_media';
      const mimeType = args.mimeType || ((args.dataUrl.match(/^data:([^;]+);/) || [])[1]) || 'image/png';
      const kind = args.mediaKind || (mimeType.startsWith('video/') ? 'video' : (mimeType.startsWith('audio/') ? 'audio' : 'image'));

      let width = null;
      let height = null;
      let duration = null;
      let thumbUrl = '';

      if (kind === 'image') {
        thumbUrl = args.dataUrl;
        await new Promise((resolve) => {
          const img = new Image();
          img.onload = () => { width = img.naturalWidth; height = img.naturalHeight; resolve(); };
          img.onerror = () => resolve();
          img.src = args.dataUrl;
        });
      } else if (kind === 'video') {
        await new Promise((resolve) => {
          const vid = document.createElement('video');
          vid.preload = 'metadata';
          vid.muted = true;
          vid.onloadedmetadata = () => {
            width = vid.videoWidth || 1280;
            height = vid.videoHeight || 720;
            duration = vid.duration || 5;
            resolve();
          };
          vid.onerror = () => resolve();
          vid.src = args.dataUrl;
        });
      } else if (kind === 'audio') {
        await new Promise((resolve) => {
          const aud = new Audio();
          aud.preload = 'metadata';
          aud.onloadedmetadata = () => { duration = aud.duration || 5; resolve(); };
          aud.onerror = () => resolve();
          aud.src = args.dataUrl;
        });
      }

      const item = {
        id: mediaId,
        projectId: ps.id,
        name,
        type: kind,
        mimeType,
        size: args.size || args.dataUrl.length,
        dataUrl: args.dataUrl,
        thumbUrl: thumbUrl || (kind === 'image' ? args.dataUrl : ''),
        width,
        height,
        duration,
        createdAt: new Date().toISOString()
      };

      if (global.FishDatabase && typeof global.FishDatabase.saveMedia === 'function') {
        await global.FishDatabase.saveMedia(item);
      }
      global._activeMediaMap = global._activeMediaMap || new Map();
      global._activeMediaMap.set(mediaId, item);
      if (typeof global.refreshProjectMediaGrid === 'function') {
        try { global.refreshProjectMediaGrid(); } catch (_) {}
      }

      let layerInfo = null;
      if (args.addToTimeline !== false && (kind === 'image' || kind === 'video' || kind === 'audio')) {
        const layerArgs = Object.assign({
          type: kind,
          mediaId,
          name,
          durationSec: duration || 4
        }, args.layerOptions || {});
        layerInfo = await HANDLERS.create_layer(layerArgs, { inBatch: true });
      }

      return {
        mediaId,
        name,
        type: kind,
        width,
        height,
        duration,
        layerId: layerInfo ? layerInfo.layerId : null,
        layer: layerInfo ? layerInfo.layer : null
      };
    },

    async import_font(args) {
      if (!args.dataUrl) throw new Error('import_font requires either filePath (on localhost) or dataUrl.');
      if (!global.FishCustomFonts || typeof global.FishCustomFonts.importFile !== 'function') {
        throw new Error('FishCustomFonts module is not available.');
      }
      const fileName = args.fileName || ((args.familyName || 'CustomFont') + '.ttf');
      const file = await dataUrlToFile(args.dataUrl, fileName, args.mimeType || 'font/ttf');
      const rec = await global.FishCustomFonts.importFile(file);
      return {
        ok: true,
        id: rec && rec.id,
        family: rec && rec.family,
        fileName: rec && rec.fileName
      };
    },

    async control_playback(args) {
      if (args.action === 'seek') {
        const t = Math.max(0, Number(args.timeSec) || 0);
        if (typeof global.seekTimelineToTime === 'function') {
          global.seekTimelineToTime(t, true);
        } else {
          global.currentSec = t;
          global.currentPlaybackSec = t;
          if (typeof global.redrawComposition === 'function') global.redrawComposition('mcp:seek');
        }
        return { action: 'seek', currentTime: t };
      }
      if (args.action === 'pause') {
        if (typeof global.pausePlayback === 'function') global.pausePlayback();
        return { action: 'pause', isPlaying: false, currentTime: getPlayheadSec() };
      }
      if (args.action === 'play') {
        const playBtn = document.getElementById('btn-play-pause') || document.getElementById('btn-editor-play');
        if (!global.isTimelinePlaying && playBtn) playBtn.click();
        return { action: 'play', isPlaying: Boolean(global.isTimelinePlaying), currentTime: getPlayheadSec() };
      }
      throw new Error(`Unsupported playback action: "${args.action}"`);
    },

    async capture_frame(args) {
      const ps = global.currentProjectState;
      if (!ps) throw new Error('No active project open in editor.');
      const [compW, compH] = getCompDimensions();
      const targetTime = (args.timeSec !== undefined && args.timeSec !== null) ? Math.max(0, Number(args.timeSec)) : getPlayheadSec();
      const maxDim = Math.max(128, Math.min(2160, Number(args.maxDimension) || 960));
      const scale = Math.min(1, maxDim / Math.max(compW, compH));
      const outW = Math.max(32, Math.round(compW * scale));
      const outH = Math.max(32, Math.round(compH * scale));

      const off = document.createElement('canvas');
      off.width = outW;
      off.height = outH;

      if (typeof global.renderCanvasFrame === 'function') {
        global.renderCanvasFrame(off, ps.bgColor || '#000000', outW, outH, 'mcp-capture', targetTime);
      } else {
        const activeCv = document.getElementById('editor-active-canvas');
        if (!activeCv) throw new Error('Preview canvas not available.');
        const ctx = off.getContext('2d');
        ctx.drawImage(activeCv, 0, 0, outW, outH);
      }

      const dataUrl = off.toDataURL('image/png');
      const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
      return {
        mimeType: 'image/png',
        base64,
        width: outW,
        height: outH,
        timeSec: targetTime,
        projectName: ps.name || ''
      };
    },

    async batch_operations(args) {
      const ops = Array.isArray(args.operations) ? args.operations : [];
      if (ops.length === 0) throw new Error('operations must be a non-empty array');
      const stopOnError = args.stopOnError !== false;

      snapshotUndo(false);
      const results = [];
      let prev = null;

      for (let i = 0; i < ops.length; i++) {
        const step = ops[i];
        if (!step || !step.tool || step.tool === 'batch_operations') {
          const errMsg = `Invalid operation at index ${i}`;
          if (stopOnError) throw new Error(errMsg);
          results.push({ index: i, ok: false, error: errMsg });
          continue;
        }
        const handler = HANDLERS[step.tool];
        if (!handler) {
          const errMsg = `Unknown tool "${step.tool}" at index ${i}`;
          if (stopOnError) throw new Error(errMsg);
          results.push({ index: i, ok: false, error: errMsg });
          continue;
        }
        const resolvedArgs = resolveInterpolatedArgs(step.args || {}, prev, results.map(r => r.data));
        try {
          const data = await handler(resolvedArgs, { inBatch: true });
          prev = data;
          results.push({ index: i, tool: step.tool, ok: true, data });
        } catch (err) {
          if (stopOnError) throw new Error(`Batch step ${i} (${step.tool}) failed: ${err.message}`);
          results.push({ index: i, tool: step.tool, ok: false, error: err.message });
        }
      }

      commitUI('batch_operations', null, false);
      return { count: results.length, results };
    },

    async undo_redo(args) {
      const mgr = global.UndoRedoManager;
      if (!mgr) throw new Error('UndoRedoManager is not available.');
      const steps = Math.max(1, Math.min(20, Math.round(Number(args.steps) || 1)));
      for (let i = 0; i < steps; i++) {
        if (args.action === 'undo') mgr.undo();
        else if (args.action === 'redo') mgr.redo();
        else throw new Error('action must be "undo" or "redo"');
      }
      return { action: args.action, steps, ok: true };
    },

    async template_replace_slot(args, ctx) {
      const te = global.FishTemplateEditor;
      if (!te) throw new Error('FishTemplateEditor is not available.');
      await te._collectReplaceableSlots();

      if (args.action === 'list') {
        return {
          count: te.slots.length,
          slots: te.slots.map((s, i) => ({
            slotIndex: i,
            type: s.type,
            name: s.name,
            textContent: s.textContent,
            mediaId: s.mediaId,
            startSec: s.startSec,
            durationSec: s.durationSec,
            occurrencesCount: (s.occurrences && s.occurrences.length) || 1
          }))
        };
      }

      const idx = Number(args.slotIndex);
      if (!Number.isInteger(idx) || idx < 0 || idx >= te.slots.length) {
        throw new Error(`slotIndex ${args.slotIndex} out of range (0..${te.slots.length - 1}).`);
      }
      snapshotUndo(ctx && ctx.inBatch);
      te.activeSlotIndex = idx;

      if (args.action === 'replace_text') {
        te._handleTextReplacement(String(args.text || ''), true);
        return { ok: true, slotIndex: idx, text: String(args.text || '') };
      }

      if (args.action === 'replace_media') {
        if (!args.mediaId) throw new Error('mediaId is required for action="replace_media"');
        const slot = te.slots[idx];
        let mediaItem = (global._activeMediaMap && global._activeMediaMap.get(args.mediaId)) || null;
        if (!mediaItem && global.FishDatabase && global.currentProjectState) {
          const all = (await global.FishDatabase.getProjectMedia(global.currentProjectState.id)) || [];
          mediaItem = all.find(m => m && m.id === args.mediaId) || null;
        }
        if (!mediaItem) throw new Error(`Media Pool item not found: "${args.mediaId}"`);
        const targets = (slot.layerIds || [slot.layerId]).map(id => findLayer(id)).filter(Boolean);
        if (typeof global.applyFlexibleMediaReplacement === 'function') {
          for (const l of targets) {
            await global.applyFlexibleMediaReplacement(l, mediaItem);
          }
        }
        commitUI('template_replace_media', targets[0] || null, ctx && ctx.inBatch);
        return { ok: true, slotIndex: idx, mediaId: mediaItem.id, updatedLayerIds: targets.map(l => l.id) };
      }

      throw new Error(`Unsupported template action: "${args.action}"`);
    },

    async export_project(args) {
      const ps = global.currentProjectState;
      if (!ps) throw new Error('No active project open in editor.');
      const saveToDisk = Boolean(args.saveToDisk || args.outputPath);
      const safeStem = String(args.filename || ps.name || 'Studio_Export').replace(/[^a-zA-Z0-9._-]/g, '_');

      if (args.format === 'png') {
        const targetTime = (args.timeSec !== undefined && args.timeSec !== null) ? Number(args.timeSec) : getPlayheadSec();
        if (args.timeSec !== undefined && typeof global.seekTimelineToTime === 'function') {
          global.seekTimelineToTime(targetTime, true);
        }
        const filename = safeStem.toLowerCase().endsWith('.png') ? safeStem : `${safeStem}.png`;

        if (saveToDisk) {
          const [compW, compH] = getCompDimensions();
          const off = document.createElement('canvas');
          off.width = compW;
          off.height = compH;
          if (typeof global.renderCanvasFrame === 'function') {
            global.renderCanvasFrame(off, ps.bgColor || '#000000', compW, compH, 'mcp-export-png', targetTime);
          }
          const blob = await new Promise((res) => off.toBlob(res, 'image/png'));
          const saved = await saveBlobToLocalServer(blob, filename, args.outputPath || '');
          return Object.assign({ format: 'png', delivery: 'disk', width: compW, height: compH, timeSec: targetTime }, saved);
        }

        if (typeof global.exportCurrentFrameAsPNG === 'function') {
          await global.exportCurrentFrameAsPNG({ filename, keepPopoverOpen: true });
          return { format: 'png', delivery: 'browser-download', filename, timeSec: targetTime };
        }
        throw new Error('exportCurrentFrameAsPNG is not available.');
      }

      if (args.format === 'ofts') {
        if (!global.FishDatabase || typeof global.FishDatabase.exportProjectToOFTS !== 'function') {
          throw new Error('FishDatabase.exportProjectToOFTS is not available.');
        }
        const filename = safeStem.toLowerCase().endsWith('.ofts') ? safeStem : `${safeStem}.ofts`;
        const blob = await global.FishDatabase.exportProjectToOFTS(ps.id);
        if (saveToDisk) {
          const saved = await saveBlobToLocalServer(blob, filename, args.outputPath || '');
          return Object.assign({ format: 'ofts', delivery: 'disk' }, saved);
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        return { format: 'ofts', delivery: 'browser-download', filename, sizeBytes: blob.size };
      }

      if (args.format === 'mp4') {
        const filename = safeStem.toLowerCase().endsWith('.mp4') ? safeStem : `${safeStem}.mp4`;
        if (typeof global.exportVideoMP4 !== 'function') {
          throw new Error('exportVideoMP4 is not available.');
        }
        if (saveToDisk) {
          let capturedBlob = null;
          let capturedFilename = filename;
          global._mcpExportBlobInterceptor = (blob, fname) => {
            capturedBlob = blob;
            if (fname) capturedFilename = fname;
            return true;
          };
          try {
            await global.exportVideoMP4(args.resolution || 'normal', filename, 'mp4', 'h264', {
              fps: args.fps || ps.fps || 60
            });
          } finally {
            delete global._mcpExportBlobInterceptor;
          }
          if (!capturedBlob) throw new Error('MP4 export finished without producing a video blob.');
          const saved = await saveBlobToLocalServer(capturedBlob, capturedFilename, args.outputPath || '');
          return Object.assign({ format: 'mp4', delivery: 'disk' }, saved);
        }
        await global.exportVideoMP4(args.resolution || 'normal', filename, 'mp4', 'h264', {
          fps: args.fps || ps.fps || 60
        });
        return { format: 'mp4', delivery: 'browser-download', filename };
      }

      throw new Error(`Unsupported export format: "${args.format}"`);
    }
  };

  async function execute(command, params = {}) {
    const fn = HANDLERS[command];
    if (!fn) throw new Error(`Unsupported Studio MCP command: "${command}"`);
    const result = await fn(params || {}, { inBatch: false });
    if (!READ_ONLY_COMMANDS.has(command)) {
      notifyToast(`MCP: ${command.replace(/_/g, ' ')}`);
    }
    return result;
  }

  global.FishMCPExecutor = {
    execute,
    listCommands: () => Object.keys(HANDLERS)
  };
})(typeof window !== 'undefined' ? window : globalThis);
