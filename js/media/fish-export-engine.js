/**
 * FishExport-Enggine.js
 * FishTools Studio — Offline Frame-by-Frame Video Export Engine
 *
 * Architecture: True deterministic render loop. Time t = i/fps (never wall-clock).
 * No dropped frames regardless of render speed. Each frame gets exact timestamp.
 *
 * Priority chain:
 *   1. WebCodecs + Mp4Muxer   → .mp4 (H.264 on Chrome/Edge/Safari, VP9 on Firefox)
 *   2. FFmpeg.wasm frame seq  → .mp4 (universal CPU fallback)
 *
 * Public API:
 *   window.FishExportEngine.export(options) → Promise<void>
 *   options: { preset, customName, onProgress }
 */

(function () {
  'use strict';

  // ── Canonical Fallback Resolution Map (delegates to window.RES_MAP / window.getProjectDimensions) ──
  const FALLBACK_RES_MAP = {
    '4K':    { '16:9': [3840, 2160], '9:16': [2160, 3840], '1:1': [2160, 2160], '4:3': [2880, 2160], '3:4': [2160, 2880], '21:9': [5120, 2160] },
    '2K':    { '16:9': [2560, 1440], '9:16': [1440, 2560], '1:1': [1440, 1440], '4:3': [1920, 1440], '3:4': [1440, 1920], '21:9': [3440, 1440] },
    '1080p': { '16:9': [1920, 1080], '9:16': [1080, 1920], '1:1': [1080, 1080], '4:3': [1440, 1080], '3:4': [1080, 1440], '21:9': [2560, 1080] },
    '720p':  { '16:9': [1280, 720],  '9:16': [720, 1280],  '1:1': [720, 720],   '4:3': [960, 720],   '3:4': [720, 960],   '21:9': [1680, 720]  },
    '480p':  { '16:9': [854, 480],   '9:16': [480, 854],   '1:1': [480, 480],   '4:3': [640, 480],   '3:4': [480, 640],   '21:9': [1120, 480]  },
    '360p':  { '16:9': [640, 360],   '9:16': [360, 640],   '1:1': [360, 360],   '4:3': [480, 360],   '3:4': [360, 480],   '21:9': [840, 360]   }
  };

  // ── State ──────────────────────────────────────────────────────────────────────
  let isCancelled = false;
  let ffmpegInstance = null;
  let activeFfmpegWorker = null;
  let lastWebCodecsFallbackReason = '';
  let lastAudioMixFailed = false;
  let audioErrorToastShown = false;
  let hevcAlphaExplicitlyFailed = false;

  function showExportToastSafe(msg, duration, level) {
    if (typeof window !== 'undefined' && typeof window.showEditorToast === 'function') {
      window.showEditorToast(msg, duration || 3800, level || 'error');
    } else if (typeof window !== 'undefined' && typeof window.showEffectsRackToast === 'function') {
      window.showEffectsRackToast(msg);
    }
  }

  function showAudioExportErrorToastOnce() {
    if (audioErrorToastShown) return;
    audioErrorToastShown = true;
    showExportToastSafe('Gagal memproses audio saat export: cek format audio layer.', 4000, 'error');
  }

  function resetLayersTransientRenderState(layers) {
    if (!Array.isArray(layers)) return;
    for (var i = 0; i < layers.length; i++) {
      var l = layers[i];
      if (!l) continue;
      l._lastRenderedFrame = null;
      l._renderedExactVideoFrame = false;
      l._interpCache = null;
      if (Array.isArray(l.layers)) {
        resetLayersTransientRenderState(l.layers);
      }
    }
  }

  function terminateActiveFfmpegWorker() {
    if (activeFfmpegWorker) {
      try { activeFfmpegWorker.terminate(); } catch (_) {}
      activeFfmpegWorker = null;
    }
  }

  function createFfmpegWorkerSession(onRatio) {
    if (typeof Worker === 'undefined' || (window.OFTSNative && window.OFTSNative.ffmpeg)) {
      return null;
    }
    var baseHref = (typeof document !== 'undefined' && document.baseURI) ? document.baseURI : window.location.href;
    var verSuffix = (typeof window !== 'undefined' && window.OFT_VERSION) ? ('?v=' + encodeURIComponent(window.OFT_VERSION)) : '';
    var workerUrl = new URL('js/media/ffmpeg-export-worker.js' + verSuffix, baseHref).href;
    var coreUrl   = new URL('vendor/ffmpeg/ffmpeg-core.js', baseHref).href;
    var wasmUrl   = new URL('vendor/ffmpeg/ffmpeg-core.wasm', baseHref).href;

    var worker = new Worker(workerUrl);
    activeFfmpegWorker = worker;
    var nextId = 1;
    var pending = new Map();

    function rejectAll(reason) {
      pending.forEach(function (entry) {
        try { entry.reject(new Error(reason)); } catch (_) {}
      });
      pending.clear();
    }

    worker.onmessage = function (ev) {
      var msg = ev.data || {};
      if (msg.type === 'progress') {
        if (typeof onRatio === 'function' && typeof msg.ratio === 'number') {
          onRatio(msg.ratio);
        }
        return;
      }
      var entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      if (msg.type === 'error') {
        entry.reject(new Error(msg.message || 'FFmpeg worker error'));
      } else if (msg.type === 'done') {
        entry.resolve(msg.buffer);
      } else {
        entry.resolve(true);
      }
    };

    worker.onerror = function (err) {
      rejectAll(err && err.message ? err.message : 'FFmpeg worker crashed');
    };

    function sendCmd(payload, transfer) {
      return new Promise(function (resolve, reject) {
        if (isCancelled || activeFfmpegWorker !== worker) {
          reject(new Error('Cancelled'));
          return;
        }
        var id = nextId++;
        payload.id = id;
        pending.set(id, { resolve: resolve, reject: reject });
        if (transfer && transfer.length > 0) {
          worker.postMessage(payload, transfer);
        } else {
          worker.postMessage(payload);
        }
      });
    }

    return {
      init: function () {
        return sendCmd({ cmd: 'init', coreUrl: coreUrl, wasmUrl: wasmUrl });
      },
      writeFile: function (name, bytes) {
        var u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
        var buf = (u8.byteOffset === 0 && u8.byteLength === u8.buffer.byteLength)
          ? u8.buffer
          : u8.slice().buffer;
        return sendCmd({ cmd: 'write', name: name, buffer: buf }, [buf]);
      },
      run: function (args, outName, totalFrames) {
        return sendCmd({ cmd: 'run', args: args, outName: outName, totalFrames: totalFrames });
      },
      terminate: function () {
        rejectAll('Terminated');
        if (activeFfmpegWorker === worker) activeFfmpegWorker = null;
        try { worker.terminate(); } catch (_) {}
      }
    };
  }

  // ── High-Visibility Full Logger ───────────────────────────────────────────────
  function logExport(stage, msg, data) {
    var ts = (performance.now() / 1000).toFixed(2) + 's';
    var prefix = '%c[FishExport:' + stage + ' @ ' + ts + '] ' + msg;
    if (data !== undefined) {
      console.log(prefix, 'color:#22c55e;font-weight:bold;', data);
    } else {
      console.log(prefix, 'color:#22c55e;font-weight:bold;');
    }
  }

  function logExportInfo(stage, msg, data) {
    var ts = (performance.now() / 1000).toFixed(2) + 's';
    var prefix = '%c[FishExport:' + stage + ' @ ' + ts + '] ' + msg;
    if (data !== undefined) {
      console.info(prefix, 'color:#38bdf8;font-weight:bold;', data);
    } else {
      console.info(prefix, 'color:#38bdf8;font-weight:bold;');
    }
  }

  function logExportWarn(stage, msg, data) {
    var ts = (performance.now() / 1000).toFixed(2) + 's';
    var prefix = '%c[FishExport:' + stage + ' @ ' + ts + '] ⚠️ ' + msg;
    if (data !== undefined) {
      console.warn(prefix, 'color:#f59e0b;font-weight:bold;', data);
    } else {
      console.warn(prefix, 'color:#f59e0b;font-weight:bold;');
    }
  }

  function logExportError(stage, msg, data) {
    var ts = (performance.now() / 1000).toFixed(2) + 's';
    var prefix = '%c[FishExport:' + stage + ' @ ' + ts + '] ❌ ' + msg;
    if (data !== undefined) {
      console.error(prefix, 'color:#ef4444;font-weight:bold;', data);
    } else {
      console.error(prefix, 'color:#ef4444;font-weight:bold;');
    }
  }

  // ── Progress UI Helpers ────────────────────────────────────────────────────────
  function updateProgressPreview(sourceCanvas) {
    try {
      if (typeof window.drawExportProgressPreview === 'function') {
        window.drawExportProgressPreview(sourceCanvas);
        return;
      }
      var previewCanvas = document.getElementById('export-progress-preview-canvas');
      if (!previewCanvas) return;
      var src = sourceCanvas || document.getElementById('editor-active-canvas');
      if (!src || !src.width || !src.height) return;
      var maxDim = 420;
      var ratio = src.width / src.height;
      var tw = maxDim;
      var th = Math.max(1, Math.round(maxDim / ratio));
      if (src.height > src.width) {
        th = maxDim;
        tw = Math.max(1, Math.round(maxDim * ratio));
      }
      if (previewCanvas.width !== tw || previewCanvas.height !== th) {
        previewCanvas.width = tw;
        previewCanvas.height = th;
      }
      var ctx = previewCanvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, tw, th);
        ctx.drawImage(src, 0, 0, tw, th);
      }
    } catch (_) {}
  }

  function showProgress(title, pct, stage, note) {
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

    if (window.PreviewCacheManager && typeof window.PreviewCacheManager.stopIdleWorker === 'function') {
      window.PreviewCacheManager.stopIdleWorker();
    }
    isCancelled = false;
    var overlay = document.getElementById('editor-export-progress-overlay');
    var titleEl = document.getElementById('export-progress-title');
    var fillEl  = document.getElementById('export-progress-fill');
    var pctEl   = document.getElementById('export-progress-percent');
    var stageEl = document.getElementById('export-progress-stage');
    var noteEl  = document.getElementById('export-progress-note');
    if (titleEl)  titleEl.textContent  = title || 'Exporting video';
    if (fillEl)   fillEl.style.width   = Math.min(100, Math.max(0, pct || 0)) + '%';
    if (pctEl)    pctEl.textContent    = Math.round(pct || 0) + '%';
    if (stageEl)  stageEl.textContent  = stage || '';
    if (noteEl) {
      noteEl.textContent = note || '';
      noteEl.classList.toggle('is-visible', Boolean(note));
    }
    if (typeof window.updateExportPreviewAndSpecs === 'function') {
      try { window.updateExportPreviewAndSpecs(); } catch (_) {}
    }
    updateProgressPreview(null);
    if (overlay)  overlay.style.display = 'flex';
  }

  function updateProgress(pct, stage, onProgress) {
    var clamped = Math.min(100, Math.max(0, pct));
    var fillEl  = document.getElementById('export-progress-fill');
    var pctEl   = document.getElementById('export-progress-percent');
    var stageEl = document.getElementById('export-progress-stage');
    if (fillEl)  fillEl.style.width  = clamped + '%';
    if (pctEl)   pctEl.textContent   = Math.round(clamped) + '%';
    if (stage && stageEl) stageEl.textContent = stage;
    if (typeof onProgress === 'function') onProgress(clamped, stage);
  }

  function hideProgress() {
    window.isExporting = false;
    isCancelled = false;
    if (typeof document !== 'undefined') document.body.classList.remove('is-exporting');
    if (typeof window.updatePlayButtonUI === 'function') {
      try { window.updatePlayButtonUI(); } catch (_) {}
    }
    var overlay = document.getElementById('editor-export-progress-overlay');
    var noteEl  = document.getElementById('export-progress-note');
    if (noteEl) {
      noteEl.textContent = '';
      noteEl.classList.remove('is-visible');
    }
    if (overlay) overlay.style.display = 'none';
  }

  function cleanupExportResources() {
    isCancelled = true;
    window.isExporting = false;
    if (typeof document !== 'undefined') document.body.classList.remove('is-exporting');
    if (typeof window.updatePlayButtonUI === 'function') {
      try { window.updatePlayButtonUI(); } catch (_) {}
    }
    try {
      var psCleanup = (typeof window !== 'undefined' && window.currentProjectState) ? window.currentProjectState : null;
      if (psCleanup && Array.isArray(psCleanup.layers)) {
        resetLayersTransientRenderState(psCleanup.layers);
      }
      var allExportCanvases = document.querySelectorAll('canvas[style*="left:-99999px"], canvas.export-temp-canvas');
      allExportCanvases.forEach(function(c) {
        if (c && c.parentNode) c.parentNode.removeChild(c);
      });
    } catch (_) {}
    if (ffmpegInstance && typeof ffmpegInstance.FS === 'function') {
      var tempFiles = ['v_temp.mp4', 'a_temp.wav', 'out_merged.mp4', 'output.mp4', 'audio.wav', 'rec_in.webm', 'rec_out.mp4'];
      tempFiles.forEach(function(f) {
        try { ffmpegInstance.FS('unlink', f); } catch (_) {}
      });
    }
  }

  // Hook cancel button (guarded to avoid duplicate firing when editor-export.js also binds)
  function bindCancelBtnOnce() {
    if (typeof document === 'undefined') return;
    var btn = document.getElementById('btn-export-cancel');
    if (btn && !btn._fishCancelBound) {
      btn._fishCancelBound = true;
      btn.addEventListener('click', function() {
        if (typeof window._cancelEditorExport === 'function') {
          window._cancelEditorExport();
        } else if (window.FishExportEngine && typeof window.FishExportEngine.cancel === 'function') {
          window.FishExportEngine.cancel();
        }
      });
    }
  }
  bindCancelBtnOnce();
  if (typeof document !== 'undefined' && document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindCancelBtnOnce);
  }

  // ── Project Dimensions ─────────────────────────────────────────────────────────
  function getProjectDims() {
    var ps  = window.currentProjectState || {};
    var res = ps.resolution || '1080p';
    var ar  = ps.aspectRatio || '16:9';
    var dim;
    if (typeof window.getProjectDimensions === 'function') {
      dim = window.getProjectDimensions(res, ar);
    } else {
      if (ar === 'Custom' || (typeof res === 'string' && res.includes('x'))) {
        var parts = String(res).split('x');
        if (parts.length === 2) {
          var pw = parseInt(parts[0], 10);
          var ph = parseInt(parts[1], 10);
          if (!isNaN(pw) && !isNaN(ph)) dim = [pw, ph];
        }
      }
      if (!dim) {
        var activeMap = (typeof window !== 'undefined' && (window.RES_MAP || window.resMap)) || FALLBACK_RES_MAP;
        dim = (activeMap[res] && activeMap[res][ar]) || [1920, 1080];
      }
    }
    var w = dim[0] - (dim[0] % 2);
    var h = dim[1] - (dim[1] % 2);
    return { w: w, h: h };
  }

  // -- FFmpeg Lazy Loader -----------------------------------------------------
  async function getFFmpeg() {
    if (window.OFTSNative && window.OFTSNative.ffmpeg) {
      return window.OFTSNative.ffmpeg;
    }
    if (ffmpegInstance && ffmpegInstance.isLoaded()) return ffmpegInstance;
    if (!window.FFmpeg || typeof window.FFmpeg.createFFmpeg !== 'function') {
      if (typeof window.ensureFFmpegScript === 'function') {
        await window.ensureFFmpegScript();
      } else {
        await new Promise(function(resolve, reject) {
          var s = document.createElement('script');
          s.src = new URL('vendor/ffmpeg/ffmpeg.min.js', document.baseURI || window.location.href).href;
          s.onload = function() {
            if (window.FFmpeg && typeof window.FFmpeg.createFFmpeg === 'function') resolve();
            else reject(new Error('[FishExport] FFmpeg script did not register window.FFmpeg'));
          };
          s.onerror = function() { reject(new Error('[FishExport] Failed to load vendor/ffmpeg/ffmpeg.min.js')); };
          document.head.appendChild(s);
        });
      }
    }
    try { delete window.createFFmpegCore; } catch (_) {}
    var createFFmpeg = window.FFmpeg.createFFmpeg;
    var coreUrl = new URL('vendor/ffmpeg/ffmpeg-core.js', document.baseURI || window.location.href).href;
    ffmpegInstance = createFFmpeg({ mainName: 'main', corePath: coreUrl, log: false });
    await ffmpegInstance.load();
    return ffmpegInstance;
  }

  // ── Video Stream Helpers ─────────────────────────────────────────────────────
  async function ensureVideosCached(onProgress) {
    if (window.VideoStreamManager && typeof window.VideoStreamManager.ensureLayersLoaded === 'function') {
      var ps = window.currentProjectState || {};
      return await window.VideoStreamManager.ensureLayersLoaded(
        ps.layers || [],
        function() { return isCancelled; }
      );
    }
    return true;
  }

  function seekHtmlVideoToTime(vidEl, targetSec) {
    if (!vidEl || vidEl.tagName !== 'VIDEO' || vidEl.readyState < 1) return Promise.resolve();
    var maxT = (vidEl.duration && isFinite(vidEl.duration) && vidEl.duration > 0) ? Math.max(0, vidEl.duration - 0.01) : targetSec;
    var clamped = Math.max(0, Math.min(maxT, targetSec));
    if (!vidEl.seeking && vidEl.readyState >= 2 && Math.abs((vidEl.currentTime || 0) - clamped) <= 0.008) {
      return Promise.resolve();
    }
    return new Promise(function(resolve) {
      var settled = false;
      var finish = function() {
        if (settled) return;
        settled = true;
        vidEl.removeEventListener('seeked', finish);
        vidEl.removeEventListener('canplay', finish);
        vidEl.removeEventListener('error', finish);
        resolve();
      };
      vidEl.addEventListener('seeked', finish, { once: true });
      vidEl.addEventListener('error', finish, { once: true });
      try { vidEl.currentTime = clamped; } catch (_) { finish(); return; }
      setTimeout(finish, 1200);
    });
  }

  async function prepareFrameAtTime(t, layersToPrepare, pps) {
    var vsm = window.VideoStreamManager;
    var ps = window.currentProjectState || {};
    var allLayers = Array.isArray(layersToPrepare) ? layersToPrepare : (ps.layers || []);
    var fetches = [];
    for (var i = 0; i < allLayers.length; i++) {
      var vl = allLayers[i];
      if (!vl || vl.hidden) continue;
      if (vl.type !== 'video' && vl.type !== 'precomp') continue;
      var start = vl.startSec !== undefined ? vl.startSec : ((vl.startPx || 0) / pps);
      var dur   = vl.durationSec !== undefined ? vl.durationSec : ((vl.widthPx || 400) / pps);
      if (t < start || t >= start + dur) continue;

      var clip = 0;
      if (window.VideoCompEngine && typeof window.VideoCompEngine.computeLayerClipTime === 'function') {
        clip = window.VideoCompEngine.computeLayerClipTime(vl, t, pps);
      } else {
        var eff   = (typeof window.getLayerEffectivePropsAtTime === 'function') ? window.getLayerEffectivePropsAtTime(vl, t) : vl;
        var speed = (eff && eff.speed !== undefined) ? eff.speed : (vl.speed !== undefined && vl.speed !== 0 ? vl.speed : 1);
        if (vl.speedMode === 'time_remap') {
          clip = Math.max(0, eff && eff.timeRemap !== undefined ? eff.timeRemap : ((t - start) * speed));
        } else if (typeof window.getLayerIntegratedSpeedTime === 'function') {
          clip = window.getLayerIntegratedSpeedTime(vl, t);
        } else if (speed < 0) {
          clip = Math.max(0, (vl.sourceOffsetSec || 0) + Math.max(0, (dur - Math.max(0, t - start)) * Math.abs(speed)));
        } else {
          clip = Math.max(0, (vl.sourceOffsetSec || 0) + (t - start) * speed);
        }
      }
      vl._lastExportClipTime = clip;

      if (vl.type === 'video') {
        var handledByVsm = false;
        var isNonMp4 = (typeof window.isNonMp4FallbackContainer === 'function')
          ? window.isNonMp4FallbackContainer(vl)
          : false;
        if (vsm && vsm.isSupported && !isNonMp4) {
          var key = vsm.getSourceKey(vl);
          if (key && vsm.hasStream(key) && !vsm.isFailed(key)) {
            handledByVsm = true;
            var wantsInterp = (vl.speedInterpolation === 'blend' || vl.speedInterpolation === 'optical_flow');
            var syncRes = vsm.getFrameSync(key, clip, { isExport: true, interpolate: wantsInterp });
            if (wantsInterp) {
              if (!syncRes.exact || !syncRes.hasPair) {
                if (typeof vsm.getFramePairAsync === 'function') {
                  fetches.push(vsm.getFramePairAsync(key, clip, { isExport: true }));
                } else {
                  fetches.push(vsm.getFrameAsync(key, clip, { isExport: true }));
                }
              }
            } else if (!syncRes.exact) {
              fetches.push(vsm.getFrameAsync(key, clip, { isExport: true }));
            }
          }
        }
        // Cross-device fallback: seek native <video> element when WebCodecs stream is unavailable (WebM, MKV, fMP4, unsupported codec)
        if (!handledByVsm && typeof window.getOrLoadLayerMedia === 'function') {
          var mediaObj = window.getOrLoadLayerMedia(vl);
          var fbVid = (mediaObj && mediaObj.videoEl)
            || (mediaObj && mediaObj.el && mediaObj.el.tagName === 'VIDEO' ? mediaObj.el : null)
            || (typeof window.ensureFallbackVideoElement === 'function' ? window.ensureFallbackVideoElement(vl, mediaObj) : null);
          if (fbVid && fbVid.tagName === 'VIDEO') {
            fetches.push((async function(vidNode, targetClip) {
              if (vidNode.readyState < 1) {
                await new Promise(function(resolve) {
                  var done = function() {
                    vidNode.removeEventListener('loadedmetadata', done);
                    vidNode.removeEventListener('error', done);
                    resolve();
                  };
                  vidNode.addEventListener('loadedmetadata', done, { once: true });
                  vidNode.addEventListener('error', done, { once: true });
                  setTimeout(done, 1500);
                });
              }
              await seekHtmlVideoToTime(vidNode, targetClip);
            })(fbVid, clip));
          }
        }
        // Ensure spilled AI background-removal cutout frame is hydrated from IndexedDB into VRAM before rendering
        if (window.FishBgRemovalEngine &&
            typeof window.FishBgRemovalEngine.isLayerMattingActive === 'function' &&
            typeof window.FishBgRemovalEngine.ensureVideoCutoutFrameReady === 'function' &&
            window.FishBgRemovalEngine.isLayerMattingActive(vl) &&
            !vl._bgRemovalError) {
          var bgKey = vl.mediaId || vl.dataUrl || vl.id;
          var bgFps = (ps && ps.fps) || 60;
          var bgFrameIdx = Math.round(clip * bgFps);
          if (!window.FishBgRemovalEngine.getVideoCutoutFrame(bgKey, bgFrameIdx)) {
            fetches.push(window.FishBgRemovalEngine.ensureVideoCutoutFrameReady(bgKey, bgFrameIdx));
          }
        }
      }
      if (vl.type === 'precomp' && Array.isArray(vl.layers)) {
        var precompWantsInterp = (vl.speedInterpolation === 'blend' || vl.speedInterpolation === 'optical_flow');
        if (precompWantsInterp) {
          var precompFps = (vl.fps && vl.fps > 0)
            ? vl.fps
            : ((typeof window.getProjectFps === 'function') ? window.getProjectFps() : 60);
          var pf0 = Math.floor(Math.max(0, clip) * precompFps);
          var pAlpha = (Math.max(0, clip) * precompFps) - pf0;
          if (pAlpha > 0.015 && pAlpha < 0.985) {
            fetches.push(prepareFrameAtTime(pf0 / precompFps, vl.layers, pps));
            fetches.push(prepareFrameAtTime((pf0 + 1) / precompFps, vl.layers, pps));
          } else {
            fetches.push(prepareFrameAtTime(clip, vl.layers, pps));
          }
        } else {
          fetches.push(prepareFrameAtTime(clip, vl.layers, pps));
        }
      }
    }
    if (fetches.length) {
      await Promise.race([
        Promise.all(fetches),
        new Promise(function(resolve) { setTimeout(resolve, 3500); })
      ]);
    }
  }

  // ── Standalone Pure PCM 16-Bit WAV Encoder ───────────────────────────────────
  function audioBufferToWav(buffer) {
    if (!buffer) return null;
    var numChannels = buffer.numberOfChannels;
    var sampleRate = buffer.sampleRate;
    var format = 1; // PCM
    var bitDepth = 16;
    var bytesPerSample = bitDepth / 8;
    var blockAlign = numChannels * bytesPerSample;
    var length = buffer.length;
    var dataSize = length * blockAlign;
    var headerSize = 44;
    var totalSize = headerSize + dataSize;
    var arrayBuffer = new ArrayBuffer(totalSize);
    var view = new DataView(arrayBuffer);

    function writeString(offset, string) {
      for (var i = 0; i < string.length; i++) {
        view.setUint8(offset + i, string.charCodeAt(i));
      }
    }

    writeString(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    writeString(8, 'WAVE');
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, format, true);
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, bitDepth, true);
    writeString(36, 'data');
    view.setUint32(40, dataSize, true);

    var channels = [];
    for (var c = 0; c < numChannels; c++) {
      channels.push(buffer.getChannelData(c));
    }

    var offset = 44;
    for (var i = 0; i < length; i++) {
      for (var ch = 0; ch < numChannels; ch++) {
        var sample = channels[ch][i];
        sample = Math.max(-1, Math.min(1, sample));
        view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7FFF, true);
        offset += 2;
      }
    }

    return new Blob([arrayBuffer], { type: 'audio/wav' });
  }

  // ── Flatten Playable Audio Layers (Traverses precomps & preserves reverse/time_remap/speed curves) ──
  function flattenPlayableAudioLayers(layers, parentOffsetSec, parentSpeed, parentMuted, parentGain, pixelsPerSecond, parentLayer) {
    parentOffsetSec = parentOffsetSec || 0;
    parentSpeed = (parentSpeed !== undefined && parentSpeed !== 0) ? parentSpeed : 1.0;
    parentGain = parentGain !== undefined ? parentGain : 1.0;
    pixelsPerSecond = pixelsPerSecond || 80;
    var absParentSpeed = Math.abs(parentSpeed) || 1.0;
    var result = [];
    (layers || []).forEach(function(layer) {
      if (!layer || layer.hidden) return;
      var isMuted = parentMuted || !!layer.isMuted || !!layer.muted || !!layer.freezeFrame;
      var rawSpeed = (layer.speed !== undefined && layer.speed !== 0) ? Number(layer.speed) : 1.0;
      var absLayerSpeed = Math.abs(rawSpeed) || 1.0;
      var signedEffectiveSpeed = parentSpeed * rawSpeed;
      var layerVol = (layer.volume !== undefined ? Number(layer.volume) : 1.0);
      var effectiveGain = parentGain * (isFinite(layerVol) ? layerVol : 1.0);
      var lStart = layer.startSec !== undefined ? layer.startSec : ((layer.startPx || 0) / pixelsPerSecond);
      var lDur = layer.durationSec !== undefined ? layer.durationSec : ((layer.widthPx || 400) / pixelsPerSecond);

      if (layer.type === 'video' || layer.type === 'audio') {
        if (!isMuted) {
          var rStart = parentOffsetSec + (lStart / absParentSpeed);
          var rDur = lDur / absParentSpeed;
          result.push({
            layer: layer,
            parentLayer: parentLayer || null,
            rootStartSec: rStart,
            rootDurSec: rDur,
            rootEndSec: rStart + rDur,
            rawRootStartSec: rStart,
            rawRootDurSec: rDur,
            sourceOffsetSec: layer.sourceOffsetSec || 0,
            rawSourceOffsetSec: layer.sourceOffsetSec || 0,
            effectiveSpeed: Math.abs(signedEffectiveSpeed) || 1.0,
            signedSpeed: signedEffectiveSpeed,
            isReverse: signedEffectiveSpeed < 0,
            effectiveGain: effectiveGain,
            parentGain: parentGain,
            parentOffsetSec: parentOffsetSec,
            parentSpeed: parentSpeed
          });
        }
      } else if (layer.type === 'precomp' && Array.isArray(layer.layers)) {
        var precompRootStart = parentOffsetSec + ((lStart - (layer.sourceOffsetSec || 0)) / absParentSpeed);
        var nested = flattenPlayableAudioLayers(layer.layers, precompRootStart, signedEffectiveSpeed, isMuted, effectiveGain, pixelsPerSecond, layer);
        for (var ni = 0; ni < nested.length; ni++) result.push(nested[ni]);
      }
    });
    return result;
  }

  // ── Locate Media Blob for a Layer ──────────────────────────────────────────
  async function getLayerBlob(layer) {
    if (!layer) return null;
    // 1. Try layer.dataUrl, layer.audioUrl, layer.mediaUrl, layer.url, layer.src
    var directUrl = layer.dataUrl || layer.audioUrl || layer.mediaUrl || layer.url || layer.src;
    if (directUrl && typeof directUrl === 'string' && !directUrl.startsWith('data:image')) {
      try {
        var r = await fetch(directUrl);
        if (r.ok) return await r.blob();
      } catch (_) {}
    }
    // 2. Try window._activeMediaMap or window.importedMediaMap
    var mediaId = layer.mediaId || layer.id;
    if (mediaId) {
      if (window._activeMediaMap && window._activeMediaMap.has(mediaId)) {
        var mItem = window._activeMediaMap.get(mediaId);
        if (mItem) {
          if (mItem.blob) return mItem.blob;
          if (mItem.buffer) return new Blob([mItem.buffer], { type: mItem.mimeType || 'video/mp4' });
          if (mItem.dataUrl) {
            try {
              var r2 = await fetch(mItem.dataUrl);
              if (r2.ok) return await r2.blob();
            } catch (_) {}
          }
        }
      }
      if (window.importedMediaMap && window.importedMediaMap.has(mediaId)) {
        var impItem = window.importedMediaMap.get(mediaId);
        if (impItem) {
          if (impItem.blob) return impItem.blob;
          if (impItem.buffer) return new Blob([impItem.buffer], { type: impItem.mimeType || 'video/mp4' });
          if (impItem.dataUrl) {
            try {
              var r3 = await fetch(impItem.dataUrl);
              if (r3.ok) return await r3.blob();
            } catch (_) {}
          }
        }
      }
      if (window.FishDatabase && typeof window.FishDatabase.getMedia === 'function') {
        try {
          var dbItem = await window.FishDatabase.getMedia(mediaId);
          if (dbItem) {
            if (dbItem.blob) return dbItem.blob;
            if (dbItem.buffer) return new Blob([dbItem.buffer], { type: dbItem.mimeType || 'video/mp4' });
            if (dbItem.dataUrl) {
              var r4 = await fetch(dbItem.dataUrl);
              if (r4.ok) return await r4.blob();
            }
          }
        } catch (_) {}
      }
    }
    // Match by layer.name in _activeMediaMap if not found by ID
    if (window._activeMediaMap && layer.name) {
      for (var mapItem of window._activeMediaMap.values()) {
        if (mapItem && mapItem.name === layer.name) {
          if (mapItem.blob) return mapItem.blob;
          if (mapItem.buffer) return new Blob([mapItem.buffer], { type: mapItem.mimeType || 'video/mp4' });
          if (mapItem.dataUrl) {
            try {
              var rM = await fetch(mapItem.dataUrl);
              if (rM.ok) return await rM.blob();
            } catch (_) {}
          }
        }
      }
    }
    // 3. Try DOM media element in layerMediaCache
    if (window.layerMediaCache) {
      try {
        var cached = window.layerMediaCache.get(layer.id) || (layer.mediaId && window.layerMediaCache.get(layer.mediaId));
        if (cached && cached.el && cached.el.src) {
          var rC = await fetch(cached.el.src);
          if (rC.ok) return await rC.blob();
        }
      } catch (_) {}
    }
    if (window.getOrLoadLayerMedia) {
      try {
        var med = window.getOrLoadLayerMedia(layer);
        if (med && med.el && med.el.src) {
          var r5 = await fetch(med.el.src);
          if (r5.ok) return await r5.blob();
        }
      } catch (_) {}
    }
    return null;
  }

  // -- Fast ISOBMFF Audio Track Probe (distinguishes silent B-roll video from broken audio decode) --
  async function probeContainerHasAudio(blob) {
    if (!blob || blob.size < 16) return 'unknown';
    try {
      var offset = 0;
      var total = blob.size;
      var sawIsobmff = false;
      var guard = 0;
      while (offset + 8 <= total && guard++ < 64) {
        var hdrBuf = await blob.slice(offset, Math.min(total, offset + 16)).arrayBuffer();
        if (hdrBuf.byteLength < 8) break;
        var dv = new DataView(hdrBuf);
        var sz = dv.getUint32(0);
        var tp = String.fromCharCode(dv.getUint8(4), dv.getUint8(5), dv.getUint8(6), dv.getUint8(7));
        var boxSz = sz === 1 ? (hdrBuf.byteLength >= 16 ? Number(dv.getBigUint64(8)) : 0) : (sz === 0 ? total - offset : sz);
        var hdrSz = sz === 1 ? 16 : 8;
        if (tp === 'ftyp' || tp === 'moov' || tp === 'mdat' || tp === 'wide' || tp === 'free') {
          sawIsobmff = true;
        } else if (offset === 0) {
          return 'unknown';
        }
        if (tp === 'moov' && boxSz > hdrSz && boxSz <= 32 * 1024 * 1024) {
          var moovBuf = await blob.slice(offset + hdrSz, Math.min(total, offset + boxSz)).arrayBuffer();
          var mv = new DataView(moovBuf);
          var mEnd = moovBuf.byteLength;
          var mp = 0;
          while (mp + 8 <= mEnd) {
            var tSz = mv.getUint32(mp);
            var tTp = String.fromCharCode(mv.getUint8(mp + 4), mv.getUint8(mp + 5), mv.getUint8(mp + 6), mv.getUint8(mp + 7));
            var tBoxSz = tSz === 1 ? (mp + 16 <= mEnd ? Number(mv.getBigUint64(mp + 8)) : 0) : tSz;
            var tHdrSz = tSz === 1 ? 16 : 8;
            if (tBoxSz <= 0) break;
            if (tTp === 'trak') {
              var trkEnd = Math.min(mEnd, mp + tBoxSz);
              var tp2 = mp + tHdrSz;
              while (tp2 + 8 <= trkEnd) {
                var subSz = mv.getUint32(tp2);
                var subTp = String.fromCharCode(mv.getUint8(tp2 + 4), mv.getUint8(tp2 + 5), mv.getUint8(tp2 + 6), mv.getUint8(tp2 + 7));
                var subBoxSz = subSz === 1 ? (tp2 + 16 <= trkEnd ? Number(mv.getBigUint64(tp2 + 8)) : 0) : subSz;
                var subHdrSz = subSz === 1 ? 16 : 8;
                if (subBoxSz <= 0) break;
                if (subTp === 'mdia') {
                  var mdEnd = Math.min(trkEnd, tp2 + subBoxSz);
                  var mp3 = tp2 + subHdrSz;
                  while (mp3 + 8 <= mdEnd) {
                    var hSz = mv.getUint32(mp3);
                    var hTp = String.fromCharCode(mv.getUint8(mp3 + 4), mv.getUint8(mp3 + 5), mv.getUint8(mp3 + 6), mv.getUint8(mp3 + 7));
                    var hBoxSz = hSz === 1 ? (mp3 + 16 <= mdEnd ? Number(mv.getBigUint64(mp3 + 8)) : 0) : hSz;
                    var hHdrSz = hSz === 1 ? 16 : 8;
                    if (hBoxSz <= 0) break;
                    if (hTp === 'hdlr' && mp3 + hHdrSz + 12 <= mdEnd) {
                      var hdlrKind = String.fromCharCode(
                        mv.getUint8(mp3 + hHdrSz + 8),
                        mv.getUint8(mp3 + hHdrSz + 9),
                        mv.getUint8(mp3 + hHdrSz + 10),
                        mv.getUint8(mp3 + hHdrSz + 11)
                      );
                      if (hdlrKind === 'soun') return 'has_audio';
                    }
                    mp3 += hBoxSz;
                  }
                }
                tp2 += subBoxSz;
              }
            }
            mp += tBoxSz;
          }
          return 'no_audio';
        }
        if (boxSz <= 0) break;
        offset += boxSz;
      }
      return sawIsobmff ? 'unknown' : 'unknown';
    } catch (_) {
      return 'unknown';
    }
  }

  // ── Robust Layer Audio Decoder (Reuses FishAudioScheduler & session cache; zero layer leaks) ──
  async function decodeLayerAudio(layer, sessionCache) {
    if (!layer) return null;
    var cacheKey = String(layer.mediaId || layer.dataUrl || layer.id || '');
    if (sessionCache && cacheKey && sessionCache.has(cacheKey)) {
      return sessionCache.get(cacheKey);
    }

    // 0. Reuse already-decoded PCM AudioBuffer from FishAudioScheduler if resident
    if (window.FishAudioScheduler && typeof window.FishAudioScheduler.getCachedBuffer === 'function') {
      var schedBuf = window.FishAudioScheduler.getCachedBuffer(layer);
      if (schedBuf && schedBuf.numberOfChannels > 0) {
        if (sessionCache && cacheKey) sessionCache.set(cacheKey, schedBuf);
        return schedBuf;
      }
    }

    var blob = await getLayerBlob(layer);
    if (!blob) {
      logExportWarn('Audio', 'Could not locate media blob for layer: ' + (layer.name || layer.id));
      return null;
    }

    var storeAndReturn = function(buf) {
      if (buf && sessionCache && cacheKey) sessionCache.set(cacheKey, buf);
      return buf;
    };

    // 1. Try window.decodeAudioFromBlob
    if (typeof window.decodeAudioFromBlob === 'function') {
      try {
        var b = await window.decodeAudioFromBlob(blob);
        if (b && b.numberOfChannels > 0) {
          return storeAndReturn(b);
        }
      } catch (e) {
        logExportWarn('Audio', 'decodeAudioFromBlob attempt failed:', e);
      }
    }

    // 2. Standard AudioContext.decodeAudioData
    var AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      try {
        var actx = new AudioCtx();
        try {
          var ab = await blob.arrayBuffer();
          var b2 = await actx.decodeAudioData(ab.slice(0));
          if (b2 && b2.numberOfChannels > 0) {
            return storeAndReturn(b2);
          }
        } finally {
          try { actx.close(); } catch (_) {}
        }
      } catch (_) {}

      // Safari audio/mp4 container recast
      try {
        var actx2 = new AudioCtx();
        try {
          var ab2 = await blob.arrayBuffer();
          var recastBlob = new Blob([ab2], { type: 'audio/mp4' });
          var b3 = await actx2.decodeAudioData(await recastBlob.arrayBuffer());
          if (b3 && b3.numberOfChannels > 0) {
            return storeAndReturn(b3);
          }
        } finally {
          try { actx2.close(); } catch (_) {}
        }
      } catch (_) {}
    }

    // 3. Try FFmpeg extraction fallback
    if ((window.OFTSNative && window.OFTSNative.ffmpeg) || typeof window.FFmpeg !== 'undefined' || typeof window.ensureFFmpegScript === 'function' || !!document.querySelector('script[src*="ffmpeg"]')) {
      var inName = 'ain_' + Date.now() + '.mp4';
      var outName = 'aout_' + Date.now() + '.wav';
      var ffmpeg = null;
      var actx3 = null;
      try {
        ffmpeg = await getFFmpeg();
        await ffmpeg.FS('writeFile', inName, new Uint8Array(await blob.arrayBuffer()));
        await ffmpeg.run('-v', 'error', '-i', inName, '-vn', '-c:a', 'pcm_s16le', '-ar', '44100', '-ac', '2', outName);
        var wavBytes = await ffmpeg.FS('readFile', outName);
        actx3 = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 44100 });
        var b4 = await actx3.decodeAudioData(wavBytes.buffer);
        if (b4 && b4.numberOfChannels > 0) {
          return storeAndReturn(b4);
        }
      } catch (_) {
      } finally {
        if (actx3) { try { actx3.close(); } catch (_) {} }
        if (ffmpeg && typeof ffmpeg.FS === 'function') {
          try { await ffmpeg.FS('unlink', inName); } catch (_) {}
          try { await ffmpeg.FS('unlink', outName); } catch (_) {}
        }
      }
    }

    return null;
  }

  // ── Offline Audio Effects Chain Builder ─────────────────────────────────────
  function createOfflineAudioEffectsChain(ctx, audioEffects) {
    if (window.FishAudioEngine && typeof window.FishAudioEngine.createEffectsChain === 'function') {
      return window.FishAudioEngine.createEffectsChain(ctx, audioEffects);
    }
    var effects = Array.isArray(audioEffects) ? audioEffects.filter(function(fx) { return !fx.disabled; }) : [];
    if (effects.length === 0) return null;

    var input = ctx.createGain();
    var output = ctx.createGain();
    input.gain.setValueAtTime(1, ctx.currentTime || 0);
    output.gain.setValueAtTime(1, ctx.currentTime || 0);
    var lastNode = input;

    for (var i = 0; i < effects.length; i++) {
      var fx = effects[i];
      if (fx.type === 'reverb') {
        var revInput = ctx.createGain();
        var revOutput = ctx.createGain();
        var dryGain = ctx.createGain();
        var wetGain = ctx.createGain();
        var convolver = ctx.createConvolver();

        var decay = Math.max(0.2, Math.min(4.0, Number(fx.decay) || 1.5));
        var mix = Math.max(0, Math.min(1, typeof fx.mix === 'number' ? fx.mix : 0.4));
        var sampleRate = ctx.sampleRate || 44100;
        var length = Math.max(1, Math.floor(sampleRate * decay));
        var impulse = ctx.createBuffer(2, length, sampleRate);
        var left = impulse.getChannelData(0);
        var right = impulse.getChannelData(1);
        for (var j = 0; j < length; j++) {
          var factor = Math.pow(1 - j / length, 2.0);
          left[j] = (Math.random() * 2 - 1) * factor;
          right[j] = (Math.random() * 2 - 1) * factor;
        }
        convolver.buffer = impulse;
        dryGain.gain.setValueAtTime(1 - mix, ctx.currentTime || 0);
        wetGain.gain.setValueAtTime(mix, ctx.currentTime || 0);

        revInput.connect(dryGain);
        revInput.connect(convolver);
        convolver.connect(wetGain);
        dryGain.connect(revOutput);
        wetGain.connect(revOutput);

        lastNode.connect(revInput);
        lastNode = revOutput;
      } else if (fx.type === 'delay') {
        var delInput = ctx.createGain();
        var delOutput = ctx.createGain();
        var dDryGain = ctx.createGain();
        var dWetGain = ctx.createGain();
        var delayNode = ctx.createDelay(2.0);
        var feedbackNode = ctx.createGain();

        var dTime = Math.max(0.01, Math.min(1.5, Number(fx.time) || 0.3));
        var dFeedback = Math.max(0, Math.min(0.85, Number(fx.feedback) || 0.3));
        var dMix = Math.max(0, Math.min(1, typeof fx.mix === 'number' ? fx.mix : 0.35));

        delayNode.delayTime.setValueAtTime(dTime, ctx.currentTime || 0);
        feedbackNode.gain.setValueAtTime(dFeedback, ctx.currentTime || 0);
        dDryGain.gain.setValueAtTime(1 - dMix * 0.5, ctx.currentTime || 0);
        dWetGain.gain.setValueAtTime(dMix, ctx.currentTime || 0);

        delInput.connect(dDryGain);
        delInput.connect(delayNode);
        delayNode.connect(dWetGain);
        delayNode.connect(feedbackNode);
        feedbackNode.connect(delayNode);
        dDryGain.connect(delOutput);
        dWetGain.connect(delOutput);

        lastNode.connect(delInput);
        lastNode = delOutput;
      }
    }

    lastNode.connect(output);
    return { input: input, output: output };
  }

  function hasNonTrivialAudioKinematics(item) {
    var l = item && item.layer;
    var p = item && item.parentLayer;
    if (!l) return false;
    if (item.isReverse || (item.signedSpeed !== undefined && item.signedSpeed < 0)) return true;
    if (l.speedMode === 'time_remap' || (p && p.speedMode === 'time_remap')) return true;
    if (l.keyframes && Array.isArray(l.keyframes.speed) && l.keyframes.speed.length > 0) return true;
    if (p && p.keyframes && Array.isArray(p.keyframes.speed) && p.keyframes.speed.length > 0) return true;
    if (l.expressions && (l.expressions.speed || l.expressions.timeRemap || l.expressions.timeremap)) return true;
    return false;
  }

  function evalExportAudioClipTime(item, rootSec, pps) {
    if (window.FishAudioScheduler && typeof window.FishAudioScheduler.evalClipTimeAt === 'function') {
      return window.FishAudioScheduler.evalClipTimeAt(item, rootSec);
    }
    var layer = item.layer;
    var start = item.rootStartSec || 0;
    var dur = item.rootDurSec || 0;
    var off = item.sourceOffsetSec || 0;
    var mag = item.effectiveSpeed || 1.0;
    if (item.isReverse) {
      return Math.max(0, off + Math.max(0, (dur - Math.max(0, rootSec - start)) * mag));
    }
    if (window.VideoCompEngine && typeof window.VideoCompEngine.computeLayerClipTime === 'function') {
      return window.VideoCompEngine.computeLayerClipTime(layer, rootSec, pps || 80);
    }
    return Math.max(0, off + Math.max(0, rootSec - start) * mag);
  }

  /**
   * Builds a time-warped AudioBuffer matching FishAudioScheduler kinematics (reverse, speed curves,
   * time_remap, freeze frames) at 240Hz control rate with sample-accurate linear interpolation.
   */
  function buildWarpedClipAudioBuffer(ctx, srcBuffer, item, startSec, endSec, outSampleRate, pps) {
    var clipDur = Math.max(0, endSec - startSec);
    var outFrames = Math.ceil(clipDur * outSampleRate);
    if (outFrames <= 0 || !srcBuffer || srcBuffer.length <= 0) return null;

    var numCh = Math.min(2, Math.max(1, srcBuffer.numberOfChannels || 1));
    var outBuf = ctx.createBuffer(numCh, outFrames, outSampleRate);
    var srcSr = srcBuffer.sampleRate || outSampleRate;
    var srcLen = srcBuffer.length;
    var srcChData = [];
    var dstChData = [];
    for (var c = 0; c < numCh; c++) {
      srcChData.push(srcBuffer.getChannelData(c));
      dstChData.push(outBuf.getChannelData(c));
    }

    var BLOCK = 200; // ~4.16ms control interval at 48kHz (240 Hz curve resolution)
    var prevClipSec = evalExportAudioClipTime(item, startSec, pps);

    for (var base = 0; base < outFrames; base += BLOCK) {
      var blockEnd = Math.min(outFrames, base + BLOCK);
      var blockLen = blockEnd - base;
      var tEnd = startSec + (blockEnd / outSampleRate);
      var nextClipSec = evalExportAudioClipTime(item, tEnd, pps);
      var deltaClipSec = nextClipSec - prevClipSec;
      var approxRate = Math.abs(deltaClipSec) / Math.max(1e-6, blockLen / outSampleRate);
      // Mute stationary freeze-frame intervals cleanly to avoid DC offset / buzz
      var isFrozen = approxRate < 0.005;

      if (!isFrozen) {
        var stepClipSec = deltaClipSec / blockLen;
        for (var k = 0; k < blockLen; k++) {
          var srcPos = (prevClipSec + stepClipSec * k) * srcSr;
          if (srcPos < 0 || srcPos >= srcLen - 1) continue;
          var idx0 = srcPos | 0;
          var frac = srcPos - idx0;
          var outIdx = base + k;
          for (var ch = 0; ch < numCh; ch++) {
            var sArr = srcChData[ch];
            dstChData[ch][outIdx] = sArr[idx0] + (sArr[idx0 + 1] - sArr[idx0]) * frac;
          }
        }
      }
      prevClipSec = nextClipSec;
    }

    return outBuf;
  }

  // ── Audio Offline Mixdown ──────────────────────────────────────────────────
  async function mixAudioBuffer(totalDur, skipWavBlob) {
    lastAudioMixFailed = false;
    var ps     = window.currentProjectState || {};
    var layers = ps.layers || [];
    var pps    = window.currentPixelsPerSecond || 80;

    var playableItems = flattenPlayableAudioLayers(layers, 0, 1.0, false, 1.0, pps, null);
    logExportInfo('Audio:Mix', 'Found ' + playableItems.length + ' playable audio/video track(s) across timeline layers.');
    if (playableItems.length === 0 || totalDur <= 0) return null;

    var SR = 48000;
    var AudioCtxClass = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!AudioCtxClass) {
      lastAudioMixFailed = true;
      return null;
    }

    var ctx = null;
    try {
      ctx = new AudioCtxClass(2, Math.max(1, Math.ceil(totalDur * SR)), SR);
    } catch (ctxErr) {
      logExportWarn('Audio:Mix', 'OfflineAudioContext allocation failed:', ctxErr);
      lastAudioMixFailed = true;
      return null;
    }
    var count = 0;
    var hadDecodeOrMixFailure = false;
    var sessionAudioCache = new Map();

    try {
      for (var i = 0; i < playableItems.length; i++) {
        var item = playableItems[i];
        var layer = item.layer;
        try {
          logExportInfo('Audio:Mix', 'Decoding audio for track ' + (i + 1) + '/' + playableItems.length + ': "' + (layer.name || layer.id) + '"...');
          var decoded = await decodeLayerAudio(layer, sessionAudioCache);
          if (!decoded) {
            if (layer.type === 'audio') {
              hadDecodeOrMixFailure = true;
            } else if (layer.type === 'video' && !layer._hasNoAudioStream) {
              var probeBlob = await getLayerBlob(layer);
              if (!probeBlob) {
                hadDecodeOrMixFailure = true;
              } else {
                var hasAud = await probeContainerHasAudio(probeBlob);
                if (hasAud === 'no_audio') {
                  layer._hasNoAudioStream = true;
                } else {
                  hadDecodeOrMixFailure = true;
                }
              }
            }
            logExportWarn('Audio:Mix', '↳ Track has no audio stream or could not be decoded: "' + (layer.name || layer.id) + '"');
            continue;
          }

          var startSec  = Math.max(0, item.rootStartSec !== undefined ? item.rootStartSec : 0);
          var offsetSec = Math.max(0, item.sourceOffsetSec !== undefined ? item.sourceOffsetSec : 0);
          var durSec    = item.rootDurSec !== undefined ? item.rootDurSec : (totalDur - startSec);
          if (startSec >= totalDur || durSec <= 0) continue;
          var endSec    = Math.min(totalDur, startSec + durSec);

          var src = ctx.createBufferSource();
          var needsWarp = hasNonTrivialAudioKinematics(item);
          var playStartOffset = offsetSec;
          var playDur = durSec;

          if (needsWarp) {
            var warped = buildWarpedClipAudioBuffer(ctx, decoded, item, startSec, endSec, SR, pps);
            if (!warped) continue;
            src.buffer = warped;
            playStartOffset = 0;
            playDur = endSec - startSec;
          } else {
            src.buffer = decoded;
            var rate = (item.effectiveSpeed && item.effectiveSpeed > 0) ? item.effectiveSpeed : 1.0;
            if (Math.abs(rate - 1.0) > 0.001) {
              try { src.playbackRate.value = rate; } catch (_) {}
            }
            var maxAvailDur = (decoded && isFinite(decoded.duration))
              ? (Math.max(0, decoded.duration - offsetSec) / rate)
              : durSec;
            playDur = Math.min(endSec - startSec, maxAvailDur > 0 ? maxAvailDur : (endSec - startSec));
          }

          var gain = ctx.createGain();
          var pGain = (item.parentGain !== undefined && isFinite(item.parentGain)) ? item.parentGain : 1.0;
          var pSpeed = (item.parentSpeed !== undefined && item.parentSpeed !== 0) ? Math.abs(item.parentSpeed) : 1.0;
          var pOffset = (item.parentOffsetSec !== undefined) ? item.parentOffsetSec : 0;

          var getTrackVolAt = function(rootT) {
            var layerT = (rootT - pOffset) * pSpeed;
            var eff = (typeof window.getLayerEffectivePropsAtTime === 'function')
              ? window.getLayerEffectivePropsAtTime(layer, layerT)
              : null;
            var v = (eff && eff.volume !== undefined)
              ? Number(eff.volume)
              : (layer.volume !== undefined ? Number(layer.volume) : 1.0);
            if (!isFinite(v)) v = 1.0;
            return Math.max(0, Math.min(10.0, v * pGain));
          };

          // Route through layer audio effects (e.g. Reverb, Delay) if present
          var fxChain = createOfflineAudioEffectsChain(ctx, layer.audioEffects);
          if (fxChain && fxChain.input && fxChain.output) {
            src.connect(fxChain.input);
            fxChain.output.connect(gain);
          } else {
            src.connect(gain);
          }
          gain.connect(ctx.destination);

          var hasVolAutomation = (layer.keyframes && Array.isArray(layer.keyframes.volume) && layer.keyframes.volume.length > 0) ||
            Boolean(layer.expressions && (layer.expressions.volume || layer.expressions['audio levels']));
          var initialVol = getTrackVolAt(startSec);

          var lastSchedT = -1;
          var safeSetValue = function(val, t) {
            t = Math.max(0, Math.min(totalDur, t));
            if (t <= lastSchedT) t = lastSchedT + 0.0001;
            gain.gain.setValueAtTime(val, t);
            lastSchedT = t;
          };
          var safeRamp = function(val, t) {
            t = Math.max(0, Math.min(totalDur, t));
            if (t <= lastSchedT) t = lastSchedT + 0.0001;
            gain.gain.linearRampToValueAtTime(val, t);
            lastSchedT = t;
          };

          if (startSec > 0) {
            safeSetValue(0, 0);
            safeSetValue(initialVol, startSec);
          } else {
            safeSetValue(initialVol, 0);
          }

          if (hasVolAutomation) {
            var step = 1.0 / 30.0;
            for (var tStep = startSec + step; tStep < endSec - 0.005; tStep += step) {
              safeRamp(getTrackVolAt(tStep), tStep);
            }
            var endVol = getTrackVolAt(Math.max(startSec, endSec - 0.002));
            safeRamp(endVol, Math.max(startSec + 0.0001, endSec - 0.002));
            safeRamp(0, endSec);
          } else {
            var cutStart = Math.max(startSec + 0.0001, endSec - 0.002);
            if (cutStart < endSec) {
              safeSetValue(initialVol, cutStart);
              safeRamp(0, endSec);
            } else {
              safeRamp(0, endSec);
            }
          }

          if (playDur > 0) {
            src.start(startSec, playStartOffset, playDur);
            count++;
          }
          var fxDesc = (fxChain && Array.isArray(layer.audioEffects))
            ? layer.audioEffects.filter(function(f) { return !f.disabled; }).map(function(f) { return f.type; }).join(',')
            : 'none';
          logExportInfo('Audio:Mix', 'Mixed track ' + (i + 1) + ': "' + (layer.name || layer.id) + '" (start=' + startSec.toFixed(2) + 's, dur=' + playDur.toFixed(2) + 's, warp=' + needsWarp + ', fx=' + fxDesc + ')');
        } catch (err) {
          hadDecodeOrMixFailure = true;
          logExportWarn('Audio:Mix', 'Error mixing layer "' + (layer.name || layer.id) + '":', err);
        }
      }

      if (count === 0) {
        if (hadDecodeOrMixFailure) {
          lastAudioMixFailed = true;
        }
        logExportWarn('Audio:Mix', 'No active audio streams were successfully decoded.');
        return null;
      }

      logExportInfo('Audio:Mix', 'Rendering offline audio mixdown (' + count + ' track(s), ' + totalDur.toFixed(2) + 's)...');
      var rendered = await ctx.startRendering();
      var wavBlob  = skipWavBlob ? null : audioBufferToWav(rendered);
      if (hadDecodeOrMixFailure) {
        lastAudioMixFailed = true;
      }
      logExport('Audio:Mix', 'Offline mixdown complete! Rendered ' + rendered.duration.toFixed(2) + 's @ ' + rendered.sampleRate + 'Hz (' + (wavBlob ? (wavBlob.size / 1024).toFixed(1) + ' KB WAV' : 'raw buffer') + ')');
      return { buffer: rendered, wavBlob: wavBlob };
    } catch (renderErr) {
      lastAudioMixFailed = true;
      logExportWarn('Audio:Mix', 'Offline mixdown rendering failed:', renderErr);
      return null;
    } finally {
      sessionAudioCache.clear();
    }
  }

  // ── Download Helper ────────────────────────────────────────────────────────────
  function triggerDownload(blob, filename) {
    if (typeof window._mcpExportBlobInterceptor === 'function') {
      try {
        if (window._mcpExportBlobInterceptor(blob, filename) === true) return;
      } catch (_) {}
    }
    if (window.OFTSNative && typeof window.OFTSNative.saveBlobStreamed === 'function') {
      window.OFTSNative.saveBlobStreamed(blob, filename);
      return;
    }
    if (typeof window.saveBlobViaNativeBridge === 'function' && window.AndroidBridge) {
      window.saveBlobViaNativeBridge(blob, filename, (blob && blob.type) || 'video/mp4');
      return;
    }
    var url = URL.createObjectURL(blob);
    var a   = document.createElement('a');
    a.href     = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function() { document.body.removeChild(a); URL.revokeObjectURL(url); }, 2000);
  }

  function sanitizeName(raw) {
    return (raw || 'New_Project').trim().replace(/\.(mp4|webm|mov)$/i, '').replace(/[\/\\?%*:|"<>]/g, '_') || 'New_Project';
  }

  // ── WebCodecs Active Probe ─────────────────────────────────────────────────────
  function probeEncoder(config, meta) {
    if (typeof VideoEncoder === 'undefined') {
      logExportWarn('Probe', 'VideoEncoder API is undefined in window');
      return Promise.resolve(false);
    }
    var profileTag = config.codec + ' (' + config.width + 'x' + config.height + ', latency=' + config.latencyMode + ', hw=' + config.hardwareAcceleration + ')';
    logExportInfo('Probe', '🔍 Performing test encode for ' + profileTag + '...');
    return new Promise(function(resolve) {
      var settled = false, enc = null, frame = null, bmp = null;
      var cleanup = function() {
        try { if (bmp && typeof bmp.close === 'function') bmp.close(); } catch (_) {}
        try { if (frame) frame.close(); } catch (_) {}
        try { if (enc && enc.state !== 'closed') enc.close(); } catch (_) {}
      };
      var done = function(ok, reason) {
        if (settled) return;
        settled = true;
        cleanup();
        if (ok) {
          logExport('Probe', '✅ Hardware probe PASSED for ' + profileTag);
        } else {
          var fb = (meta && meta.fallbackTarget) ? (' ↳ Falling back to: ' + meta.fallbackTarget) : '';
          logExportWarn('Probe', 'ℹ️ Profile check not accepted: ' + profileTag + ' (' + (reason || 'task rejected by GPU driver') + ').' + fb);
        }
        resolve(ok);
      };
      try {
        var isProbeFirefox = (typeof navigator !== 'undefined' && /Firefox\//i.test(navigator.userAgent || ''));
        var needsDesc = config.codec && (config.codec.startsWith('avc1') || config.codec.startsWith('hvc1') || config.codec.startsWith('hev1'));
        var probeChunks = 0;
        var lastProbeTs = -1;
        var outOfOrder = false;
        var hasDecoderDesc = !needsDesc;
        enc = new VideoEncoder({
          output: function(chunk, chunkMeta) {
            if (chunk && chunk.byteLength > 0) {
              var ts = Number.isFinite(chunk.timestamp) ? chunk.timestamp : 0;
              if (ts < lastProbeTs) outOfOrder = true;
              lastProbeTs = ts;
              if (chunkMeta && chunkMeta.decoderConfig && chunkMeta.decoderConfig.description && chunkMeta.decoderConfig.description.byteLength > 0) {
                hasDecoderDesc = true;
              }
              probeChunks++;
            }
          },
          error: function(e) {
            var msg = e ? (e.message || (typeof e === 'string' ? e : 'Encoding task failed')) : 'Encoding task failed';
            done(false, msg);
          }
        });
        enc.configure(config);
        var c = document.createElement('canvas');
        c.width = config.width;
        c.height = config.height;
        var pctx = c.getContext('2d', { willReadFrequently: isProbeFirefox });
        if (pctx) {
          pctx.fillStyle = '#182430';
          pctx.fillRect(0, 0, config.width, config.height);
        }
        var runProbe3 = function(src, rgbaBytes) {
          var pf = 0;
          var stepDelay = config.latencyMode === 'realtime' ? 8 : 0;
          var pushNext = function() {
            if (settled) return;
            try {
              var f = rgbaBytes
                ? new VideoFrame(rgbaBytes, { format: 'RGBA', codedWidth: config.width, codedHeight: config.height, timestamp: pf * 16666, duration: 16666 })
                : new VideoFrame(src, { timestamp: pf * 16666, duration: 16666 });
              enc.encode(f, { keyFrame: pf === 0 });
              f.close();
              pf++;
              if (pf < 3) {
                if (stepDelay > 0) setTimeout(pushNext, stepDelay);
                else pushNext();
              } else {
                enc.flush().then(function() {
                  if (probeChunks < 3) {
                    done(false, 'encoder dropped frames during probe (' + probeChunks + '/3)');
                  } else if (!hasDecoderDesc) {
                    done(false, 'missing decoderConfig.description (avcC/hvcC)');
                  } else if (outOfOrder) {
                    if (meta && meta.allowAllIntra) {
                      done('all-intra');
                    } else {
                      done(false, 'B-frame PTS reordering detected');
                    }
                  } else {
                    done(true);
                  }
                }).catch(function(flErr) { done(false, flErr ? flErr.message : 'flush failed'); });
              }
            } catch (encEx) { done(false, encEx ? encEx.message : 'encode threw'); }
          };
          pushNext();
        };
        if (isProbeFirefox && pctx) {
          var probeRgba = pctx.getImageData(0, 0, config.width, config.height).data;
          runProbe3(null, probeRgba);
        } else {
          runProbe3(c, null);
        }
      } catch (setupErr) { done(false, setupErr ? setupErr.message : 'setup threw'); }
      setTimeout(function() { done(false, 'timeout 1800ms'); }, 1800);
    });
  }

  // ── WebCodecs In-Memory Audio Encoding (AAC / Opus) ───────────────────────────
  async function encodeAudioToChunks(audioBuffer, preferredCodec) {
    if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined' || !audioBuffer) return null;
    var codecsToTry = preferredCodec ? [preferredCodec] : ['mp4a.40.2', 'opus'];
    var audioCfg = null;
    for (var ci = 0; ci < codecsToTry.length; ci++) {
      var candidateCfg = {
        codec: codecsToTry[ci],
        numberOfChannels: audioBuffer.numberOfChannels,
        sampleRate: audioBuffer.sampleRate,
        bitrate: 192000
      };
      try {
        var check = await AudioEncoder.isConfigSupported(candidateCfg);
        if (check && check.supported) {
          audioCfg = candidateCfg;
          break;
        }
      } catch (_) {}
    }
    if (!audioCfg) {
      logExportWarn('WebCodecs:Audio', 'No supported audio encoder profile found for candidate codecs');
      return null;
    }

    var isAac = (audioCfg.codec && audioCfg.codec.startsWith('mp4a'));
    var sampleRate = audioBuffer.sampleRate || 48000;
    var numChannels = audioBuffer.numberOfChannels || 2;
    var totalFrames = audioBuffer.length;
    var chunkSize = isAac ? 1024 : 960; // AAC requires strictly 1024 samples per frame
    var chunkDurMicros = Math.round((chunkSize / sampleRate) * 1000000);

    var encErr = null;
    var encodedChunks = [];
    var aEnc = new AudioEncoder({
      output: function(chunk, meta) {
        try {
          var data = new Uint8Array(chunk.byteLength);
          chunk.copyTo(data);
          var ts = (Number.isFinite(chunk.timestamp) && chunk.timestamp >= 0)
            ? chunk.timestamp
            : (encodedChunks.length * chunkDurMicros);
          var dur = (Number.isFinite(chunk.duration) && chunk.duration > 0)
            ? chunk.duration
            : chunkDurMicros;
          encodedChunks.push({ data: data, type: chunk.type, ts: ts, dur: dur, meta: meta });
        } catch (e) {
          encErr = e;
          logExportWarn('WebCodecs:Audio', 'Error buffering audio chunk:', e);
        }
      },
      error: function(e) {
        encErr = e;
        logExportWarn('WebCodecs:Audio', 'AudioEncoder error event:', e);
      }
    });
    aEnc.configure(audioCfg);

    var ch0 = audioBuffer.getChannelData(0);
    var ch1 = numChannels > 1 ? audioBuffer.getChannelData(1) : ch0;

    for (var offset = 0; offset < totalFrames; offset += chunkSize) {
      if (encErr || isCancelled) break;
      while (aEnc.encodeQueueSize > 24 && !encErr && !isCancelled) {
        await new Promise(function(r) { setTimeout(r, 2); });
      }
      var chunkFrames = Math.min(chunkSize, totalFrames - offset);
      var planarData = new Float32Array(chunkSize * numChannels);
      planarData.set(ch0.subarray(offset, offset + chunkFrames), 0);
      if (numChannels > 1) {
        planarData.set(ch1.subarray(offset, offset + chunkFrames), chunkSize);
      }
      var audioData = new AudioData({
        format: 'f32-planar',
        sampleRate: sampleRate,
        numberOfFrames: chunkSize,
        numberOfChannels: numChannels,
        timestamp: Math.round((offset / sampleRate) * 1000000),
        data: planarData
      });
      aEnc.encode(audioData);
      audioData.close();
    }

    if (!encErr && !isCancelled) {
      await aEnc.flush();
    }
    try { aEnc.close(); } catch (_) {}
    var success = !encErr && !isCancelled && encodedChunks.length > 0;
    logExportInfo('WebCodecs:Audio', 'AudioEncoder pre-encode finished. Chunks=' + encodedChunks.length + ', success=' + success);
    return success ? encodedChunks : null;
  }

  async function encodeAudioIntoMuxer(audioBuffer, muxer, preferredCodec) {
    if (!muxer) return false;
    var chunks = await encodeAudioToChunks(audioBuffer, preferredCodec);
    if (!chunks || chunks.length === 0) return false;
    try {
      for (var i = 0; i < chunks.length; i++) {
        var c = chunks[i];
        muxer.addAudioChunkRaw(c.data, c.type, c.ts, c.dur, c.meta);
      }
      return true;
    } catch (e) {
      logExportWarn('WebCodecs:Audio', 'Error writing audio chunk to muxer:', e);
      return false;
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // Adaptive export bitrate: scales flexibly with resolution, fps, and codec efficiency.
  // Fixed target bitrates per preset (consistent across all resolutions and FPS):
  // light 8.0 / normal 16.0 / detail 30.0 Mbps.
  // ─────────────────────────────────────────────────────────────────────────────
  function computeExportVideoBitrate(preset, w, h, fps, totalDur, family) {
    var bps = preset === 'light' ? 8000000 : (preset === 'detail' ? 30000000 : 16000000);
    if (family === 'vp9') bps *= 0.68;  // VP9 reaches the same quality at lower bitrate
    if (family === 'hevc') bps *= 0.55; // H.265 (HEVC) is ~45% more efficient than H.264
    // Very long exports: keep in-memory Mp4Muxer buffer bounded
    if (totalDur > 60) bps *= Math.max(0.5, Math.min(1.0, 90 / totalDur));
    return Math.round(Math.max(1500000, Math.min(80000000, bps)));
  }
  window.computeExportVideoBitrate = computeExportVideoBitrate;

  // ── Interface Export Frame Helpers ────────────────────────────────────────────
  function resolveExportFrameTarget(options, ps, fps) {
    var compDims = getProjectDims();
    var isInterface = Boolean(
      options &&
      options.mode === 'interface' &&
      window.InterfaceExportRenderer &&
      typeof window.InterfaceExportRenderer.createSession === 'function'
    );
    if (!isInterface) {
      return {
        isInterface: false,
        compW: compDims.w,
        compH: compDims.h,
        outW: compDims.w,
        outH: compDims.h,
        session: null
      };
    }
    var icfg = options.interfaceConfig || {};
    var outDims = window.InterfaceExportRenderer.getOutputDims(icfg.layout || 'mobile', icfg.resolution || '1080p');
    var session = window.InterfaceExportRenderer.createSession({
      projectState: ps,
      layout: icfg.layout || 'mobile',
      resolution: icfg.resolution || '1080p',
      outW: outDims.w,
      outH: outDims.h,
      compW: compDims.w,
      compH: compDims.h,
      fps: fps,
      scrollMode: icfg.scrollMode || 'follow-top',
      highlightActive: icfg.highlightActive !== false,
      showKeyframes: icfg.showKeyframes !== false,
      showWireframe: Boolean(icfg.showWireframe),
      inOutZoom: icfg.inOutZoom !== false,
      interfaceMotionBlur: Boolean(icfg.interfaceMotionBlur)
    });
    return {
      isInterface: true,
      compW: compDims.w,
      compH: compDims.h,
      outW: outDims.w,
      outH: outDims.h,
      session: session
    };
  }

  function renderExportFrame(target, exportCanvas, ps, t, frameIndex, fps, totalDur, allowAlpha) {
    if (allowAlpha && (!ps.bgColor || ps.bgColor === 'transparent') && !(target && target.isInterface)) {
      window.renderCanvasFrame(exportCanvas, 'transparent', target.outW, target.outH, 'export-video-alpha', t);
      return;
    }
    // Opaque video has no alpha channel; resolve 'transparent' to solid opaque black
    // so hardware YUV420 encoders on mobile/desktop GPUs never receive alpha=0 garbage.
    var opaqueBg = (ps.bgColor && ps.bgColor !== 'transparent') ? ps.bgColor : '#000000';
    if (target && target.isInterface && target.session && window.InterfaceExportRenderer) {
      window.renderCanvasFrame(target.session.compCanvas, opaqueBg, target.compW, target.compH, 'export-video', t);
      window.InterfaceExportRenderer.renderFrame(target.session, exportCanvas, target.session.compCanvas, t, frameIndex, fps, totalDur);
    } else {
      window.renderCanvasFrame(exportCanvas, opaqueBg, target.outW, target.outH, 'export-video', t);
    }
  }

  function disposeExportFrameTarget(target) {
    if (target && target.session && window.InterfaceExportRenderer && typeof window.InterfaceExportRenderer.disposeSession === 'function') {
      try { window.InterfaceExportRenderer.disposeSession(target.session); } catch (_) {}
      target.session = null;
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PATH 1: WebCodecs + Mp4Muxer (primary - deterministic frame-by-frame)
  // ─────────────────────────────────────────────────────────────────────────────
  async function exportViaWebCodecs(options) {
    var preset     = options.preset     || 'normal';
    var customName = options.customName || '';
    var onProgress = options.onProgress;
    var reqCodec   = String(options.codec || 'h264').toLowerCase();
    var isHevc     = (reqCodec === 'h265' || reqCodec === 'hevc');
    var isHevcAlpha = isHevc && Boolean(options.transparent);
    var family     = isHevc ? 'hevc' : 'avc';
    var includeAudio = options.includeAudio !== false;

    lastWebCodecsFallbackReason = '';
    hevcAlphaExplicitlyFailed = false;

    logExportInfo('WebCodecs', 'Initializing Tier 1 WebCodecs pipeline (' + (isHevcAlpha ? 'HEVC RGBA / Alpha' : (isHevc ? 'H.265/HEVC' : 'H.264/AVC')) + ')...');
    if (isHevcAlpha && !window.FishHevcAlphaMuxer) {
      logExportWarn('WebCodecs', 'FishHevcAlphaMuxer missing in window.');
      hevcAlphaExplicitlyFailed = true;
      showExportToastSafe('Gagal mengekspor HEVC Transparan (RGBA): modul muxer alpha tidak tersedia. Gunakan codec ProRes.', 4200, 'error');
      hideProgress();
      return false;
    }
    if (typeof VideoEncoder === 'undefined') {
      logExportWarn('WebCodecs', 'VideoEncoder missing in window. WebCodecs unavailable.');
      if (isHevcAlpha) {
        hevcAlphaExplicitlyFailed = true;
        showExportToastSafe('Browser ini tidak mendukung WebCodecs HEVC Transparan (RGBA). Gunakan codec ProRes.', 4200, 'error');
        hideProgress();
        return false;
      }
      lastWebCodecsFallbackReason = 'FFmpeg.wasm digunakan karena browser ini tidak mendukung WebCodecs.';
      return false;
    }
    if (typeof Mp4Muxer === 'undefined' && typeof window.ensureMp4Muxer === 'function') {
      try { await window.ensureMp4Muxer(); } catch (_) {}
    }
    if (typeof Mp4Muxer === 'undefined') {
      logExportWarn('WebCodecs', 'Mp4Muxer missing in window. WebCodecs muxer unavailable.');
      if (isHevcAlpha) {
        hevcAlphaExplicitlyFailed = true;
        showExportToastSafe('Gagal memuat modul Mp4Muxer untuk HEVC Transparan (RGBA).', 4000, 'error');
        hideProgress();
        return false;
      }
      lastWebCodecsFallbackReason = 'FFmpeg.wasm digunakan karena modul Mp4Muxer gagal dimuat.';
      return false;
    }
    if (typeof window.renderCanvasFrame !== 'function') {
      logExportWarn('WebCodecs', 'window.renderCanvasFrame is missing. Cannot render frames.');
      lastWebCodecsFallbackReason = 'Renderer komposisi belum siap.';
      return false;
    }

    var ps    = window.currentProjectState || {};
    var fps   = parseInt(ps.fps || 60, 10);
    var frameTarget = resolveExportFrameTarget(options, ps, fps);
    var baseW = frameTarget.outW, baseH = frameTarget.outH;
    var totalDur = Math.max(0.5, typeof window.getProjectTotalDuration === 'function'
      ? window.getProjectTotalDuration() : (ps.defaultDuration || 5));
    var totalFrames = Math.max(1, Math.round(totalDur * fps));
    var pps   = window.currentPixelsPerSecond || 80;

    var videoBps    = computeExportVideoBitrate(preset, baseW, baseH, fps, totalDur, family);
    var bitrateMode = 'variable';

    var pixelRate = baseW * baseH * fps;
    // H.264 level by pixel rate: 4.2 (<=1080p60), 5.1 (<=4K30), 5.2 (4K60)
    var h264Level = pixelRate <= 1.33e8 ? '2a' : (pixelRate <= 2.5e8 ? '33' : '34');

    // Best compression first (High: CABAC + B-frames + 8x8 transform => much smaller files at equal quality).
    // Each candidate is actively probed, so unsupported ones fall through safely to Main/Baseline/VP9.
    var h264Candidates = [
      { codec: 'avc1.6400' + h264Level, muxerCodec: 'avc', name: 'H.264 High' },
      { codec: 'avc1.4d40' + h264Level, muxerCodec: 'avc', name: 'H.264 Main' },
      { codec: 'avc1.42e0' + h264Level, muxerCodec: 'avc', name: 'H.264 Constrained' },
      { codec: 'avc1.4200' + h264Level, muxerCodec: 'avc', name: 'H.264 Baseline' }
    ];

    var hevcCandidates = pixelRate <= 67000000
      ? [
          { codec: 'hvc1.1.6.L120.B0', muxerCodec: 'hevc', name: 'H.265/HEVC Main L4.0' },
          { codec: 'hvc1.1.6.L123.B0', muxerCodec: 'hevc', name: 'H.265/HEVC Main L4.1' },
          { codec: 'hvc1.1.6.L150.B0', muxerCodec: 'hevc', name: 'H.265/HEVC Main L5.0' }
        ]
      : (pixelRate <= 134000000
        ? [
            { codec: 'hvc1.1.6.L123.B0', muxerCodec: 'hevc', name: 'H.265/HEVC Main L4.1' },
            { codec: 'hvc1.1.6.L150.B0', muxerCodec: 'hevc', name: 'H.265/HEVC Main L5.0' },
            { codec: 'hvc1.1.6.L120.B0', muxerCodec: 'hevc', name: 'H.265/HEVC Main L4.0' },
            { codec: 'hvc1.1.6.L153.B0', muxerCodec: 'hevc', name: 'H.265/HEVC Main L5.1' }
          ]
        : [
            { codec: 'hvc1.1.6.L150.B0', muxerCodec: 'hevc', name: 'H.265/HEVC Main L5.0' },
            { codec: 'hvc1.1.6.L153.B0', muxerCodec: 'hevc', name: 'H.265/HEVC Main L5.1' }
          ]);

    var candidates = isHevcAlpha
      ? hevcCandidates
      : (isHevc ? hevcCandidates.concat(h264Candidates) : h264Candidates);

    var chosenCodec = null, chosenConfig = null, forceAllIntra = false;
    var hwModes  = ['prefer-hardware', 'no-preference', 'prefer-software'];
    var brModes  = ['constant', 'variable'];
    // For HEVC, try 'realtime' first (disables B-frames on Apple VideoToolbox / NVENC so P-frames stay monotonic),
    // then 'quality' (falling back to GPU All-Intra IDR mode if driver still reorders B-frames).
    var latModes = isHevc ? ['realtime', 'quality'] : ['quality', 'realtime'];

    logExportInfo('WebCodecs', 'Testing ' + candidates.length + ' ' + (isHevc ? 'H.265/' : '') + 'H.264 candidate profiles at ' + baseW + 'x' + baseH + ' @ ' + fps + 'fps (' + (videoBps/1000000).toFixed(1) + ' Mbps)...');

    outer:
    for (var li = 0; li < latModes.length; li++) {
      var lat = latModes[li];
      for (var ci = 0; ci < candidates.length; ci++) {
        if (isCancelled) {
          disposeExportFrameTarget(frameTarget);
          hideProgress();
          return true;
        }
        var cand = candidates[ci];
        var isCandHevc = cand.muxerCodec === 'hevc';
        var candHwModes = isCandHevc ? ['prefer-hardware', 'no-preference'] : hwModes;
        var candBrModes = isCandHevc ? ['variable'] : brModes;
        var nextCand = (ci + 1 < candidates.length) ? candidates[ci + 1] : null;
        var nextCandLabel = nextCand
          ? (nextCand.name + ' [' + nextCand.codec + ', latency=' + lat + ']')
          : ((li + 1 < latModes.length) ? ('latency=' + latModes[li + 1] + ' fallback') : 'Tier 2: FFmpeg CPU frame-by-frame');
        var candBps = isHevcAlpha
          ? Math.round(Math.max(10000000, Math.min(80000000, 18000000 * ((baseW * baseH) / (1920 * 1080)))))
          : computeExportVideoBitrate(preset, baseW, baseH, fps, totalDur, cand.muxerCodec);

        logExportInfo('WebCodecs:Probe', 'Checking candidate ' + (ci + 1) + '/' + candidates.length + ': ' + cand.name + ' (' + cand.codec + ', latency=' + lat + ', ' + (candBps/1000000).toFixed(1) + ' Mbps)...');

        for (var hi = 0; hi < candHwModes.length; hi++) {
          var hw = candHwModes[hi];
          for (var bi = 0; bi < candBrModes.length; bi++) {
            var br = candBrModes[bi];

            var nextHw = (hi + 1 < candHwModes.length) ? ('hw=' + candHwModes[hi + 1]) : null;
            var fallbackTarget = nextHw || ('next candidate: ' + nextCandLabel);

            var cfg = {
              codec: cand.codec, width: baseW, height: baseH,
              bitrate: candBps, bitrateMode: br,
              framerate: fps, latencyMode: lat,
              hardwareAcceleration: hw
            };
            if (cand.codec.startsWith('avc1')) {
              cfg.avc = { format: 'avc' };
            }
            try {
              var check = await VideoEncoder.isConfigSupported(cfg);
              if (check && check.supported) {
                var verified = await probeEncoder(cfg, {
                  candidate: cand,
                  fallbackTarget: fallbackTarget,
                  allowAllIntra: isCandHevc && lat === 'quality'
                });
                if (verified) {
                  chosenCodec = cand;
                  forceAllIntra = (verified === 'all-intra');
                  if (forceAllIntra) {
                    cfg = Object.assign({}, cfg, { bitrate: Math.min(90000000, Math.round(candBps * 1.5)) });
                  }
                  chosenConfig = cfg;
                  logExport('WebCodecs:Probe', '🎯 Selected working profile: ' + cand.name + ' (' + cand.codec + ') [latency=' + lat + ', hw=' + hw + (forceAllIntra ? ', all-intra' : '') + ']. Proceeding with GPU pipeline.');
                  break outer;
                }
              }
            } catch (_) {}
          }
        }
        logExportWarn('WebCodecs:Probe', 'Profile ' + cand.name + ' (' + cand.codec + ', latency=' + lat + ') could not be initialized by GPU driver. ↳ Falling back to: ' + nextCandLabel);
      }
    }

    if (!chosenCodec || !chosenConfig) {
      disposeExportFrameTarget(frameTarget);
      if (isHevcAlpha) {
        logExportWarn('WebCodecs', 'All HEVC Alpha profiles failed capability probe for ' + baseW + 'x' + baseH + ' @ ' + fps + 'fps.');
        hevcAlphaExplicitlyFailed = true;
        showExportToastSafe('Encoder HEVC Transparan (RGBA) tidak mendukung resolusi ' + baseW + 'x' + baseH + ' @ ' + fps + 'fps. Gunakan codec ProRes atau turunkan resolusi.', 4200, 'error');
        hideProgress();
        return false;
      }
      lastWebCodecsFallbackReason = 'FFmpeg.wasm digunakan karena encoder GPU tidak mendukung profil ' + baseW + 'x' + baseH + ' @ ' + fps + 'fps.';
      logExportWarn('WebCodecs', '⚠️ All ' + candidates.length + ' WebCodecs profiles failed capability probe for ' + baseW + 'x' + baseH + '. ↳ Falling back to Tier 2: FFmpeg CPU frame-by-frame...');
      return false;
    }

    if (isHevc && !isHevcAlpha && chosenCodec.muxerCodec !== 'hevc') {
      logExportWarn('WebCodecs', 'Requested H.265/HEVC unavailable at ' + baseW + 'x' + baseH + '@' + fps + 'fps; falling back to ' + chosenCodec.name);
      showExportToastSafe('Encoder H.265 tidak mendukung resolusi/FPS ini, dialihkan ke H.264.', 4000, 'warn');
    }

    logExport('WebCodecs', 'Codec selected & configured: ' + chosenCodec.codec + ' (' + chosenConfig.width + 'x' + chosenConfig.height + ', latency=' + chosenConfig.latencyMode + ', hw=' + chosenConfig.hardwareAcceleration + ')');

    showProgress('Exporting video', 0, 'Preparing...');
    resetLayersTransientRenderState(ps.layers || []);
    var cacheOk = await ensureVideosCached(onProgress);
    if (!cacheOk) {
      logExportWarn('WebCodecs', 'ensureVideosCached returned false');
      disposeExportFrameTarget(frameTarget);
      resetLayersTransientRenderState(ps.layers || []);
      lastWebCodecsFallbackReason = 'Gagal menyiapkan stream video sumber.';
      return false;
    }
    if (isCancelled) {
      disposeExportFrameTarget(frameTarget);
      resetLayersTransientRenderState(ps.layers || []);
      logExportInfo('WebCodecs', 'Export cancelled by user');
      return true;
    }

    window.isExporting = true;
    // Free interactive RAM preview cache before starting export to maximize available heap
    if (window.PreviewCacheManager && typeof window.PreviewCacheManager.clearAll === 'function') {
      try { window.PreviewCacheManager.clearAll('all'); } catch (_) {}
    }

    var isFirefox = (typeof navigator !== 'undefined' && /Firefox\//i.test(navigator.userAgent || ''));
    var isMobileExport = (typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent || ''));
    var exportCanvas = document.createElement('canvas');
    exportCanvas.width  = baseW;
    exportCanvas.height = baseH;
    // Keep exportCanvas offscreen; enable alpha backing store when exporting HEVC RGBA.
    // On Firefox or HEVC RGBA split, willReadFrequently enables fast synchronous RGBA snapshot.
    var exportCtx = exportCanvas.getContext('2d', { alpha: isHevcAlpha, willReadFrequently: isFirefox || isHevcAlpha });

    var nativeStream = null;
    var encoder = null;
    var alphaEncoder = null;
    var baseChunkQueue = null;
    var alphaChunkQueue = null;
    var preEncodedAudioChunks = null;
    var audioResult = null;
    var baseRgbaBuf = null;
    var alphaRgbaBuf = null;

    try {
      var playableItems = includeAudio ? flattenPlayableAudioLayers(ps.layers || [], 0, 1.0, false, 1.0, pps) : [];
      var hasAudio = includeAudio && playableItems.length > 0 && totalDur > 0.01;
      var canWebCodecsAudio = false;
      var webCodecsAudioCodec = null;
      var muxerAudioCodec = null;

      if (hasAudio && typeof AudioEncoder !== 'undefined' && typeof AudioData !== 'undefined') {
        var audioProbes = [
          { wc: 'mp4a.40.2', mux: 'aac' },
          { wc: 'opus',      mux: 'opus' }
        ];
        for (var api = 0; api < audioProbes.length; api++) {
          try {
            var aCheck = await AudioEncoder.isConfigSupported({
              codec: audioProbes[api].wc,
              numberOfChannels: 2,
              sampleRate: 48000,
              bitrate: 192000
            });
            if (aCheck && aCheck.supported) {
              canWebCodecsAudio = true;
              webCodecsAudioCodec = audioProbes[api].wc;
              muxerAudioCodec = audioProbes[api].mux;
              break;
            }
          } catch (_) {}
        }
      }
      var canFfmpegMerge = false;
      if (hasAudio && !canWebCodecsAudio) {
        try {
          var testFfmpeg = await getFFmpeg();
          canFfmpegMerge = !!(testFfmpeg && (typeof testFfmpeg.isLoaded === 'function' ? testFfmpeg.isLoaded() : true));
        } catch (_) {
          canFfmpegMerge = false;
        }
      }

      logExportInfo('WebCodecs:Audio', 'Audio tracks=' + playableItems.length + ' | Native WebCodecs Audio=' + (canWebCodecsAudio ? webCodecsAudioCodec : 'false') + ' | Fast FFmpeg Remux=' + canFfmpegMerge);

      // Pre-mix and pre-encode audio BEFORE creating Mp4Muxer / nativeStream so:
      // 1. Audio & video chunks are interleaved inside mdat and raw PCM memory is freed before GPU video loop
      // 2. If audio decode fails or clips are silent, Mp4Muxer never gets an empty orphan audio track
      var nextAudioChunkIdx = 0;
      var audioEncodedSuccessfully = false;
      if (hasAudio && (canWebCodecsAudio || canFfmpegMerge)) {
        updateProgress(2, 'Mixing & encoding audio...', onProgress);
        logExportInfo('WebCodecs:Audio', 'Pre-mixing audio tracks (duration=' + totalDur.toFixed(2) + 's)...');
        try {
          audioResult = await mixAudioBuffer(totalDur, Boolean(canWebCodecsAudio));
        } catch (aErr) {
          lastAudioMixFailed = true;
          logExportWarn('WebCodecs:Audio', 'Audio mix error:', aErr);
        }
        if (isCancelled) {
          hideProgress();
          return true;
        }
        if (lastAudioMixFailed) {
          showAudioExportErrorToastOnce();
        }
        if (audioResult && audioResult.buffer && canWebCodecsAudio) {
          preEncodedAudioChunks = await encodeAudioToChunks(audioResult.buffer, webCodecsAudioCodec);
          if (!preEncodedAudioChunks || preEncodedAudioChunks.length === 0) {
            if (!audioResult.wavBlob) {
              audioResult.wavBlob = audioBufferToWav(audioResult.buffer);
            }
            if (!canFfmpegMerge) {
              try {
                var fbFf = await getFFmpeg();
                canFfmpegMerge = !!(fbFf && (typeof fbFf.isLoaded === 'function' ? fbFf.isLoaded() : true));
              } catch (_) {
                canFfmpegMerge = false;
              }
            }
            if (!canFfmpegMerge) {
              showAudioExportErrorToastOnce();
            }
          }
          audioResult.buffer = null; // Free raw PCM buffer immediately
        }
        if (!preEncodedAudioChunks && !(audioResult && audioResult.wavBlob && canFfmpegMerge)) {
          hasAudio = false;
        }
      } else if (hasAudio && !canWebCodecsAudio && !canFfmpegMerge) {
        logExportWarn('WebCodecs:Audio', 'Neither WebCodecs AudioEncoder nor FFmpeg is supported on this device; proceeding with video-only WebCodecs export.');
        showAudioExportErrorToastOnce();
        hasAudio = false;
      }

      var hasPreEncodedWebCodecsAudio = Boolean(preEncodedAudioChunks && preEncodedAudioChunks.length > 0 && muxerAudioCodec);

      var streamWriteChain = Promise.resolve();
      var streamWriteError = null;
      var canUseNativeStream = Boolean(
        !isHevcAlpha &&
        window.OFTSNative &&
        typeof window.OFTSNative.openWriteStream === 'function' &&
        typeof Mp4Muxer !== 'undefined' &&
        typeof Mp4Muxer.StreamTarget === 'function' &&
        (!hasAudio || hasPreEncodedWebCodecsAudio)
      );

      if (window.OFTSNative && typeof window.OFTSNative.keepScreenOn === 'function') {
        window.OFTSNative.keepScreenOn(true);
      }

      if (canUseNativeStream) {
        var suggestedMp4 = sanitizeName(customName || ps.name) + '.mp4';
        nativeStream = await window.OFTSNative.openWriteStream(suggestedMp4, 'mp4', 'video/mp4');
        if (!nativeStream) {
          logExportInfo('WebCodecs', 'Native save dialog cancelled by user');
          hideProgress();
          return true;
        }
      }

      var muxerOptions = {
        target: nativeStream
          ? new Mp4Muxer.StreamTarget({
              onData: function(data, position) {
                if (streamWriteError || !nativeStream) return;
                var copy = new Uint8Array(data.byteLength);
                copy.set(data);
                streamWriteChain = streamWriteChain.then(function() {
                  if (streamWriteError || !nativeStream) return;
                  return nativeStream.write(copy, position);
                }).catch(function(wErr) {
                  streamWriteError = wErr;
                });
              },
              chunked: true,
              chunkSize: 4 * 1024 * 1024
            })
          : new Mp4Muxer.ArrayBufferTarget(),
        video: { codec: chosenCodec.muxerCodec, width: baseW, height: baseH },
        firstTimestampBehavior: 'offset',
        fastStart: nativeStream ? false : 'in-memory'
      };
      if (hasPreEncodedWebCodecsAudio) {
        muxerOptions.audio = {
          codec: muxerAudioCodec,
          numberOfChannels: 2,
          sampleRate: 48000
        };
      }
      var muxer = new Mp4Muxer.Muxer(muxerOptions);
      logExportInfo('WebCodecs:Muxer', 'Mp4Muxer initialized (video=' + chosenCodec.muxerCodec + ', audio=' + (hasPreEncodedWebCodecsAudio ? muxerAudioCodec : 'none') + ')');

      var frameDurMicros = Math.round(1000000 / fps);
      var encError = null;
      var lastTs   = -1;
      var chunksCount = 0;
      var totalBytesEncoded = 0;

      // Firefox Gecko (OpenH264) WebCodecs bug fix:
      // Gecko can emit an avcC description with duplicated 0x67/0x68 NAL header bytes
      // (e.g. "67 67 42 c0 ..." and "68 68 ca ...") and cleared reserved bits (0x03/0x01 instead of 0xff/0xe1),
      // causing players to misparse dimensions (e.g. 16x32) or show black/skipped frames.
      function sanitizeAvcCDescription(desc) {
        if (!desc) return desc;
        var src = (desc instanceof Uint8Array)
          ? desc
          : new Uint8Array(desc.buffer || desc, desc.byteOffset || 0, desc.byteLength || desc.length || 0);
        if (src.length < 11 || src[0] !== 1) return desc;
        var numSps = src[5] & 0x1f;
        if (numSps < 1) return desc;
        var pos = 6;
        var spsList = [];
        var modified = false;
        for (var si = 0; si < numSps; si++) {
          if (pos + 2 > src.length) return desc;
          var sLen = (src[pos] << 8) | src[pos + 1];
          pos += 2;
          if (pos + sLen > src.length) return desc;
          var sps = src.subarray(pos, pos + sLen);
          pos += sLen;
          if (sps.length > 4 && (sps[0] & 0x1f) === 7 && sps[1] === sps[0] && sps[2] === src[1]) {
            sps = sps.subarray(1);
            modified = true;
          }
          spsList.push(sps);
        }
        if (pos >= src.length) return desc;
        var numPps = src[pos++];
        var ppsList = [];
        for (var pi = 0; pi < numPps; pi++) {
          if (pos + 2 > src.length) return desc;
          var pLen = (src[pos] << 8) | src[pos + 1];
          pos += 2;
          if (pos + pLen > src.length) return desc;
          var pps = src.subarray(pos, pos + pLen);
          pos += pLen;
          if (pps.length > 2 && (pps[0] & 0x1f) === 8 && pps[1] === pps[0]) {
            pps = pps.subarray(1);
            modified = true;
          }
          ppsList.push(pps);
        }
        var needsReservedBits = ((src[4] & 0xfc) !== 0xfc) || ((src[5] & 0xe0) !== 0xe0);
        if (!modified && !needsReservedBits) return desc;
        var totalLen = 7;
        for (var s2 = 0; s2 < spsList.length; s2++) totalLen += 2 + spsList[s2].length;
        for (var p2 = 0; p2 < ppsList.length; p2++) totalLen += 2 + ppsList[p2].length;
        var out = new Uint8Array(totalLen);
        out[0] = 1;
        out[1] = src[1];
        out[2] = src[2];
        out[3] = src[3];
        out[4] = 0xfc | (src[4] & 0x03);
        out[5] = 0xe0 | (spsList.length & 0x1f);
        var o = 6;
        for (var s3 = 0; s3 < spsList.length; s3++) {
          var sn = spsList[s3];
          out[o++] = (sn.length >> 8) & 0xff;
          out[o++] = sn.length & 0xff;
          out.set(sn, o);
          o += sn.length;
        }
        out[o++] = ppsList.length & 0xff;
        for (var p3 = 0; p3 < ppsList.length; p3++) {
          var pn = ppsList[p3];
          out[o++] = (pn.length >> 8) & 0xff;
          out[o++] = pn.length & 0xff;
          out.set(pn, o);
          o += pn.length;
        }
        return out;
      }

      baseChunkQueue = isHevcAlpha ? [] : null;
      alphaChunkQueue = isHevcAlpha ? [] : null;
      var combinedHvccInfo = null;
      baseRgbaBuf = isHevcAlpha ? new Uint8Array(baseW * baseH * 4) : null;
      alphaRgbaBuf = isHevcAlpha ? new Uint8Array(baseW * baseH * 4) : null;

      function interleaveAudioUpTo(ts) {
        if (preEncodedAudioChunks && nextAudioChunkIdx < preEncodedAudioChunks.length) {
          while (nextAudioChunkIdx < preEncodedAudioChunks.length && preEncodedAudioChunks[nextAudioChunkIdx].ts <= ts) {
            var ac = preEncodedAudioChunks[nextAudioChunkIdx++];
            muxer.addAudioChunkRaw(ac.data, ac.type, ac.ts, ac.dur, ac.meta);
          }
        }
      }

      function drainPairedAlphaChunks() {
        while (baseChunkQueue.length > 0 && alphaChunkQueue.length > 0) {
          var bItem = baseChunkQueue.shift();
          var aItem = alphaChunkQueue.shift();
          interleaveAudioUpTo(bItem.ts);
          var outMeta = undefined;
          if (!combinedHvccInfo) {
            var bDesc = bItem.meta && bItem.meta.decoderConfig ? bItem.meta.decoderConfig.description : null;
            var aDesc = aItem.meta && aItem.meta.decoderConfig ? aItem.meta.decoderConfig.description : null;
            combinedHvccInfo = window.FishHevcAlphaMuxer.buildCombinedAlphaHvcc(bDesc, aDesc);
            if (!combinedHvccInfo) {
              throw new Error('Failed to build multi-layer HEVC Alpha hvcC configuration');
            }
            var baseDecCfg = (bItem.meta && bItem.meta.decoderConfig) ? bItem.meta.decoderConfig : { codec: chosenConfig.codec };
            outMeta = {
              decoderConfig: Object.assign({}, baseDecCfg, {
                description: combinedHvccInfo.description
              })
            };
          }
          var mergedAu = window.FishHevcAlphaMuxer.mergeAccessUnits(
            bItem.data,
            aItem.data,
            combinedHvccInfo.baseNalLenSize,
            combinedHvccInfo.alphaNalLenSize
          );
          muxer.addVideoChunkRaw(mergedAu, bItem.type, bItem.ts, bItem.dur, outMeta);
          chunksCount++;
          totalBytesEncoded += mergedAu.byteLength;
          if (chunksCount === 1) {
            logExport('WebCodecs:Chunk', 'First HEVC RGBA multi-layer chunk muxed! size=' + (mergedAu.byteLength / 1024).toFixed(1) + ' KB, ts=' + bItem.ts);
          }
        }
      }

      encoder = new VideoEncoder({
        output: function(chunk, meta) {
          try {
            var data = new Uint8Array(chunk.byteLength);
            chunk.copyTo(data);
            var ts  = (Number.isFinite(chunk.timestamp) && chunk.timestamp >= 0) ? chunk.timestamp : 0;
            var dur = (Number.isFinite(chunk.duration)  && chunk.duration  >  0) ? chunk.duration  : frameDurMicros;
            if (isHevcAlpha) {
              baseChunkQueue.push({ data: data, type: chunk.type, ts: ts, dur: dur, meta: meta });
              drainPairedAlphaChunks();
              return;
            }
            // Interleave audio chunks up to current video timestamp so audio & video sit together in mdat
            interleaveAudioUpTo(ts);
            var safeMeta = meta;
            if (chosenCodec.muxerCodec === 'avc' && meta && meta.decoderConfig && meta.decoderConfig.description) {
              var fixedDesc = sanitizeAvcCDescription(meta.decoderConfig.description);
              if (fixedDesc !== meta.decoderConfig.description) {
                safeMeta = Object.assign({}, meta, {
                  decoderConfig: Object.assign({}, meta.decoderConfig, { description: fixedDesc })
                });
              }
            }
            muxer.addVideoChunkRaw(data, chunk.type, ts, dur, safeMeta);
            chunksCount++;
            totalBytesEncoded += chunk.byteLength;
            if (chunksCount === 1) {
              logExport('WebCodecs:Chunk', 'First chunk received! type=' + chunk.type + ', size=' + (chunk.byteLength / 1024).toFixed(1) + ' KB, ts=' + ts);
            }
          } catch (e) {
            encError = e;
            logExportError('WebCodecs:Chunk', 'Chunk processing error:', e);
          }
        },
        error: function(e) {
          encError = e;
          logExportError('WebCodecs:Encoder', 'VideoEncoder runtime error event:', e);
        }
      });
      encoder.configure(chosenConfig);
      if (isHevcAlpha) {
        var alphaConfig = Object.assign({}, chosenConfig, {
          bitrate: Math.max(4000000, Math.round(chosenConfig.bitrate * 0.65))
        });
        alphaEncoder = new VideoEncoder({
          output: function(chunk, meta) {
            try {
              var aData = new Uint8Array(chunk.byteLength);
              chunk.copyTo(aData);
              var ts  = (Number.isFinite(chunk.timestamp) && chunk.timestamp >= 0) ? chunk.timestamp : 0;
              var dur = (Number.isFinite(chunk.duration)  && chunk.duration  >  0) ? chunk.duration  : frameDurMicros;
              alphaChunkQueue.push({ data: aData, type: chunk.type, ts: ts, dur: dur, meta: meta });
              drainPairedAlphaChunks();
            } catch (e) {
              encError = e;
              logExportError('WebCodecs:AlphaChunk', 'Alpha chunk processing error:', e);
            }
          },
          error: function(e) {
            encError = e;
            logExportError('WebCodecs:AlphaEncoder', 'Alpha VideoEncoder runtime error:', e);
          }
        });
        alphaEncoder.configure(alphaConfig);
      }
      logExport('WebCodecs', 'VideoEncoder instance configured successfully.');

      var videoLayers = (ps.layers || []).filter(function(l) { return l.type === 'video' && !l.hidden; });
      for (var vi = 0; vi < videoLayers.length; vi++) {
        if (window.getOrLoadLayerMedia) {
          var m = window.getOrLoadLayerMedia(videoLayers[vi]);
          if (m && m.el && m.el.tagName === 'VIDEO') {
            try { m.el.pause(); m.el.playbackRate = 1.0; } catch (_) {}
          }
        }
      }

      // Precompute beat-aligned keyframe frames (2s max GOP + smart keyframe on beatmarks/layer cuts >= 1.0s apart)
      // Keeps GOP short for fast seeking & smooth hardware decoding while aligning keyframes with cuts.
      var maxGopFrames = Math.max(30, Math.round(fps * 2));
      var minCutFrames = Math.max(12, Math.round(fps * 1.0));
      var cutFrameSet = Object.create(null);
      if (Array.isArray(ps.beatmarks)) {
        for (var bmi = 0; bmi < ps.beatmarks.length; bmi++) {
          var bmf = Math.round(parseFloat(ps.beatmarks[bmi]) * fps);
          if (bmf > 0 && bmf < totalFrames) cutFrameSet[bmf] = true;
        }
      }
      if (Array.isArray(ps.layers)) {
        for (var lci = 0; lci < ps.layers.length; lci++) {
          var lc = ps.layers[lci];
          if (!lc || lc.hidden || lc.type === 'audio') continue;
          var lsSec = lc.startSec !== undefined ? Number(lc.startSec) : ((lc.startPx || 0) / pps);
          var lsf = Math.round(lsSec * fps);
          if (lsf > 0 && lsf < totalFrames) cutFrameSet[lsf] = true;
        }
      }
      var lastKeyFrameIdx = 0;

      // ── Deterministic Frame Loop (t = i/fps, NOT wall clock) ─────────────────
      logExportInfo('WebCodecs:Render', 'Starting frame loop: ' + totalFrames + ' frames @ ' + fps + 'fps (step=' + frameDurMicros + 'µs)');
      for (var i = 0; i < totalFrames; i++) {
        if (isCancelled) {
          logExportInfo('WebCodecs', 'Render cancelled at frame ' + i);
          if (nativeStream) { try { await nativeStream.abort(); } catch (_) {} nativeStream = null; }
          hideProgress();
          return true;
        }
        if (encError || streamWriteError) {
          var loopErrMsg = encError ? (encError.message || String(encError)) : (streamWriteError ? (streamWriteError.message || String(streamWriteError)) : 'unknown');
          logExportError('WebCodecs', 'Encoder/stream failed at frame ' + i + ': ' + loopErrMsg);
          if (nativeStream) { try { await nativeStream.abort(); } catch (_) {} nativeStream = null; }
          if (isHevcAlpha) {
            hevcAlphaExplicitlyFailed = true;
            showExportToastSafe('Gagal mengekspor HEVC Transparan (RGBA) pada frame ' + (i + 1) + '. Gunakan codec ProRes atau turunkan resolusi.', 4200, 'error');
            hideProgress();
            return false;
          }
          lastWebCodecsFallbackReason = 'FFmpeg.wasm digunakan karena encoder GPU mengalami error pada frame ' + (i + 1) + '.';
          return false;
        }

        var t = i / fps; // EXACT - never performance.now()

        await prepareFrameAtTime(t, ps.layers || [], pps);
        renderExportFrame(frameTarget, exportCanvas, ps, t, i, fps, totalDur, isHevcAlpha);
        updateProgressPreview(exportCanvas);

        // Non-blocking GPU event-loop backpressure:
        // - Firefox: <= 1 (Gecko MediaThread IPC drops/blanks frames if overloaded)
        // - Mobile Android/iOS: <= 2 (prevents MediaCodec hardware surface pool exhaustion)
        // - Desktop Chrome/Edge/Safari: <= 4
        var maxEncQueue = isFirefox ? 1 : (isMobileExport ? 2 : 4);
        while ((encoder.encodeQueueSize > maxEncQueue || (alphaEncoder && alphaEncoder.encodeQueueSize > maxEncQueue)) && !encError && !isCancelled) {
          await new Promise(function(r) { setTimeout(r, 4); });
        }
        if (encError || isCancelled) break;

        var frameTs = Math.max(lastTs + 1, Math.round((i / fps) * 1000000));
        lastTs = frameTs;

        var sinceKey = i - lastKeyFrameIdx;
        var isKey = forceAllIntra || (i === 0) || (sinceKey >= maxGopFrames) || (Boolean(cutFrameSet[i]) && sinceKey >= minCutFrames);
        if (isKey) lastKeyFrameIdx = i;

        if (isHevcAlpha) {
          try {
            var srcRgba = exportCtx.getImageData(0, 0, baseW, baseH).data;
            window.FishHevcAlphaMuxer.splitRgbaBuffers(srcRgba, baseRgbaBuf, alphaRgbaBuf);
            var baseVf = new VideoFrame(baseRgbaBuf, {
              format: 'RGBA',
              codedWidth: baseW,
              codedHeight: baseH,
              timestamp: frameTs,
              duration: frameDurMicros
            });
            var alphaVf = new VideoFrame(alphaRgbaBuf, {
              format: 'RGBA',
              codedWidth: baseW,
              codedHeight: baseH,
              timestamp: frameTs,
              duration: frameDurMicros
            });
            try {
              encoder.encode(baseVf, { keyFrame: isKey });
              alphaEncoder.encode(alphaVf, { keyFrame: isKey });
            } finally {
              baseVf.close();
              alphaVf.close();
            }
          } catch (hevcAlphaErr) {
            logExportError('WebCodecs:Encode', 'HEVC RGBA encode threw at frame ' + i + ':', hevcAlphaErr);
            encError = hevcAlphaErr;
            break;
          }
        } else {
          var vFrame = null;
          try {
            if (isFirefox && exportCtx) {
              // Firefox Gecko fix: snapshot immutable RGBA bytes synchronously so ctx.clearRect()
              // on frame i+1 can NEVER overwrite/blank frame i while Gecko's encoder IPC thread reads it.
              var rgbaData = exportCtx.getImageData(0, 0, baseW, baseH).data;
              vFrame = new VideoFrame(rgbaData, {
                format: 'RGBA',
                codedWidth: baseW,
                codedHeight: baseH,
                timestamp: frameTs,
                duration: frameDurMicros
              });
            } else {
              vFrame = new VideoFrame(exportCanvas, { timestamp: frameTs, duration: frameDurMicros });
            }
          } catch (vfDirectErr) {
            try {
              var bmp = await createImageBitmap(exportCanvas);
              vFrame = new VideoFrame(bmp, { timestamp: frameTs, duration: frameDurMicros });
              bmp.close();
            } catch (vfErr) {
              logExportError('WebCodecs:Frame', 'VideoFrame creation error at frame ' + i + ':', vfErr);
              encError = vfErr;
              break;
            }
          }

          try {
            encoder.encode(vFrame, { keyFrame: isKey });
          } catch (encodeErr) {
            logExportError('WebCodecs:Encode', 'encoder.encode threw at frame ' + i + ':', encodeErr);
            encError = encodeErr;
          }
          vFrame.close();
        }


        var pct = 3 + Math.round((i / totalFrames) * 86);
        updateProgress(pct, 'Frame ' + (i + 1) + ' / ' + totalFrames, onProgress);
        if (i === 0) {
          logExportInfo('WebCodecs:Render', 'Frame 0/' + totalFrames + ' submitted (forced keyframe)');
        } else if (i % Math.max(1, Math.min(60, Math.round(fps))) === 0 || i === totalFrames - 1) {
          logExportInfo('WebCodecs:Render', 'Frame ' + (i + 1) + '/' + totalFrames + ' (' + Math.round(((i + 1) / totalFrames) * 100) + '%) | t=' + t.toFixed(2) + 's | queue=' + encoder.encodeQueueSize + ' | chunks=' + chunksCount + ' | encoded=' + (totalBytesEncoded / 1024 / 1024).toFixed(2) + ' MB');
        }
        if (i % 8 === 0) await new Promise(function(r) { setTimeout(r, 0); });
      }

      if (isCancelled) {
        logExportInfo('WebCodecs', 'Export cancelled by user');
        if (nativeStream) { try { await nativeStream.abort(); } catch (_) {} nativeStream = null; }
        hideProgress();
        return true;
      }
      if (encError || streamWriteError) {
        var preFinErrMsg = encError ? (encError.message || String(encError)) : (streamWriteError ? (streamWriteError.message || String(streamWriteError)) : 'unknown');
        logExportError('WebCodecs', 'Encoder/stream failed before finalize: ' + preFinErrMsg);
        if (nativeStream) { try { await nativeStream.abort(); } catch (_) {} nativeStream = null; }
        if (isHevcAlpha) {
          hevcAlphaExplicitlyFailed = true;
          showExportToastSafe('Gagal mengekspor HEVC Transparan (RGBA). Gunakan codec ProRes atau turunkan resolusi.', 4200, 'error');
          hideProgress();
          return false;
        }
        lastWebCodecsFallbackReason = 'FFmpeg.wasm digunakan karena encoder GPU mengalami error sebelum finalisasi.';
        return false;
      }

      updateProgress(90, 'Flushing video...', onProgress);
      logExportInfo('WebCodecs:Flush', 'Flushing VideoEncoder (' + chunksCount + ' chunks received, totalFrames=' + totalFrames + ')...');
      try {
        var chunksAtFlushStart = chunksCount;
        var chunksExpected = Math.max(totalFrames, chunksAtFlushStart);

        var flushDone = false;
        var flushPollInterval = setInterval(function() {
          if (flushDone) { clearInterval(flushPollInterval); return; }
          var drained   = chunksCount - chunksAtFlushStart;
          var remaining = Math.max(0, chunksExpected - chunksCount);
          var flushPct  = remaining > 0
            ? 90 + Math.round((drained / (drained + remaining)) * 4)
            : 94;
          updateProgress(Math.min(94, flushPct), 'Flushing video...', onProgress);
        }, 200);

        var safetyTimer = new Promise(function(_, reject) {
          setTimeout(function() { reject(new Error('encoder.flush() safety timeout after 300s')); }, 300000);
        });

        try {
          var flushPromise = alphaEncoder
            ? Promise.all([encoder.flush(), alphaEncoder.flush()])
            : encoder.flush();
          await Promise.race([flushPromise, safetyTimer]);
          if (isHevcAlpha) {
            drainPairedAlphaChunks();
          }
        } finally {
          flushDone = true;
          clearInterval(flushPollInterval);
        }
        try { encoder.close(); } catch (_) {}
        if (alphaEncoder) { try { alphaEncoder.close(); } catch (_) {} }

        logExport('WebCodecs:Flush', 'VideoEncoder flushed & closed. Total chunks: ' + chunksCount + '.');
      } catch (flushErr) {
        logExportError('WebCodecs:Flush', 'Encoder flush failed:', flushErr);
        if (nativeStream) { try { await nativeStream.abort(); } catch (_) {} nativeStream = null; }
        if (isHevcAlpha) {
          hevcAlphaExplicitlyFailed = true;
          showExportToastSafe('Gagal menyelesaikan encoding HEVC Transparan (RGBA). Gunakan codec ProRes.', 4200, 'error');
          hideProgress();
          return false;
        }
        lastWebCodecsFallbackReason = 'FFmpeg.wasm digunakan karena flush encoder GPU gagal.';
        return false;
      }


      if (hasAudio && hasPreEncodedWebCodecsAudio && preEncodedAudioChunks && preEncodedAudioChunks.length > 0) {
        // Flush any trailing audio chunks remaining after the last video frame
        try {
          while (nextAudioChunkIdx < preEncodedAudioChunks.length) {
            var remAc = preEncodedAudioChunks[nextAudioChunkIdx++];
            muxer.addAudioChunkRaw(remAc.data, remAc.type, remAc.ts, remAc.dur, remAc.meta);
          }
          audioEncodedSuccessfully = true;
          logExport('WebCodecs:Audio', 'Interleaved audio muxing complete (' + preEncodedAudioChunks.length + ' chunks).');
        } catch (remErr) {
          logExportWarn('WebCodecs:Audio', 'Error flushing trailing audio chunks:', remErr);
          showAudioExportErrorToastOnce();
        }
        preEncodedAudioChunks = null;
      }

      updateProgress(95, 'Finalizing MP4...', onProgress);
      await new Promise(function(r) { setTimeout(r, 0); });
      logExportInfo('WebCodecs:Muxer', 'Finalizing Mp4Muxer container...');
      muxer.finalize();
      if (nativeStream) {
        await streamWriteChain;
        if (streamWriteError) {
          try { await nativeStream.abort(); } catch (_) {}
          nativeStream = null;
          throw streamWriteError;
        }
        var streamedPath = await nativeStream.close();
        nativeStream = null;
        muxer.target = null;
        audioResult = null;
        logExport('WebCodecs:Stream', 'Streamed MP4 saved directly to disk: ' + streamedPath);
        updateProgress(100, 'Complete!', onProgress);
        setTimeout(hideProgress, 600);
        return true;
      }
      var videoBuffer = muxer.target.buffer;
      muxer.target = null;
      if (isHevcAlpha && window.FishHevcAlphaMuxer) {
        videoBuffer = window.FishHevcAlphaMuxer.patchContainerForHevcAlpha(videoBuffer);
      }
      var wcMimeType = isHevcAlpha ? 'video/quicktime' : 'video/mp4';
      var wcExt = isHevcAlpha ? '.mov' : '.mp4';
      logExport('WebCodecs:Muxer', 'Mp4Muxer finalized! Container size: ' + (videoBuffer.byteLength / 1024 / 1024).toFixed(2) + ' MB');
      var finalBlob   = null;

      if (audioEncodedSuccessfully) {
        // Audio already muxed inside videoBuffer via WebCodecs AAC/Opus
        finalBlob = new Blob([videoBuffer], { type: wcMimeType });
      } else if (hasAudio && canFfmpegMerge && audioResult && audioResult.wavBlob && audioResult.wavBlob.size > 100 && (Boolean(window.OFTSNative && window.OFTSNative.ffmpeg) || videoBuffer.byteLength < 180 * 1024 * 1024)) {
        var ffmpegOk = false;
        var ffmpegRef = null;
        var tmpInVid = isHevcAlpha ? 'v_temp.mov' : 'v_temp.mp4';
        var tmpOutVid = isHevcAlpha ? 'out_merged.mov' : 'out_merged.mp4';
        try {
          updateProgress(97, 'Merging audio into container...', onProgress);
          logExportInfo('WebCodecs:AudioMerge', 'Merging AAC audio via fast FFmpeg remux (-c:v copy -c:a aac)...');
          ffmpegRef = await getFFmpeg();
          try { await ffmpegRef.FS('unlink', tmpInVid); } catch (_) {}
          try { await ffmpegRef.FS('unlink', 'a_temp.wav'); } catch (_) {}
          try { await ffmpegRef.FS('unlink', tmpOutVid); } catch (_) {}
          await ffmpegRef.FS('writeFile', tmpInVid, new Uint8Array(videoBuffer));
          await ffmpegRef.FS('writeFile', 'a_temp.wav', new Uint8Array(await audioResult.wavBlob.arrayBuffer()));
          var remuxArgs = ['-v', 'error', '-i', tmpInVid, '-i', 'a_temp.wav', '-c:v', 'copy'];
          if (isHevcAlpha) remuxArgs.push('-vtag', 'hvc1');
          remuxArgs.push('-c:a', 'aac', '-b:a', '192k', '-strict', '-2', '-shortest', tmpOutVid);
          await ffmpegRef.run.apply(ffmpegRef, remuxArgs);
          var merged = await ffmpegRef.FS('readFile', tmpOutVid);
          if (merged && merged.length > 0) {
            var mergedBuf = isHevcAlpha && window.FishHevcAlphaMuxer
              ? window.FishHevcAlphaMuxer.patchContainerForHevcAlpha(merged)
              : merged.buffer;
            finalBlob = new Blob([mergedBuf], { type: wcMimeType });
            ffmpegOk = true;
            logExport('WebCodecs:AudioMerge', 'Audio merge complete! Final file size: ' + (finalBlob.size / 1024 / 1024).toFixed(2) + ' MB');
          }
        } catch (mergeErr) {
          logExportWarn('WebCodecs:AudioMerge', 'Audio merge via FFmpeg failed:', mergeErr);
        } finally {
          if (ffmpegRef && typeof ffmpegRef.FS === 'function') {
            try { await ffmpegRef.FS('unlink', tmpInVid); } catch (_) {}
            try { await ffmpegRef.FS('unlink', 'a_temp.wav'); } catch (_) {}
            try { await ffmpegRef.FS('unlink', tmpOutVid); } catch (_) {}
          }
        }
        if (!ffmpegOk) {
          // Do NOT throw away 100%-completed GPU video encode just to re-encode on CPU FFmpeg and fail audio again
          logExportWarn('WebCodecs', 'Audio merge failed; preserving completed WebCodecs video encode and notifying user.');
          showAudioExportErrorToastOnce();
          finalBlob = new Blob([videoBuffer], { type: wcMimeType });
        }
      } else {
        if (hasAudio && !audioEncodedSuccessfully) {
          showAudioExportErrorToastOnce();
        }
        finalBlob = new Blob([videoBuffer], { type: wcMimeType });
      }
      videoBuffer = null;
      audioResult = null;
      baseRgbaBuf = null;
      alphaRgbaBuf = null;

      var outFileName = sanitizeName(customName || ps.name) + wcExt;
      logExport('WebCodecs:Download', 'Triggering file download: ' + outFileName + ' (' + (finalBlob.size / 1024 / 1024).toFixed(2) + ' MB)');
      updateProgress(100, 'Complete!', onProgress);
      triggerDownload(finalBlob, outFileName);
      setTimeout(hideProgress, 600);
      return true;

    } catch (err) {
      logExportError('WebCodecs', 'Fatal error in exportViaWebCodecs:', err);
      if (nativeStream) {
        try { await nativeStream.abort(); } catch (_) {}
        nativeStream = null;
      }
      if (isHevcAlpha) {
        hevcAlphaExplicitlyFailed = true;
        showExportToastSafe('Gagal mengekspor HEVC Transparan (RGBA): ' + (err && err.message ? err.message : 'kesalahan encoder'), 4200, 'error');
        hideProgress();
        return false;
      }
      lastWebCodecsFallbackReason = 'FFmpeg.wasm digunakan karena WebCodecs mengalami kendala (' + (err && err.message ? err.message : 'runtime error') + ').';
      return false;
    } finally {
      window.isExporting = false;
      if (encoder) {
        try { if (encoder.state !== 'closed') encoder.close(); } catch (_) {}
        encoder = null;
      }
      if (alphaEncoder) {
        try { if (alphaEncoder.state !== 'closed') alphaEncoder.close(); } catch (_) {}
        alphaEncoder = null;
      }
      if (nativeStream) {
        try { await nativeStream.abort(); } catch (_) {}
        nativeStream = null;
      }
      baseChunkQueue = null;
      alphaChunkQueue = null;
      preEncodedAudioChunks = null;
      audioResult = null;
      baseRgbaBuf = null;
      alphaRgbaBuf = null;
      if (window.OFTSNative && typeof window.OFTSNative.keepScreenOn === 'function') {
        window.OFTSNative.keepScreenOn(false);
      }
      if (exportCanvas) {
        exportCanvas.width = 1;
        exportCanvas.height = 1;
        try { if (exportCanvas.parentNode) exportCanvas.parentNode.removeChild(exportCanvas); } catch (_) {}
        exportCanvas = null;
      }
      disposeExportFrameTarget(frameTarget);
      resetLayersTransientRenderState(ps.layers || []);
      try {
        if (typeof window.redrawComposition === 'function') window.redrawComposition('exportFinished');
      } catch (_) {}
    }
  }

  // -- PATH 2: FFmpeg.wasm frame sequence (ProRes 4444 / 422 MOV & H.264 CPU fallback) --
  async function exportViaFFmpeg(options) {
    var preset     = options.preset     || 'normal';
    var customName = options.customName || '';
    var onProgress = options.onProgress;
    var reqCodec   = String(options.codec || 'h264').toLowerCase();
    var isProres   = (reqCodec === 'prores');
    var isAlpha    = isProres && Boolean(options.transparent);

    logExportInfo('FFmpeg', 'Starting FFmpeg pipeline (codec=' + (isProres ? (isAlpha ? 'ProRes 4444 RGBA' : 'ProRes 422 HQ') : 'H.264') + ')...');
    if (typeof window.renderCanvasFrame !== 'function') {
      logExportError('FFmpeg', 'renderCanvasFrame not available');
      window.isExporting = false;
      hideProgress();
      return;
    }

    if (!Boolean((window.OFTSNative && window.OFTSNative.ffmpeg) || typeof WebAssembly === 'object')) {
      logExportError('FFmpeg', 'WebAssembly / FFmpeg is not supported in this browser or device');
      window.isExporting = false;
      hideProgress();
      var unsupportedMsg = 'Browser atau perangkat ini tidak mendukung WebAssembly / FFmpeg untuk export video.';
      if (typeof window.showEditorToast === 'function') window.showEditorToast(unsupportedMsg, 3500, 'error');
      else alert(unsupportedMsg);
      return;
    }

    var honestFallbackNote = isProres
      ? ''
      : (options.fallbackNote || (typeof VideoEncoder === 'undefined' ? 'FFmpeg.wasm digunakan karena browser ini tidak mendukung WebCodecs.' : ''));

    showProgress(
      'Exporting video',
      0,
      'Initializing...',
      honestFallbackNote
    );
    var cacheOk = await ensureVideosCached(onProgress);
    if (!cacheOk) {
      logExportWarn('FFmpeg', 'ensureVideosCached failed');
      window.isExporting = false;
      hideProgress();
      return;
    }

    var workerSession = null;
    var ffmpeg = null;
    var outContainerLabel = isProres ? 'video' : 'MP4';
    try {
      workerSession = createFfmpegWorkerSession(function (ratio) {
        if (ratio >= 0 && ratio <= 1) {
          updateProgress(72 + Math.round(ratio * 25), 'Encoding ' + outContainerLabel + ' (' + Math.round(ratio * 100) + '%)...', onProgress);
        }
      });
      if (workerSession) {
        try {
          logExportInfo('FFmpeg', 'Initializing background FFmpeg Web Worker...');
          await workerSession.init();
          logExport('FFmpeg', 'Background FFmpeg Web Worker ready.');
        } catch (workerInitErr) {
          logExportWarn('FFmpeg', 'Web Worker init failed, falling back to main-thread FFmpeg:', workerInitErr);
          workerSession.terminate();
          workerSession = null;
        }
      }
      if (!workerSession) {
        logExportInfo('FFmpeg', 'Loading FFmpeg core...');
        ffmpeg = await getFFmpeg();
        if (ffmpeg && typeof ffmpeg.setLogger === 'function') {
          ffmpeg.setLogger(function(m) {
            if (m && m.message && !m.message.startsWith('frame=')) {
              console.log('%c[FishExport:FFmpegCore]', 'color:#94a3b8;', m.message);
            }
          });
        }
        logExport('FFmpeg', 'FFmpeg loaded successfully.');
      }
    } catch (err) {
      if (workerSession) {
        workerSession.terminate();
        workerSession = null;
      }
      window.isExporting = false;
      if (isCancelled) { hideProgress(); return; }
      logExportError('FFmpeg', 'Failed to load FFmpeg WebAssembly:', err);
      hideProgress();
      var loadErrMsg = 'Gagal memuat modul FFmpeg. Periksa koneksi atau gunakan codec H.264.';
      if (typeof window.showEditorToast === 'function') window.showEditorToast(loadErrMsg, 3500, 'error');
      else alert(loadErrMsg);
      return;
    }
    if (isCancelled) {
      if (workerSession) workerSession.terminate();
      logExportInfo('FFmpeg', 'Cancelled by user');
      hideProgress();
      return;
    }

    var ps          = window.currentProjectState || {};
    var fps         = parseInt(ps.fps || 60, 10);
    var totalDur    = Math.max(0.5, typeof window.getProjectTotalDuration === 'function' ? window.getProjectTotalDuration() : (ps.defaultDuration || 5));
    var totalFrames = Math.max(1, Math.round(totalDur * fps));
    var frameTarget = resolveExportFrameTarget(options, ps, fps);
    var baseW = frameTarget.outW, baseH = frameTarget.outH;
    var pps   = window.currentPixelsPerSecond || 80;
    var includeAudio = options.includeAudio !== false;

    logExportInfo('FFmpeg', 'Exporting ' + totalFrames + ' frames @ ' + fps + 'fps (' + baseW + 'x' + baseH + ', ' + totalDur.toFixed(2) + 's, preset=' + preset + ')');
    window.isExporting = true;
    resetLayersTransientRenderState(ps.layers || []);

    var exportCanvas = null;
    var created = [];
    var hasAudio = false;
    var outFsName = isProres ? 'output.mov' : 'output.mp4';

    try {
      updateProgress(5, 'Mixing audio...', onProgress);
      var audioResult = null;
      if (includeAudio) {
        try {
          audioResult = await mixAudioBuffer(totalDur);
        } catch (aErr) {
          lastAudioMixFailed = true;
          logExportWarn('FFmpeg:Audio', 'Audio mix error:', aErr);
        }
        if (lastAudioMixFailed) {
          showAudioExportErrorToastOnce();
        }
      }
      var wavBlob = audioResult ? (audioResult.wavBlob || audioResult) : null;
      if (wavBlob && wavBlob.size > 100) {
        try {
          var wavBytes = new Uint8Array(await wavBlob.arrayBuffer());
          if (workerSession) {
            await workerSession.writeFile('audio.wav', wavBytes);
          } else {
            await ffmpeg.FS('writeFile', 'audio.wav', wavBytes);
          }
          hasAudio = true;
          logExportInfo('FFmpeg:Audio', 'Audio written to virtual FS: audio.wav (' + (wavBlob.size / 1024).toFixed(1) + ' KB)');
        } catch (_) {
          showAudioExportErrorToastOnce();
        }
      }
      if (isCancelled) {
        if (workerSession) workerSession.terminate();
        logExportInfo('FFmpeg', 'Cancelled by user');
        hideProgress();
        return;
      }

      exportCanvas = document.createElement('canvas');
      exportCanvas.width  = baseW;
      exportCanvas.height = baseH;
      var exportAlphaCtx = isAlpha
        ? exportCanvas.getContext('2d', { alpha: true, willReadFrequently: true })
        : null;
      var useFastRleTga = Boolean(
        isAlpha &&
        exportAlphaCtx &&
        window.FishHevcAlphaMuxer &&
        typeof window.FishHevcAlphaMuxer.encodeRgbaToRleTga === 'function'
      );
      var tgaScratchBuf = useFastRleTga ? new Uint8Array(18 + baseW * baseH * 5) : null;

      var jpegQuality = (preset === 'detail') ? 0.98 : ((preset === 'light') ? 0.95 : 0.97);
      var frameExt = isAlpha ? (useFastRleTga ? '.tga' : '.png') : '.jpg';
      var frameMime = isAlpha ? 'image/png' : 'image/jpeg';

      logExportInfo('FFmpeg:Render', 'Rendering ' + totalFrames + ' frames to ' + (isAlpha ? (useFastRleTga ? 'RLE TGA (fast lossless RGBA)' : 'PNG (lossless RGBA)') : ('JPEG (q=' + jpegQuality + ')')) + ' frame sequence in virtual FS...');
      for (var i = 0; i < totalFrames; i++) {
        if (isCancelled) {
          logExportInfo('FFmpeg', 'Cancelled during frame rendering at frame ' + i);
          tgaScratchBuf = null;
          if (workerSession) {
            workerSession.terminate();
          } else if (ffmpeg && typeof ffmpeg.FS === 'function') {
            created.forEach(function(f) { try { ffmpeg.FS('unlink', f); } catch (_) {} });
            if (hasAudio) try { ffmpeg.FS('unlink', 'audio.wav'); } catch (_) {}
          }
          hideProgress();
          return;
        }

        var t = i / fps; // deterministic

        await prepareFrameAtTime(t, ps.layers || [], pps);
        renderExportFrame(frameTarget, exportCanvas, ps, t, i, fps, totalDur, isAlpha);
        updateProgressPreview(exportCanvas);

        var bytes;
        if (useFastRleTga) {
          var rawRgba = exportAlphaCtx.getImageData(0, 0, baseW, baseH).data;
          var tgaSub = window.FishHevcAlphaMuxer.encodeRgbaToRleTga(rawRgba, baseW, baseH, tgaScratchBuf);
          bytes = new Uint8Array(tgaSub);
        } else {
          var blob  = await new Promise(function(r) {
            if (isAlpha) exportCanvas.toBlob(r, frameMime);
            else exportCanvas.toBlob(r, frameMime, jpegQuality);
          });
          if (!blob) throw new Error('Gagal membuat frame ' + (i + 1) + ' untuk FFmpeg');
          bytes = new Uint8Array(await blob.arrayBuffer());
        }
        var name  = 'frame_' + String(i).padStart(5, '0') + frameExt;
        if (workerSession) {
          await workerSession.writeFile(name, bytes);
        } else {
          await ffmpeg.FS('writeFile', name, bytes);
          created.push(name);
        }

        var pct = 10 + Math.round((i / totalFrames) * 60);
        updateProgress(pct, 'Frame ' + (i + 1) + ' / ' + totalFrames, onProgress);
        if (i === 0) {
          logExportInfo('FFmpeg:Render', 'Frame 0/' + totalFrames + ' written to FS');
        } else if (i % Math.max(1, Math.round(totalFrames / 5)) === 0 || i === totalFrames - 1) {
          logExportInfo('FFmpeg:Render', 'Frame ' + (i + 1) + '/' + totalFrames + ' (' + Math.round(((i + 1) / totalFrames) * 100) + '%) written to FS');
        }
        if (i % 3 === 0) await new Promise(function(r) { setTimeout(r, 0); });
      }
      tgaScratchBuf = null;

      if (isCancelled) {
        if (workerSession) {
          workerSession.terminate();
        } else if (ffmpeg && typeof ffmpeg.FS === 'function') {
          created.forEach(function(f) { try { ffmpeg.FS('unlink', f); } catch (_) {} });
          if (hasAudio) try { ffmpeg.FS('unlink', 'audio.wav'); } catch (_) {}
        }
        hideProgress();
        return;
      }

      var outMimeType = isProres ? 'video/quicktime' : 'video/mp4';
      var outFileExt = isProres ? '.mov' : '.mp4';

      updateProgress(71, 'Encoding ' + outContainerLabel + '...', onProgress);
      await new Promise(function(r) { setTimeout(r, 16); });

      var args = [workerSession ? '-stats' : '-v', workerSession ? '-v' : 'error'];
      if (workerSession) args.push('warning');
      args.push('-framerate', String(fps), '-i', 'frame_%05d' + frameExt);
      if (hasAudio) args.push('-i', 'audio.wav');

      if (isProres) {
        // prores_aw is ~8x faster than prores_ks in WASM while preserving full 10-bit yuva444p10le / yuv422p10le quality
        args.push(
          '-c:v', 'prores_aw',
          '-profile:v', isAlpha ? '4' : '3',
          '-vendor', 'apl0',
          '-r', String(fps), '-vsync', 'cfr',
          '-pix_fmt', isAlpha ? 'yuva444p10le' : 'yuv422p10le'
        );
      } else {
        var ffTargetBps = computeExportVideoBitrate(preset, baseW, baseH, fps, totalDur, 'avc');
        var ffTargetK = Math.max(1500, Math.round(ffTargetBps / 1000)) + 'k';
        var ffMaxBps = Math.min(80000000, Math.round(ffTargetBps * 1.4));
        var ffMaxK = Math.max(1500, Math.round(ffMaxBps / 1000)) + 'k';
        var ffBufK = Math.max(3000, Math.round((ffMaxBps * 2) / 1000)) + 'k';
        var ffPreset = (preset === 'light') ? 'superfast' : 'veryfast';
        var ffGop = String(Math.max(30, Math.round(fps * 2)));
        args.push(
          '-c:v', 'libx264', '-profile:v', 'high', '-r', String(fps), '-vsync', 'cfr',
          '-g', ffGop, '-bf', '0',
          '-b:v', ffTargetK, '-maxrate', ffMaxK, '-bufsize', ffBufK,
          '-preset', ffPreset,
          '-movflags', '+faststart', '-pix_fmt', 'yuv420p'
        );
      }
      if (hasAudio) args.push('-c:a', 'aac', '-b:a', '192k', '-shortest');
      args.push(outFsName);

      logExportInfo('FFmpeg:Encode', 'Executing command: ffmpeg ' + args.join(' '));

      var outBlob = null;
      if (workerSession) {
        var outArrayBuf = await workerSession.run(args, outFsName, totalFrames);
        workerSession.terminate();
        workerSession = null;
        if (isCancelled) {
          hideProgress();
          return;
        }
        updateProgress(98, 'Finalizing...', onProgress);
        outBlob = new Blob([outArrayBuf], { type: outMimeType });
      } else {
        ffmpeg.setProgress(function(p) {
          var ratio = p.ratio;
          if (ratio >= 0 && ratio <= 1) {
            updateProgress(72 + Math.round(ratio * 24), 'Encoding ' + outContainerLabel + ' (' + Math.round(ratio * 100) + '%)...', onProgress);
          }
        });

        try {
          await ffmpeg.run.apply(ffmpeg, args);
        } catch (encErr) {
          var isExit0 = encErr && (encErr.status === 0 || String(encErr).includes('exit(0)'));
          var hasOut  = false;
          try { var testOut = await ffmpeg.FS('readFile', outFsName); if (testOut && testOut.length > 0) hasOut = true; } catch (_) {}
          if (!isExit0 && !hasOut) throw encErr;
        }

        if (isCancelled) {
          for (var ci = 0; ci < created.length; ci++) { try { await ffmpeg.FS('unlink', created[ci]); } catch (_) {} }
          if (hasAudio) try { await ffmpeg.FS('unlink', 'audio.wav'); } catch (_) {}
          try { await ffmpeg.FS('unlink', outFsName); } catch (_) {}
          hideProgress();
          return;
        }

        updateProgress(98, 'Finalizing...', onProgress);
        var out  = await ffmpeg.FS('readFile', outFsName);
        outBlob = new Blob([out.buffer], { type: outMimeType });

        for (var cj = 0; cj < created.length; cj++) { try { await ffmpeg.FS('unlink', created[cj]); } catch (_) {} }
        if (hasAudio) try { await ffmpeg.FS('unlink', 'audio.wav'); } catch (_) {}
        try { await ffmpeg.FS('unlink', outFsName); } catch (_) {}
      }

      var outFileName = sanitizeName(customName || ps.name) + outFileExt;
      logExport('FFmpeg:Complete', 'Export finished! File size: ' + (outBlob.size / 1024 / 1024).toFixed(2) + ' MB | Download: ' + outFileName);
      updateProgress(100, 'Complete!', onProgress);
      triggerDownload(outBlob, outFileName);
      setTimeout(hideProgress, 600);

    } catch (err) {
      if (workerSession) {
        workerSession.terminate();
        workerSession = null;
      } else if (ffmpeg && typeof ffmpeg.FS === 'function') {
        for (var ck = 0; ck < created.length; ck++) { try { ffmpeg.FS('unlink', created[ck]); } catch (_) {} }
        if (hasAudio) try { ffmpeg.FS('unlink', 'audio.wav'); } catch (_) {}
        try { ffmpeg.FS('unlink', outFsName); } catch (_) {}
      }
      if (isCancelled) {
        hideProgress();
        return;
      }
      logExportError('FFmpeg', 'Fatal error:', err);
      hideProgress();
      showExportToastSafe('Gagal mengekspor video: ' + (err && err.message ? err.message : String(err)), 4000, 'error');
    } finally {
      if (workerSession) {
        workerSession.terminate();
        workerSession = null;
      }
      if (exportCanvas) {
        exportCanvas.width = 1;
        exportCanvas.height = 1;
        try { if (exportCanvas.parentNode) exportCanvas.parentNode.removeChild(exportCanvas); } catch (_) {}
        exportCanvas = null;
      }
      window.isExporting = false;
      disposeExportFrameTarget(frameTarget);
      resetLayersTransientRenderState(ps.layers || []);
      try {
        if (typeof window.redrawComposition === 'function') window.redrawComposition('exportFinished');
      } catch (_) {}
    }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // PUBLIC API
  // ─────────────────────────────────────────────────────────────────────────────
  async function doExport(options) {
    options = options || {};
    var ps  = window.currentProjectState || {};
    var dims = getProjectDims();
    var fps = parseInt(ps.fps || 60, 10);
    var totalDur = Math.max(0.5, typeof window.getProjectTotalDuration === 'function' ? window.getProjectTotalDuration() : (ps.defaultDuration || 5));
    var totalFrames = Math.max(1, Math.round(totalDur * fps));

    console.log('%c[FishExport] 🎬 EXPORT STARTED', 'background:#059669;color:#ffffff;font-size:13px;font-weight:bold;padding:4px 8px;border-radius:4px;');
    logExportInfo('Init', 'Project: "' + (ps.name || 'Untitled') + '" | Resolution: ' + dims.w + 'x' + dims.h + ' (' + (ps.resolution || '1080p') + ' ' + (ps.aspectRatio || '16:9') + ') | FPS: ' + fps + ' | Duration: ' + totalDur.toFixed(2) + 's (' + totalFrames + ' frames)');
    logExportInfo('Init', 'Layers: ' + (ps.layers ? ps.layers.length : 0) + ' total | Preset: ' + (options.preset || 'normal'));

    if (window.isExporting) {
      logExportWarn('Init', 'Export already in progress. Aborting duplicate request.');
      return;
    }

    // Check if any layer background removal errored or is pending / processing
    if (window.FishBgRemovalEngine) {
      var findErroredMatting = function(layers) {
        if (!Array.isArray(layers)) return null;
        for (var ei = 0; ei < layers.length; ei++) {
          var el = layers[ei];
          if (!el || el.hidden) continue;
          if (window.FishBgRemovalEngine.isLayerMattingActive(el) && el._bgRemovalError) {
            return el;
          }
          if (Array.isArray(el.layers)) {
            var nested = findErroredMatting(el.layers);
            if (nested) return nested;
          }
        }
        return null;
      };
      var errMattingLayer = ps.layers ? findErroredMatting(ps.layers) : null;
      if (errMattingLayer) {
        var errMattingMsg = 'AI Background Removal gagal pada layer "' + (errMattingLayer.name || 'Media') + '". Matikan efek Remove BG pada layer tersebut atau coba lagi.';
        showExportToastSafe(errMattingMsg, 4000, 'error');
        logExportWarn('Init', errMattingMsg);
        return;
      }

      var isPending = (typeof window.FishBgRemovalEngine.hasPendingTasks === 'function')
        ? window.FishBgRemovalEngine.hasPendingTasks()
        : (window.FishBgRemovalEngine.getActiveTasks ? window.FishBgRemovalEngine.getActiveTasks().some(function(t) { return !t.cancelled && t.status !== 'done' && t.status !== 'error'; }) : false);

      if (!isPending && ps.layers) {
        var checkLayersPending = function(layers) {
          for (var i = 0; i < layers.length; i++) {
            var l = layers[i];
            if (!l || l.hidden) continue;
            if (window.FishBgRemovalEngine.isLayerMattingActive(l) && !l._bgRemovalError) {
              if (l.type === 'video') {
                if (!l._extractComplete) {
                  window.FishBgRemovalEngine.processLayer(l);
                  return true;
                }
              } else if (!window.FishBgRemovalEngine.getPhotoCutout(l)) {
                window.FishBgRemovalEngine.processLayer(l);
                return true;
              }
            }
            if (Array.isArray(l.layers) && checkLayersPending(l.layers)) return true;
          }
          return false;
        };
        isPending = checkLayersPending(ps.layers);
      }

      if (isPending) {
        var toastMsg = 'Please wait until all layers are processed';
        showExportToastSafe(toastMsg, 2600, 'info');
        logExportWarn('Init', toastMsg);
        return;
      }
    }

    isCancelled = false;
    audioErrorToastShown = false;
    lastAudioMixFailed = false;
    lastWebCodecsFallbackReason = '';
    hevcAlphaExplicitlyFailed = false;

    var reqCodecNorm = String(options.codec || 'h264').toLowerCase();
    var isProresReq = (reqCodecNorm === 'prores');
    var isHevcReq = (reqCodecNorm === 'h265' || reqCodecNorm === 'hevc');
    var isTransparentReq = Boolean(options.transparent) && (isProresReq || isHevcReq);
    options = Object.assign({}, options, { transparent: isTransparentReq });

    resetLayersTransientRenderState(ps.layers || []);

    // Show export progress modal immediately (0ms latency) before GPU capability probing or WASM load
    showProgress('Exporting video', 0, 'Initializing encoder...');
    await new Promise(function(r) { setTimeout(r, 0); });
    if (isCancelled) {
      resetLayersTransientRenderState(ps.layers || []);
      hideProgress();
      return;
    }

    if (isProresReq) {
      logExportInfo('Pipeline', 'ProRes selected -> routing directly to FFmpeg ProRes (' + (isTransparentReq ? '4444 RGBA' : '422 HQ') + ') pipeline...');
      try {
        await exportViaFFmpeg(options);
        logExport('Pipeline', '✅ FFmpeg ProRes export finished successfully.');
      } catch (prErr) {
        logExportError('Pipeline', 'FFmpeg ProRes export failed:', prErr);
        hideProgress();
        showExportToastSafe('Gagal mengekspor video ProRes. Coba preset lain.', 3800, 'error');
      } finally {
        resetLayersTransientRenderState(ps.layers || []);
      }
      return;
    }

    // 1. Tier 1: WebCodecs + Mp4Muxer deterministic frame-by-frame (.mp4 / HEVC RGBA .mov)
    var handled = false;
    logExportInfo('Pipeline', 'Attempting Tier 1: GPU WebCodecs + Mp4Muxer...');
    try {
      handled = await exportViaWebCodecs(options);
    } catch (wcErr) {
      lastWebCodecsFallbackReason = 'FFmpeg.wasm digunakan karena WebCodecs mengalami kendala (' + (wcErr && wcErr.message ? wcErr.message : 'exception') + ').';
      logExportWarn('Pipeline', 'Tier 1 WebCodecs threw an unexpected exception: ' + (wcErr ? (wcErr.message || wcErr) : 'unknown') + '. ↳ Gracefully falling back to Tier 2: FFmpeg...');
    }

    if (handled) {
      resetLayersTransientRenderState(ps.layers || []);
      logExport('Pipeline', '✅ Tier 1 WebCodecs export finished successfully.');
      return;
    }
    if (isCancelled || hevcAlphaExplicitlyFailed) {
      resetLayersTransientRenderState(ps.layers || []);
      if (isCancelled) logExportInfo('Pipeline', 'Export cancelled by user.');
      return;
    }

    // 2. Tier 2: Universal FFmpeg CPU deterministic frame sequence (.mp4)
    if (isHevcReq && !isTransparentReq) {
      showExportToastSafe('Encoder GPU H.265 tidak mendukung resolusi/FPS ini, dialihkan ke FFmpeg H.264.', 4000, 'warn');
    }
    var fallbackOptions = Object.assign({}, options, {
      codec: 'h264',
      transparent: false,
      fallbackNote: lastWebCodecsFallbackReason
    });
    logExportWarn('Pipeline', 'ℹ️ Tier 1 WebCodecs did not complete. ↳ Gracefully falling back to Tier 2: FFmpeg (H.264 .mp4)...');
    try {
      await exportViaFFmpeg(fallbackOptions);
      logExport('Pipeline', '✅ Tier 2 FFmpeg CPU export finished successfully.');
    } catch (ffErr) {
      logExportError('Pipeline', 'Tier 2 FFmpeg failed:', ffErr);
      hideProgress();
      showExportToastSafe('Gagal mengekspor video. Coba preset atau browser lain.', 4000, 'error');
    } finally {
      resetLayersTransientRenderState(ps.layers || []);
    }
  }

  // ── Expose Global ──────────────────────────────────────────────────────────────
  window.FishExportEngine = {
    export:  doExport,
    getFFmpeg: getFFmpeg,
    mixAudioBuffer: mixAudioBuffer,
    getLayerBlob: getLayerBlob,
    decodeLayerAudio: decodeLayerAudio,
    cancel:  function() {
      isCancelled = true;
      window.isExportCancelled = true;
      window.isExporting = false;
      terminateActiveFfmpegWorker();
      if (typeof window._cancelEditorExport === 'function') {
        if (!window._isCancellingEditor) {
          window._isCancellingEditor = true;
          try { window._cancelEditorExport(); } catch (_) {}
          window._isCancellingEditor = false;
        }
      }
      cleanupExportResources();
      if (typeof window.cleanupAllStudioCaches === 'function') {
        window.cleanupAllStudioCaches('export_cancelled').catch(function() {});
      }
      setTimeout(hideProgress, 300);
    },
    cleanup: cleanupExportResources,
    get version() {
      return (typeof window !== 'undefined' && window.OFT_VERSION) ? window.OFT_VERSION : '';
    }
  };

  console.info('[FishExport-Enggine] Offline deterministic render engine ready.');
})();
