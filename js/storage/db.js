/**
 * OpenFishTools Studio - Database Persistence Layer (FishDatabase)
 * Manages Settings & Projects using IndexedDB with fallback to localStorage
 * and seamless project CRUD operations (Create, Read, Update, Delete, Duplicate).
 */

window.FishDatabase = (function () {
  var DB_NAME = 'FishStudioDB';
  var DB_VERSION = 3;
  var SETTINGS_KEY = 'fishtools_save';
  var SETTINGS_KEY_ALT = 'fishToolsFileStore';
  var PROJECTS_KEY = 'fishtools_projects';
  var MEDIA_KEY = 'fishtools_media';
  var DELETED_IDS_KEY = 'fishtools_deleted_ids';

  var dbPromise = null;
  var _deletedIds = new Set();
  try {
    var _storedDeleted = localStorage.getItem(DELETED_IDS_KEY);
    if (_storedDeleted) {
      var _parsedDeleted = JSON.parse(_storedDeleted);
      if (Array.isArray(_parsedDeleted)) {
        _parsedDeleted.forEach(function (delId) {
          if (delId) {
            _deletedIds.add(delId);
            _deletedIds.add(String(delId).trim());
          }
        });
      }
    }
  } catch (_) {}

  function _saveDeletedIds() {
    try {
      localStorage.setItem(DELETED_IDS_KEY, JSON.stringify(Array.from(_deletedIds)));
    } catch (_) {}
  }

  function _dispatchToastToHost(msgStr, dur, type) {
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

  if (typeof window !== 'undefined' && typeof window.showToast !== 'function') {
    window._oftToastThrottleMap = window._oftToastThrottleMap || new Map();
    window.showToast = function (message, typeOrErrorBool, durationMs) {
      if (!message) return;
      var msgStr = String(message);
      var type = (typeOrErrorBool === true || typeOrErrorBool === 'error' || typeOrErrorBool === 'warn') ? 'error' : 'info';
      var dur = durationMs || (type === 'error' ? 3500 : 2200);
      var key = type + ':' + msgStr;
      var now = Date.now();
      var map = window._oftToastThrottleMap;
      if (map) {
        var last = map.get(key);
        if (typeof last === 'number' && (now - last) < 2500) {
          return;
        }
        if (map.size > 64) {
          map.forEach(function (ts, k) {
            if (now - ts >= 2500) map.delete(k);
          });
        }
        map.set(key, now);
      }
      if (!_dispatchToastToHost(msgStr, dur, type)) {
        if (type === 'error' && typeof console !== 'undefined' && console.warn) {
          console.warn('[Studio Toast]', msgStr);
        }
        setTimeout(function () {
          _dispatchToastToHost(msgStr, dur, type);
        }, 120);
      }
    };
  }

  function getDefaultSettings() {
    return {
      config: {
        version: 'Latest',
        theme: 'dark',
        uiStyle: 'simple',
        animEnabled: true,
        snapScroll: false,
        tipsEnabled: false,
        lastTab: 'main'
      },
      customPalettes: [],
      toolboxPresets: {},
      customEasingPresets: [],
      effectPresets: [],
      savedElements: [],
      savedTextPresets: [],
      recentColors: []
    };
  }

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve) {
      if (!window.indexedDB) {
        resolve(null);
        return;
      }
      var isResolved = false;
      function done(val) {
        if (isResolved) return;
        isResolved = true;
        resolve(val);
      }

      // Safety timeout: Never hang app if indexedDB is blocked or stalled
      var safetyTimer = setTimeout(function () {
        console.warn('FishDatabase openDB timeout, falling back to localStorage');
        dbPromise = null;
        done(null);
      }, 5000);

      try {
        var req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = function (e) {
          var db = e.target.result;
          if (!db.objectStoreNames.contains('settings')) {
            db.createObjectStore('settings', { keyPath: 'key' });
          }
          if (!db.objectStoreNames.contains('projects')) {
            db.createObjectStore('projects', { keyPath: 'id' });
          }
          if (!db.objectStoreNames.contains('media')) {
            var mediaStore = db.createObjectStore('media', { keyPath: 'id' });
            mediaStore.createIndex('projectId', 'projectId', { unique: false });
          } else {
            var tx = e.target.transaction;
            if (tx) {
              var mediaStore = tx.objectStore('media');
              if (mediaStore && !mediaStore.indexNames.contains('projectId')) {
                mediaStore.createIndex('projectId', 'projectId', { unique: false });
              }
            }
          }
        };
        req.onsuccess = function (e) {
          clearTimeout(safetyTimer);
          var db = e.target.result;
          db.onversionchange = function () {
            try { db.close(); } catch (_) {}
            dbPromise = null;
          };
          db.onclose = function () {
            dbPromise = null;
          };
          done(db);
        };
        req.onerror = function (e) {
          clearTimeout(safetyTimer);
          console.warn('FishDatabase IndexedDB open error, using localStorage fallback:', e);
          dbPromise = null;
          done(null);
        };
        req.onblocked = function (e) {
          clearTimeout(safetyTimer);
          console.warn('FishDatabase open blocked by another connection, using localStorage fallback');
          dbPromise = null;
          done(null);
        };
      } catch (err) {
        clearTimeout(safetyTimer);
        dbPromise = null;
        done(null);
      }
    });
    return dbPromise;
  }
  var _storagePersistenceState = {
    checked: false,
    persisted: false,
    quota: 0,
    usage: 0
  };

  function getNativeStorage() {
    return (typeof window !== 'undefined' && window.OFTSNative && window.OFTSNative.storage) || null;
  }

  async function checkStoragePersistence() {
    var ns = getNativeStorage();
    if (ns && typeof ns.getStats === 'function') {
      try {
        var stats = await ns.getStats();
        var quota = (stats.disk_total_bytes && stats.disk_total_bytes > 0)
          ? stats.disk_total_bytes
          : ((stats.disk_free_bytes || 0) + (stats.used_bytes || 0));
        _storagePersistenceState.checked = true;
        _storagePersistenceState.persisted = true;
        _storagePersistenceState.usage = stats.used_bytes || 0;
        _storagePersistenceState.quota = quota;
        return Object.assign({}, _storagePersistenceState, {
          nativeDisk: true,
          storageDir: stats.storage_dir || '',
          diskFree: stats.disk_free_bytes || 0
        });
      } catch (err) {
        console.warn('[FishDatabase] Native disk stats error:', err);
      }
    }
    if (typeof navigator !== 'undefined' && navigator.storage) {
      try {
        if (typeof navigator.storage.persisted === 'function') {
          _storagePersistenceState.persisted = await navigator.storage.persisted();
        }
        if (typeof navigator.storage.estimate === 'function') {
          var est = await navigator.storage.estimate();
          _storagePersistenceState.quota = est.quota || 0;
          _storagePersistenceState.usage = est.usage || 0;
        }
        _storagePersistenceState.checked = true;
      } catch (err) {
        console.warn('[FishDatabase] Storage estimate error:', err);
      }
    }
    return Object.assign({}, _storagePersistenceState);
  }

  async function requestPersistentStorage() {
    if (getNativeStorage()) {
      return await checkStoragePersistence();
    }
    if (typeof navigator !== 'undefined' && navigator.storage) {
      try {
        if (typeof navigator.storage.persisted === 'function') {
          var isPersisted = await navigator.storage.persisted();
          if (!isPersisted && typeof navigator.storage.persist === 'function') {
            isPersisted = await navigator.storage.persist();
          }
          _storagePersistenceState.persisted = !!isPersisted;
        }
        await checkStoragePersistence();
      } catch (e) {
        console.warn('[FishDatabase] Persistent storage request error:', e);
      }
    }
    return Object.assign({}, _storagePersistenceState);
  }

  // Proactively trigger persistence check when script loads in browser
  if (typeof window !== 'undefined') {
    setTimeout(function () {
      requestPersistentStorage().catch(function () {});
    }, 150);
  }

  // Synchronous localStorage project helpers
  function getLocalProjects() {
    try {
      var raw = localStorage.getItem(PROJECTS_KEY);
      if (!raw) return [];
      var list = JSON.parse(raw);
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function stripDeadBlobUrls(proj) {
    if (!proj) return proj;
    var visited = new Set();
    function cleanLayer(l) {
      if (!l || visited.has(l) || (l.id && visited.has(l.id))) return;
      if (l.id) visited.add(l.id);
      visited.add(l);
      if (l.dataUrl && typeof l.dataUrl === 'string' && l.dataUrl.startsWith('blob:')) l.dataUrl = '';
      if (l.thumbUrl && typeof l.thumbUrl === 'string' && l.thumbUrl.startsWith('blob:')) l.thumbUrl = '';
      if (l.fillMediaUrl && typeof l.fillMediaUrl === 'string' && l.fillMediaUrl.startsWith('blob:')) l.fillMediaUrl = '';
      if (Array.isArray(l.layers)) l.layers.forEach(cleanLayer);
    }
    if (proj.previewUrl && typeof proj.previewUrl === 'string' && proj.previewUrl.startsWith('blob:')) proj.previewUrl = '';
    if (proj.thumbnail && typeof proj.thumbnail === 'string' && proj.thumbnail.startsWith('blob:')) proj.thumbnail = '';
    if (Array.isArray(proj.layers)) proj.layers.forEach(cleanLayer);
    return proj;
  }

  function saveLocalProjects(list) {
    if (!list || !Array.isArray(list)) return;

    var visitedSanitize = new Set();
    function sanitizeLayer(l) {
      if (!l || visitedSanitize.has(l) || (l.id && visitedSanitize.has(l.id))) return null;
      if (l.id) visitedSanitize.add(l.id);
      visitedSanitize.add(l);
      var lClone = Object.assign({}, l);
      // Strip all heavy base64 / blob / frame data from localStorage mirror (full data safely stored in IndexedDB)
      if (lClone.dataUrl && (lClone.dataUrl.startsWith('blob:') || lClone.dataUrl.startsWith('data:') || lClone.dataUrl.length > 100)) lClone.dataUrl = '';
      if (lClone.thumbUrl && (lClone.thumbUrl.startsWith('blob:') || lClone.thumbUrl.startsWith('data:') || lClone.thumbUrl.length > 100)) lClone.thumbUrl = '';
      if (lClone.fillMediaUrl && (lClone.fillMediaUrl.startsWith('blob:') || lClone.fillMediaUrl.startsWith('data:') || lClone.fillMediaUrl.length > 100)) lClone.fillMediaUrl = '';
      if (Array.isArray(lClone.videoFrames)) lClone.videoFrames = [];
      delete lClone._shapeBufferCanvas;
      delete lClone._precompBufferCanvas;
      delete lClone._fillBufferCanvas;
      delete lClone._textBufferCanvas;
      delete lClone._fillMediaImg;
      delete lClone._alphaHitCanvas;
      delete lClone._alphaHitCtx;
      delete lClone._canvasBounds;
      if (Array.isArray(lClone.layers)) {
        lClone.layers = lClone.layers.map(sanitizeLayer).filter(Boolean);
      }
      return lClone;
    }

    function sanitizeProject(p) {
      if (!p) return p;
      var pClone = Object.assign({}, p);
      if (pClone.previewUrl && (pClone.previewUrl.startsWith('data:') || pClone.previewUrl.length > 200)) {
        pClone.previewUrl = '';
      }
      if (pClone.thumbnail && (pClone.thumbnail.startsWith('data:') || pClone.thumbnail.length > 200)) {
        pClone.thumbnail = '';
      }
      if (Array.isArray(p.layers)) {
        pClone.layers = p.layers.map(sanitizeLayer).filter(Boolean);
      }
      return pClone;
    }

    try {
      var sanitized = list.map(sanitizeProject);
      localStorage.setItem(PROJECTS_KEY, JSON.stringify(sanitized));
      return;
    } catch (e1) {
      // Stage 2 fallback: If localStorage quota is exceeded, keep full layers on the newest project and sanitize layers on older projects without wiping shape/transform properties
      try {
        var partialSanitized = list.map(function (p, idx) {
          if (!p) return p;
          if (idx === 0) {
            return sanitizeProject(p);
          }
          var pCopy = Object.assign({}, p);
          if (Array.isArray(p.layers)) {
            pCopy.layers = p.layers.map(sanitizeLayer);
          }
          return pCopy;
        });
        localStorage.setItem(PROJECTS_KEY, JSON.stringify(partialSanitized));
        return;
      } catch (e2) {
        // Stage 3 fallback: Purge redundant media key from localStorage to reclaim space
        try {
          localStorage.removeItem(MEDIA_KEY);
          var metadataOnly2 = list.map(function (p) {
            if (!p) return p;
            return {
              id: p.id,
              name: p.name,
              aspectRatio: p.aspectRatio,
              resolution: p.resolution,
              fps: p.fps,
              width: p.width,
              height: p.height,
              duration: p.duration,
              updatedAt: p.updatedAt,
              createdAt: p.createdAt,
              layerCount: Array.isArray(p.layers) ? p.layers.length : (p.layerCount || 0),
              _metadataStub: true
            };
          });
          localStorage.setItem(PROJECTS_KEY, JSON.stringify(metadataOnly2));
        } catch (_) {
          // IndexedDB has already persisted full project data with 100% fidelity; safe to ignore
        }
      }
    }
  }

  /**
   * Cleans legacy dummy mock data and legacy IndexedDB database instances
   */
  async function cleanupLegacyData() {
    if (typeof window !== 'undefined' && window.indexedDB && typeof window.indexedDB.deleteDatabase === 'function') {
      try {
        if (!localStorage.getItem('fishtool_legacy_dbs_purged')) {
          var legacyDbs = [
            'FishTool_Studio_DB',
            'FishTool_MediaStorage_DB',
            'FishTool_Projects_DB',
            'fishTool_media_db',
            'fishTool_projects_db'
          ];
          legacyDbs.forEach(function (name) {
            try {
              window.indexedDB.deleteDatabase(name);
            } catch (_) {}
          });
          localStorage.setItem('fishtool_legacy_dbs_purged', 'true');
        }
      } catch (_) {}
    }

    // Immediate localStorage Quota Recovery: Purge bloated base64 from stale localStorage items
    try {
      var localMedia = getLocalMedia();
      if (Array.isArray(localMedia) && localMedia.length > 0) {
        saveLocalMedia(localMedia);
      }
      var localList = getLocalProjects();
      var filtered = localList.filter(function (p) {
        return p && p.id && !p.id.startsWith('prj-00') && !_deletedIds.has(p.id) && !_deletedIds.has(String(p.id).trim());
      });
      saveLocalProjects(filtered);
    } catch (_) {}

    var db = await openDB();
    if (db && _deletedIds.size > 0) {
      try {
        var tx = db.transaction('projects', 'readwrite');
        var store = tx.objectStore('projects');
        _deletedIds.forEach(function (delId) {
          try { store.delete(delId); } catch (_) {}
        });
      } catch (e) {
        console.warn('[DB] Failed to prune deleted projects:', e);
      }
    }
  }

  function _readIdbSettingsRecord(db) {
    if (!db || !db.objectStoreNames.contains('settings')) return Promise.resolve(null);
    return new Promise(function (resolve) {
      try {
        var tx = db.transaction('settings', 'readonly');
        var store = tx.objectStore('settings');
        var req = store.get('current');
        req.onsuccess = function () {
          resolve(req.result || null);
        };
        req.onerror = function () { resolve(null); };
      } catch (_) {
        resolve(null);
      }
    });
  }

  function _rescueStandaloneLocalPresets(target) {
    if (!target || typeof target !== 'object') return target;
    try {
      if (!Array.isArray(target.effectPresets) || target.effectPresets.length === 0) {
        var rawEp = localStorage.getItem('oft_effect_presets');
        var parsedEp = rawEp ? JSON.parse(rawEp) : null;
        if (Array.isArray(parsedEp) && parsedEp.length > 0) target.effectPresets = parsedEp;
      }
    } catch (_) {}
    try {
      if (!Array.isArray(target.savedElements) || target.savedElements.length === 0) {
        var rawSe = localStorage.getItem('oft_saved_elements');
        var parsedSe = rawSe ? JSON.parse(rawSe) : null;
        if (Array.isArray(parsedSe) && parsedSe.length > 0) target.savedElements = parsedSe;
      }
    } catch (_) {}
    try {
      if (!Array.isArray(target.savedTextPresets) || target.savedTextPresets.length === 0) {
        var rawStp = localStorage.getItem('oft_saved_text_presets');
        var parsedStp = rawStp ? JSON.parse(rawStp) : null;
        if (Array.isArray(parsedStp) && parsedStp.length > 0) target.savedTextPresets = parsedStp;
      }
    } catch (_) {}
    try {
      if (!Array.isArray(target.customEasingPresets) || target.customEasingPresets.length === 0) {
        var rawCe = localStorage.getItem('fishtool_custom_easing_presets');
        var parsedCe = rawCe ? JSON.parse(rawCe) : null;
        if (Array.isArray(parsedCe) && parsedCe.length > 0) target.customEasingPresets = parsedCe;
      }
    } catch (_) {}
    return target;
  }

  async function init() {
    var db = await openDB();
    var idbRec = await _readIdbSettingsRecord(db);
    var idbSettings = (idbRec && idbRec.data && typeof idbRec.data === 'object') ? idbRec.data : null;

    var localRaw = null;
    try {
      localRaw = localStorage.getItem(SETTINGS_KEY) || localStorage.getItem(SETTINGS_KEY_ALT);
    } catch (_) {}

    var localParsed = null;
    if (localRaw) {
      try {
        var p = JSON.parse(localRaw);
        if (p && typeof p === 'object') localParsed = p;
      } catch (_) {}
    }

    if (idbSettings) {
      var defaults = getDefaultSettings();
      if (!idbSettings.config || typeof idbSettings.config !== 'object') {
        idbSettings.config = defaults.config;
      }
      // If localStorage is missing or corrupt, restore mirror from IndexedDB without overwriting IndexedDB!
      if (!localParsed || !localParsed.config) {
        try {
          var restoredStr = JSON.stringify(idbSettings);
          localStorage.setItem(SETTINGS_KEY, restoredStr);
          localStorage.setItem(SETTINGS_KEY_ALT, restoredStr);
        } catch (_) {}
      } else {
        // Merge localStorage config while preserving IndexedDB presets/elements so they are never wiped
        var merged = Object.assign({}, defaults, idbSettings, localParsed);
        merged.config = Object.assign({}, defaults.config, idbSettings.config || {}, localParsed.config || {});
        if (Array.isArray(idbSettings.effectPresets) && idbSettings.effectPresets.length > 0 && (!Array.isArray(localParsed.effectPresets) || localParsed.effectPresets.length === 0)) {
          merged.effectPresets = idbSettings.effectPresets;
        }
        if (Array.isArray(idbSettings.savedElements) && idbSettings.savedElements.length > 0 && (!Array.isArray(localParsed.savedElements) || localParsed.savedElements.length === 0)) {
          merged.savedElements = idbSettings.savedElements;
        }
        if (Array.isArray(idbSettings.savedTextPresets) && idbSettings.savedTextPresets.length > 0 && (!Array.isArray(localParsed.savedTextPresets) || localParsed.savedTextPresets.length === 0)) {
          merged.savedTextPresets = idbSettings.savedTextPresets;
        }
        if (Array.isArray(idbSettings.customEasingPresets) && idbSettings.customEasingPresets.length > 0 && (!Array.isArray(localParsed.customEasingPresets) || localParsed.customEasingPresets.length === 0)) {
          merged.customEasingPresets = idbSettings.customEasingPresets;
        }
        _rescueStandaloneLocalPresets(merged);
        try {
          await saveSettings(merged);
        } catch (_) {}
      }
    } else if (localParsed) {
      if (!localParsed.config || typeof localParsed.config !== 'object') {
        localParsed.config = getDefaultSettings().config;
      }
      _rescueStandaloneLocalPresets(localParsed);
      try {
        await saveSettings(localParsed);
      } catch (_) {}
    } else if (db || (typeof window !== 'undefined' && !window.indexedDB)) {
      // Only seed default settings when IndexedDB settings store was confirmed empty (not merely locked/failed)
      var seed = _rescueStandaloneLocalPresets(getDefaultSettings());
      try {
        await saveSettings(seed);
      } catch (_) {}
    }

    // Execute cleanup of legacy mock data in background after startup
    setTimeout(function () {
      cleanupLegacyData().catch(function () {});
    }, 500);
  }

  // --- Settings APIs ---
  function getSyncSettings() {
    var raw = null;
    try {
      raw = localStorage.getItem(SETTINGS_KEY) || localStorage.getItem(SETTINGS_KEY_ALT);
    } catch (_) {}
    if (!raw) {
      var defaultSettings = _rescueStandaloneLocalPresets(getDefaultSettings());
      raw = JSON.stringify(defaultSettings);
      try {
        localStorage.setItem(SETTINGS_KEY, raw);
        localStorage.setItem(SETTINGS_KEY_ALT, raw);
      } catch (_) {}
    }
    return raw;
  }

  function saveSyncSettings(rawString) {
    if (typeof rawString !== 'string') {
      try { rawString = JSON.stringify(rawString); } catch (e) { return; }
    }
    try {
      localStorage.setItem(SETTINGS_KEY, rawString);
      localStorage.setItem(SETTINGS_KEY_ALT, rawString);
    } catch (lsErr) {
      console.warn('[DB] localStorage quota exceeded in saveSyncSettings:', lsErr);
    }
    try {
      var dataObj = JSON.parse(rawString);
      saveSettings(dataObj).catch(function (err) {
        console.warn('[DB] saveSettings promise rejected:', err);
      });
    } catch (e) {
      console.warn('[DB] Failed to parse settings JSON:', e);
    }
  }

  async function getSettings() {
    var ns = getNativeStorage();
    if (ns && typeof ns.getSettings === 'function') {
      try {
        var diskSettings = await ns.getSettings();
        if (diskSettings) return diskSettings;
      } catch (_) {}
    }
    var db = await openDB();
    if (db) {
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction('settings', 'readonly');
          var store = tx.objectStore('settings');
          var req = store.get('current');
          req.onsuccess = function () {
            if (req.result && req.result.data) {
              resolve(req.result.data);
            } else {
              resolve(JSON.parse(getSyncSettings()));
            }
          };
          req.onerror = function () { resolve(JSON.parse(getSyncSettings())); };
        } catch (e) {
          resolve(JSON.parse(getSyncSettings()));
        }
      });
    }
    return JSON.parse(getSyncSettings());
  }

  async function saveSettings(settingsObj) {
    if (!settingsObj) return;
    try {
      var rawString = JSON.stringify(settingsObj);
      localStorage.setItem(SETTINGS_KEY, rawString);
      localStorage.setItem(SETTINGS_KEY_ALT, rawString);
    } catch (lsErr) {
      console.warn('[DB] localStorage quota exceeded or unavailable in saveSettings, continuing to IndexedDB:', lsErr);
    }

    var ns = getNativeStorage();
    if (ns && typeof ns.saveSettings === 'function') {
      try {
        await ns.saveSettings(settingsObj);
      } catch (e) {
        console.error('[DB] Failed to persist settings to native disk:', e);
        if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
          window.showToast('Gagal menyimpan pengaturan ke penyimpanan.', 'error');
        }
        throw e;
      }
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fish-db-settings-updated', { detail: settingsObj }));
      }
      return;
    }

    var db = await openDB();
    if (db && db.objectStoreNames.contains('settings')) {
      await new Promise(function (resolve, reject) {
        var settled = false;
        function doneOk() {
          if (settled) return;
          settled = true;
          resolve();
        }
        function doneErr(err) {
          if (settled) return;
          settled = true;
          console.error('[DB] Failed to persist settings to IndexedDB:', err);
          if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
            window.showToast('Gagal menyimpan pengaturan ke database: penyimpanan penuh atau terkunci.', 'error');
          }
          reject(err || new Error('Failed to persist settings to IndexedDB'));
        }
        try {
          var tx = db.transaction('settings', 'readwrite');
          var store = tx.objectStore('settings');
          tx.oncomplete = doneOk;
          tx.onerror = function (e) {
            try { if (e && e.preventDefault) e.preventDefault(); } catch (_) {}
            doneErr(tx.error || e);
          };
          tx.onabort = function (e) {
            doneErr(tx.error || e || new Error('IndexedDB settings transaction aborted'));
          };
          var req = store.put({ key: 'current', data: settingsObj, updatedAt: new Date().toISOString() });
          if (req) {
            req.onerror = function (e) {
              try { if (e && e.preventDefault) e.preventDefault(); } catch (_) {}
              doneErr(req.error || e);
            };
          }
        } catch (e) {
          doneErr(e);
        }
      });
    } else if (typeof window !== 'undefined' && window.indexedDB) {
      var openErr = new Error('IndexedDB settings store unavailable');
      console.error('[DB] Failed to persist settings to IndexedDB:', openErr);
      if (typeof window.showToast === 'function') {
        window.showToast('Gagal menyimpan pengaturan ke database: penyimpanan penuh atau terkunci.', 'error');
      }
      throw openErr;
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('fish-db-settings-updated', { detail: settingsObj }));
    }
  }

  // --- Project CRUD Operations ---

  /**
   * Retrieves all projects from DB sorted by last updated descending
   * @returns {Promise<Array>}
   */
  /**
   * Strips all heavy layer/media data from a project object.
   * Returns only lightweight metadata fields needed for dashboard listing.
   * This prevents Safari (and all browsers) from spiking memory when
   * getAll() dumps full project blobs into the main thread at once.
   */
  function _projectToListMeta(p) {
    if (!p) return p;
    return {
      id: p.id,
      name: p.name,
      aspectRatio: p.aspectRatio,
      resolution: p.resolution,
      fps: p.fps,
      width: p.width,
      height: p.height,
      duration: p.duration,
      size: p.size,
      sizeBytes: p.sizeBytes,
      updatedAt: p.updatedAt,
      createdAt: p.createdAt,
      thumbnail: p.thumbnail || '',
      layerCount: Array.isArray(p.layers) ? p.layers.length : (p.layerCount || 0)
    };
  }

  function getProjectsSync() {
    var local = getLocalProjects().filter(function (p) {
      return p && p.id && !p.id.startsWith('prj-00') && !_deletedIds.has(p.id) && !_deletedIds.has(String(p.id).trim());
    });
    local.sort(function (a, b) {
      var tA = new Date(a.updatedAt || a.createdAt || 0).getTime();
      var tB = new Date(b.updatedAt || b.createdAt || 0).getTime();
      return tB - tA;
    });
    return local.map(_projectToListMeta);
  }

  async function getProjects() {
    var ns = getNativeStorage();
    if (ns && typeof ns.listProjects === 'function') {
      var diskItems = await ns.listProjects();
      diskItems = (diskItems || []).filter(function (p) {
        return p && p.id && !p.id.startsWith('prj-00') && !_deletedIds.has(p.id) && !_deletedIds.has(String(p.id).trim());
      });
      diskItems.sort(function (a, b) {
        var tA = new Date(a.updatedAt || a.createdAt || 0).getTime();
        var tB = new Date(b.updatedAt || b.createdAt || 0).getTime();
        return tB - tA;
      });
      return diskItems.map(_projectToListMeta);
    }
    var db = await openDB();
    if (db) {
      return new Promise(function (resolve) {
        var safetyTimer = setTimeout(function () {
          resolve(getProjectsSync());
        }, 250);

        try {
          var tx = db.transaction('projects', 'readonly');
          var store = tx.objectStore('projects');
          var req = store.getAll();
          req.onsuccess = function () {
            clearTimeout(safetyTimer);
            var items = req.result || [];
            // Filter out any stale prj-00 mock items and deleted projects
            items = items.filter(function (p) {
              return p && p.id && !p.id.startsWith('prj-00') && !_deletedIds.has(p.id) && !_deletedIds.has(String(p.id).trim());
            });
            // Sort latest updated first
            items.sort(function (a, b) {
              var tA = new Date(a.updatedAt || a.createdAt || 0).getTime();
              var tB = new Date(b.updatedAt || b.createdAt || 0).getTime();
              return tB - tA;
            });
            // Update localStorage sync copy with full data (strip heavy for storage limits)
            saveLocalProjects(items);
            // Return only lightweight metadata — avoids memory spike on Safari
            resolve(items.map(_projectToListMeta));
          };
          req.onerror = function () {
            clearTimeout(safetyTimer);
            resolve(getProjectsSync());
          };
        } catch (e) {
          clearTimeout(safetyTimer);
          resolve(getProjectsSync());
        }
      });
    }
    return getProjectsSync();
  }

  function _toTimestampMs(val) {
    if (typeof val === 'number' && isFinite(val)) return val;
    if (typeof val === 'string' && val) {
      var parsed = Date.parse(val);
      return isNaN(parsed) ? 0 : parsed;
    }
    return 0;
  }

  /**
   * Retrieves single project by ID
   * @param {string} id
   * @returns {Promise<Object|null>}
   */
  async function getProject(id) {
    if (!id || _deletedIds.has(id) || _deletedIds.has(String(id).trim())) return null;

    var ns = getNativeStorage();
    if (ns && typeof ns.getProject === 'function') {
      var diskProj = await ns.getProject(id);
      return diskProj ? stripDeadBlobUrls(diskProj) : null;
    }

    function getActiveBackup(targetId) {
      try {
        var rawBackup = localStorage.getItem('oft_active_project_backup_' + targetId);
        if (rawBackup) {
          var parsed = JSON.parse(rawBackup);
          if (parsed && typeof parsed === 'object') return parsed;
        }
      } catch (_) {}
      return null;
    }

    function getLocalBackup(targetId) {
      var activeBk = getActiveBackup(targetId);
      if (activeBk && Array.isArray(activeBk.layers)) {
        return activeBk;
      }
      var found = getLocalProjects().find(function (p) { return p && p.id === targetId; });
      // NEVER return a Stage-3 metadata-only stub (!Array.isArray(found.layers)) as a full project
      if (found && Array.isArray(found.layers) && !found._metadataStub) {
        return found;
      }
      return null;
    }

    function hasMetadataStub(targetId) {
      var found = getLocalProjects().find(function (p) { return p && p.id === targetId; });
      return Boolean(found && !Array.isArray(found.layers));
    }

    var db = await openDB();
    if (db) {
      return new Promise(function (resolve, reject) {
        var settled = false;
        function doneOk(val) {
          if (settled) return;
          settled = true;
          clearTimeout(safetyTimer);
          resolve(val);
        }
        function doneErr(err) {
          if (settled) return;
          settled = true;
          clearTimeout(safetyTimer);
          var fallback = getLocalBackup(id);
          if (fallback) {
            resolve(stripDeadBlobUrls(fallback));
          } else {
            reject(err || new Error('IndexedDB getProject failed'));
          }
        }

        var safetyTimer = setTimeout(function () {
          var fallback = getLocalBackup(id);
          if (fallback) {
            doneOk(stripDeadBlobUrls(fallback));
          } else if (hasMetadataStub(id)) {
            doneErr(new Error('IndexedDB getProject timed out after 4000ms'));
          } else {
            doneOk(null);
          }
        }, 4000);

        try {
          var tx = db.transaction('projects', 'readonly');
          var store = tx.objectStore('projects');
          var req = store.get(id);
          req.onsuccess = function () {
            if (_deletedIds.has(id) || _deletedIds.has(String(id).trim())) {
              doneOk(null);
              return;
            }
            var idbProj = req.result || null;
            if (idbProj) {
              var activeBk = getActiveBackup(id);
              if (
                activeBk &&
                Array.isArray(activeBk.layers) &&
                _toTimestampMs(activeBk.updatedAt) > _toTimestampMs(idbProj.updatedAt)
              ) {
                doneOk(stripDeadBlobUrls(activeBk));
                return;
              }
              if (!Array.isArray(idbProj.layers)) {
                var lb = getLocalBackup(id);
                if (lb && Array.isArray(lb.layers)) {
                  doneOk(stripDeadBlobUrls(lb));
                  return;
                }
              }
              doneOk(stripDeadBlobUrls(idbProj));
            } else {
              var found = getLocalBackup(id);
              doneOk(found ? stripDeadBlobUrls(found) : null);
            }
          };
          req.onerror = function () {
            doneErr(req.error || new Error('IndexedDB getProject request error'));
          };
          tx.onerror = function () {
            doneErr(tx.error || new Error('IndexedDB getProject transaction error'));
          };
          tx.onabort = function () {
            doneErr(tx.error || new Error('IndexedDB getProject transaction aborted'));
          };
        } catch (e) {
          doneErr(e);
        }
      });
    }

    var localFound = getLocalBackup(id);
    if (localFound) {
      return stripDeadBlobUrls(localFound);
    }
    if (typeof window !== 'undefined' && window.indexedDB && hasMetadataStub(id)) {
      throw new Error('IndexedDB unavailable while loading existing project');
    }
    return null;
  }

  /**
   * Helper: formats bytes into human-readable string (B, KB, MB, GB)
   * @param {number} bytes
   * @returns {string}
   */
  function formatBytes(bytes) {
    if (typeof bytes !== 'number' || isNaN(bytes) || bytes <= 0) return '0 B';
    var units = ['B', 'KB', 'MB', 'GB', 'TB'];
    var k = 1024;
    var i = Math.floor(Math.log(bytes) / Math.log(k));
    if (i >= units.length) i = units.length - 1;
    if (i === 0) return bytes + ' B';
    var val = bytes / Math.pow(k, i);
    var formatted = val >= 100 ? Math.round(val) : parseFloat(val.toFixed(1));
    return formatted + ' ' + units[i];
  }

  var _KEEP_LAYER_UNDERSCORE_KEYS = {
    _userResized: true,
    _userTrimmed: true,
    _defaultEasing: true,
    _defaultEasingConfig: true
  };

  function _isNonCloneableRuntimeValue(v) {
    if (typeof v === 'function' || typeof v === 'symbol') return true;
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
    return false;
  }

  function prepareProjectForStorage(p) {
    if (!p) return p;
    var pClone = {};
    var pKeys = Object.keys(p);
    for (var pi = 0; pi < pKeys.length; pi++) {
      var pk = pKeys[pi];
      if (pk === 'cache' || pk === 'previewCache' || pk === 'renderedFrames') continue;
      if (_isNonCloneableRuntimeValue(p[pk])) continue;
      pClone[pk] = p[pk];
    }
    if (pClone.previewUrl && typeof pClone.previewUrl === 'string' && pClone.previewUrl.startsWith('blob:')) pClone.previewUrl = '';
    if (pClone.thumbnail && typeof pClone.thumbnail === 'string' && pClone.thumbnail.startsWith('blob:')) pClone.thumbnail = '';

    var visitedLayers = new Set();
    function cleanLayerRecursive(l) {
      if (!l || typeof l !== 'object') return null;
      if (visitedLayers.has(l)) return null;
      visitedLayers.add(l);

      var lClone = {};
      var lKeys = Object.keys(l);
      for (var li = 0; li < lKeys.length; li++) {
        var lk = lKeys[li];
        if (lk === 'cache' || lk === 'previewCache' || lk === 'renderedFrames' || lk === 'videoFrames' || lk === 'extractedFrames') continue;
        if (lk.startsWith('_') && !_KEEP_LAYER_UNDERSCORE_KEYS[lk]) continue;
        var val = l[lk];
        if (_isNonCloneableRuntimeValue(val)) continue;
        lClone[lk] = val;
      }
      if (lClone.dataUrl && typeof lClone.dataUrl === 'string' && lClone.dataUrl.startsWith('blob:')) lClone.dataUrl = '';
      if (lClone.thumbUrl && typeof lClone.thumbUrl === 'string' && lClone.thumbUrl.startsWith('blob:')) lClone.thumbUrl = '';
      if (lClone.fillMediaUrl && typeof lClone.fillMediaUrl === 'string' && lClone.fillMediaUrl.startsWith('blob:')) lClone.fillMediaUrl = '';
      if (Array.isArray(l.layers)) {
        lClone.layers = l.layers.map(cleanLayerRecursive).filter(Boolean);
      }
      return lClone;
    }

    if (Array.isArray(p.layers)) {
      pClone.layers = p.layers.map(cleanLayerRecursive).filter(Boolean);
    }
    return pClone;
  }

  /**
   * Saves or updates a project object
   * @param {Object} project
   */
  async function saveProject(project) {
    if (!project || !project.id) return;
    _deletedIds.delete(project.id);
    _deletedIds.delete(String(project.id).trim());
    _saveDeletedIds();
    project.updatedAt = new Date().toISOString();

    // Prepare non-mutating copy for persistence (live project retains active blob: in memory)
    var storageProject = prepareProjectForStorage(project);

    // Default or update JSON size if missing or legacy '12 KB'
    if (!project.size || project.size === '12 KB') {
      try {
        var str = JSON.stringify(storageProject);
        var b = (typeof Blob !== 'undefined') ? new Blob([str]).size : str.length;
        project.size = formatBytes(b);
        project.sizeBytes = b;
        storageProject.size = project.size;
        storageProject.sizeBytes = b;
      } catch (_) {}
    }

    // Native Disk Storage (Standalone): write directly to user's chosen folder, skip WebView IndexedDB
    var ns = getNativeStorage();
    if (ns && typeof ns.saveProject === 'function') {
      try {
        await ns.saveProject(storageProject);
      } catch (nsErr) {
        console.error('[FishDatabase] Native saveProject error:', nsErr);
        if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
          window.showToast('Gagal menyimpan proyek ke database: penyimpanan penuh atau terkunci.', 'error');
        }
        throw nsErr;
      }
      window.dispatchEvent(new CustomEvent('fish-db-projects-updated', { detail: { action: 'save', project: project } }));
      return project;
    }

    // 1. Sync to localStorage
    var list = getLocalProjects();
    var idx = list.findIndex(function (p) { return p.id === project.id; });
    if (idx >= 0) {
      list[idx] = storageProject;
    } else {
      list.unshift(storageProject);
    }
    saveLocalProjects(list);
    try {
      localStorage.setItem('oft_active_project_backup_' + project.id, JSON.stringify(storageProject));
    } catch (_) {}

    // 2. Sync to IndexedDB with persistence guarantee
    var db = await openDB();
    if (db) {
      await new Promise(function (resolve, reject) {
        var isDone = false;
        function finish() {
          if (isDone) return;
          isDone = true;
          clearTimeout(safetyTimer);
          window.dispatchEvent(new CustomEvent('fish-db-projects-updated', { detail: { action: 'save', project: project } }));
          resolve(project);
        }
        function fail(err) {
          if (isDone) return;
          isDone = true;
          clearTimeout(safetyTimer);
          console.error('[FishDatabase] saveProject IndexedDB error:', err);
          if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
            window.showToast('Gagal menyimpan proyek ke database: penyimpanan penuh atau terkunci.', 'error');
          }
          reject(err || new Error('Failed to save project to IndexedDB'));
        }
        var safetyTimer = setTimeout(function () {
          fail(new Error('IndexedDB saveProject timed out after 5000ms'));
        }, 5000);
        try {
          var tx = db.transaction('projects', 'readwrite');
          var store = tx.objectStore('projects');
          tx.oncomplete = finish;
          tx.onerror = function (e) {
            try { if (e && e.preventDefault) e.preventDefault(); } catch (_) {}
            fail(tx.error || (req && req.error) || e);
          };
          tx.onabort = function (e) {
            fail(tx.error || (req && req.error) || e || new Error('IndexedDB saveProject transaction aborted'));
          };
          var req = store.put(storageProject);
          if (req) {
            req.onerror = function (e) {
              try { if (e && e.preventDefault) e.preventDefault(); } catch (_) {}
              fail(req.error || e);
            };
          }
        } catch (e) {
          fail(e);
        }
      });
    } else if (typeof window !== 'undefined' && window.indexedDB) {
      var dbOpenErr = new Error('IndexedDB unavailable for saveProject');
      console.error('[FishDatabase] saveProject error:', dbOpenErr);
      if (typeof window.showToast === 'function') {
        window.showToast('Gagal menyimpan proyek ke database: penyimpanan penuh atau terkunci.', 'error');
      }
      throw dbOpenErr;
    } else {
      window.dispatchEvent(new CustomEvent('fish-db-projects-updated', { detail: { action: 'save', project: project } }));
    }

    return project;
  }

  /**
   * Updates only the size attributes of a project silently without re-firing update events
   * @param {string} projectId
   * @param {string} formatted
   * @param {number} bytes
   * @returns {Promise<boolean>}
   */
  async function updateProjectSize(projectId, formatted, bytes) {
    if (!projectId || !formatted || _deletedIds.has(projectId) || _deletedIds.has(String(projectId).trim())) return false;

    // 1. Update in-memory / localStorage
    var list = getLocalProjects();
    var found = list.find(function (p) { return p.id === projectId; });
    if (!found) return false; // Project was deleted, never re-insert!

    found.size = formatted;
    if (typeof bytes === 'number') found.sizeBytes = bytes;
    saveLocalProjects(list);

    // 2. Update in IndexedDB
    var db = await openDB();
    if (db && db.objectStoreNames.contains('projects')) {
      return new Promise(function (resolve) {
        var isDone = false;
        function finish(val) {
          if (isDone) return;
          isDone = true;
          clearTimeout(safetyTimer);
          resolve(val);
        }
        var safetyTimer = setTimeout(function () { finish(false); }, 1500);

        try {
          var tx = db.transaction('projects', 'readwrite');
          var store = tx.objectStore('projects');
          var req = store.get(projectId);
          req.onsuccess = function () {
            if (_deletedIds.has(projectId) || _deletedIds.has(String(projectId).trim())) {
              finish(false);
              return;
            }
            var prj = req.result;
            if (prj) {
              prj.size = formatted;
              if (typeof bytes === 'number') prj.sizeBytes = bytes;
              var putReq = store.put(prj);
              if (putReq) {
                putReq.onsuccess = function () { finish(true); };
              }
            }
            tx.oncomplete = function () { finish(true); };
            tx.onerror = function () { finish(false); };
          };
          req.onerror = function () { finish(false); };
        } catch (_) {
          finish(false);
        }
      });
    }
    return true;
  }

  /**
   * Computes the true total storage footprint of a project
   * including project JSON metadata, media blobs in FishStudioDB,
   * and extracted video frame caches in FishFrameCacheDB.
   * @param {string} projectId
   * @returns {Promise<{ bytes: number, formatted: string, breakdown: { jsonBytes: number, mediaBytes: number, cacheBytes: number, jsonFormatted: string, mediaFormatted: string, cacheFormatted: string } }>}
   */
  async function getProjectTotalSize(projectId) {
    var emptyResult = {
      bytes: 0,
      formatted: '0 B',
      breakdown: {
        jsonBytes: 0,
        mediaBytes: 0,
        cacheBytes: 0,
        jsonFormatted: '0 B',
        mediaFormatted: '0 B',
        cacheFormatted: '0 B'
      }
    };
    if (!projectId) return emptyResult;

    var project = null;
    try {
      project = await getProject(projectId);
    } catch (_) {
      return emptyResult;
    }
    if (!project) return emptyResult;

    // 1. Base Project JSON footprint
    var jsonBytes = 0;
    try {
      var jsonStr = JSON.stringify(project);
      jsonBytes = (typeof Blob !== 'undefined')
        ? new Blob([jsonStr]).size
        : (typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(jsonStr).length : jsonStr.length);
    } catch (_) {}

    // 2. Media items footprint in FishStudioDB (avoiding unnecessary blob URL hydration)
    var mediaList = [];
    try {
      mediaList = await getProjectMedia(projectId, false);
    } catch (_) {}

    var mediaBytes = 0;
    var sourceKeys = new Set();

    if (Array.isArray(mediaList)) {
      for (var i = 0; i < mediaList.length; i++) {
        var m = mediaList[i];
        if (!m) continue;
        if (m.id) sourceKeys.add(m.id);

        var itemSize = 0;
        if (m.blob && typeof m.blob.size === 'number') {
          itemSize += m.blob.size;
        } else if (typeof m.size === 'number' && m.size > 0) {
          itemSize += m.size;
        } else if (typeof m.dataUrl === 'string' && m.dataUrl.startsWith('data:')) {
          var commaIdx = m.dataUrl.indexOf(',');
          var b64Data = commaIdx >= 0 ? m.dataUrl.substring(commaIdx + 1) : m.dataUrl;
          itemSize += Math.round((b64Data.length * 3) / 4);
        }

        if (m.thumbBlob && typeof m.thumbBlob.size === 'number') {
          itemSize += m.thumbBlob.size;
        }

        // Add media metadata JSON overhead (strictly excluding binary buffers & 3D geometry payloads)
        try {
          var mMeta = Object.assign({}, m);
          delete mMeta.blob;
          delete mMeta.thumbBlob;
          delete mMeta.buffer;
          delete mMeta.thumbBuffer;
          delete mMeta.modelData;
          if (mMeta.dataUrl && mMeta.dataUrl.length > 200) mMeta.dataUrl = '';
          if (mMeta.thumbUrl && mMeta.thumbUrl.length > 200) mMeta.thumbUrl = '';
          var metaStr = JSON.stringify(mMeta);
          itemSize += (typeof Blob !== 'undefined') ? new Blob([metaStr]).size : metaStr.length;
        } catch (_) {}

        mediaBytes += itemSize;
      }
    }

    // Collect layer-specific sourceKeys from project layers
    if (project && Array.isArray(project.layers)) {
      project.layers.forEach(function (layer) {
        if (!layer) return;
        if (layer.mediaId) sourceKeys.add(layer.mediaId);
        if (layer.id) {
          sourceKeys.add(layer.id);
          sourceKeys.add('src_' + layer.id);
        }
        if (layer.name) {
          sourceKeys.add(layer.name);
        }
        if (layer.dataUrl && typeof layer.dataUrl === 'string' && !layer.dataUrl.startsWith('blob:') && layer.dataUrl.length < 500) {
          sourceKeys.add(layer.dataUrl);
        }
      });
    }

    // 3. Extracted frame cache footprint in FishFrameCacheDB
    var cacheBytes = 0;
    if (sourceKeys.size > 0 && typeof indexedDB !== 'undefined') {
      var shouldCheckCache = true;
      if (typeof indexedDB.databases === 'function') {
        try {
          var dbs = await indexedDB.databases();
          var hasFrameDb = dbs && dbs.some(function (d) { return d && d.name === 'FishFrameCacheDB'; });
          if (!hasFrameDb) shouldCheckCache = false;
        } catch (_) {}
      }

      if (shouldCheckCache) {
        cacheBytes = await new Promise(function (resolve) {
          var isFinished = false;
          function finish(val) {
            if (isFinished) return;
            isFinished = true;
            clearTimeout(safetyTimer);
            resolve(val);
          }
          var safetyTimer = setTimeout(function () { finish(0); }, 450);

          try {
            var req = indexedDB.open('FishFrameCacheDB');

            req.onsuccess = function (e) {
              var frameDb = e.target.result;
              if (!frameDb || !frameDb.objectStoreNames.contains('frames')) {
                if (frameDb) {
                  try { frameDb.close(); } catch (_) {}
                }
                finish(0);
                return;
              }

              try {
                var tx = frameDb.transaction('frames', 'readonly');
                var store = tx.objectStore('frames');
                var totalFrameBytes = 0;
                var visitedPrimaryKeys = new Set();

                if (store.indexNames && store.indexNames.contains('sourceKey')) {
                  var idx = store.index('sourceKey');
                  var keysArr = Array.from(sourceKeys);
                  var pending = keysArr.length;

                  if (pending === 0) {
                    try { frameDb.close(); } catch (_) {}
                    finish(0);
                    return;
                  }

                  keysArr.forEach(function (sKey) {
                    try {
                      var cursorReq = idx.openCursor(IDBKeyRange.only(sKey));
                      cursorReq.onsuccess = function (ce) {
                        var cursor = ce.target.result;
                        if (cursor) {
                          var rec = cursor.value;
                          var pKey = cursor.primaryKey || (rec && rec.key);
                          if (pKey && !visitedPrimaryKeys.has(pKey)) {
                            visitedPrimaryKeys.add(pKey);
                            if (rec && rec.blob && typeof rec.blob.size === 'number') {
                              totalFrameBytes += rec.blob.size;
                            } else if (rec && typeof rec.size === 'number') {
                              totalFrameBytes += rec.size;
                            } else if (rec && rec.dataUrl && typeof rec.dataUrl === 'string') {
                              totalFrameBytes += rec.dataUrl.length;
                            }
                          }
                          cursor.continue();
                        } else {
                          pending--;
                          if (pending <= 0) {
                            try { frameDb.close(); } catch (_) {}
                            finish(totalFrameBytes);
                          }
                        }
                      };
                      cursorReq.onerror = function () {
                        pending--;
                        if (pending <= 0) {
                          try { frameDb.close(); } catch (_) {}
                          finish(totalFrameBytes);
                        }
                      };
                    } catch (_) {
                      pending--;
                      if (pending <= 0) {
                        try { frameDb.close(); } catch (_) {}
                        finish(totalFrameBytes);
                      }
                    }
                  });
                } else {
                  // Fallback: iterate all records
                  var curReq = store.openCursor();
                  curReq.onsuccess = function (ce) {
                    var cursor = ce.target.result;
                    if (cursor) {
                      var rec = cursor.value;
                      if (rec && rec.sourceKey && sourceKeys.has(rec.sourceKey)) {
                        var pKey = cursor.primaryKey || rec.key;
                        if (pKey && !visitedPrimaryKeys.has(pKey)) {
                          visitedPrimaryKeys.add(pKey);
                          if (rec && rec.blob && typeof rec.blob.size === 'number') {
                            totalFrameBytes += rec.blob.size;
                          } else if (rec && typeof rec.size === 'number') {
                            totalFrameBytes += rec.size;
                          } else if (rec && rec.dataUrl && typeof rec.dataUrl === 'string') {
                            totalFrameBytes += rec.dataUrl.length;
                          }
                        }
                      }
                      cursor.continue();
                    } else {
                      try { frameDb.close(); } catch (_) {}
                      finish(totalFrameBytes);
                    }
                  };
                  curReq.onerror = function () {
                    try { frameDb.close(); } catch (_) {}
                    finish(totalFrameBytes);
                  };
                }
              } catch (err) {
                try { frameDb.close(); } catch (_) {}
                finish(0);
              }
            };
            req.onerror = function () { finish(0); };
            req.onblocked = function () { finish(0); };
          } catch (_) {
            resolve(0);
          }
        });
      }
    }

    var totalBytes = jsonBytes + mediaBytes + cacheBytes;
    var formatted = formatBytes(totalBytes);

    return {
      bytes: totalBytes,
      formatted: formatted,
      breakdown: {
        jsonBytes: jsonBytes,
        mediaBytes: mediaBytes,
        cacheBytes: cacheBytes,
        jsonFormatted: formatBytes(jsonBytes),
        mediaFormatted: formatBytes(mediaBytes),
        cacheFormatted: formatBytes(cacheBytes)
      }
    };
  }

  /**
   * Purges frame cache records belonging to specific source keys from FishFrameCacheDB
   * @param {Array<string>} keys
   * @returns {Promise<void>}
   */
  async function deleteProjectFrameCaches(keys) {
    if (!keys || keys.length === 0 || typeof indexedDB === 'undefined') return;
    return new Promise(function (resolve) {
      var settled = false;
      var done = function () {
        if (!settled) {
          settled = true;
          clearTimeout(safetyTimer);
          resolve();
        }
      };
      var safetyTimer = setTimeout(done, 800);

      try {
        var req = indexedDB.open('FishFrameCacheDB');
        req.onsuccess = function (e) {
          var db = e.target.result;
          if (!db || !db.objectStoreNames.contains('frames')) {
            if (db) try { db.close(); } catch (_) {}
            done();
            return;
          }
          try {
            var tx = db.transaction('frames', 'readwrite');
            var store = tx.objectStore('frames');
            var pending = keys.length;
            if (store.indexNames && store.indexNames.contains('sourceKey')) {
              var idx = store.index('sourceKey');
              keys.forEach(function (sKey) {
                try {
                  var curReq = idx.openKeyCursor(IDBKeyRange.only(sKey));
                  curReq.onsuccess = function (ce) {
                    var cursor = ce.target.result;
                    if (cursor) {
                      store.delete(cursor.primaryKey);
                      cursor.continue();
                    } else {
                      pending--;
                      if (pending <= 0) {
                        try { db.close(); } catch (_) {}
                        done();
                      }
                    }
                  };
                  curReq.onerror = function () {
                    pending--;
                    if (pending <= 0) {
                      try { db.close(); } catch (_) {}
                      done();
                    }
                  };
                } catch (_) {
                  pending--;
                  if (pending <= 0) {
                    try { db.close(); } catch (_) {}
                    done();
                  }
                }
              });
            } else {
              try { db.close(); } catch (_) {}
              done();
            }
          } catch (_) {
            try { db.close(); } catch (_) {}
            done();
          }
        };
        req.onerror = function () { done(); };
        req.onblocked = function () { done(); };
      } catch (_) {
        done();
      }
    });
  }

  /**
   * Creates a new project with given configuration
   * @param {Object} options
   */
  async function createProject(options) {
    options = options || {};
    var timestamp = Date.now();
    var id = options.id || ('prj_' + timestamp + '_' + Math.random().toString(36).substring(2, 6));
    var nowIso = new Date().toISOString();

    var project = {
      id: id,
      name: (options.name || 'New Project').trim().replace(/[\/\\?%*:|"<>]/g, '_'),
      aspectRatio: options.aspectRatio || '16:9',
      resolution: options.resolution || '1080p',
      fps: options.fps ? String(options.fps) : '60',
      bgColor: options.bgColor || 'transparent',
      size: '1.2 KB',
      createdAt: nowIso,
      layers: Array.isArray(options.layers) ? options.layers : []
    };

    try {
      var str = JSON.stringify(project);
      var b = (typeof Blob !== 'undefined') ? new Blob([str]).size : str.length;
      project.size = formatBytes(b);
      project.sizeBytes = b;
    } catch (_) {}

    await saveProject(project);
    return project;
  }

  /**
   * Clones an existing project
   * @param {string} id
   */
  async function duplicateProject(id) {
    var source = await getProject(id);
    if (!source) return null;

    var timestamp = Date.now();
    var newId = 'prj_' + timestamp + '_' + Math.random().toString(36).substring(2, 6);
    var nowIso = new Date().toISOString();

    var clone = JSON.parse(JSON.stringify(source));
    clone.id = newId;
    clone.name = source.name + '_Copy';
    clone.createdAt = nowIso;
    clone.updatedAt = nowIso;

    await saveProject(clone);
    return clone;
  }

  /**
   * Renames an existing project
   * @param {string} id
   * @param {string} newName
   */
  async function renameProject(id, newName) {
    var target = await getProject(id);
    if (!target) return null;

    var sanitized = (newName || '').trim().replace(/[\s\/\\?%*:|"<>]/g, '_');
    if (!sanitized) sanitized = 'Project_' + Date.now();

    target.name = sanitized;
    target.updatedAt = new Date().toISOString();

    await saveProject(target);
    return target;
  }

  // ==========================================================================
  // MEDIA STORAGE METHODS (Per-Project Local Storage & Lifecycle)
  // ==========================================================================
  function getLocalMedia() {
    try {
      var raw = localStorage.getItem(MEDIA_KEY);
      if (!raw) return [];
      var list = JSON.parse(raw);
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function saveLocalMedia(list) {
    if (!list || !Array.isArray(list)) return;
    try {
      var sanitized = list.map(function (m) {
        if (!m) return null;
        var clone = Object.assign({}, m);
        delete clone.blob;
        delete clone.thumbBlob;
        delete clone.buffer;
        delete clone.thumbBuffer;
        delete clone.modelData;
        if (clone.dataUrl && (clone.dataUrl.startsWith('data:') || clone.dataUrl.startsWith('blob:') || clone.dataUrl.length > 200)) {
          clone.dataUrl = ''; // Keep binary data strictly in IndexedDB
        }
        if (clone.thumbUrl && (clone.thumbUrl.startsWith('data:') || clone.thumbUrl.startsWith('blob:') || clone.thumbUrl.length > 200)) {
          clone.thumbUrl = '';
        }
        return clone;
      }).filter(Boolean);
      localStorage.setItem(MEDIA_KEY, JSON.stringify(sanitized));
    } catch (e) {
      try {
        localStorage.removeItem(MEDIA_KEY);
      } catch (_) {}
    }
  }

  function hydrateMediaItemBlobs(m) {
    if (!m) return m;
    if (m.buffer) {
      try {
        m.blob = new Blob([m.buffer], { type: m.mimeType || '' });
        m.dataUrl = URL.createObjectURL(m.blob);
      } catch (_) {}
    } else if (m.blob) {
      try {
        m.dataUrl = URL.createObjectURL(m.blob);
      } catch (_) {}
    } else if (m.dataUrl && typeof m.dataUrl === 'string' && m.dataUrl.startsWith('blob:')) {
      m.dataUrl = '';
    }

    if (m.thumbBuffer) {
      try {
        m.thumbBlob = new Blob([m.thumbBuffer], { type: 'image/jpeg' });
        m.thumbUrl = URL.createObjectURL(m.thumbBlob);
      } catch (_) {}
    } else if (m.thumbBlob) {
      try {
        m.thumbUrl = URL.createObjectURL(m.thumbBlob);
      } catch (_) {}
    } else if (m.thumbUrl && typeof m.thumbUrl === 'string' && m.thumbUrl.startsWith('blob:')) {
      m.thumbUrl = '';
    }
    return m;
  }

  /**
   * Saves a media item into IndexedDB with localStorage fallback
   * @param {Object} mediaItem { id, projectId, name, type, mimeType, size, dataUrl, createdAt }
   */
  async function saveMedia(mediaItem) {
    if (!mediaItem || !mediaItem.id || !mediaItem.projectId) return null;
    mediaItem.createdAt = mediaItem.createdAt || new Date().toISOString();

    var ns = getNativeStorage();
    if (ns && typeof ns.saveMedia === 'function') {
      return await ns.saveMedia(mediaItem);
    }

    var isSafari = typeof navigator !== 'undefined' &&
      /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent || '');

    // 1. Convert binary blobs to ArrayBuffer for durable storage across reloads when needed.
    // Safari WebKit has a bug where Blobs stored directly in IndexedDB can become detached on reload.
    // On Firefox/Chromium, native File/Blob objects are stored zero-copy by IndexedDB without blocking RAM.
    var buffer = mediaItem.buffer || null;
    if (!buffer && mediaItem.blob && typeof mediaItem.blob.arrayBuffer === 'function' && (isSafari || !(mediaItem.blob instanceof Blob))) {
      try {
        buffer = await mediaItem.blob.arrayBuffer();
        mediaItem.buffer = buffer;
      } catch (_) {}
    }
    if (!buffer && mediaItem.dataUrl && typeof mediaItem.dataUrl === 'string' && mediaItem.dataUrl.startsWith('data:')) {
      try {
        var base64Part = mediaItem.dataUrl.split(',')[1];
        if (base64Part) {
          var binaryStr = atob(base64Part);
          var len = binaryStr.length;
          var bytes = new Uint8Array(len);
          for (var i = 0; i < len; i++) {
            bytes[i] = binaryStr.charCodeAt(i);
          }
          buffer = bytes.buffer;
          mediaItem.buffer = buffer;
        }
      } catch (_) {}
    }

    var thumbBuffer = mediaItem.thumbBuffer || null;
    if (!thumbBuffer && mediaItem.thumbBlob && typeof mediaItem.thumbBlob.arrayBuffer === 'function') {
      try {
        thumbBuffer = await mediaItem.thumbBlob.arrayBuffer();
        mediaItem.thumbBuffer = thumbBuffer;
      } catch (_) {}
    }

    var db = await openDB();

    function cleanupPartialMediaRecord(targetId, projId) {
      try {
        var list = getLocalMedia().filter(function (m) { return m && m.id !== targetId; });
        saveLocalMedia(list);
      } catch (_) {}
      _invalidateProjectMediaCache(projId);
      if (db && db.objectStoreNames.contains('media')) {
        try {
          var cleanTx = db.transaction('media', 'readwrite');
          cleanTx.objectStore('media').delete(targetId);
        } catch (_) {}
      }
    }

    if (db && db.objectStoreNames.contains('media')) {
      return new Promise(function (resolve, reject) {
        var isDone = false;
        var saveTimer = setTimeout(function () {
          if (isDone) return;
          isDone = true;
          console.warn('[FishDatabase] saveMedia still committing large media in background for:', mediaItem.name);
          // CRITICAL: Never call activeTx.abort() here! Large 60fps video files (90MB+) can take >4s
          // to commit to disk; aborting the transaction destroys the IndexedDB media record.
          resolve(mediaItem);
        }, 30000);

        function finish(item) {
          saveMetaToLocal(item);
          _invalidateProjectMediaCache(item.projectId);
          if (isDone) return;
          isDone = true;
          clearTimeout(saveTimer);
          resolve(item);
        }

        function failMediaSave(err) {
          cleanupPartialMediaRecord(mediaItem.id, mediaItem.projectId);
          if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
            window.showToast('Gagal menyimpan media "' + (mediaItem && mediaItem.name ? mediaItem.name : '') + '": ruang penyimpanan tidak cukup.', 'error');
          }
          if (isDone) return;
          isDone = true;
          clearTimeout(saveTimer);
          reject(err || new Error('Gagal menyimpan media ke database'));
        }

        try {
          var tx = db.transaction('media', 'readwrite');
          var store = tx.objectStore('media');
          var itemToStore = Object.assign({}, mediaItem);

          // Strip non-serializable DOM elements
          delete itemToStore.el;
          delete itemToStore.video;
          delete itemToStore.audio;
          delete itemToStore.img;

          if (isSafari) {
            delete itemToStore.blob;
            delete itemToStore.thumbBlob;
          } else if (mediaItem.blob instanceof Blob) {
            itemToStore.blob = mediaItem.blob;
          }

          if (buffer) {
            itemToStore.buffer = buffer;
          }

          if (thumbBuffer) {
            itemToStore.thumbBuffer = thumbBuffer;
          }

          // Never store massive redundant base64 dataUrls or transient blob: URLs in IndexedDB
          if (itemToStore.buffer || itemToStore.blob) {
            itemToStore.dataUrl = '';
          } else if (itemToStore.dataUrl && typeof itemToStore.dataUrl === 'string' && itemToStore.dataUrl.startsWith('blob:')) {
            itemToStore.dataUrl = '';
          }

          if (itemToStore.thumbBuffer) {
            itemToStore.thumbUrl = '';
          } else if (itemToStore.thumbUrl && typeof itemToStore.thumbUrl === 'string' && itemToStore.thumbUrl.startsWith('blob:')) {
            itemToStore.thumbUrl = '';
          }

          // Attach transaction completion handlers BEFORE issuing store request
          tx.oncomplete = function () {
            finish(mediaItem);
          };
          tx.onerror = function (err) {
            console.error('[FishDatabase] saveMedia tx.onerror for:', mediaItem.name, err);
            try { if (err && err.preventDefault) err.preventDefault(); } catch (_) {}
            failMediaSave(tx.error || (req && req.error) || err);
          };
          tx.onabort = function (err) {
            console.error('[FishDatabase] saveMedia tx.onabort for:', mediaItem.name, tx.error || err);
            failMediaSave(tx.error || (req && req.error) || err || new Error('IndexedDB saveMedia transaction aborted'));
          };

          var req = store.put(itemToStore);
          if (req) {
            req.onsuccess = function () {
              _invalidateProjectMediaCache(mediaItem.projectId);
            };
            req.onerror = function (err) {
              console.error('[FishDatabase] saveMedia req.onerror for:', mediaItem.name, err);
              try { if (err && err.preventDefault) err.preventDefault(); } catch (_) {}
              failMediaSave(req.error || err);
            };
          }
        } catch (e) {
          console.error('[FishDatabase] saveMedia exception for:', mediaItem.name, e);
          failMediaSave(e);
        }
      });
    }

    cleanupPartialMediaRecord(mediaItem.id, mediaItem.projectId);
    if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
      window.showToast('Gagal menyimpan media "' + (mediaItem && mediaItem.name ? mediaItem.name : '') + '": ruang penyimpanan tidak cukup.', 'error');
    }
    throw new Error('IndexedDB media store unavailable');

    function saveMetaToLocal(item) {
      try {
        var list = getLocalMedia();
        var clone = Object.assign({}, item);
        delete clone.blob; // Never keep binary blob in localStorage copy!
        delete clone.thumbBlob;
        delete clone.buffer;
        delete clone.thumbBuffer;
        delete clone.modelData; // Never serialize massive 3D geometry/textures into localStorage!
        clone.dataUrl = ''; // Full data kept safely in IndexedDB
        if (clone.thumbUrl && clone.thumbUrl.startsWith('blob:')) {
          clone.thumbUrl = '';
        }
        var idx = list.findIndex(function (m) { return m.id === clone.id; });
        if (idx >= 0) list[idx] = clone;
        else list.push(clone);
        saveLocalMedia(list);
      } catch (_) {}
    }
  }

  var _inFlightProjectMedia = new Map();

  function _invalidateProjectMediaCache(projectId) {
    if (projectId) {
      _inFlightProjectMedia.delete(projectId + '_1');
      _inFlightProjectMedia.delete(projectId + '_0');
    } else {
      _inFlightProjectMedia.clear();
    }
  }

  /**
   * Retrieves all media items for a specific project
   * Includes in-flight request deduplication to prevent saturated I/O on parallel loads.
   * @param {string} projectId
   * @param {boolean} [hydrateBlobs=true]
   * @returns {Promise<Array>}
   */
  async function getProjectMedia(projectId, hydrateBlobs) {
    if (hydrateBlobs === undefined) hydrateBlobs = true;
    if (!projectId) return [];

    var cacheKey = projectId + '_' + (hydrateBlobs ? '1' : '0');
    if (_inFlightProjectMedia.has(cacheKey)) {
      return _inFlightProjectMedia.get(cacheKey);
    }

    var ns = getNativeStorage();
    if (ns && typeof ns.listMedia === 'function') {
      var nativePromise = Promise.resolve().then(function () {
        return ns.listMedia(projectId, hydrateBlobs);
      });
      _inFlightProjectMedia.set(cacheKey, nativePromise);
      try {
        return await nativePromise;
      } finally {
        setTimeout(function () {
          if (_inFlightProjectMedia.get(cacheKey) === nativePromise) {
            _inFlightProjectMedia.delete(cacheKey);
          }
        }, 500);
      }
    }

    var queryPromise = (async function () {
      var db = await openDB();
      if (db && db.objectStoreNames.contains('media')) {
        return new Promise(function (resolve) {
          var isDone = false;
          var timer = setTimeout(function () {
            if (isDone) return;
            isDone = true;
            console.warn('[FishDatabase] getProjectMedia transaction timeout, returning fallback');
            var local = getLocalMedia().filter(function (m) { return m.projectId === projectId; });
            resolve(local);
          }, 15000);

          function finish(items) {
            if (isDone) return;
            isDone = true;
            clearTimeout(timer);
            resolve(items);
          }

          try {
            var tx = db.transaction('media', 'readonly');
            var store = tx.objectStore('media');
            var req;
            if (store.indexNames && store.indexNames.contains('projectId')) {
              var index = store.index('projectId');
              req = index.getAll(projectId);
            } else {
              req = store.getAll();
            }
            req.onsuccess = function () {
              var items = req.result || [];
              if (!store.indexNames || !store.indexNames.contains('projectId')) {
                items = items.filter(function (m) { return m && m.projectId === projectId; });
              }
              if (hydrateBlobs) {
                items.forEach(hydrateMediaItemBlobs);
              }
              // Merge any local metadata entries that were not yet in IndexedDB
              try {
                var localItems = getLocalMedia().filter(function (m) { return m && m.projectId === projectId; });
                if (localItems.length > 0) {
                  var existingIds = new Set(items.map(function (m) { return m.id; }));
                  localItems.forEach(function (lm) {
                    if (!existingIds.has(lm.id)) {
                      items.push(lm);
                    }
                  });
                }
              } catch (_) {}
              finish(items);
            };
            req.onerror = function () {
              var local = getLocalMedia().filter(function (m) { return m.projectId === projectId; });
              finish(local);
            };
            tx.onerror = function () {
              var local = getLocalMedia().filter(function (m) { return m.projectId === projectId; });
              finish(local);
            };
            tx.onabort = function () {
              var local = getLocalMedia().filter(function (m) { return m.projectId === projectId; });
              finish(local);
            };
          } catch (e) {
            var local = getLocalMedia().filter(function (m) { return m.projectId === projectId; });
            finish(local);
          }
        });
      }
      return getLocalMedia().filter(function (m) { return m.projectId === projectId; });
    })();

    _inFlightProjectMedia.set(cacheKey, queryPromise);

    try {
      return await queryPromise;
    } finally {
      setTimeout(function () {
        if (_inFlightProjectMedia.get(cacheKey) === queryPromise) {
          _inFlightProjectMedia.delete(cacheKey);
        }
      }, 500);
    }
  }

  /**
   * Retrieves a single media item by ID
   * @param {string} id
   * @param {boolean} [hydrateBlobs=true]
   * @returns {Promise<Object|null>}
   */
  async function getMedia(id, hydrateBlobs) {
    if (hydrateBlobs === undefined) hydrateBlobs = true;
    if (!id) return null;
    var ns = getNativeStorage();
    if (ns && typeof ns.getMedia === 'function') {
      return await ns.getMedia(id, hydrateBlobs);
    }
    var db = await openDB();
    if (db && db.objectStoreNames.contains('media')) {
      return new Promise(function (resolve) {
        var isDone = false;
        var timer = setTimeout(function () {
          if (isDone) return;
          isDone = true;
          var found = getLocalMedia().find(function (item) { return item.id === id; });
          resolve(found || null);
        }, 15000);

        try {
          var tx = db.transaction('media', 'readonly');
          var store = tx.objectStore('media');
          var req = store.get(id);
          req.onsuccess = function () {
            if (isDone) return;
            isDone = true;
            clearTimeout(timer);
            var m = req.result || null;
            if (m && hydrateBlobs) {
              hydrateMediaItemBlobs(m);
            }
            resolve(m);
          };
          req.onerror = function () {
            if (isDone) return;
            isDone = true;
            clearTimeout(timer);
            var found = getLocalMedia().find(function (item) { return item.id === id; });
            resolve(found || null);
          };
        } catch (_) {
          if (isDone) return;
          isDone = true;
          clearTimeout(timer);
          var found = getLocalMedia().find(function (item) { return item.id === id; });
          resolve(found || null);
        }
      });
    }
    var found = getLocalMedia().find(function (item) { return item.id === id; });
    return found || null;
  }

  /**
   * Returns ALL media items from IDB (no projectId filter).
   * Used for orphan detection / cloud project recovery.
   * @returns {Promise<Object[]>}
   */
  async function getAllMedia() {
    var ns = getNativeStorage();
    if (ns && typeof ns.listMedia === 'function') {
      return await ns.listMedia(null, true);
    }
    var db = await openDB();
    if (db && db.objectStoreNames.contains('media')) {
      return new Promise(function (resolve) {
        var isDone = false;
        var timer = setTimeout(function () {
          if (isDone) return;
          isDone = true;
          resolve(getLocalMedia());
        }, 15000);

        try {
          var tx = db.transaction('media', 'readonly');
          var store = tx.objectStore('media');
          var req = store.getAll();
          req.onsuccess = function () {
            if (isDone) return;
            isDone = true;
            clearTimeout(timer);
            var items = req.result || [];
            items.forEach(hydrateMediaItemBlobs);
            resolve(items);
          };
          req.onerror  = function () {
            if (isDone) return;
            isDone = true;
            clearTimeout(timer);
            resolve(getLocalMedia());
          };
        } catch (_) {
          if (isDone) return;
          isDone = true;
          clearTimeout(timer);
          resolve(getLocalMedia());
        }
      });
    }
    return getLocalMedia();
  }

  /**
   * Deletes a single media item by ID
   * @param {string} id
   * @returns {Promise<boolean>}
   */
  async function deleteMedia(id) {
    if (!id) return false;
    try { await deleteProjectFrameCaches([id]); } catch (_) {}

    var ns = getNativeStorage();
    if (ns && typeof ns.deleteMedia === 'function') {
      await ns.deleteMedia(id);
      return true;
    }

    // 1. Remove from local copy
    var list = getLocalMedia().filter(function (m) { return m.id !== id; });
    saveLocalMedia(list);

    // 2. Remove from IndexedDB
    var db = await openDB();
    if (db && db.objectStoreNames.contains('media')) {
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction('media', 'readwrite');
          var store = tx.objectStore('media');
          store.delete(id);
          tx.oncomplete = function () {
            _invalidateProjectMediaCache();
            resolve(true);
          };
          tx.onerror = function () {
            resolve(false);
          };
        } catch (e) {
          resolve(false);
        }
      });
    }
    return true;
  }

  /**
   * Deletes all media belonging to a specific project
   * @param {string} projectId
   * @returns {Promise<boolean>}
   */
  async function deleteProjectMedia(projectId) {
    if (!projectId) return false;
    var ns = getNativeStorage();
    if (ns && typeof ns.deleteProjectMedia === 'function') {
      await ns.deleteProjectMedia(projectId);
      return true;
    }
    var medias = getLocalMedia().filter(function (m) { return m.projectId === projectId; });

    var mediaIds = medias.map(function (m) { return m.id; }).filter(Boolean);
    if (mediaIds.length > 0) {
      try {
        await deleteProjectFrameCaches(mediaIds);
      } catch (_) {}
    }

    // 1. Purge from localStorage fallback
    var list = getLocalMedia().filter(function (m) { return m.projectId !== projectId; });
    saveLocalMedia(list);

    // 2. Await full completion in IndexedDB
    var db = await openDB();
    if (db && db.objectStoreNames.contains('media')) {
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction('media', 'readwrite');
          var store = tx.objectStore('media');
          if (store.indexNames && store.indexNames.contains('projectId')) {
            var index = store.index('projectId');
            var req = index.openCursor(IDBKeyRange.only(projectId));
            req.onsuccess = function (e) {
              var cursor = e.target.result;
              if (cursor) {
                cursor.delete();
                cursor.continue();
              }
            };
          } else {
            var req = store.openCursor();
            req.onsuccess = function (e) {
              var cursor = e.target.result;
              if (cursor) {
                if (cursor.value && cursor.value.projectId === projectId) {
                  cursor.delete();
                }
                cursor.continue();
              }
            };
          }
          tx.oncomplete = function () {
            resolve(true);
          };
          tx.onerror = function () {
            resolve(false);
          };
        } catch (e) {
          resolve(false);
        }
      });
    }
    return true;
  }

  /**
   * Clears all media across all projects
   * @returns {Promise<boolean>}
   */
  async function clearAllMedia() {
    var ns = getNativeStorage();
    if (ns && typeof ns.clearAllMedia === 'function') {
      await ns.clearAllMedia();
      return true;
    }
    saveLocalMedia([]);
    var db = await openDB();
    if (db && db.objectStoreNames.contains('media')) {
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction('media', 'readwrite');
          var store = tx.objectStore('media');
          store.clear();
          tx.oncomplete = function () {
            resolve(true);
          };
          tx.onerror = function () {
            resolve(false);
          };
        } catch (e) {
          resolve(false);
        }
      });
    }
    return true;
  }

  /**
   * Deletes a project by ID and cascades deletion to all its media and frame caches
   * @param {string} id
   * @returns {Promise<boolean>}
   */
  async function deleteProject(id) {
    if (!id) return false;
    var targetId = String(id).trim();
    _deletedIds.add(id);
    _deletedIds.add(targetId);
    _saveDeletedIds();

    var ns = getNativeStorage();
    if (ns && typeof ns.deleteProject === 'function') {
      await ns.deleteProject(id);
      if (typeof ns.deleteProjectMedia === 'function') {
        await ns.deleteProjectMedia(id);
      }
      try {
        window.dispatchEvent(new CustomEvent('fish-db-projects-updated', { detail: { action: 'delete', id: id } }));
      } catch (_) {}
      return true;
    }

    // 1. Immediately remove from localStorage for instant UI response
    var list = getLocalProjects();
    var filtered = list.filter(function (p) {
      return p && p.id !== id && String(p.id).trim() !== targetId;
    });
    saveLocalProjects(filtered);

    // Also purge emergency layers snapshot if it belonged to this project
    try {
      var emergencyRaw = localStorage.getItem('fishtool_emergency_layers');
      if (emergencyRaw) {
        var emergencyParsed = JSON.parse(emergencyRaw);
        if (emergencyParsed && (emergencyParsed.projectId === id || emergencyParsed.projectId === targetId)) {
          localStorage.removeItem('fishtool_emergency_layers');
        }
      }
    } catch (_) {}

    // Collect layer source keys to clear any cached frames (protected against hanging)
    var prj = null;
    try {
      prj = await Promise.race([
        getProject(id),
        new Promise(function (res) { setTimeout(function () { res(null); }, 350); })
      ]);
    } catch (_) {}

    var sourceKeys = [];
    if (prj && Array.isArray(prj.layers)) {
      prj.layers.forEach(function (l) {
        if (!l) return;
        if (l.mediaId) sourceKeys.push(l.mediaId);
        if (l.id) {
          sourceKeys.push(l.id);
          sourceKeys.push('src_' + l.id);
        }
        if (l.name) sourceKeys.push(l.name);
      });
    }

    // 2. Remove from IndexedDB directly and cleanly without cursor conflict
    try {
      var db = await openDB();
      if (db && db.objectStoreNames.contains('projects')) {
        await new Promise(function (resolve) {
          var safetyTimer = setTimeout(function () { resolve(false); }, 1500);
          try {
            var tx = db.transaction('projects', 'readwrite');
            var store = tx.objectStore('projects');

            // Direct delete by id and targetId
            try { store.delete(id); } catch (_) {}
            if (targetId !== id) {
              try { store.delete(targetId); } catch (_) {}
            }

            // Also delete if numeric key
            var numId = Number(targetId);
            if (!isNaN(numId)) {
              try { store.delete(numId); } catch (_) {}
            }

            tx.oncomplete = function () {
              clearTimeout(safetyTimer);
              resolve(true);
            };
            tx.onerror = function (e) {
              clearTimeout(safetyTimer);
              try { e.preventDefault(); } catch (_) {}
              resolve(false);
            };
            tx.onabort = function () {
              clearTimeout(safetyTimer);
              resolve(false);
            };
          } catch (e) {
            clearTimeout(safetyTimer);
            resolve(false);
          }
        });
      }
    } catch (_) {}

    // Dispatch update event immediately so UI re-renders without delay
    try {
      window.dispatchEvent(new CustomEvent('fish-db-projects-updated', { detail: { action: 'delete', id: id } }));
    } catch (_) {}

    // 3. Cascade delete all media and frame caches in background
    Promise.allSettled([
      deleteProjectMedia(id),
      sourceKeys.length > 0 ? deleteProjectFrameCaches(sourceKeys) : Promise.resolve()
    ]).catch(function (_) {});

    return true;
  }

  /**
   * Clears all projects, all associated media, and frame caches (database wipe)
   * @returns {Promise<boolean>}
   */
  async function clearProjects() {
    await clearAllMedia();
    var ns = getNativeStorage();
    if (ns && typeof ns.clearProjects === 'function') {
      await ns.clearProjects();
    }
    if (typeof indexedDB !== 'undefined') {
      try {
        var req = indexedDB.open('FishFrameCacheDB');
        req.onsuccess = function (e) {
          var db = e.target.result;
          if (db && db.objectStoreNames.contains('frames')) {
            try {
              var tx = db.transaction('frames', 'readwrite');
              tx.objectStore('frames').clear();
              tx.oncomplete = function () { try { db.close(); } catch (_) {} };
            } catch (_) {
              try { db.close(); } catch (_) {}
            }
          } else if (db) {
            try { db.close(); } catch (_) {}
          }
        };
      } catch (_) {}
    }
    saveLocalProjects([]);
    var db = await openDB();
    if (db && db.objectStoreNames.contains('projects')) {
      await new Promise(function (resolve) {
        try {
          var tx = db.transaction('projects', 'readwrite');
          var store = tx.objectStore('projects');
          store.clear();
          tx.oncomplete = function () {
            resolve(true);
          };
          tx.onerror = function () {
            resolve(false);
          };
        } catch (e) {
          resolve(false);
        }
      });
    }
    window.dispatchEvent(new CustomEvent('fish-db-projects-updated', { detail: { action: 'clear' } }));
    return true;
  }

  /**
   * Helper: converts data URL string to Blob (throws on malformed base64 or empty payload)
   */
  function dataUrlToBlob(dataUrl) {
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
      throw new Error('Invalid data URL format');
    }
    var commaIdx = dataUrl.indexOf(',');
    if (commaIdx < 0) {
      throw new Error('Malformed data URL: missing payload delimiter');
    }
    var header = dataUrl.substring(0, commaIdx);
    var payload = dataUrl.substring(commaIdx + 1);
    if (!payload) {
      throw new Error('Malformed data URL: empty payload');
    }
    var mimeMatch = header.match(/:(.*?)(?:;|$)/);
    var mime = (mimeMatch && mimeMatch[1]) ? mimeMatch[1] : 'application/octet-stream';
    var isBase64 = /;base64/i.test(header);
    if (isBase64) {
      var bstr = atob(payload.replace(/\s+/g, ''));
      var n = bstr.length;
      if (n === 0) {
        throw new Error('Malformed data URL: decoded 0 bytes');
      }
      var u8arr = new Uint8Array(n);
      while (n--) {
        u8arr[n] = bstr.charCodeAt(n);
      }
      return new Blob([u8arr], { type: mime });
    }
    var decoded = decodeURIComponent(payload);
    if (!decoded.length) {
      throw new Error('Malformed data URL: decoded 0 bytes');
    }
    return new Blob([decoded], { type: mime });
  }

  /**
   * Helper: triggers native file download
   */
  function downloadFile(filename, content, type) {
    var blob = new Blob([content], { type: type || 'application/octet-stream' });
    if (window.OFTSNative && typeof window.OFTSNative.saveBlobStreamed === 'function') {
      return window.OFTSNative.saveBlobStreamed(blob, filename);
    }
    if (typeof window.saveBlobViaNativeBridge === 'function' && window.AndroidBridge) {
      window.saveBlobViaNativeBridge(blob, filename, type || 'application/octet-stream');
      return;
    }
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 100);
  }

  /**
   * Sanitizes a project object specifically for .ofts export, stripping all runtime caches,
   * frame buffers, temporary canvas instances, and bloated base64 data URLs.
   */
  function sanitizeProjectForExport(project, mediaItems) {
    if (!project) return null;
    function safeCloneObj(val, seen) {
      if (!seen) seen = new WeakSet();
      if (!val || typeof val !== 'object') return val;
      if (seen.has(val)) return undefined;
      seen.add(val);
      if (Array.isArray(val)) {
        var arr = [];
        for (var i = 0; i < val.length; i++) {
          var item = safeCloneObj(val[i], seen);
          if (item !== undefined) arr.push(item);
        }
        return arr;
      }
      var out = {};
      var keys = Object.keys(val);
      for (var k = 0; k < keys.length; k++) {
        var key = keys[k];
        if (key.startsWith('_') && key !== '_userResized' && key !== '_userTrimmed' && key !== '_defaultEasing' && key !== '_defaultEasingConfig') continue;
        var pVal = safeCloneObj(val[key], seen);
        if (pVal !== undefined) out[key] = pVal;
      }
      return out;
    }

    var projectData = safeCloneObj(project) || {};

    // Strip project-level runtime caches and preview screenshots
    projectData.previewUrl = '';
    projectData.thumbnail = '';
    delete projectData.isImported;
    delete projectData.cache;
    delete projectData.previewCache;
    delete projectData.renderedFrames;
    delete projectData.videoFrames;
    delete projectData.extractedFrames;

    // Remove any internal _... keys from project root
    Object.keys(projectData).forEach(function (k) {
      if (k.startsWith('_')) delete projectData[k];
    });

    var mediaMap = new Map();
    if (Array.isArray(mediaItems)) {
      mediaItems.forEach(function (m) {
        if (m && m.id) mediaMap.set(m.id, m);
      });
    }

    var visitedClean = new Set();
    function cleanLayer(l) {
      if (!l || visitedClean.has(l) || (l.id && visitedClean.has(l.id))) return null;
      if (l.id) visitedClean.add(l.id);
      visitedClean.add(l);

      // 1. Strip all frame extraction caches, preview caches, and temporary canvas buffers
      delete l.cache;
      delete l.previewCache;
      delete l.renderedFrames;
      delete l.videoFrames;
      delete l.extractedFrames;
      delete l._cachedFrames;
      delete l._shapeBufferCanvas;
      delete l._precompBufferCanvas;
      delete l._fillBufferCanvas;
      delete l._textBufferCanvas;
      delete l._fillMediaImg;
      delete l._alphaHitCanvas;
      delete l._alphaHitCtx;
      delete l._canvasBounds;
      delete l._extractComplete;
      delete l._cachedStartSec;
      delete l._cachedEndSec;
      delete l._lastRenderedFrame;
      delete l._interpCache;
      delete l._interpCanvas;
      delete l._precompInterpBuf0;
      delete l._precompInterpBuf1;
      delete l._cutoutInterpCanvas;
      delete l._precompCacheProgress;
      delete l._precompCacheComplete;
      delete l._extractProgress;
      delete l._previewCache;

      // 2. Strip transient _... properties
      Object.keys(l).forEach(function (k) {
        if (k.startsWith('_') && k !== '_userResized' && k !== '_userTrimmed' && k !== '_defaultEasing' && k !== '_defaultEasingConfig') delete l[k];
      });

      // 3. Thumbnails are transient - strip them to avoid base64 bloat
      l.thumbUrl = '';

      // 4. Handle layer.dataUrl
      if (l.mediaId && mediaMap.has(l.mediaId)) {
        // Media already preserved in media/ folder; strip redundant base64 / blob URL
        l.dataUrl = '';
      } else if (l.dataUrl && (l.dataUrl.startsWith('data:') || l.dataUrl.startsWith('blob:'))) {
        if (l.dataUrl.startsWith('data:')) {
          // Embedded base64 asset without mediaId: extract into project media package so project.json stays tiny
          var blob = null;
          try { blob = dataUrlToBlob(l.dataUrl); } catch (_) { blob = null; }
          if (blob && blob.size > 0) {
            var newId = 'media_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
            var ext = l.type === 'video' ? 'mp4' : l.type === 'audio' ? 'mp3' : 'png';
            var safeName = (l.name || 'embedded_layer').replace(/[^a-zA-Z0-9._-]/g, '_') + '.' + ext;
            var extractedItem = {
              id: newId,
              projectId: project.id,
              name: safeName,
              type: l.type || 'image',
              mimeType: blob.type || (l.type === 'video' ? 'video/mp4' : 'image/png'),
              size: blob.size || 0,
              blob: blob,
              dataUrl: '',
              createdAt: new Date().toISOString()
            };
            mediaItems.push(extractedItem);
            mediaMap.set(newId, extractedItem);
            l.mediaId = newId;
          }
        }
        l.dataUrl = '';
      }

      // 5. Handle fillMediaUrl
      if (l.fillMediaId && mediaMap.has(l.fillMediaId)) {
        l.fillMediaUrl = '';
      } else if (l.fillMediaUrl && (l.fillMediaUrl.startsWith('data:') || l.fillMediaUrl.startsWith('blob:'))) {
        if (l.fillMediaUrl.startsWith('data:')) {
          var fillBlob = null;
          try { fillBlob = dataUrlToBlob(l.fillMediaUrl); } catch (_) { fillBlob = null; }
          if (fillBlob && fillBlob.size > 0) {
            var fillId = 'media_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
            var fillName = (l.fillMediaName || 'fill_media').replace(/[^a-zA-Z0-9._-]/g, '_') + '.png';
            var fillItem = {
              id: fillId,
              projectId: project.id,
              name: fillName,
              type: 'image',
              mimeType: fillBlob.type || 'image/png',
              size: fillBlob.size || 0,
              blob: fillBlob,
              dataUrl: '',
              createdAt: new Date().toISOString()
            };
            mediaItems.push(fillItem);
            mediaMap.set(fillId, fillItem);
            l.fillMediaId = fillId;
          }
        }
        l.fillMediaUrl = '';
      }

      // 6. Recursively clean precomp children
      if (Array.isArray(l.layers)) {
        l.layers = l.layers.map(cleanLayer).filter(Boolean);
      }

      return l;
    }

    if (Array.isArray(projectData.layers)) {
      projectData.layers = projectData.layers.map(cleanLayer).filter(Boolean);
    }

    return projectData;
  }

  /**
   * Exports a project package metadata and media files list
   * @param {string} projectId
   * @returns {Promise<{folderName: string, projectJson: string, mediaItems: Array}>}
   */
  async function exportProjectPackage(projectId) {
    if (!projectId) return null;
    var project = await getProject(projectId);
    if (!project) return null;
    var mediaItems = (await getProjectMedia(projectId)) || [];

    // 1. Supplement with in-memory session media items from window._activeMediaMap
    if (typeof window !== 'undefined' && window._activeMediaMap) {
      window._activeMediaMap.forEach(function (activeItem, id) {
        if (activeItem && (activeItem.projectId === projectId || !activeItem.projectId)) {
          var existingIdx = mediaItems.findIndex(function (m) { return m && m.id === id; });
          if (existingIdx >= 0) {
            var ex = mediaItems[existingIdx];
            if (!ex.blob && activeItem.blob) ex.blob = activeItem.blob;
            if (!ex.buffer && activeItem.buffer) ex.buffer = activeItem.buffer;
            if (!ex.dataUrl && activeItem.dataUrl) ex.dataUrl = activeItem.dataUrl;
            if (!ex.modelData && activeItem.modelData) ex.modelData = activeItem.modelData;
            if (!ex.thumbUrl && activeItem.thumbUrl) ex.thumbUrl = activeItem.thumbUrl;
          } else {
            mediaItems.push(Object.assign({}, activeItem));
          }
        }
      });
    }

    // 2. Also check if any layer in project references a mediaId not in mediaItems
    var mediaMap = new Map();
    mediaItems.forEach(function (m) { if (m && m.id) mediaMap.set(m.id, m); });

    var layersToCheck = [];
    if (Array.isArray(project.layers)) {
      var visitedCollect = new Set();
      var collectLayers = function (arr) {
        arr.forEach(function (l) {
          if (!l || visitedCollect.has(l) || (l.id && visitedCollect.has(l.id))) return;
          if (l.id) visitedCollect.add(l.id);
          visitedCollect.add(l);
          layersToCheck.push(l);
          if (Array.isArray(l.layers)) collectLayers(l.layers);
        });
      };
      collectLayers(project.layers);
    }

    var missingReferencedIds = new Set();
    var ensureReferencedMedia = async function (targetMediaId) {
      if (!targetMediaId || mediaMap.has(targetMediaId)) return;
      if (String(targetMediaId).startsWith('mtex_') || String(targetMediaId).startsWith('builtin_env:')) return;
      try {
        var directMedia = await getMedia(targetMediaId, true);
        if (directMedia) {
          mediaItems.push(directMedia);
          mediaMap.set(targetMediaId, directMedia);
          return;
        }
      } catch (_) {}
      missingReferencedIds.add(String(targetMediaId));
    };

    if (project && project.environmentMediaId) {
      await ensureReferencedMedia(project.environmentMediaId);
    }

    for (var i = 0; i < layersToCheck.length; i++) {
      var l = layersToCheck[i];
      await ensureReferencedMedia(l.mediaId);
      await ensureReferencedMedia(l.fillMediaId);
      await ensureReferencedMedia(l.modelMediaId);
      await ensureReferencedMedia(l.environmentMediaId);
      if (Array.isArray(l.materialSlots)) {
        for (var si = 0; si < l.materialSlots.length; si++) {
          var sl = l.materialSlots[si];
          if (sl && sl.mediaId) await ensureReferencedMedia(sl.mediaId);
        }
      }
    }

    // Sanitize project metadata & layers, extracting embedded base64 layers if any
    var projectData = sanitizeProjectForExport(project, mediaItems);
    projectData.isTemplate = true;

    // Assign safe, collision-free filenames for the media archive and manifest
    projectData.media = mediaItems.map(function (m, idx) {
      var safeName = (m.name || ('media_' + (m.id || idx))).replace(/[^a-zA-Z0-9._-]/g, '_');
      if (m.type === 'precomp') {
        return {
          id: m.id,
          name: m.name,
          type: 'precomp',
          groupType: m.groupType || 'normal',
          precompId: m.precompId || undefined,
          width: m.width || null,
          height: m.height || null,
          duration: m.duration || null,
          is3D: m.is3D !== undefined ? Boolean(m.is3D) : undefined,
          collapseTransformations: m.collapseTransformations !== undefined ? Boolean(m.collapseTransformations) : undefined,
          layers: Array.isArray(m.layers) ? m.layers : undefined,
          createdAt: m.createdAt
        };
      }
      var uniqueFilename = (m.type === '3d_model')
        ? ('media_' + m.id + '_' + safeName + '.fish3d.json')
        : ('media_' + m.id + '_' + safeName);
      m.archiveFilename = uniqueFilename;
      return {
        id: m.id,
        name: m.name,
        type: m.type,
        mimeType: m.type === '3d_model' ? 'application/json' : (m.mimeType || ''),
        size: m.size || 0,
        width: m.width || null,
        height: m.height || null,
        duration: m.duration || null,
        createdAt: m.createdAt,
        filename: uniqueFilename
      };
    });

    // Bundle any global custom fonts used by text layers in this project
    if (typeof window !== 'undefined' && window.FishCustomFonts && typeof window.FishCustomFonts.getFontsUsedByProject === 'function') {
      try {
        var bundledFonts = await window.FishCustomFonts.getFontsUsedByProject(project);
        if (Array.isArray(bundledFonts) && bundledFonts.length > 0) {
          projectData.customFonts = bundledFonts;
        }
      } catch (_) {}
    }

    var jsonStr = JSON.stringify(projectData);
    return {
      folderName: (project.name || 'Project').replace(/[^a-zA-Z0-9._-]/g, '_'),
      projectJson: jsonStr,
      mediaItems: mediaItems,
      project: project,
      missingReferencedCount: missingReferencedIds.size
    };
  }

  /* --- OFTS Export Progress Modal Helpers --- */
  function showOFTSProgressModal(title, percent, stage) {
    if (typeof window !== 'undefined') {
      window.isExporting = true;
      if (typeof document !== 'undefined') document.body.classList.add('is-exporting');
      if (typeof window.pausePlayback === 'function') {
        try { window.pausePlayback(false); } catch (_) {}
      }
      if (window.FishTemplateEditor && typeof window.FishTemplateEditor.pause === 'function') {
        try { window.FishTemplateEditor.pause(); } catch (_) {}
      }
      if (typeof window.updatePlayButtonUI === 'function') {
        try { window.updatePlayButtonUI(); } catch (_) {}
      }
    }
    if (typeof document === 'undefined') return;
    var modal = document.getElementById('modal-ofts-progress');
    if (!modal) {
      modal = document.createElement('div');
      modal.className = 'modal-backdrop';
      modal.id = 'modal-ofts-progress';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-label', 'Export OFTS Progress');
      modal.innerHTML = '<div class="modal-card modal-progress-card" onclick="event.stopPropagation()">' +
        '<h3 class="modal-title modal-progress-title" id="ofts-progress-title">Exporting .ofts</h3>' +
        '<div class="modal-progress-track">' +
          '<div class="modal-progress-fill" id="ofts-progress-fill" style="width: 0%;"></div>' +
        '</div>' +
        '<div class="modal-progress-details">' +
          '<span class="modal-progress-percent" id="ofts-progress-percent">0%</span>' +
          '<span class="modal-progress-status" id="ofts-progress-status">Preparing...</span>' +
        '</div>' +
      '</div>';
      document.body.appendChild(modal);
    }

    var titleEl = document.getElementById('ofts-progress-title');
    var fillEl = document.getElementById('ofts-progress-fill');
    var percentEl = document.getElementById('ofts-progress-percent');
    var statusEl = document.getElementById('ofts-progress-status');

    if (titleEl) titleEl.textContent = title || 'Exporting .ofts';
    var clamped = Math.min(100, Math.max(0, percent || 0));
    if (fillEl) fillEl.style.width = clamped + '%';
    if (percentEl) percentEl.textContent = Math.round(clamped) + '%';
    if (statusEl) statusEl.textContent = stage || 'Preparing...';

    if (window.Modal && typeof window.Modal.open === 'function') {
      window.Modal.open(modal);
    } else {
      modal.classList.add('is-active');
    }
  }

  function updateOFTSProgress(percent, stage) {
    if (typeof document === 'undefined') return;
    var fillEl = document.getElementById('ofts-progress-fill');
    var percentEl = document.getElementById('ofts-progress-percent');
    var statusEl = document.getElementById('ofts-progress-status');

    var clamped = Math.min(100, Math.max(0, percent));
    if (fillEl) fillEl.style.width = clamped + '%';
    if (percentEl) percentEl.textContent = Math.round(clamped) + '%';
    if (stage && statusEl) statusEl.textContent = stage;
  }

  function hideOFTSProgressModal() {
    if (typeof window !== 'undefined') {
      window.isExporting = false;
      if (typeof document !== 'undefined') document.body.classList.remove('is-exporting');
      if (typeof window.updatePlayButtonUI === 'function') {
        try { window.updatePlayButtonUI(); } catch (_) {}
      }
    }
    if (typeof document === 'undefined') return;
    var modal = document.getElementById('modal-ofts-progress');
    if (!modal) return;
    modal.classList.remove('is-active');
    if (window.Modal) {
      if (window.Modal.activeModal === modal) {
        window.Modal.close(false);
      }
    }
  }

  if (typeof window !== 'undefined') {
    window.showOFTSProgressModal = showOFTSProgressModal;
    window.updateOFTSProgress = updateOFTSProgress;
    window.hideOFTSProgressModal = hideOFTSProgressModal;
  }

  function _toPlainArray(v) {
    if (!v) return null;
    if (Array.isArray(v)) return v;
    if (ArrayBuffer.isView(v)) return Array.from(v);
    return null;
  }

  function _serialize3DModelPayload(rec) {
    var md = rec && rec.modelData;
    if (!md) return null;
    var rigOut = null;
    if (md.rig) {
      rigOut = {
        nodes: md.rig.nodes || [],
        boneNodeIdx: _toPlainArray(md.rig.boneNodeIdx) || [],
        boneOffsets: _toPlainArray(md.rig.boneOffsets) || [],
        cx: md.rig.cx || 0,
        cy: md.rig.cy || 0,
        cz: md.rig.cz || 0,
        invScale: md.rig.invScale || 1
      };
    }
    var animsOut = [];
    if (Array.isArray(md.animations)) {
      for (var ai = 0; ai < md.animations.length; ai++) {
        var clip = md.animations[ai];
        if (!clip) continue;
        var tracksOut = [];
        if (Array.isArray(clip.tracks)) {
          for (var ti = 0; ti < clip.tracks.length; ti++) {
            var tr = clip.tracks[ti];
            if (!tr) continue;
            var serializeCurve = function (c) {
              if (!c || !c.times || !c.values) return null;
              return { times: _toPlainArray(c.times), values: _toPlainArray(c.values) };
            };
            tracksOut.push({
              nodeIdx: tr.nodeIdx,
              prop: tr.prop,
              cx: serializeCurve(tr.cx),
              cy: serializeCurve(tr.cy),
              cz: serializeCurve(tr.cz)
            });
          }
        }
        animsOut.push({ name: clip.name || ('Clip ' + (ai + 1)), duration: clip.duration || 0, tracks: tracksOut });
      }
    }
    return JSON.stringify({
      format: 'fish3d-v1',
      name: rec.name || '3D Model',
      thumbUrl: rec.thumbUrl || '',
      modelData: {
        positions: _toPlainArray(md.positions) || [],
        normals: _toPlainArray(md.normals) || [],
        uvs: _toPlainArray(md.uvs) || [],
        groups: md.groups || [],
        slots: md.slots || [],
        textures: md.textures || {},
        vertexCount: md.vertexCount || 0,
        triangleCount: md.triangleCount || 0,
        basePositions: _toPlainArray(md.basePositions),
        baseNormals: _toPlainArray(md.baseNormals),
        skinIndices: _toPlainArray(md.skinIndices),
        skinWeights: _toPlainArray(md.skinWeights),
        rig: rigOut,
        animations: animsOut
      }
    });
  }

  function _deserialize3DModelPayload(rawText) {
    var parsed = JSON.parse(rawText);
    if (!parsed || !parsed.modelData) return null;
    var md = parsed.modelData;
    var rig = null;
    if (md.rig) {
      rig = {
        nodes: md.rig.nodes || [],
        boneNodeIdx: new Int32Array(md.rig.boneNodeIdx || []),
        boneOffsets: new Float32Array(md.rig.boneOffsets || []),
        cx: md.rig.cx || 0,
        cy: md.rig.cy || 0,
        cz: md.rig.cz || 0,
        invScale: md.rig.invScale || 1
      };
    }
    var animations = [];
    if (Array.isArray(md.animations)) {
      for (var ai = 0; ai < md.animations.length; ai++) {
        var clip = md.animations[ai];
        if (!clip) continue;
        var tracks = [];
        if (Array.isArray(clip.tracks)) {
          for (var ti = 0; ti < clip.tracks.length; ti++) {
            var tr = clip.tracks[ti];
            if (!tr) continue;
            var hydrateCurve = function (c) {
              if (!c || !c.times || !c.values) return null;
              return { times: new Float32Array(c.times), values: new Float32Array(c.values) };
            };
            tracks.push({
              nodeIdx: tr.nodeIdx,
              prop: tr.prop,
              cx: hydrateCurve(tr.cx),
              cy: hydrateCurve(tr.cy),
              cz: hydrateCurve(tr.cz)
            });
          }
        }
        animations.push({ name: clip.name || ('Clip ' + (ai + 1)), duration: clip.duration || 0, tracks: tracks });
      }
    }
    return {
      name: parsed.name || '3D Model',
      thumbUrl: parsed.thumbUrl || '',
      modelData: {
        positions: new Float32Array(md.positions || []),
        normals: new Float32Array(md.normals || []),
        uvs: new Float32Array(md.uvs || []),
        groups: md.groups || [],
        slots: md.slots || [],
        textures: md.textures || {},
        vertexCount: md.vertexCount || 0,
        triangleCount: md.triangleCount || 0,
        basePositions: md.basePositions ? new Float32Array(md.basePositions) : null,
        baseNormals: md.baseNormals ? new Float32Array(md.baseNormals) : null,
        skinIndices: md.skinIndices ? new Uint16Array(md.skinIndices) : null,
        skinWeights: md.skinWeights ? new Float32Array(md.skinWeights) : null,
        rig: rig,
        animations: animations
      }
    };
  }

  /**
   * Saves project as a compressed .ofts file (project.json + media/)
   * Includes DEFLATE level 9 compression and live progress modal.
   * @param {string} projectId
   * @param {Object|Function} [options]
   * @returns {Promise<boolean>}
   */
  async function exportProjectToOFTS(projectId, options) {
    if (!window.JSZip && typeof window.ensureJSZip === 'function') {
      await window.ensureJSZip();
    }
    if (!window.JSZip) throw new Error("JSZip not loaded");

    var onProgress = typeof options === 'function' ? options : (options && options.onProgress);
    var isShareMode = Boolean(options && options.keepProgressOpen);
    var reportProgress = function (pct, stage) {
      var reportedPct = isShareMode ? Math.round(pct * 0.5) : pct;
      updateOFTSProgress(reportedPct, stage);
      if (typeof onProgress === 'function') {
        try { onProgress(reportedPct, stage); } catch (_) {}
      }
    };

    showOFTSProgressModal(isShareMode ? 'Sharing Project' : 'Exporting .ofts', 0, 'Packing project...');
    reportProgress(5, 'Sanitizing project layers & manifest...');

    try {
      var pkg = await exportProjectPackage(projectId);
      if (!pkg) {
        hideOFTSProgressModal();
        return false;
      }

      reportProgress(12, 'Preparing media archive...');

      var zip = new JSZip();
      zip.file("project.json", pkg.projectJson, {
        compression: "DEFLATE",
        compressionOptions: { level: 6 }
      });

      // Pack HD thumbnail into archive root (already JPEG/WebP compressed -> STORE)
      if (options && options.thumbnailBlob && options.thumbnailBlob.size > 0) {
        zip.file("thumbnail.jpg", options.thumbnailBlob, { compression: "STORE" });
      } else if (pkg.project && pkg.project.thumbnail && pkg.project.thumbnail.startsWith('data:image/')) {
        try {
          var tBlob = dataUrlToBlob(pkg.project.thumbnail);
          if (tBlob && tBlob.size > 0) zip.file("thumbnail.jpg", tBlob, { compression: "STORE" });
        } catch (_) {}
      }

      var missingMediaCount = pkg.missingReferencedCount || 0;
      function _binaryPayloadByteLength(payload) {
        if (!payload) return 0;
        if (payload instanceof Blob) return payload.size || 0;
        if (payload instanceof ArrayBuffer) return payload.byteLength || 0;
        if (ArrayBuffer.isView(payload)) return payload.byteLength || 0;
        if (typeof payload === 'string') return payload.length;
        return 0;
      }

      if (pkg.mediaItems && pkg.mediaItems.length > 0) {
        var mediaFolder = zip.folder("media");
        var total = pkg.mediaItems.length;

        for (var i = 0; i < total; i++) {
          var item = pkg.mediaItems[i];
          if (!item || item.type === 'precomp') continue;
          var packPct = Math.min(25, 12 + Math.round((i / total) * 13));
          reportProgress(packPct, 'Packing media (' + (i + 1) + '/' + total + '): ' + (item.name || 'asset'));

          var binaryData = null;

          // 0. Imported 3D Model JSON bundle (.fish3d.json)
          if (item.type === '3d_model') {
            var modelRec = item.modelData ? item : null;
            if (!modelRec && typeof window !== 'undefined' && window._activeMediaMap && window._activeMediaMap.has(item.id)) {
              var activeM = window._activeMediaMap.get(item.id);
              if (activeM && activeM.modelData) modelRec = activeM;
            }
            if (!modelRec && item.id) {
              try {
                var dbM = await getMedia(item.id, false);
                if (dbM && dbM.modelData) modelRec = dbM;
              } catch (_) {}
            }
            if (modelRec && modelRec.modelData) {
              var serialized3d = _serialize3DModelPayload(modelRec);
              if (serialized3d && serialized3d.length > 0) {
                binaryData = new Blob([serialized3d], { type: 'application/json' });
              }
            }
          }

          // 1. Direct Blob
          if (!binaryData && item.blob instanceof Blob && item.blob.size > 0) {
            binaryData = item.blob;
          }
          // 2. Direct ArrayBuffer / TypedArray
          else if (!binaryData && item.buffer && (item.buffer instanceof ArrayBuffer || ArrayBuffer.isView(item.buffer)) && item.buffer.byteLength > 0) {
            binaryData = item.buffer;
          }

          // 3. Memory map fallback
          if (!binaryData && typeof window !== 'undefined' && window._activeMediaMap && window._activeMediaMap.has(item.id)) {
            var active = window._activeMediaMap.get(item.id);
            if (active) {
              if (active.blob instanceof Blob && active.blob.size > 0) {
                binaryData = active.blob;
              } else if (active.buffer && (active.buffer instanceof ArrayBuffer || ArrayBuffer.isView(active.buffer)) && active.buffer.byteLength > 0) {
                binaryData = active.buffer;
              } else if (active.dataUrl && typeof active.dataUrl === 'string') {
                if (active.dataUrl.startsWith('data:')) {
                  try { binaryData = dataUrlToBlob(active.dataUrl); } catch (_) { binaryData = null; }
                } else if (active.dataUrl.startsWith('blob:')) {
                  try {
                    var r = await fetch(active.dataUrl);
                    var rBlob = await r.blob();
                    if (rBlob && rBlob.size > 0) binaryData = rBlob;
                  } catch (_) {}
                }
              }
            }
          }

          // 4. Retrieve directly from IndexedDB getMedia
          if (!binaryData && item.id) {
            try {
              var rec = await getMedia(item.id, true);
              if (rec) {
                if (rec.blob instanceof Blob && rec.blob.size > 0) {
                  binaryData = rec.blob;
                } else if (rec.buffer && (rec.buffer instanceof ArrayBuffer || ArrayBuffer.isView(rec.buffer)) && rec.buffer.byteLength > 0) {
                  binaryData = rec.buffer;
                } else if (rec.dataUrl && typeof rec.dataUrl === 'string') {
                  if (rec.dataUrl.startsWith('data:')) {
                    try { binaryData = dataUrlToBlob(rec.dataUrl); } catch (_) { binaryData = null; }
                  } else if (rec.dataUrl.startsWith('blob:')) {
                    try {
                      var r2 = await fetch(rec.dataUrl);
                      var r2Blob = await r2.blob();
                      if (r2Blob && r2Blob.size > 0) binaryData = r2Blob;
                    } catch (_) {}
                  }
                }
              }
            } catch (_) {}
          }

          // 5. Check item.dataUrl
          if (!binaryData && item.dataUrl && typeof item.dataUrl === 'string') {
            if (item.dataUrl.startsWith('data:')) {
              try { binaryData = dataUrlToBlob(item.dataUrl); } catch (_) { binaryData = null; }
            } else if (item.dataUrl.startsWith('blob:')) {
              try {
                var r3 = await fetch(item.dataUrl);
                var r3Blob = await r3.blob();
                if (r3Blob && r3Blob.size > 0) binaryData = r3Blob;
              } catch (_) {}
            }
          }

          if (binaryData && _binaryPayloadByteLength(binaryData) > 0) {
            var targetName = item.archiveFilename || ('media_' + item.id + '_' + (item.name || 'asset').replace(/[^a-zA-Z0-9._-]/g, '_'));
            var lowerTarget = targetName.toLowerCase();
            var isTextLike = item.type === '3d_model' ||
              lowerTarget.endsWith('.json') || lowerTarget.endsWith('.svg') ||
              lowerTarget.endsWith('.xml') || lowerTarget.endsWith('.txt') || lowerTarget.endsWith('.obj') || lowerTarget.endsWith('.mtl');
            mediaFolder.file(
              targetName,
              binaryData,
              isTextLike
                ? { compression: "DEFLATE", compressionOptions: { level: 6 } }
                : { compression: "STORE" }
            );
          } else {
            missingMediaCount++;
            console.warn('[FishDatabase] Missing or 0-byte binary payload for media item:', item.name, item.id);
          }
        }
      }

      reportProgress(25, 'Building .ofts bundle...');

      // Use STORE by default so pre-compressed video/audio/image streams pack in milliseconds;
      // per-entry DEFLATE options on project.json and .fish3d.json still compress text payloads cleanly.
      var zipBlob = await zip.generateAsync({
        type: "blob",
        compression: "STORE"
      }, function (metadata) {
        var pct = Math.min(96, 25 + Math.round((metadata.percent || 0) * 0.71));
        reportProgress(pct, 'Packing (' + Math.round(metadata.percent || 0) + '%)...');
      });

      if (missingMediaCount > 0 && typeof window !== 'undefined' && typeof window.showToast === 'function') {
        window.showToast('Peringatan: ' + missingMediaCount + ' aset media hilang atau berukuran 0 byte dan tidak disertakan dalam file .ofts.', 'warn');
      }

      if (!isShareMode) {
        reportProgress(100, missingMediaCount > 0 ? ('Completed (' + missingMediaCount + ' missing media)') : 'Complete!');
        if (!options || !options.skipDownload) {
          var oftsName = (pkg.folderName || 'Project') + '.ofts';
          if (window.OFTSNative && typeof window.OFTSNative.saveBlobStreamed === 'function') {
            var targetPath = options && options.targetPath ? options.targetPath : null;
            var savedPath = await window.OFTSNative.saveBlobStreamed(zipBlob, oftsName, targetPath);
            if (savedPath && typeof window.OFTSNative.setProjectPath === 'function') {
              window.OFTSNative.setProjectPath(projectId, savedPath);
            }
          } else {
            downloadFile(oftsName, zipBlob, 'application/octet-stream');
          }
        }

        await new Promise(function (r) { setTimeout(r, 400); });
        hideOFTSProgressModal();
      } else {
        updateOFTSProgress(50, 'Package prepared. Connecting to cloud...');
      }
      return zipBlob;
    } catch (err) {
      hideOFTSProgressModal();
      throw err;
    }
  }

  /**
   * Auto-migrate legacy precompositions (created before v0.8.6 per-Precomp settings)
   * whose per-composition 3D Engine / Ambient Occlusion / Environment / Motion Blur fields
   * are missing (undefined or legacy boolean motionBlur).
   * Walks recursively top-down so nested precomps inherit from their parent comp / root project,
   * while modern v0.8.6+ precomps with explicit settings are never overwritten.
   */
  function migrateLegacyPrecompSettings(projectObj) {
    if (!projectObj || typeof projectObj !== 'object') return 0;

    function cloneMb(mb) {
      if (!mb || typeof mb !== 'object') return undefined;
      return {
        enabled: Boolean(mb.enabled),
        shutterAngle: mb.shutterAngle !== undefined ? Number(mb.shutterAngle) : 180,
        shutterPhase: mb.shutterPhase !== undefined ? Number(mb.shutterPhase) : 0,
        samples: mb.samples !== undefined ? Number(mb.samples) : 16
      };
    }

    var rootParent = {
      threeDEngine: projectObj.threeDEngine || 'classic',
      ambientOcclusion: projectObj.ambientOcclusion || 'disabled',
      shadowQuality: projectObj.shadowQuality || 'disabled',
      enableReflection: Boolean(projectObj.enableReflection),
      environmentMediaId: projectObj.environmentMediaId || null,
      environmentName: projectObj.environmentName || '',
      motionBlur: cloneMb(projectObj.motionBlur) || null
    };
    var migratedCount = 0;

    function walkLayers(list, parentSettings) {
      if (!Array.isArray(list)) return;
      for (var i = 0; i < list.length; i++) {
        var l = list[i];
        if (!l || typeof l !== 'object') continue;
        if (l.type === 'precomp') {
          var isLegacy3D = !l.threeDEngine;
          var changed = false;
          if (isLegacy3D) {
            l.threeDEngine = parentSettings.threeDEngine || 'classic';
            if (l.ambientOcclusion === undefined) l.ambientOcclusion = parentSettings.ambientOcclusion || 'disabled';
            if (l.shadowQuality === undefined) l.shadowQuality = parentSettings.shadowQuality || 'disabled';
            if (l.enableReflection === undefined) l.enableReflection = Boolean(parentSettings.enableReflection);
            if (l.environmentMediaId === undefined) l.environmentMediaId = parentSettings.environmentMediaId || null;
            if (l.environmentName === undefined) l.environmentName = parentSettings.environmentName || '';
            changed = true;
          }
          if ((!l.motionBlur || typeof l.motionBlur !== 'object') && parentSettings.motionBlur) {
            l.motionBlur = cloneMb(parentSettings.motionBlur);
            changed = true;
          }
          if (changed) migratedCount++;
          var nextParent = {
            threeDEngine: l.threeDEngine || parentSettings.threeDEngine || 'classic',
            ambientOcclusion: l.ambientOcclusion !== undefined ? l.ambientOcclusion : (parentSettings.ambientOcclusion || 'disabled'),
            shadowQuality: l.shadowQuality !== undefined ? l.shadowQuality : (parentSettings.shadowQuality || 'disabled'),
            enableReflection: l.enableReflection !== undefined ? Boolean(l.enableReflection) : Boolean(parentSettings.enableReflection),
            environmentMediaId: l.environmentMediaId !== undefined ? l.environmentMediaId : (parentSettings.environmentMediaId || null),
            environmentName: l.environmentName !== undefined ? l.environmentName : (parentSettings.environmentName || ''),
            motionBlur: (l.motionBlur && typeof l.motionBlur === 'object') ? l.motionBlur : parentSettings.motionBlur
          };
          if (Array.isArray(l.layers)) {
            walkLayers(l.layers, nextParent);
          }
        } else if (Array.isArray(l.layers)) {
          walkLayers(l.layers, parentSettings);
        }
      }
    }

    if (Array.isArray(projectObj.layers)) {
      walkLayers(projectObj.layers, rootParent);
    }
    if (Array.isArray(projectObj.media)) {
      walkLayers(projectObj.media, rootParent);
    }
    return migratedCount;
  }

  /**
   * Imports a project from an .ofts zip file
   * @param {File} file
   * @returns {Promise<Object>} The imported project record
   */
  async function importOFTSPackage(file, onProgress) {
    if (!window.JSZip && typeof window.ensureJSZip === 'function') {
      await window.ensureJSZip();
    }
    if (!window.JSZip) throw new Error("JSZip not loaded");
    if (!file || !file.name || !/\.ofts$/i.test(file.name)) {
      if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
        window.showToast('Format file tidak didukung: harap pilih file .ofts.', 'error');
      }
      return null;
    }

    if (typeof onProgress === 'function') {
      try { onProgress('Reading project package...'); } catch (_) {}
    }

    var savedMediaIds = [];
    var createdProjectId = null;

    async function cleanupRollbackMediaAndProject() {
      for (var mi = 0; mi < savedMediaIds.length; mi++) {
        var mid = savedMediaIds[mi];
        if (!mid) continue;
        try {
          if (typeof window !== 'undefined' && window._activeMediaMap) {
            window._activeMediaMap.delete(mid);
          }
          await deleteMedia(mid);
        } catch (_) {}
      }
      if (createdProjectId) {
        try {
          await deleteProject(createdProjectId);
        } catch (_) {}
      }
    }

    var zip = null;
    try {
      zip = await JSZip.loadAsync(file);
    } catch (zipErr) {
      await cleanupRollbackMediaAndProject();
      if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
        window.showToast('Gagal mengimpor .ofts: file rusak atau project.json tidak valid.', 'error');
      }
      throw new Error('File .ofts rusak atau project.json tidak valid');
    }

    var jsonFile = zip ? zip.file("project.json") : null;
    if (!jsonFile) {
      await cleanupRollbackMediaAndProject();
      if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
        window.showToast('Gagal mengimpor .ofts: file rusak atau project.json tidak valid.', 'error');
      }
      throw new Error('File .ofts rusak atau project.json tidak valid');
    }

    var projectData = null;
    try {
      var text = await jsonFile.async("string");
      projectData = JSON.parse(text);
    } catch (parseErr) {
      projectData = null;
    }

    if (!projectData || typeof projectData !== 'object' || Array.isArray(projectData)) {
      await cleanupRollbackMediaAndProject();
      if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
        window.showToast('Gagal mengimpor .ofts: file rusak atau project.json tidak valid.', 'error');
      }
      throw new Error('File .ofts rusak atau project.json tidak valid');
    }

    var fallbackName = file.name.replace(/\.[^/.]+$/, '');
    if (!projectData.name) projectData.name = fallbackName || 'Imported_Project';
    if (!projectData.aspectRatio) projectData.aspectRatio = '16:9';
    if (!projectData.resolution) projectData.resolution = '1080p';
    if (!projectData.fps) projectData.fps = 60;
    if (!projectData.bgColor) projectData.bgColor = 'transparent';

    // Clean any legacy caches if present in imported project.json
    projectData.previewUrl = '';
    projectData.thumbnail = '';

    // Extract offline thumbnail from archive root if present
    var thumbFile = zip.file("thumbnail.jpg") || zip.file("thumbnail.webp") || zip.file("thumbnail.png");
    if (thumbFile) {
      try {
        var thumbB64 = await thumbFile.async("base64");
        var mime = thumbFile.name.endsWith('.webp') ? 'image/webp' : (thumbFile.name.endsWith('.png') ? 'image/png' : 'image/jpeg');
        projectData.thumbnail = 'data:' + mime + ';base64,' + thumbB64;
      } catch (_) {}
    }
    // Restore any bundled custom fonts from shared/exported project into global font store
    if (Array.isArray(projectData.customFonts) && projectData.customFonts.length > 0 &&
        typeof window !== 'undefined' && window.FishCustomFonts && typeof window.FishCustomFonts.restoreBundledFonts === 'function') {
      try {
        await window.FishCustomFonts.restoreBundledFonts(projectData.customFonts);
      } catch (_) {}
    }
    delete projectData.customFonts;

    delete projectData.cache;
    delete projectData.previewCache;
    delete projectData.renderedFrames;
    delete projectData.videoFrames;
    delete projectData.extractedFrames;
    delete projectData.isImported;
    Object.keys(projectData).forEach(function (k) {
      if (k.startsWith('_')) delete projectData[k];
    });

    function sanitizeImportedLayer(l) {
      if (!l) return l;
      delete l.cache;
      delete l.previewCache;
      delete l.renderedFrames;
      delete l.videoFrames;
      delete l.extractedFrames;
      delete l._cachedFrames;
      delete l._shapeBufferCanvas;
      delete l._precompBufferCanvas;
      delete l._fillBufferCanvas;
      delete l._textBufferCanvas;
      delete l._fillMediaImg;
      delete l._alphaHitCanvas;
      delete l._alphaHitCtx;
      delete l._canvasBounds;
      delete l._extractComplete;
      delete l._cachedStartSec;
      delete l._cachedEndSec;
      delete l._lastRenderedFrame;
      delete l._interpCache;
      delete l._interpCanvas;
      delete l._precompInterpBuf0;
      delete l._precompInterpBuf1;
      delete l._cutoutInterpCanvas;
      delete l._precompCacheProgress;
      delete l._precompCacheComplete;
      delete l._extractProgress;
      delete l._previewCache;

      // Strip all internal transient _... keys (preserving persisted underscore flags)
      Object.keys(l).forEach(function (k) {
        if (k.startsWith('_') && k !== '_userResized' && k !== '_userTrimmed' && k !== '_defaultEasing' && k !== '_defaultEasingConfig') delete l[k];
      });

      // Clean invalid blob URLs from previous session
      if (l.dataUrl && (l.dataUrl.startsWith('blob:') || (l.mediaId && l.dataUrl.startsWith('data:')))) {
        l.dataUrl = '';
      }
      l.thumbUrl = '';
      if (l.fillMediaUrl && (l.fillMediaUrl.startsWith('blob:') || (l.fillMediaId && l.fillMediaUrl.startsWith('data:')))) {
        l.fillMediaUrl = '';
      }

      if (typeof l.opacity === 'number' && l.opacity > 1.0) {
        l.opacity = Number((l.opacity / 100).toFixed(2));
      }
      if (Array.isArray(l.layers)) {
        l.layers = l.layers.map(sanitizeImportedLayer).filter(Boolean);
      }
      return l;
    }

    if (Array.isArray(projectData.layers)) {
      projectData.layers = projectData.layers.map(sanitizeImportedLayer).filter(Boolean);
    }

    // Auto-convert legacy precomps (pre-v0.8.6) so nested 3D Engine / AO / Environment / Motion Blur stay intact
    migrateLegacyPrecompSettings(projectData);

    // Assign a fresh, unique project ID and mark as customizable template
    projectData.id = 'prj_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    createdProjectId = projectData.id;
    projectData.isTemplate = true;
    projectData.updatedAt = new Date().toISOString();
    projectData.createdAt = projectData.createdAt || new Date().toISOString();
    if (file && file.size) {
      projectData.size = formatBytes(file.size);
      projectData.sizeBytes = file.size;
    }

    // Save base project record first
    var savedProject = await saveProject(projectData);

    var declaredMedia = Array.isArray(projectData.media) ? projectData.media : [];
    for (var pi = 0; pi < declaredMedia.length; pi++) {
      var pm = declaredMedia[pi];
      if (pm && pm.type === 'precomp' && pm.id && Array.isArray(pm.layers)) {
        try {
          var precompPoolItem = {
            id: pm.id,
            projectId: savedProject.id,
            name: pm.name || 'Pre-comp',
            type: 'precomp',
            groupType: pm.groupType || 'normal',
            precompId: pm.precompId || undefined,
            width: pm.width || null,
            height: pm.height || null,
            duration: pm.duration || null,
            is3D: pm.is3D !== undefined ? Boolean(pm.is3D) : undefined,
            collapseTransformations: pm.collapseTransformations !== undefined ? Boolean(pm.collapseTransformations) : undefined,
            aspectRatio: pm.aspectRatio || undefined,
            resolution: pm.resolution || undefined,
            fps: pm.fps || undefined,
            bgColor: pm.bgColor || undefined,
            motionBlur: (pm.motionBlur && typeof pm.motionBlur === 'object') ? pm.motionBlur : undefined,
            threeDEngine: pm.threeDEngine || undefined,
            ambientOcclusion: pm.ambientOcclusion || undefined,
            shadowQuality: pm.shadowQuality || undefined,
            enableReflection: pm.enableReflection !== undefined ? Boolean(pm.enableReflection) : undefined,
            environmentMediaId: pm.environmentMediaId || undefined,
            environmentName: pm.environmentName || undefined,
            layers: pm.layers.map(sanitizeImportedLayer).filter(Boolean),
            createdAt: pm.createdAt || new Date().toISOString()
          };
          await saveMedia(precompPoolItem);
          savedMediaIds.push(pm.id);
        } catch (_) {}
      }
    }

    var failedAssetCount = 0;
    var mediaFolder = zip.folder("media");

    if (mediaFolder) {
      var mediaEntries = [];
      mediaFolder.forEach(function (relativePath, zipEntry) {
        if (!zipEntry.dir) {
          mediaEntries.push({ relativePath: relativePath, zipEntry: zipEntry });
        }
      });

      // Sequential processing: process one file at a time to prevent heap spikes & OOM browser crash
      for (var i = 0; i < mediaEntries.length; i++) {
        var entry = mediaEntries[i];
        var zipEntry = entry.zipEntry;
        var relativePath = entry.relativePath;
        var rawFileName = relativePath.split('/').pop() || zipEntry.name;

        // Try exact match with manifest filename or original name or media id prefix
        var matchDesc = declaredMedia.find(function (m) {
          if (!m) return false;
          if (m.filename === rawFileName) return true;
          if (m.name === rawFileName) return true;
          if (m.id && rawFileName === ('media_' + m.id)) return true;
          if (m.id && rawFileName.startsWith('media_' + m.id + '_')) return true;
          if (m.id && rawFileName.includes(m.id)) return true;
          return false;
        }) || {};

        var mediaId = matchDesc.id || (rawFileName.startsWith('media_') ? rawFileName.replace(/^media_/, '').replace(/\.[^/.]+$/, '') : null) || ('med_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6) + '_' + i);
        var displayName = matchDesc.name || rawFileName.replace(/^media_[^_]+_/, '');

        var ext = (rawFileName.split('.').pop() || '').toLowerCase();
        var mime = matchDesc.mimeType || (
          ext === 'png' ? 'image/png' :
          ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' :
          ext === 'webp' ? 'image/webp' :
          ext === 'mp4' ? 'video/mp4' :
          ext === 'webm' ? 'video/webm' :
          ext === 'mov' ? 'video/quicktime' :
          ext === 'mp3' ? 'audio/mpeg' :
          ext === 'wav' ? 'audio/wav' :
          ''
        );
        var type = matchDesc.type || (
          /\.fish3d\.json$/i.test(rawFileName) ? '3d_model' :
          ['mp4', 'mov', 'webm', 'mkv'].includes(ext) || (mime && mime.startsWith('video/')) ? 'video' :
          ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'].includes(ext) || (mime && mime.startsWith('audio/')) ? 'audio' : 'image'
        );

        if (typeof onProgress === 'function') {
          try {
            onProgress('Extracting asset (' + (i + 1) + '/' + mediaEntries.length + '): ' + displayName);
          } catch (_) {}
        }

        if (type === '3d_model' || /\.fish3d\.json$/i.test(rawFileName)) {
          try {
            var modelJsonText = await zipEntry.async("string");
            var hydrated3d = _deserialize3DModelPayload(modelJsonText);
            if (!hydrated3d || !hydrated3d.modelData) {
              throw new Error('Invalid 3D model payload');
            }
            var modelMediaItem = {
              id: mediaId,
              projectId: savedProject.id,
              name: displayName || hydrated3d.name || '3D Model',
              type: '3d_model',
              size: modelJsonText.length,
              thumbUrl: hydrated3d.thumbUrl || '',
              modelData: hydrated3d.modelData,
              createdAt: new Date().toISOString()
            };
            await saveMedia(modelMediaItem);
            savedMediaIds.push(mediaId);
            if (typeof window !== 'undefined') {
              window._activeMediaMap = window._activeMediaMap || new Map();
              window._activeMediaMap.set(mediaId, modelMediaItem);
              if (window.Fish3DLoader && typeof window.Fish3DLoader.registerBundle === 'function') {
                var md3 = hydrated3d.modelData;
                window.Fish3DLoader.registerBundle(Object.assign({ id: mediaId, name: modelMediaItem.name }, md3));
              }
            }
          } catch (e3d) {
            failedAssetCount++;
            console.warn('[FishDatabase] Failed to restore 3D model from .ofts:', displayName, e3d);
          }
          continue;
        }

        // Extract directly as Blob to avoid holding duplicate ArrayBuffer + Blob copies in memory
        var blob = null;
        try {
          var rawBlob = await zipEntry.async("blob");
          if (rawBlob && rawBlob.size > 0) {
            blob = (mime && rawBlob.type !== mime) ? new Blob([rawBlob], { type: mime }) : rawBlob;
          }
        } catch (blobErr) {
          console.warn('[FishDatabase] Failed to extract binary asset from .ofts:', displayName, blobErr);
          blob = null;
        }

        // Never save a broken/empty zombie mediaItem (blob: null, dataUrl: '') to DB!
        if (!blob || !(blob.size > 0)) {
          failedAssetCount++;
          console.warn('[FishDatabase] Skipping broken or 0-byte media entry in .ofts:', displayName);
          continue;
        }

        var blobUrl = '';
        try {
          var rawUrl = URL.createObjectURL(blob);
          blobUrl = (typeof window !== 'undefined' && typeof window.trackStudioObjectUrl === 'function')
            ? window.trackStudioObjectUrl(rawUrl)
            : rawUrl;
        } catch (_) {}

        var mediaItem = {
          id: mediaId,
          projectId: savedProject.id,
          name: displayName,
          type: type,
          mimeType: mime || (blob && blob.type) || '',
          size: blob.size || matchDesc.size || 0,
          width: matchDesc.width || null,
          height: matchDesc.height || null,
          duration: matchDesc.duration || null,
          dataUrl: blobUrl,
          blob: blob,
          buffer: null,
          thumbUrl: (type === 'image' ? blobUrl : ''),
          createdAt: new Date().toISOString()
        };

        try {
          await saveMedia(mediaItem);
          savedMediaIds.push(mediaId);
          if (typeof window !== 'undefined') {
            window._activeMediaMap = window._activeMediaMap || new Map();
            window._activeMediaMap.set(mediaId, mediaItem);
            if (type === 'video' && blob && typeof window.inspectVideoMetadata === 'function') {
              (function (targetItem, targetBlob, targetUrl) {
                setTimeout(function () {
                  window.inspectVideoMetadata(targetBlob, targetUrl).then(function (meta) {
                    if (meta && meta.thumbUrl && !targetItem.thumbUrl) {
                      targetItem.thumbUrl = meta.thumbUrl;
                      if (!targetItem.width && meta.width > 0) targetItem.width = meta.width;
                      if (!targetItem.height && meta.height > 0) targetItem.height = meta.height;
                      if (!targetItem.duration && meta.duration > 0) targetItem.duration = meta.duration;
                      saveMedia(targetItem).catch(function () {});
                      if (typeof window.renderMediaGrid === 'function') window.renderMediaGrid(true);
                    }
                  }).catch(function () {});
                }, 120);
              })(mediaItem, blob, blobUrl);
            }
          }
        } catch (mediaSaveErr) {
          failedAssetCount++;
          console.warn('[FishDatabase] Failed to save extracted media from .ofts:', displayName, mediaSaveErr);
        }

        blob = null;
        mediaItem = null;
      }
    }

    if (failedAssetCount > 0 && typeof window !== 'undefined' && typeof window.showToast === 'function') {
      window.showToast('Peringatan: ' + failedAssetCount + ' aset media gagal diekstrak dari file .ofts.', 'warn');
    }

    if (file && file.size) {
      savedProject.size = formatBytes(file.size);
      savedProject.sizeBytes = file.size;
    }

    // Refresh true total size asynchronously in background without blocking import resolution
    setTimeout(function () {
      getProjectTotalSize(savedProject.id).then(function (totalSize) {
        if (totalSize && totalSize.formatted) {
          updateProjectSize(savedProject.id, totalSize.formatted, totalSize.bytes);
        }
      }).catch(function () {});
    }, 150);

    return savedProject;
  }

  if (typeof window !== 'undefined') {
    init().catch(function () {});
  }

  async function getCustomEasingPresets() {
    try {
      const s = await getSettings();
      if (s && Array.isArray(s.customEasingPresets) && s.customEasingPresets.length > 0) {
        return s.customEasingPresets;
      }
      const raw = localStorage.getItem('fishtool_custom_easing_presets');
      return raw ? JSON.parse(raw) : [];
    } catch (_) {
      return [];
    }
  }

  async function saveCustomEasingPresets(list) {
    if (!Array.isArray(list)) return false;
    try {
      try {
        localStorage.setItem('fishtool_custom_easing_presets', JSON.stringify(list));
      } catch (_) {}
      const s = (await getSettings()) || getDefaultSettings();
      s.customEasingPresets = list;
      await saveSettings(s);
      return true;
    } catch (err) {
      console.warn('[DB] saveCustomEasingPresets error:', err);
      if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
        window.showToast('Gagal menyimpan preset kurva easing.', 'error');
      }
      return false;
    }
  }

  // --- Effect Presets Library API ---
  var EFFECT_PRESETS_KEY = 'oft_effect_presets';

  async function getEffectPresets() {
    try {
      const s = await getSettings();
      if (s && Array.isArray(s.effectPresets) && s.effectPresets.length > 0) {
        return s.effectPresets;
      }
      const raw = localStorage.getItem(EFFECT_PRESETS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (_) {
      return [];
    }
  }

  async function saveEffectPreset(preset) {
    if (!preset || !preset.name || !Array.isArray(preset.effects)) return null;
    try {
      const list = await getEffectPresets();
      const p = {
        id: preset.id || ('ep_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5)),
        name: String(preset.name).trim() || 'Untitled Preset',
        category: preset.category || 'General',
        createdAt: preset.createdAt || Date.now(),
        effects: JSON.parse(JSON.stringify(preset.effects))
      };
      const existingIdx = list.findIndex(item => item.id === p.id);
      if (existingIdx >= 0) {
        list[existingIdx] = p;
      } else {
        list.unshift(p);
      }
      try {
        localStorage.setItem(EFFECT_PRESETS_KEY, JSON.stringify(list));
      } catch (_) {}
      const s = (await getSettings()) || getDefaultSettings();
      s.effectPresets = list;
      await saveSettings(s);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fish-db-effect-presets-updated', { detail: list }));
      }
      return p;
    } catch (err) {
      console.warn('[DB] saveEffectPreset error:', err);
      if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
        window.showToast('Gagal menyimpan preset efek.', 'error');
      }
      return null;
    }
  }

  async function deleteEffectPreset(id) {
    try {
      let list = await getEffectPresets();
      list = list.filter(item => String(item.id) !== String(id));
      try {
        localStorage.setItem(EFFECT_PRESETS_KEY, JSON.stringify(list));
      } catch (_) {}
      const s = (await getSettings()) || getDefaultSettings();
      s.effectPresets = list;
      await saveSettings(s);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fish-db-effect-presets-updated', { detail: list }));
      }
      return true;
    } catch (err) {
      console.warn('[DB] deleteEffectPreset error:', err);
      return false;
    }
  }

  // --- Saved Elements (Layer Templates) Library API ---
  var SAVED_ELEMENTS_KEY = 'oft_saved_elements';

  async function getSavedElements() {
    try {
      const s = await getSettings();
      if (s && Array.isArray(s.savedElements) && s.savedElements.length > 0) {
        return s.savedElements;
      }
      const raw = localStorage.getItem(SAVED_ELEMENTS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (_) {
      return [];
    }
  }

  async function saveSavedElement(element) {
    if (!element || !element.name || (!element.layerData && (!Array.isArray(element.layersData) || element.layersData.length === 0))) return null;
    try {
      const list = await getSavedElements();
      const primaryLayer = element.layerData || (Array.isArray(element.layersData) ? element.layersData[0] : null);
      const elem = {
        id: element.id || ('elem_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5)),
        name: String(element.name).trim() || 'Untitled Element',
        type: element.type || (primaryLayer ? primaryLayer.type : 'layer'),
        createdAt: element.createdAt || Date.now(),
        layerData: primaryLayer ? JSON.parse(JSON.stringify(primaryLayer)) : null,
        layersData: Array.isArray(element.layersData) ? JSON.parse(JSON.stringify(element.layersData)) : (primaryLayer ? [JSON.parse(JSON.stringify(primaryLayer))] : []),
        anchorSec: (typeof element.anchorSec === 'number' && isFinite(element.anchorSec)) ? element.anchorSec : undefined,
        minStartSec: (typeof element.minStartSec === 'number' && isFinite(element.minStartSec)) ? element.minStartSec : undefined,
        maxEndSec: (typeof element.maxEndSec === 'number' && isFinite(element.maxEndSec)) ? element.maxEndSec : undefined,
        layerCount: Array.isArray(element.layersData) ? element.layersData.length : 1
      };
      const existingIdx = list.findIndex(item => item.id === elem.id);
      if (existingIdx >= 0) {
        list[existingIdx] = elem;
      } else {
        list.unshift(elem);
      }
      try {
        localStorage.setItem(SAVED_ELEMENTS_KEY, JSON.stringify(list));
      } catch (_) {}
      const s = (await getSettings()) || getDefaultSettings();
      s.savedElements = list;
      await saveSettings(s);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fish-db-saved-elements-updated', { detail: list }));
      }
      return elem;
    } catch (err) {
      console.warn('[DB] saveSavedElement error:', err);
      if (typeof window !== 'undefined' && typeof window.showToast === 'function') {
        window.showToast('Gagal menyimpan elemen ke pustaka.', 'error');
      }
      return null;
    }
  }

  async function deleteSavedElement(id) {
    try {
      let list = await getSavedElements();
      list = list.filter(item => String(item.id) !== String(id));
      try {
        localStorage.setItem(SAVED_ELEMENTS_KEY, JSON.stringify(list));
      } catch (_) {}
      const s = (await getSettings()) || getDefaultSettings();
      s.savedElements = list;
      await saveSettings(s);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fish-db-saved-elements-updated', { detail: list }));
      }
      return true;
    } catch (err) {
      console.warn('[DB] deleteSavedElement error:', err);
      return false;
    }
  }

  var SAVED_TEXT_PRESETS_KEY = 'oft_saved_text_presets';

  async function getSavedTextPresets() {
    try {
      const s = await getSettings();
      if (s && Array.isArray(s.savedTextPresets) && s.savedTextPresets.length > 0) {
        return s.savedTextPresets;
      }
      const raw = localStorage.getItem(SAVED_TEXT_PRESETS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (_) {
      return [];
    }
  }

  async function saveSavedTextPreset(preset) {
    if (!preset || !preset.layerData) return null;
    try {
      const list = await getSavedTextPresets();
      const item = {
        id: preset.id || ('user_text_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7)),
        name: String(preset.name || 'Saved Text').trim() || 'Saved Text',
        desc: String(preset.desc || 'Saved text layer preset'),
        isUserSaved: true,
        advance3D: Boolean(preset.advance3D),
        createdAt: preset.createdAt || Date.now(),
        props: preset.props ? JSON.parse(JSON.stringify(preset.props)) : {},
        layerData: JSON.parse(JSON.stringify(preset.layerData))
      };
      const existingIdx = list.findIndex(entry => String(entry.id) === String(item.id));
      if (existingIdx >= 0) {
        list[existingIdx] = item;
      } else {
        list.push(item);
      }
      try {
        localStorage.setItem(SAVED_TEXT_PRESETS_KEY, JSON.stringify(list));
      } catch (_) {}
      const s = (await getSettings()) || getDefaultSettings();
      s.savedTextPresets = list;
      await saveSettings(s);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fish-db-saved-text-presets-updated', { detail: list }));
      }
      return item;
    } catch (err) {
      console.warn('[DB] saveSavedTextPreset error:', err);
      return null;
    }
  }

  async function deleteSavedTextPreset(id) {
    try {
      let list = await getSavedTextPresets();
      list = list.filter(entry => String(entry.id) !== String(id));
      try {
        localStorage.setItem(SAVED_TEXT_PRESETS_KEY, JSON.stringify(list));
      } catch (_) {}
      const s = (await getSettings()) || getDefaultSettings();
      s.savedTextPresets = list;
      await saveSettings(s);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fish-db-saved-text-presets-updated', { detail: list }));
      }
      return true;
    } catch (err) {
      console.warn('[DB] deleteSavedTextPreset error:', err);
      return false;
    }
  }

  /**
   * Purges extracted video frames from FishFrameCacheDB.
   * Leaves user projects and user media 100% untouched.
   */
  async function clearFrameCacheDB() {
    if (typeof indexedDB === 'undefined') return true;
    return new Promise(function(resolve) {
      try {
        var req = indexedDB.open('FishFrameCacheDB');
        req.onsuccess = function (e) {
          var db = e.target.result;
          if (db && db.objectStoreNames.contains('frames')) {
            try {
              var tx = db.transaction('frames', 'readwrite');
              tx.objectStore('frames').clear();
              tx.oncomplete = function () { try { db.close(); } catch (_) {} resolve(true); };
              tx.onerror = function () { try { db.close(); } catch (_) {} resolve(false); };
            } catch (_) {
              try { db.close(); } catch (_) {}
              resolve(false);
            }
          } else {
            if (db) try { db.close(); } catch (_) {}
            resolve(true);
          }
        };
        req.onerror = function() { resolve(false); };
        req.onblocked = function() { resolve(false); };
      } catch (_) {
        resolve(false);
      }
    });
  }

  /**
   * Universal studio-wide cache cleanup helper.
   * Purges RAM preview cache, video frame cache, layer media freeze canvases,
   * export canvas/temp buffers, while keeping user projects and media completely safe.
   */
  var _cleanupInFlight = null;
  async function cleanupAllStudioCaches(triggerReason) {
    if (_cleanupInFlight) return _cleanupInFlight;
    var reason = triggerReason || 'manual';
    console.info('[FishStudio] 🧹 Purging all non-essential caches (trigger=' + reason + ')...');

    _cleanupInFlight = (async function() {
      try {

    // 1. Timeline RAM preview frame cache
    if (typeof window !== 'undefined' && window.PreviewCacheManager) {
      try {
        window.PreviewCacheManager.clearAll('all');
        if (typeof window.PreviewCacheManager.stopIdleWorker === 'function') {
          window.PreviewCacheManager.stopIdleWorker();
        }
        if (typeof window.PreviewCacheManager.updateRulerUI === 'function') {
          window.PreviewCacheManager.updateRulerUI();
        }
      } catch (_) {}
    }

    // 2. Extracted video frames in IndexedDB
    await clearFrameCacheDB();

    // 3. Layer media freeze canvases
    if (typeof window !== 'undefined' && window.layerMediaCache) {
      try {
        window.layerMediaCache.forEach(function(entry) {
          if (entry) {
            if (entry.freezeCanvas) {
              entry.freezeCanvas.width = 1;
              entry.freezeCanvas.height = 1;
              entry.freezeCanvas = null;
              entry.hasFreezeFrame = false;
            }
          }
        });
      } catch (_) {}
    }

    // 4. Export engine state, offscreen canvas, and virtual FS temp files
    if (typeof window !== 'undefined' && window.FishExportEngine && typeof window.FishExportEngine.cleanup === 'function') {
      try {
        window.FishExportEngine.cleanup();
      } catch (_) {}
    }

    // 5. Redraw composition if in editor
    if (typeof window !== 'undefined' && typeof window.redrawComposition === 'function') {
      try {
        window.redrawComposition('cache-cleaned');
      } catch (_) {}
    }

        console.info('[FishStudio] ✅ Cache purge finished. Projects & media preserved.');
        return true;
      } finally {
        setTimeout(function() { _cleanupInFlight = null; }, 150);
      }
    })();
    return _cleanupInFlight;
  }
  if (typeof window !== 'undefined') {
    window.cleanupAllStudioCaches = cleanupAllStudioCaches;
  }

  var UPLOADED_PROJECTS_KEY = 'oft_uploaded_projects';

  function getUploadedProjects() {
    try {
      var raw = localStorage.getItem(UPLOADED_PROJECTS_KEY);
      if (!raw) return [];
      var arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function saveUploadedProject(project) {
    if (!project || !project.id) return;
    try {
      var list = getUploadedProjects();
      list = list.filter(function (p) { return p && String(p.id) !== String(project.id); });
      list.unshift(project);
      if (list.length > 50) list = list.slice(0, 50);
      localStorage.setItem(UPLOADED_PROJECTS_KEY, JSON.stringify(list));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fish-db-uploaded-projects-updated', { detail: list }));
      }
    } catch (_) {}
  }

  function removeUploadedProject(id) {
    try {
      var list = getUploadedProjects();
      list = list.filter(function (p) { return p && String(p.id) !== String(id); });
      localStorage.setItem(UPLOADED_PROJECTS_KEY, JSON.stringify(list));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('fish-db-uploaded-projects-updated', { detail: list }));
      }
    } catch (_) {}
  }

  /**
   * Complete factory reset: wipes all local projects, media, caches,
   * IndexedDB databases, localStorage, and sessionStorage back to pristine state.
   */
  async function factoryReset() {
    try {
      await clearProjects();
    } catch (_) {}

    try {
      var db = await openDB();
      if (db) {
        if (db.objectStoreNames.contains('settings')) {
          var tx = db.transaction('settings', 'readwrite');
          tx.objectStore('settings').clear();
        }
        try { db.close(); } catch (_) {}
      }
    } catch (_) {}

    if (typeof indexedDB !== 'undefined') {
      try {
        indexedDB.deleteDatabase(DB_NAME);
      } catch (_) {}
      try {
        indexedDB.deleteDatabase('FishFrameCacheDB');
      } catch (_) {}
      if (typeof indexedDB.databases === 'function') {
        try {
          var dbs = await indexedDB.databases();
          for (var i = 0; i < dbs.length; i++) {
            if (dbs[i] && dbs[i].name) {
              try { indexedDB.deleteDatabase(dbs[i].name); } catch (_) {}
            }
          }
        } catch (_) {}
      }
    }

    try { localStorage.clear(); } catch (_) {}
    try { sessionStorage.clear(); } catch (_) {}

    if (typeof window !== 'undefined' && 'caches' in window) {
      try {
        var keys = await window.caches.keys();
        await Promise.all(keys.map(function (k) { return window.caches.delete(k); }));
      } catch (_) {}
    }

    return true;
  }


  return {
    init: init,
    getSettings: getSettings,
    saveSettings: saveSettings,
    getCustomEasingPresets: getCustomEasingPresets,
    saveCustomEasingPresets: saveCustomEasingPresets,
    getSyncSettings: getSyncSettings,
    saveSyncSettings: saveSyncSettings,
    getProjects: getProjects,
    getProjectsSync: getProjectsSync,
    getProject: getProject,
    saveProject: saveProject,
    createProject: createProject,
    duplicateProject: duplicateProject,
    renameProject: renameProject,
    deleteProject: deleteProject,
    clearProjects: clearProjects,
    cleanupLegacyData: cleanupLegacyData,
    saveMedia: saveMedia,
    getMedia: getMedia,
    getProjectMedia: getProjectMedia,
    getAllMedia: getAllMedia,
    deleteMedia: deleteMedia,
    deleteProjectMedia: deleteProjectMedia,
    clearAllMedia: clearAllMedia,
    exportProjectPackage: exportProjectPackage,
    exportProjectToOFTS: exportProjectToOFTS,
    importOFTSPackage: importOFTSPackage,
    migrateLegacyPrecompSettings: migrateLegacyPrecompSettings,
    formatBytes: formatBytes,
    getProjectTotalSize: getProjectTotalSize,
    updateProjectSize: updateProjectSize,
    deleteProjectFrameCaches: deleteProjectFrameCaches,
    clearFrameCacheDB: clearFrameCacheDB,
    cleanupAllStudioCaches: cleanupAllStudioCaches,
    checkStoragePersistence: checkStoragePersistence,
    requestPersistentStorage: requestPersistentStorage,
    getStorageEstimate: checkStoragePersistence,
    getUploadedProjects: getUploadedProjects,
    saveUploadedProject: saveUploadedProject,
    removeUploadedProject: removeUploadedProject,
    getEffectPresets: getEffectPresets,
    saveEffectPreset: saveEffectPreset,
    deleteEffectPreset: deleteEffectPreset,
    getSavedElements: getSavedElements,
    saveSavedElement: saveSavedElement,
    deleteSavedElement: deleteSavedElement,
    getSavedTextPresets: getSavedTextPresets,
    saveSavedTextPreset: saveSavedTextPreset,
    deleteSavedTextPreset: deleteSavedTextPreset,
    showOFTSProgressModal: showOFTSProgressModal,
    updateOFTSProgress: updateOFTSProgress,
    hideOFTSProgressModal: hideOFTSProgressModal,
    factoryReset: factoryReset
  };
})();


