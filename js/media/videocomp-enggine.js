/**
 * Studio/js/media/videocomp-enggine.js
 * OpenFishTools Studio - Video & Composition Engine
 * 
 * Centralized video hardware acceleration, single-slot coalesced seeking,
 * playback rate & pitch management, idle-cache protection, and adaptive draft scaling.
 */
(function(window) {
  'use strict';

  class VideoCompEngine {
    constructor() {
      this.name = 'VideoCompEngine';
    }

    /**
     * Calculate playback or scrub time within a layer's media clip.
     * @param {Object} layer
     * @param {number} currentSec
     * @param {number} [pps=80]
     * @returns {number}
     */
    computeLayerClipTime(layer, currentSec, ppsOrOptions = 80, speed = null, sourceOffsetSec = null) {
      if (!layer) return 0;
      let effectivePps = 80;
      let rootStartSec = null;
      let overrideSpeed = speed;
      let overrideOffset = sourceOffsetSec;

      if (typeof ppsOrOptions === 'object' && ppsOrOptions !== null) {
        effectivePps = ppsOrOptions.pps || ((typeof window !== 'undefined' && window.currentPixelsPerSecond) ? window.currentPixelsPerSecond : 80);
        if (ppsOrOptions.rootStartSec !== undefined) rootStartSec = ppsOrOptions.rootStartSec;
        if (ppsOrOptions.speed !== undefined) overrideSpeed = ppsOrOptions.speed;
        if (ppsOrOptions.sourceOffsetSec !== undefined) overrideOffset = ppsOrOptions.sourceOffsetSec;
      } else if ((overrideSpeed !== null && overrideSpeed !== undefined) || (overrideOffset !== null && overrideOffset !== undefined)) {
        rootStartSec = ppsOrOptions;
      } else if (typeof ppsOrOptions === 'number') {
        effectivePps = ppsOrOptions;
      } else {
        effectivePps = (typeof window !== 'undefined' && window.currentPixelsPerSecond) ? window.currentPixelsPerSecond : 80;
      }

      const start = rootStartSec !== null
        ? Number(rootStartSec) || 0
        : (layer.startSec !== undefined
          ? Number(layer.startSec) || 0
          : (parseFloat(layer.startPx ?? layer.left) || 0) / effectivePps);

      const effProps = (typeof window !== 'undefined' && typeof window.getLayerEffectivePropsAtTime === 'function')
        ? window.getLayerEffectivePropsAtTime(layer, currentSec)
        : layer;

      const effSpeed = overrideSpeed !== null
        ? (Number(overrideSpeed) || 1.0)
        : ((effProps && effProps.speed !== undefined)
          ? effProps.speed
          : (layer.speed !== undefined && layer.speed !== 0 ? layer.speed : 1.0));

      const effOffset = overrideOffset !== null
        ? (Number(overrideOffset) || 0)
        : (Number(layer.sourceOffsetSec) || 0);

      let timeInClip = 0;
      if (layer.speedMode === 'time_remap') {
        timeInClip = Math.max(0, (effProps && effProps.timeRemap !== undefined)
          ? effProps.timeRemap
          : (effOffset + (currentSec - start) * (layer.speed || 1.0)));
      } else if (overrideSpeed === null && typeof window !== 'undefined' && typeof window.getLayerIntegratedSpeedTime === 'function') {
        timeInClip = window.getLayerIntegratedSpeedTime(layer, currentSec);
      } else {
        if (effSpeed < 0) {
          const dur = (layer.durationSec !== undefined)
            ? Number(layer.durationSec)
            : (parseFloat(layer.widthPx) || 320) / effectivePps;
          const elapsed = Math.max(0, currentSec - start);
          timeInClip = Math.max(0, effOffset + Math.max(0, (dur - elapsed) * Math.abs(effSpeed)));
        } else {
          timeInClip = Math.max(0, effOffset + (currentSec - start) * effSpeed);
        }
      }

      return isFinite(timeInClip) ? Math.max(0, timeInClip) : 0;
    }

    /**
     * Legacy helper retained for backward-compatible unit tests only.
     * Active editor playback & scrubbing exclusively use VideoFrameExtractor ImageBitmap sequences.
     */
    seekVideoElementCoalesced(videoEl, targetTime, isPlaying = false, isPausedStepping = false) {
      if (!videoEl || !isFinite(targetTime) || videoEl.readyState < 1) return;
      const playing = typeof isPlaying === 'boolean' ? isPlaying : false;
      const pausedStepping = typeof isPausedStepping === 'boolean' ? isPausedStepping : false;

      const maxSeek = (videoEl.duration && !isNaN(videoEl.duration) && videoEl.duration > 0)
        ? Math.max(0, videoEl.duration - 0.01)
        : Infinity;
      const targetSeek = Math.min(Math.max(0, targetTime), maxSeek);

      if (!playing) {
        if (Math.abs((videoEl.currentTime || 0) - targetSeek) > 0.012) {
          if (videoEl.seeking) {
            videoEl._pendingScrubTime = targetSeek;
          } else {
            videoEl._pendingScrubTime = null;
            try { videoEl.currentTime = targetSeek; } catch (_) {}
          }
        } else {
          videoEl._pendingScrubTime = null;
        }
      } else if (pausedStepping || videoEl.paused) {
        if (!videoEl.seeking && Math.abs((videoEl.currentTime || 0) - targetSeek) > 0.025) {
          try { videoEl.currentTime = targetSeek; } catch (_) {}
        }
      }
    }

    /**
     * Legacy helper retained for backward-compatible unit tests only.
     */
    handleVideoSeeked(videoEl, entry) {
      if (!videoEl) return;
      if (entry) entry.isReady = true;
      if (typeof window !== 'undefined' && window.isExporting) return;

      const isTimelinePlaying = typeof window !== 'undefined' && !!window.isTimelinePlaying;
      if (!isTimelinePlaying && videoEl._pendingScrubTime !== null && videoEl._pendingScrubTime !== undefined) {
        const nextTime = videoEl._pendingScrubTime;
        videoEl._pendingScrubTime = null;
        const maxSeek = (videoEl.duration && !isNaN(videoEl.duration) && videoEl.duration > 0)
          ? Math.max(0, videoEl.duration - 0.01)
          : Infinity;
        const targetSeek = Math.min(Math.max(0, nextTime), maxSeek);
        if (Math.abs((videoEl.currentTime || 0) - targetSeek) > 0.012) {
          try {
            videoEl.currentTime = targetSeek;
            return;
          } catch (_) {}
        }
      }

      if (entry && !entry.hasFreezeFrame && typeof entry.snapshotFreezeCanvas === 'function' && videoEl.readyState >= 2) {
        entry.snapshotFreezeCanvas();
      }

      if (!isTimelinePlaying && typeof window !== 'undefined' && typeof window.redrawComposition === 'function') {
        window.redrawComposition('video:onseeked');
      }
    }

    /**
     * Resolve video frame for rendering exclusively from VideoFrameExtractor ImageBitmap sequences.
     * Never creates or seeks live DOM <video> elements during timeline playback or scrubbing.
     * @param {Object} layer
     * @param {Object} media
     * @param {Object} [options={}]
     * @returns {{ el: ImageBitmap|HTMLCanvasElement|HTMLElement|null, timeInClip: number, hasUnreadyMedia: boolean }}
     */
    resolveLayerVideoElement(layer, media, options = {}) {
      if (!layer) {
        return { el: null, timeInClip: 0, hasUnreadyMedia: false };
      }

      const opts = (typeof options === 'number') ? { currentSec: options } : (options || {});
      const {
        isExport = false,
        isIdleCache = false,
        currentSec = 0,
        pixelsPerSecond = 80
      } = opts;

      layer._renderedExactVideoFrame = false;
      if (layer._lastDataUrl && layer._lastDataUrl !== layer.dataUrl) {
        layer._lastRenderedFrame = null;
      }
      layer._lastDataUrl = layer.dataUrl || null;

      const timeInClip = this.computeLayerClipTime(layer, currentSec, pixelsPerSecond);
      const isExporting = isExport || (typeof window !== 'undefined' && !!window.isExporting);
      const vsm = (typeof window !== 'undefined') ? window.VideoStreamManager : null;

      let el = null;
      let hasUnreadyMedia = true;
      let usingWebCodecsStream = false;

      // Priority 1: WebCodecs Sliding-Window GOP Stream (Zero-Bake MP4/MOV)
      if (vsm && vsm.isSupported && (layer.dataUrl || layer.mediaId)) {
        const sourceKey = (typeof vsm.getSourceKey === 'function')
          ? vsm.getSourceKey(layer)
          : (layer.mediaId || layer.dataUrl || layer.id);
        const mediaSrc = (media && media.blob) || layer.dataUrl || (media && media.src) || null;
        const lowerName = (layer.name || '').toLowerCase();
        const lowerMime = (layer.mimeType || '').toLowerCase();
        const lowerUrl = (typeof layer.dataUrl === 'string') ? layer.dataUrl.slice(0, 64).toLowerCase() : '';
        const isNonMp4 = (typeof window !== 'undefined' && typeof window.isNonMp4FallbackContainer === 'function')
          ? window.isNonMp4FallbackContainer(layer)
          : (lowerName.endsWith('.webm') || lowerName.endsWith('.mkv') || lowerName.endsWith('.ogv') || lowerMime.includes('webm') || lowerMime.includes('matroska') || lowerUrl.startsWith('data:video/webm'));

        if (!isNonMp4 && sourceKey && !vsm.isFailed(sourceKey)) {
          usingWebCodecsStream = true;
          if (!vsm.hasStream(sourceKey) && mediaSrc) {
            vsm.ensureLoaded(sourceKey, mediaSrc);
          }
          if (vsm.hasStream(sourceKey)) {
            const interpMode = layer.speedInterpolation || 'none';
            const wantsInterp = (interpMode === 'blend' || interpMode === 'optical_flow');
            const vsmRes = vsm.getFrameSync(sourceKey, timeInClip, {
              isExport: isExporting,
              noDecode: isIdleCache,
              speed: layer.speed !== undefined ? layer.speed : 1.0,
              interpolate: wantsInterp
            });
            if (vsmRes.frame && vsmRes.exact) {
              let resolvedFrame = vsmRes.frame;
              const glEngine = (typeof window !== 'undefined') ? (window.FishToolEngine || window.fishtoolEngine) : null;
              if (wantsInterp && vsmRes.hasPair && vsmRes.frame0 && vsmRes.frame1 && glEngine && glEngine.isReady) {
                const alphaKey = Math.round(vsmRes.alpha * 1000);
                const cache = layer._interpCache;
                if (cache && cache.mode === interpMode && cache.f0 === vsmRes.frame0 && cache.f1 === vsmRes.frame1 && cache.alphaKey === alphaKey && cache.canvas) {
                  resolvedFrame = cache.canvas;
                } else {
                  const fw = vsmRes.frame0.displayWidth || vsmRes.frame0.width || layer.mediaWidth || 960;
                  const fh = vsmRes.frame0.displayHeight || vsmRes.frame0.height || layer.mediaHeight || 540;
                  if (!layer._interpCanvas && typeof document !== 'undefined') {
                    layer._interpCanvas = document.createElement('canvas');
                  }
                  const interpOut = (interpMode === 'optical_flow' && typeof glEngine.interpolateFramesOpticalFlowToCanvas === 'function')
                    ? glEngine.interpolateFramesOpticalFlowToCanvas(vsmRes.frame0, vsmRes.frame1, vsmRes.alpha, fw, fh, layer._interpCanvas)
                    : (typeof glEngine.blendFramesToCanvas === 'function'
                      ? glEngine.blendFramesToCanvas(vsmRes.frame0, vsmRes.frame1, vsmRes.alpha, fw, fh, layer._interpCanvas)
                      : null);
                  if (interpOut) {
                    layer._interpCanvas = interpOut;
                    if (!layer._interpCache) {
                      layer._interpCache = { mode: interpMode, f0: vsmRes.frame0, f1: vsmRes.frame1, alphaKey, canvas: interpOut };
                    } else {
                      layer._interpCache.mode = interpMode;
                      layer._interpCache.f0 = vsmRes.frame0;
                      layer._interpCache.f1 = vsmRes.frame1;
                      layer._interpCache.alphaKey = alphaKey;
                      layer._interpCache.canvas = interpOut;
                    }
                    resolvedFrame = interpOut;
                  }
                }
              }
              el = resolvedFrame;
              layer._lastRenderedFrame = resolvedFrame;
              layer._renderedExactVideoFrame = true;
              hasUnreadyMedia = false;
            } else if (vsmRes.frame && !isIdleCache) {
              // During export, use the closest decoded frame (e.g. VFR clips) instead of returning null (black frame)
              el = vsmRes.frame;
              layer._lastRenderedFrame = vsmRes.frame;
              layer._renderedExactVideoFrame = isExporting;
              hasUnreadyMedia = !isExporting;
            }
          }
        }
      }

      if (isIdleCache && !layer._renderedExactVideoFrame) {
        return { el: null, timeInClip, hasUnreadyMedia: true };
      }

      // Priority 2: Native <video> fallback (for .webm, .mkv, fMP4, Safari < 17, unsupported codecs, or unit tests)
      const isDecodeError = !!(
        layer._mediaDecodeError ||
        (media && (
          media.decodeFailed ||
          (media.videoEl && (media.videoEl.error || media.videoEl._mediaDecodeError)) ||
          (media.el && media.el.tagName !== 'AUDIO' && (media.el.error || media.el._mediaDecodeError))
        ))
      );

      if (!el && !usingWebCodecsStream && !isDecodeError && (media || layer.dataUrl)) {
        const isHtmlEl = (typeof HTMLElement !== 'undefined' && media instanceof HTMLElement) || !!(media && media.tagName);
        let vidEl = (media && media.videoEl)
          ? media.videoEl
          : ((media && media.el && (!media.el.tagName || media.el.tagName === 'VIDEO'))
            ? media.el
            : (isHtmlEl ? media : null));
        if (!vidEl && typeof window !== 'undefined' && typeof window.ensureFallbackVideoElement === 'function' && layer.dataUrl) {
          vidEl = window.ensureFallbackVideoElement(layer, media && !isHtmlEl ? media : null);
        }
        if (vidEl && vidEl.videoWidth > 0 && vidEl.readyState >= 2 && !vidEl.error && !vidEl._mediaDecodeError) {
          if (!isExporting && !isIdleCache && vidEl.tagName === 'VIDEO') {
            const isPlaying = (typeof window !== 'undefined' && !!window.isTimelinePlaying);
            this.seekVideoElementCoalesced(vidEl, timeInClip, isPlaying, false);
          }
          el = vidEl;
          layer._renderedExactVideoFrame = true;
          layer._lastRenderedFrame = vidEl;
          hasUnreadyMedia = false;
        }
      }

      if (!el && !isIdleCache) {
        if (!isDecodeError && layer._lastRenderedFrame && layer._lastRenderedFrame !== (media && media.poster) && !(isExporting && layer._lastRenderedFrame._isProxy)) {
          el = layer._lastRenderedFrame;
        } else if (!isExporting && !isDecodeError && usingWebCodecsStream && media && media.poster && (media.poster.naturalWidth > 0 || media.poster.width > 0)) {
          // While WebCodecs worker warms up the first frame (~20-40ms on import), display poster seamlessly
          el = media.poster;
        } else if (!isExporting && (isDecodeError || !usingWebCodecsStream)) {
          const placeholderW = layer.mediaWidth || 1920;
          const placeholderH = layer.mediaHeight || 1080;
          const placeholderFn = (typeof window !== 'undefined' && typeof window.getMediaNotReadyPlaceholder === 'function')
            ? window.getMediaNotReadyPlaceholder
            : null;
          if (placeholderFn) {
            el = isDecodeError
              ? placeholderFn(placeholderW, placeholderH, 0, 'Video codec not supported', { isError: true, media: media })
              : placeholderFn(placeholderW, placeholderH, layer._extractProgress || 0, '', { isError: false, media: media });
            if (el) el._isPlaceholder = true;
          }
        }
      }

      return {
        el,
        timeInClip,
        hasUnreadyMedia
      };
    }

    /**
     * Resolve precomposition frame timing.
     * True After Effects Model: Precompositions render dynamically on-the-fly via renderPrecompToCanvas.
     */
    resolvePrecompElement(precompLayer, options = {}) {
      if (!precompLayer || precompLayer.type !== 'precomp') {
        return { el: null, innerSec: 0, fromSequence: false, hasUnreadyMedia: false };
      }
      const {
        currentSec = 0,
        pixelsPerSecond = 80
      } = options;

      const innerSec = this.computeLayerClipTime(precompLayer, currentSec, pixelsPerSecond);
      precompLayer._lightweightFastPath = true;
      return { el: null, innerSec, fromSequence: false, hasUnreadyMedia: false };
    }

    /**
     * Fast-playback rate and pitch stretching calculations.
     * Disables pitch time-stretching above 1.35x.
     * Pauses and steps <video> elements above 2.0x to avoid hardware decoder choke.
     * @param {HTMLMediaElement} el
     * @param {number} currentSpeed
     * @param {number} timelineSpeedMult
     * @param {Object} layer
     * @param {boolean} [isFreezeOrReverse=false]
     * @returns {{ rawRate: number, tooFastForVideoEl: boolean, finalPlaybackRate: number, wantPreservePitch: boolean }}
     */
    computePlaybackRates(el, currentSpeed, timelineSpeedMult, layer, isFreezeOrReverse = false) {
      const speedMult = (typeof timelineSpeedMult === 'number' && timelineSpeedMult > 0) ? timelineSpeedMult : 1.0;
      const rawRate = (currentSpeed || 1.0) * speedMult;
      const isVideoEl = el && el.tagName === 'VIDEO';

      // HTML5 <video> elements running above 2.0x on 60fps 1080p H.264 choke hardware decoders (>120fps continuous decode).
      // Above 2.0x, pause the <video> and step frames cleanly via non-blocking seeks.
      const tooFastForVideoEl = isVideoEl && rawRate > 2.0;
      const finalPlaybackRate = (isFreezeOrReverse || tooFastForVideoEl)
        ? 1.0
        : Math.max(0.0625, Math.min(isVideoEl ? 2.0 : 8.0, rawRate));

      // Disable pitch time-stretching on <video> when fast-playing (>1.35x) to avoid WSOLA audio/video lock contention
      const wantPreservePitch = (isVideoEl && rawRate > 1.35)
        ? false
        : (layer && layer.preservePitch !== false);

      return {
        rawRate,
        tooFastForVideoEl,
        finalPlaybackRate,
        wantPreservePitch
      };
    }

    /**
     * Enforce pitch preservation attribute on media elements.
     * @param {HTMLMediaElement} el
     * @param {boolean} preservePitch
     */
    applyPitchPreserve(el, preservePitch) {
      if (!el) return;
      try {
        if (el.preservesPitch !== preservePitch) {
          el.preservesPitch = preservePitch;
          if ('webkitPreservesPitch' in el) el.webkitPreservesPitch = preservePitch;
          if ('mozPreservesPitch' in el) el.mozPreservesPitch = preservePitch;
        }
      } catch (_) {}
    }

    /**
     * Step or pause video element during fast or reversed playback.
     * @param {HTMLMediaElement} el
     * @param {number} targetTime
     */
    stepOrPauseVideoElement(el, targetTime) {
      if (!el) return;
      if (!el.paused) {
        try { el.pause(); } catch (_) {}
      }
      if (el.tagName === 'VIDEO' && !el.seeking && isFinite(targetTime) && el.readyState >= 1) {
        const maxSeek = (el.duration && !isNaN(el.duration) && el.duration > 0)
          ? Math.max(0, el.duration - 0.01)
          : Infinity;
        const clampedTarget = Math.min(Math.max(0, targetTime), maxSeek);
        if (Math.abs((el.currentTime || 0) - clampedTarget) > 0.025) {
          try { el.currentTime = clampedTarget; } catch (_) {}
        }
      }
    }

    /**
     * Enforce NLE timeline-locked playback drift correction.
     * Uses a silent deadzone for steady-state hardware crystal clock playback (zero WSOLA pitch-shifter artifacts),
     * throttled gentle rate steering only for medium drift, and frame-drop lag resync when the main thread stalls.
     * @param {HTMLMediaElement} el
     * @param {number} targetTime
     * @param {number} currentSpeed
     * @param {number} nowMs
     * @param {Function} [onHardSeekAudioCallback]
     * @returns {boolean} Whether a hard seek was initiated
     */
    correctPlaybackDrift(el, targetTime, currentSpeed, nowMs, onHardSeekAudioCallback = null) {
      if (!el || el.seeking || !isFinite(targetTime)) return false;
      const isVid = el.tagName === 'VIDEO';
      const safeSpeed = Math.max(0.0625, Math.min(8.0, currentSpeed || 1.0));
      const curTime = el.currentTime || 0;
      const drift = curTime - targetTime; // positive = audio ran ahead (timeline lagged), negative = audio fell behind
      const absDrift = Math.abs(drift);

      // Allow hardware audio pipeline to settle for 280ms right after play() before enforcing drift corrections
      const sincePlayStartMs = el._playStartPerfMs ? (nowMs - el._playStartPerfMs) : 9999;
      if (sincePlayStartMs >= 0 && sincePlayStartMs < 280 && absDrift < 0.35) {
        if (Math.abs((el.playbackRate || safeSpeed) - safeSpeed) > 0.002) {
          try { el.playbackRate = safeSpeed; } catch (_) {}
        }
        return false;
      }

      // If timeline lagged / dropped frames, audio ran ahead (drift > 0) -> resync at 180ms (or 260ms during stepped slow-mo)
      // so each slow-mo plateau plays smoothly before the next step ("jeda sebelum slowmo selanjutnya").
      const isSlowMoStepped = (typeof window !== 'undefined' && typeof window._nleSteppedAudioRatio === 'number' && window._nleSteppedAudioRatio < 0.95);
      const driftThreshold = isVid
        ? Math.max(0.65, 0.50 * safeSpeed)
        : (isSlowMoStepped
          ? Math.max(0.22, 0.25 * safeSpeed)
          : (drift > 0 ? Math.max(0.30, 0.20 * safeSpeed) : Math.max(0.35, 0.25 * safeSpeed)));
      const seekCooldownMs = isVid ? 1200 : (isSlowMoStepped ? 600 : 500);

      if (absDrift > driftThreshold && (!el._lastHardSeekTime || (nowMs - el._lastHardSeekTime > seekCooldownMs))) {
        try {
          el._lastHardSeekTime = nowMs;
          el._lastRateSteerTime = nowMs;
          if (!isVid && typeof onHardSeekAudioCallback === 'function') {
            onHardSeekAudioCallback(el);
          }
          const maxSeek = (el.duration && !isNaN(el.duration) && el.duration > 0)
            ? Math.max(0, el.duration - 0.01)
            : Infinity;
          el.currentTime = Math.min(Math.max(0, targetTime), maxSeek);
          if (Math.abs((el.playbackRate || safeSpeed) - safeSpeed) > 0.002) {
            el.playbackRate = safeSpeed;
          }
          return true;
        } catch (_) {}
      } else if (isSlowMoStepped) {
        // During stepped slow-mo, the held tier (safeSpeed) is only an estimate of the real timeline speed.
        // Close the loop: trim rate proportionally to drift (audio ahead -> slower, behind -> faster) so the
        // residual mismatch is absorbed smoothly instead of accumulating into a hard-seek stutter.
        if (absDrift > 0.04) {
          if (!el._lastRateSteerTime || (nowMs - el._lastRateSteerTime > 150)) {
            const trim = Math.max(0.80, Math.min(1.20, 1.0 - (drift / Math.max(0.25, safeSpeed)) * 0.9));
            const steeredRate = Math.max(0.0625, Math.min(8.0, safeSpeed * trim));
            if (Math.abs((el.playbackRate || safeSpeed) - steeredRate) > 0.004) {
              try {
                el._lastRateSteerTime = nowMs;
                el.playbackRate = steeredRate;
              } catch (_) {}
            }
          }
        } else if (Math.abs((el.playbackRate || safeSpeed) - safeSpeed) > 0.004) {
          try {
            el._lastRateSteerTime = nowMs;
            el.playbackRate = safeSpeed;
          } catch (_) {}
        }
      } else if (absDrift > (isVid ? 0.055 : 0.11)) {
        // Throttle playbackRate updates to at most once every 320ms and cap steering to gentle ±2%
        // so browser WSOLA time-stretcher never stutters or sounds sped-up.
        if (!el._lastRateSteerTime || (nowMs - el._lastRateSteerTime > 320)) {
          const steerFactor = Math.max(0.98, Math.min(1.02, 1.0 - (drift / Math.max(0.5, safeSpeed)) * 0.25));
          const steeredRate = Math.max(0.0625, Math.min(8.0, safeSpeed * steerFactor));
          if (Math.abs((el.playbackRate || safeSpeed) - steeredRate) > 0.005) {
            try {
              el._lastRateSteerTime = nowMs;
              el.playbackRate = steeredRate;
            } catch (_) {}
          }
        }
      } else if (absDrift < (isVid ? 0.035 : 0.085) && Math.abs((el.playbackRate || safeSpeed) - safeSpeed) > 0.002) {
        // Deadzone: lock strictly to exact target rate (1.0x) so audio runs crystal-clear on hardware clock
        try {
          el._lastRateSteerTime = nowMs;
          el.playbackRate = safeSpeed;
        } catch (_) {}
      }
      return false;
    }

    /**
     * Dynamically adjust adaptive draft resolution budget based on frame render time.
     * @param {number} currentRenderElapsed
     * @param {number} fps
     * @param {Object} adState
     */
    adjustAdaptiveDraftBudget(currentRenderElapsed, fps, adState) {
      if (!adState) return;
      const targetBudgetMs = Math.max(10, Math.min(20, (1000 / Math.max(24, Math.min(60, fps || 60))) * 0.85));
      adState.emaMs = (adState.emaMs || currentRenderElapsed) * 0.6 + currentRenderElapsed * 0.4;
      if (currentRenderElapsed > targetBudgetMs * 2.2) {
        adState.scale = Math.max(0.25, adState.scale * 0.65);
        adState.fastStreak = 0;
      } else if (currentRenderElapsed > targetBudgetMs * 1.4) {
        adState.scale = Math.max(0.28, adState.scale * 0.78);
        adState.fastStreak = 0;
      } else if (currentRenderElapsed > targetBudgetMs) {
        adState.scale = Math.max(0.32, adState.scale * 0.88);
        adState.fastStreak = 0;
      } else if (currentRenderElapsed < targetBudgetMs * 0.42 && adState.emaMs < targetBudgetMs * 0.50) {
        adState.fastStreak = (adState.fastStreak || 0) + 1;
        if (adState.fastStreak >= 8) {
          adState.scale = Math.min(0.50, adState.scale + 0.08);
          adState.fastStreak = 4;
        }
      }
    }

    /**
     * Composition Speed Draft resolution scaling.
     * Computes adaptive scale (0.5x base, 0.38x under heavy effects).
     * @param {Array|number} activeLayersOrElapsed
     * @param {Object|number} [optionsOrFps={}]
     * @param {Object} [adState=null]
     * @returns {number}
     */
    computeAdaptiveDraftScale(activeLayersOrElapsed, optionsOrFps = {}, adState = null) {
      if (typeof activeLayersOrElapsed === 'number') {
        const state = adState || (typeof optionsOrFps === 'object' && optionsOrFps !== null && optionsOrFps.scale !== undefined ? optionsOrFps : null);
        if (state) {
          const fps = typeof optionsOrFps === 'number' ? optionsOrFps : ((optionsOrFps && optionsOrFps.fps) || 60);
          this.adjustAdaptiveDraftBudget(activeLayersOrElapsed, fps, state);
          return state.scale;
        }
        return 1.0;
      }

      const activeLayers = activeLayersOrElapsed;
      const options = optionsOrFps || {};
      const {
        canUseAdaptiveDraft = false,
        isInteractiveMotion = false,
        currentScale = 1.0
      } = options;

      if (!canUseAdaptiveDraft) {
        return 1.0;
      }

      let heavyPassCount = 0;
      const layers = Array.isArray(activeLayers) ? activeLayers : [];
      for (let li = 0; li < layers.length; li++) {
        const al = layers[li];
        if (!al || al.hidden) continue;
        if (al.type === 'adjustment' && Array.isArray(al.effects) && al.effects.some(f => f && !f.disabled)) {
          heavyPassCount += 1.5;
        } else if (Array.isArray(al.effects) && al.effects.length > 0) {
          for (let fi = 0; fi < al.effects.length; fi++) {
            const fx = al.effects[fi];
            if (fx && !fx.disabled) {
              heavyPassCount += (
                fx.type === 'deep-glow' ||
                fx.type === 'shatter' ||
                fx.type === 'particle-engine' ||
                fx.type === 'fluid-fish' ||
                fx.type === 'gaussian-blur'
              ) ? 1.5 : 0.5;
            }
          }
        }
      }

      // Speed Draft enforces 0.5x base resolution immediately (and 0.38x under heavy effects)
      const draftCap = (heavyPassCount >= 2.0 || (isInteractiveMotion && heavyPassCount >= 1.5)) ? 0.38 : 0.50;
      return Math.max(0.25, Math.min(draftCap, currentScale !== undefined ? currentScale : draftCap));
    }
  }

  const engine = new VideoCompEngine();
  window.VideoCompEngine = engine;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = engine;
  }
})(typeof window !== 'undefined' ? window : globalThis);
