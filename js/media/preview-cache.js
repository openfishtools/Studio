/**
 * js/preview-cache.js
 * After Effects-Style RAM Preview Cache Engine
 * High-performance hardware-accelerated frame caching, selective range invalidation,
 * background idle caching, and visual timeline ruler indicator.
 */
(function(window) {
  'use strict';

  class PreviewCacheManager {
    constructor() {
      // Map<compId, Map<frameIndex (number), { bitmap: ImageBitmap, isDraft: boolean, width: number, height: number }>>
      this.pools = new Map();
      this.pools.set('root', new Map());
      this.activeCompId = 'root';
      this._fps = 60;
      this.isDraftMode = false;
      this.idleCacheEnabled = false;
      this.isIdleRunning = false;
      this.idleTimer = null;
      this.idleWorkerId = null;
      this.lastUserActivity = Date.now();
      this.rulerCanvas = null;
      this.rulerCtx = null;
      this.offscreenCanvas = null;
      this._isCachingFrame = false;
      this._pendingFrames = new Set();
      // Tracks frames whose createImageBitmap is currently in-flight (prevents double-encode race)
      this._inFlightFrames = new Set();
      this._unreadyFrames = new Set();
      this._frameGen = new Map();
      this._lastKnownCompFingerprints = new Map();
      this._lastKnownLayerSnapshots = new Map();
      this._compVisualIntervals = new Map();
      this._compVoidIntervals = new Map();
      // Adaptive memory buffer: scale cache capacity to cover up to 1 minute (60s) based on project fps
      // Prevents premature eviction while adjusting for device memory tiers
      const isMobile = (typeof window !== 'undefined' && (
        window.innerWidth <= 768 ||
        ('ontouchstart' in window && window.innerWidth <= 1024) ||
        (typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || ''))
      ));
      const devMem = (typeof navigator !== 'undefined' && navigator.deviceMemory) ? navigator.deviceMemory : (isMobile ? 4 : 12);
      this._devMem = devMem;
      this._isMobile = isMobile;
      this._lastSyncMs = 0;
      this._webpEncodeSupported = null;
      this._lastDemoteMs = 0;
    }

    get maxFrames() {
      const fps = this.fps || 60;
      let totalDur = 0;
      if (typeof window !== 'undefined') {
        if (typeof window.getProjectTotalDuration === 'function') {
          totalDur = window.getProjectTotalDuration();
        } else if (window.currentProjectState && typeof window.currentProjectState.duration === 'number') {
          totalDur = window.currentProjectState.duration;
        }
      }
      const projectFrames = totalDur > 0 ? Math.ceil(totalDur * fps) : Math.round(60 * fps);
      // Full-project capacity on all devices; GPU VRAM pressure is managed by maxHotBitmaps + 2-tier cold cache.
      return Math.max(projectFrames + 120, Math.round(60 * fps));
    }

    /**
     * Max uncompressed GPU ImageBitmaps kept "hot" in VRAM at once.
     * Excess frames beyond this window are demoted to compressed WebP cold cache
     * (local disk cache on Standalone, compact Blob on Web) so full-project caching never overflows VRAM.
     */
    get maxHotBitmaps() {
      let frameW = 540;
      let frameH = 960;
      if (typeof document !== 'undefined') {
        const activeCanvas = document.getElementById('editor-active-canvas');
        if (activeCanvas && activeCanvas.width > 0 && activeCanvas.height > 0) {
          frameW = activeCanvas.width;
          frameH = activeCanvas.height;
        }
      }
      const bytesPerFrame = Math.max(65536, frameW * frameH * 4);
      const byteBudget = (this._isMobile || (this._devMem && this._devMem <= 4))
        ? 120 * 1024 * 1024
        : ((this._devMem && this._devMem <= 8) ? 384 * 1024 * 1024 : 768 * 1024 * 1024);
      return Math.max(30, Math.floor(byteBudget / bytesPerFrame));
    }

    get frames() {
      const key = this.activeCompId || 'root';
      if (!this.pools.has(key)) {
        this.pools.set(key, new Map());
      }
      return this.pools.get(key);
    }

    getActiveCompId() {
      return this.activeCompId || 'root';
    }

    getPool(compId) {
      const key = compId || this.activeCompId || 'root';
      if (!this.pools.has(key)) {
        this.pools.set(key, new Map());
      }
      return this.pools.get(key);
    }

    deletePool(compId) {
      if (!compId || compId === 'root') return;
      if (this.pools.has(compId)) {
        const pool = this.pools.get(compId);
        const closedBitmaps = new Set();
        for (const entry of pool.values()) {
          if (entry && entry.bitmap && !closedBitmaps.has(entry.bitmap) && typeof entry.bitmap.close === 'function') {
            closedBitmaps.add(entry.bitmap);
            try { entry.bitmap.close(); } catch (_) {}
          }
        }
        pool.clear();
        this.pools.delete(compId);
      }
    }

    setActiveComp(compId = 'root') {
      const target = compId || 'root';
      if (this.activeCompId !== target) {
        this.activeCompId = target;
        if (!this.pools.has(target)) {
          this.pools.set(target, new Map());
        }
        this.rebuildOccupancyIntervals(null, target);
        this.ensureAudioOnlyFullCache();
        this.updateRulerUI();
        if (this.idleCacheEnabled) {
          this.scheduleIdleCheck();
        }
      }
    }

    get fps() {
      if (typeof window !== 'undefined') {
        if (typeof window.getProjectFps === 'function') {
          const pFps = window.getProjectFps();
          if (pFps && pFps > 0) return pFps;
        }
        if (typeof window.currentTimelineFps === 'number' && window.currentTimelineFps > 0) {
          return window.currentTimelineFps;
        }
        if (window.currentProjectState && window.currentProjectState.fps) {
          const pFps = parseInt(window.currentProjectState.fps, 10);
          if (pFps && pFps > 0) return pFps;
        }
      }
      return this._fps || 60;
    }

    set fps(val) {
      const parsed = parseInt(val, 10);
      if (parsed && parsed > 0) {
        this._fps = parsed;
      }
    }

    init({ rulerCanvasId = 'timeline-cache-ruler-bar', defaultFps = 60 } = {}) {
      if (defaultFps) this._fps = defaultFps;
      this.rulerCanvas = document.getElementById(rulerCanvasId);
      if (this.rulerCanvas) {
        this.rulerCtx = this.rulerCanvas.getContext('2d');
      }
      this.setupUserActivityListeners();
      this._bindBakingListeners();
      this._bindLifecycleCleanup();
      const savedIdle = typeof localStorage !== 'undefined' ? localStorage.getItem('oft_idle_cache') === 'true' : false;
      this.idleCacheEnabled = (typeof window !== 'undefined' && window.isPreviewCacheEnabled !== false) && savedIdle;
    }

    _bindLifecycleCleanup() {
      if (this._lifecycleCleanupBound || typeof window === 'undefined') return;
      this._lifecycleCleanupBound = true;
      const releaseAll = () => {
        try { this.stopIdleWorker(); } catch (_) {}
        try { this.stopLookaheadWorker(); } catch (_) {}
        try { this.clearAll('all'); } catch (_) {}
        if (Array.isArray(this._idleCanvasPool)) {
          for (let i = 0; i < this._idleCanvasPool.length; i++) {
            try {
              this._idleCanvasPool[i].width = 0;
              this._idleCanvasPool[i].height = 0;
            } catch (_) {}
          }
          this._idleCanvasPool = null;
        }
        if (this._audioOnlyCanvas) {
          try {
            this._audioOnlyCanvas.width = 0;
            this._audioOnlyCanvas.height = 0;
          } catch (_) {}
          this._audioOnlyCanvas = null;
        }
      };
      window.addEventListener('pagehide', releaseAll);
      window.addEventListener('beforeunload', releaseAll);
    }

    setFps(fps) {
      const parsed = parseInt(fps, 10);
      if (parsed && parsed !== this._fps) {
        this._fps = parsed;
        this.clearAll('all');
      }
    }

    setDraftMode(isDraft) {
      const boolVal = !!isDraft;
      if (this.isDraftMode !== boolVal) {
        this.isDraftMode = boolVal;
        this.clearAll('all');
      }
    }

    setIdleCacheEnabled(enabled) {
      this.idleCacheEnabled = !!enabled;
      if (!this.idleCacheEnabled) {
        this.stopIdleWorker();
      } else {
        this.scheduleIdleCheck();
      }
    }

    /**
     * Determine if a layer produces visual output on canvas.
     */
    isVisualLayer(layer) {
      if (!layer || layer.hidden) return false;
      const t = (layer.type || layer.mediaType || '').toLowerCase();
      if (t === 'audio' || t === 'null' || layer.isNull) return false;
      if (t === 'camera') return false;
      if (t === 'precomp') {
        let childLayers = layer.layers;
        if ((!Array.isArray(childLayers) || childLayers.length === 0) && layer.mediaId) {
          const ps = this._resolveProjectState();
          if (ps && Array.isArray(ps.layers)) {
            const sibling = ps.layers.find(l => l && l.id !== layer.id && l.mediaId === layer.mediaId && Array.isArray(l.layers) && l.layers.length > 0);
            if (sibling) childLayers = sibling.layers;
          }
        }
        if (!Array.isArray(childLayers) || childLayers.length === 0) return false;
        return childLayers.some(child => this.isVisualLayer(child));
      }
      return true;
    }

    _purgeAudioOnlyEntries(compId = null) {
      const targetComp = compId || this.activeCompId || 'root';
      const pool = this.getPool(targetComp);
      let purged = false;
      for (const [fIdx, entry] of pool.entries()) {
        if (entry && entry.isAudioOnly) {
          pool.delete(fIdx);
          purged = true;
        }
      }
      if (purged) {
        this._lastAudioOnlyCacheKey = null;
      }
      return purged;
    }

    _resolveProjectState(projectState = null) {
      if (projectState) return projectState;
      const winPs = (typeof window !== 'undefined') ? window.currentProjectState : null;
      if (winPs && Array.isArray(winPs.layers) && winPs.layers.length > 0) {
        return winPs;
      }
      if (winPs && winPs !== this._lastWindowProjectState) {
        return winPs;
      }
      return this._lastProjectState || winPs || null;
    }

    _computeOccupancyKey(projectState = null, compId = null) {
      const ps = this._resolveProjectState(projectState);
      const targetComp = compId || this.activeCompId || 'root';
      const totalDur = (typeof window !== 'undefined' && typeof window.getProjectTotalDuration === 'function')
        ? window.getProjectTotalDuration()
        : ((ps && typeof ps.duration === 'number' && ps.duration > 0) ? ps.duration : 60);
      if (!ps || !Array.isArray(ps.layers) || ps.layers.length === 0) {
        return `empty|${totalDur}`;
      }
      const layers = (targetComp === 'root' || !targetComp)
        ? (ps.layers || [])
        : ((typeof window !== 'undefined' && window.currentActivePrecomp && Array.isArray(window.currentActivePrecomp.layers))
          ? window.currentActivePrecomp.layers
          : (ps.layers || []));
      const pps = (typeof window !== 'undefined' && window.currentPixelsPerSecond) ? window.currentPixelsPerSecond : 80;
      let key = `${layers.length}|${totalDur}|${pps}`;
      for (let i = 0; i < layers.length; i++) {
        const l = layers[i];
        if (!l) continue;
        const vis = this.isVisualLayer(l) ? 1 : 0;
        const hid = l.hidden ? 1 : 0;
        const s = l.startSec !== undefined ? l.startSec : '';
        const d = l.durationSec !== undefined ? l.durationSec : '';
        const spx = l.startPx !== undefined ? l.startPx : '';
        const wpx = l.widthPx !== undefined ? l.widthPx : '';
        key += `;${l.id || i}:${vis}:${hid}:${s}:${d}:${spx}:${wpx}`;
      }
      return key;
    }

    _ensureOccupancySynced(projectState = null, compId = null) {
      const targetComp = compId || this.activeCompId || 'root';
      if (!this._compOccupancyKeys) this._compOccupancyKeys = new Map();
      // Hot path (hasFrame/getFrame/isTimeInVoidSpan run dozens of times per tick): never recompute the
      // layer-walking key every call. Explicit rebuilds (invalidateRange/syncStateWithProject/renderTimelineLayers)
      // refresh immediately; this lazy check is only a safety net, throttled (and skipped while playing).
      if (
        this._compVisualIntervals && this._compVisualIntervals.has(targetComp) &&
        this._compVoidIntervals && this._compVoidIntervals.has(targetComp)
      ) {
        const psQuick = this._resolveProjectState(projectState);
        const quickLen = (psQuick && Array.isArray(psQuick.layers)) ? psQuick.layers.length : -1;
        const countChanged = (this._occLayerCount === undefined) || (this._occLayerCount !== quickLen);
        this._occLayerCount = quickLen;
        if (!countChanged) {
          if (typeof window !== 'undefined' && window.isTimelinePlaying) return;
          const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
          if (this._lastOccCheckMs && (nowMs - this._lastOccCheckMs) < 200 && this._lastOccCheckComp === targetComp) return;
          this._lastOccCheckMs = nowMs;
          this._lastOccCheckComp = targetComp;
        }
      }
      const key = this._computeOccupancyKey(projectState, targetComp);
      if (
        this._compOccupancyKeys.get(targetComp) !== key ||
        !this._compVisualIntervals ||
        !this._compVisualIntervals.has(targetComp) ||
        !this._compVoidIntervals ||
        !this._compVoidIntervals.has(targetComp)
      ) {
        this.rebuildOccupancyIntervals(projectState, targetComp);
      }
    }

    /**
     * Compute disjoint visual intervals and complementary void intervals for the composition.
     */
    rebuildOccupancyIntervals(projectState = null, compId = null) {
      const ps = this._resolveProjectState(projectState);
      const targetComp = compId || this.activeCompId || 'root';
      if (!this._compVisualIntervals) this._compVisualIntervals = new Map();
      if (!this._compVoidIntervals) this._compVoidIntervals = new Map();
      if (!this._compOccupancyKeys) this._compOccupancyKeys = new Map();
      this._compOccupancyKeys.set(targetComp, this._computeOccupancyKey(ps, targetComp));
      this._audioOnlyMemo = null;
      this._bakingRangesMemo = null;

      const totalDur = (typeof window !== 'undefined' && typeof window.getProjectTotalDuration === 'function')
        ? window.getProjectTotalDuration()
        : ((ps && typeof ps.duration === 'number' && ps.duration > 0) ? ps.duration : 60);

      if (!ps || !Array.isArray(ps.layers) || ps.layers.length === 0) {
        this._compVisualIntervals.set(targetComp, []);
        this._compVoidIntervals.set(targetComp, []);
        return;
      }

      const layers = (targetComp === 'root' || !targetComp)
        ? (ps.layers || [])
        : ((typeof window !== 'undefined' && window.currentActivePrecomp && Array.isArray(window.currentActivePrecomp.layers))
          ? window.currentActivePrecomp.layers
          : (ps.layers || []));

      const currentFps = this.fps || 60;
      const seamMergeTolerance = 3.0 / currentFps;
      const minVoidSpanSec = 3.0 / currentFps;
      const pps = (typeof window !== 'undefined' && window.currentPixelsPerSecond) ? window.currentPixelsPerSecond : 80;
      const rawIntervals = [];
      let hasActiveAudio = false;

      for (let i = 0; i < layers.length; i++) {
        const l = layers[i];
        if (!l || l.hidden) continue;
        const t = (l.type || l.mediaType || '').toLowerCase();
        if (t === 'audio') {
          hasActiveAudio = true;
          continue;
        }
        if (!this.isVisualLayer(l)) continue;
        const b = this.getLayerBounds(l, pps);
        if (b.endSec > b.startSec) {
          let vStart = Math.max(0, b.startSec);
          let vEnd = Math.max(0, b.endSec);
          if (l.startPx !== undefined && l.widthPx !== undefined && pps > 0) {
            const pxS = Number(l.startPx) / pps;
            const pxE = (Number(l.startPx) + Number(l.widthPx)) / pps;
            if (Math.abs(pxS - b.startSec) < 0.1) vStart = Math.max(0, Math.min(vStart, pxS));
            if (Math.abs(pxE - b.endSec) < 0.1) vEnd = Math.max(vEnd, pxE);
          }
          rawIntervals.push([vStart, vEnd]);
        }
      }

      if (rawIntervals.length === 0) {
        this._compVisualIntervals.set(targetComp, []);
        this._compVoidIntervals.set(targetComp, hasActiveAudio ? [[0, Math.max(0.1, totalDur)]] : []);
        return;
      }

      // As soon as any visual layer exists in this composition, purge any full-timeline audio-only entries
      this._purgeAudioOnlyEntries(targetComp);

      // Merge overlapping or adjacent visual intervals (including <= 3-frame cut/snap seams)
      rawIntervals.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const mergedVisual = [];
      let cur = [rawIntervals[0][0], rawIntervals[0][1]];

      for (let i = 1; i < rawIntervals.length; i++) {
        const next = rawIntervals[i];
        if (next[0] <= cur[1] + seamMergeTolerance) {
          cur[1] = Math.max(cur[1], next[1]);
        } else {
          mergedVisual.push(cur);
          cur = [next[0], next[1]];
        }
      }
      mergedVisual.push(cur);
      this._compVisualIntervals.set(targetComp, mergedVisual);

      // Compute complement void intervals across [0, totalDur] where no visual layer exists
      const voidIntervals = [];
      let cursor = 0;

      for (let i = 0; i < mergedVisual.length; i++) {
        const span = mergedVisual[i];
        if (span[0] - cursor >= minVoidSpanSec) {
          voidIntervals.push([cursor, span[0]]);
        }
        cursor = Math.max(cursor, span[1]);
      }
      if (totalDur - cursor >= minVoidSpanSec) {
        voidIntervals.push([cursor, totalDur]);
      }
      this._compVoidIntervals.set(targetComp, voidIntervals);
      this._voidFrameCountCache = null;

      // Purge any stale rendered frames sitting strictly inside newly exposed void intervals
      const framePad = 1.5 / currentFps;
      const pool = this.getPool(targetComp);
      if (pool && pool.size > 0 && voidIntervals.length > 0) {
        for (const fIdx of Array.from(pool.keys())) {
          const fSec = fIdx / currentFps;
          for (let i = 0; i < voidIntervals.length; i++) {
            const vStart = voidIntervals[i][0] > 0 ? voidIntervals[i][0] + framePad : 0;
            const vEnd = voidIntervals[i][1] < totalDur - 0.001 ? voidIntervals[i][1] - framePad : voidIntervals[i][1];
            if (vEnd > vStart && fSec >= vStart && fSec <= vEnd) {
              const entry = pool.get(fIdx);
              this._releaseEntry(entry, targetComp);
              pool.delete(fIdx);
              break;
            }
          }
        }
      }
    }

    /**
     * Number of frames served by O(1) void/audio-only spans (not stored in the pool).
     * Needed so "everything is cached" short-circuits still fire when part of the timeline is audio-only.
     */
    _getVoidFrameCount(compId = null) {
      const targetComp = compId || this.activeCompId || 'root';
      const voids = this._compVoidIntervals ? this._compVoidIntervals.get(targetComp) : null;
      if (!voids || voids.length === 0) return 0;
      const fps = this.fps || 60;
      const c = this._voidFrameCountCache;
      if (c && c.voids === voids && c.fps === fps) return c.count;
      const framePad = 1.5 / fps;
      const totalDur = (typeof window !== 'undefined' && typeof window.getProjectTotalDuration === 'function')
        ? window.getProjectTotalDuration() : 60;
      let count = 0;
      for (let i = 0; i < voids.length; i++) {
        const s = voids[i][0] > 0 ? voids[i][0] + framePad : 0;
        const e = voids[i][1] < totalDur - 0.001 ? voids[i][1] - framePad : voids[i][1];
        if (e > s) count += Math.floor(e * fps + 1e-6) - Math.ceil(s * fps - 1e-6) + 1;
      }
      this._voidFrameCountCache = { voids, fps, count: Math.max(0, count) };
      return this._voidFrameCountCache.count;
    }

    /**
     * Fast check if a timestamp has active visual content in the active composition.
     */
    hasActiveVisualContentAt(sec, compId = null) {
      const targetComp = compId || this.activeCompId || 'root';
      this._ensureOccupancySynced(null, targetComp);
      const intervals = this._compVisualIntervals.get(targetComp);
      if (!intervals || intervals.length === 0) return false;
      for (let i = 0; i < intervals.length; i++) {
        const span = intervals[i];
        if (sec >= span[0] && sec < span[1]) {
          return true;
        }
        if (span[0] > sec) break;
      }
      return false;
    }

    /**
     * Fast check if a timestamp falls within a genuine void interval (empty canvas / audio-only span),
     * keeping a 1.5-frame safety margin away from any visual clip's start/end boundary ("di ujung-ujung").
     */
    isTimeInVoidSpan(sec, compId = null) {
      const targetComp = compId || this.activeCompId || 'root';
      this._ensureOccupancySynced(null, targetComp);
      const voids = this._compVoidIntervals ? this._compVoidIntervals.get(targetComp) : null;
      if (!voids || voids.length === 0) return false;
      const currentFps = this.fps || 60;
      const framePad = 1.5 / currentFps;
      const ps = this._resolveProjectState();
      const totalDur = (typeof window !== 'undefined' && typeof window.getProjectTotalDuration === 'function')
        ? window.getProjectTotalDuration()
        : ((ps && typeof ps.duration === 'number' && ps.duration > 0) ? ps.duration : 60);
      for (let i = 0; i < voids.length; i++) {
        const span = voids[i];
        const effStart = span[0] > 0 ? span[0] + framePad : 0;
        const effEnd = span[1] < totalDur - 0.001 ? span[1] - framePad : span[1];
        if (effEnd > effStart && sec >= effStart && sec <= effEnd) {
          return true;
        }
        if (span[0] > sec) break;
      }
      return false;
    }

    hasFrame(frameIndex, expectedWidth = null, expectedHeight = null, compId = null, allowCold = false) {
      const targetComp = compId || this.activeCompId;
      if (this.isAudioOnlyComposition(null, targetComp)) {
        return true;
      }
      const currentFps = this.fps || 60;
      if (this.isTimeInVoidSpan(frameIndex / currentFps, targetComp)) {
        return true;
      }
      const pool = this.getPool(targetComp);
      const entry = pool.get(frameIndex);
      if (!entry) return false;
      if (entry.isAudioOnly) {
        pool.delete(frameIndex);
        return false;
      }
      let expW = expectedWidth;
      let expH = expectedHeight;
      if ((!expW || !expH) && typeof document !== 'undefined') {
        const activeCanvas = document.getElementById('editor-active-canvas');
        if (activeCanvas && activeCanvas.width > 0 && activeCanvas.height > 0) {
          expW = activeCanvas.width;
          expH = activeCanvas.height;
        }
      }
      if (expW && expH && entry.width && entry.height) {
        if (Math.abs(entry.width - expW) > 2 || Math.abs(entry.height - expH) > 2) {
          this.deleteFrame(frameIndex, false, targetComp);
          return false;
        }
      }
      if (entry.cold) {
        if (allowCold) return true;
        // Frame is on cold disk/blob storage, not hot in VRAM yet: kick off async hydration + lookahead
        // and report false so playback never assumes a 0ms hot hit while triggering a live render.
        this._hydrateColdFrame(frameIndex, targetComp);
        this._prehydrateAroundFrame(frameIndex, targetComp);
        return false;
      }
      return !!entry.bitmap;
    }

    getFrame(frameIndex, expectedWidth = null, expectedHeight = null, compId = null) {
      const targetComp = compId || this.activeCompId;
      if (this.isAudioOnlyComposition(null, targetComp)) {
        return this._getAudioOnlyCanvas(expectedWidth, expectedHeight);
      }
      const currentFps = this.fps || 60;
      if (this.isTimeInVoidSpan(frameIndex / currentFps, targetComp)) {
        return this._getAudioOnlyCanvas(expectedWidth, expectedHeight);
      }
      const pool = this.getPool(targetComp);
      let entry = pool.get(frameIndex);
      let expW = expectedWidth;
      let expH = expectedHeight;
      if ((!expW || !expH) && typeof document !== 'undefined') {
        const activeCanvas = document.getElementById('editor-active-canvas');
        if (activeCanvas && activeCanvas.width > 0 && activeCanvas.height > 0) {
          expW = activeCanvas.width;
          expH = activeCanvas.height;
        }
      }
      if (!entry) {
        // Content-addressed frame dedup walks all layers and serializes props; skip during live
        // playback hot-path so animated frames never pay multi-millisecond hashing per miss.
        if (typeof window === 'undefined' || !window.isTimelinePlaying) {
          entry = this.tryReuseFrameByContent(frameIndex, expW, expH, targetComp);
        }
        if (!entry) return null;
      }
      if (entry.isAudioOnly) {
        pool.delete(frameIndex);
        return null;
      }
      if (expW && expH && entry.width && entry.height) {
        if (Math.abs(entry.width - expW) > 2 || Math.abs(entry.height - expH) > 2) {
          this.deleteFrame(frameIndex, false, targetComp);
          return null;
        }
      }
      if (entry.cold) {
        this._hydrateColdFrame(frameIndex, targetComp);
        this._prehydrateAroundFrame(frameIndex, targetComp);
        return null;
      }
      this._prehydrateAroundFrame(frameIndex, targetComp);
      return entry.bitmap;
    }

    _getContentIndex(compId = null) {
      const key = compId || this.activeCompId || 'root';
      if (!this._contentIndexByComp) this._contentIndexByComp = new Map();
      let idx = this._contentIndexByComp.get(key);
      if (!idx) {
        idx = new Map();
        this._contentIndexByComp.set(key, idx);
      }
      return idx;
    }

    _releaseEntry(entry, compId = null) {
      if (!entry) return;
      const nextRef = (entry._refCount || 1) - 1;
      entry._refCount = nextRef;
      if (nextRef > 0) return;
      if (entry._contentHash) {
        const idx = this._getContentIndex(compId);
        if (idx && idx.get(entry._contentHash) === entry) {
          idx.delete(entry._contentHash);
        }
      }
      if (!entry.shared && entry.bitmap && typeof entry.bitmap.close === 'function') {
        try { entry.bitmap.close(); } catch (_) {}
      }
      if (entry.diskKey && typeof window !== 'undefined' && window.OFTSNative && window.OFTSNative.previewCache) {
        try { window.OFTSNative.previewCache.remove(entry.diskKey); } catch (_) {}
      }
      entry.coldBlob = null;
    }

    _hashStrFnv1a(h, str) {
      if (!str) return h;
      for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      return h >>> 0;
    }

    _getPrecompVisualSig(precompLayer, depth = 0) {
      if (!precompLayer || depth > 4) return '0';
      let layers = precompLayer.layers;
      if ((!Array.isArray(layers) || layers.length === 0) && precompLayer.mediaId && typeof window !== 'undefined' && window.currentProjectState && Array.isArray(window.currentProjectState.layers)) {
        const sib = window.currentProjectState.layers.find(l => l && l.id !== precompLayer.id && l.mediaId === precompLayer.mediaId && Array.isArray(l.layers) && l.layers.length > 0);
        if (sib) layers = sib.layers;
      }
      if (!Array.isArray(layers) || layers.length === 0) return 'empty';
      let h = 2166136261;
      for (let i = 0; i < layers.length; i++) {
        const l = layers[i];
        if (!l || l.hidden || l.type === 'audio') continue;
        h = this._hashStrFnv1a(h, `|${l.type}:${l.shapeType || ''}:${l.mediaId || l.modelMediaId || l.fillMediaId || ''}:${l.startSec || 0}:${l.durationSec || 0}:${l.sourceOffsetSec || 0}:${l.speed || 1}:${l.posX || 0},${l.posY || 0},${l.posZ || 0}:${l.scaleW || 0},${l.scaleH || 0}:${l.rotation || 0},${l.rotX || 0},${l.rotY || 0},${l.rotZ || 0}:${l.opacity !== undefined ? l.opacity : 1}:${l.blendMode || ''}:${l.fillColor || ''}:${l.lightType || ''}:${l.intensity || 0}:${l.collapseTransformations ? 1 : 0}`);
        if (l.textProps) h = this._hashStrFnv1a(h, this._fastObjectSig(l.textProps));
        if (Array.isArray(l.effects) && l.effects.length > 0) h = this._hashStrFnv1a(h, this._fastObjectSig(l.effects));
        if (l.keyframes) h = this._hashStrFnv1a(h, this._fastObjectSig(l.keyframes));
        if (l.expressions) h = this._hashStrFnv1a(h, this._fastObjectSig(l.expressions));
        if (l.type === 'precomp') h = this._hashStrFnv1a(h, this._getPrecompVisualSig(l, depth + 1));
      }
      return h.toString(36);
    }

    computeFrameContentHash(frameIndex, compId = null) {
      if (typeof window === 'undefined') return null;
      const ps = window.currentProjectState;
      if (!ps) return null;
      const targetComp = compId || this.activeCompId || 'root';
      const layers = (targetComp !== 'root' && window.currentActivePrecomp && Array.isArray(window.currentActivePrecomp.layers))
        ? window.currentActivePrecomp.layers
        : (Array.isArray(ps.layers) ? ps.layers : null);
      if (!layers || layers.length === 0) return null;

      const fps = this.fps || 60;
      const sec = frameIndex / fps;
      const pps = window.currentPixelsPerSecond || 80;
      const getEff = typeof window.getLayerEffectivePropsAtTime === 'function' ? window.getLayerEffectivePropsAtTime : null;
      const TIME_DRIVEN_FX = this._timeDrivenFxSet || (this._timeDrivenFxSet = new Set([
        'particle-engine', 'wave-warp', 'turbulent-displace', 'fluid-fish', 'radio-waves',
        'scanline', 'texture-flux', 'shake', 'flicker', 'oscillate', 'swing', 'star-burst', 'rays'
      ]));

      let h = 2166136261;
      h = this._hashStrFnv1a(h, `${ps.bgColor || ''}|${ps.threeDEngine || 'classic'}|${ps.ambientOcclusion || 'disabled'}|${ps.shadowQuality || 'disabled'}|${ps.motionBlurEnabled ? 1 : 0}`);

      let activeCount = 0;
      for (let i = 0; i < layers.length; i++) {
        const l = layers[i];
        if (!l || l.hidden || l.type === 'audio' || l.type === 'null') continue;
        const startSec = l.startSec !== undefined ? l.startSec : ((l.startPx || 0) / pps);
        const durSec = l.durationSec !== undefined ? l.durationSec : ((l.widthPx || 320) / pps);
        if (sec < startSec - 0.0005 || sec >= startSec + durSec - 0.0005) continue;

        if (l.expressions && Object.keys(l.expressions).length > 0) return null;
        if (Array.isArray(l.effects)) {
          for (let ei = 0; ei < l.effects.length; ei++) {
            const ef = l.effects[ei];
            if (ef && !ef.disabled && TIME_DRIVEN_FX.has(ef.type)) return null;
          }
        }

        const eff = getEff ? (getEff(l, sec, null, layers) || l) : l;
        activeCount++;

        let localFrame = 0;
        if (l.type === 'precomp') {
          let innerSec = 0;
          if (typeof window !== 'undefined' && window.VideoCompEngine && typeof window.VideoCompEngine.computeLayerClipTime === 'function') {
            innerSec = window.VideoCompEngine.computeLayerClipTime(l, sec, pps);
          } else if (l.speedMode === 'time_remap') {
            innerSec = Math.max(0, eff.timeRemap !== undefined ? eff.timeRemap : ((l.sourceOffsetSec || 0) + (sec - startSec) * (l.speed || 1.0)));
          } else {
            const spd = (l.speed !== undefined) ? l.speed : 1.0;
            innerSec = spd < 0
              ? Math.max(0, (l.sourceOffsetSec || 0) + Math.max(0, durSec - (sec - startSec)) * Math.abs(spd))
              : Math.max(0, (l.sourceOffsetSec || 0) + (sec - startSec) * spd);
          }
          localFrame = Math.round(innerSec * fps);
          h = this._hashStrFnv1a(h, `|PC:${this._getPrecompVisualSig(l)}:${localFrame}:${l.collapseTransformations ? 1 : 0}`);
        } else if (l.type === 'video') {
          let clipSec = 0;
          if (typeof window !== 'undefined' && window.VideoCompEngine && typeof window.VideoCompEngine.computeLayerClipTime === 'function') {
            clipSec = window.VideoCompEngine.computeLayerClipTime(l, sec, pps);
          } else if (l.speedMode === 'time_remap') {
            clipSec = Math.max(0, eff.timeRemap !== undefined ? eff.timeRemap : ((l.sourceOffsetSec || 0) + (sec - startSec) * (l.speed || 1.0)));
          } else {
            const spd = (l.speed !== undefined) ? l.speed : 1.0;
            clipSec = spd < 0
              ? Math.max(0, (l.sourceOffsetSec || 0) + Math.max(0, durSec - (sec - startSec)) * Math.abs(spd))
              : Math.max(0, (l.sourceOffsetSec || 0) + (sec - startSec) * spd);
          }
          localFrame = Math.round(clipSec * fps);
          let vidBgTag = '';
          if (typeof window !== 'undefined' && window.FishBgRemovalEngine && typeof window.FishBgRemovalEngine.isLayerMattingActive === 'function' && window.FishBgRemovalEngine.isLayerMattingActive(l)) {
            const bgKey = l.mediaId || l.dataUrl || l.id;
            const hasCutout = (!l._bgRemovalError && typeof window.FishBgRemovalEngine.getVideoCutoutFrame === 'function')
              ? Boolean(window.FishBgRemovalEngine.getVideoCutoutFrame(bgKey, localFrame))
              : false;
            vidBgTag = `:bg1:${l._extractComplete ? 1 : 0}:${hasCutout ? 1 : 0}:${l._bgRemovalError ? 1 : 0}`;
          }
          h = this._hashStrFnv1a(h, `|VID:${l.mediaId || l.dataUrl || ''}:${localFrame}${vidBgTag}`);
        } else if (l.shapeType === '3d_model') {
          const mdlBundle = (typeof window !== 'undefined' && window.Fish3DLoader && typeof window.Fish3DLoader.getModel === 'function')
            ? window.Fish3DLoader.getModel(l.modelMediaId)
            : null;
          const mdlAnimTag = (mdlBundle && Array.isArray(mdlBundle.animations) && mdlBundle.animations.length > 0)
            ? (`:f${Math.round(Math.max(0, sec - startSec) * fps)}:${l.modelAnimIndex || 0}`)
            : '';
          h = this._hashStrFnv1a(h, `|3DM:${l.modelMediaId || ''}:${l.materialSlots ? this._fastObjectSig(l.materialSlots) : ''}${mdlAnimTag}`);
        } else if (l.type === 'text') {
          const tp = l.textProps || {};
          const rawIn = tp.animIn || tp.animation || 'none';
          const rawMid = tp.animMid || 'none';
          const rawOut = tp.animOut || 'none';
          const hasTextAnim = (rawIn !== 'none') || (rawMid !== 'none') || (rawOut !== 'none');
          let txtTimeTag = '';
          if (hasTextAnim) {
            const localSec = Math.max(0, sec - startSec);
            const inDur = Math.max(0.1, Number(tp.animInDuration || tp.animDuration) || 0.8);
            const outDur = Math.max(0.1, Number(tp.animOutDuration) || 0.6);
            const outStart = Math.max(inDur, durSec - outDur);
            const isCont = (rawMid !== 'none');
            const inActive = (rawIn !== 'none') && localSec <= inDur + 0.05;
            const outActive = (rawOut !== 'none') && localSec >= outStart - 0.05;
            txtTimeTag = (isCont || inActive || outActive) ? (`:f${Math.round(localSec * fps)}`) : ':steady';
          }
          h = this._hashStrFnv1a(h, `|TXT:${tp ? this._fastObjectSig(tp) : (l.name || '')}:${l.materialSlots ? this._fastObjectSig(l.materialSlots) : ''}${txtTimeTag}`);
        } else {
          let photoBgTag = '';
          if (typeof window !== 'undefined' && window.FishBgRemovalEngine && typeof window.FishBgRemovalEngine.isLayerMattingActive === 'function' && window.FishBgRemovalEngine.isLayerMattingActive(l)) {
            const hasPhotoCutout = (!l._bgRemovalError && typeof window.FishBgRemovalEngine.getPhotoCutout === 'function')
              ? Boolean(window.FishBgRemovalEngine.getPhotoCutout(l))
              : Boolean(l._bgCutoutBitmap && !l._bgRemovalError);
            photoBgTag = `:bg1:${hasPhotoCutout ? 1 : 0}:${l._bgRemovalError ? 1 : 0}`;
          }
          h = this._hashStrFnv1a(h, `|${l.type}:${l.shapeType || ''}:${l.mediaId || l.fillMediaId || l.fillColor || ''}:${l.lightType || ''}:${eff.intensity !== undefined ? Math.round(eff.intensity) : (l.intensity || 0)}:${eff.cameraLens || l.cameraLens || 0}:${eff.cameraZoom || l.cameraZoom || 0}${photoBgTag}`);
        }

        // Quantized effective transform & appearance at sec (independent of layer.id & startSec)
        const px = Math.round((eff.posX !== undefined ? eff.posX : (l.posX || 0)) * 10);
        const py = Math.round((eff.posY !== undefined ? eff.posY : (l.posY || 0)) * 10);
        const pz = Math.round((eff.posZ !== undefined ? eff.posZ : (l.posZ || 0)) * 10);
        const sw = Math.round((eff.scaleW !== undefined ? eff.scaleW : (l.scaleW || 0)) * 10);
        const sh = Math.round((eff.scaleH !== undefined ? eff.scaleH : (l.scaleH || 0)) * 10);
        const sz = Math.round((eff.scaleZ !== undefined ? eff.scaleZ : (l.scaleZ || 0)) * 10);
        const rx = Math.round((eff.rotX !== undefined ? eff.rotX : (l.rotX || 0)) * 10);
        const ry = Math.round((eff.rotY !== undefined ? eff.rotY : (l.rotY || 0)) * 10);
        const rz = Math.round((eff.rotZ !== undefined ? eff.rotZ : (eff.rotation !== undefined ? eff.rotation : (l.rotation || 0))) * 10);
        const op = Math.round((eff.opacity !== undefined ? eff.opacity : (l.opacity !== undefined ? l.opacity : 1)) * 1000);
        h = this._hashStrFnv1a(h, `:${px},${py},${pz},${sw},${sh},${sz},${rx},${ry},${rz},${op}:${l.blendMode || ''}:${l.is3D ? 1 : 0}:${l.roundness || 0}`);
        const effFx = Array.isArray(eff.effects) ? eff.effects : l.effects;
        if (Array.isArray(effFx) && effFx.length > 0) {
          h = this._hashStrFnv1a(h, this._fastObjectSig(effFx));
        }
      }

      if (activeCount === 0) return null;
      return `c_${h.toString(36)}_${activeCount}`;
    }

    tryReuseFrameByContent(frameIndex, expectedWidth = null, expectedHeight = null, compId = null) {
      const targetComp = compId || this.activeCompId;
      const contentIdx = this._getContentIndex(targetComp);
      if (!contentIdx || contentIdx.size === 0) return null;

      const hash = this.computeFrameContentHash(frameIndex, targetComp);
      if (!hash) return null;
      const existing = contentIdx.get(hash);
      if (!existing || existing.cold || existing.isPendingBitmap || !existing.bitmap) return null;

      if (expectedWidth && expectedHeight && existing.width && existing.height) {
        if (Math.abs(existing.width - expectedWidth) > 2 || Math.abs(existing.height - expectedHeight) > 2) {
          return null;
        }
      }

      const pool = this.getPool(targetComp);
      if (pool.get(frameIndex) === existing) return existing;
      existing._refCount = (existing._refCount || 1) + 1;
      pool.set(frameIndex, existing);
      if (this._missedPlaybackFrames) {
        this._missedPlaybackFrames.delete(frameIndex);
      }
      this._scheduleRulerUpdate();
      return existing;
    }

    _getCurrentPlayheadFrame() {
      const currentFps = this.fps || 60;
      const pps = (typeof window !== 'undefined' && window.currentPixelsPerSecond) ? window.currentPixelsPerSecond : 80;
      const curSec = (typeof window !== 'undefined' && typeof window.getCurrentPlayheadTime === 'function')
        ? window.getCurrentPlayheadTime()
        : ((typeof window !== 'undefined' && window.timelinePanX !== undefined) ? Math.abs(window.timelinePanX) / pps : 0);
      return Math.round(curSec * currentFps);
    }

    _supportsWebpEncode() {
      if (this._webpEncodeSupported !== null && this._webpEncodeSupported !== undefined) {
        return this._webpEncodeSupported;
      }
      try {
        if (typeof document !== 'undefined') {
          const c = document.createElement('canvas');
          c.width = 2;
          c.height = 2;
          if (typeof c.toDataURL === 'function') {
            this._webpEncodeSupported = c.toDataURL('image/webp').startsWith('data:image/webp');
            return this._webpEncodeSupported;
          }
        }
      } catch (_) {}
      this._webpEncodeSupported = false;
      return false;
    }

    _resolveColdEncodeMime() {
      const activePrecomp = (typeof window !== 'undefined' && window.currentActivePrecomp) ? window.currentActivePrecomp : null;
      const ps = (typeof window !== 'undefined' && window.currentProjectState) ? window.currentProjectState : null;
      const bg = (activePrecomp && activePrecomp.bgColor !== undefined)
        ? activePrecomp.bgColor
        : (ps ? ps.bgColor : '#000000');
      const isOpaque = !!(bg && bg !== 'transparent');
      if (isOpaque) {
        // Hardware-accelerated JPEG on WebKit/macOS, Chromium, and Firefox — 5-20x faster than WebP/PNG
        return 'image/jpeg';
      }
      if (this._supportsWebpEncode()) {
        return 'image/webp';
      }
      // WebKit/Safari silently falls back to slow multi-MB lossless PNG when image/webp isn't supported;
      // returning null skips slow PNG demotion and falls back to clean LRU eviction instead of freezing.
      return null;
    }

    async _encodeBitmapToColdBlob(bitmap, w, h) {
      const mime = this._resolveColdEncodeMime();
      if (!mime) return null;
      const quality = mime === 'image/jpeg' ? 0.86 : 0.84;
      try {
        if (typeof OffscreenCanvas !== 'undefined') {
          if (!this._demoteCanvas || this._demoteCanvas.width !== w || this._demoteCanvas.height !== h) {
            this._demoteCanvas = new OffscreenCanvas(w, h);
            this._demoteCtx = this._demoteCanvas.getContext('2d');
          }
          if (this._demoteCtx) {
            this._demoteCtx.globalCompositeOperation = 'copy';
            this._demoteCtx.drawImage(bitmap, 0, 0, w, h);
            this._demoteCtx.globalCompositeOperation = 'source-over';
            return await this._demoteCanvas.convertToBlob({ type: mime, quality });
          }
        }
        if (typeof document !== 'undefined') {
          if (!this._demoteDomCanvas) this._demoteDomCanvas = document.createElement('canvas');
          if (this._demoteDomCanvas.width !== w || this._demoteDomCanvas.height !== h) {
            this._demoteDomCanvas.width = w;
            this._demoteDomCanvas.height = h;
          }
          const dCtx = this._demoteDomCanvas.getContext('2d');
          if (dCtx) {
            dCtx.globalCompositeOperation = 'copy';
            dCtx.drawImage(bitmap, 0, 0, w, h);
            dCtx.globalCompositeOperation = 'source-over';
            return await new Promise((res) => this._demoteDomCanvas.toBlob(res, mime, quality));
          }
        }
      } catch (_) {}
      return null;
    }

    _hasActiveVideoLayers() {
      const ps = (typeof window !== 'undefined') ? window.currentProjectState : null;
      const list = (typeof window !== 'undefined' && window.currentActivePrecomp && Array.isArray(window.currentActivePrecomp.layers))
        ? window.currentActivePrecomp.layers
        : (ps && Array.isArray(ps.layers) ? ps.layers : null);
      if (!list || !list.length) return false;
      const check = (arr) => {
        for (let i = 0; i < arr.length; i++) {
          const l = arr[i];
          if (!l || l.hidden) continue;
          if (l.type === 'video' || l.mediaType === 'video') return true;
          if (l.type === 'precomp' && Array.isArray(l.layers) && check(l.layers)) return true;
        }
        return false;
      };
      return check(list);
    }

    _demoteHotFramesIfNeeded(compId = null) {
      if (typeof createImageBitmap !== 'function') return;
      const targetComp = compId || this.activeCompId || 'root';
      const pool = this.getPool(targetComp);
      const hotLimit = this.maxHotBitmaps;
      if (pool.size <= hotLimit) return;

      const isPlayingNow = (typeof window !== 'undefined' && !!window.isTimelinePlaying);
      if (!this._demoteInFlight) this._demoteInFlight = 0;
      const maxDemoteConcurrent = isPlayingNow ? 1 : 2;
      if (this._demoteInFlight >= maxDemoteConcurrent) return;

      const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      if (isPlayingNow && this._lastDemoteMs && (nowMs - this._lastDemoteMs) < 90) return;

      let hotCount = 0;
      let worstIdx = -1;
      let worstDist = -1;
      const curFrame = this._getCurrentPlayheadFrame();

      for (const [fIdx, entry] of pool.entries()) {
        if (!entry || entry.shared || entry.cold || entry.demoting || entry.isPendingBitmap || !entry.bitmap) continue;
        hotCount++;
        const dist = Math.abs(fIdx - curFrame);
        if (dist > worstDist) {
          worstDist = dist;
          worstIdx = fIdx;
        }
      }

      if (hotCount <= hotLimit || worstIdx === -1) return;
      // On Android/mobile during live playback (especially with video), never stall the main thread
      // with synchronous canvas.toBlob() WebP compression; drop the furthest frame if over soft slack.
      if (this._isMobile && isPlayingNow) {
        if (hotCount > hotLimit + 10) {
          this.deleteFrame(worstIdx, false, targetComp);
        }
        return;
      }
      const entry = pool.get(worstIdx);
      if (!entry || !entry.bitmap) return;

      // If no fast cold encoder is available (e.g. transparent comp on WebKit without WebP encode),
      // cleanly drop the furthest hot frame instead of stalling the main thread with lossless PNG encoding.
      if (!this._resolveColdEncodeMime()) {
        this.deleteFrame(worstIdx, false, targetComp);
        return;
      }

      this._lastDemoteMs = nowMs;
      entry.demoting = true;
      this._demoteInFlight++;
      const bmp = entry.bitmap;
      const w = entry.width || bmp.width || 320;
      const h = entry.height || bmp.height || 180;
      const diskKey = `${String(targetComp).replace(/[^a-zA-Z0-9_-]/g, '_')}_f${worstIdx}`;

      // Defer cold encode off the immediate rAF render stack so canvas presentation is never blocked.
      const runDemote = () => {
        if (pool.get(worstIdx) !== entry || entry.bitmap !== bmp) {
          entry.demoting = false;
          this._demoteInFlight = Math.max(0, (this._demoteInFlight || 1) - 1);
          return;
        }
        this._encodeBitmapToColdBlob(bmp, w, h).then(async (blob) => {
          if (!blob || pool.get(worstIdx) !== entry) {
            entry.demoting = false;
            return;
          }
          const nativeCache = (typeof window !== 'undefined' && window.OFTSNative && window.OFTSNative.previewCache)
            ? window.OFTSNative.previewCache
            : null;
          if (nativeCache && typeof nativeCache.write === 'function') {
            try {
              await nativeCache.write(diskKey, blob);
              if (pool.get(worstIdx) === entry) {
                entry.diskKey = diskKey;
                entry.coldMime = blob.type || '';
                entry.coldBlob = null;
                entry.cold = true;
                entry.demoting = false;
                entry.bitmap = null;
                if (typeof bmp.close === 'function') {
                  try { bmp.close(); } catch (_) {}
                }
              }
              return;
            } catch (_) {}
          }
          if (pool.get(worstIdx) === entry) {
            entry.coldMime = blob.type || '';
            entry.coldBlob = blob;
            entry.cold = true;
            entry.demoting = false;
            entry.bitmap = null;
            if (typeof bmp.close === 'function') {
              try { bmp.close(); } catch (_) {}
            }
          }
        }).catch(() => {
          entry.demoting = false;
        }).finally(() => {
          this._demoteInFlight = Math.max(0, (this._demoteInFlight || 1) - 1);
        });
      };

      if (typeof setTimeout === 'function') {
        setTimeout(runDemote, 0);
      } else {
        runDemote();
      }
    }

    _hydrateColdFrame(frameIndex, compId = null) {
      if (typeof createImageBitmap !== 'function') return;
      const targetComp = compId || this.activeCompId || 'root';
      const pool = this.getPool(targetComp);
      const entry = pool.get(frameIndex);
      if (!entry || !entry.cold || entry.hydrating) return;
      if (!this._hydrateInFlight) this._hydrateInFlight = 0;
      if (this._hydrateInFlight >= 4) return;

      entry.hydrating = true;
      this._hydrateInFlight++;

      const loadBlob = async () => {
        if (entry.coldBlob) return entry.coldBlob;
        const nativeCache = (typeof window !== 'undefined' && window.OFTSNative && window.OFTSNative.previewCache)
          ? window.OFTSNative.previewCache
          : null;
        if (entry.diskKey && nativeCache && typeof nativeCache.url === 'function') {
          const resp = await fetch(nativeCache.url(entry.diskKey));
          if (!resp.ok) return null;
          const rawBlob = await resp.blob();
          if (entry.coldMime && rawBlob && rawBlob.type !== entry.coldMime && typeof rawBlob.slice === 'function') {
            return rawBlob.slice(0, rawBlob.size, entry.coldMime);
          }
          return rawBlob;
        }
        return null;
      };

      loadBlob().then((blob) => {
        if (!blob || pool.get(frameIndex) !== entry) return null;
        return createImageBitmap(blob);
      }).then((bmp) => {
        if (!bmp) {
          if (pool.get(frameIndex) === entry) entry.hydrating = false;
          return;
        }
        if (pool.get(frameIndex) === entry) {
          entry.bitmap = bmp;
          entry.cold = false;
          entry.hydrating = false;
          this._demoteHotFramesIfNeeded(targetComp);
        } else if (typeof bmp.close === 'function') {
          try { bmp.close(); } catch (_) {}
        }
      }).catch(() => {
        entry.hydrating = false;
      }).finally(() => {
        this._hydrateInFlight = Math.max(0, (this._hydrateInFlight || 1) - 1);
      });
    }

    _prehydrateAroundFrame(frameIndex, compId = null) {
      const targetComp = compId || this.activeCompId || 'root';
      const pool = this.getPool(targetComp);
      if (!pool || pool.size <= this.maxHotBitmaps) return;
      if (this._hydrateInFlight && this._hydrateInFlight >= 4) return;
      const totalDur = (typeof window !== 'undefined' && typeof window.getProjectTotalDuration === 'function')
        ? window.getProjectTotalDuration()
        : 0;
      const totalFrames = totalDur > 0 ? Math.ceil(totalDur * (this.fps || 60)) : 0;
      const shouldWrap = totalFrames > 0 && (typeof window === 'undefined' || window.isPlaybackLoopEnabled !== false);
      for (let offset = 1; offset <= 30; offset++) {
        if (this._hydrateInFlight && this._hydrateInFlight >= 4) break;
        let f = frameIndex + offset;
        if (shouldWrap && f > totalFrames) {
          f = f - totalFrames - 1;
        }
        const e = pool.get(f);
        if (e && e.cold && !e.hydrating) {
          this._hydrateColdFrame(f, targetComp);
        }
      }
    }

    /**
     * Check if the active composition only contains audio layers (and no visible visual layers).
     * When true, the entire timeline duration can be cached instantaneously using a single shared background frame.
     */
    isAudioOnlyComposition(projectState = null, compId = null) {
      // Layers cannot change mid-playback; avoid re-walking all layers on every hasFrame/getFrame call.
      if (!projectState && typeof window !== 'undefined' && window.isTimelinePlaying) {
        const memoComp = compId || this.activeCompId || 'root';
        const m = this._audioOnlyMemo;
        if (m && m.comp === memoComp) return m.value;
        const v = this._computeIsAudioOnlyComposition(null, memoComp);
        this._audioOnlyMemo = { comp: memoComp, value: v };
        return v;
      }
      this._audioOnlyMemo = null;
      return this._computeIsAudioOnlyComposition(projectState, compId);
    }

    _computeIsAudioOnlyComposition(projectState = null, compId = null) {
      const ps = this._resolveProjectState(projectState);
      if (!ps || !Array.isArray(ps.layers) || ps.layers.length === 0) return false;
      const targetComp = compId || this.activeCompId || 'root';
      const layers = (targetComp === 'root' || !targetComp)
        ? (ps.layers || [])
        : ((typeof window !== 'undefined' && window.currentActivePrecomp && Array.isArray(window.currentActivePrecomp.layers))
          ? window.currentActivePrecomp.layers
          : (ps.layers || []));
      if (layers.length === 0) return false;

      let hasActiveAudio = false;
      for (let i = 0; i < layers.length; i++) {
        const l = layers[i];
        if (!l || l.hidden) continue;
        const t = (l.type || l.mediaType || '').toLowerCase();
        if (t === 'audio') {
          hasActiveAudio = true;
        } else if (t === 'null' || l.isNull) {
          continue;
        } else {
          // Any visible visual layer (video, image, text, shape, precomp, adjustment, camera, etc.)
          return false;
        }
      }
      return hasActiveAudio;
    }

    _getAudioOnlyCanvas(width = null, height = null, bgColor = null) {
      if (typeof document === 'undefined') return null;
      const activeCanvas = document.getElementById('editor-active-canvas');
      const w = Math.max(16, Number(width) || (activeCanvas && activeCanvas.width) || 640);
      const h = Math.max(16, Number(height) || (activeCanvas && activeCanvas.height) || 360);
      const activePrecomp = (typeof window !== 'undefined' && window.currentActivePrecomp) ? window.currentActivePrecomp : null;
      const ps = (typeof window !== 'undefined' && window.currentProjectState) ? window.currentProjectState : null;
      const resolvedBg = bgColor !== null && bgColor !== undefined
        ? bgColor
        : ((activePrecomp && activePrecomp.bgColor !== undefined) ? activePrecomp.bgColor : ((ps && ps.bgColor) || 'transparent'));
      const effectiveBg = (resolvedBg && resolvedBg !== 'transparent') ? resolvedBg : 'transparent';

      if (!this._audioOnlyCanvas) {
        this._audioOnlyCanvas = document.createElement('canvas');
      }
      if (this._audioOnlyCanvas.width !== w || this._audioOnlyCanvas.height !== h || this._audioOnlyBg !== effectiveBg) {
        this._audioOnlyCanvas.width = w;
        this._audioOnlyCanvas.height = h;
        this._audioOnlyBg = effectiveBg;
        const ctx = this._audioOnlyCanvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, w, h);
          if (effectiveBg !== 'transparent') {
            ctx.fillStyle = effectiveBg;
            ctx.fillRect(0, 0, w, h);
          }
        }
      }
      return this._audioOnlyCanvas;
    }

    /**
     * Instantly populate the full project duration cache when the timeline only has audio layer(s).
     * Uses a single shared entry across all frames (0 .. totalFrames) so memory usage is ~0 MB
     * and the green cache bar is immediately 100% full for adding beatmarks.
     */
    ensureAudioOnlyFullCache(projectState = null, compId = null) {
      if (typeof window !== 'undefined' && (window.isExporting || window.isPreviewCacheEnabled === false)) return false;
      const targetComp = compId || this.activeCompId || 'root';
      if (!this.isAudioOnlyComposition(projectState, targetComp)) {
        if (this._purgeAudioOnlyEntries(targetComp)) {
          this.updateRulerUI();
        }
        return false;
      }

      const totalDur = (typeof window !== 'undefined' && typeof window.getProjectTotalDuration === 'function')
        ? window.getProjectTotalDuration()
        : 0;
      if (totalDur <= 0) return false;

      const currentFps = this.fps || 60;
      const totalFrames = Math.ceil(totalDur * currentFps);
      const pool = this.getPool(targetComp);
      const activePrecomp = (typeof window !== 'undefined' && window.currentActivePrecomp) ? window.currentActivePrecomp : null;
      const ps = this._resolveProjectState(projectState);
      const bg = (activePrecomp && activePrecomp.bgColor !== undefined) ? activePrecomp.bgColor : ((ps && ps.bgColor) || 'transparent');

      // Fast check if already fully populated for this exact audio-only duration and background
      if (
        pool.size >= totalFrames + 1 &&
        this._lastAudioOnlyCacheKey === `${targetComp}:${totalFrames}:${currentFps}:${bg}:${this.isDraftMode ? 1 : 0}` &&
        pool.has(0) &&
        pool.has(totalFrames)
      ) {
        return true;
      }

      const bgCanvas = this._getAudioOnlyCanvas(null, null, bg);
      if (!bgCanvas) return false;

      const sharedEntry = {
        bitmap: bgCanvas,
        isDraft: this.isDraftMode,
        isAudioOnly: true,
        shared: true,
        width: bgCanvas.width,
        height: bgCanvas.height
      };

      for (let f = 0; f <= totalFrames; f++) {
        pool.set(f, sharedEntry);
      }
      this._lastAudioOnlyCacheKey = `${targetComp}:${totalFrames}:${currentFps}:${bg}:${this.isDraftMode ? 1 : 0}`;

      // Upgrade sharedEntry.bitmap to hardware ImageBitmap asynchronously if supported
      if (typeof createImageBitmap === 'function') {
        createImageBitmap(bgCanvas).then((bmp) => {
          if (bmp && sharedEntry.bitmap === bgCanvas) {
            sharedEntry.bitmap = bmp;
          } else if (bmp && typeof bmp.close === 'function') {
            try { bmp.close(); } catch (_) {}
          }
        }).catch(() => {});
      }

      this.updateRulerUI();
      return true;
    }

    /**
     * Evict the single worst frame from the current pool when over maxFrames limit.
     * Frames outside project duration bounds are purged first; if pool exceeds device memory cap,
     * furthest frame from playhead is evicted so browser GPU memory never crashes.
     */
    _evictIfNeeded(compId = null) {
      const targetComp = compId || this.activeCompId;
      const pool = this.getPool(targetComp);
      const totalDur = (typeof window !== 'undefined' && typeof window.getProjectTotalDuration === 'function')
        ? window.getProjectTotalDuration()
        : 0;
      const currentFps = this.fps || 60;
      const totalProjectFrames = Math.ceil(totalDur * currentFps);
      const memCap = this.maxFrames || Math.round(5 * currentFps);
      const effectiveMax = memCap;
      if (pool.size <= effectiveMax) return;

      const pps = (typeof window !== 'undefined' && window.currentPixelsPerSecond) ? window.currentPixelsPerSecond : 80;
      const curSec = (typeof window !== 'undefined' && typeof window.getCurrentPlayheadTime === 'function')
        ? window.getCurrentPlayheadTime()
        : ((typeof window !== 'undefined' && window.timelinePanX !== undefined) ? Math.abs(window.timelinePanX) / pps : 0);
      const curFrame = Math.round(curSec * currentFps);

      let worstIdx = -1;
      let worstScore = -Infinity;

      for (const fIdx of pool.keys()) {
        const inFlightKey = `${targetComp}:${fIdx}`;
        if (this._inFlightFrames && this._inFlightFrames.has(inFlightKey)) continue; // never evict in-flight
        const dist = Math.abs(fIdx - curFrame);
        let score = dist;
        if (fIdx < 0 || fIdx > totalProjectFrames) {
          score += 100000;
        }
        if (score > worstScore) {
          worstScore = score;
          worstIdx = fIdx;
        }
      }

      if (worstIdx !== -1) {
        this.deleteFrame(worstIdx, false, targetComp);
      }
    }

    /**
     * Check if a frame is part of a contiguous cached sequence.
     * Prevents playback strobe/jitter when cache has gaps or isolated frames.
     * minRun=2: AE-like behavior — just 2 contiguous frames are enough to allow cache playback.
     */
    isContiguousPlaybackFrame(frameIndex, minRun = 2) {
      const targetComp = this.activeCompId || 'root';
      if (this.isAudioOnlyComposition(null, targetComp)) return true;
      const currentFps = this.fps || 60;
      if (this.isTimeInVoidSpan(frameIndex / currentFps, targetComp)) return true;
      if (!this.frames.has(frameIndex)) return false;
      const totalDur = (typeof window !== 'undefined' && typeof window.getProjectTotalDuration === 'function')
        ? window.getProjectTotalDuration()
        : 0;
      const effectiveMinRun = totalDur > 0 ? Math.min(minRun, Math.max(1, Math.ceil(totalDur * currentFps))) : minRun;

      let count = 0;
      let f = frameIndex;
      while (this.frames.has(f) || this.isTimeInVoidSpan(f / currentFps, targetComp)) {
        count++;
        if (count >= effectiveMinRun) return true;
        f--;
      }
      f = frameIndex + 1;
      while (this.frames.has(f) || this.isTimeInVoidSpan(f / currentFps, targetComp)) {
        count++;
        if (count >= effectiveMinRun) return true;
        f++;
      }
      return count >= effectiveMinRun;
    }

    // Throttled ruler update: avoid 40fps full-width ruler redraws during idle caching
    _scheduleRulerUpdate() {
      if (typeof window !== 'undefined' && window.isExporting) return;
      if (this._rulerUpdatePending) return;
      this._rulerUpdatePending = true;
      const delay = (typeof window !== 'undefined' && window.isTimelinePlaying) ? 250 : 120;
      setTimeout(() => {
        this._rulerUpdatePending = false;
        this.updateRulerUI();
      }, delay);
    }

    _acquireScratchCanvas(w, h) {
      if (typeof document === 'undefined') return null;
      if (!this._idleCanvasPool) {
        this._idleCanvasPool = [];
        const poolSize = this._isMobile ? 6 : 8;
        for (let i = 0; i < poolSize; i++) {
          const c = document.createElement('canvas');
          c._fromCachePool = true;
          this._idleCanvasPool.push(c);
        }
        this._idlePoolIdx = 0;
      }
      const poolLen = this._idleCanvasPool.length;
      for (let attempt = 0; attempt < poolLen; attempt++) {
        const candidate = this._idleCanvasPool[(this._idlePoolIdx + attempt) % poolLen];
        if (!candidate._busy) {
          this._idlePoolIdx = (this._idlePoolIdx + attempt + 1) % poolLen;
          candidate._busy = true;
          if (candidate.width !== w || candidate.height !== h) {
            candidate.width = w;
            candidate.height = h;
          }
          return candidate;
        }
      }
      return null;
    }

    async setFrameFromCanvas(frameIndex, sourceCanvas, isDraft = this.isDraftMode, compId = null) {
      if (typeof window !== 'undefined' && window.isExporting) {
        if (sourceCanvas && sourceCanvas._fromCachePool) sourceCanvas._busy = false;
        return;
      }
      if (!sourceCanvas || sourceCanvas.width === 0 || sourceCanvas.height === 0) {
        if (sourceCanvas && sourceCanvas._fromCachePool) sourceCanvas._busy = false;
        return;
      }
      const targetComp = compId || this.activeCompId;
      const currentFps = this.fps || 60;
      const targetSec = frameIndex / currentFps;
      if (this.isTimeBaking(targetSec)) {
        if (sourceCanvas._fromCachePool) sourceCanvas._busy = false;
        return;
      }
      if (this.ensureAudioOnlyFullCache(null, targetComp)) {
        if (sourceCanvas._fromCachePool) sourceCanvas._busy = false;
        return;
      }
      if (this.isTimeInVoidSpan(targetSec, targetComp)) {
        if (sourceCanvas._fromCachePool) sourceCanvas._busy = false;
        return;
      }
      const targetPool = this.getPool(targetComp);
      // Only skip if the frame is ALREADY hot in VRAM (if it's cold and we just live-rendered it, upgrade it!)
      if (this.hasFrame(frameIndex, sourceCanvas.width, sourceCanvas.height, targetComp, false)) {
        if (sourceCanvas._fromCachePool) sourceCanvas._busy = false;
        return;
      }

      if (!this._pendingFrames) this._pendingFrames = new Set();
      if (!this._inFlightFrames) this._inFlightFrames = new Set();
      if (!this._frameGen) this._frameGen = new Map();
      const inFlightKey = `${targetComp}:${frameIndex}`;
      if (this._inFlightFrames.has(inFlightKey)) {
        if (sourceCanvas._fromCachePool) sourceCanvas._busy = false;
        return;
      }
      const isPlayingNow = (typeof window !== 'undefined' && !!window.isTimelinePlaying);
      // Keep GPU texture upload queue tight during active playback so createImageBitmap never
      // starves the live WebGL/2D renderer on the GPU command queue.
      const maxInFlight = isPlayingNow
        ? (this._isMobile ? 2 : 3)
        : ((this._isMobile || (this._devMem && this._devMem <= 4)) ? 4 : 6);
      if (this._inFlightFrames.size >= maxInFlight) {
        if (sourceCanvas._fromCachePool) sourceCanvas._busy = false;
        if (!this._missedPlaybackFrames) this._missedPlaybackFrames = new Set();
        this._missedPlaybackFrames.add(frameIndex);
        return;
      }
      const gen = (this._frameGen.get(inFlightKey) || 0) + 1;
      this._frameGen.set(inFlightKey, gen);
      this._pendingFrames.add(inFlightKey);
      this._inFlightFrames.add(inFlightKey);
      let acquiredSlot = sourceCanvas._fromCachePool ? sourceCanvas : null;
      try {
        const srcW = sourceCanvas.width;
        const srcH = sourceCanvas.height;
        // On Android/mobile, cap cached preview bitmaps to 720p max dimension (2.25x less RAM/VRAM &
        // 2.25x faster createImageBitmap/toBlob than 1080p; export never uses PreviewCache).
        let cacheW = srcW;
        let cacheH = srcH;
        if (this._isMobile && Math.max(srcW, srcH) > 1280) {
          const s = 1280 / Math.max(srcW, srcH);
          cacheW = Math.max(2, Math.round(srcW * s));
          cacheH = Math.max(2, Math.round(srcH * s));
        }
        let stagingCanvas = sourceCanvas;
        if (sourceCanvas.id === 'editor-active-canvas' && typeof document !== 'undefined') {
          acquiredSlot = this._acquireScratchCanvas(cacheW, cacheH);
          if (!acquiredSlot) {
            if (!this._missedPlaybackFrames) this._missedPlaybackFrames = new Set();
            this._missedPlaybackFrames.add(frameIndex);
            return;
          }
          stagingCanvas = acquiredSlot;
          const sCtx = stagingCanvas._cachedCtx || (stagingCanvas._cachedCtx = stagingCanvas.getContext('2d'));
          if (sCtx) {
            sCtx.globalCompositeOperation = 'copy';
            sCtx.drawImage(sourceCanvas, 0, 0, cacheW, cacheH);
            sCtx.globalCompositeOperation = 'source-over';
          }
        }

        this.deleteFrame(frameIndex, false, targetComp);
        this._frameGen.set(inFlightKey, gen);
        this._pendingFrames.add(inFlightKey);
        this._inFlightFrames.add(inFlightKey);

        // Immediately register provisional canvas in pool so next rAF tick gets a 0ms cache hit.
        // Skip expensive per-layer content hashing during active playback; idle worker uses dedup.
        const contentHash = isPlayingNow ? null : this.computeFrameContentHash(frameIndex, targetComp);
        const provisionalEntry = {
          bitmap: stagingCanvas,
          isDraft,
          isPendingBitmap: true,
          width: cacheW,
          height: cacheH,
          _contentHash: contentHash,
          _refCount: 1
        };
        targetPool.set(frameIndex, provisionalEntry);
        if (this._missedPlaybackFrames) {
          this._missedPlaybackFrames.delete(frameIndex);
        }
        this._evictIfNeeded(targetComp);
        this._scheduleRulerUpdate();

        if (typeof createImageBitmap === 'function') {
          const needsBmpResize = (stagingCanvas.width !== cacheW || stagingCanvas.height !== cacheH);
          const bitmap = needsBmpResize
            ? await createImageBitmap(stagingCanvas, { resizeWidth: cacheW, resizeHeight: cacheH, resizeQuality: 'low' })
            : await createImageBitmap(stagingCanvas);
          if (acquiredSlot) {
            acquiredSlot._busy = false;
            acquiredSlot = null;
          }
          if (!this._inFlightFrames.has(inFlightKey) || this._frameGen.get(inFlightKey) !== gen || this.isTimeBaking(targetSec)) {
            if (bitmap && typeof bitmap.close === 'function') {
              try { bitmap.close(); } catch (_) {}
            }
            return;
          }
          const currentEntry = targetPool.get(frameIndex);
          if (currentEntry === provisionalEntry) {
            provisionalEntry.bitmap = bitmap;
            provisionalEntry.isPendingBitmap = false;
            if (contentHash) {
              this._getContentIndex(targetComp).set(contentHash, provisionalEntry);
            }
            this._demoteHotFramesIfNeeded(targetComp);
          } else if (bitmap && typeof bitmap.close === 'function') {
            try { bitmap.close(); } catch (_) {}
          }
        } else {
          if (acquiredSlot) {
            acquiredSlot._busy = false;
            acquiredSlot = null;
          }
          provisionalEntry.isPendingBitmap = false;
          if (contentHash) {
            this._getContentIndex(targetComp).set(contentHash, provisionalEntry);
          }
        }
      } catch (_) {}
      finally {
        if (acquiredSlot) {
          acquiredSlot._busy = false;
        }
        if (this._frameGen && this._frameGen.get(inFlightKey) === gen) {
          if (this._pendingFrames) this._pendingFrames.delete(inFlightKey);
          if (this._inFlightFrames) this._inFlightFrames.delete(inFlightKey);
        }
      }
    }

    deleteFrame(frameIndex, updateUI = true, compId = null) {
      const targetComp = compId || this.activeCompId;
      const inFlightKey = `${targetComp}:${frameIndex}`;
      if (this._frameGen) {
        this._frameGen.set(inFlightKey, (this._frameGen.get(inFlightKey) || 0) + 1);
      }
      if (this._pendingFrames) {
        this._pendingFrames.delete(inFlightKey);
      }
      if (this._inFlightFrames) {
        this._inFlightFrames.delete(inFlightKey);
      }
      if (this._unreadyFrames) {
        this._unreadyFrames.delete(inFlightKey);
      }
      if (this._missedPlaybackFrames) {
        this._missedPlaybackFrames.delete(frameIndex);
      }
      const pool = this.getPool(targetComp);
      const entry = pool.get(frameIndex);
      if (entry) {
        this._releaseEntry(entry, targetComp);
        pool.delete(frameIndex);
        if (updateUI && targetComp === this.activeCompId) {
          this.updateRulerUI();
        }
      }
    }

    /**
     * Selective Cache Invalidation (AE-style)
     * Invalidate only frames within [startSec, endSec] affected by a layer modification
     */
    invalidateRange(startSec, endSec, fps = this.fps, compId = null) {
      if (startSec === undefined || endSec === undefined) {
        this.clearAll('current', compId);
        return;
      }
      const targetComp = compId || this.activeCompId;
      this._lastAudioOnlyCacheKey = null;
      this.rebuildOccupancyIntervals(null, targetComp);
      const pool = this.getPool(targetComp);
      const minSec = Math.max(0, Math.min(startSec, endSec));
      const maxSec = Math.max(startSec, endSec);
      const startFrame = Math.max(0, Math.floor(minSec * fps) - 1);
      const endFrame = Math.ceil(maxSec * fps) + 1;

      let changed = false;
      for (let f = startFrame; f <= endFrame; f++) {
        const inFlightKey = `${targetComp}:${f}`;
        if (this._frameGen) {
          this._frameGen.set(inFlightKey, (this._frameGen.get(inFlightKey) || 0) + 1);
        }
        if (this._pendingFrames && this._pendingFrames.has(inFlightKey)) {
          this._pendingFrames.delete(inFlightKey);
          changed = true;
        }
        if (this._inFlightFrames && this._inFlightFrames.has(inFlightKey)) {
          this._inFlightFrames.delete(inFlightKey);
          changed = true;
        }
        if (this._unreadyFrames && this._unreadyFrames.has(inFlightKey)) {
          this._unreadyFrames.delete(inFlightKey);
          changed = true;
        }
        if (pool.has(f)) {
          const entry = pool.get(f);
          this._releaseEntry(entry, targetComp);
          pool.delete(f);
          changed = true;
        }
      }
      if (this._missedPlaybackFrames) {
        for (let f = startFrame; f <= endFrame; f++) {
          this._missedPlaybackFrames.delete(f);
        }
      }
      if (this.ensureAudioOnlyFullCache(null, targetComp)) {
        return;
      }
      if (!compId || compId === this.activeCompId) {
        this.updateRulerUI(true);
      }
      if (this.idleCacheEnabled) {
        this.scheduleIdleCheck();
      }
    }

    /**
     * Compute a layer's [startSec, endSec] timeline bounds reliably.
     */
    getLayerBounds(layer, pps = null) {
      if (!layer) return { startSec: 0, endSec: 5 };
      const effectivePps = pps || ((typeof window !== 'undefined' && window.currentPixelsPerSecond) ? window.currentPixelsPerSecond : 80);
      const startSec = layer.startSec !== undefined
        ? Number(layer.startSec) || 0
        : (parseFloat(layer.startPx ?? layer.left) || 0) / effectivePps;
      const durSec = layer.durationSec !== undefined
        ? Number(layer.durationSec) || 0
        : ((parseFloat(layer.widthPx ?? layer.width) || 400) / effectivePps);
      return {
        startSec: Math.max(0, startSec),
        endSec: Math.max(0, startSec + Math.max(0.01, durSec))
      };
    }

    /**
     * Invalidate cache specifically for a single layer (and any child layers if it is a parent/Null).
     */
    invalidateLayer(layer, compId = null) {
      if (!layer) {
        this.clearAll('current', compId);
        return;
      }
      if (!compId && typeof window !== 'undefined' && typeof window.invalidatePreviewCacheForLayer === 'function') {
        window.invalidatePreviewCacheForLayer(layer);
        return;
      }
      const { startSec, endSec } = this.getLayerBounds(layer);
      let minStart = startSec;
      let maxEnd = endSec;
      const layers = (typeof window !== 'undefined' && window.currentProjectState && Array.isArray(window.currentProjectState.layers))
        ? window.currentProjectState.layers
        : [];
      if (layer.id && layers.length > 0) {
        const visited = new Set([layer.id]);
        let added = true;
        while (added) {
          added = false;
          for (let i = 0; i < layers.length; i++) {
            const l = layers[i];
            if (l && l.id && l.parentId && visited.has(l.parentId) && !visited.has(l.id)) {
              visited.add(l.id);
              const b = this.getLayerBounds(l);
              if (b.startSec < minStart) minStart = b.startSec;
              if (b.endSec > maxEnd) maxEnd = b.endSec;
              added = true;
            }
          }
        }
      }
      this.invalidateRange(minStart, maxEnd, this.fps, compId);
    }

    _fastObjectSig(obj) {
      if (!obj || typeof obj !== 'object') return String(obj ?? '');
      if (Array.isArray(obj)) {
        let s = '[' + obj.length + ':';
        for (let i = 0; i < obj.length; i++) {
          const item = obj[i];
          if (item && typeof item === 'object') {
            s += this._fastObjectSig(item) + ',';
          } else {
            s += String(item ?? '') + ',';
          }
        }
        return s + ']';
      }
      let s = '{';
      for (const k in obj) {
        if (!Object.prototype.hasOwnProperty.call(obj, k)) continue;
        if (k.charCodeAt(0) === 95) continue;
        const v = obj[k];
        if (v && typeof v === 'object') {
          s += k + ':' + this._fastObjectSig(v) + ';';
        } else {
          s += k + ':' + String(v ?? '') + ';';
        }
      }
      return s + '}';
    }

    /**
     * Fast visual state signature for a layer to detect new layers, removed layers,
     * new effects, keyframe edits, expression changes, parenting, or transform changes.
     */
    getLayerSignature(layer, idx = 0) {
      if (!layer) return '';
      const { startSec, endSec } = this.getLayerBounds(layer);
      const fxSig = (Array.isArray(layer.effects) && layer.effects.length > 0) ? this._fastObjectSig(layer.effects) : '';
      const kfSig = (layer.keyframes && typeof layer.keyframes === 'object') ? this._fastObjectSig(layer.keyframes) : '';
      const exprSig = (layer.expressions && typeof layer.expressions === 'object') ? this._fastObjectSig(layer.expressions) : '';
      const trSig = (layer.timeRemap !== undefined) ? this._fastObjectSig(layer.timeRemap) : '';
      let subSig = '';
      if (Array.isArray(layer.subLayers) && layer.subLayers.length > 0) {
        subSig = `${layer.subLayers.length}:${layer.subLayers.map(s => s && s.id).join(',')}`;
      }

      const kfs = (layer.keyframes && typeof layer.keyframes === 'object') ? layer.keyframes : null;
      const hasMoveKf = !!(kfs && Array.isArray(kfs.move) && kfs.move.length > 0);
      const hasRotKf = !!(kfs && Array.isArray(kfs.rotate) && kfs.rotate.length > 0);
      const hasScaleKf = !!(kfs && Array.isArray(kfs.scale) && kfs.scale.length > 0);
      const hasSkewKf = !!(kfs && Array.isArray(kfs.skew) && kfs.skew.length > 0);
      const hasOpacityKf = !!(kfs && Array.isArray(kfs.opacity) && kfs.opacity.length > 0);
      const hasVecKf = !!(kfs && Array.isArray(kfs.vectorPoints) && kfs.vectorPoints.length > 0);
      const hasSpeedKf = !!(kfs && Array.isArray(kfs.speed) && kfs.speed.length > 0);

      let shapePropsToSig = layer.shapeProps;
      if (hasVecKf && layer.shapeProps && typeof layer.shapeProps === 'object') {
        const shallow = { ...layer.shapeProps };
        delete shallow.points;
        delete shallow.sizeX;
        delete shallow.sizeY;
        shapePropsToSig = shallow;
      }
      const shapeSig = (shapePropsToSig && typeof shapePropsToSig === 'object') ? this._fastObjectSig(shapePropsToSig) : '';
      const textPropsSig = (layer.textProps && typeof layer.textProps === 'object') ? this._fastObjectSig(layer.textProps) : '';
      const maskSig = (layer.masks || layer.maskProps) ? (this._fastObjectSig(layer.masks) + '|' + this._fastObjectSig(layer.maskProps)) : '';

      return [
        idx,
        layer.id || '',
        layer.type || '',
        (layer.mediaId || layer.dataUrl || ''),
        layer.hidden ? 1 : 0,
        layer.locked ? 1 : 0,
        layer.aspectLocked ? 1 : 0,
        layer.isAdjustment ? 1 : 0,
        layer.isNull ? 1 : 0,
        layer.is3D ? 1 : 0,
        layer.blendMode || 'normal',
        layer.parentId || '',
        startSec.toFixed(3),
        endSec.toFixed(3),
        Number(layer.durationSec || (endSec - startSec) || 0).toFixed(3),
        Number(layer.sourceOffsetSec || 0).toFixed(3),
        hasMoveKf ? 'kf_move' : (hasVecKf ? 'kf_vec' : Number(layer.posX ?? layer.x ?? 0).toFixed(2)),
        hasMoveKf ? 'kf_move' : (hasVecKf ? 'kf_vec' : Number(layer.posY ?? layer.y ?? 0).toFixed(2)),
        hasMoveKf ? 'kf_move' : Number(layer.posZ ?? layer.z ?? 0).toFixed(2),
        hasScaleKf ? 'kf_scale' : (hasVecKf ? 'kf_vec' : Number(layer.scaleW ?? layer.scaleX ?? layer.scale ?? 100).toFixed(2)),
        hasScaleKf ? 'kf_scale' : (hasVecKf ? 'kf_vec' : Number(layer.scaleH ?? layer.scaleY ?? layer.scale ?? 100).toFixed(2)),
        hasScaleKf ? 'kf_scale' : Number(layer.scaleZ ?? 100).toFixed(2),
        hasRotKf ? 'kf_rot' : Number(layer.rotZ ?? layer.rotationZ ?? layer.rotation ?? 0).toFixed(2),
        hasRotKf ? 'kf_rot' : Number(layer.rotX ?? layer.rotationX ?? 0).toFixed(2),
        hasRotKf ? 'kf_rot' : Number(layer.rotY ?? layer.rotationY ?? 0).toFixed(2),
        hasRotKf ? 'kf_rot' : Number(layer.rotation ?? layer.rotZ ?? 0).toFixed(2),
        hasSkewKf ? 'kf_skew' : Number(layer.skewX ?? 0).toFixed(2),
        hasSkewKf ? 'kf_skew' : Number(layer.skewY ?? 0).toFixed(2),
        Number(layer.anchorX ?? 0).toFixed(2),
        Number(layer.anchorY ?? 0).toFixed(2),
        Number(layer.anchorZ ?? 0).toFixed(2),
        hasOpacityKf ? 'kf_op' : Number(layer.opacity ?? 1).toFixed(3),
        Number(layer.roundness ?? (layer.shapeProps && layer.shapeProps.roundness) ?? 0).toFixed(2),
        hasSpeedKf ? 'kf_spd' : Number(layer.speed ?? 1).toFixed(3),
        layer.speedMode || '',
        layer.fillType || (layer.shapeProps && layer.shapeProps.fillType) || '',
        layer.fillColor || layer.color || (layer.shapeProps && layer.shapeProps.fillColor) || '',
        layer.text || '',
        textPropsSig,
        shapeSig,
        maskSig,
        fxSig,
        kfSig,
        exprSig,
        trSig,
        subSig,
        layer.timeRemapEnabled ? 1 : 0,
        layer.isFrozen ? 1 : 0,
        Number(layer.freezeTime || 0).toFixed(3),
        (layer.motionBlur || layer.mblur) ? 1 : 0,
        layer.trackMatte || '',
        Number(layer.transformScaleZ ?? 1).toFixed(3),
        (Array.isArray(layer.materialSlots) && layer.materialSlots.length > 0) ? this._fastObjectSig(layer.materialSlots) : ''
      ].join('|');
    }

    /**
     * Capture a lightweight snapshot of all current layers before an extension/tool runs.
     */
    captureStateSnapshot(layers = null) {
      const list = Array.isArray(layers)
        ? layers
        : ((typeof window !== 'undefined' && window.currentProjectState && Array.isArray(window.currentProjectState.layers))
            ? window.currentProjectState.layers
            : []);
      const map = new Map();
      for (let i = 0; i < list.length; i++) {
        const l = list[i];
        if (!l) continue;
        const key = l.id || `__idx_${i}`;
        const bounds = this.getLayerBounds(l);
        map.set(key, {
          startSec: bounds.startSec,
          endSec: bounds.endSec,
          parentId: l.parentId || null,
          sig: this.getLayerSignature(l, i)
        });
      }
      return map;
    }

    /**
     * Compare a pre-action snapshot with current layers and selectively invalidate ONLY
     * the time ranges [startSec, endSec] where layers were added, removed, or modified
     * (new adjustment layer, new Null layer, new effect, keyframes, expressions, etc.).
     * Returns true if any range was invalidated.
     */
    invalidateSmartDiff(beforeSnapshot, afterLayers = null, compId = null, precomputedSnapshot = null) {
      const list = Array.isArray(afterLayers)
        ? afterLayers
        : ((typeof window !== 'undefined' && window.currentProjectState && Array.isArray(window.currentProjectState.layers))
            ? window.currentProjectState.layers
            : []);
      if (!(beforeSnapshot instanceof Map)) {
        return false;
      }

      const ranges = [];
      const changedLayers = [];
      const changedLayerIds = new Set();
      const seenKeys = new Set();

      for (let i = 0; i < list.length; i++) {
        const l = list[i];
        if (!l) continue;
        const key = l.id || `__idx_${i}`;
        seenKeys.add(key);
        const currentEntry = (precomputedSnapshot instanceof Map) ? precomputedSnapshot.get(key) : null;
        const nowBounds = currentEntry ? { startSec: currentEntry.startSec, endSec: currentEntry.endSec } : this.getLayerBounds(l);
        const nowSig = currentEntry ? currentEntry.sig : this.getLayerSignature(l, i);
        const prev = beforeSnapshot.get(key);
        if (!prev) {
          // Newly added layer (e.g., Adjustment layer, Null layer, Solid, Shape, Precomp)
          ranges.push({ startSec: nowBounds.startSec, endSec: nowBounds.endSec });
          changedLayers.push(l);
          if (l.id) changedLayerIds.add(l.id);
        } else if (prev.sig !== nowSig) {
          // Layer modified (e.g., new effect, keyframes, expressions, split, trim, parentId)
          ranges.push({
            startSec: Math.min(prev.startSec, nowBounds.startSec),
            endSec: Math.max(prev.endSec, nowBounds.endSec)
          });
          changedLayers.push(l);
          if (l.id) changedLayerIds.add(l.id);
        }
      }

      // Check removed layers
      for (const [key, prev] of beforeSnapshot.entries()) {
        if (!seenKeys.has(key)) {
          ranges.push({ startSec: prev.startSec, endSec: prev.endSec });
          changedLayerIds.add(key);
        }
      }

      // Propagate to child layers if a parent/Null layer was added or modified
      if (changedLayerIds.size > 0 && list.length > 0) {
        let added = true;
        while (added) {
          added = false;
          for (let i = 0; i < list.length; i++) {
            const l = list[i];
            if (l && l.id && l.parentId && changedLayerIds.has(l.parentId) && !changedLayerIds.has(l.id)) {
              changedLayerIds.add(l.id);
              changedLayers.push(l);
              const b = this.getLayerBounds(l);
              ranges.push({ startSec: b.startSec, endSec: b.endSec });
              added = true;
            }
          }
        }
      }

      if (ranges.length === 0) return false;

      for (let i = 0; i < changedLayers.length; i++) {
        const l = changedLayers[i];
        if (l) {
          l._shapeDirty = true;
          l._fillDirty = true;
          if (l._shapeBufferCanvas) l._shapeBufferCanvas._lastShapeKey = null;
          if (l._fillBufferCanvas) l._fillBufferCanvas._lastRenderKey = null;
          if (l.type !== 'precomp' && l._precompBufferCanvas) l._precompBufferCanvas._lastRenderKey = null;
          l._textDirty = true;
          if (l._textBufferCanvas) l._textBufferCanvas._lastRenderKey = null;
          if (l._textMbCanvas) l._textMbCanvas._lastRenderKey = null;
        }
      }

      if (!compId && typeof window !== 'undefined' && typeof window.invalidatePreviewCacheForLayer === 'function') {
        for (let i = 0; i < changedLayers.length; i++) {
          window.invalidatePreviewCacheForLayer(changedLayers[i]);
        }
      }

      for (let i = 0; i < ranges.length; i++) {
        this.invalidateRange(ranges[i].startSec, ranges[i].endSec, this.fps, compId);
      }
      if (typeof window !== 'undefined' && typeof window.invalidateEffectivePropsCache === 'function') {
        window.invalidateEffectivePropsCache();
      }
      return true;
    }

    clearAll(scope = 'current', compId = null) {
      this._lastAudioOnlyCacheKey = null;
      if (this._frameGen) {
        this._frameGen.clear();
      }
      if (this._pendingFrames) {
        this._pendingFrames.clear();
      }
      // Cancel all in-flight bitmap encodes so stale frames don't re-appear after clear
      if (this._inFlightFrames) {
        this._inFlightFrames.clear();
      }
      if (this._unreadyFrames) {
        this._unreadyFrames.clear();
      }
      if (this._missedPlaybackFrames) {
        this._missedPlaybackFrames.clear();
      }
      const closedBitmaps = new Set();
      if (scope === 'all') {
        if (this._contentIndexByComp) this._contentIndexByComp.clear();
        if (this._compVisualIntervals) this._compVisualIntervals.clear();
        if (this._compVoidIntervals) this._compVoidIntervals.clear();
        if (this._compOccupancyKeys) this._compOccupancyKeys.clear();
        for (const pool of this.pools.values()) {
          for (const entry of pool.values()) {
            if (entry && entry.bitmap && !closedBitmaps.has(entry.bitmap) && typeof entry.bitmap.close === 'function') {
              closedBitmaps.add(entry.bitmap);
              try { entry.bitmap.close(); } catch (_) {}
            }
          }
          pool.clear();
        }
        if (typeof window !== 'undefined' && window.OFTSNative && window.OFTSNative.previewCache) {
          try { window.OFTSNative.previewCache.clear(); } catch (_) {}
        }
      } else {
        const targetKey = compId || this.activeCompId;
        if (this._contentIndexByComp) this._contentIndexByComp.delete(targetKey);
        const pool = this.getPool(targetKey);
        for (const entry of pool.values()) {
          if (entry && entry.bitmap && !closedBitmaps.has(entry.bitmap) && typeof entry.bitmap.close === 'function') {
            closedBitmaps.add(entry.bitmap);
            try { entry.bitmap.close(); } catch (_) {}
          }
        }
        pool.clear();
      }
      this.rebuildOccupancyIntervals(null, compId || this.activeCompId);
      if (this.ensureAudioOnlyFullCache(null, compId || this.activeCompId)) {
        return;
      }
      this.updateRulerUI(true);
      if (this.idleCacheEnabled) {
        this.scheduleIdleCheck();
      }
    }

    clearCompCache(compId = null) {
      this.clearAll('current', compId || this.activeCompId);
    }

    /**
     * Automatic state-change detection and cache synchronization with project state.
     * Detects project-level changes (dimensions, fps, bgColor) and layer-level modifications.
     */
    syncStateWithProject(projectState = null, compId = null) {
      const winPs = (typeof window !== 'undefined') ? window.currentProjectState : null;
      const ps = projectState || winPs;
      if (!ps || !Array.isArray(ps.layers)) return false;
      this._lastProjectState = ps;
      this._lastWindowProjectState = winPs;
      const targetComp = compId || this.activeCompId || 'root';
      this.rebuildOccupancyIntervals(ps, targetComp);

      if (!this._lastKnownCompFingerprints) this._lastKnownCompFingerprints = new Map();
      if (!this._lastKnownLayerSnapshots) this._lastKnownLayerSnapshots = new Map();

      const fps = ps.fps || 60;
      const baseW = ps._baseW || ps.baseW || ps.width || (typeof window !== 'undefined' && typeof window.getProjectDimensions === 'function' && ps.resolution && ps.aspectRatio ? window.getProjectDimensions(ps.resolution, ps.aspectRatio)[0] : 0);
      const baseH = ps._baseH || ps.baseH || ps.height || (typeof window !== 'undefined' && typeof window.getProjectDimensions === 'function' && ps.resolution && ps.aspectRatio ? window.getProjectDimensions(ps.resolution, ps.aspectRatio)[1] : 0);
      const resolution = ps.resolution || `${baseW}x${baseH}`;
      const aspectRatio = ps.aspectRatio || '';
      const bgColor = ps.bgColor || '';
      const motionBlur = (ps.motionBlur && ps.motionBlur.enabled) ? 1 : 0;
      const layers = (targetComp === 'root' || !targetComp)
        ? (ps.layers || [])
        : ((window.currentActivePrecomp && Array.isArray(window.currentActivePrecomp.layers))
          ? window.currentActivePrecomp.layers
          : (ps.layers || []));

      const layerOrderSig = layers.map(l => (l && l.id) || '').join(',');
      const compFingerprint = `${fps}|${baseW}|${baseH}|${resolution}|${aspectRatio}|${bgColor}|${motionBlur}|${layers.length}|${layerOrderSig}`;
      const prevCompFingerprint = this._lastKnownCompFingerprints.get(targetComp);

      let compChanged = false;
      if (prevCompFingerprint && prevCompFingerprint !== compFingerprint) {
        this.clearAll('current', targetComp);
        compChanged = true;
      }
      this._lastKnownCompFingerprints.set(targetComp, compFingerprint);

      const prevSnapshot = this._lastKnownLayerSnapshots.get(targetComp);
      const currentSnapshot = this.captureStateSnapshot(layers);
      this._lastKnownLayerSnapshots.set(targetComp, currentSnapshot);

      if (!prevSnapshot) {
        this.rebuildOccupancyIntervals(ps, targetComp);
        this.ensureAudioOnlyFullCache(ps, targetComp);
        return compChanged;
      }

      const diffInvalidated = this.invalidateSmartDiff(prevSnapshot, layers, targetComp, currentSnapshot);
      if (compChanged || diffInvalidated) {
        if (this._unreadyFrames) this._unreadyFrames.clear();
      }
      this.rebuildOccupancyIntervals(ps, targetComp);
      this.ensureAudioOnlyFullCache(ps, targetComp);
      return compChanged || diffInvalidated;
    }

    /**
     * Refresh the baseline fingerprint and layer snapshot without invalidating existing cached frames.
     * Called right after playback pauses so lazy property normalization during playback never wipes out cached frames.
     */
    refreshBaselineSnapshot(projectState = null, compId = null) {
      const ps = projectState || (typeof window !== 'undefined' ? window.currentProjectState : null);
      if (!ps || !Array.isArray(ps.layers)) return;
      const targetComp = compId || this.activeCompId || 'root';
      if (!this._lastKnownCompFingerprints) this._lastKnownCompFingerprints = new Map();
      if (!this._lastKnownLayerSnapshots) this._lastKnownLayerSnapshots = new Map();

      const fps = ps.fps || 60;
      const baseW = ps._baseW || ps.baseW || ps.width || (typeof window !== 'undefined' && typeof window.getProjectDimensions === 'function' && ps.resolution && ps.aspectRatio ? window.getProjectDimensions(ps.resolution, ps.aspectRatio)[0] : 0);
      const baseH = ps._baseH || ps.baseH || ps.height || (typeof window !== 'undefined' && typeof window.getProjectDimensions === 'function' && ps.resolution && ps.aspectRatio ? window.getProjectDimensions(ps.resolution, ps.aspectRatio)[1] : 0);
      const resolution = ps.resolution || `${baseW}x${baseH}`;
      const aspectRatio = ps.aspectRatio || '';
      const bgColor = ps.bgColor || '';
      const motionBlur = (ps.motionBlur && ps.motionBlur.enabled) ? 1 : 0;
      const layers = (targetComp === 'root' || !targetComp)
        ? (ps.layers || [])
        : ((window.currentActivePrecomp && Array.isArray(window.currentActivePrecomp.layers))
          ? window.currentActivePrecomp.layers
          : (ps.layers || []));
      const layerOrderSig = layers.map(l => (l && l.id) || '').join(',');
      const compFingerprint = `${fps}|${baseW}|${baseH}|${resolution}|${aspectRatio}|${bgColor}|${motionBlur}|${layers.length}|${layerOrderSig}`;

      this._lastKnownCompFingerprints.set(targetComp, compFingerprint);
      this._lastKnownLayerSnapshots.set(targetComp, this.captureStateSnapshot(layers));
    }

    invalidateAll() {
      return this.clearAll('all');
    }

    clearPool(compId) {
      if (compId) {
        this.deletePool(compId);
      }
      this.clearAll('all');
    }

    clear() {
      this.clearAll('all');
    }

    /**
     * Precompose frames are preserved in their own pool (PreviewCacheManager.getPool(layer.id))
     * and drawn directly via renderPrecompToCanvas without mass createImageBitmap cloning.
     */
    adoptPrecompFrames(precompLayer, parentCompId = 'root') {
      this.updateRulerUI();
    }

    adoptRootFrames(precompLayer, rootCompId = 'root') {
      this.updateRulerUI();
    }

    updateRulerUI(immediate = false) {
      if (immediate) {
        this._rulerRafScheduled = false;
        this._renderRuler();
        return;
      }
      if (this._rulerRafScheduled) return;
      this._rulerRafScheduled = true;
      const schedule = (typeof requestAnimationFrame === 'function') ? requestAnimationFrame : (fn) => setTimeout(fn, 16);
      schedule(() => {
        this._rulerRafScheduled = false;
        this._renderRuler();
      });
    }

    _renderRuler() {
      if (typeof window !== 'undefined' && window.isExporting) return;
      if (!this.rulerCanvas || !this.rulerCanvas.isConnected) {
        this.rulerCanvas = typeof document !== 'undefined' ? document.getElementById('timeline-cache-ruler-bar') : null;
        if (this.rulerCanvas) this.rulerCtx = this.rulerCanvas.getContext('2d');
      }
      if (!this.rulerCanvas || !this.rulerCtx) return;

      const pps = (typeof window !== 'undefined' && window.currentPixelsPerSecond) || 80;
      const totalDur = (typeof window !== 'undefined' && typeof window.getProjectTotalDuration === 'function') ? window.getProjectTotalDuration() : 0;
      const trackWidth = Math.ceil(totalDur * pps);

      if (this.rulerCanvas.width !== trackWidth || this.rulerCanvas.height !== 3) {
        this.rulerCanvas.width = Math.max(1, trackWidth);
        this.rulerCanvas.height = 3;
        this.rulerCanvas.style.width = trackWidth + 'px';
        this.rulerCanvas.style.height = '3px';
      }

      this.rulerCtx.clearRect(0, 0, this.rulerCanvas.width, 3);
      if (totalDur <= 0 || (typeof window !== 'undefined' && window.isPreviewCacheEnabled === false)) return;

      const targetComp = this.activeCompId || 'root';
      this._ensureOccupancySynced(null, targetComp);
      const isAudioOnlyComp = this.isAudioOnlyComposition(null, targetComp);
      if (!isAudioOnlyComp) {
        this._purgeAudioOnlyEntries(targetComp);
      }
      const voidIntervals = this._compVoidIntervals ? this._compVoidIntervals.get(targetComp) : null;
      const hasVoidSpans = Array.isArray(voidIntervals) && voidIntervals.length > 0;

      if (this.frames.size === 0 && !isAudioOnlyComp && !hasVoidSpans) return;

      const totalFrames = Math.ceil(totalDur * this.fps);

      // Prune orphan frames outside project duration so shrinking project duration removes zombie frames
      for (const f of this.frames.keys()) {
        if (f < 0 || f > totalFrames) {
          this.deleteFrame(f, false);
        }
      }

      if (!this._cachedPrimaryColor || (Date.now() - (this._lastColorQuery || 0) > 3000)) {
        this._cachedPrimaryColor = getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim() || '#98ce7b';
        this._lastColorQuery = Date.now();
      }
      this.rulerCtx.fillStyle = this._cachedPrimaryColor;

      // 1. Auto-paint full green bar when the ENTIRE composition is audio-only
      if (isAudioOnlyComp) {
        this.rulerCtx.fillRect(0, 0, this.rulerCanvas.width, 3);
        return;
      }

      // 2. Auto-paint genuine void intervals (e.g. right-hand audio-only tail after all visual layers end)
      if (hasVoidSpans) {
        const currentFps = this.fps || 60;
        const framePad = 1.5 / currentFps;
        for (let i = 0; i < voidIntervals.length; i++) {
          const span = voidIntervals[i];
          const effStart = span[0] > 0 ? span[0] + framePad : 0;
          const effEnd = span[1] < totalDur - 0.001 ? span[1] - framePad : span[1];
          if (effEnd > effStart) {
            const x = Math.ceil(effStart * pps);
            const xEnd = Math.floor(effEnd * pps);
            if (xEnd > x) {
              this.rulerCtx.fillRect(x, 0, xEnd - x, 3);
            }
          }
        }
      }

      // 3. Paint contiguous runs of raster cached frames
      if (this.frames.size > 0) {
        const pxPerFrame = pps / this.fps;

        let runStart = -1;
        for (let f = 0; f <= totalFrames; f++) {
          // Strict cache check: only paint real cached frames to prevent false-green stutter
          const isCached = this.frames.has(f);
          if (isCached) {
            if (runStart === -1) runStart = f;
          } else {
            if (runStart !== -1) {
              const x = Math.round(runStart * pxPerFrame);
              const xEnd = Math.max(x + 1, Math.floor(f * pxPerFrame));
              const w = Math.max(1, xEnd - x);
              this.rulerCtx.fillRect(x, 0, w, 3);
              runStart = -1;
            }
          }
        }
        if (runStart !== -1) {
          const x = Math.round(runStart * pxPerFrame);
          const xEnd = Math.ceil(totalFrames * pxPerFrame);
          const w = Math.max(1, xEnd - x);
          this.rulerCtx.fillRect(x, 0, w, 3);
        }
      }
    }

    setupUserActivityListeners() {
      const onActivity = (e) => {
        if (e && e.target && typeof e.target.closest === 'function') {
          if (e.target.closest('#editor-btn-play, .ctrl-btn[title*="Play"], .ctrl-btn[title*="Pause"]')) {
            return;
          }
        }
        if (e && e.type === 'keydown' && e.code === 'Space') {
          return;
        }
        this.lastUserActivity = Date.now();
        if (this.isIdleRunning) {
          this.stopIdleWorker();
        }
        if (this.idleCacheEnabled) {
          this.scheduleIdleCheck();
        }
      };

      let _lastPointerYield = 0;
      const onPointerMove = (e) => {
        // Pause idle caching during active drag/scrubbing or any mouse movement so UI stays 100% responsive
        if (!e) return;
        const now = Date.now();
        if (e.buttons > 0 || window.isTimelineScrubbing || window.isTimelinePanning || window.isTransformInteracting) {
          onActivity(e);
        } else if (this.isIdleRunning && (now - _lastPointerYield > 100)) {
          _lastPointerYield = now;
          this.stopIdleWorker();
          if (this.idleCacheEnabled) {
            this.scheduleIdleCheck();
          }
        }
      };

      window.addEventListener('pointerdown', onActivity, { passive: true });
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      window.addEventListener('keydown', onActivity, { passive: true });
      window.addEventListener('wheel', onActivity, { passive: true });
      window.addEventListener('scroll', onActivity, { passive: true });
    }

    scheduleIdleCheck(immediate = false) {
      if (typeof window !== 'undefined' && window.isExporting) return;
      if (this.ensureAudioOnlyFullCache()) return;
      this._bindBakingListeners();
      this.pruneBakingFrames();
      if (!this.idleCacheEnabled) return;
      if (this.idleTimer) clearTimeout(this.idleTimer);
      const delay = immediate ? 450 : 900;
      this.idleTimer = setTimeout(() => {
        if (typeof window !== 'undefined' && window.isExporting) return;
        if (this.ensureAudioOnlyFullCache()) return;
        if (!this.idleCacheEnabled) return;
        if (window.isTimelinePlaying || window.isTransformInteracting || window.isTimelineScrubbing || window.isTimelinePanning) return;
        if (document.querySelector('.modal-backdrop.is-open, .modal-backdrop.active')) return;
        this.startIdleWorker();
      }, delay);
    }

    /**
     * Force immediate background recache for a specific time range or whole active composition
     */
    forceRecache(startSec = null, endSec = null) {
      if (typeof window !== 'undefined' && window.isExporting) return;
      if (startSec !== null && endSec !== null && isFinite(startSec) && isFinite(endSec)) {
        this.invalidateRange(startSec, endSec);
      } else {
        this.clearAll('current');
      }
      if (this.ensureAudioOnlyFullCache()) return;
      this.idleCacheEnabled = true;
      this.stopIdleWorker();
      this.scheduleIdleCheck(true);
    }

    startIdleWorker() {
      if (typeof window !== 'undefined' && window.isExporting) return;
      if (this.ensureAudioOnlyFullCache()) return;
      if (this.isIdleRunning || !this.idleCacheEnabled || window.isTimelinePlaying || window.isTransformInteracting) return;
      this.isIdleRunning = true;
      this._scheduleNextIdleTick(0);
    }

    stopIdleWorker() {
      const wasRunning = this.isIdleRunning;
      this.isIdleRunning = false;
      if (this.idleWorkerId) {
        if (this._idleUsedRAF && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(this.idleWorkerId);
        } else if (this._idleUsedRIC && typeof cancelIdleCallback === 'function') {
          cancelIdleCallback(this.idleWorkerId);
        } else {
          clearTimeout(this.idleWorkerId);
        }
        this.idleWorkerId = null;
        this._idleUsedRAF = false;
        this._idleUsedRIC = false;
      }
      if (wasRunning && typeof window !== 'undefined' && window.currentProjectState) {
        this.refreshBaselineSnapshot(window.currentProjectState);
      }
    }

    _scheduleNextIdleTick(delayMs = 0) {
      if (!this.isIdleRunning) return;
      if (this.idleWorkerId) {
        if (this._idleUsedRAF && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(this.idleWorkerId);
        } else if (this._idleUsedRIC && typeof cancelIdleCallback === 'function') {
          cancelIdleCallback(this.idleWorkerId);
        } else {
          clearTimeout(this.idleWorkerId);
        }
        this.idleWorkerId = null;
        this._idleUsedRAF = false;
        this._idleUsedRIC = false;
      }
      const safeDelay = Math.max(delayMs, 60);
      if (typeof requestIdleCallback === 'function') {
        this._idleUsedRIC = true;
        this.idleWorkerId = requestIdleCallback(() => {
          if (!this.isIdleRunning) return;
          this.runIdleStep(null);
        }, { timeout: 350 });
      } else {
        this.idleWorkerId = setTimeout(() => {
          if (!this.isIdleRunning) return;
          this.runIdleStep(null);
        }, safeDelay);
      }
    }

    _bindBakingListeners() {
      if (this._bakingListenersBound) return;
      if (typeof window === 'undefined') return;

      if (window.FishBgRemovalEngine && typeof window.FishBgRemovalEngine.addProgressListener === 'function') {
        let lastBgSig = '';
        window.FishBgRemovalEngine.addProgressListener((tasks) => {
          const activeTasks = Array.isArray(tasks) ? tasks.filter(t => !t.cancelled && (t.percent === undefined || t.percent < 100)) : [];
          const bgSig = activeTasks.map(t => `${t.id || t.sourceKey}:${t.percent === 100}`).join('|');
          if (bgSig !== lastBgSig) {
            lastBgSig = bgSig;
            this.pruneBakingFrames();
          }
          if (activeTasks.length === 0 && this.idleCacheEnabled) {
            this.scheduleIdleCheck(true);
          }
        });
        this._bakingListenersBound = true;
      }
    }

    isLayerBaking(layer) {
      if (!layer || layer.hidden) return false;
      if (layer.type === 'precomp') return false;

      if (typeof window !== 'undefined' && window.FishBgRemovalEngine) {
        const bg = window.FishBgRemovalEngine;
        if (typeof bg.isLayerMattingActive === 'function' && bg.isLayerMattingActive(layer)) {
          if (layer._bgRemovalError) return false;
          if (typeof bg.getActiveTasks === 'function') {
            const bgTasks = bg.getActiveTasks();
            const sourceKey = (layer.mediaId || layer.dataUrl || layer.id);
            if (bgTasks.some(t => !t.cancelled && t.status !== 'done' && t.status !== 'error' && (t.percent === undefined || t.percent < 100) && (t.layerId === layer.id || (sourceKey && t.sourceKey === sourceKey)))) {
              return true;
            }
          }
          if (layer.type !== 'video' && typeof bg.getPhotoCutout === 'function' && !bg.getPhotoCutout(layer)) {
            return true;
          }
        }
      }

      return false;
    }

    getBakingTimeRanges(projectState = null) {
      // Called from isTimeBaking several times per playback tick (render, setFrameFromCanvas, lookahead).
      // Each call walks every layer and queries extractor/matting tasks, so memoize briefly.
      if (!projectState && typeof window !== 'undefined' && window.isTimelinePlaying) {
        const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
        const memo = this._bakingRangesMemo;
        if (memo && (nowMs - memo.t) < 120 && memo.comp === (this.activeCompId || 'root')) return memo.ranges;
        const ranges = this._computeBakingTimeRanges(null);
        this._bakingRangesMemo = { t: nowMs, comp: this.activeCompId || 'root', ranges };
        return ranges;
      }
      return this._computeBakingTimeRanges(projectState);
    }

    _computeBakingTimeRanges(projectState = null) {
      const ps = projectState || ((typeof window !== 'undefined' && window.currentProjectState) ? window.currentProjectState : null);
      if (!ps || !Array.isArray(ps.layers)) return [];
      const targetComp = this.activeCompId || 'root';
      const layers = (targetComp === 'root' || !targetComp)
        ? (ps.layers || [])
        : ((window.currentActivePrecomp && Array.isArray(window.currentActivePrecomp.layers))
          ? window.currentActivePrecomp.layers
          : (ps.layers || []));
      const pps = (typeof window !== 'undefined' && window.currentPixelsPerSecond) ? window.currentPixelsPerSecond : 80;

      const ranges = [];
      for (let i = 0; i < layers.length; i++) {
        const l = layers[i];
        if (!l || l.hidden) continue;
        const start = l.startSec !== undefined ? Number(l.startSec) : ((l.startPx || 0) / pps);
        const dur = l.durationSec !== undefined ? Number(l.durationSec) : ((l.widthPx || 400) / pps);
        if (l.type === 'precomp' && Array.isArray(l.layers)) {
          if (this.isLayerBaking(l)) {
            ranges.push([Math.max(0, start), Math.max(0, start + dur)]);
          } else {
            const speed = l.speed || 1.0;
            const offset = l.sourceOffsetSec || 0;
            for (let j = 0; j < l.layers.length; j++) {
              const sub = l.layers[j];
              if (!sub || sub.hidden) continue;
              if (this.isLayerBaking(sub)) {
                const subStart = sub.startSec !== undefined ? Number(sub.startSec) : 0;
                const subDur = sub.durationSec !== undefined ? Number(sub.durationSec) : 5;
                const mappedStart = Math.max(start, start + (subStart - offset) / speed);
                const mappedEnd = Math.min(start + dur, start + (subStart + subDur - offset) / speed);
                if (mappedEnd > mappedStart) {
                  ranges.push([Math.max(0, mappedStart), Math.max(0, mappedEnd)]);
                }
              }
            }
          }
        } else if (this.isLayerBaking(l)) {
          ranges.push([Math.max(0, start), Math.max(0, start + dur)]);
        }
      }
      return ranges;
    }

    isTimeBaking(sec, projectState = null) {
      if (typeof sec !== 'number' || isNaN(sec) || sec < 0) return false;
      const ranges = this.getBakingTimeRanges(projectState);
      if (!ranges || ranges.length === 0) return false;
      const fps = this.fps || 60;
      const targetFrame = Math.round(sec * fps);
      for (let i = 0; i < ranges.length; i++) {
        const [rStart, rEnd] = ranges[i];
        const startFrame = Math.max(0, Math.floor(rStart * fps));
        const endFrame = Math.ceil(rEnd * fps);
        if (targetFrame >= startFrame && targetFrame < endFrame) {
          return true;
        }
      }
      return false;
    }

    hasActiveBakingTasks() {
      if (typeof window !== 'undefined') {
        if (window.FishBgRemovalEngine && typeof window.FishBgRemovalEngine.getActiveTasks === 'function') {
          const bgTasks = window.FishBgRemovalEngine.getActiveTasks();
          if (bgTasks.some(t => !t.cancelled && (t.percent === undefined || t.percent < 100) && t.status !== 'done')) {
            return true;
          }
        }
      }
      return false;
    }

    pruneBakingFrames(projectState = null, compId = null) {
      const ranges = this.getBakingTimeRanges(projectState);
      if (!ranges || ranges.length === 0) return false;
      const targetComp = compId || this.activeCompId || 'root';
      const pool = this.getPool(targetComp);
      if (!pool || pool.size === 0) return false;

      let anyPruned = false;
      const fps = this.fps || 60;
      for (let r = 0; r < ranges.length; r++) {
        const [startSec, endSec] = ranges[r];
        const startFrame = Math.max(0, Math.floor(startSec * fps));
        const endFrame = Math.ceil(endSec * fps);
        for (let f = startFrame; f <= endFrame; f++) {
          if (pool.has(f)) {
            const entry = pool.get(f);
            this._releaseEntry(entry, targetComp);
            pool.delete(f);
            const inFlightKey = `${targetComp}:${f}`;
            if (this._inFlightFrames) this._inFlightFrames.delete(inFlightKey);
            if (this._pendingFrames) this._pendingFrames.delete(inFlightKey);
            anyPruned = true;
          }
        }
      }

      if (anyPruned) {
        this._scheduleRulerUpdate();
      }
      return anyPruned;
    }

    isTimeReadyToCache(sec, projectState = null) {
      if (this.isTimeBaking(sec, projectState)) return false;
      const ps = projectState || ((typeof window !== 'undefined' && window.currentProjectState) ? window.currentProjectState : null);
      if (!ps || !Array.isArray(ps.layers)) return true;
      const targetComp = this.activeCompId || 'root';
      const layers = (targetComp === 'root' || !targetComp)
        ? (ps.layers || [])
        : ((window.currentActivePrecomp && Array.isArray(window.currentActivePrecomp.layers))
          ? window.currentActivePrecomp.layers
          : (ps.layers || []));
      const pps = (typeof window !== 'undefined' && window.currentPixelsPerSecond) ? window.currentPixelsPerSecond : 80;
      for (let i = 0; i < layers.length; i++) {
        const l = layers[i];
        if (!l || l.hidden) continue;
        const start = l.startSec !== undefined ? Number(l.startSec) : ((l.startPx || 0) / pps);
        const dur = l.durationSec !== undefined ? Number(l.durationSec) : ((l.widthPx || 400) / pps);
        if (sec >= start && sec < start + dur) {
          if (this.isLayerBaking(l)) return false;
          if (l.type === 'image' || l.mediaType === 'image') {
            const mKey = l.mediaId || l.id;
            const mEntry = (typeof window !== 'undefined' && window.layerMediaCache)
              ? (window.layerMediaCache.get(mKey) || window.layerMediaCache.get(l.id))
              : null;
            if (mEntry && mEntry.el && mEntry.el.tagName === 'IMG' && (mEntry.el.complete === false || mEntry.el.naturalWidth === 0)) {
              return false;
            }
          }
          if (l.type === 'video' || l.mediaType === 'video') {
            const vsm = (typeof window !== 'undefined') ? window.VideoStreamManager : null;
            const key = (vsm && typeof vsm.getSourceKey === 'function') ? vsm.getSourceKey(l) : (l.mediaId || l.dataUrl || l.id);
            const clipTime = (typeof window !== 'undefined' && window.VideoCompEngine && typeof window.VideoCompEngine.computeLayerClipTime === 'function')
              ? window.VideoCompEngine.computeLayerClipTime(l, sec, pps)
              : Math.max(0, (l.sourceOffsetSec || 0) + (sec - start) * (l.speed || 1.0));
            if (!vsm || !vsm.isSupported || !key || typeof vsm.hasExactFrame !== 'function' || !vsm.hasExactFrame(key, clipTime)) {
              return false;
            }
          }
          if (l.type === 'precomp' && Array.isArray(l.layers)) {
            const precompTime = (typeof window !== 'undefined' && window.VideoCompEngine && typeof window.VideoCompEngine.computeLayerClipTime === 'function')
              ? window.VideoCompEngine.computeLayerClipTime(l, sec, pps)
              : ((sec - start) * (l.speed || 1.0) + (l.sourceOffsetSec || 0));
            for (let j = 0; j < l.layers.length; j++) {
              const sub = l.layers[j];
              if (!sub || sub.hidden) continue;
              const subStart = sub.startSec !== undefined ? Number(sub.startSec) : 0;
              const subDur = sub.durationSec !== undefined ? Number(sub.durationSec) : 5;
              if (precompTime >= subStart && precompTime < subStart + subDur) {
                if (this.isLayerBaking(sub)) return false;
                if (sub.type === 'video' || sub.mediaType === 'video') {
                  const vsm = (typeof window !== 'undefined') ? window.VideoStreamManager : null;
                  const subKey = (vsm && typeof vsm.getSourceKey === 'function') ? vsm.getSourceKey(sub) : (sub.mediaId || sub.dataUrl || sub.id);
                  const subClipTime = (typeof window !== 'undefined' && window.VideoCompEngine && typeof window.VideoCompEngine.computeLayerClipTime === 'function')
                    ? window.VideoCompEngine.computeLayerClipTime(sub, precompTime, pps)
                    : Math.max(0, (sub.sourceOffsetSec || 0) + (precompTime - subStart) * (sub.speed || 1.0));
                  if (!vsm || !vsm.isSupported || !subKey || typeof vsm.hasExactFrame !== 'function' || !vsm.hasExactFrame(subKey, subClipTime)) {
                    return false;
                  }
                }
              }
            }
          }
          if (typeof window !== 'undefined' && window.FishBgRemovalEngine && typeof window.FishBgRemovalEngine.isLayerMattingActive === 'function') {
            if (window.FishBgRemovalEngine.isLayerMattingActive(l) && !l._bgRemovalError) {
              if (l.type === 'video') {
                const sourceKey = (l.mediaId || l.dataUrl || l.id);
                const fps = this.fps || 60;
                const bgClipTime = (typeof window !== 'undefined' && window.VideoCompEngine && typeof window.VideoCompEngine.computeLayerClipTime === 'function')
                  ? window.VideoCompEngine.computeLayerClipTime(l, sec, pps)
                  : Math.max(0, (l.sourceOffsetSec || 0) + (sec - start) * (l.speed || 1.0));
                const fIdx = Math.round(bgClipTime * fps);
                if (typeof window.FishBgRemovalEngine.getVideoCutoutFrame === 'function') {
                  if (!window.FishBgRemovalEngine.getVideoCutoutFrame(sourceKey, fIdx)) return false;
                }
              } else {
                if (typeof window.FishBgRemovalEngine.getPhotoCutout === 'function') {
                  if (!window.FishBgRemovalEngine.getPhotoCutout(l)) return false;
                }
              }
            }
          }
        }
      }
      return true;
    }

    runIdleStep(deadline = null) {
      this.idleWorkerId = null;
      this._idleUsedRAF = false;
      this._idleUsedRIC = false;
      if (typeof window !== 'undefined' && window.isExporting) {
        this.stopIdleWorker();
        return;
      }
      if (!this.isIdleRunning || !this.idleCacheEnabled || window.isTimelinePlaying || window.isTransformInteracting || window.isTimelineScrubbing || window.isTimelinePanning) {
        this.stopIdleWorker();
        return;
      }
      if (typeof document !== 'undefined' && document.hidden) {
        this._scheduleNextIdleTick(250);
        return;
      }

      const totalDur = (typeof window.getProjectTotalDuration === 'function') ? window.getProjectTotalDuration() : 0;
      if (totalDur <= 0) {
        this.stopIdleWorker();
        return;
      }

      if (this.ensureAudioOnlyFullCache()) {
        this.stopIdleWorker();
        return;
      }

      const activeCanvas = (typeof document !== 'undefined') ? document.getElementById('editor-active-canvas') : null;
      if (!activeCanvas || activeCanvas.width === 0 || activeCanvas.height === 0) {
        this.stopIdleWorker();
        return;
      }

      const currentFps = this.fps || 60;
      const totalFrames = Math.ceil(totalDur * currentFps);
      const pps = window.currentPixelsPerSecond || 80;
      const currentPanX = window.timelinePanX !== undefined ? window.timelinePanX : 0;
      const currentFrame = Math.max(0, Math.min(totalFrames, Math.round((Math.abs(currentPanX) / pps) * currentFps)));

      const targetComp = this.activeCompId || 'root';
      const memCap = this.maxFrames || Math.round(60 * currentFps);
      const effectiveMax = Math.min(memCap, totalFrames + 1);
      if (this.frames.size + this._getVoidFrameCount(targetComp) >= effectiveMax) {
        this.stopIdleWorker();
        return;
      }

      // Compute active window around playhead so idle worker never caches more frames than maxFrames
      let winStart = 0;
      let winEnd = totalFrames;
      if (totalFrames + 1 > memCap) {
        const fwdAllowance = Math.floor(memCap * 0.75);
        const bwdAllowance = memCap - fwdAllowance - 1;
        winStart = Math.max(0, currentFrame - bwdAllowance);
        winEnd = Math.min(totalFrames, winStart + memCap - 1);
        if (winEnd === totalFrames) {
          winStart = Math.max(0, totalFrames - memCap + 1);
        }
      }

      const targetW = activeCanvas.width;
      const targetH = activeCanvas.height;

      const hasRealIdleApi = (typeof requestIdleCallback === 'function');
      const tStart = (typeof performance !== 'undefined') ? performance.now() : Date.now();
      const budgetMs = hasRealIdleApi ? (this._isMobile ? 3.0 : 5.0) : (this._isMobile ? 2.5 : 4.0);
      // On mobile or without requestIdleCallback (Safari/WKWebView), bake at most 1 frame per tick
      // so the main thread & GPU stay responsive for touch, scrubbing, and video decoding.
      const maxBatch = (hasRealIdleApi && !this._isMobile) ? 3 : 1;
      let cachedInBatch = 0;
      let sawUnready = false;
      let lastFrameCostMs = 0;

      if (this._demoteInFlight && this._demoteInFlight > 0) {
        this._scheduleNextIdleTick(120);
        return;
      }

      this.pruneBakingFrames();

      while (this.isIdleRunning && cachedInBatch < maxBatch) {
        if (((typeof performance !== 'undefined') ? performance.now() : Date.now()) - tStart >= budgetMs) {
          break;
        }

        const maxInFlight = (this._isMobile || (this._devMem && this._devMem <= 4)) ? 4 : 6;
        if (this._inFlightFrames && this._inFlightFrames.size >= maxInFlight) {
          break;
        }

        if (this.frames.size + this._getVoidFrameCount(targetComp) >= effectiveMax) {
          this.stopIdleWorker();
          return;
        }

        let targetFrame = -1;

        // Priority 0: Missed playback frames (highest priority)
        if (this._missedPlaybackFrames && this._missedPlaybackFrames.size > 0) {
          for (const mf of this._missedPlaybackFrames) {
            this._missedPlaybackFrames.delete(mf);
            const mSec = mf / currentFps;
            if (!this.frames.has(mf) && !this.isTimeInVoidSpan(mSec, targetComp)) {
              const inFlightKey = `${targetComp}:${mf}`;
              const isInFlight = !!(this._inFlightFrames && this._inFlightFrames.has(inFlightKey));
              if (!isInFlight && !this.isTimeBaking(mSec) && this.isTimeReadyToCache(mSec)) {
                targetFrame = mf;
                break;
              }
            }
          }
        }

        // Pass 1: Contiguous forward from playhead to end of active window (same direction as playback)
        if (targetFrame === -1) {
          for (let f = currentFrame; f <= winEnd; f++) {
            const targetSec = f / currentFps;
            if (this.isTimeInVoidSpan(targetSec, targetComp)) continue;
            if (!this.frames.has(f)) {
              const inFlightKey = `${targetComp}:${f}`;
              const isInFlight = !!(this._inFlightFrames && this._inFlightFrames.has(inFlightKey));
              const isMarkedUnready = !!(this._unreadyFrames && this._unreadyFrames.has(inFlightKey));
              if (!isInFlight && !isMarkedUnready) {
                if (!this.isTimeBaking(targetSec) && this.isTimeReadyToCache(targetSec)) {
                  targetFrame = f;
                  break;
                } else {
                  sawUnready = true;
                  if (!this._unreadyFrames) this._unreadyFrames = new Set();
                  this._unreadyFrames.add(inFlightKey);
                  break;
                }
              }
            }
          }
        }

        // Pass 2: Contiguous from winStart up to playhead
        if (targetFrame === -1) {
          for (let f = winStart; f < currentFrame; f++) {
            const targetSec = f / currentFps;
            if (this.isTimeInVoidSpan(targetSec, targetComp)) continue;
            if (!this.frames.has(f)) {
              const inFlightKey = `${targetComp}:${f}`;
              const isInFlight = !!(this._inFlightFrames && this._inFlightFrames.has(inFlightKey));
              const isMarkedUnready = !!(this._unreadyFrames && this._unreadyFrames.has(inFlightKey));
              if (!isInFlight && !isMarkedUnready) {
                if (!this.isTimeBaking(targetSec) && this.isTimeReadyToCache(targetSec)) {
                  targetFrame = f;
                  break;
                } else {
                  sawUnready = true;
                  if (!this._unreadyFrames) this._unreadyFrames = new Set();
                  this._unreadyFrames.add(inFlightKey);
                  break;
                }
              }
            }
          }
        }

        if (targetFrame === -1) {
          if (sawUnready) {
            const delay = (this.hasActiveBakingTasks() || this._isMobile) ? 350 : 120;
            if (this._unreadyFrames) this._unreadyFrames.clear();
            this._scheduleNextIdleTick(delay);
            return;
          }
          this.stopIdleWorker();
          return;
        }

        const inFlightKey = `${targetComp}:${targetFrame}`;
        const targetSec = targetFrame / currentFps;

        // AE-style Content-Addressed Frame Dedup: if an identical frame (e.g. cut/duplicated precomp)
        // is already cached in RAM, reuse it instantly with 0ms render & 0 extra RAM!
        if (this.tryReuseFrameByContent(targetFrame, targetW, targetH, targetComp)) {
          continue;
        }

        const offscreen = this._acquireScratchCanvas(targetW, targetH);
        if (!offscreen) break;

        let isFrameReady = true;
        const tRender0 = (typeof performance !== 'undefined') ? performance.now() : Date.now();
        if (typeof window.renderCanvasFrame === 'function') {
          const activeCompBg = (window.currentActivePrecomp && window.currentActivePrecomp.bgColor !== undefined)
            ? window.currentActivePrecomp.bgColor
            : (window.currentProjectState ? window.currentProjectState.bgColor : 'transparent');
          const res = window.renderCanvasFrame(
            offscreen,
            activeCompBg,
            targetW,
            targetH,
            'idle-cache',
            targetSec
          );
          if (res === false) isFrameReady = false;
        }
        lastFrameCostMs = ((typeof performance !== 'undefined') ? performance.now() : Date.now()) - tRender0;

        if (isFrameReady) {
          this.setFrameFromCanvas(targetFrame, offscreen, this.isDraftMode);
          cachedInBatch++;
        } else {
          offscreen._busy = false;
          if (!this._unreadyFrames) this._unreadyFrames = new Set();
          this._unreadyFrames.add(inFlightKey);
          sawUnready = true;
        }
      }

      if (this.isIdleRunning) {
        // Give the main thread proportional breathing room (especially on Android/mobile & WebKit)
        const adaptiveDelay = (hasRealIdleApi && !this._isMobile)
          ? Math.max(60, Math.min(200, Math.round(lastFrameCostMs * 1.5)))
          : Math.max(120, Math.min(400, Math.round(lastFrameCostMs * 2.5)));
        this._scheduleNextIdleTick(adaptiveDelay);
      }
    }

    /**
     * Precomposition background prebake removed to eliminate severe playback and timeline lag.
     */
    prebakePrecomp(layer) {}

    cancelPrecompPrebake(layerId) {}

    prebakeAllPrecomps(layers) {}

    /**
     * Synchronously bake a single frame offscreen into the preview cache pool.
     * Used by playback catch-up so the visible viewer canvas is never rendered twice per tick.
     */
    bakeSingleFrameOffscreen(frameIndex, targetSec, compId = null) {
      if (typeof window !== 'undefined' && window.isExporting) return false;
      const targetComp = compId || this.activeCompId || 'root';
      if (this.isTimeInVoidSpan(targetSec, targetComp)) return true;
      if (this.isTimeBaking(targetSec) || !this.isTimeReadyToCache(targetSec)) return false;
      const pool = this.getPool(targetComp);
      if (pool.has(frameIndex)) return true;

      const activeCanvas = (typeof document !== 'undefined') ? document.getElementById('editor-active-canvas') : null;
      if (!activeCanvas || activeCanvas.width === 0 || activeCanvas.height === 0) return false;

      const targetW = activeCanvas.width;
      const targetH = activeCanvas.height;
      const offscreen = this._acquireScratchCanvas(targetW, targetH);
      if (!offscreen) return false;

      if (typeof window.renderCanvasFrame === 'function') {
        const activeCompBg = (window.currentActivePrecomp && window.currentActivePrecomp.bgColor !== undefined)
          ? window.currentActivePrecomp.bgColor
          : (window.currentProjectState ? window.currentProjectState.bgColor : 'transparent');
        const res = window.renderCanvasFrame(
          offscreen,
          activeCompBg,
          targetW,
          targetH,
          'lookahead-cache',
          targetSec
        );
        if (res !== false) {
          this.setFrameFromCanvas(frameIndex, offscreen, this.isDraftMode, targetComp);
          return true;
        }
      }
      offscreen._busy = false;
      return false;
    }

    /**
     * Immediately pre-bake frames right when user hits Play.
     * Bakes 4 to 8 frames in an instant micro-burst so the upcoming frames are
     * ALREADY cached before requestAnimationFrame(stepPlay) fires its next tick.
     */
    primePlaybackLookahead(fromSec, fps = this.fps) {
      if (typeof window !== 'undefined' && window.isExporting) return;
      if (this.ensureAudioOnlyFullCache()) return;
      if (!this.idleCacheEnabled || window.isPreviewCacheEnabled === false) return;
      this.bakePlaybackLookahead(fromSec, fps, this._isMobile ? 6.0 : 12.0);
    }

    /**
     * High-Speed Playback Lookahead Cache Engine
     * Bakes upcoming frames ahead of the current playhead into RAM preview cache
     * during active playback using the rotating offscreen canvas pool.
     * Keeps the green cache bar ahead of the playhead so playback is 100% 60fps real-time with zero slow-mo.
     * @param {number} fromSec - current playhead timestamp in seconds
     * @param {number} fps - project fps
     * @param {number} budgetMs - max time to spend baking ahead in this tick (default 7ms desktop, 4ms mobile)
     */
    bakePlaybackLookahead(fromSec, fps = this.fps, budgetMs = null, deadline = null) {
      if (typeof window !== 'undefined' && window.isExporting) return;
      if (!this.idleCacheEnabled || window.isPreviewCacheEnabled === false) return;
      if (typeof document === 'undefined') return;
      // On Android/mobile with video layers, skip background lookahead baking during active playback:
      // double-rendering offscreen frames while MediaCodec is decoding saturates the mobile GPU & main thread.
      if (this._isMobile && this._hasActiveVideoLayers()) return;

      // PLAYBACK path: never render synchronously inside the rAF tick. A single uncached frame with heavy
      // effects (20-60ms) rendered here blocks the displayed frame => periodic stutter while the green bar
      // visibly "extends ahead". Defer to real browser idle time after the frame has been presented.
      if (budgetMs === null && !deadline) {
        if (typeof requestIdleCallback === 'function') {
          this._lookaheadFromSec = fromSec;
          this._lookaheadFps = fps;
          if (this._lookaheadIdlePending) return;
          this._lookaheadIdlePending = true;
          requestIdleCallback((dl) => {
            this._lookaheadIdlePending = false;
            if (!window.isTimelinePlaying) return;
            this.bakePlaybackLookahead(this._lookaheadFromSec, this._lookaheadFps, null, dl);
          });
        }
        // Without requestIdleCallback (Safari/macOS WKWebView), skip lookahead during playback;
        // live playback caches frames as they play and idle worker fills gaps when paused.
        return;
      }
      if (this._demoteInFlight && this._demoteInFlight > 0) return;

      const tStart = (typeof performance !== 'undefined') ? performance.now() : Date.now();
      // Expected cost of rendering one uncached frame (EMA of real measurements; conservative default)
      const estCostMs = Math.max(
        this._lookaheadCostEma || 0,
        (typeof window._uncachedRenderEmaMs === 'number') ? window._uncachedRenderEmaMs : 8
      );
      if (budgetMs === null) {
        if (!window._lastFrameWasCached) return;
        if (typeof window._lastFrameRenderDuration === 'number' && window._lastFrameRenderDuration > 4.0) return;
        if (this._lookaheadHeavyCooldownUntil && tStart < this._lookaheadHeavyCooldownUntil) return;
        if (deadline) {
          // Only bake if the frame fits in the idle slot before the next vsync
          if (deadline.timeRemaining() < estCostMs + 1) return;
        } else if (estCostMs > (this._isMobile ? 3 : 5)) {
          // No idle API (Safari): skip heavy frames entirely during playback; idle worker bakes them when paused
          return;
        }
      }

      const activeCanvas = document.getElementById('editor-active-canvas');
      if (!activeCanvas || activeCanvas.width === 0 || activeCanvas.height === 0) return;

      const totalDur = (typeof window.getProjectTotalDuration === 'function') ? window.getProjectTotalDuration() : 0;
      if (totalDur <= 0) return;

      if (this.ensureAudioOnlyFullCache()) return;

      const currentFps = fps || this.fps || 60;
      const totalFrames = Math.ceil(totalDur * currentFps);
      const currentFrame = Math.max(0, Math.min(totalFrames, Math.round(fromSec * currentFps)));

      const targetComp = this.activeCompId || 'root';
      const pool = this.getPool(targetComp);
      const memCap = this.maxFrames || Math.round(60 * currentFps);
      if (pool.size + this._getVoidFrameCount(targetComp) >= Math.min(memCap, totalFrames + 1)) return;

      const maxInFlight = budgetMs === null
        ? (this._isMobile ? 2 : 3)
        : ((this._isMobile || (this._devMem && this._devMem <= 4)) ? 4 : 6);
      if (this._inFlightFrames && this._inFlightFrames.size >= maxInFlight) return;

      const targetW = activeCanvas.width;
      const targetH = activeCanvas.height;
      const effectiveBudget = budgetMs !== null ? budgetMs : (deadline ? Infinity : (this._isMobile ? 1.8 : 2.5));
      const maxBatch = budgetMs === null ? (deadline ? 3 : 1) : (this._isMobile ? 2 : 3);

      // Lookahead range: from nextFrame up to nextFrame + 60 (up to 1.5 seconds ahead of playhead)
      const lookaheadLimit = Math.min(totalFrames, currentFrame + Math.round(currentFps * 1.5));
      let bakedCount = 0;

      for (let f = currentFrame + 1; f <= lookaheadLimit; f++) {
        if (bakedCount >= maxBatch) break;
        if (((typeof performance !== 'undefined') ? performance.now() : Date.now()) - tStart >= effectiveBudget) break;
        if (deadline && deadline.timeRemaining() < Math.max(this._lookaheadCostEma || 0, estCostMs) + 1) break;
        if (this._inFlightFrames && this._inFlightFrames.size >= maxInFlight) break;

        if (pool.has(f)) continue; // already cached!

        const inFlightKey = `${targetComp}:${f}`;
        if (this._inFlightFrames && this._inFlightFrames.has(inFlightKey)) continue;
        if (this._unreadyFrames && this._unreadyFrames.has(inFlightKey)) continue;

        const targetSec = f / currentFps;
        if (this.isTimeInVoidSpan(targetSec, targetComp)) continue;
        if (this.isTimeBaking(targetSec) || !this.isTimeReadyToCache(targetSec)) continue;

        const offscreen = this._acquireScratchCanvas(targetW, targetH);
        if (!offscreen) break;

        let isFrameReady = true;
        const tFrame0 = (typeof performance !== 'undefined') ? performance.now() : Date.now();
        if (typeof window.renderCanvasFrame === 'function') {
          const activeCompBg = (window.currentActivePrecomp && window.currentActivePrecomp.bgColor !== undefined)
            ? window.currentActivePrecomp.bgColor
            : (window.currentProjectState ? window.currentProjectState.bgColor : 'transparent');
          const res = window.renderCanvasFrame(
            offscreen,
            activeCompBg,
            targetW,
            targetH,
            'lookahead-cache',
            targetSec
          );
          if (res === false) isFrameReady = false;
        }
        const tFrame1 = (typeof performance !== 'undefined') ? performance.now() : Date.now();
        const frameCost = tFrame1 - tFrame0;
        this._lookaheadCostEma = this._lookaheadCostEma ? (this._lookaheadCostEma * 0.7 + frameCost * 0.3) : frameCost;

        if (isFrameReady) {
          this.setFrameFromCanvas(f, offscreen, this.isDraftMode, targetComp);
          bakedCount++;
        } else {
          offscreen._busy = false;
          if (!this._unreadyFrames) this._unreadyFrames = new Set();
          this._unreadyFrames.add(inFlightKey);
        }

        if (budgetMs === null && (tFrame1 - tFrame0) > 10.0) {
          this._lookaheadHeavyCooldownUntil = tFrame1 + 500;
          break;
        }
      }

      if (bakedCount > 0 && typeof window !== 'undefined' && window.currentProjectState) {
        this.refreshBaselineSnapshot(window.currentProjectState, targetComp);
      }
    }

    startLookaheadWorker(fromSec, fps) {
      this.bakePlaybackLookahead(fromSec, fps);
    }

    stopLookaheadWorker() {
      this._lookaheadCancelled = true;
      this._lookaheadRunning   = false;
      if (this._lookaheadPort) {
        this._lookaheadPort.onmessage = null;
        this._lookaheadPort = null;
      }
      if (this._lookaheadTimer) {
        clearTimeout(this._lookaheadTimer);
        this._lookaheadTimer = null;
      }
    }
  }

  window.PreviewCacheManager = new PreviewCacheManager();
})(window);