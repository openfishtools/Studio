/* ==========================================================================
   CUSTOM-FONTS.JS - Global Custom Font Manager (IndexedDB + FontFace + Project Share Bundling)
   Supports .ttf, .otf, .woff, .woff2 saved globally and bundled into shared/exported .ofts projects.
   ========================================================================== */
(function (global) {
  'use strict';

  const DB_NAME = 'FishCustomFontsDB';
  const DB_VERSION = 1;
  const STORE_NAME = 'fonts';

  const _loadedFonts = new Map(); // family -> { family, cssValue, filename, mimeType, buffer }
  let _dbPromise = null;
  let _initPromise = null;

  function openFontDB() {
    if (_dbPromise) return _dbPromise;
    _dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'family' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
    return _dbPromise;
  }

  function sanitizeFontFamily(filename) {
    const base = String(filename || 'CustomFont')
      .replace(/\.(ttf|otf|woff2?|TTF|OTF|WOFF2?)$/, '')
      .replace(/[_-]+/g, ' ')
      .replace(/[^\w\s]/g, '')
      .trim();
    return base || ('CustomFont ' + Date.now().toString(36).slice(-4));
  }

  function formatCssValue(family) {
    return `'${family}', sans-serif`;
  }

  function bufferToBase64(buf) {
    const bytes = new Uint8Array(buf);
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function base64ToBuffer(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes.buffer;
  }

  async function registerFontFace(family, arrayBuffer) {
    if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) return false;
    try {
      const ff = new FontFace(family, arrayBuffer.slice(0));
      const loaded = await ff.load();
      document.fonts.add(loaded);
      return true;
    } catch (err) {
      console.warn('[FishCustomFonts] Failed to register FontFace:', family, err);
      return false;
    }
  }

  async function saveFontRecord(record) {
    const db = await openFontDB();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put({
          family: record.family,
          filename: record.filename,
          mimeType: record.mimeType || 'font/ttf',
          buffer: record.buffer,
          createdAt: record.createdAt || Date.now()
        });
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch (_) {
        resolve(false);
      }
    });
  }

  async function loadAllFromDB() {
    const db = await openFontDB();
    if (!db) return [];
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
        req.onerror = () => resolve([]);
      } catch (_) {
        resolve([]);
      }
    });
  }

  function refreshFontDropdownMenus() {
    if (typeof document === 'undefined') return;
    const dropdowns = document.querySelectorAll('[data-text-select="fontFamily"]');
    dropdowns.forEach((dd) => {
      const menu = dd.querySelector('.custom-dropdown-menu');
      if (!menu) return;
      // Remove previously injected custom font items to rebuild cleanly
      menu.querySelectorAll('.custom-dropdown-item[data-custom-font="1"]').forEach((el) => el.remove());

      const list = Array.from(_loadedFonts.values()).sort((a, b) => a.family.localeCompare(b.family));
      list.forEach((rec) => {
        const item = document.createElement('div');
        item.className = 'custom-dropdown-item';
        item.setAttribute('role', 'option');
        item.setAttribute('data-val', rec.cssValue);
        item.setAttribute('data-custom-font', '1');
        item.style.fontFamily = rec.cssValue;
        item.textContent = rec.family;

        // Wire click handler identical to built-in data-text-select items
        item.addEventListener('click', (e) => {
          e.preventDefault();
          const val = rec.cssValue;
          dd.dataset.value = val;
          const lbl = dd.querySelector('.custom-dropdown-label');
          if (lbl) lbl.textContent = rec.family;
          menu.querySelectorAll('.custom-dropdown-item').forEach((it) => {
            it.classList.toggle('is-selected', it.dataset.val === val);
          });
          dd.classList.remove('is-open');
          const trig = dd.querySelector('.custom-dropdown-trigger');
          if (trig) trig.setAttribute('aria-expanded', 'false');
          applyFontToSelectedTextLayer(val, rec.family);
        });

        // Insert custom fonts right at the top of the menu
        menu.insertBefore(item, menu.firstChild);
      });
    });
  }

  function applyFontToSelectedTextLayer(cssValue, label) {
    const ps = global.currentActivePrecomp || global.currentProjectState;
    const selId = global.selectedLayerId;
    if (!ps || !Array.isArray(ps.layers) || !selId) return;
    const layer = ps.layers.find((l) => l && l.id === selId);
    if (!layer || layer.type !== 'text') return;
    if (!layer.textProps) layer.textProps = {};
    layer.textProps.fontFamily = cssValue;
    layer._textDirty = true;
    if (global.Fish3DText && typeof global.Fish3DText.invalidateLayerMesh === 'function') {
      global.Fish3DText.invalidateLayerMesh(layer);
    }
    if (typeof global.invalidateEffectivePropsCache === 'function') global.invalidateEffectivePropsCache();
    if (typeof global.invalidatePreviewCacheForLayer === 'function') global.invalidatePreviewCacheForLayer(layer);
    if (typeof global.saveCurrentProjectLayers === 'function') global.saveCurrentProjectLayers();
    if (typeof global.redrawComposition === 'function') global.redrawComposition();
    if (typeof global.syncTextFormattingUI === 'function') {
      try { global.syncTextFormattingUI(layer); } catch (_) {}
    }
  }

  async function importFontFile(file) {
    if (!file) return null;
    const buf = await file.arrayBuffer();
    const family = sanitizeFontFamily(file.name);
    const ok = await registerFontFace(family, buf);
    if (!ok) {
      throw new Error('Format font tidak didukung. Gunakan file .ttf, .otf, .woff, atau .woff2.');
    }
    const record = {
      family,
      cssValue: formatCssValue(family),
      filename: file.name || (family + '.ttf'),
      mimeType: file.type || 'font/ttf',
      buffer: buf,
      createdAt: Date.now()
    };
    _loadedFonts.set(family, record);
    await saveFontRecord(record);
    refreshFontDropdownMenus();
    return record;
  }

  function collectUsedFontFamilies(layers, outSet) {
    if (!Array.isArray(layers)) return;
    for (let i = 0; i < layers.length; i++) {
      const l = layers[i];
      if (!l) continue;
      if (l.type === 'text' && l.textProps && l.textProps.fontFamily) {
        outSet.add(String(l.textProps.fontFamily));
      }
      if (Array.isArray(l.layers)) {
        collectUsedFontFamilies(l.layers, outSet);
      }
    }
  }

  async function getFontsUsedByProject(project) {
    await init();
    if (!project || _loadedFonts.size === 0) return [];
    const usedCss = new Set();
    collectUsedFontFamilies(project.layers, usedCss);
    if (usedCss.size === 0) return [];

    const bundled = [];
    _loadedFonts.forEach((rec) => {
      // Match either exact cssValue or family substring in fontFamily string
      let matched = false;
      usedCss.forEach((css) => {
        if (css === rec.cssValue || css.indexOf(rec.family) !== -1) matched = true;
      });
      if (matched && rec.buffer) {
        bundled.push({
          family: rec.family,
          filename: rec.filename,
          mimeType: rec.mimeType,
          base64: bufferToBase64(rec.buffer)
        });
      }
    });
    return bundled;
  }

  async function restoreBundledFonts(bundledList) {
    if (!Array.isArray(bundledList) || bundledList.length === 0) return 0;
    await init();
    let count = 0;
    for (let i = 0; i < bundledList.length; i++) {
      const item = bundledList[i];
      if (!item || !item.family || !item.base64) continue;
      try {
        const buf = base64ToBuffer(item.base64);
        const ok = await registerFontFace(item.family, buf);
        if (ok) {
          const rec = {
            family: item.family,
            cssValue: formatCssValue(item.family),
            filename: item.filename || (item.family + '.ttf'),
            mimeType: item.mimeType || 'font/ttf',
            buffer: buf,
            createdAt: Date.now()
          };
          _loadedFonts.set(rec.family, rec);
          await saveFontRecord(rec);
          count++;
        }
      } catch (err) {
        console.warn('[FishCustomFonts] Failed to restore bundled font:', item.family, err);
      }
    }
    if (count > 0) {
      refreshFontDropdownMenus();
      if (typeof global.redrawComposition === 'function') global.redrawComposition();
    }
    return count;
  }

  function bindImportFontButtons() {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('[data-import-custom-font]').forEach((btn) => {
      if (btn._fontImportBound) return;
      btn._fontImportBound = true;
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2';
        input.multiple = true;
        input.onchange = async () => {
          const files = Array.from(input.files || []);
          if (files.length === 0) return;
          let lastRec = null;
          for (let i = 0; i < files.length; i++) {
            try {
              lastRec = await importFontFile(files[i]);
            } catch (err) {
              if (typeof global.showToast === 'function') global.showToast(err.message || 'Gagal import font');
              else alert(err.message || 'Gagal import font');
            }
          }
          if (lastRec) {
            applyFontToSelectedTextLayer(lastRec.cssValue, lastRec.family);
            if (typeof global.showToast === 'function') {
              global.showToast(`Font "${lastRec.family}" ditambahkan`);
            }
          }
        };
        input.click();
      });
    });
  }

  function init() {
    if (_initPromise) return _initPromise;
    _initPromise = (async () => {
      const records = await loadAllFromDB();
      for (let i = 0; i < records.length; i++) {
        const r = records[i];
        if (!r || !r.family || !r.buffer) continue;
        await registerFontFace(r.family, r.buffer);
        _loadedFonts.set(r.family, {
          family: r.family,
          cssValue: formatCssValue(r.family),
          filename: r.filename || (r.family + '.ttf'),
          mimeType: r.mimeType || 'font/ttf',
          buffer: r.buffer,
          createdAt: r.createdAt || Date.now()
        });
      }
      refreshFontDropdownMenus();
      bindImportFontButtons();
      if (_loadedFonts.size > 0 && typeof global.redrawComposition === 'function') {
        global.redrawComposition();
      }
    })();
    return _initPromise;
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => { init(); bindImportFontButtons(); });
    } else {
      init();
      bindImportFontButtons();
    }
  }

  global.FishCustomFonts = {
    init,
    importFontFile,
    getFontsUsedByProject,
    restoreBundledFonts,
    refreshFontDropdownMenus,
    getAll: () => Array.from(_loadedFonts.values())
  };
})(typeof window !== 'undefined' ? window : globalThis);
