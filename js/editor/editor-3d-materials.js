/**
 * OpenFishTools Studio - Advance 3D Environment Map & Unified 3-Column Texture Controller
 * Manages:
 * 1. Project Settings -> 3D Engine -> Environment Map (Media Pool Mirror Popover + Upload)
 * 2. Unified 3-Column Texture Drawer (#layer-drawer-texture-view)
 *    - Left: Back
 *    - Center: Pane 1 (Live 3D Material Sphere Pool) <-> Pane 2 (Per-Slot Parameter Settings)
 *    - Right: 2-button mode rail (Spheres / Parameters)
 * 3. Per-slot material & media texture caching (zero per-frame allocations)
 */
(function () {
  'use strict';

  const DEFAULT_SLOT = {
    id: 'surface',
    name: 'Surface',
    surfaceMode: 'inherit', // 'inherit' | 'solid' | 'gradient' | 'media'
    color: null,
    gradient: null,
    mediaId: null,
    acceptsLights: true,
    glossy: 0,
    metallic: 0,
    roughness: 50,
    diffuse: 100,
    specular: 50,
    envReflection: 100
  };

  const SHAPE_FACE_TEMPLATES = {
    '3d_box': [
      { id: 'front', name: 'Front' },
      { id: 'back', name: 'Back' },
      { id: 'top', name: 'Top' },
      { id: 'bottom', name: 'Bottom' },
      { id: 'left', name: 'Left' },
      { id: 'right', name: 'Right' }
    ],
    '3d_cylinder': [
      { id: 'body', name: 'Body' },
      { id: 'top', name: 'Top Cap' },
      { id: 'bottom', name: 'Bottom Cap' }
    ],
    '3d_cone': [
      { id: 'side', name: 'Side' },
      { id: 'base', name: 'Base' }
    ],
    '3d_pyramid': [
      { id: 'side', name: 'Sides' },
      { id: 'base', name: 'Base' }
    ],
    '3d_text': [
      { id: 'front', name: 'Front' },
      { id: 'bevel', name: 'Bevel' },
      { id: 'side', name: 'Side' },
      { id: 'back', name: 'Back' }
    ]
  };

  let _activeSlotIndex = 0;
  let _activeTexTab = 'spheres';
  let _popoverMode = 'env'; // 'env' | 'slot'
  let _activeEnvImg = null;
  let _activeEnvPixels = null; // { w, h, data }
  let _spherePreviewRaf = null;

  // Caches keyed by mediaId
  const _mediaImgCache = new Map();       // mediaId -> HTMLImageElement
  const _mediaLoadingSet = new Set();     // mediaId currently fetching/decoding
  const _thumbPixelsCache = new WeakMap(); // HTMLImageElement -> { w, h, data }
  const _sphereLutCache = new Map();      // size -> Float32Array / LUT

  function getShapeKey(layer) {
    if (!layer) return '';
    if ((layer.type === 'text' || layer.type === 'image') && layer.is3D) return '3d_text';
    if (typeof layer.shapeType === 'string' && layer.shapeType.startsWith('3d_')) {
      return layer.shapeType === '3d_triangle' ? '3d_pyramid' : layer.shapeType;
    }
    if (Array.isArray(layer.effects)) {
      const fx = layer.effects.find(f => f && !f.disabled && (
        f.type === 'box_3d' || f.type === '3d_box' ||
        f.type === 'cylinder_3d' || f.type === '3d_cylinder' ||
        f.type === 'cone_3d' || f.type === '3d_cone' ||
        f.type === 'pyramid_3d' || f.type === '3d_pyramid' ||
        f.type === 'sphere_3d' || f.type === '3d_sphere' ||
        f.type === 'torus_3d' || f.type === '3d_torus'
      ));
      if (fx) {
        if (fx.type === 'box_3d' || fx.type === '3d_box') return '3d_box';
        if (fx.type === 'cylinder_3d' || fx.type === '3d_cylinder') return '3d_cylinder';
        if (fx.type === 'cone_3d' || fx.type === '3d_cone') return '3d_cone';
        if (fx.type === 'pyramid_3d' || fx.type === '3d_pyramid') return '3d_pyramid';
        if (fx.type === 'sphere_3d' || fx.type === '3d_sphere') return '3d_sphere';
        if (fx.type === 'torus_3d' || fx.type === '3d_torus') return '3d_torus';
      }
    }
    return '';
  }

  function makeSlot(overrides) {
    return Object.assign({}, DEFAULT_SLOT, overrides || {});
  }

  function getTextBevelCopyCount(layer) {
    const tp = (layer && layer.textProps) || {};
    return Math.max(1, Math.min(5, Math.round(Number(tp.bevelCopies) || 1)));
  }

  function isTextSlotsInSplitFaceMode(slots, bevelCopies) {
    if (!Array.isArray(slots) || slots.length <= 1) return false;
    const s0Id = String((slots[0] && slots[0].id) || '');
    if (s0Id === 'front' || s0Id.startsWith('b1_')) return true;
    return slots.length === bevelCopies * 4;
  }

  function buildTextMaterialTemplates(layer, splitFaces) {
    const n = getTextBevelCopyCount(layer);
    if (splitFaces) {
      if (n === 1) {
        return [
          { id: 'front', name: 'Front' },
          { id: 'bevel', name: 'Bevel' },
          { id: 'side', name: 'Side' },
          { id: 'back', name: 'Back' }
        ];
      }
      const list = [];
      for (let k = 1; k <= n; k++) {
        list.push(
          { id: `b${k}_front`, name: `B${k} Front` },
          { id: `b${k}_bevel`, name: `B${k} Bevel` },
          { id: `b${k}_side`, name: `B${k} Side` },
          { id: `b${k}_back`, name: `B${k} Back` }
        );
      }
      return list;
    }
    if (n === 1) {
      return [{ id: 'surface', name: 'Surface' }];
    }
    const perCopy = [];
    for (let k = 1; k <= n; k++) {
      perCopy.push({ id: `bevel_copy_${k}`, name: `Bevel ${k}` });
    }
    return perCopy;
  }

  function syncTextBevelMaterialSlots(layer, forceSplitState) {
    if (!layer || layer.type !== 'text') return layer ? layer.materialSlots : [];
    const existing = Array.isArray(layer.materialSlots) ? layer.materialSlots : [];
    const n = getTextBevelCopyCount(layer);
    const wantSplit = (typeof forceSplitState === 'boolean')
      ? forceSplitState
      : isTextSlotsInSplitFaceMode(existing, n);
    const templates = buildTextMaterialTemplates(layer, wantSplit);

    const byId = new Map();
    existing.forEach(s => {
      if (s && s.id) byId.set(s.id, s);
    });
    const baseSlot = existing[0] || makeSlot();

    layer.materialSlots = templates.map((tmpl, idx) => {
      let prev = byId.get(tmpl.id);
      if (!prev) {
        // Migrate gracefully between 1-bevel and multi-bevel modes
        if (tmpl.id === 'bevel_copy_1') prev = byId.get('surface') || byId.get('front') || byId.get('b1_front');
        else if (tmpl.id === 'surface') prev = byId.get('bevel_copy_1') || byId.get('front') || byId.get('b1_front');
        else if (tmpl.id === 'b1_front') prev = byId.get('front') || byId.get('bevel_copy_1') || byId.get('surface');
        else if (tmpl.id === 'b1_bevel') prev = byId.get('bevel') || byId.get('bevel_copy_1');
        else if (tmpl.id === 'b1_side') prev = byId.get('side') || byId.get('bevel_copy_1');
        else if (tmpl.id === 'b1_back') prev = byId.get('back') || byId.get('bevel_copy_1');
        else if (tmpl.id === 'front') prev = byId.get('b1_front') || byId.get('bevel_copy_1');
        else if (tmpl.id === 'bevel') prev = byId.get('b1_bevel') || byId.get('bevel_copy_1');
        else if (tmpl.id === 'side') prev = byId.get('b1_side') || byId.get('bevel_copy_1');
        else if (tmpl.id === 'back') prev = byId.get('b1_back') || byId.get('bevel_copy_1');
        else if (tmpl.id.startsWith('b')) {
          const m = tmpl.id.match(/^b(\d+)_/);
          if (m) prev = byId.get(`bevel_copy_${m[1]}`);
        } else if (tmpl.id.startsWith('bevel_copy_')) {
          const k = tmpl.id.replace('bevel_copy_', '');
          prev = byId.get(`b${k}_bevel`) || byId.get(`b${k}_front`);
        }
      }
      if (prev) {
        return Object.assign({}, prev, { id: tmpl.id, name: tmpl.name });
      }
      // Give newly added Bevel 2..5 copies a subtle polished look out of the box while keeping Fill inheritance
      return Object.assign({}, baseSlot, {
        id: tmpl.id,
        name: tmpl.name,
        glossy: idx > 0 && (baseSlot.glossy || 0) === 0 ? 35 : (baseSlot.glossy || 0),
        specular: idx > 0 ? Math.max(65, baseSlot.specular || 50) : (baseSlot.specular !== undefined ? baseSlot.specular : 50)
      });
    });

    mirrorSlot0ToMaterialOptions(layer);
    return layer.materialSlots;
  }
  window.syncTextBevelMaterialSlots = syncTextBevelMaterialSlots;

  function ensureLayerMaterialSlots(layer) {
    if (!layer) return [];
    if (!Array.isArray(layer.materialSlots) || layer.materialSlots.length === 0) {
      const legacy = (layer.materialOptions && typeof layer.materialOptions === 'object') ? layer.materialOptions : {};
      layer.materialSlots = [makeSlot({
        id: 'surface',
        name: 'Surface',
        acceptsLights: legacy.acceptsLights !== false,
        diffuse: typeof legacy.diffuse === 'number' ? legacy.diffuse : 100,
        specular: typeof legacy.specular === 'number' ? legacy.specular : 50,
        roughness: typeof legacy.roughness === 'number' ? legacy.roughness : 50,
        glossy: typeof legacy.glossy === 'number' ? legacy.glossy : 0,
        metallic: typeof legacy.metallic === 'number' ? legacy.metallic : 0,
        envReflection: typeof legacy.envReflection === 'number' ? legacy.envReflection : 100
      })];
    }
    if (layer.type === 'text' && layer.is3D) {
      const n = getTextBevelCopyCount(layer);
      const isSplit = isTextSlotsInSplitFaceMode(layer.materialSlots, n);
      const expectedLen = isSplit ? (n * 4) : n;
      if (layer.materialSlots.length !== expectedLen) {
        syncTextBevelMaterialSlots(layer, isSplit);
      }
    }
    return layer.materialSlots;
  }

  function mirrorSlot0ToMaterialOptions(layer) {
    if (!layer || !Array.isArray(layer.materialSlots) || layer.materialSlots.length === 0) return;
    const s0 = layer.materialSlots[0];
    layer.materialOptions = {
      acceptsLights: s0.acceptsLights !== false,
      diffuse: typeof s0.diffuse === 'number' ? s0.diffuse : 100,
      specular: typeof s0.specular === 'number' ? s0.specular : 50,
      roughness: typeof s0.roughness === 'number' ? s0.roughness : 50,
      glossy: typeof s0.glossy === 'number' ? s0.glossy : 0,
      metallic: typeof s0.metallic === 'number' ? s0.metallic : 0,
      envReflection: typeof s0.envReflection === 'number' ? s0.envReflection : 100
    };
  }

  function getSelectedLayer() {
    const ps = window.currentProjectState;
    if (!ps || !Array.isArray(ps.layers) || !window.selectedLayerId) return null;
    return ps.layers.find(l => l && l.id === window.selectedLayerId) || null;
  }

  function hexToRgb(hex) {
    let c = (hex || '#98ce7b').replace('#', '');
    if (c.length === 3) c = c.split('').map(ch => ch + ch).join('');
    const num = parseInt(c, 16);
    if (isNaN(num)) return { r: 152, g: 206, b: 123 };
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
  }

  function isImageMediaItem(item) {
    if (!item) return false;
    if (item.type === 'audio' || item.type === 'video' || item.type === 'precomp' || item.type === '3d_model') return false;
    if (item.dataUrl && (item.dataUrl.startsWith('data:video') || item.dataUrl.startsWith('data:audio'))) return false;
    if (item.name && /\.(mp4|webm|mov|mkv|mp3|wav|ogg|m4a|aac|flac)$/i.test(item.name)) return false;
    return Boolean(item.dataUrl || item.thumbUrl);
  }

  async function fetchProjectImageMedia() {
    const ps = window.currentProjectState;
    const projectId = ps ? ps.id : '';
    let items = [];
    try {
      if (window.FishDatabase && typeof window.FishDatabase.getProjectMedia === 'function' && projectId) {
        items = await window.FishDatabase.getProjectMedia(projectId);
      }
    } catch (_) {
      items = [];
    }
    if (window._activeMediaMap) {
      window._activeMediaMap.forEach(item => {
        if (item && (!projectId || item.projectId === projectId) && !items.some(m => m.id === item.id)) {
          items.push(item);
        }
      });
    }
    return items.filter(isImageMediaItem);
  }

  const _pending3DTexturePromises = new Set();
  const _warned3DTexIds = new Set();
  const _warnedEnvIds = new Set();

  function _markMissing3DTex(mediaId, message) {
    if (!mediaId) return;
    if (!window._missing3DMediaIds) window._missing3DMediaIds = new Set();
    window._missing3DMediaIds.add(mediaId);
    if (!_warned3DTexIds.has(mediaId) && typeof window.showEditorToast === 'function') {
      _warned3DTexIds.add(mediaId);
      window.showEditorToast(message || 'Tekstur material 3D hilang atau rusak.', 3400, 'error');
    }
  }

  function decodeAndCacheMediaImage(mediaId, srcUrl, onReady, onError) {
    if (!mediaId || !srcUrl) {
      if (typeof onError === 'function') onError();
      return null;
    }
    const existing = _mediaImgCache.get(mediaId);
    if (existing && existing.complete && existing.naturalWidth > 0) {
      if (typeof onReady === 'function') onReady(existing);
      return existing;
    }
    const img = new Image();
    if (/^https?:/i.test(srcUrl)) {
      img.crossOrigin = 'anonymous';
    }
    let resolveTex = null;
    const texPromise = new Promise(r => { resolveTex = r; });
    _pending3DTexturePromises.add(texPromise);
    img.onload = () => {
      _mediaImgCache.set(mediaId, img);
      _mediaLoadingSet.delete(mediaId);
      _pending3DTexturePromises.delete(texPromise);
      if (typeof onReady === 'function') onReady(img);
      if (resolveTex) resolveTex(img);
    };
    img.onerror = () => {
      _mediaLoadingSet.delete(mediaId);
      _pending3DTexturePromises.delete(texPromise);
      if (!window._missing3DMediaIds) window._missing3DMediaIds = new Set();
      window._missing3DMediaIds.add(mediaId);
      if (typeof onError === 'function') {
        onError();
      } else {
        _markMissing3DTex(mediaId, 'Tekstur material 3D gagal dimuat atau rusak.');
      }
      if (resolveTex) resolveTex(null);
    };
    img.src = srcUrl;
    return null;
  }
  window.waitPending3DMaterialTextures = function() {
    return _pending3DTexturePromises.size > 0
      ? Promise.all(Array.from(_pending3DTexturePromises))
      : Promise.resolve();
  };

  function getMaterialMediaImage(mediaId) {
    if (!mediaId) return null;
    const cached = _mediaImgCache.get(mediaId);
    if (cached && cached.complete && cached.naturalWidth > 0) return cached;
    // Known-missing media: never re-hit IndexedDB every frame from the render hot path
    if (window._missing3DMediaIds && window._missing3DMediaIds.has(mediaId)) return null;
    if (!_mediaLoadingSet.has(mediaId)) {
      _mediaLoadingSet.add(mediaId);
      // Fast synchronous check in _activeMediaMap
      const mapItem = window._activeMediaMap ? window._activeMediaMap.get(mediaId) : null;
      if (mapItem && (mapItem.dataUrl || mapItem.thumbUrl)) {
        decodeAndCacheMediaImage(mediaId, mapItem.dataUrl || mapItem.thumbUrl, () => {
          if (typeof window.redrawComposition === 'function') window.redrawComposition();
          scheduleSpherePreviewRefresh();
        });
      } else {
        fetchProjectImageMedia().then(items => {
          const found = items.find(m => m.id === mediaId);
          if (found && (found.dataUrl || found.thumbUrl)) {
            decodeAndCacheMediaImage(mediaId, found.dataUrl || found.thumbUrl, () => {
              if (typeof window.redrawComposition === 'function') window.redrawComposition();
              scheduleSpherePreviewRefresh();
            });
          } else {
            _mediaLoadingSet.delete(mediaId);
            _markMissing3DTex(mediaId, 'Tekstur material 3D tidak ditemukan.');
          }
        }).catch(() => {
          _mediaLoadingSet.delete(mediaId);
          _markMissing3DTex(mediaId, 'Gagal membaca tekstur material 3D.');
        });
      }
    }
    return null;
  }
  window.getMaterialMediaImage = getMaterialMediaImage;

  function registerMaterialTextureDataUrl(mediaId, dataUrl) {
    if (!mediaId || !dataUrl) return;
    if (window._missing3DMediaIds) window._missing3DMediaIds.delete(mediaId);
    _warned3DTexIds.delete(mediaId);
    _warnedEnvIds.delete(mediaId);
    decodeAndCacheMediaImage(mediaId, dataUrl, () => {
      window._assetReadyVersion = (window._assetReadyVersion | 0) + 1;
      if (window.PreviewCacheManager && typeof window.PreviewCacheManager.invalidateAll === 'function') {
        window.PreviewCacheManager.invalidateAll();
      }
      if (typeof window.redrawComposition === 'function') window.redrawComposition();
      scheduleSpherePreviewRefresh();
    });
  }
  window.registerMaterialTextureDataUrl = registerMaterialTextureDataUrl;

  function sampleImagePixels(img, w, h) {
    const isCanvas = Boolean(img && img.tagName === 'CANVAS');
    if (!img || (isCanvas ? !(img.width > 0 && img.height > 0) : (!img.complete || !(img.naturalWidth > 0)))) return null;
    const cached = _thumbPixelsCache.get(img);
    if (cached && cached.w === w && cached.h === h) return cached;
    try {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h).data;
      const out = { w, h, data };
      _thumbPixelsCache.set(img, out);
      return out;
    } catch (_) {
      return null;
    }
  }

  // =========================================================================
  // 1. ENVIRONMENT MAP SYNC & TRIGGER UI
  // =========================================================================
  const DEFAULT_ENV_PRESETS = Array.from({ length: 15 }, (_, idx) => {
    const num = String(idx + 1).padStart(2, '0');
    return {
      id: `builtin_env_${num}`,
      name: `Basic ${num}`,
      url: `assets/environments/Basic_2K_${num}.jpg`
    };
  });

  function getBuiltinEnvPreset(mediaId) {
    if (!mediaId || typeof mediaId !== 'string' || !mediaId.startsWith('builtin_env_')) return null;
    return DEFAULT_ENV_PRESETS.find(p => p.id === mediaId) || null;
  }

  let _envPopoverTab = 'presets'; // 'presets' | 'media'

  function syncEnvironmentPickerTrigger(mediaId, mediaName, thumbSrc) {
    const btn = document.getElementById('btn-settings-environment-picker');
    const lbl = document.getElementById('env-picker-trigger-label');
    const thumb = document.getElementById('env-picker-trigger-thumb');
    if (!btn) return;

    const builtin = getBuiltinEnvPreset(mediaId);
    const resolvedName = builtin ? builtin.name : (mediaName || '');
    const resolvedThumb = thumbSrc || (builtin ? builtin.url : '');

    btn.dataset.mediaId = mediaId || '';
    btn.dataset.mediaName = resolvedName;
    if (lbl) {
      lbl.textContent = mediaId ? (resolvedName || 'Environment') : 'None';
    }
    if (thumb) {
      thumb.innerHTML = '';
      if (mediaId && resolvedThumb) {
        const img = document.createElement('img');
        img.src = resolvedThumb;
        img.alt = resolvedName || 'Environment';
        thumb.appendChild(img);
      } else if (mediaId) {
        const cached = _mediaImgCache.get(mediaId);
        if (cached && cached.src) {
          const img = document.createElement('img');
          img.src = cached.src;
          img.alt = resolvedName || 'Environment';
          thumb.appendChild(img);
        } else {
          fetchProjectImageMedia().then(items => {
            const found = items.find(m => m.id === mediaId);
            if (found && btn.dataset.mediaId === mediaId) {
              const src = found.thumbUrl || found.dataUrl;
              if (src) {
                thumb.innerHTML = '';
                const img = document.createElement('img');
                img.src = src;
                img.alt = found.name || 'Environment';
                thumb.appendChild(img);
              }
              if (lbl && found.name) lbl.textContent = found.name;
            }
          }).catch(() => {});
        }
      }
    }
    if (typeof window.updateProjectSettingsSummaries === 'function') {
      window.updateProjectSettingsSummaries();
    }
  }
  window.syncEnvironmentPickerTrigger = syncEnvironmentPickerTrigger;

  function applyDecodedEnvironmentImage(img) {
    _activeEnvImg = img || null;
    _activeEnvPixels = img ? sampleImagePixels(img, 64, 32) : null;
    if (window.FishToolEngine && typeof window.FishToolEngine.setEnvironmentImage === 'function') {
      window.FishToolEngine.setEnvironmentImage(_activeEnvImg);
    }
    scheduleSpherePreviewRefresh();
    if (typeof window.redrawComposition === 'function') {
      window.redrawComposition();
    }
  }

  function _notifyEnvMapError(envId, msg) {
    applyDecodedEnvironmentImage(null);
    if (envId && !_warnedEnvIds.has(envId) && typeof window.showEditorToast === 'function') {
      _warnedEnvIds.add(envId);
      window.showEditorToast(msg || 'Tekstur environment 3D gagal dimuat atau hilang.', 3500, 'error');
    }
  }

  function _getActive3DCompState() {
    const pre = window.currentActivePrecomp;
    const root = window.currentProjectState || null;
    return (pre && pre.threeDEngine) ? pre : (root || pre || null);
  }

  function syncProjectEnvironmentTexture() {
    const activeComp = _getActive3DCompState();
    const envId = activeComp ? (activeComp.environmentMediaId || null) : null;
    if (!envId) {
      applyDecodedEnvironmentImage(null);
      return Promise.resolve();
    }
    const cached = _mediaImgCache.get(envId);
    if (cached && cached.complete && cached.naturalWidth > 0) {
      applyDecodedEnvironmentImage(cached);
      return Promise.resolve();
    }
    const builtin = getBuiltinEnvPreset(envId);
    if (builtin) {
      return new Promise(resolve => {
        decodeAndCacheMediaImage(builtin.id, builtin.url, (img) => {
          const curComp = _getActive3DCompState();
          if (curComp && curComp.environmentMediaId === envId) {
            applyDecodedEnvironmentImage(img);
          }
          resolve();
        }, () => {
          const curComp = _getActive3DCompState();
          if (curComp && curComp.environmentMediaId === envId) {
            _notifyEnvMapError(envId, 'Preset environment "' + builtin.name + '" gagal dimuat.');
          }
          resolve();
        });
      });
    }
    return fetchProjectImageMedia().then(items => {
      const found = items.find(m => m.id === envId);
      if (found && (found.dataUrl || found.thumbUrl)) {
        return new Promise(resolve => {
          decodeAndCacheMediaImage(envId, found.dataUrl || found.thumbUrl, (img) => {
            const curComp = _getActive3DCompState();
            if (curComp && curComp.environmentMediaId === envId) {
              applyDecodedEnvironmentImage(img);
            }
            resolve();
          }, () => {
            const curComp = _getActive3DCompState();
            if (curComp && curComp.environmentMediaId === envId) {
              _notifyEnvMapError(envId, 'Tekstur environment 3D rusak atau gagal dimuat.');
            }
            resolve();
          });
        });
      }
      const curComp = window.currentActivePrecomp || window.currentProjectState;
      if (curComp && curComp.environmentMediaId === envId) {
        _notifyEnvMapError(envId, 'Tekstur environment 3D tidak ditemukan di project.');
      }
    }).catch(() => {
      const curComp = window.currentActivePrecomp || window.currentProjectState;
      if (curComp && curComp.environmentMediaId === envId) {
        _notifyEnvMapError(envId, 'Gagal membaca tekstur environment 3D.');
      }
    });
  }
  window.syncProjectEnvironmentTexture = syncProjectEnvironmentTexture;

  function persistEnvironmentChoiceImmediately(mediaId, mediaName) {
    const activeComp = window.currentActivePrecomp || window.currentProjectState;
    if (!activeComp) return;
    activeComp.environmentMediaId = mediaId || null;
    activeComp.environmentName = mediaName || '';
    syncProjectEnvironmentTexture();
    if (window.currentActivePrecomp) {
      if (typeof window.saveCurrentProjectLayers === 'function') {
        window.saveCurrentProjectLayers(true);
      }
      return;
    }
    const ps = window.currentProjectState;
    if (ps && ps.id && window.FishDatabase && typeof window.FishDatabase.getProject === 'function') {
      window.FishDatabase.getProject(ps.id).then(proj => {
        if (proj) {
          proj.environmentMediaId = ps.environmentMediaId;
          proj.environmentName = ps.environmentName;
          return window.FishDatabase.saveProject(proj);
        }
        const safeRootLayers = (window.compositionStack && window.compositionStack.length > 0) ? window.compositionStack[0].layers : (ps.layers || []);
        return window.FishDatabase.saveProject(Object.assign({}, ps, { layers: safeRootLayers }));
      }).catch(() => {});
    }
  }

  // =========================================================================
  // 2. SHARED MEDIA POOL MIRROR POPOVER (Environment + 3D Slot Texture)
  // =========================================================================
  function syncEnvPopoverTabsUI() {
    const tabsEl = document.getElementById('env-popover-tabs');
    if (!tabsEl) return;
    tabsEl.classList.toggle('is-hidden-item', _popoverMode !== 'env');
    tabsEl.querySelectorAll('.segmented-switch-item').forEach(btn => {
      const active = (btn.dataset.envTab === _envPopoverTab);
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    if (!tabsEl._wired) {
      tabsEl._wired = true;
      tabsEl.addEventListener('click', (e) => {
        const btn = e.target.closest('.segmented-switch-item');
        if (!btn || !btn.dataset.envTab) return;
        e.stopPropagation();
        if (_envPopoverTab === btn.dataset.envTab) return;
        _envPopoverTab = btn.dataset.envTab;
        syncEnvPopoverTabsUI();
        renderEnvironmentMediaPool();
      });
    }
  }

  async function renderEnvironmentMediaPool() {
    const grid = document.getElementById('env-media-pool-grid');
    if (!grid) return;

    const titleEl = document.getElementById('env-popover-title');
    if (titleEl) {
      titleEl.textContent = (_popoverMode === 'slot') ? 'Slot Texture' : 'Environment Map';
    }

    syncEnvPopoverTabsUI();

    let selectedId = '';
    if (_popoverMode === 'env') {
      const btn = document.getElementById('btn-settings-environment-picker');
      selectedId = (btn && btn.dataset.mediaId) || (window.currentProjectState && window.currentProjectState.environmentMediaId) || '';
    } else {
      const layer = getSelectedLayer();
      const slots = ensureLayerMaterialSlots(layer);
      const slot = slots[_activeSlotIndex] || slots[0];
      if (slot && slot.surfaceMode === 'media' && slot.mediaId) {
        selectedId = slot.mediaId;
      } else if (slot && (!slot.surfaceMode || slot.surfaceMode === 'inherit') && layer) {
        const isLayerMedia = (layer.fillType === 'media') || (!layer.fillType && (layer.type === 'image' || layer.type === 'video'));
        selectedId = isLayerMedia ? (layer.fillMediaId || layer.mediaId || '') : '';
      } else {
        selectedId = '';
      }
    }

    const showPresets = (_popoverMode === 'env' && _envPopoverTab === 'presets');
    const mediaItems = showPresets ? [] : await fetchProjectImageMedia();
    grid.innerHTML = '';

    if (!showPresets) {
      // 1. Import (+) Tile (Media Pool mode)
      const importTile = document.createElement('button');
      importTile.type = 'button';
      importTile.className = 'fill-media-import-tile';
      importTile.title = 'Upload Image';
      importTile.setAttribute('aria-label', 'Upload Image');
      importTile.innerHTML = '<span class="fill-media-thumbbox fill-media-import-box"><i class="fticon fticon-icon-23" aria-hidden="true"></i></span><span class="fill-media-name">Upload</span>';
      importTile.addEventListener('click', (e) => {
        e.stopPropagation();
        const input = document.getElementById('env-media-file-input');
        if (input) input.click();
      });
      grid.appendChild(importTile);
    }

    // 2. None Tile (only for Environment Map; Slot Texture uses the bar's None button)
    if (_popoverMode === 'env') {
      const noneTile = document.createElement('button');
      noneTile.type = 'button';
      noneTile.className = 'fill-media-tile env-media-none-tile' + (!selectedId ? ' is-active' : '');
      noneTile.title = 'None (No Environment)';
      noneTile.innerHTML = '<span class="fill-media-thumbbox"><i class="fticon fticon-no-fill" aria-hidden="true"></i></span><span class="fill-media-name">None</span>';
      noneTile.addEventListener('click', (e) => {
        e.stopPropagation();
        syncEnvironmentPickerTrigger(null, '', '');
        persistEnvironmentChoiceImmediately(null, '');
        closeEnvironmentPopover();
      });
      grid.appendChild(noneTile);
    }

    if (showPresets) {
      // 3a. Built-in Basic 2K Environment Gallery
      DEFAULT_ENV_PRESETS.forEach(preset => {
        const tile = document.createElement('button');
        tile.type = 'button';
        tile.className = 'fill-media-tile' + (selectedId === preset.id ? ' is-active' : '');
        tile.dataset.mediaId = preset.id;
        tile.title = preset.name;

        const thumbBox = document.createElement('span');
        thumbBox.className = 'fill-media-thumbbox';
        const img = document.createElement('img');
        img.className = 'fill-media-thumb';
        img.src = preset.url;
        img.alt = preset.name;
        img.loading = 'lazy';
        thumbBox.appendChild(img);

        const badge = document.createElement('span');
        badge.className = 'fill-media-badge';
        badge.textContent = 'ENV';
        thumbBox.appendChild(badge);

        const nameEl = document.createElement('span');
        nameEl.className = 'fill-media-name';
        nameEl.textContent = preset.name;
        nameEl.title = preset.name;

        tile.appendChild(thumbBox);
        tile.appendChild(nameEl);

        tile.addEventListener('click', (e) => {
          e.stopPropagation();
          syncEnvironmentPickerTrigger(preset.id, preset.name, preset.url);
          decodeAndCacheMediaImage(preset.id, preset.url, (decoded) => {
            if (window.currentProjectState && window.currentProjectState.environmentMediaId === preset.id) {
              applyDecodedEnvironmentImage(decoded);
            }
          });
          persistEnvironmentChoiceImmediately(preset.id, preset.name);
          closeEnvironmentPopover();
        });

        grid.appendChild(tile);
      });
      return;
    }

    // 3b. Mirrored Project Image Items (Media Pool)
    mediaItems.forEach(item => {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'fill-media-tile' + (selectedId === item.id ? ' is-active' : '');
      tile.dataset.mediaId = item.id;
      tile.title = item.name || 'Image';

      const thumbSrc = item.thumbUrl || item.dataUrl || '';
      const safeName = item.name || 'IMG';
      const thumbBox = document.createElement('span');
      thumbBox.className = 'fill-media-thumbbox';
      if (thumbSrc) {
        const img = document.createElement('img');
        img.className = 'fill-media-thumb';
        img.src = thumbSrc;
        img.alt = safeName;
        img.loading = 'lazy';
        thumbBox.appendChild(img);
      }
      const badge = document.createElement('span');
      badge.className = 'fill-media-badge';
      badge.textContent = 'IMG';
      thumbBox.appendChild(badge);

      const nameEl = document.createElement('span');
      nameEl.className = 'fill-media-name';
      nameEl.textContent = safeName;
      nameEl.title = safeName;

      tile.appendChild(thumbBox);
      tile.appendChild(nameEl);

      tile.addEventListener('click', (e) => {
        e.stopPropagation();
        if (_popoverMode === 'env') {
          syncEnvironmentPickerTrigger(item.id, item.name || 'Environment', thumbSrc);
          decodeAndCacheMediaImage(item.id, item.dataUrl || item.thumbUrl, (img) => {
            if (window.currentProjectState && window.currentProjectState.environmentMediaId === item.id) {
              applyDecodedEnvironmentImage(img);
            }
          });
          persistEnvironmentChoiceImmediately(item.id, item.name || 'Environment');
        } else {
          decodeAndCacheMediaImage(item.id, item.dataUrl || item.thumbUrl, () => {
            if (typeof window.redrawComposition === 'function') window.redrawComposition();
            scheduleSpherePreviewRefresh();
          });
          applySlotMediaSelection(item.id);
        }
        closeEnvironmentPopover();
      });

      grid.appendChild(tile);
    });
  }
  window.renderEnvironmentMediaPool = renderEnvironmentMediaPool;

  function openEnvironmentPickerPopover(anchorEl, mode) {
    const pop = document.getElementById('popover-environment-media-pool');
    if (!pop || !anchorEl) return;
    _popoverMode = mode === 'slot' ? 'slot' : 'env';
    if (_popoverMode === 'env') {
      const curId = (window.currentProjectState && window.currentProjectState.environmentMediaId) || '';
      if (curId && !getBuiltinEnvPreset(curId)) {
        _envPopoverTab = 'media';
      } else if (curId && getBuiltinEnvPreset(curId)) {
        _envPopoverTab = 'presets';
      }
    }
    pop.classList.toggle('is-above-modal', _popoverMode === 'env');
    renderEnvironmentMediaPool().then(() => {
      if (window.Popover && typeof window.Popover.open === 'function') {
        window.Popover.open(anchorEl, pop);
      }
    }).catch(() => {});
  }
  window.openEnvironmentPickerPopover = openEnvironmentPickerPopover;

  function closeEnvironmentPopover() {
    if (window.Popover && typeof window.Popover.close === 'function') {
      window.Popover.close();
    }
  }

  function applySlotMediaSelection(mediaId) {
    const layer = getSelectedLayer();
    if (!layer) return;
    const slots = ensureLayerMaterialSlots(layer);
    const slot = slots[_activeSlotIndex] || slots[0];
    if (!slot) return;
    const isLayerMedia = (layer.fillType === 'media') || (!layer.fillType && (layer.type === 'image' || layer.type === 'video'));
    const layerMediaId = isLayerMedia ? (layer.fillMediaId || layer.mediaId || '') : '';
    if (mediaId && layerMediaId && mediaId === layerMediaId) {
      slot.surfaceMode = 'inherit';
      slot.mediaId = null;
    } else if (mediaId) {
      slot.surfaceMode = 'media';
      slot.mediaId = mediaId;
    } else {
      slot.surfaceMode = 'inherit';
      slot.mediaId = null;
    }
    mirrorSlot0ToMaterialOptions(layer);
    syncTextureParamsUI(layer);
    scheduleSpherePreviewRefresh();
    commitMaterialChange(layer, true);
  }

  // =========================================================================
  // 2B. 3D SLOT GRADIENT CANVAS GENERATOR & POPOVER CONTROLLER
  // =========================================================================
  const _slotGradCanvasCache = new Map();
  let _slotGradActiveStopIndex = 0;

  function ensureSlotGradient(slot, layer) {
    if (!slot) return null;
    if (!slot.gradient || typeof slot.gradient !== 'object') {
      const c1 = (slot.color || (layer && (layer.fillColor || layer.color)) || '#3D4CF5');
      slot.gradient = {
        type: 'linear',
        angle: 90,
        stops: [
          { pos: 0, color: c1 },
          { pos: 1, color: '#98CE7B' }
        ]
      };
    }
    if (!slot.gradient.type) slot.gradient.type = 'linear';
    if (typeof slot.gradient.angle !== 'number' || !Number.isFinite(slot.gradient.angle)) {
      slot.gradient.angle = 90;
    }
    if (!Array.isArray(slot.gradient.stops) || slot.gradient.stops.length < 2) {
      slot.gradient.stops = [
        { pos: 0, color: '#3D4CF5' },
        { pos: 1, color: '#98CE7B' }
      ];
    }
    return slot.gradient;
  }

  function getSlotGradientSignature(grad) {
    if (!grad || !Array.isArray(grad.stops)) return '';
    const stopsStr = grad.stops.map(s => `${Math.round((Number(s.pos) || 0) * 1000)}:${s.color || '#ffffff'}`).join(',');
    return `${grad.type || 'linear'}|${Math.round(Number(grad.angle) || 0)}|${stopsStr}`;
  }

  function getMaterialGradientCanvas(slot) {
    if (!slot) return null;
    const grad = ensureSlotGradient(slot, null);
    const sig = getSlotGradientSignature(grad);
    let cached = _slotGradCanvasCache.get(sig);
    if (cached) return cached;

    if (_slotGradCanvasCache.size >= 32) {
      const oldestKey = _slotGradCanvasCache.keys().next().value;
      _slotGradCanvasCache.delete(oldestKey);
    }

    const cv = document.createElement('canvas');
    cv.width = 256;
    cv.height = 256;
    const ctx = cv.getContext('2d');
    if (!ctx) return null;

    const sorted = grad.stops.slice().sort((a, b) => (Number(a.pos) || 0) - (Number(b.pos) || 0));
    const type = grad.type || 'linear';
    const angleDeg = Number(grad.angle) || 0;
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    let g = null;

    if (type === 'radial') {
      g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    } else if (type === 'sweep' && typeof ctx.createConicGradient === 'function') {
      g = ctx.createConicGradient(rad, 128, 128);
    } else {
      const dx = Math.cos(rad) * 128;
      const dy = Math.sin(rad) * 128;
      g = ctx.createLinearGradient(128 - dx, 128 - dy, 128 + dx, 128 + dy);
    }

    sorted.forEach(s => {
      const p = Math.max(0, Math.min(1, Number(s.pos) || 0));
      try { g.addColorStop(p, s.color || '#ffffff'); } catch (_) {}
    });

    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    cv._contentVersion = 1;
    _slotGradCanvasCache.set(sig, cv);
    return cv;
  }
  window.getMaterialGradientCanvas = getMaterialGradientCanvas;

  function renderSlotGradientPopoverUI(layer, slot) {
    if (!slot) return;
    const grad = ensureSlotGradient(slot, layer);
    const type = grad.type || 'linear';
    const angle = ((Math.round(Number(grad.angle) || 0) % 360) + 360) % 360;

    // 1. Type buttons
    const typesBar = document.getElementById('slot-grad-types-bar');
    if (typesBar) {
      typesBar.querySelectorAll('.fill-grad-type-btn').forEach(b => {
        const active = b.getAttribute('data-grad-type') === type;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
      });
    }

    // 2. Angle row visibility & sync
    const angleRow = document.getElementById('row-slot-grad-angle');
    if (angleRow) angleRow.style.display = (type === 'radial') ? 'none' : '';
    const angleValEl = document.getElementById('val-slot-grad-angle');
    if (angleValEl) angleValEl.textContent = `${angle}°`;
    const angleJog = document.getElementById('jog-slot-grad-angle');
    if (angleJog && typeof window.updateJogScrubberVisuals === 'function') {
      window.updateJogScrubberVisuals(angleJog, angle, 0, 360);
    }

    // 3. Track bar CSS preview
    const sorted = grad.stops.slice().sort((a, b) => (Number(a.pos) || 0) - (Number(b.pos) || 0));
    const trackBar = document.getElementById('slot-grad-track-bar');
    if (trackBar) {
      const cssStops = sorted.map(s => `${s.color || '#ffffff'} ${Math.round(Math.max(0, Math.min(1, Number(s.pos) || 0)) * 100)}%`).join(', ');
      trackBar.style.background = `linear-gradient(90deg, ${cssStops})`;
    }

    // 4. Stop handles
    const handlesWrap = document.getElementById('slot-grad-handles-container');
    if (!handlesWrap) return;
    handlesWrap.innerHTML = '';
    if (_slotGradActiveStopIndex >= grad.stops.length) _slotGradActiveStopIndex = 0;

    grad.stops.forEach((stop, idx) => {
      const handle = document.createElement('button');
      handle.type = 'button';
      handle.className = 'fill-grad-handle' + (idx === _slotGradActiveStopIndex ? ' is-active' : '');
      handle.style.left = `${Math.max(0, Math.min(100, (Number(stop.pos) || 0) * 100))}%`;
      handle.style.backgroundColor = stop.color || '#ffffff';
      handle.title = `${stop.color || '#ffffff'} (${Math.round((Number(stop.pos) || 0) * 100)}%)`;

      let startX = 0;
      let startPos = Number(stop.pos) || 0;
      let moved = false;
      let longPressTimer = null;
      let deleted = false;

      const onPointerDown = (ev) => {
        if (ev.button === 2) return;
        ev.stopPropagation();
        _slotGradActiveStopIndex = idx;
        startX = ev.clientX;
        startPos = Number(stop.pos) || 0;
        moved = false;
        deleted = false;

        handlesWrap.querySelectorAll('.fill-grad-handle').forEach((h, i) => {
          h.classList.toggle('is-active', i === idx);
        });

        longPressTimer = setTimeout(() => {
          if (!moved && grad.stops.length > 2) {
            deleted = true;
            grad.stops.splice(idx, 1);
            _slotGradActiveStopIndex = Math.max(0, idx - 1);
            renderSlotGradientPopoverUI(layer, slot);
            scheduleSpherePreviewRefresh();
            commitMaterialChange(layer, true);
          }
        }, 500);

        const trackRect = (trackBar || handlesWrap).getBoundingClientRect();
        const trackW = Math.max(20, trackRect.width);

        const onMove = (mev) => {
          const dx = mev.clientX - startX;
          if (Math.abs(dx) > 3) {
            moved = true;
            if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; }
          }
          if (!moved) return;
          const nextPos = Math.max(0, Math.min(1, startPos + dx / trackW));
          stop.pos = Math.round(nextPos * 1000) / 1000;
          handle.style.left = `${stop.pos * 100}%`;
          const sSorted = grad.stops.slice().sort((a, b) => (Number(a.pos) || 0) - (Number(b.pos) || 0));
          if (trackBar) {
            const cssS = sSorted.map(s => `${s.color || '#ffffff'} ${Math.round((Number(s.pos) || 0) * 100)}%`).join(', ');
            trackBar.style.background = `linear-gradient(90deg, ${cssS})`;
          }
          scheduleSpherePreviewRefresh();
          commitMaterialChange(layer, false);
        };

        const onUp = () => {
          if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; }
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
          if (deleted) return;
          if (moved) {
            commitMaterialChange(layer, true);
          } else if (window.FishColorPicker && typeof window.FishColorPicker.open === 'function') {
            const gradBtn = document.querySelector('#texture-surface-bar [data-surface-mode="gradient"]') || handle;
            window.FishColorPicker.open({
              anchor: gradBtn,
              color: stop.color || '#ffffff',
              onChange: (hex) => {
                if (!hex) return;
                stop.color = hex;
                scheduleSpherePreviewRefresh();
                commitMaterialChange(layer, false);
              },
              onCommit: (hex) => {
                if (!hex) return;
                stop.color = hex;
                scheduleSpherePreviewRefresh();
                commitMaterialChange(layer, true);
              }
            });
          }
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
      };

      handle.addEventListener('pointerdown', onPointerDown);
      handle.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (grad.stops.length > 2) {
          grad.stops.splice(idx, 1);
          _slotGradActiveStopIndex = Math.max(0, idx - 1);
          renderSlotGradientPopoverUI(layer, slot);
          scheduleSpherePreviewRefresh();
          commitMaterialChange(layer, true);
        }
      });

      handlesWrap.appendChild(handle);
    });
  }

  function openSlotGradientPopover(anchorEl) {
    const pop = document.getElementById('popover-slot-gradient');
    const layer = getSelectedLayer();
    if (!pop || !anchorEl || !layer) return;
    const slots = ensureLayerMaterialSlots(layer);
    const slot = slots[_activeSlotIndex] || slots[0];
    if (!slot) return;
    ensureSlotGradient(slot, layer);
    renderSlotGradientPopoverUI(layer, slot);
    if (window.Popover && typeof window.Popover.open === 'function') {
      window.Popover.open(anchorEl, pop);
    }
  }

  function initSlotGradientPopoverControls() {
    const pop = document.getElementById('popover-slot-gradient');
    if (!pop || pop._bound) return;
    pop._bound = true;

    const typesBar = document.getElementById('slot-grad-types-bar');
    if (typesBar) {
      typesBar.addEventListener('click', (e) => {
        const btn = e.target.closest('.fill-grad-type-btn');
        if (!btn) return;
        e.stopPropagation();
        const layer = getSelectedLayer();
        if (!layer) return;
        const slots = ensureLayerMaterialSlots(layer);
        const slot = slots[_activeSlotIndex] || slots[0];
        if (!slot) return;
        const grad = ensureSlotGradient(slot, layer);
        grad.type = btn.getAttribute('data-grad-type') || 'linear';
        slot.surfaceMode = 'gradient';
        renderSlotGradientPopoverUI(layer, slot);
        scheduleSpherePreviewRefresh();
        commitMaterialChange(layer, true);
      });
    }

    const trackBar = document.getElementById('slot-grad-track-bar');
    if (trackBar) {
      trackBar.addEventListener('click', (e) => {
        e.stopPropagation();
        const layer = getSelectedLayer();
        if (!layer) return;
        const slots = ensureLayerMaterialSlots(layer);
        const slot = slots[_activeSlotIndex] || slots[0];
        if (!slot) return;
        const grad = ensureSlotGradient(slot, layer);
        const rect = trackBar.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
        const pos = Math.round(ratio * 1000) / 1000;
        grad.stops.push({ pos, color: '#ffffff' });
        _slotGradActiveStopIndex = grad.stops.length - 1;
        renderSlotGradientPopoverUI(layer, slot);
        scheduleSpherePreviewRefresh();
        commitMaterialChange(layer, true);
      });
    }

    const angleJog = document.getElementById('jog-slot-grad-angle');
    if (angleJog) {
      const applyAngle = (val, persist) => {
        const layer = getSelectedLayer();
        if (!layer) return;
        const slots = ensureLayerMaterialSlots(layer);
        const slot = slots[_activeSlotIndex] || slots[0];
        if (!slot) return;
        const grad = ensureSlotGradient(slot, layer);
        const next = Math.max(0, Math.min(360, Math.round(val)));
        grad.angle = next;
        const valEl = document.getElementById('val-slot-grad-angle');
        if (valEl) valEl.textContent = `${next}°`;
        if (typeof window.updateJogScrubberVisuals === 'function') {
          window.updateJogScrubberVisuals(angleJog, next, 0, 360);
        }
        scheduleSpherePreviewRefresh();
        commitMaterialChange(layer, persist);
      };

      angleJog.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const layer = getSelectedLayer();
        if (!layer) return;
        const slots = ensureLayerMaterialSlots(layer);
        const slot = slots[_activeSlotIndex] || slots[0];
        if (!slot) return;
        const grad = ensureSlotGradient(slot, layer);
        const startX = e.clientX;
        const startVal = Number(grad.angle) || 0;
        let moved = false;

        const onMove = (mev) => {
          const dx = mev.clientX - startX;
          if (Math.abs(dx) > 2) moved = true;
          if (!moved) return;
          applyAngle(startVal - dx * 0.75, false);
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
          if (moved) {
            applyAngle(grad.angle, true);
          } else if (typeof window.openValueInputPopover === 'function') {
            window.openValueInputPopover(angleJog, {
              label: 'Gradient Angle',
              value: Math.round(grad.angle || 0),
              min: 0,
              max: 360,
              step: 1,
              suffix: '°',
              onApply: (v) => applyAngle(v, true)
            });
          }
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
      });
    }
  }

  // =========================================================================
  // 3. LIVE SHADED 3D MATERIAL SPHERE PREVIEW RENDERER (Zero-GC LUT)
  // =========================================================================
  function getSphereLut(size) {
    let lut = _sphereLutCache.get(size);
    if (lut) return lut;
    const count = size * size;
    const nxArr = new Float32Array(count);
    const nyArr = new Float32Array(count);
    const nzArr = new Float32Array(count);
    const uArr = new Float32Array(count);
    const vArr = new Float32Array(count);
    const alphaArr = new Uint8Array(count);

    const half = size * 0.5;
    const radius = half - 1.5;
    for (let y = 0; y < size; y++) {
      const dy = (y + 0.5 - half) / radius;
      for (let x = 0; x < size; x++) {
        const dx = (x + 0.5 - half) / radius;
        const r2 = dx * dx + dy * dy;
        const idx = y * size + x;
        if (r2 <= 1.0) {
          const nz = Math.sqrt(Math.max(0, 1.0 - r2));
          nxArr[idx] = dx;
          nyArr[idx] = dy;
          nzArr[idx] = nz;
          uArr[idx] = Math.atan2(dx, nz) / (Math.PI * 2) + 0.5;
          vArr[idx] = Math.acos(Math.max(-1, Math.min(1, -dy))) / Math.PI;
          const edge = (1.0 - Math.sqrt(r2)) * radius;
          alphaArr[idx] = edge >= 1.0 ? 255 : Math.max(0, Math.min(255, Math.round(edge * 255)));
        } else {
          alphaArr[idx] = 0;
        }
      }
    }
    lut = { size, nxArr, nyArr, nzArr, uArr, vArr, alphaArr };
    _sphereLutCache.set(size, lut);
    return lut;
  }

  function renderMaterialSpherePreview(canvas, slot, layer) {
    if (!canvas || typeof canvas.getContext !== 'function' || !slot) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const size = canvas.width || 44;
    const lut = getSphereLut(size);
    const imgData = ctx.createImageData(size, size);
    const out = imgData.data;

    let baseRgb = hexToRgb((layer && ((layer.textProps && layer.textProps.fillColor) || layer.fillColor || layer.color)) || '#98ce7b');
    let texPixels = null;
    if (slot.surfaceMode === 'none') {
      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size * 0.44, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.stroke();
      ctx.restore();
      return;
    } else if (slot.surfaceMode === 'solid' && slot.color) {
      baseRgb = hexToRgb(slot.color);
    } else if (slot.surfaceMode === 'gradient') {
      const gCv = getMaterialGradientCanvas(slot);
      if (gCv) texPixels = sampleImagePixels(gCv, 32, 32);
    } else if (slot.surfaceMode === 'media' && slot.mediaId) {
      const mImg = getMaterialMediaImage(slot.mediaId);
      if (mImg) texPixels = sampleImagePixels(mImg, 32, 32);
    } else if ((!slot.surfaceMode || slot.surfaceMode === 'inherit') && layer) {
      const isLayerMedia = (layer.fillType === 'media') || (!layer.fillType && (layer.type === 'image' || layer.type === 'video'));
      if (isLayerMedia) {
        let srcEl = null;
        if (window.layerMediaCache) {
          const entry = window.layerMediaCache.get(layer.id) || (layer.mediaId ? window.layerMediaCache.get(layer.mediaId) : null) || (layer.fillMediaId ? window.layerMediaCache.get(layer.fillMediaId) : null);
          if (entry && entry.el && entry.el.tagName === 'IMG') srcEl = entry.el;
        }
        if (!srcEl && (layer.fillMediaId || layer.mediaId)) {
          srcEl = getMaterialMediaImage(layer.fillMediaId || layer.mediaId);
        }
        if (srcEl) texPixels = sampleImagePixels(srcEl, 32, 32);
      }
    }

    const bR = baseRgb.r / 255;
    const bG = baseRgb.g / 255;
    const bB = baseRgb.b / 255;
    const diffCoeff = (typeof slot.diffuse === 'number' ? slot.diffuse : 100) / 100;
    const specCoeff = (typeof slot.specular === 'number' ? slot.specular : 50) / 100;
    const rough = Math.max(0.02, Math.min(1.0, (typeof slot.roughness === 'number' ? slot.roughness : 50) / 100));
    const glossy = Math.max(0, Math.min(1, (typeof slot.glossy === 'number' ? slot.glossy : 0) / 100));
    const metallic = Math.max(0, Math.min(1, (typeof slot.metallic === 'number' ? slot.metallic : 0) / 100));
    const envRefl = Math.max(0, Math.min(1, (typeof slot.envReflection === 'number' ? slot.envReflection : 100) / 100));
    const acceptsLights = slot.acceptsLights !== false;

    const effRough = Math.max(0.02, rough * (1.0 - glossy * 0.55));
    const shininess = 4.0 + (256.0 - 4.0) * (1.0 - effRough);
    const specBoost = specCoeff + glossy * 0.85;

    // Preview studio key light from top-front-left
    const lx = -0.45, ly = -0.58, lz = 0.68;
    // Half vector for view (0, 0, 1)
    let hx = lx, hy = ly, hz = lz + 1.0;
    const hLen = Math.sqrt(hx * hx + hy * hy + hz * hz) || 1;
    hx /= hLen; hy /= hLen; hz /= hLen;

    const envPx = _activeEnvPixels;
    const hasEnv = Boolean(envPx && (glossy > 0.005 || metallic > 0.005) && envRefl > 0.005);
    const total = size * size;

    for (let i = 0; i < total; i++) {
      const a = lut.alphaArr[i];
      if (a === 0) continue;

      const nx = lut.nxArr[i];
      const ny = lut.nyArr[i];
      const nz = lut.nzArr[i];

      let cr = bR, cg = bG, cb = bB;
      if (texPixels) {
        const tx = Math.min(texPixels.w - 1, Math.max(0, Math.floor(lut.uArr[i] * texPixels.w)));
        const ty = Math.min(texPixels.h - 1, Math.max(0, Math.floor(lut.vArr[i] * texPixels.h)));
        const ti = (ty * texPixels.w + tx) * 4;
        cr = texPixels.data[ti] / 255;
        cg = texPixels.data[ti + 1] / 255;
        cb = texPixels.data[ti + 2] / 255;
      }

      let r = cr, g = cg, b = cb;
      if (acceptsLights) {
        const nDotL = Math.max(0, nx * lx + ny * ly + nz * lz);
        const shade = (0.28 + 0.82 * nDotL) * diffCoeff * (1.0 - metallic * 0.82);
        const nDotH = Math.max(0, nx * hx + ny * hy + nz * hz);
        const spec = Math.pow(nDotH, shininess) * specBoost;
        const sR = 1.0 * (1.0 - metallic) + cr * metallic;
        const sG = 1.0 * (1.0 - metallic) + cg * metallic;
        const sB = 1.0 * (1.0 - metallic) + cb * metallic;
        r = cr * shade + spec * sR;
        g = cg * shade + spec * sG;
        b = cb * shade + spec * sB;
      }

      if (hasEnv) {
        // Reflect V=(0,0,1) around N -> R = 2*nz*N - V
        const rx = 2.0 * nz * nx;
        const ry = 2.0 * nz * ny;
        const rz = 2.0 * nz * nz - 1.0;
        let eu = Math.atan2(rx, -rz) / (Math.PI * 2) + 0.5;
        if (eu < 0) eu += 1;
        if (eu >= 1) eu -= 1;
        const ev = Math.acos(Math.max(-1, Math.min(1, -ry))) / Math.PI;
        const ex = Math.min(envPx.w - 1, Math.max(0, Math.floor(eu * envPx.w)));
        const ey = Math.min(envPx.h - 1, Math.max(0, Math.floor(ev * envPx.h)));
        const ei = (ey * envPx.w + ex) * 4;
        const er = envPx.data[ei] / 255;
        const eg = envPx.data[ei + 1] / 255;
        const eb = envPx.data[ei + 2] / 255;

        const fresnel = 0.04 + 0.96 * Math.pow(1.0 - Math.max(0, nz), 5.0);
        const coatAmt = Math.min(0.92, (fresnel * (1.0 - glossy * 0.55) + glossy * 0.55) * glossy * envRefl * 0.85);
        const mFac = metallic * envRefl;
        const mTintR = cr * (1.0 - fresnel * 0.35) + fresnel * 0.35;
        const mTintG = cg * (1.0 - fresnel * 0.35) + fresnel * 0.35;
        const mTintB = cb * (1.0 - fresnel * 0.35) + fresnel * 0.35;

        r = r * (1.0 - coatAmt) + er * coatAmt + er * mTintR * mFac;
        g = g * (1.0 - coatAmt) + eg * coatAmt + eg * mTintG * mFac;
        b = b * (1.0 - coatAmt) + eb * coatAmt + eb * mTintB * mFac;
      }

      const oi = i * 4;
      out[oi] = Math.max(0, Math.min(255, Math.round(r * 255)));
      out[oi + 1] = Math.max(0, Math.min(255, Math.round(g * 255)));
      out[oi + 2] = Math.max(0, Math.min(255, Math.round(b * 255)));
      out[oi + 3] = a;
    }

    ctx.putImageData(imgData, 0, 0);
  }

  function scheduleSpherePreviewRefresh() {
    if (_spherePreviewRaf) return;
    _spherePreviewRaf = requestAnimationFrame(() => {
      _spherePreviewRaf = null;
      const layer = getSelectedLayer();
      if (!layer) return;
      const slots = ensureLayerMaterialSlots(layer);
      const grid = document.getElementById('texture-sphere-pool-grid');
      if (grid) {
        const canvases = grid.querySelectorAll('.texture-sphere-canvas');
        canvases.forEach((cv, idx) => {
          if (slots[idx]) renderMaterialSpherePreview(cv, slots[idx], layer);
        });
      }
      const miniCv = document.getElementById('texture-param-slot-canvas');
      const curSlot = slots[_activeSlotIndex] || slots[0];
      if (miniCv && curSlot) {
        renderMaterialSpherePreview(miniCv, curSlot, layer);
      }
    });
  }

  // =========================================================================
  // 4. 3-COLUMN TEXTURE DRAWER UI SYNC & INTERACTION
  // =========================================================================
  let _activeImgBevelIdx = 0;

  function ensureImgBevelList(layer) {
    if (!layer.textProps) layer.textProps = {};
    const tp = layer.textProps;
    if (!Number.isFinite(Number(tp.extrudeDepth))) tp.extrudeDepth = 30;
    if (!Number.isFinite(Number(tp.bevelSize))) tp.bevelSize = 4;
    if (!tp.bevelProfile) tp.bevelProfile = 'round';
    const count = Math.max(1, Math.min(5, Math.round(Number(tp.bevelCopies) || 1)));
    tp.bevelCopies = count;
    if (!Array.isArray(tp.bevels)) tp.bevels = [];
    for (let i = 0; i < count; i++) {
      if (window.Fish3DText && typeof window.Fish3DText.sanitizeBevelCopy === 'function') {
        tp.bevels[i] = window.Fish3DText.sanitizeBevelCopy(tp.bevels[i], i, tp);
      } else if (!tp.bevels[i]) {
        tp.bevels[i] = { extrude: i === 0 ? 30 : 20, bevelSize: 4, expand: i * 3.5, zOffset: -i * 8, outline: false, outlineWidth: 3, segments: 3, profile: 'round', side: 'both' };
      }
    }
    if (_activeImgBevelIdx >= count) _activeImgBevelIdx = count - 1;
    if (_activeImgBevelIdx < 0) _activeImgBevelIdx = 0;
    return { count, bevels: tp.bevels, cur: tp.bevels[_activeImgBevelIdx] };
  }

  function syncImageExtrudePaneUI(layer) {
    const ps = _getActive3DCompState();
    const isAdv = Boolean(ps && ps.threeDEngine === 'advance');
    const isImg3D = Boolean(layer && layer.type === 'image' && layer.is3D && isAdv);
    const sec = document.getElementById('shape-section-img3d-extrude');
    if (sec) {
      sec.style.display = isImg3D ? 'flex' : 'none';
    }
    if (!isImg3D) return;
    const { count, cur } = ensureImgBevelList(layer);
    const isExtrudeOn = Boolean(layer.image3DExtrude);
    const depthVal = Math.max(1, Math.min(200, Number.isFinite(Number(cur.extrude)) ? Number(cur.extrude) : 30));
    const bevelVal = Math.max(0, Math.min(30, Number.isFinite(Number(cur.bevelSize)) ? Number(cur.bevelSize) : 4));
    const expandVal = Math.max(0, Math.min(30, Number.isFinite(Number(cur.expand)) ? Number(cur.expand) : 0));
    const zOffVal = Math.max(-100, Math.min(100, Number.isFinite(Number(cur.zOffset)) ? Number(cur.zOffset) : 0));
    const profVal = cur.profile || 'round';
    const isPngTexOn = layer.image3DFrontTexture !== false;

    const setSwitch = (id, activeVal) => {
      const sw = document.getElementById(id);
      if (!sw) return;
      sw.querySelectorAll('.segmented-switch-item').forEach((b) => {
        const match = b.dataset.val === String(activeVal);
        b.classList.toggle('is-active', match);
        b.classList.toggle('is-selected', match);
        b.setAttribute('aria-selected', match ? 'true' : 'false');
      });
    };
    setSwitch('switch-img3d-extrude', isExtrudeOn ? 'on' : 'off');
    setSwitch('switch-img3d-copies', String(count));
    setSwitch('switch-img3d-active-copy', String(_activeImgBevelIdx));
    setSwitch('switch-img3d-profile', profVal);
    setSwitch('switch-img3d-front-tex', isPngTexOn ? 'on' : 'off');

    const rowActiveCopy = document.getElementById('row-img3d-active-copy');
    if (rowActiveCopy) {
      rowActiveCopy.style.display = count > 1 ? '' : 'none';
      rowActiveCopy.querySelectorAll('.segmented-switch-item').forEach((b) => {
        const idx = Number(b.dataset.val);
        b.style.display = idx < count ? '' : 'none';
      });
    }

    const updateJog = (jogId, valId, val, min, max, label) => {
      const jog = document.getElementById(jogId);
      const vEl = document.getElementById(valId);
      if (vEl) vEl.textContent = label;
      if (jog && typeof window.updateJogScrubberVisuals === 'function') {
        window.updateJogScrubberVisuals(jog, val, min, max);
      }
    };
    updateJog('jog-img3d-depth', 'val-img3d-depth', depthVal, 1, 200, `${Math.round(depthVal)}px`);
    updateJog('jog-img3d-bevel', 'val-img3d-bevel', bevelVal, 0, 30, `${Number(bevelVal.toFixed(1))}px`);
    updateJog('jog-img3d-expand', 'val-img3d-expand', expandVal, 0, 30, `${Number(expandVal.toFixed(1))}px`);
    updateJog('jog-img3d-zoffset', 'val-img3d-zoffset', zOffVal, -100, 100, `${Math.round(zOffVal)}px`);

    const ddSide = document.getElementById('dropdown-img3d-side-mode');
    const colSide = document.getElementById('input-img3d-side-color');
    const sMode = layer.image3DSideMode || 'stretch';
    const sideLabels = { stretch: 'Stretch', white: 'White', custom: 'Custom Color' };
    if (ddSide) {
      ddSide.dataset.value = sMode;
      const lbl = ddSide.querySelector('.custom-dropdown-label');
      if (lbl) lbl.textContent = sideLabels[sMode] || 'Stretch';
      ddSide.querySelectorAll('.custom-dropdown-item').forEach((it) => {
        it.classList.toggle('is-selected', it.dataset.val === sMode);
      });
    }
    if (colSide) {
      colSide.value = layer.image3DSideColor || '#ffffff';
      colSide.style.display = sMode === 'custom' ? 'inline-block' : 'none';
    }

    ['row-img3d-copies', 'row-img3d-active-copy', 'row-img3d-depth', 'row-img3d-bevel', 'row-img3d-expand', 'row-img3d-zoffset', 'row-img3d-profile', 'row-img3d-side-color', 'row-img3d-front-tex'].forEach((rid) => {
      const row = document.getElementById(rid);
      if (row) {
        row.style.opacity = isExtrudeOn ? '1' : '0.45';
        row.style.pointerEvents = isExtrudeOn ? '' : 'none';
      }
    });
  }

  function commitImageExtrudeChange(layer, persist) {
    if (!layer) return;
    const { bevels } = ensureImgBevelList(layer);
    if (bevels[0]) {
      layer.textProps.extrudeDepth = bevels[0].extrude;
      layer.textProps.bevelSize = bevels[0].bevelSize;
      layer.textProps.bevelProfile = bevels[0].profile;
    }
    if (window.Fish3DText && typeof window.Fish3DText.invalidateLayerMesh === 'function') {
      window.Fish3DText.invalidateLayerMesh(layer);
    }
    if (typeof window.invalidateEffectivePropsCache === 'function') {
      window.invalidateEffectivePropsCache();
    }
    if (typeof window.invalidatePreviewCacheForLayer === 'function') {
      window.invalidatePreviewCacheForLayer(layer);
    }
    if (persist && typeof window.saveCurrentProjectLayers === 'function') {
      window.saveCurrentProjectLayers();
    }
    if (typeof window.redrawComposition === 'function') {
      window.redrawComposition();
    }
  }

  window.syncImageExtrudePaneUI = syncImageExtrudePaneUI;

  function switchTexture3DTab(tabName) {
    _activeTexTab = (tabName === 'params') ? 'params' : 'spheres';
    const paneSpheres = document.getElementById('pane-texture-spheres');
    const paneParams = document.getElementById('pane-texture-params');
    const btnSpheres = document.getElementById('btn-texture-tab-spheres');
    const btnParams = document.getElementById('btn-texture-tab-params');

    if (paneSpheres) paneSpheres.classList.toggle('is-active', _activeTexTab === 'spheres');
    if (paneParams) paneParams.classList.toggle('is-active', _activeTexTab === 'params');
    if (btnSpheres) btnSpheres.classList.toggle('is-active', _activeTexTab === 'spheres');
    if (btnParams) btnParams.classList.toggle('is-active', _activeTexTab === 'params');

    const layer = getSelectedLayer();
    if (layer) {
      if (_activeTexTab === 'params') {
        syncTextureParamsUI(layer);
      } else {
        renderTextureSpherePool(layer);
      }
    }
  }
  window.switchTexture3DTab = switchTexture3DTab;

  function renderTextureSpherePool(layer) {
    const grid = document.getElementById('texture-sphere-pool-grid');
    const titleEl = document.getElementById('texture-sphere-pool-title');
    const splitBtn = document.getElementById('btn-texture-toggle-slots');
    if (!grid || !layer) return;

    const slots = ensureLayerMaterialSlots(layer);
    if (_activeSlotIndex >= slots.length) _activeSlotIndex = 0;

    const shapeKey = getShapeKey(layer);
    const templates = SHAPE_FACE_TEMPLATES[shapeKey] || null;
    if (splitBtn) {
      if (shapeKey === '3d_text') {
        splitBtn.classList.remove('is-hidden');
        const bCount = getTextBevelCopyCount(layer);
        const isSplit = isTextSlotsInSplitFaceMode(slots, bCount);
        splitBtn.classList.toggle('is-active', isSplit);
        splitBtn.textContent = isSplit ? (bCount > 1 ? 'Per-Bevel' : 'Unified') : 'Split Faces';
      } else if (templates && templates.length > 1) {
        splitBtn.classList.remove('is-hidden');
        const isSplit = slots.length > 1;
        splitBtn.classList.toggle('is-active', isSplit);
        splitBtn.textContent = isSplit ? 'Unified' : 'Split Faces';
      } else {
        splitBtn.classList.add('is-hidden');
      }
    }
    if (titleEl) {
      titleEl.textContent = slots.length > 1 ? `Textures (${slots.length})` : 'Textures';
    }
    syncImageExtrudePaneUI(layer);

    grid.innerHTML = '';
    slots.forEach((slot, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'texture-sphere-item' + (idx === _activeSlotIndex ? ' is-selected' : '');
      btn.setAttribute('role', 'option');
      btn.setAttribute('aria-selected', idx === _activeSlotIndex ? 'true' : 'false');
      btn.title = `${slot.name} — Click to edit parameters`;

      const cv = document.createElement('canvas');
      cv.className = 'texture-sphere-canvas';
      cv.width = 44;
      cv.height = 44;
      renderMaterialSpherePreview(cv, slot, layer);

      const lbl = document.createElement('span');
      lbl.className = 'texture-sphere-label';
      lbl.textContent = slot.name || `Slot ${idx + 1}`;

      btn.appendChild(cv);
      btn.appendChild(lbl);

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        _activeSlotIndex = idx;
        syncTextureParamsUI(layer);
        switchTexture3DTab('params');
      });

      grid.appendChild(btn);
    });
  }

  function syncTextureParamsUI(layer) {
    if (!layer) return;
    const slots = ensureLayerMaterialSlots(layer);
    if (_activeSlotIndex >= slots.length) _activeSlotIndex = 0;
    const slot = slots[_activeSlotIndex] || slots[0];
    if (!slot) return;

    const nameEl = document.getElementById('texture-param-slot-name');
    if (nameEl) nameEl.textContent = slot.name || 'Surface';

    const miniCv = document.getElementById('texture-param-slot-canvas');
    if (miniCv) renderMaterialSpherePreview(miniCv, slot, layer);

    const surfaceBar = document.getElementById('texture-surface-bar');
    if (surfaceBar) {
      let activeTab = slot.surfaceMode || 'inherit';
      if (activeTab === 'inherit') {
        const ft = layer.fillType;
        if (ft === 'none') activeTab = 'none';
        else if (ft === 'gradient') activeTab = 'gradient';
        else if (ft === 'media') activeTab = 'media';
        else if (ft === 'color') activeTab = 'solid';
        else if (layer.type === 'image' || layer.type === 'video' || layer.type === 'precomp') activeTab = 'media';
        else activeTab = 'solid';
      }
      surfaceBar.querySelectorAll('.texture-surface-btn').forEach(b => {
        const active = b.getAttribute('data-surface-mode') === activeTab;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
      });
    }

    const acceptsLights = slot.acceptsLights !== false;
    const switchEl = document.getElementById('switch-material-accepts-lights');
    if (switchEl) {
      switchEl.querySelectorAll('.segmented-switch-item').forEach(b => {
        const isTarget = (b.getAttribute('data-val') === 'on' && acceptsLights) ||
          (b.getAttribute('data-val') === 'off' && !acceptsLights);
        b.classList.toggle('is-active', isTarget);
        b.classList.toggle('is-selected', isTarget);
        b.setAttribute('aria-selected', isTarget ? 'true' : 'false');
      });
    }

    const syncScrubber = (jogId, valId, val) => {
      const v = Math.round(val);
      const valEl = document.getElementById(valId);
      if (valEl) valEl.textContent = `${v}%`;
      const jogEl = document.getElementById(jogId);
      if (jogEl && typeof window.updateJogScrubberVisuals === 'function') {
        window.updateJogScrubberVisuals(jogEl, v, 0, 100);
      }
    };

    syncScrubber('jog-material-glossy', 'val-material-glossy', typeof slot.glossy === 'number' ? slot.glossy : 0);
    syncScrubber('jog-material-metallic', 'val-material-metallic', typeof slot.metallic === 'number' ? slot.metallic : 0);
    syncScrubber('jog-material-roughness', 'val-material-roughness', typeof slot.roughness === 'number' ? slot.roughness : 50);
    syncScrubber('jog-material-diffuse', 'val-material-diffuse', typeof slot.diffuse === 'number' ? slot.diffuse : 100);
    syncScrubber('jog-material-specular', 'val-material-specular', typeof slot.specular === 'number' ? slot.specular : 50);
    syncScrubber('jog-material-env-reflection', 'val-material-env-reflection', typeof slot.envReflection === 'number' ? slot.envReflection : 100);
  }

  function syncTexture3DUI(layer) {
    if (!layer) return;
    ensureLayerMaterialSlots(layer);
    renderTextureSpherePool(layer);
    syncTextureParamsUI(layer);
  }
  window.syncTexture3DUI = syncTexture3DUI;
  window.syncEdit3DUI = syncTexture3DUI;

  function commitMaterialChange(layer, persist) {
    if (!layer) return;
    mirrorSlot0ToMaterialOptions(layer);
    if (typeof window.invalidateEffectivePropsCache === 'function') {
      window.invalidateEffectivePropsCache();
    }
    if (persist) {
      if (typeof window.invalidatePreviewCacheForLayer === 'function') {
        window.invalidatePreviewCacheForLayer(layer);
      }
      if (typeof window.saveCurrentProjectLayers === 'function') {
        window.saveCurrentProjectLayers();
      }
    }
    if (typeof window.redrawComposition === 'function') {
      window.redrawComposition();
    }
  }

  // =========================================================================
  // 5. EVENT BINDINGS
  // =========================================================================
  function init3DMaterialsController() {
    // 1. Project Settings -> Environment Picker Button
    const envBtn = document.getElementById('btn-settings-environment-picker');
    if (envBtn && !envBtn._bound) {
      envBtn._bound = true;
      envBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openEnvironmentPickerPopover(envBtn, 'env');
      });
    }

    // 2. Direct Image Upload inside Environment / Slot Texture Popover
    const envFileInput = document.getElementById('env-media-file-input');
    if (envFileInput && !envFileInput._bound) {
      envFileInput._bound = true;
      envFileInput.addEventListener('change', async (e) => {
        const files = e.target.files;
        if (!files || files.length === 0) return;
        const file = files[0];
        const ps = window.currentProjectState;
        const projectId = ps ? ps.id : '';
        if (!projectId || !window.FishDatabase) return;

        try {
          const dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });

          const mediaItem = {
            id: 'med_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
            projectId: projectId,
            name: file.name,
            type: 'image',
            dataUrl: dataUrl,
            thumbUrl: dataUrl,
            duration: null,
            width: null,
            height: null,
            createdAt: Date.now()
          };

          await window.FishDatabase.saveMedia(mediaItem);
          if (window._activeMediaMap) {
            window._activeMediaMap.set(mediaItem.id, mediaItem);
          }
          if (typeof window.refreshProjectMediaGrid === 'function') {
            window.refreshProjectMediaGrid();
          }
          if (typeof window.renderFillMediaPool === 'function') {
            window.renderFillMediaPool();
          }

          decodeAndCacheMediaImage(mediaItem.id, dataUrl, () => {
            if (_popoverMode === 'slot') {
              if (typeof window.redrawComposition === 'function') window.redrawComposition();
              scheduleSpherePreviewRefresh();
            }
          });

          if (_popoverMode === 'env') {
            syncEnvironmentPickerTrigger(mediaItem.id, mediaItem.name, dataUrl);
            persistEnvironmentChoiceImmediately(mediaItem.id, mediaItem.name);
          } else {
            applySlotMediaSelection(mediaItem.id);
          }
          await renderEnvironmentMediaPool();
          closeEnvironmentPopover();
        } catch (err) {
          console.error('Failed to upload environment/texture image:', err);
        }
        envFileInput.value = '';
      });
    }

    // 3. Open 3-Column Texture Drawer from #btn-layer-texture
    const btnTexture = document.getElementById('btn-layer-texture');
    if (btnTexture && !btnTexture._bound) {
      btnTexture._bound = true;
      btnTexture.addEventListener('click', (e) => {
        e.stopPropagation();
        const layer = getSelectedLayer();
        if (!layer) return;
        _activeSlotIndex = 0;
        syncTexture3DUI(layer);
        switchTexture3DTab('spheres');
        if (typeof window.switchLayerDrawerSubview === 'function') {
          window.switchLayerDrawerSubview('texture');
        }
      });
    }

    // 4. Left Back Button -> Main Layer Actions
    const btnBack = document.getElementById('btn-texture-back');
    if (btnBack && !btnBack._bound) {
      btnBack._bound = true;
      btnBack.addEventListener('click', (e) => {
        e.stopPropagation();
        if (typeof window.switchLayerDrawerSubview === 'function') {
          window.switchLayerDrawerSubview('main');
        }
      });
    }

    // 5. Right 2-Button Rail (Sphere Pool <-> Parameter Settings)
    const btnTabSpheres = document.getElementById('btn-texture-tab-spheres');
    const btnTabParams = document.getElementById('btn-texture-tab-params');
    if (btnTabSpheres && !btnTabSpheres._bound) {
      btnTabSpheres._bound = true;
      btnTabSpheres.addEventListener('click', (e) => {
        e.stopPropagation();
        switchTexture3DTab('spheres');
      });
    }
    if (btnTabParams && !btnTabParams._bound) {
      btnTabParams._bound = true;
      btnTabParams.addEventListener('click', (e) => {
        e.stopPropagation();
        switchTexture3DTab('params');
      });
    }
    const btnTabExtrude = document.getElementById('btn-texture-tab-extrude');
    if (btnTabExtrude && !btnTabExtrude._bound) {
      btnTabExtrude._bound = true;
      btnTabExtrude.addEventListener('click', (e) => {
        e.stopPropagation();
        switchTexture3DTab('extrude');
      });
    }

    // Bind Pane 3: PNG 3D Extrude & Bevel native controls
    const bindSeg = (id, onVal) => {
      const el = document.getElementById(id);
      if (!el || el._bound) return;
      el._bound = true;
      el.addEventListener('click', (e) => {
        const btn = e.target.closest('.segmented-switch-item');
        if (!btn) return;
        e.stopPropagation();
        const layer = getSelectedLayer();
        if (!layer || layer.type !== 'image') return;
        onVal(layer, btn.dataset.val);
        syncImageExtrudePaneUI(layer);
        commitImageExtrudeChange(layer);
      });
    };
    bindSeg('switch-img3d-extrude', (layer, v) => {
      layer.image3DExtrude = (v === 'on');
      commitImageExtrudeChange(layer, true);
    });
    bindSeg('switch-img3d-copies', (layer, v) => {
      if (!layer.textProps) layer.textProps = {};
      layer.textProps.bevelCopies = Math.max(1, Math.min(5, Number(v) || 1));
      ensureImgBevelList(layer);
      const slots = ensureLayerMaterialSlots(layer);
      const isSplit = isTextSlotsInSplitFaceMode(slots, layer.textProps.bevelCopies);
      syncTextBevelMaterialSlots(layer, isSplit);
      commitImageExtrudeChange(layer, true);
    });
    bindSeg('switch-img3d-active-copy', (layer, v) => {
      _activeImgBevelIdx = Math.max(0, Math.min(4, Number(v) || 0));
    });
    bindSeg('switch-img3d-profile', (layer, v) => {
      const { cur } = ensureImgBevelList(layer);
      cur.profile = v || 'round';
      commitImageExtrudeChange(layer, true);
    });
    bindSeg('switch-img3d-front-tex', (layer, v) => {
      layer.image3DFrontTexture = (v === 'on');
      commitImageExtrudeChange(layer, true);
    });

    const ddSideEl = document.getElementById('dropdown-img3d-side-mode');
    if (ddSideEl && !ddSideEl._bound) {
      ddSideEl._bound = true;
      ddSideEl.querySelectorAll('.custom-dropdown-item').forEach((item) => {
        item.addEventListener('click', (e) => {
          e.preventDefault();
          const layer = getSelectedLayer();
          if (!layer || layer.type !== 'image') return;
          layer.image3DSideMode = item.dataset.val || 'stretch';
          syncImageExtrudePaneUI(layer);
          commitImageExtrudeChange(layer, true);
        });
      });
    }
    const colSideEl = document.getElementById('input-img3d-side-color');
    if (colSideEl && !colSideEl._bound) {
      colSideEl._bound = true;
      colSideEl.addEventListener('input', () => {
        const layer = getSelectedLayer();
        if (!layer || layer.type !== 'image') return;
        layer.image3DSideColor = colSideEl.value;
        commitImageExtrudeChange(layer, false);
      });
      colSideEl.addEventListener('change', () => {
        const layer = getSelectedLayer();
        if (!layer || layer.type !== 'image') return;
        layer.image3DSideColor = colSideEl.value;
        commitImageExtrudeChange(layer, true);
      });
    }

    const bindImgJog = (jogId, valId, labelTitle, min, max, step, sens, getVal, setVal) => {
      const jog = document.getElementById(jogId);
      if (jog && !jog._bound) {
        jog._bound = true;
        let dragging = false;
        let startX = 0;
        let startVal = 0;
        jog.addEventListener('pointerdown', (e) => {
          if (e.target && e.target.id === valId) return;
          const layer = getSelectedLayer();
          if (!layer || layer.type !== 'image' || !layer.image3DExtrude) return;
          e.preventDefault();
          dragging = true;
          startX = e.clientX;
          startVal = getVal(layer);
          jog.setPointerCapture(e.pointerId);
        });
        jog.addEventListener('pointermove', (e) => {
          if (!dragging) return;
          const layer = getSelectedLayer();
          if (!layer || layer.type !== 'image') return;
          const dx = e.clientX - startX;
          let next = startVal - dx * sens;
          next = Math.max(min, Math.min(max, Math.round(next / step) * step));
          setVal(layer, next);
          syncImageExtrudePaneUI(layer);
          commitImageExtrudeChange(layer, false);
        });
        const endDrag = () => {
          if (!dragging) return;
          dragging = false;
          const layer = getSelectedLayer();
          if (layer && layer.type === 'image') commitImageExtrudeChange(layer, true);
        };
        jog.addEventListener('pointerup', endDrag);
        jog.addEventListener('pointercancel', endDrag);
      }

      const vEl = document.getElementById(valId);
      if (vEl && !vEl._bound) {
        vEl._bound = true;
        vEl.addEventListener('click', (e) => {
          e.stopPropagation();
          const layer = getSelectedLayer();
          if (!layer || layer.type !== 'image' || !layer.image3DExtrude) return;
          if (typeof window.openValueInputPopover === 'function') {
            window.openValueInputPopover(vEl, {
              initialValue: getVal(layer),
              min,
              max,
              step,
              unit: 'px',
              title: labelTitle,
              onApply: (newVal) => {
                const clamped = Math.max(min, Math.min(max, Number(newVal) || min));
                setVal(layer, clamped);
                syncImageExtrudePaneUI(layer);
                commitImageExtrudeChange(layer, true);
              }
            });
          }
        });
      }
    };
    bindImgJog('jog-img3d-depth', 'val-img3d-depth', 'Extrude Depth', 1, 200, 1, 0.5,
      (l) => ensureImgBevelList(l).cur.extrude,
      (l, v) => { ensureImgBevelList(l).cur.extrude = v; }
    );
    bindImgJog('jog-img3d-bevel', 'val-img3d-bevel', 'Bevel Size', 0, 30, 0.5, 0.12,
      (l) => ensureImgBevelList(l).cur.bevelSize,
      (l, v) => { ensureImgBevelList(l).cur.bevelSize = v; }
    );
    bindImgJog('jog-img3d-expand', 'val-img3d-expand', 'Expand', 0, 30, 0.5, 0.12,
      (l) => ensureImgBevelList(l).cur.expand,
      (l, v) => { ensureImgBevelList(l).cur.expand = v; }
    );
    bindImgJog('jog-img3d-zoffset', 'val-img3d-zoffset', 'Z-Offset', -100, 100, 1, 0.4,
      (l) => ensureImgBevelList(l).cur.zOffset,
      (l, v) => { ensureImgBevelList(l).cur.zOffset = v; }
    );

    // 6. Split Faces / Unified Toggle in Pane 1
    const splitBtn = document.getElementById('btn-texture-toggle-slots');
    if (splitBtn && !splitBtn._bound) {
      splitBtn._bound = true;
      splitBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const layer = getSelectedLayer();
        if (!layer) return;
        const shapeKey = getShapeKey(layer);
        if (shapeKey === '3d_text') {
          const slots = ensureLayerMaterialSlots(layer);
          const bCount = getTextBevelCopyCount(layer);
          const currentlySplit = isTextSlotsInSplitFaceMode(slots, bCount);
          syncTextBevelMaterialSlots(layer, !currentlySplit);
          _activeSlotIndex = 0;
          renderTextureSpherePool(layer);
          syncTextureParamsUI(layer);
          commitMaterialChange(layer, true);
          return;
        }
        const templates = SHAPE_FACE_TEMPLATES[shapeKey];
        if (!templates || templates.length <= 1) return;

        const slots = ensureLayerMaterialSlots(layer);
        if (slots.length > 1) {
          const base = Object.assign({}, slots[0], { id: 'surface', name: 'Surface' });
          layer.materialSlots = [base];
          _activeSlotIndex = 0;
        } else {
          const base = slots[0] || makeSlot();
          layer.materialSlots = templates.map(t => Object.assign({}, base, { id: t.id, name: t.name }));
          _activeSlotIndex = 0;
        }
        renderTextureSpherePool(layer);
        syncTextureParamsUI(layer);
        commitMaterialChange(layer, true);
      });
    }

    // 7. Surface Fill Selector (None / Color / Gradient / Media) in Pane 2
    const surfaceBar = document.getElementById('texture-surface-bar');
    if (surfaceBar && !surfaceBar._bound) {
      surfaceBar._bound = true;
      surfaceBar.addEventListener('click', (e) => {
        const btn = e.target.closest('.texture-surface-btn');
        if (!btn) return;
        e.stopPropagation();
        const mode = btn.getAttribute('data-surface-mode');
        const layer = getSelectedLayer();
        if (!layer) return;
        const slots = ensureLayerMaterialSlots(layer);
        const slot = slots[_activeSlotIndex] || slots[0];
        if (!slot) return;

        if (mode === 'none') {
          slot.surfaceMode = 'none';
          if (window.Popover && typeof window.Popover.close === 'function') window.Popover.close();
          syncTextureParamsUI(layer);
          scheduleSpherePreviewRefresh();
          commitMaterialChange(layer, true);
        } else if (mode === 'solid') {
          slot.surfaceMode = 'solid';
          if (!slot.color) slot.color = (layer.fillColor || layer.color || '#98ce7b');
          syncTextureParamsUI(layer);
          scheduleSpherePreviewRefresh();
          commitMaterialChange(layer, true);
          if (window.FishColorPicker && typeof window.FishColorPicker.open === 'function') {
            window.FishColorPicker.open({
              anchor: btn,
              color: slot.color,
              onChange: (hex) => {
                if (!hex) return;
                slot.color = hex;
                scheduleSpherePreviewRefresh();
                commitMaterialChange(layer, false);
              },
              onCommit: (hex) => {
                if (!hex) return;
                slot.color = hex;
                scheduleSpherePreviewRefresh();
                commitMaterialChange(layer, true);
              }
            });
          }
        } else if (mode === 'gradient') {
          slot.surfaceMode = 'gradient';
          ensureSlotGradient(slot, layer);
          syncTextureParamsUI(layer);
          scheduleSpherePreviewRefresh();
          commitMaterialChange(layer, true);
          openSlotGradientPopover(btn);
        } else if (mode === 'media') {
          openEnvironmentPickerPopover(btn, 'slot');
        }
      });
    }

    initSlotGradientPopoverControls();

    // 8. Accepts Lights Switch
    const switchEl = document.getElementById('switch-material-accepts-lights');
    if (switchEl && !switchEl._bound) {
      switchEl._bound = true;
      switchEl.addEventListener('click', (e) => {
        const btn = e.target.closest('.segmented-switch-item');
        if (!btn) return;
        const val = btn.getAttribute('data-val');
        const layer = getSelectedLayer();
        if (!layer) return;
        const slots = ensureLayerMaterialSlots(layer);
        const slot = slots[_activeSlotIndex] || slots[0];
        if (!slot) return;
        slot.acceptsLights = (val === 'on');
        syncTextureParamsUI(layer);
        scheduleSpherePreviewRefresh();
        commitMaterialChange(layer, true);
      });
    }

    // 9. Jog Scrubbers for Material Parameters
    function bindSlotScrubber(jogId, valId, propKey, defaultVal, labelTitle) {
      let initVal = defaultVal;
      const jogEl = document.getElementById(jogId);
      if (jogEl && !jogEl._matBound && typeof window.bindJogWheel === 'function') {
        jogEl._matBound = true;
        window.bindJogWheel(jogEl, {
          onStart: () => {
            const layer = getSelectedLayer();
            if (!layer) return;
            const slots = ensureLayerMaterialSlots(layer);
            const slot = slots[_activeSlotIndex] || slots[0];
            initVal = (slot && typeof slot[propKey] === 'number') ? slot[propKey] : defaultVal;
          },
          onMove: (delta) => {
            const layer = getSelectedLayer();
            if (!layer) return;
            const slots = ensureLayerMaterialSlots(layer);
            const slot = slots[_activeSlotIndex] || slots[0];
            if (!slot) return;
            const newVal = Math.max(0, Math.min(100, Math.round(initVal - delta * 0.25)));
            slot[propKey] = newVal;
            const valEl = document.getElementById(valId);
            if (valEl) valEl.textContent = `${newVal}%`;
            if (typeof window.updateJogScrubberVisuals === 'function') {
              window.updateJogScrubberVisuals(jogEl, newVal, 0, 100);
            }
            scheduleSpherePreviewRefresh();
            commitMaterialChange(layer, false);
          },
          onEnd: () => {
            const layer = getSelectedLayer();
            if (layer) commitMaterialChange(layer, true);
          }
        });
      }

      const valEl = document.getElementById(valId);
      if (valEl && !valEl._matBound) {
        valEl._matBound = true;
        valEl.addEventListener('click', (e) => {
          e.stopPropagation();
          const layer = getSelectedLayer();
          if (!layer) return;
          const slots = ensureLayerMaterialSlots(layer);
          const slot = slots[_activeSlotIndex] || slots[0];
          if (!slot) return;
          if (typeof window.openValueInputPopover === 'function') {
            window.openValueInputPopover(valEl, {
              initialValue: typeof slot[propKey] === 'number' ? slot[propKey] : defaultVal,
              min: 0,
              max: 100,
              step: 1,
              unit: '%',
              title: labelTitle,
              onApply: (newVal) => {
                slot[propKey] = Math.max(0, Math.min(100, Number(newVal) || 0));
                syncTextureParamsUI(layer);
                scheduleSpherePreviewRefresh();
                commitMaterialChange(layer, true);
              }
            });
          }
        });
      }
    }

    bindSlotScrubber('jog-material-glossy', 'val-material-glossy', 'glossy', 0, 'Glossy');
    bindSlotScrubber('jog-material-metallic', 'val-material-metallic', 'metallic', 0, 'Metallic');
    bindSlotScrubber('jog-material-roughness', 'val-material-roughness', 'roughness', 50, 'Roughness');
    bindSlotScrubber('jog-material-diffuse', 'val-material-diffuse', 'diffuse', 100, 'Diffuse');
    bindSlotScrubber('jog-material-specular', 'val-material-specular', 'specular', 50, 'Specular');
    bindSlotScrubber('jog-material-env-reflection', 'val-material-env-reflection', 'envReflection', 100, 'Env Reflection');

    // 10. Hook selectTimelineLayer & selectLayer after all editor modules finish loading
    //     so mobile (editor.html) & desktop (desktop.html) always swap Fill <-> Texture.
    setTimeout(() => {
      ['selectTimelineLayer', 'selectLayer'].forEach((fnName) => {
        const origFn = window[fnName];
        if (typeof origFn === 'function' && !origFn._texture3dWrapped) {
          const wrapped = function () {
            const res = origFn.apply(this, arguments);
            if (typeof window.syncEdit3DInspector === 'function') {
              window.syncEdit3DInspector(getSelectedLayer());
            }
            return res;
          };
          wrapped._texture3dWrapped = true;
          window[fnName] = wrapped;
        }
      });
    }, 0);

    // 11. Import 3D Model (.obj, .mtl, .fbx, .zip + textures) & Media Pool 3D Integration
    const _imported3DModelsMem = new Map(); // id -> { id, name, modelData, thumbUrl, projectId }
    window.forgetImported3DModelMem = (id) => {
      if (!id) return;
      const oldRec = _imported3DModelsMem.get(id);
      if (oldRec && oldRec.modelData && oldRec.modelData.textures && typeof oldRec.modelData.textures === 'object') {
        Object.keys(oldRec.modelData.textures).forEach(tid => {
          _mediaImgCache.delete(tid);
          _mediaLoadingSet.delete(tid);
        });
      }
      _imported3DModelsMem.delete(id);
    };

    function ensureModelRecordRegistered(rec) {
      if (!rec || !rec.id) return null;
      const md = rec.modelData || {};
      if (window.Fish3DLoader && typeof window.Fish3DLoader.registerBundle === 'function' && md.positions) {
        window.Fish3DLoader.registerBundle({
          id: rec.id,
          name: rec.name || '3D Model',
          positions: md.positions instanceof Float32Array ? md.positions : new Float32Array(md.positions || []),
          normals: md.normals instanceof Float32Array ? md.normals : new Float32Array(md.normals || []),
          uvs: md.uvs instanceof Float32Array ? md.uvs : new Float32Array(md.uvs || []),
          groups: md.groups || [],
          slots: md.slots || [],
          textures: md.textures || {},
          vertexCount: md.vertexCount || 0,
          triangleCount: md.triangleCount || 0,
          basePositions: md.basePositions ? (md.basePositions instanceof Float32Array ? md.basePositions : new Float32Array(md.basePositions)) : null,
          baseNormals: md.baseNormals ? (md.baseNormals instanceof Float32Array ? md.baseNormals : new Float32Array(md.baseNormals)) : null,
          skinIndices: md.skinIndices ? (md.skinIndices instanceof Uint16Array ? md.skinIndices : new Uint16Array(md.skinIndices)) : null,
          skinWeights: md.skinWeights ? (md.skinWeights instanceof Float32Array ? md.skinWeights : new Float32Array(md.skinWeights)) : null,
          rig: md.rig || null,
          animations: md.animations || []
        });
      }
      return md;
    }

    async function refreshImported3DModelsGrid() {
      // Remove any legacy tiles if present in #shape-grid-3d
      const legacyGrid = document.getElementById('shape-grid-3d');
      if (legacyGrid) {
        legacyGrid.querySelectorAll('.shape-3d-imported-tile').forEach(el => el.remove());
      }

      const ps = window.currentProjectState;
      const projectId = ps ? ps.id : '';
      let records = [];
      try {
        if (projectId && window.FishDatabase && typeof window.FishDatabase.getProjectMedia === 'function') {
          const all = await window.FishDatabase.getProjectMedia(projectId);
          records = (all || []).filter(m => m && m.type === '3d_model');
        }
      } catch (_) {
        records = [];
      }
      _imported3DModelsMem.forEach(rec => {
        if (rec && (!projectId || !rec.projectId || rec.projectId === projectId) && !records.some(r => r.id === rec.id)) {
          records.push(rec);
        }
      });

      window._activeMediaMap = window._activeMediaMap || new Map();
      records.forEach(rec => {
        ensureModelRecordRegistered(rec);
        if (!window._activeMediaMap.has(rec.id)) {
          window._activeMediaMap.set(rec.id, rec);
        }
      });

      if (typeof window.renderMediaGrid === 'function') {
        window.renderMediaGrid(true);
      }
    }
    window.refreshImported3DModelsGrid = refreshImported3DModelsGrid;

    function ensureAdvance3DForModel() {
      const ps = window.currentProjectState;
      if (!ps || ps.threeDEngine === 'advance') return false;
      ps.threeDEngine = 'advance';
      const dd = document.getElementById('dropdown-3d-engine');
      if (dd) {
        dd.dataset.value = 'advance';
        const lbl = dd.querySelector('.custom-dropdown-label');
        if (lbl) lbl.textContent = 'Advance 3D';
        dd.querySelectorAll('.custom-dropdown-item').forEach(it => {
          it.classList.toggle('is-selected', it.dataset.val === 'advance');
        });
      }
      syncProjectEnvironmentTexture();
      if (typeof window.saveCurrentProject === 'function') {
        try { window.saveCurrentProject(); } catch (_) {}
      }
      return true;
    }

    function addOrReplace3DModelFromMedia(item, replaceSelected = false, extraOpts = null) {
      if (!item || !item.id) return null;
      ensureAdvance3DForModel();
      const md = ensureModelRecordRegistered(item) || {};
      const bundle = (window.Fish3DLoader && typeof window.Fish3DLoader.getModel === 'function')
        ? window.Fish3DLoader.getModel(item.id)
        : null;
      const srcSlots = Array.isArray(md.slots) && md.slots.length > 0
        ? md.slots
        : (bundle && Array.isArray(bundle.slots) ? bundle.slots : []);
      const clonedSlots = srcSlots.map(s => Object.assign({}, s));

      if (replaceSelected) {
        const ps = window.currentProjectState;
        const selId = window.selectedLayerId;
        const selLayer = (ps && Array.isArray(ps.layers) && selId)
          ? ps.layers.find(l => l && l.id === selId)
          : null;
        if (selLayer && selLayer.shapeType === '3d_model') {
          if (window.UndoRedoManager && typeof window.UndoRedoManager.pushState === 'function') {
            window.UndoRedoManager.pushState('Replace 3D Model');
          }
          selLayer.modelMediaId = item.id;
          selLayer.name = item.name || selLayer.name || '3D Model';
          selLayer.materialSlots = clonedSlots;
          selLayer._rdyP = -1;
          selLayer._rdyA = -1;
          if (typeof window.invalidateEffectivePropsCache === 'function') {
            window.invalidateEffectivePropsCache(selLayer.id);
          }
          if (typeof window.renderTimelineLayers === 'function') {
            window.renderTimelineLayers();
          }
          if (typeof window.syncEdit3DInspector === 'function') {
            window.syncEdit3DInspector(selLayer);
          }
          if (typeof window.redrawComposition === 'function') {
            window.redrawComposition('replace3DModel');
          }
          if (typeof window.saveCurrentProject === 'function') {
            window.saveCurrentProject();
          }
          return selLayer;
        }
      }

      if (typeof window.addShapeLayer === 'function') {
        const opts = Object.assign({
          name: item.name || '3D Model',
          modelMediaId: item.id,
          materialSlots: clonedSlots
        }, extraOpts || {});
        return window.addShapeLayer('3d_model', opts);
      }
      return null;
    }
    window.addOrReplace3DModelFromMedia = addOrReplace3DModelFromMedia;

    async function import3DModelFiles(fileList) {
      if (!fileList || fileList.length === 0) return null;
      if (!window.Fish3DLoader || typeof window.Fish3DLoader.importFiles !== 'function') {
        if (typeof window.showEditorToast === 'function') {
          window.showEditorToast('Fish3DLoader is not available', 2400, 'error');
        }
        return null;
      }
      const ps = window.currentProjectState;
      const projectId = ps ? ps.id : '';
      const firstFile = fileList[0];
      const rawName = (firstFile && firstFile.name) ? String(firstFile.name).replace(/\.(zip|fbx|glb|obj|mtl)$/i, '') : '3D Model';
      const pendingId = '3d_pending_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
      window._activeMediaMap = window._activeMediaMap || new Map();
      // Optimistic instant entry in Project Pool so local imports appear immediately
      window._activeMediaMap.set(pendingId, {
        id: pendingId,
        projectId: projectId,
        name: rawName + ' (Importing...)',
        type: '3d_model',
        thumbUrl: '',
        _ingesting: true,
        createdAt: Date.now()
      });
      if (typeof window.renderMediaGrid === 'function') {
        window.renderMediaGrid(true);
      }
      try {
        const bundle = await window.Fish3DLoader.importFiles(fileList);
        window._activeMediaMap.delete(pendingId);
        let modelByteSize = 0;
        const addBufBytes = (arr) => {
          if (arr && typeof arr.byteLength === 'number') modelByteSize += arr.byteLength;
          else if (Array.isArray(arr)) modelByteSize += arr.length * 4;
        };
        addBufBytes(bundle.positions);
        addBufBytes(bundle.normals);
        addBufBytes(bundle.uvs);
        addBufBytes(bundle.basePositions);
        addBufBytes(bundle.baseNormals);
        addBufBytes(bundle.skinIndices);
        addBufBytes(bundle.skinWeights);
        if (bundle.textures && typeof bundle.textures === 'object') {
          Object.values(bundle.textures).forEach(v => {
            if (typeof v === 'string') modelByteSize += v.length;
          });
        }
        const modelRecord = {
          id: bundle.id,
          projectId: projectId,
          name: bundle.name,
          type: '3d_model',
          size: modelByteSize,
          thumbUrl: '',
          modelData: {
            positions: bundle.positions,
            normals: bundle.normals,
            uvs: bundle.uvs,
            groups: bundle.groups,
            slots: bundle.slots,
            textures: bundle.textures,
            vertexCount: bundle.vertexCount,
            triangleCount: bundle.triangleCount,
            basePositions: bundle.basePositions || null,
            baseNormals: bundle.baseNormals || null,
            skinIndices: bundle.skinIndices || null,
            skinWeights: bundle.skinWeights || null,
            rig: bundle.rig || null,
            animations: bundle.animations || []
          },
          createdAt: Date.now()
        };
        _imported3DModelsMem.set(bundle.id, modelRecord);
        window._activeMediaMap.set(bundle.id, modelRecord);
        if (typeof window.renderMediaGrid === 'function') {
          window.renderMediaGrid();
        }
        const switchedToAdvance = !!(window.currentProjectState && window.currentProjectState.threeDEngine !== 'advance');
        const layer = addOrReplace3DModelFromMedia(modelRecord, false);
        if (typeof window.showEditorToast === 'function') {
          const suffix = switchedToAdvance ? ' • Advance 3D aktif' : '';
          window.showEditorToast(`3D Imported: ${bundle.name} (${bundle.triangleCount} tris, ${bundle.slots.length} materials)${suffix}`, 2800, 'success');
        }
        // Generate 3D thumbnail & persist to IndexedDB in background without delaying pool appearance
        Promise.resolve().then(async () => {
          if (typeof window.Fish3DLoader.captureModelThumbnail === 'function') {
            try {
              const thumbUrl = await window.Fish3DLoader.captureModelThumbnail(bundle, 128);
              if (thumbUrl) {
                modelRecord.thumbUrl = thumbUrl;
                if (typeof window.renderMediaGrid === 'function') window.renderMediaGrid();
              }
            } catch (_) {}
          }
          if (projectId && window.FishDatabase && typeof window.FishDatabase.saveMedia === 'function') {
            window.FishDatabase.saveMedia(modelRecord).catch(() => {});
          }
        });
        return layer || bundle;
      } catch (err) {
        window._activeMediaMap.delete(pendingId);
        if (typeof window.renderMediaGrid === 'function') {
          window.renderMediaGrid();
        }
        console.error('[3D Import] Failed:', err);
        if (!(err && err._toastShown) && typeof window.showEditorToast === 'function') {
          window.showEditorToast('3D import failed: ' + (err && err.message ? err.message : 'Unsupported format'), 3000, 'error');
        }
        return null;
      }
    }
    window.import3DModelFiles = import3DModelFiles;

    async function replace3DModelMediaItem(oldItem, fileList) {
      if (!oldItem || !oldItem.id || !fileList || fileList.length === 0) return null;
      if (!window.Fish3DLoader || typeof window.Fish3DLoader.importFiles !== 'function') {
        if (typeof window.showEditorToast === 'function') {
          window.showEditorToast('Fish3DLoader is not available', 2400, 'error');
        }
        return null;
      }
      const ps = window.currentProjectState;
      const projectId = (oldItem.projectId) || (ps ? ps.id : '');
      const oldId = oldItem.id;
      const oldName = oldItem.name || '';

      try {
        const bundle = await window.Fish3DLoader.importFiles(fileList);
        let modelByteSize = 0;
        const addBufBytes = (arr) => {
          if (arr && typeof arr.byteLength === 'number') modelByteSize += arr.byteLength;
          else if (Array.isArray(arr)) modelByteSize += arr.length * 4;
        };
        addBufBytes(bundle.positions);
        addBufBytes(bundle.normals);
        addBufBytes(bundle.uvs);
        addBufBytes(bundle.basePositions);
        addBufBytes(bundle.baseNormals);
        addBufBytes(bundle.skinIndices);
        addBufBytes(bundle.skinWeights);
        if (bundle.textures && typeof bundle.textures === 'object') {
          Object.values(bundle.textures).forEach(v => {
            if (typeof v === 'string') modelByteSize += v.length;
          });
        }

        const newModelRecord = {
          id: bundle.id,
          projectId: projectId,
          name: bundle.name,
          type: '3d_model',
          size: modelByteSize,
          thumbUrl: '',
          modelData: {
            positions: bundle.positions,
            normals: bundle.normals,
            uvs: bundle.uvs,
            groups: bundle.groups,
            slots: bundle.slots,
            textures: bundle.textures,
            vertexCount: bundle.vertexCount,
            triangleCount: bundle.triangleCount,
            basePositions: bundle.basePositions || null,
            baseNormals: bundle.baseNormals || null,
            skinIndices: bundle.skinIndices || null,
            skinWeights: bundle.skinWeights || null,
            rig: bundle.rig || null,
            animations: bundle.animations || []
          },
          createdAt: Date.now()
        };

        // 1. Register new 3D model in memory & media pool
        if (window.Fish3DLoader && typeof window.Fish3DLoader.clearFailedModelId === 'function') {
          window.Fish3DLoader.clearFailedModelId(oldId);
          window.Fish3DLoader.clearFailedModelId(bundle.id);
        }
        _imported3DModelsMem.set(bundle.id, newModelRecord);
        window._activeMediaMap = window._activeMediaMap || new Map();
        window._activeMediaMap.set(bundle.id, newModelRecord);
        ensureModelRecordRegistered(newModelRecord);
        ensureAdvance3DForModel();

        // 2. Push Undo snapshot before mutating layers
        if (window.UndoRedoManager && typeof window.UndoRedoManager.pushState === 'function') {
          window.UndoRedoManager.pushState('Replace 3D Model');
        }

        // 3. Replace oldId -> newModelRecord.id on ALL layers (root + nested precomps),
        //    preserving transform, effects, keyframes, expressions, timing & non-texture settings,
        //    while resetting materialSlots/textures to the new 3D model's slots.
        const newSlotsBase = Array.isArray(bundle.slots) ? bundle.slots : [];
        const newAnimCount = Array.isArray(bundle.animations) ? bundle.animations.length : 0;
        let replacedLayerCount = 0;
        let updatedSelectedLayer = null;

        const walkAndReplace = (layersArr) => {
          if (!Array.isArray(layersArr)) return;
          for (let i = 0; i < layersArr.length; i++) {
            const l = layersArr[i];
            if (!l) continue;
            if (l.modelMediaId === oldId) {
              l.modelMediaId = newModelRecord.id;
              l.materialSlots = newSlotsBase.map(s => Object.assign({}, s));
              if (!l.name || l.name === oldName) {
                l.name = newModelRecord.name || '3D Model';
              }
              l._rdyP = -1;
              l._rdyA = -1;
              delete l._skinCache;
              if (typeof l.modelAnimIndex === 'number' && l.modelAnimIndex >= newAnimCount) {
                l.modelAnimIndex = 0;
              }
              replacedLayerCount++;
              if (window.selectedLayerId && l.id === window.selectedLayerId) {
                updatedSelectedLayer = l;
              }
              if (typeof window.invalidateEffectivePropsCache === 'function') {
                window.invalidateEffectivePropsCache(l.id);
              }
            }
            if (Array.isArray(l.layers)) {
              walkAndReplace(l.layers);
            }
          }
        };
        if (ps && Array.isArray(ps.layers)) {
          walkAndReplace(ps.layers);
        }

        // 4. Completely dispose & purge the old 3D model from GPU, memory, Media Pool & IndexedDB
        if (oldId !== newModelRecord.id) {
          if (typeof window.forgetImported3DModelMem === 'function') {
            window.forgetImported3DModelMem(oldId);
          }
          if (window.Fish3DLoader && typeof window.Fish3DLoader.removeModel === 'function') {
            window.Fish3DLoader.removeModel(oldId);
          }
          if (window._activeMediaMap) {
            window._activeMediaMap.delete(oldId);
          }
          if (window.selectedMediaId === oldId) {
            window.selectedMediaId = newModelRecord.id;
          }
          document.querySelectorAll(`.media-item-tile[data-media-id="${oldId}"]`).forEach(t => t.remove());
          if (window.FishDatabase && typeof window.FishDatabase.deleteMedia === 'function') {
            try { await window.FishDatabase.deleteMedia(oldId); } catch (_) {}
          }
        }

        // 5. Refresh UI, caches, inspector & canvas immediately
        if (typeof window.invalidateEffectivePropsCache === 'function') {
          window.invalidateEffectivePropsCache();
        }
        if (window.PreviewCacheManager && typeof window.PreviewCacheManager.invalidateAll === 'function') {
          window.PreviewCacheManager.invalidateAll();
        }
        if (typeof window.renderMediaGrid === 'function') {
          window.renderMediaGrid();
        }
        if (typeof window.renderTimelineLayers === 'function') {
          window.renderTimelineLayers();
        }
        if (updatedSelectedLayer && typeof window.syncEdit3DInspector === 'function') {
          window.syncEdit3DInspector(updatedSelectedLayer);
        }
        if (typeof window.redrawComposition === 'function') {
          window.redrawComposition('replace3DModelMedia');
        }
        if (typeof window.saveCurrentProject === 'function') {
          window.saveCurrentProject();
        }
        if (typeof window.showEditorToast === 'function') {
          const suffix = replacedLayerCount > 0 ? ` (${replacedLayerCount} layer diperbarui)` : '';
          window.showEditorToast(`3D Replaced: ${bundle.name}${suffix}`, 2800, 'success');
        }

        // 6. Generate thumbnail & persist new 3D model to IndexedDB in background
        Promise.resolve().then(async () => {
          if (typeof window.Fish3DLoader.captureModelThumbnail === 'function') {
            try {
              const thumbUrl = await window.Fish3DLoader.captureModelThumbnail(bundle, 128);
              if (thumbUrl) {
                newModelRecord.thumbUrl = thumbUrl;
                if (typeof window.renderMediaGrid === 'function') window.renderMediaGrid();
              }
            } catch (_) {}
          }
          if (projectId && window.FishDatabase && typeof window.FishDatabase.saveMedia === 'function') {
            try {
              await window.FishDatabase.saveMedia(newModelRecord);
              if (typeof window.renderMediaGrid === 'function') window.renderMediaGrid();
            } catch (dbErr) {
              console.warn('[3D Model Replace] IndexedDB persist warning:', dbErr);
            }
          }
        });

        return newModelRecord;
      } catch (err) {
        console.error('[3D Model Replace] Failed:', err);
        if (typeof window.showEditorToast === 'function') {
          window.showEditorToast('Replace 3D gagal: ' + (err && err.message ? err.message : 'Unsupported format'), 3000, 'error');
        }
        return null;
      }
    }
    window.replace3DModelMediaItem = replace3DModelMediaItem;

    syncProjectEnvironmentTexture();
    setTimeout(() => {
      syncProjectEnvironmentTexture();
      refreshImported3DModelsGrid();
    }, 200);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init3DMaterialsController);
  } else {
    init3DMaterialsController();
  }
})();
