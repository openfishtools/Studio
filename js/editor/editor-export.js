/**
 * OpenFishTools Studio - Editor Export Engine
 * Manages full-resolution offscreen canvas frame rendering, PNG snapshots, ZIP image sequences,
 * MP4 WebCodecs export with Mp4Muxer / FFmpeg, Web Audio API offline mixdown, OFTS project package exporter,
 * QR modal sharing, welcome modal, and preview matting widget.
 */
(function() {
  async function getFFmpeg() {
    if (window.FishExportEngine && typeof window.FishExportEngine.getFFmpeg === 'function') {
      return await window.FishExportEngine.getFFmpeg();
    }
    if (window._cachedFFmpegInstance) return window._cachedFFmpegInstance;
    if (typeof window.ensureFFmpegScript === 'function') {
      await window.ensureFFmpegScript();
    }
    const createFn = (window.FFmpeg && window.FFmpeg.createFFmpeg) || (typeof createFFmpeg === 'function' ? createFFmpeg : null);
    if (createFn) {
      window._cachedFFmpegInstance = createFn({ log: false });
      await window._cachedFFmpegInstance.load();
      return window._cachedFFmpegInstance;
    }
    return null;
  }
  window.getFFmpeg = getFFmpeg;

  (function initExportSubsystem() {
    (function initEditorExportEngine() {
      let isExportCancelled = false;
      if (window.FishProgressModals && typeof window.FishProgressModals.ensureMounted === 'function') {
        window.FishProgressModals.ensureMounted(true);
      }

      // 1. Progress Overlay Helpers
      function drawExportProgressPreview(sourceCanvas) {
        try {
          const previewCanvas = document.getElementById('export-progress-preview-canvas');
          if (!previewCanvas) return;
          const src = sourceCanvas || document.getElementById('editor-active-canvas');
          if (!src || !src.width || !src.height) return;
          const maxDim = 420;
          const ratio = src.width / src.height;
          let tw = maxDim;
          let th = Math.max(1, Math.round(maxDim / ratio));
          if (src.height > src.width) {
            th = maxDim;
            tw = Math.max(1, Math.round(maxDim * ratio));
          }
          if (previewCanvas.width !== tw || previewCanvas.height !== th) {
            previewCanvas.width = tw;
            previewCanvas.height = th;
          }
          const ctx = previewCanvas.getContext('2d');
          if (ctx) {
            ctx.clearRect(0, 0, tw, th);
            ctx.drawImage(src, 0, 0, tw, th);
          }
        } catch (_) {}
      }
      window.drawExportProgressPreview = drawExportProgressPreview;

      function showExportProgress(title, percent = 0, stage = '') {
        window.isExporting = true;
        if (typeof document !== 'undefined') document.body.classList.add('is-exporting');
        // Stop playback immediately across both timeline and template editor!
        if (typeof pausePlayback === 'function') {
          try { pausePlayback(false); } catch (_) {}
        }
        if (window.FishTemplateEditor && typeof window.FishTemplateEditor.pause === 'function') {
          try { window.FishTemplateEditor.pause(); } catch (_) {}
        }
        if (typeof updatePlayButtonUI === 'function') {
          try { updatePlayButtonUI(); } catch (_) {}
        }

        if (window.PreviewCacheManager && typeof window.PreviewCacheManager.stopIdleWorker === 'function') {
          window.PreviewCacheManager.stopIdleWorker();
        }
        const overlay = document.getElementById('editor-export-progress-overlay');
        const titleEl = document.getElementById('export-progress-title');
        const fillEl = document.getElementById('export-progress-fill');
        const percentEl = document.getElementById('export-progress-percent');
        const stageEl = document.getElementById('export-progress-stage');
        const noteEl = document.getElementById('export-progress-note');

        if (titleEl) titleEl.textContent = title || 'Exporting video';
        if (fillEl) fillEl.style.width = `${Math.min(100, Math.max(0, percent))}%`;
        if (percentEl) percentEl.textContent = `${Math.round(percent)}%`;
        if (stageEl) stageEl.textContent = stage || '';
        if (noteEl) {
          noteEl.textContent = '';
          noteEl.classList.remove('is-visible');
        }
        if (typeof window.updateExportPreviewAndSpecs === 'function') {
          try { window.updateExportPreviewAndSpecs(); } catch (_) {}
        }
        drawExportProgressPreview(null);
        if (overlay) overlay.style.display = 'flex';

        isExportCancelled = false;
      }

      function updateExportProgress(percent, stage = null) {
        const fillEl = document.getElementById('export-progress-fill');
        const percentEl = document.getElementById('export-progress-percent');
        const stageEl = document.getElementById('export-progress-stage');

        const clamped = Math.min(100, Math.max(0, percent));
        if (fillEl) fillEl.style.width = `${clamped}%`;
        if (percentEl) percentEl.textContent = `${Math.round(clamped)}%`;
        if (stage && stageEl) stageEl.textContent = stage;
      }

      function hideExportProgress() {
        window.isExporting = false;
        if (typeof document !== 'undefined') document.body.classList.remove('is-exporting');
        const overlay = document.getElementById('editor-export-progress-overlay');
        const noteEl = document.getElementById('export-progress-note');
        if (noteEl) {
          noteEl.textContent = '';
          noteEl.classList.remove('is-visible');
        }
        if (overlay) overlay.style.display = 'none';
        if (typeof updatePlayButtonUI === 'function') {
          try { updatePlayButtonUI(); } catch (_) {}
        }
      }

      // Unified Cancel Handler (for Image Sequence, Video, and any ongoing render)
      function cancelExport() {
        console.warn('[FishExport] 🛑 User requested export cancellation');
        isExportCancelled = true;
        window.isExportCancelled = true;
        window.isExporting = false;
        if (typeof document !== 'undefined') document.body.classList.remove('is-exporting');
        if (typeof updatePlayButtonUI === 'function') {
          try { updatePlayButtonUI(); } catch (_) {}
        }

        // Cancel video export in FishExportEngine if running
        if (window.FishExportEngine && typeof window.FishExportEngine.cancel === 'function') {
          if (!window.FishExportEngine._isCancelling) {
            window.FishExportEngine._isCancelling = true;
            try { window.FishExportEngine.cancel(); } catch (_) {}
            window.FishExportEngine._isCancelling = false;
          }
        }

        // Full purge of all non-essential caches (timeline preview, extracted video frames, freeze canvases)
        if (typeof window.cleanupAllStudioCaches === 'function') {
          window.cleanupAllStudioCaches('export_cancelled').catch(() => {});
        }

        updateExportProgress(0, 'Cancelling export...');
        setTimeout(hideExportProgress, 250);
        restoreVideoPreviewAfterExport();
      }
      window._cancelEditorExport = cancelExport;

      // Cancel button
      const cancelBtn = document.getElementById('btn-export-cancel');
      if (cancelBtn && !cancelBtn._fishCancelBound) {
        cancelBtn._fishCancelBound = true;
        cancelBtn.addEventListener('click', cancelExport);
      }

      // 1.5 Video Cache & Preview Restoration Helpers
      function restoreVideoPreviewAfterExport() {
        try {
          if (typeof window.redrawComposition === 'function') {
            window.redrawComposition('exportFinished');
          }
        } catch (_) {}
      }

      async function ensureAllVideosCached() {
        if (window.VideoStreamManager && typeof window.VideoStreamManager.ensureLayersLoaded === 'function') {
          return await window.VideoStreamManager.ensureLayersLoaded(
            currentProjectState.layers || [],
            () => isExportCancelled || window.isExportCancelled
          );
        }
        return true;
      }

      function resetLayersTransientRenderState(layers) {
        if (!Array.isArray(layers)) return;
        for (let i = 0; i < layers.length; i++) {
          const l = layers[i];
          if (!l) continue;
          l._lastRenderedFrame = null;
          l._renderedExactVideoFrame = false;
          l._interpCache = null;
          if (Array.isArray(l.layers)) {
            resetLayersTransientRenderState(l.layers);
          }
        }
      }

      function seekHtmlVideoForExport(vidEl, targetSec) {
        if (!vidEl || vidEl.tagName !== 'VIDEO' || vidEl.readyState < 1) return Promise.resolve();
        const maxT = (vidEl.duration && isFinite(vidEl.duration) && vidEl.duration > 0)
          ? Math.max(0, vidEl.duration - 0.01)
          : targetSec;
        const clamped = Math.max(0, Math.min(maxT, targetSec));
        if (!vidEl.seeking && vidEl.readyState >= 2 && Math.abs((vidEl.currentTime || 0) - clamped) <= 0.008) {
          return Promise.resolve();
        }
        return new Promise((resolve) => {
          let settled = false;
          const finish = () => {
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

      async function prepareVideoFramesForTime(t, videoLayers, pps) {
        const vsm = window.VideoStreamManager;
        const allLayers = Array.isArray(videoLayers) ? videoLayers : (currentProjectState.layers || []);
        const frameFetches = [];
        for (const vl of allLayers) {
          if (!vl || vl.hidden) continue;
          if (vl.type !== 'video' && vl.type !== 'precomp') continue;
          const start = vl.startSec !== undefined ? vl.startSec : ((vl.startPx || 0) / pps);
          const dur = vl.durationSec !== undefined ? vl.durationSec : ((vl.widthPx || 400) / pps);
          if (t < start || t >= start + dur) continue;

          let timeInClip = 0;
          if (window.VideoCompEngine && typeof window.VideoCompEngine.computeLayerClipTime === 'function') {
            timeInClip = window.VideoCompEngine.computeLayerClipTime(vl, t, pps);
          } else {
            const vlEff = (typeof getLayerEffectivePropsAtTime === 'function') ? getLayerEffectivePropsAtTime(vl, t) : vl;
            const effSpeed = (vlEff && vlEff.speed !== undefined) ? vlEff.speed : (vl.speed !== undefined && vl.speed !== 0 ? vl.speed : 1);
            if (vl.speedMode === 'time_remap') {
              timeInClip = Math.max(0, vlEff && vlEff.timeRemap !== undefined ? vlEff.timeRemap : ((t - start) * effSpeed));
            } else if (typeof getLayerIntegratedSpeedTime === 'function') {
              timeInClip = getLayerIntegratedSpeedTime(vl, t);
            } else if (effSpeed < 0) {
              timeInClip = Math.max(0, (vl.sourceOffsetSec || 0) + Math.max(0, (dur - Math.max(0, t - start)) * Math.abs(effSpeed)));
            } else {
              timeInClip = Math.max(0, (vl.sourceOffsetSec || 0) + (t - start) * effSpeed);
            }
          }

          if (vl.type === 'video') {
            let handledByVsm = false;
            const isNonMp4 = (typeof window.isNonMp4FallbackContainer === 'function')
              ? window.isNonMp4FallbackContainer(vl)
              : false;
            if (vsm && vsm.isSupported && !isNonMp4) {
              const key = vsm.getSourceKey(vl);
              if (key && vsm.hasStream(key) && !vsm.isFailed(key)) {
                handledByVsm = true;
                const wantsInterp = (vl.speedInterpolation === 'blend' || vl.speedInterpolation === 'optical_flow');
                const syncRes = vsm.getFrameSync(key, timeInClip, { isExport: true, interpolate: wantsInterp });
                if (wantsInterp) {
                  if (!syncRes.exact || !syncRes.hasPair) {
                    if (typeof vsm.getFramePairAsync === 'function') {
                      frameFetches.push(vsm.getFramePairAsync(key, timeInClip, { isExport: true }));
                    } else {
                      frameFetches.push(vsm.getFrameAsync(key, timeInClip, { isExport: true }));
                    }
                  }
                } else if (!syncRes.exact) {
                  frameFetches.push(vsm.getFrameAsync(key, timeInClip, { isExport: true }));
                }
              }
            }
            if (!handledByVsm && typeof window.getOrLoadLayerMedia === 'function') {
              const mediaObj = window.getOrLoadLayerMedia(vl);
              const fbVid = (mediaObj && mediaObj.videoEl)
                || (mediaObj && mediaObj.el && mediaObj.el.tagName === 'VIDEO' ? mediaObj.el : null)
                || (typeof window.ensureFallbackVideoElement === 'function' ? window.ensureFallbackVideoElement(vl, mediaObj) : null);
              if (fbVid && fbVid.tagName === 'VIDEO') {
                frameFetches.push((async (vidNode, targetClip) => {
                  try { vidNode.pause(); } catch (_) {}
                  if (vidNode.readyState < 1) {
                    await new Promise((resolve) => {
                      const done = () => {
                        vidNode.removeEventListener('loadedmetadata', done);
                        vidNode.removeEventListener('error', done);
                        resolve();
                      };
                      vidNode.addEventListener('loadedmetadata', done, { once: true });
                      vidNode.addEventListener('error', done, { once: true });
                      setTimeout(done, 1500);
                    });
                  }
                  await seekHtmlVideoForExport(vidNode, targetClip);
                })(fbVid, timeInClip));
              }
            }
            if (window.FishBgRemovalEngine &&
                typeof window.FishBgRemovalEngine.isLayerMattingActive === 'function' &&
                typeof window.FishBgRemovalEngine.ensureVideoCutoutFrameReady === 'function' &&
                window.FishBgRemovalEngine.isLayerMattingActive(vl) &&
                !vl._bgRemovalError) {
              const bgKey = vl.mediaId || vl.dataUrl || vl.id;
              const bgFps = (currentProjectState && currentProjectState.fps) || 60;
              const bgFrameIdx = Math.round(timeInClip * bgFps);
              if (!window.FishBgRemovalEngine.getVideoCutoutFrame(bgKey, bgFrameIdx)) {
                frameFetches.push(window.FishBgRemovalEngine.ensureVideoCutoutFrameReady(bgKey, bgFrameIdx));
              }
            }
          } else if (vl.type === 'precomp' && Array.isArray(vl.layers)) {
            const precompWantsInterp = (vl.speedInterpolation === 'blend' || vl.speedInterpolation === 'optical_flow');
            if (precompWantsInterp) {
              const precompFps = (vl.fps && vl.fps > 0)
                ? vl.fps
                : ((typeof window.getProjectFps === 'function') ? window.getProjectFps() : 60);
              const pf0 = Math.floor(Math.max(0, timeInClip) * precompFps);
              const pAlpha = (Math.max(0, timeInClip) * precompFps) - pf0;
              if (pAlpha > 0.015 && pAlpha < 0.985) {
                frameFetches.push(prepareVideoFramesForTime(pf0 / precompFps, vl.layers, pps));
                frameFetches.push(prepareVideoFramesForTime((pf0 + 1) / precompFps, vl.layers, pps));
              } else {
                frameFetches.push(prepareVideoFramesForTime(timeInClip, vl.layers, pps));
              }
            } else {
              frameFetches.push(prepareVideoFramesForTime(timeInClip, vl.layers, pps));
            }
          }
        }
        if (frameFetches.length > 0) {
          await Promise.race([
            Promise.all(frameFetches),
            new Promise((resolve) => setTimeout(resolve, 3500))
          ]);
        }
      }

      // 3. EXPORT ACTION: Single Frame as .PNG
      async function exportCurrentFrameAsPNG(options = {}) {
        if (!options || !options.keepPopoverOpen) {
          if (window.Popover) window.Popover.close();
        }

        const aspect = currentProjectState.aspectRatio || '16:9';
        const res = currentProjectState.resolution || '1080p';
        const baseDims = window.getProjectDimensions(res, aspect);
        const [baseW, baseH] = baseDims;

        let exportCanvas = document.createElement('canvas');
        exportCanvas.width = baseW;
        exportCanvas.height = baseH;

        const pixelsPerSec = window.currentPixelsPerSecond || 80;
        const currentPanX = window.timelinePanX !== undefined ? window.timelinePanX : 0;
        const currentSec = Math.abs(currentPanX) / pixelsPerSec;

        const layers = currentProjectState.layers || [];
        resetLayersTransientRenderState(layers);
        try {
          await ensureAllVideosCached();
          await prepareVideoFramesForTime(currentSec, layers, pixelsPerSec);
          renderCanvasFrame(exportCanvas, currentProjectState.bgColor, baseW, baseH, 'export-png', currentSec);

          const sanitizedName = (currentProjectState.name || 'Project').replace(/[^a-zA-Z0-9_-]/g, '_');
          const d = new Date();
          const filename = (options && options.filename) || `${sanitizedName}_SS_${d.getTime()}.png`;

          const blob = await new Promise((resolve) => exportCanvas.toBlob(resolve, 'image/png'));
          if (!blob) {
            if (typeof showEditorToast === 'function') {
              showEditorToast('Gagal mengekspor frame PNG.', 3500, 'error');
            }
            return;
          }
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          setTimeout(() => {
            if (a.parentNode) a.parentNode.removeChild(a);
            URL.revokeObjectURL(url);
          }, 2000);
        } catch (err) {
          console.error('[Export:PNG] Failed:', err);
          if (typeof showEditorToast === 'function') {
            showEditorToast('Gagal mengekspor frame PNG.', 3500, 'error');
          }
        } finally {
          if (exportCanvas) {
            exportCanvas.width = 1;
            exportCanvas.height = 1;
            exportCanvas = null;
          }
          resetLayersTransientRenderState(layers);
        }
      }
      window.exportCurrentFrameAsPNG = exportCurrentFrameAsPNG;

      // 6. EXPORT ACTION: Full Image Sequence as .ZIP
      async function exportImageSequenceZIP() {
        if (window.Popover) window.Popover.close();
        if (typeof JSZip === 'undefined' && typeof window.ensureJSZip === 'function') {
          try { await window.ensureJSZip(); } catch (_) {}
        }
        if (typeof JSZip === 'undefined') {
          if (typeof showEditorToast === 'function') {
            showEditorToast('Gagal memuat pustaka JSZip untuk ekspor sequence.', 3500, 'error');
          }
          return;
        }

        if (window.isExporting) {
          console.warn('[FishExport] Export already in progress. Aborting duplicate request.');
          return;
        }

        showExportProgress('Exporting image sequence', 0, 'Preparing sequence...');
        isExportCancelled = false;
        window.isExportCancelled = false;
        window.isExporting = true;

        resetLayersTransientRenderState(currentProjectState.layers || []);
        const cacheOk = await ensureAllVideosCached();
        if (!cacheOk || isExportCancelled || window.isExportCancelled || !window.isExporting) {
          resetLayersTransientRenderState(currentProjectState.layers || []);
          hideExportProgress();
          return;
        }

        let exportCanvas = null;
        let zip = null;
        let zipBlob = null;
        let currentFrameNum = 1;

        try {
          const fps = parseInt(currentProjectState.fps || 60, 10);
          const totalDur = Math.max(0.5, (typeof window.getProjectTotalDuration === 'function' ? window.getProjectTotalDuration() : (currentProjectState.defaultDuration || 5)));
          const totalFrames = Math.max(1, Math.round(totalDur * fps));

          const aspect = currentProjectState.aspectRatio || '16:9';
          const res = currentProjectState.resolution || '1080p';
          const baseDims = window.getProjectDimensions(res, aspect);
          const [baseW, baseH] = baseDims;

          exportCanvas = document.createElement('canvas');
          exportCanvas.width = baseW;
          exportCanvas.height = baseH;

          zip = new JSZip();
          const allLayers = currentProjectState.layers || [];
          const pps = window.currentPixelsPerSecond || 80;

          for (let i = 0; i < totalFrames; i++) {
            currentFrameNum = i + 1;
            if (isExportCancelled || window.isExportCancelled || !window.isExporting) {
              console.warn(`[Export:Sequence] Cancelled at frame ${i}/${totalFrames}`);
              return;
            }

            const t = i / fps;

            await prepareVideoFramesForTime(t, allLayers, pps);
            if (isExportCancelled || window.isExportCancelled || !window.isExporting) {
              return;
            }

            renderCanvasFrame(exportCanvas, currentProjectState.bgColor, baseW, baseH, 'export-sequence', t);
            if (i === 0 || i % 3 === 0 || i === totalFrames - 1) {
              drawExportProgressPreview(exportCanvas);
            }

            let frameBlob = await new Promise(resCb => exportCanvas.toBlob(resCb, 'image/png'));
            if (isExportCancelled || window.isExportCancelled || !window.isExporting) {
              frameBlob = null;
              return;
            }
            if (!frameBlob || frameBlob.size === 0) {
              frameBlob = null;
              throw new Error('Gagal membuat blob frame PNG');
            }
            const frameBytes = await frameBlob.arrayBuffer();
            frameBlob = null;
            const filename = `frame_${String(i).padStart(5, '0')}.png`;
            zip.file(filename, frameBytes);

            const pct = Math.round((i / totalFrames) * 85);
            updateExportProgress(pct, `Frame ${i + 1} / ${totalFrames}`);

            if (i % 4 === 0) {
              await new Promise(r => setTimeout(r, 0));
            }
          }

          if (isExportCancelled || window.isExportCancelled || !window.isExporting) {
            console.warn('[Export:Sequence] Cancelled before ZIP generation');
            return;
          }

          updateExportProgress(88, 'Packing ZIP archive...');
          let abortedZip = false;
          zipBlob = await zip.generateAsync({ type: 'blob', compression: 'STORE' }, (meta) => {
            if (isExportCancelled || window.isExportCancelled || !window.isExporting) {
              abortedZip = true;
              return;
            }
            const zipPct = 88 + Math.round((meta.percent || 0) * 0.11);
            updateExportProgress(zipPct, `Compressing ZIP (${Math.round(meta.percent)}%)...`);
          });

          if (abortedZip || isExportCancelled || window.isExportCancelled || !window.isExporting) {
            zipBlob = null;
            console.warn('[Export:Sequence] Cancelled during/after ZIP compression');
            return;
          }
          if (!zipBlob || zipBlob.size === 0) {
            zipBlob = null;
            throw new Error('Arsip ZIP kosong');
          }

          updateExportProgress(100, 'Download starting...');
          const sanitizedName = (currentProjectState.name || 'Project').replace(/[^a-zA-Z0-9_-]/g, '_');
          const filename = `${sanitizedName}_sequence_${res}_${fps}fps.zip`;
          const dlUrl = URL.createObjectURL(zipBlob);
          zipBlob = null;
          const a = document.createElement('a');
          a.href = dlUrl;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          setTimeout(() => {
            if (a.parentNode) a.parentNode.removeChild(a);
            URL.revokeObjectURL(dlUrl);
          }, 2000);

          setTimeout(hideExportProgress, 600);
        } catch (err) {
          console.error('[Export:Sequence] Failed at frame ' + currentFrameNum + ':', err);
          zipBlob = null;
          if (zip && zip.files) {
            for (const k in zip.files) {
              try { delete zip.files[k]; } catch (_) {}
            }
          }
          zip = null;
          if (exportCanvas) {
            exportCanvas.width = 1;
            exportCanvas.height = 1;
            if (exportCanvas.parentNode) exportCanvas.parentNode.removeChild(exportCanvas);
            exportCanvas = null;
          }
          if (typeof window.cleanupAllStudioCaches === 'function') {
            window.cleanupAllStudioCaches('export_failed').catch(() => {});
          }
          hideExportProgress();
          if (!isExportCancelled && !window.isExportCancelled && typeof showEditorToast === 'function') {
            showEditorToast('Gagal mengekspor sequence pada frame ' + currentFrameNum + '.', 3500, 'error');
          }
        } finally {
          window.isExporting = false;
          zipBlob = null;
          if (exportCanvas) {
            exportCanvas.width = 1;
            exportCanvas.height = 1;
            if (exportCanvas.parentNode) exportCanvas.parentNode.removeChild(exportCanvas);
            exportCanvas = null;
          }
          if (zip && zip.files) {
            for (const k in zip.files) {
              try { delete zip.files[k]; } catch (_) {}
            }
            zip = null;
          }
          resetLayersTransientRenderState(currentProjectState.layers || []);
          if (isExportCancelled || window.isExportCancelled) {
            if (typeof window.cleanupAllStudioCaches === 'function') {
              window.cleanupAllStudioCaches('export_cancelled').catch(() => {});
            }
            hideExportProgress();
          }
          restoreVideoPreviewAfterExport();
          try {
            if (typeof window.redrawComposition === 'function') window.redrawComposition('exportFinished');
          } catch (_) {}
        }
      }

      // 7. Export entry: delegates directly to FishExportEngine (2-Tier deterministic WebCodecs + FFmpeg pipeline)
      async function exportVideoMP4(preset, customName, format, codec, extraOptions) {
        if (window.Popover) window.Popover.close();
        if (typeof pausePlayback === 'function') {
          try { pausePlayback(false); } catch (_) {}
        }
        format = format || 'mp4';
        codec = codec || 'h264';
        if (window.FishExportEngine && typeof window.FishExportEngine.export === 'function') {
          const exportOpts = Object.assign(
            { preset: preset || 'normal', customName: customName || '', format: format, codec: codec },
            extraOptions || {}
          );
          await window.FishExportEngine.export(exportOpts);
        } else {
          alert('Video export engine is not loaded.');
        }
      }
      window.exportVideoMP4 = exportVideoMP4;
      window.exportVideoHardware = exportVideoMP4;
      window.exportVideoFFmpeg = function(preset, customName) {
        return exportVideoMP4(preset, customName, 'mp4', 'h264');
      };

      // 8. Bind Events - Fullscreen Export Overlay

      // ---- Minimal QR Code canvas generator (lazy-loads vendor/qrcode.min.js on demand) ----
      function generateQRToElement(url, container, size) {
        if (!container) return false;
        container.innerHTML = '';
        if (window.QRCode) {
          try {
            const dim = size || container.offsetWidth || 200;
            new window.QRCode(container, {
              text: url,
              width: dim,
              height: dim,
              colorDark: '#000000',
              colorLight: '#ffffff',
              correctLevel: window.QRCode.CorrectLevel.H
            });
            if (container.querySelector('canvas') || container.querySelector('img')) {
              return true;
            }
          } catch (_) {}
        }
        container.innerHTML = '';
        return false;
      }

      // ---- Fullscreen Export Overlay Controller ----
      const _exportOverlay = document.getElementById('export-fs-overlay');
      const _exportBtnEditor = document.getElementById('btn-editor-export');
      const _exportCloseBtn = document.getElementById('export-fs-close-btn');
      const _exportNextBtn = document.getElementById('export-fs-next-btn');
      const _exportNextLabel = document.getElementById('export-fs-next-label');
      const _exportSubtitle = document.getElementById('export-fs-subtitle');

      let _currentExportType = null; // unselected initially

      const _exportTypeLabels = {
        video:     'Export Video',
        interface: 'Interface Video',
        frame:     'Current Frame',
        sequence:  'Image Sequence',
        project:   'Project File',
        link:      'Project Link'
      };

      const _exportBackdrop = document.getElementById('export-drawer-backdrop');

      function formatExportBytes(bytes) {
        if (!Number.isFinite(bytes) || bytes <= 0) return '~0.1 MB';
        const mb = bytes / (1024 * 1024);
        if (mb < 1) {
          const kb = Math.max(10, Math.round(bytes / 1024));
          return `~${kb} KB`;
        }
        if (mb >= 100) {
          return `~${Math.round(mb)} MB`;
        }
        return `~${mb.toFixed(1)} MB`;
      }

      function formatExportDurationBadge(sec) {
        const total = Math.max(0, Math.round(sec || 0));
        const mins = Math.floor(total / 60);
        const rem = total % 60;
        return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
      }

      let _browserHevcSupported = null;
      async function checkBrowserHevcSupport() {
        if (_browserHevcSupported !== null) return _browserHevcSupported;
        try {
          if (typeof VideoEncoder !== 'undefined' && typeof VideoEncoder.isConfigSupported === 'function') {
            const probeConfigs = [
              { codec: 'hvc1.1.6.L120.B0', width: 1920, height: 1080, bitrate: 12000000, framerate: 30 },
              { codec: 'hev1.1.6.L120.B0', width: 1920, height: 1080, bitrate: 12000000, framerate: 30 }
            ];
            for (const cfg of probeConfigs) {
              try {
                const res = await VideoEncoder.isConfigSupported(cfg);
                if (res && res.supported) {
                  _browserHevcSupported = true;
                  return true;
                }
              } catch (_) {}
            }
          }
        } catch (_) {}
        _browserHevcSupported = false;
        return false;
      }

      function checkBrowserFfmpegSupport() {
        return Boolean(
          (window.OFTSNative && window.OFTSNative.ffmpeg) ||
          typeof WebAssembly === 'object'
        );
      }

      function syncVideoTransparencyVisibility() {
        const codecBtn = document.querySelector('[data-video-codec].is-active');
        const codec = codecBtn ? codecBtn.dataset.videoCodec : 'h264';
        const supportsAlpha = (codec === 'h265' || codec === 'prores');
        const groupEl = document.getElementById('group-export-video-transparency');
        if (groupEl) {
          groupEl.classList.toggle('is-hidden', !supportsAlpha);
        }
        const transparentToggle = document.getElementById('export-video-transparent');
        const isTransparentActive = supportsAlpha && Boolean(transparentToggle && transparentToggle.checked);
        // ProRes uses fixed mezzanine profiles (422 HQ / 4444) and RGBA compositing locks high alpha quality;
        // Quality Preset (Light / Normal / Detail) only applies to standard opaque H.264 / H.265 delivery.
        const usesQualityPreset = (codec !== 'prores' && !isTransparentActive);
        const qualityGroupEl = document.getElementById('group-export-video-quality');
        if (qualityGroupEl) {
          qualityGroupEl.classList.toggle('is-hidden', !usesQualityPreset);
        }
        return { codec, supportsAlpha, isTransparentActive, usesQualityPreset };
      }

      async function updateHevcCodecUI() {
        const isSupported = await checkBrowserHevcSupport();
        const hevcBtns = document.querySelectorAll('#btn-export-codec-h265, [data-video-codec="h265"], #btn-export-interface-codec-h265, [data-interface-codec="h265"]');
        hevcBtns.forEach(btn => {
          if (!isSupported) {
            const wasActive = btn.classList.contains('is-active');
            btn.disabled = true;
            btn.classList.add('is-disabled');
            btn.classList.remove('is-active');
            btn.setAttribute('title', 'Browser atau perangkat ini tidak mendukung encoding H.265/HEVC');
            if (wasActive) {
              const row = btn.closest('.export-format-pill-row');
              const h264Btn = row ? row.querySelector('[data-video-codec="h264"], [data-interface-codec="h264"]') : null;
              if (h264Btn) h264Btn.classList.add('is-active');
            }
          } else {
            btn.disabled = false;
            btn.classList.remove('is-disabled');
            btn.removeAttribute('title');
          }
        });

        const isFfmpegSupported = checkBrowserFfmpegSupport();
        const proresBtns = document.querySelectorAll('#btn-export-codec-prores, [data-video-codec="prores"]');
        proresBtns.forEach(btn => {
          if (!isFfmpegSupported) {
            const wasActive = btn.classList.contains('is-active');
            btn.disabled = true;
            btn.classList.add('is-disabled');
            btn.classList.remove('is-active');
            btn.setAttribute('title', 'Browser atau perangkat ini tidak mendukung WebAssembly / FFmpeg ProRes');
            if (wasActive) {
              const row = btn.closest('.export-format-pill-row');
              const h264Btn = row ? row.querySelector('[data-video-codec="h264"]') : null;
              if (h264Btn) h264Btn.classList.add('is-active');
            }
          } else {
            btn.disabled = false;
            btn.classList.remove('is-disabled');
            btn.removeAttribute('title');
          }
        });

        syncVideoTransparencyVisibility();
        updateExportPreviewAndSpecs();
      }

      function getInterfaceExportSettings() {
        const ps = window.currentProjectState || {};
        const layoutBtn = document.querySelector('[data-interface-layout].is-active');
        const layout = layoutBtn ? layoutBtn.dataset.interfaceLayout : 'mobile';
        const dd = document.getElementById('dropdown-export-interface-resolution');
        const resLabel = (dd && dd.dataset.value) ? dd.dataset.value : '1080p';
        const dims = (window.InterfaceExportRenderer && typeof window.InterfaceExportRenderer.getOutputDims === 'function')
          ? window.InterfaceExportRenderer.getOutputDims(layout, resLabel)
          : (layout === 'desktop' ? { w: 1920, h: 1080 } : { w: 1080, h: 1920 });
        const fpsEl = document.getElementById('export-interface-fps');
        const rawFps = fpsEl ? parseInt(fpsEl.value, 10) : parseInt(ps.fps || 60, 10);
        const fps = Math.max(1, Math.min(240, Number.isFinite(rawFps) ? rawFps : 60));
        const scrollBtn = document.querySelector('[data-interface-scroll].is-active');
        const scrollMode = scrollBtn ? scrollBtn.dataset.interfaceScroll : 'follow-top';
        const bitrateBtn = document.querySelector('[data-interface-bitrate].is-active');
        const preset = bitrateBtn ? bitrateBtn.dataset.interfaceBitrate : 'normal';
        const codecBtn = document.querySelector('[data-interface-codec].is-active');
        const codec = codecBtn ? codecBtn.dataset.interfaceCodec : 'h264';
        const highlightActive = document.getElementById('export-interface-highlight') ? document.getElementById('export-interface-highlight').checked : true;
        const showKeyframes = document.getElementById('export-interface-keyframes') ? document.getElementById('export-interface-keyframes').checked : true;
        const showWireframe = document.getElementById('export-interface-wireframe') ? document.getElementById('export-interface-wireframe').checked : true;
        const inOutZoom = document.getElementById('export-interface-inout-zoom') ? document.getElementById('export-interface-inout-zoom').checked : true;
        const interfaceMotionBlur = document.getElementById('export-interface-motion-blur') ? document.getElementById('export-interface-motion-blur').checked : false;
        const includeAudio = document.getElementById('export-interface-audio') ? document.getElementById('export-interface-audio').checked : true;
        const fnInput = document.getElementById('export-interface-filename');
        const customName = fnInput ? fnInput.value.trim() : '';
        return {
          layout,
          resLabel,
          w: dims.w,
          h: dims.h,
          fps,
          scrollMode,
          preset,
          codec,
          highlightActive,
          showKeyframes,
          showWireframe,
          inOutZoom,
          interfaceMotionBlur,
          includeAudio,
          customName
        };
      }

      function getSettingsResolutionAndFps(prefix) {
        const ps = window.currentProjectState || {};
        const grid = document.getElementById(`${prefix}-aspect-grid`);
        const selectedRatio = grid?.querySelector('.aspect-ratio-frame.is-selected')?.dataset.val || ps.aspectRatio || '16:9';
        let resLabel = ps.resolution || '1080p';
        let w = 1920, h = 1080;

        if (selectedRatio === 'Custom') {
          const cw = parseInt(document.getElementById(`${prefix}-custom-res-w`)?.value, 10);
          const ch = parseInt(document.getElementById(`${prefix}-custom-res-h`)?.value, 10);
          if (cw > 0 && ch > 0) {
            w = cw;
            h = ch;
            resLabel = `${cw}×${ch}`;
          } else if (typeof window.getProjectDimensions === 'function') {
            const d = window.getProjectDimensions(ps.resolution || '1080p', ps.aspectRatio || '16:9');
            w = d[0];
            h = d[1];
            resLabel = `${w}×${h}`;
          }
        } else {
          const dd = document.getElementById(`dropdown-${prefix}-resolution`);
          resLabel = dd?.dataset.value || ps.resolution || '1080p';
          if (typeof window.getProjectDimensions === 'function') {
            const d = window.getProjectDimensions(resLabel, selectedRatio);
            w = d[0];
            h = d[1];
          }
        }

        const fpsEl = document.getElementById(`${prefix}-fps`);
        const rawFps = fpsEl ? parseInt(fpsEl.value, 10) : parseInt(ps.fps || 60, 10);
        const fps = Math.max(1, Math.min(240, Number.isFinite(rawFps) ? rawFps : 60));

        return { w, h, resLabel, fps, aspectRatio: selectedRatio };
      }

      function updateExportPreviewAndSpecs() {
        const ps = window.currentProjectState || {};
        const totalDur = Math.max(0.5, typeof window.getProjectTotalDuration === 'function' ? window.getProjectTotalDuration() : (ps.defaultDuration || 5));
        const activeType = _currentExportType || 'video';

        // 1. Compute Video Settings Specs & Transparency State
        const visState = syncVideoTransparencyVisibility();
        const vCfg = getSettingsResolutionAndFps('export-video');
        const bitrateBtn = document.querySelector('[data-video-bitrate].is-active');
        const preset = bitrateBtn ? bitrateBtn.dataset.videoBitrate : 'normal';
        const presetLabel = preset === 'light' ? 'Light' : (preset === 'detail' ? 'Detail' : 'Normal');
        const codec = visState.codec;
        const isVideoTransparent = visState.isTransparentActive;
        const usesQualityPreset = visState.usesQualityPreset;
        const isProjectBgTransparent = !ps.bgColor || ps.bgColor === 'transparent';
        const willPreviewTransparent = isProjectBgTransparent && (
          (activeType === 'video' && isVideoTransparent) ||
          activeType === 'frame' ||
          activeType === 'sequence'
        );

        let containerLabel = 'MP4';
        let codecLabel = 'H.264';
        if (codec === 'prores') {
          containerLabel = 'MOV';
          codecLabel = isVideoTransparent ? 'ProRes 4444' : 'ProRes 422 HQ';
        } else if (codec === 'h265') {
          containerLabel = isVideoTransparent ? 'MOV' : 'MP4';
          codecLabel = isVideoTransparent ? 'HEVC RGBA' : 'H.265';
        }

        // Update Preview Canvas from #editor-active-canvas (never show checkerboard when exporting opaque video)
        try {
          const previewCanvas = document.getElementById('export-preview-canvas');
          const progPreviewCanvas = document.getElementById('export-progress-preview-canvas');
          if (previewCanvas) previewCanvas.classList.toggle('is-transparent-bg', willPreviewTransparent);
          if (progPreviewCanvas) progPreviewCanvas.classList.toggle('is-transparent-bg', willPreviewTransparent);
          const activeCanvas = document.getElementById('editor-active-canvas');
          if (previewCanvas && activeCanvas && activeCanvas.width > 0 && activeCanvas.height > 0) {
            const maxDim = 420;
            const ratio = activeCanvas.width / activeCanvas.height;
            let tw = maxDim;
            let th = Math.max(1, Math.round(maxDim / ratio));
            if (activeCanvas.height > activeCanvas.width) {
              th = maxDim;
              tw = Math.max(1, Math.round(maxDim * ratio));
            }
            if (previewCanvas.width !== tw || previewCanvas.height !== th) {
              previewCanvas.width = tw;
              previewCanvas.height = th;
            }
            const ctx = previewCanvas.getContext('2d');
            if (ctx) {
              ctx.clearRect(0, 0, tw, th);
              if (!willPreviewTransparent && isProjectBgTransparent) {
                ctx.fillStyle = '#000000';
                ctx.fillRect(0, 0, tw, th);
              }
              ctx.drawImage(activeCanvas, 0, 0, tw, th);
            }
          }
        } catch (_) {}

        const includeAudio = document.getElementById('export-video-audio') ? document.getElementById('export-video-audio').checked : true;

        let effectiveVideoBps;
        if (codec === 'prores') {
          const bpp = isVideoTransparent ? 1.12 : 0.78;
          effectiveVideoBps = Math.max(8000000, vCfg.w * vCfg.h * vCfg.fps * bpp);
        } else if (codec === 'h265' && isVideoTransparent) {
          const resScale = (vCfg.w * vCfg.h) / (1920 * 1080);
          effectiveVideoBps = Math.max(10000000, Math.min(80000000, 18000000 * resScale)) * 1.45;
        } else {
          const vFamily = codec === 'h265' ? 'hevc' : 'avc';
          effectiveVideoBps = (typeof window.computeExportVideoBitrate === 'function')
            ? window.computeExportVideoBitrate(preset, vCfg.w, vCfg.h, vCfg.fps, totalDur, vFamily) * 0.85
            : 6500000;
        }
        const audioBps = includeAudio ? 192000 : 0;
        const estVideoBytes = ((effectiveVideoBps + audioBps) / 8) * totalDur;
        const estVideoSizeStr = formatExportBytes(estVideoBytes);

        // Update Video Settings Summary Bar
        const vSumRes = document.getElementById('export-video-summary-res');
        const vSumFps = document.getElementById('export-video-summary-fps');
        const vSumQual = document.getElementById('export-video-summary-quality');
        const vSumSize = document.getElementById('export-video-summary-size');
        if (vSumRes) vSumRes.textContent = `${vCfg.w}×${vCfg.h}`;
        if (vSumFps) vSumFps.textContent = `${vCfg.fps} FPS`;
        if (vSumQual) vSumQual.textContent = usesQualityPreset ? `${presetLabel} · ${codecLabel}` : codecLabel;
        if (vSumSize) vSumSize.textContent = estVideoSizeStr;

        // 3. Compute Sequence Settings Specs
        const sCfg = getSettingsResolutionAndFps('export-seq');
        const seqFmtLabel = 'ZIP';
        const seqTotalFrames = Math.max(1, Math.round(totalDur * sCfg.fps));
        const perFrameFactor = 0.38;
        const estSeqBytes = seqTotalFrames * (sCfg.w * sCfg.h * perFrameFactor);
        const estSeqSizeStr = formatExportBytes(estSeqBytes);

        // Update Sequence Settings Summary Bar
        const sSumRes = document.getElementById('export-seq-summary-res');
        const sSumFps = document.getElementById('export-seq-summary-fps');
        const sSumQual = document.getElementById('export-seq-summary-quality');
        const sSumSize = document.getElementById('export-seq-summary-size');
        if (sSumRes) sSumRes.textContent = `${sCfg.w}×${sCfg.h}`;
        if (sSumFps) sSumFps.textContent = `${sCfg.fps} FPS`;
        if (sSumQual) sSumQual.textContent = seqFmtLabel;
        if (sSumSize) sSumSize.textContent = estSeqSizeStr;

        // 4. Update Option Card Descriptions
        const cardDescVideo = document.getElementById('export-card-desc-video');
        const cardDescInterface = document.getElementById('export-card-desc-interface');
        const cardDescFrame = document.getElementById('export-card-desc-frame');
        const cardDescSeq = document.getElementById('export-card-desc-sequence');

        // Compute Interface Video Specs
        const iCfg = getInterfaceExportSettings();
        const iPresetLabel = iCfg.preset === 'light' ? 'Light' : (iCfg.preset === 'detail' ? 'Detail' : 'Normal');
        const iCodecLabel = iCfg.codec === 'h265' ? 'H.265' : 'H.264';
        const iLayoutLabel = iCfg.layout === 'desktop' ? '16:9 Landscape' : '9:16 Portrait';
        const iFamily = iCfg.codec === 'h265' ? 'hevc' : 'avc';
        const iEffectiveBps = (typeof window.computeExportVideoBitrate === 'function')
          ? window.computeExportVideoBitrate(iCfg.preset, iCfg.w, iCfg.h, iCfg.fps, totalDur, iFamily) * 0.85
          : 6500000;
        const iAudioBps = iCfg.includeAudio ? 192000 : 0;
        const estInterfaceSizeStr = formatExportBytes(((iEffectiveBps + iAudioBps) / 8) * totalDur);

        const projDims = typeof window.getProjectDimensions === 'function'
          ? window.getProjectDimensions(ps.resolution || '1080p', ps.aspectRatio || '16:9')
          : [1920, 1080];
        const estFrameBytes = projDims[0] * projDims[1] * 0.42;
        const estFrameSizeStr = formatExportBytes(estFrameBytes);

        if (cardDescVideo) {
          cardDescVideo.textContent = usesQualityPreset
            ? `${containerLabel} (${codecLabel}) · ${vCfg.resLabel} · ${presetLabel} · ${vCfg.fps} FPS`
            : `${containerLabel} (${codecLabel}) · ${vCfg.resLabel} · ${vCfg.fps} FPS`;
        }
        if (cardDescInterface) cardDescInterface.textContent = `MP4 (${iCodecLabel}) · ${iLayoutLabel} · ${iCfg.resLabel} · ${iCfg.fps} FPS`;
        if (cardDescFrame) cardDescFrame.textContent = `PNG · ${projDims[0]}×${projDims[1]} · ${estFrameSizeStr}`;
        if (cardDescSeq) cardDescSeq.textContent = `${seqFmtLabel} · ${sCfg.resLabel} · ${sCfg.fps} FPS`;

        // 5. Update Top Preview Card Specs & Progress Modal Specs based on active export type
        const specSizeEl = document.getElementById('export-spec-size');
        const specQualEl = document.getElementById('export-spec-quality');
        const specFpsEl = document.getElementById('export-spec-fps');
        const badgeEl = document.getElementById('export-preview-badge');

        const progQualEl = document.getElementById('export-progress-spec-quality');
        const progFpsEl = document.getElementById('export-progress-spec-fps');
        const progSizeEl = document.getElementById('export-progress-spec-size');

        let displaySize = estVideoSizeStr;
        let displayQual = usesQualityPreset
          ? `${vCfg.resLabel} · ${presetLabel} (${codecLabel})`
          : `${vCfg.resLabel} · ${codecLabel}`;
        let displayFps = `${vCfg.fps} FPS`;
        let displayBadge = `${formatExportDurationBadge(totalDur)} · ${vCfg.w}×${vCfg.h}`;

        if (activeType === 'interface') {
          displaySize = estInterfaceSizeStr;
          displayQual = `${iLayoutLabel} · ${iCfg.resLabel} (${iCodecLabel})`;
          displayFps = `${iCfg.fps} FPS`;
          displayBadge = `${formatExportDurationBadge(totalDur)} · ${iCfg.w}×${iCfg.h}`;
        } else if (activeType === 'frame') {
          displaySize = estFrameSizeStr;
          displayQual = `${ps.resolution || '1080p'} · PNG`;
          displayFps = '1 Frame';
          displayBadge = `PNG · ${projDims[0]}×${projDims[1]}`;
        } else if (activeType === 'sequence') {
          displaySize = estSeqSizeStr;
          displayQual = `${sCfg.resLabel} · ${seqFmtLabel}`;
          displayFps = `${sCfg.fps} FPS`;
          displayBadge = `${seqTotalFrames}f · ${sCfg.w}×${sCfg.h}`;
        } else if (activeType === 'project') {
          const layerCount = Array.isArray(ps.layers) ? ps.layers.length : 0;
          displaySize = '.ofts Bundle';
          displayQual = `${ps.resolution || '1080p'} · Project`;
          displayFps = `${ps.fps || 60} FPS`;
          displayBadge = `${layerCount} Layer${layerCount === 1 ? '' : 's'}`;
        } else if (activeType === 'link') {
          displaySize = 'Max 15 MB';
          displayQual = 'Cloud + QR';
          displayFps = `${ps.fps || 60} FPS`;
          displayBadge = `${formatExportDurationBadge(totalDur)}`;
        }

        if (specSizeEl) specSizeEl.textContent = displaySize;
        if (specQualEl) specQualEl.textContent = displayQual;
        if (specFpsEl) specFpsEl.textContent = displayFps;
        if (badgeEl) badgeEl.textContent = displayBadge;

        if (progQualEl) progQualEl.textContent = displayQual;
        if (progFpsEl) progFpsEl.textContent = displayFps;
        if (progSizeEl) progSizeEl.textContent = `Est. ${displaySize}`;
      }
      window.updateExportPreviewAndSpecs = updateExportPreviewAndSpecs;

      function openExportOverlay() {
        if (!_exportOverlay) return;
        if (typeof pausePlayback === 'function') {
          try { pausePlayback(false); } catch (_) {}
        }
        if (_exportBackdrop) _exportBackdrop.classList.add('is-active');
        _exportOverlay.classList.add('is-active');

        // Default to 'video' if not previously chosen so specs & Render button are immediately ready
        if (!_currentExportType) {
          _currentExportType = (currentProjectState && currentProjectState.exportType) ? currentProjectState.exportType : 'video';
        }
        if (_currentExportType) {
          _exportOverlay.querySelectorAll('.export-option-card').forEach(c => {
            const isMatch = c.dataset.exportType === _currentExportType;
            c.classList.toggle('is-selected', isMatch);
            c.setAttribute('aria-checked', isMatch ? 'true' : 'false');
          });
          if (_exportNextBtn) _exportNextBtn.disabled = false;
        } else {
          _exportOverlay.querySelectorAll('.export-option-card').forEach(c => {
            c.classList.remove('is-selected');
            c.setAttribute('aria-checked', 'false');
          });
          if (_exportNextBtn) _exportNextBtn.disabled = true;
        }
        if (_exportNextLabel) _exportNextLabel.textContent = 'Render';
        if (_exportSubtitle) _exportSubtitle.textContent = 'Export';
        // Sync filename in video & interface settings panels
        const fnInput = document.getElementById('export-video-filename');
        if (fnInput && currentProjectState) fnInput.value = currentProjectState.name || 'New_Project';
        const fnInterfaceInput = document.getElementById('export-interface-filename');
        if (fnInterfaceInput && currentProjectState) fnInterfaceInput.value = `${currentProjectState.name || 'New_Project'}_Interface`;
        const fpsInterfaceInput = document.getElementById('export-interface-fps');
        if (fpsInterfaceInput && currentProjectState) {
          fpsInterfaceInput.value = String(parseInt(currentProjectState.fps || 60, 10));
        }
        const ddInterfaceRes = document.getElementById('dropdown-export-interface-resolution');
        if (ddInterfaceRes && !ddInterfaceRes._exportSpecsBound) {
          ddInterfaceRes._exportSpecsBound = true;
          ddInterfaceRes.addEventListener('click', () => {
            setTimeout(updateExportPreviewAndSpecs, 0);
          });
        }
        if (fpsInterfaceInput && !fpsInterfaceInput._exportSpecsBound) {
          fpsInterfaceInput._exportSpecsBound = true;
          fpsInterfaceInput.addEventListener('input', updateExportPreviewAndSpecs);
          fpsInterfaceInput.addEventListener('change', updateExportPreviewAndSpecs);
        }

        function syncExportSettingsPanel(prefix) {
          const grid = document.getElementById(`${prefix}-aspect-grid`);
          const dd = document.getElementById(`dropdown-${prefix}-resolution`);
          const wrap = document.getElementById(`${prefix}-custom-res-wrap`);
          const wInput = document.getElementById(`${prefix}-custom-res-w`);
          const hInput = document.getElementById(`${prefix}-custom-res-h`);
          const btnId = `${prefix}-btn-link-res`;
          const fpsInput = document.getElementById(`${prefix}-fps`);

          const projAspect = currentProjectState && currentProjectState.aspectRatio ? currentProjectState.aspectRatio : '16:9';
          const projRes = currentProjectState && currentProjectState.resolution ? currentProjectState.resolution : '1080p';
          const projFps = parseInt(currentProjectState && currentProjectState.fps ? currentProjectState.fps : 60, 10);
          const isCustom = projAspect === 'Custom' || String(projRes).includes('x');

          // Sync FPS input
          if (fpsInput) fpsInput.value = String(projFps);

          // Sync Aspect Ratio grid selection
          if (grid) {
            grid.querySelectorAll('.aspect-ratio-frame').forEach(f => {
              f.classList.toggle('is-selected', isCustom ? f.dataset.val === 'Custom' : f.dataset.val === projAspect);
            });
          }

          // Sync Resolution Dropdown or Custom Inputs
          if (isCustom) {
            if (dd) dd.style.display = 'none';
            if (wrap) wrap.style.display = 'flex';
            const dims = window.getProjectDimensions(projRes, projAspect);
            if (wInput) wInput.value = dims[0];
            if (hInput) hInput.value = dims[1];
          } else {
            if (dd) {
              dd.style.display = 'block';
              dd.dataset.value = projRes;
              const label = dd.querySelector('.custom-dropdown-label');
              if (label) label.textContent = projRes;
              dd.querySelectorAll('.custom-dropdown-item').forEach(item => {
                item.classList.toggle('is-selected', item.dataset.val === projRes);
              });
            }
            if (wrap) wrap.style.display = 'none';
          }

          // Bind aspect ratio grid clicks
          if (grid && !grid._exportBound) {
            grid._exportBound = true;
            grid.addEventListener('click', (e) => {
              const frame = e.target.closest('.aspect-ratio-frame');
              if (!frame) return;
              grid.querySelectorAll('.aspect-ratio-frame').forEach(f => f.classList.remove('is-selected'));
              frame.classList.add('is-selected');

              const val = frame.dataset.val;
              if (val === 'Custom') {
                if (dd) dd.style.display = 'none';
                if (wrap) wrap.style.display = 'flex';
                if (wInput && (!wInput.value || wInput.value === '1920')) {
                  const dims = window.getProjectDimensions(currentProjectState?.resolution || '1080p', currentProjectState?.aspectRatio || '16:9');
                  wInput.value = dims[0];
                  if (hInput) hInput.value = dims[1];
                }
              } else {
                if (dd) {
                  dd.style.display = 'block';
                  if (!dd.dataset.value) {
                    dd.dataset.value = '1080p';
                    const label = dd.querySelector('.custom-dropdown-label');
                    if (label) label.textContent = '1080p';
                  }
                }
                if (wrap) wrap.style.display = 'none';
              }
              updateExportPreviewAndSpecs();
            });
          }

          if (dd && !dd._exportSpecsBound) {
            dd._exportSpecsBound = true;
            dd.addEventListener('click', () => {
              setTimeout(updateExportPreviewAndSpecs, 0);
            });
          }
          if (wInput && !wInput._exportSpecsBound) {
            wInput._exportSpecsBound = true;
            wInput.addEventListener('input', updateExportPreviewAndSpecs);
          }
          if (hInput && !hInput._exportSpecsBound) {
            hInput._exportSpecsBound = true;
            hInput.addEventListener('input', updateExportPreviewAndSpecs);
          }
          if (fpsInput && !fpsInput._exportSpecsBound) {
            fpsInput._exportSpecsBound = true;
            fpsInput.addEventListener('input', updateExportPreviewAndSpecs);
            fpsInput.addEventListener('change', updateExportPreviewAndSpecs);
          }

          if (typeof setupEditorResLink === 'function') {
            setupEditorResLink(btnId, `${prefix}-custom-res-w`, `${prefix}-custom-res-h`, prefix);
          }
        }

        syncExportSettingsPanel('export-video');
        syncExportSettingsPanel('export-seq');
        updateExportPreviewAndSpecs();
        try { updateHevcCodecUI(); } catch (_) {}
      }

      function closeExportOverlay() {
        if (!_exportOverlay) return;
        if (_exportBackdrop) _exportBackdrop.classList.remove('is-active');
        _exportOverlay.classList.remove('is-active');
        // Close any open settings panel too
        document.querySelectorAll('.export-settings-panel.is-active').forEach(p => p.classList.remove('is-active'));
      }
      window.openExportOverlay = openExportOverlay;
      window.closeExportOverlay = closeExportOverlay;

      // Backdrop click/tap closes drawer
      if (_exportBackdrop) {
        _exportBackdrop.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          closeExportOverlay();
        });
        _exportBackdrop.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          e.stopPropagation();
          closeExportOverlay();
        });
      }

      // Escape key closes drawer
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && _exportOverlay && _exportOverlay.classList.contains('is-active')) {
          closeExportOverlay();
        }
      });

      function checkBgRemovalReadyForExport() {
        if (!window.FishBgRemovalEngine) return true;

        const findErroredLayer = (layers, visited = new Set()) => {
          if (!Array.isArray(layers)) return null;
          for (const l of layers) {
            if (!l || l.hidden || visited.has(l) || (l.id && visited.has(l.id))) continue;
            visited.add(l);
            if (l.id) visited.add(l.id);
            if (window.FishBgRemovalEngine.isLayerMattingActive(l) && l._bgRemovalError) {
              return l;
            }
            if (Array.isArray(l.layers)) {
              const childErr = findErroredLayer(l.layers, visited);
              if (childErr) return childErr;
            }
          }
          return null;
        };

        if (currentProjectState && currentProjectState.layers) {
          const erroredLayer = findErroredLayer(currentProjectState.layers);
          if (erroredLayer) {
            showEditorToast(
              'AI Background Removal gagal pada layer "' + (erroredLayer.name || 'Media') + '". Matikan efek Remove BG pada layer tersebut atau coba lagi.',
              4000,
              'error'
            );
            return false;
          }
        }

        let isPending = (typeof window.FishBgRemovalEngine.hasPendingTasks === 'function')
          ? window.FishBgRemovalEngine.hasPendingTasks()
          : (window.FishBgRemovalEngine.getActiveTasks
            ? window.FishBgRemovalEngine.getActiveTasks().some(t => !t.cancelled && t.status !== 'done' && t.status !== 'error')
            : false);

        if (!isPending && currentProjectState && currentProjectState.layers) {
          const checkLayers = (layers, visited = new Set()) => {
            for (const l of layers) {
              if (!l || l.hidden || visited.has(l) || (l.id && visited.has(l.id))) continue;
              visited.add(l);
              if (l.id) visited.add(l.id);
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
              if (Array.isArray(l.layers) && checkLayers(l.layers, visited)) return true;
            }
            return false;
          };
          isPending = checkLayers(currentProjectState.layers);
        }

        if (isPending) {
          showEditorToast('Please wait until all layers are processed');
          return false;
        }
        return true;
      }

      // Open overlay when export button clicked (override popover)
      if (_exportBtnEditor) {
        _exportBtnEditor.removeAttribute('data-popover-target');
        _exportBtnEditor.removeAttribute('data-popover-placement');
        _exportBtnEditor.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (window.Popover) window.Popover.close(false);

          if (!checkBgRemovalReadyForExport()) {
            return;
          }

          openExportOverlay();
        });
      }

      if (_exportCloseBtn) {
        _exportCloseBtn.addEventListener('click', () => closeExportOverlay());
      }

      // Radio card selection & second-click to settings
      if (_exportOverlay) {
        _exportOverlay.querySelectorAll('.export-option-card').forEach(card => {
          card.addEventListener('click', (e) => {
            const isAlreadySelected = card.classList.contains('is-selected');
            const type = card.dataset.exportType || null;
            const chevron = card.querySelector('.export-option-chevron[data-settings-panel]');
            const panelId = chevron ? chevron.dataset.settingsPanel : null;

            if (isAlreadySelected) {
              // Second click on already selected card -> open settings panel if available
              if (panelId) {
                const panel = document.getElementById(panelId);
                if (panel) {
                  panel.classList.add('is-active');
                }
              }
              return;
            }

            // First click: select the card
            _exportOverlay.querySelectorAll('.export-option-card').forEach(c => {
              c.classList.remove('is-selected');
              c.setAttribute('aria-checked', 'false');
            });
            card.classList.add('is-selected');
            card.setAttribute('aria-checked', 'true');
            _currentExportType = type;
            if (currentProjectState) currentProjectState.exportType = type;
            if (_exportNextBtn) _exportNextBtn.disabled = false;
            if (_exportNextLabel) _exportNextLabel.textContent = 'Render';
            updateExportPreviewAndSpecs();
          });
        });

        // Chevron click → directly opens settings panel (and ensures card is selected)
        _exportOverlay.querySelectorAll('.export-option-chevron[data-settings-panel]').forEach(chevron => {
          chevron.addEventListener('click', (e) => {
            e.stopPropagation();
            const panelId = chevron.dataset.settingsPanel;
            if (!panelId) return;
            const card = chevron.closest('.export-option-card');
            if (card) {
              _exportOverlay.querySelectorAll('.export-option-card').forEach(c => {
                c.classList.remove('is-selected');
                c.setAttribute('aria-checked', 'false');
              });
              card.classList.add('is-selected');
              card.setAttribute('aria-checked', 'true');
              _currentExportType = card.dataset.exportType || null;
              if (currentProjectState) currentProjectState.exportType = _currentExportType;
              if (_exportNextBtn) _exportNextBtn.disabled = false;
              if (_exportNextLabel) _exportNextLabel.textContent = 'Render';
              updateExportPreviewAndSpecs();
            }
            const panel = document.getElementById(panelId);
            if (panel) {
              panel.classList.add('is-active');
            }
          });
        });
      }

      // Close settings panel via back button inside panel
      document.querySelectorAll('[data-close-settings]').forEach(btn => {
        btn.addEventListener('click', () => {
          const panelId = btn.dataset.closeSettings;
          const panel = document.getElementById(panelId);
          if (panel) panel.classList.remove('is-active');
          updateExportPreviewAndSpecs();
        });
      });

      // Direct Render button inside settings sub-panels (Video / Interface / Sequence)
      document.querySelectorAll('[data-settings-render]').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          const type = btn.dataset.settingsRender;
          if (type && _exportOverlay) {
            _exportOverlay.querySelectorAll('.export-option-card').forEach(c => {
              const match = c.dataset.exportType === type;
              c.classList.toggle('is-selected', match);
              c.setAttribute('aria-checked', match ? 'true' : 'false');
            });
            _currentExportType = type;
            if (currentProjectState) currentProjectState.exportType = type;
            if (_exportNextBtn) {
              _exportNextBtn.disabled = false;
              _exportNextBtn.click();
            }
          }
        });
      });

      // Bitrate pill selection in video settings
      document.querySelectorAll('[data-video-bitrate]').forEach(pill => {
        pill.addEventListener('click', () => {
          document.querySelectorAll('[data-video-bitrate]').forEach(p => p.classList.remove('is-active'));
          pill.classList.add('is-active');
          updateExportPreviewAndSpecs();
        });
      });

      // Codec pill selection in video settings
      document.querySelectorAll('[data-video-codec]').forEach(pill => {
        pill.addEventListener('click', () => {
          if (pill.disabled || pill.classList.contains('is-disabled')) return;
          document.querySelectorAll('[data-video-codec]').forEach(p => p.classList.remove('is-active'));
          pill.classList.add('is-active');
          syncVideoTransparencyVisibility();
          updateExportPreviewAndSpecs();
        });
      });

      const _exportAudioToggle = document.getElementById('export-video-audio');
      if (_exportAudioToggle) {
        _exportAudioToggle.addEventListener('change', updateExportPreviewAndSpecs);
      }

      const _exportTransparentToggle = document.getElementById('export-video-transparent');
      if (_exportTransparentToggle) {
        _exportTransparentToggle.addEventListener('change', updateExportPreviewAndSpecs);
      }

      // Interface Video settings pill & toggle listeners
      document.querySelectorAll('[data-interface-layout]').forEach(pill => {
        pill.addEventListener('click', () => {
          document.querySelectorAll('[data-interface-layout]').forEach(p => p.classList.remove('is-active'));
          pill.classList.add('is-active');
          updateExportPreviewAndSpecs();
        });
      });

      document.querySelectorAll('[data-interface-scroll]').forEach(pill => {
        pill.addEventListener('click', () => {
          document.querySelectorAll('[data-interface-scroll]').forEach(p => p.classList.remove('is-active'));
          pill.classList.add('is-active');
          updateExportPreviewAndSpecs();
        });
      });

      document.querySelectorAll('[data-interface-bitrate]').forEach(pill => {
        pill.addEventListener('click', () => {
          document.querySelectorAll('[data-interface-bitrate]').forEach(p => p.classList.remove('is-active'));
          pill.classList.add('is-active');
          updateExportPreviewAndSpecs();
        });
      });

      document.querySelectorAll('[data-interface-codec]').forEach(pill => {
        pill.addEventListener('click', () => {
          if (pill.disabled || pill.classList.contains('is-disabled')) return;
          document.querySelectorAll('[data-interface-codec]').forEach(p => p.classList.remove('is-active'));
          pill.classList.add('is-active');
          updateExportPreviewAndSpecs();
        });
      });

      ['export-interface-audio', 'export-interface-highlight', 'export-interface-keyframes', 'export-interface-wireframe', 'export-interface-inout-zoom', 'export-interface-motion-blur'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('change', updateExportPreviewAndSpecs);
      });

      // Image sequence format pill selection
      document.querySelectorAll('[data-seq-format]').forEach(pill => {
        pill.addEventListener('click', () => {
          document.querySelectorAll('[data-seq-format]').forEach(p => p.classList.remove('is-active'));
          pill.classList.add('is-active');
          updateExportPreviewAndSpecs();
        });
      });

      function validateExportFpsInput(inputId) {
        const fpsEl = document.getElementById(inputId);
        if (!fpsEl) {
          const fallback = Number((currentProjectState && currentProjectState.fps) || 60);
          return (Number.isFinite(fallback) && fallback >= 1 && fallback <= 240) ? Math.round(fallback) : 60;
        }
        const rawVal = String(fpsEl.value !== undefined ? fpsEl.value : '').trim();
        const numVal = rawVal === '' ? NaN : Number(rawVal);
        if (!Number.isFinite(numVal) || numVal < 1 || numVal > 240) {
          if (typeof showEditorToast === 'function') {
            showEditorToast('FPS export tidak valid (masukkan angka 1 - 240).', 3500, 'error');
          }
          return null;
        }
        return Math.round(numVal);
      }

      // Next button: close overlay and trigger export
      if (_exportNextBtn) {
        _exportNextBtn.addEventListener('click', async (e) => {
          e.preventDefault();
          if (typeof pausePlayback === 'function') {
            try { pausePlayback(false); } catch (_) {}
          }

          if (!checkBgRemovalReadyForExport()) {
            return;
          }

          if (!_currentExportType || _exportNextBtn?.disabled) {
            return;
          }

          if (_currentExportType === 'video' && validateExportFpsInput('export-video-fps') === null) {
            return;
          }
          if (_currentExportType === 'sequence' && validateExportFpsInput('export-seq-fps') === null) {
            return;
          }
          if (_currentExportType === 'interface' && validateExportFpsInput('export-interface-fps') === null) {
            return;
          }

          closeExportOverlay();

          switch (_currentExportType) {
            case 'video': {
              // Read settings - aspect ratio is strictly inherited from project settings
              const selectedRatio = currentProjectState.aspectRatio || '16:9';
              let res = '';
              if (selectedRatio === 'Custom') {
                const cw = parseInt(document.getElementById('export-video-custom-res-w')?.value, 10);
                const ch = parseInt(document.getElementById('export-video-custom-res-h')?.value, 10);
                if (!cw || !ch || cw <= 0 || ch <= 0 || isNaN(cw) || isNaN(ch)) {
                  if (typeof showEditorToast === 'function') {
                    showEditorToast('Resolusi video kustom tidak valid! Masukkan angka lebar dan tinggi yang benar.', 3000, 'error');
                  }
                  return;
                }
                res = `${cw}x${ch}`;
              } else {
                const dd = document.getElementById('dropdown-export-video-resolution');
                res = dd?.dataset.value;
                if (!res) {
                  if (typeof showEditorToast === 'function') {
                    showEditorToast('Pilih resolusi video yang valid!', 3000, 'error');
                  }
                  return;
                }
              }

              const fps = validateExportFpsInput('export-video-fps');
              if (fps === null) return;
              const bitrateBtn = document.querySelector('[data-video-bitrate].is-active');
              const preset = bitrateBtn ? bitrateBtn.dataset.videoBitrate : 'normal';
              const codecBtn = document.querySelector('[data-video-codec].is-active');
              const codec = codecBtn ? codecBtn.dataset.videoCodec : 'h264';
              const fnInput = document.getElementById('export-video-filename');
              const customName = fnInput ? fnInput.value.trim() : '';

              // Temporarily override resolution/fps on project state for this export while preserving authored native space
              const _origRes = currentProjectState.resolution;
              const _origFps = currentProjectState.fps;
              const _origAspect = currentProjectState.aspectRatio;
              const _origBaseW = currentProjectState._baseW;
              const _origBaseH = currentProjectState._baseH;

              const targetAspect = selectedRatio || _origAspect || '16:9';
              const baseRes = _origRes || '1080p';
              const authoredDims = (window.getProjectDimensions ? window.getProjectDimensions(baseRes, _origAspect || targetAspect) : [1920, 1080]);
              const nativeBaseW = _origBaseW || authoredDims[0];
              const nativeBaseH = _origBaseH || authoredDims[1];

              currentProjectState._nativeBaseW = nativeBaseW;
              currentProjectState._nativeBaseH = nativeBaseH;
              currentProjectState._nativeRes = baseRes;
              currentProjectState._nativeAspect = targetAspect;

              currentProjectState._baseW = nativeBaseW;
              currentProjectState._baseH = nativeBaseH;

              currentProjectState.resolution = res;
              currentProjectState.fps = fps;
              currentProjectState.aspectRatio = targetAspect;

              try {
                const videoIncludeAudio = document.getElementById('export-video-audio') ? document.getElementById('export-video-audio').checked : true;
                const transparentToggleEl = document.getElementById('export-video-transparent');
                const videoTransparent = (codec === 'h265' || codec === 'prores') && Boolean(transparentToggleEl && transparentToggleEl.checked);
                const outFormat = (codec === 'prores' || videoTransparent) ? 'mov' : 'mp4';
                await exportVideoMP4(preset, customName, outFormat, codec, {
                  includeAudio: videoIncludeAudio,
                  transparent: videoTransparent
                });
              } finally {
                currentProjectState.resolution = _origRes;
                currentProjectState.fps = _origFps;
                currentProjectState.aspectRatio = _origAspect;
                if (_origBaseW !== undefined) currentProjectState._baseW = _origBaseW; else delete currentProjectState._baseW;
                if (_origBaseH !== undefined) currentProjectState._baseH = _origBaseH; else delete currentProjectState._baseH;
                delete currentProjectState._nativeBaseW;
                delete currentProjectState._nativeBaseH;
                delete currentProjectState._nativeRes;
                delete currentProjectState._nativeAspect;
              }
              break;
            }

            case 'interface': {
              const validatedIfcFps = validateExportFpsInput('export-interface-fps');
              if (validatedIfcFps === null) return;
              const iCfg = getInterfaceExportSettings();
              iCfg.fps = validatedIfcFps;
              const _origRes = currentProjectState.resolution;
              const _origFps = currentProjectState.fps;
              const _origAspect = currentProjectState.aspectRatio;
              const _origBaseW = currentProjectState._baseW;
              const _origBaseH = currentProjectState._baseH;

              const compDims = (typeof window.getProjectDimensions === 'function')
                ? window.getProjectDimensions(_origRes || '1080p', _origAspect || '16:9')
                : null;
              if (!compDims || !compDims[0] || !compDims[1]) {
                if (typeof showEditorToast === 'function') {
                  showEditorToast('Gagal menentukan ukuran komposisi proyek', 2400, 'error');
                }
                return;
              }

              const nativeBaseW = _origBaseW || compDims[0];
              const nativeBaseH = _origBaseH || compDims[1];

              currentProjectState._nativeBaseW = nativeBaseW;
              currentProjectState._nativeBaseH = nativeBaseH;
              currentProjectState._nativeRes = _origRes || '1080p';
              currentProjectState._nativeAspect = _origAspect || '16:9';
              currentProjectState._baseW = nativeBaseW;
              currentProjectState._baseH = nativeBaseH;
              currentProjectState.fps = iCfg.fps;

              try {
                await exportVideoMP4(iCfg.preset, iCfg.customName || `${currentProjectState.name || 'New_Project'}_Interface`, 'mp4', iCfg.codec, {
                  mode: 'interface',
                  includeAudio: iCfg.includeAudio,
                  interfaceConfig: {
                    layout: iCfg.layout,
                    resolution: iCfg.resLabel,
                    scrollMode: iCfg.scrollMode,
                    highlightActive: iCfg.highlightActive,
                    showKeyframes: iCfg.showKeyframes,
                    showWireframe: iCfg.showWireframe,
                    inOutZoom: iCfg.inOutZoom,
                    interfaceMotionBlur: iCfg.interfaceMotionBlur
                  }
                });
              } finally {
                currentProjectState.resolution = _origRes;
                currentProjectState.fps = _origFps;
                currentProjectState.aspectRatio = _origAspect;
                if (_origBaseW !== undefined) currentProjectState._baseW = _origBaseW; else delete currentProjectState._baseW;
                if (_origBaseH !== undefined) currentProjectState._baseH = _origBaseH; else delete currentProjectState._baseH;
                delete currentProjectState._nativeBaseW;
                delete currentProjectState._nativeBaseH;
                delete currentProjectState._nativeRes;
                delete currentProjectState._nativeAspect;
              }
              break;
            }

            case 'frame': {
              await exportCurrentFrameAsPNG();
              break;
            }

            case 'sequence': {
              // Read sequence settings
              const seqAspectGrid = document.getElementById('export-seq-aspect-grid');
              const seqSelectedRatio = seqAspectGrid?.querySelector('.aspect-ratio-frame.is-selected')?.dataset.val || currentProjectState.aspectRatio || '16:9';
              let seqRes = '';
              if (seqSelectedRatio === 'Custom') {
                const cw = parseInt(document.getElementById('export-seq-custom-res-w')?.value, 10);
                const ch = parseInt(document.getElementById('export-seq-custom-res-h')?.value, 10);
                if (!cw || !ch || cw <= 0 || ch <= 0 || isNaN(cw) || isNaN(ch)) {
                  if (typeof showEditorToast === 'function') {
                    showEditorToast('Resolusi image sequence kustom tidak valid! Masukkan angka lebar dan tinggi yang benar.', 3000, 'error');
                  }
                  return;
                }
                seqRes = `${cw}x${ch}`;
              } else {
                const dd = document.getElementById('dropdown-export-seq-resolution');
                seqRes = dd?.dataset.value;
                if (!seqRes) {
                  if (typeof showEditorToast === 'function') {
                    showEditorToast('Pilih resolusi image sequence yang valid!', 3000, 'error');
                  }
                  return;
                }
              }

              const seqFps = validateExportFpsInput('export-seq-fps');
              if (seqFps === null) return;

              const _origRes2 = currentProjectState.resolution;
              const _origFps2 = currentProjectState.fps;
              const _origAspect2 = currentProjectState.aspectRatio;
              const _origBaseW2 = currentProjectState._baseW;
              const _origBaseH2 = currentProjectState._baseH;

              const seqTargetAspect = seqSelectedRatio || _origAspect2 || '16:9';
              const seqBaseRes = _origRes2 || '1080p';
              const seqAuthoredDims = (window.getProjectDimensions ? window.getProjectDimensions(seqBaseRes, _origAspect2 || seqTargetAspect) : [1920, 1080]);
              const seqNativeBaseW = _origBaseW2 || seqAuthoredDims[0];
              const seqNativeBaseH = _origBaseH2 || seqAuthoredDims[1];

              currentProjectState._nativeBaseW = seqNativeBaseW;
              currentProjectState._nativeBaseH = seqNativeBaseH;
              currentProjectState._nativeRes = seqBaseRes;
              currentProjectState._nativeAspect = seqTargetAspect;

              currentProjectState._baseW = seqNativeBaseW;
              currentProjectState._baseH = seqNativeBaseH;

              currentProjectState.resolution = seqRes;
              currentProjectState.fps = seqFps;
              currentProjectState.aspectRatio = seqTargetAspect;

              try {
                await exportImageSequenceZIP();
              } finally {
                currentProjectState.resolution = _origRes2;
                currentProjectState.fps = _origFps2;
                currentProjectState.aspectRatio = _origAspect2;
                if (_origBaseW2 !== undefined) currentProjectState._baseW = _origBaseW2; else delete currentProjectState._baseW;
                if (_origBaseH2 !== undefined) currentProjectState._baseH = _origBaseH2; else delete currentProjectState._baseH;
                delete currentProjectState._nativeBaseW;
                delete currentProjectState._nativeBaseH;
                delete currentProjectState._nativeRes;
                delete currentProjectState._nativeAspect;
              }
              break;
            }

            case 'project': {
              if (typeof exportCurrentProjectOFTSAction === 'function') {
                await exportCurrentProjectOFTSAction();
              }
              break;
            }

            case 'link': {
              await exportProjectToShareLinkAction();
              break;
            }
          }
        });
      }

      // Capture compressed thumbnail (~3-5KB) specifically for cloud storage
      function captureCompressedShareThumbnail() {
        try {
          const canvas = document.getElementById('editor-active-canvas');
          if (!canvas || !canvas.width || !canvas.height) return '';
          const maxDim = 200;
          let w = maxDim;
          let h = Math.max(1, Math.round(maxDim * (canvas.height / canvas.width)));
          if (canvas.height > canvas.width) {
            h = maxDim;
            w = Math.max(1, Math.round(maxDim * (canvas.width / canvas.height)));
          }
          const off = document.createElement('canvas');
          off.width = w; off.height = h;
          const ctx = off.getContext('2d');
          ctx.fillStyle = (getComputedStyle(document.documentElement).getPropertyValue('--bg-canvas').trim() || 'transparent');
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(canvas, 0, 0, w, h);
          return off.toDataURL('image/jpeg', 0.55) || '';
        } catch (_) {
          return '';
        }
      }

      async function compressThumbnailForShare(thumbDataUrl, maxDim = 200, quality = 0.55) {
        if (!thumbDataUrl || typeof thumbDataUrl !== 'string') return '';
        if (thumbDataUrl.length < 8000 && (thumbDataUrl.startsWith('data:image/jpeg;base64,') || thumbDataUrl.startsWith('data:image/webp;base64,'))) {
          return thumbDataUrl;
        }
        return new Promise((resolve) => {
          try {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
              try {
                const w = img.naturalWidth || img.width || 200;
                const h = img.naturalHeight || img.height || 112;
                let targetW = maxDim;
                let targetH = Math.max(1, Math.round(maxDim * (h / w)));
                if (h > w) {
                  targetH = maxDim;
                  targetW = Math.max(1, Math.round(maxDim * (w / h)));
                }
                const canvas = document.createElement('canvas');
                canvas.width = targetW;
                canvas.height = targetH;
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = (getComputedStyle(document.documentElement).getPropertyValue('--bg-canvas').trim() || 'transparent');
                ctx.fillRect(0, 0, targetW, targetH);
                ctx.drawImage(img, 0, 0, targetW, targetH);
                const compressed = canvas.toDataURL('image/jpeg', quality);
                resolve(compressed || (thumbDataUrl.length <= 30000 ? thumbDataUrl : ''));
              } catch (_) {
                resolve(thumbDataUrl.length <= 30000 ? thumbDataUrl : '');
              }
            };
            img.onerror = () => resolve(thumbDataUrl.length <= 30000 ? thumbDataUrl : '');
            img.src = thumbDataUrl;
          } catch (_) {
            resolve('');
          }
        });
      }
      window.compressThumbnailForShare = compressThumbnailForShare;
      /**
       * Captures an HD 3:4 (900x1200) portrait cropped thumbnail specifically for QR card & Catbox upload
       */
      function captureProjectQRThumbnailHD() {
        try {
          const canvas = document.getElementById('editor-active-canvas');
          if (!canvas || !canvas.width || !canvas.height) return null;
          const W = 900, H = 1200;
          const off = document.createElement('canvas');
          off.width = W;
          off.height = H;
          const ctx = off.getContext('2d');

          ctx.fillStyle = (getComputedStyle(document.documentElement).getPropertyValue('--bg-canvas').trim() || 'transparent');
          ctx.fillRect(0, 0, W, H);

          const cW = canvas.width;
          const cH = canvas.height;
          const scale = Math.max(W / cW, H / cH);
          const sW = W / scale;
          const sH = H / scale;
          const sX = (cW - sW) / 2;
          const sY = (cH - sH) / 2;

          ctx.drawImage(canvas, sX, sY, sW, sH, 0, 0, W, H);
          return off.toDataURL('image/jpeg', 0.85);
        } catch (_) {
          return null;
        }
      }
      window.captureProjectQRThumbnailHD = captureProjectQRThumbnailHD;

      function dataUrlToBlobHelper(dataUrl) {
        if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) return null;
        try {
          const arr = dataUrl.split(',');
          const mime = arr[0].match(/:(.*?);/)[1];
          const bstr = atob(arr[1]);
          let n = bstr.length;
          const u8arr = new Uint8Array(n);
          while (n--) u8arr[n] = bstr.charCodeAt(n);
          return new Blob([u8arr], { type: mime });
        } catch (_) {
          return null;
        }
      }

      async function exportProjectToShareLinkAction() {
        if (!window.FishDatabase) {
          alert('Database module not ready.');
          return;
        }

        const showOFTSProgress = (typeof window.showOFTSProgressModal === 'function' ? window.showOFTSProgressModal : (window.FishDatabase && window.FishDatabase.showOFTSProgressModal));
        const updateOFTSProg = (typeof window.updateOFTSProgress === 'function' ? window.updateOFTSProgress : (window.FishDatabase && window.FishDatabase.updateOFTSProgress));
        const hideOFTSProgress = (typeof window.hideOFTSProgressModal === 'function' ? window.hideOFTSProgressModal : (window.FishDatabase && window.FishDatabase.hideOFTSProgressModal));

        // Save current changes first
        if (typeof saveCurrentProjectLayers === 'function') {
          await saveCurrentProjectLayers(true);
        }

        try {
          if (typeof showOFTSProgress === 'function') {
            showOFTSProgress('Sharing Project', 0, 'Packing .ofts bundle...');
          }

          // Pre-capture HD 3:4 (900x1200) thumbnail for archive and Catbox
          const hdThumbDataUrl = captureProjectQRThumbnailHD();
          const hdThumbBlob = hdThumbDataUrl ? dataUrlToBlobHelper(hdThumbDataUrl) : null;

          // 1. Generate package keeping progress modal open (0% - 50%)
          const zipBlob = await window.FishDatabase.exportProjectToOFTS(currentProjectState.id, {
            skipDownload: true,
            keepProgressOpen: true,
            thumbnailBlob: hdThumbBlob
          });

          if (!zipBlob) {
            if (typeof hideOFTSProgress === 'function') hideOFTSProgress();
            return;
          }

          // Check project size limit (15MB)
          const MAX_SHARE_SIZE = 15 * 1024 * 1024; // 15MB
          if (zipBlob.size > MAX_SHARE_SIZE) {
            if (typeof hideOFTSProgress === 'function') hideOFTSProgress();
            const formattedSize = window.FishDatabase ? window.FishDatabase.formatBytes(zipBlob.size) : `${(zipBlob.size / (1024 * 1024)).toFixed(1)} MB`;
            const shouldSaveLocal = confirm(
              `Project size (${formattedSize}) exceeds the 15MB share limit.\n\n` +
              `Cloud link sharing is limited to 15MB. Please save the project directly to your local device (.ofts).\n\n` +
              `Download project to your device now?`
            );
            if (shouldSaveLocal) {
              if (window.FishDatabase && typeof window.FishDatabase.exportProjectToOFTS === 'function') {
                await window.FishDatabase.exportProjectToOFTS(currentProjectState.id);
              }
            }
            return;
          }

          if (typeof updateOFTSProg === 'function') {
            updateOFTSProg(50, 'Package prepared. Connecting to cloud storage...');
          }

          // 2. Guarantee ultra-compressed fallback thumbnail (~3-5KB)
          let thumb = captureCompressedShareThumbnail();
          if (!thumb && currentProjectState.thumbnail) {
            if (typeof window.compressThumbnailForShare === 'function') {
              thumb = await window.compressThumbnailForShare(currentProjectState.thumbnail);
            } else {
              thumb = currentProjectState.thumbnail.slice(0, 30000);
            }
          }

          // 3. Send to API (/api/share) with live upload progress (50% - 95%)
          const fd = new FormData();
          fd.append('file', zipBlob, (currentProjectState.name || 'Project') + '.ofts');
          if (hdThumbBlob) {
            fd.append('thumbnailFile', hdThumbBlob, `${(currentProjectState.name || 'Project').replace(/[^a-zA-Z0-9_-]/g, '_')}_thumb.jpg`);
          }
          fd.append('name', currentProjectState.name || 'Untitled Project');
          fd.append('specs', `${currentProjectState.resolution || '1080p'} • ${currentProjectState.fps || 60} fps`);
          fd.append('aspectRatio', currentProjectState.aspectRatio || '16:9');
          fd.append('size', window.FishDatabase ? window.FishDatabase.formatBytes(zipBlob.size) : '1.0 MB');
          fd.append('thumbnail', thumb);

          const json = await new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            const shareEndpoint = (window.location.protocol === 'file:' || (window.location.hostname && window.location.hostname !== 'studio.cutefish.my.id' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1'))
              ? 'https://studio.cutefish.my.id/api/share'
              : '/api/share';
            xhr.open('POST', shareEndpoint, true);
            const shareToken = localStorage.getItem('oft_share_token');
            if (shareToken) {
              xhr.setRequestHeader('x-share-token', shareToken);
            }
            xhr.timeout = 20000; // 20 seconds timeout prevents hanging

            xhr.upload.onprogress = (e) => {
              if (e.lengthComputable && e.total > 0) {
                const uploadPct = 50 + Math.round((e.loaded / e.total) * 45); // 50% -> 95%
                const pctUploadOnly = Math.round((e.loaded / e.total) * 100);
                if (typeof updateOFTSProg === 'function') {
                  updateOFTSProg(uploadPct, `Uploading to storage (${pctUploadOnly}%)...`);
                }
              }
            };

            xhr.onload = () => {
              if (xhr.status !== 200) {
                let errText = `Server returned status ${xhr.status}`;
                try {
                  const errJson = JSON.parse(xhr.responseText);
                  if (errJson && errJson.error) errText = errJson.error;
                } catch (_) {}
                reject(new Error(errText));
                return;
              }

              try {
                if (typeof updateOFTSProg === 'function') {
                  updateOFTSProg(98, 'Generating QR code & short link...');
                }
                const res = JSON.parse(xhr.responseText);
                resolve(res);
              } catch (err) {
                reject(new Error('Invalid response from server'));
              }
            };

            xhr.ontimeout = () => {
              reject(new Error('Cloud upload timed out (20s). Storage service is slow or unresponsive.'));
            };

            xhr.onerror = () => reject(new Error('Network error connecting to share service'));
            xhr.send(fd);
          });

          if (!json.success || !json.shareUrl) {
            if (typeof hideOFTSProgress === 'function') hideOFTSProgress();
            alert('Share upload failed: ' + (json.error || 'Server error'));
            return;
          }

          if (typeof updateOFTSProg === 'function') {
            updateOFTSProg(100, 'Ready!');
          }
          await new Promise(r => setTimeout(r, 280));

          if (typeof hideOFTSProgress === 'function') {
            hideOFTSProgress();
          }

          // Save to persistent uploaded projects storage
          if (window.FishDatabase && typeof window.FishDatabase.saveUploadedProject === 'function') {
            const rec = json.record || {};
            window.FishDatabase.saveUploadedProject({
              id: String(json.id || rec.id),
              name: rec.name || currentProjectState.name || 'Untitled Project',
              specs: rec.specs || `${currentProjectState.resolution || '1080p'} • ${currentProjectState.fps || 60} fps`,
              size: rec.size || (window.FishDatabase ? window.FishDatabase.formatBytes(zipBlob.size) : '1.0 MB'),
              aspectRatio: rec.aspectRatio || currentProjectState.aspectRatio || '16:9',
              thumbnail: rec.thumbnail || thumb || '',
              shareUrl: json.shareUrl,
              fileUrl: rec.fileUrl || json.catboxUrl || '',
              createdAt: rec.createdAt || Date.now()
            });
          }

          // 4. Open QR Share Modal with real shortlink and metadata
          await openQRShareModal(json.shareUrl, json.record || json);
        } catch (err) {
          console.error('[FishExport:Link]', err);
          const errMsg = err && (err.message || String(err));
          if (errMsg && errMsg.includes('15MB')) {
            const shouldSaveLocal = confirm(
              `${errMsg}\n\nDownload project to your device (.ofts) now?`
            );
            if (shouldSaveLocal) {
              if (window.FishDatabase && typeof window.FishDatabase.exportProjectToOFTS === 'function') {
                await window.FishDatabase.exportProjectToOFTS(currentProjectState.id);
              }
            }
          } else if (errMsg && errMsg.includes('Token tidak ada')) {
            if (typeof showEditorToast === 'function') {
              showEditorToast('Token tidak ada, cek .env mu');
            } else {
              alert('Token tidak ada, cek .env mu');
            }
          } else {
            alert('Failed to generate project link: ' + errMsg);
          }
        } finally {
          window.isExporting = false;
          if (typeof document !== 'undefined') {
            document.body.classList.remove('is-exporting');
            const progModal = document.getElementById('modal-ofts-progress');
            if (progModal) progModal.classList.remove('is-active');
          }
          if (typeof hideOFTSProgress === 'function') {
            hideOFTSProgress();
          }
          if (typeof updatePlayButtonUI === 'function') {
            try { updatePlayButtonUI(); } catch (_) {}
          }
        }
      }
      window.exportProjectToShareLinkAction = exportProjectToShareLinkAction;

      // ---- QR Share Modal ----
      let _qrShareUrl = '';
      let _cachedQRCardDataUrl = '';

      function drawImageCover(ctx, img, targetX, targetY, targetW, targetH) {
        const imgW = img.videoWidth || img.naturalWidth || img.width;
        const imgH = img.videoHeight || img.naturalHeight || img.height;
        if (!imgW || !imgH) return;
        const imgRatio = imgW / imgH;
        const targetRatio = targetW / targetH;
        let sX = 0, sY = 0, sW = imgW, sH = imgH;
        if (imgRatio > targetRatio) {
          sW = imgH * targetRatio;
          sX = (imgW - sW) / 2;
        } else {
          sH = imgW / targetRatio;
          sY = (imgH - sH) / 2;
        }
        ctx.drawImage(img, sX, sY, sW, sH, targetX, targetY, targetW, targetH);
      }

      async function generateQRCardCanvas(shareUrl, record) {
        const W = 900, H = 1200;
        const c = document.createElement('canvas');
        c.width = W;
        c.height = H;
        const ctx = c.getContext('2d');

        // 1. Base dark background
        ctx.fillStyle = '#0d1109';
        ctx.fillRect(0, 0, W, H);

        // 2. Background thumbnail (COVER aspect ratio, NEVER stretched)
        let thumbSrc = (record && record.thumbnail) || null;
        if (!thumbSrc && typeof captureProjectQRThumbnailHD === 'function') {
          try { thumbSrc = captureProjectQRThumbnailHD(); } catch (_) {}
        }
        if (!thumbSrc && currentProjectState && currentProjectState.thumbnail) {
          thumbSrc = currentProjectState.thumbnail;
        }

        if (thumbSrc && typeof thumbSrc === 'string') {
          try {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            await new Promise((res, rej) => {
              img.onload = res;
              img.onerror = rej;
              img.src = thumbSrc;
            });
            ctx.save();
            ctx.globalAlpha = 0.40;
            drawImageCover(ctx, img, 0, 0, W, H);
            ctx.restore();
          } catch (_) {}
        }

        // Dark gradient-free overlay on thumbnail to guarantee high contrast
        ctx.fillStyle = 'rgba(13, 17, 9, 0.75)';
        ctx.fillRect(0, 0, W, H);

        // Card border inside canvas
        ctx.strokeStyle = '#222d1b';
        ctx.lineWidth = 6;
        ctx.strokeRect(3, 3, W - 6, H - 6);

        // 3. Header: Project Name (Centered, Cal Sans, truncated with ellipsis if long)
        ctx.fillStyle = '#98ce7b';
        ctx.font = 'bold 46px "Cal Sans", -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        let pName = (record && record.name) || (currentProjectState && currentProjectState.name) || 'Untitled Project';
        pName = String(pName).trim();
        if (ctx.measureText(pName).width > 740) {
          while (pName.length > 3 && ctx.measureText(pName + '…').width > 740) {
            pName = pName.slice(0, -1);
          }
          pName += '…';
        }
        ctx.fillText(pName, W / 2, 95);

        // Header Subtitle: Specs & Resolution metadata
        let specsText = '';
        if (record && (record.specs || record.size)) {
          specsText = [record.specs, record.size].filter(Boolean).join(' • ');
        } else if (currentProjectState) {
          specsText = `${currentProjectState.resolution || '1080p'} • ${currentProjectState.fps || 60} fps`;
        }
        if (specsText) {
          ctx.fillStyle = '#8fa886';
          ctx.font = '500 23px "Cal Sans", -apple-system, BlinkMacSystemFont, sans-serif';
          ctx.fillText(specsText, W / 2, 145);
        }

        // 4. QR Code Box (White container card with rounded corners, prominent & scannable)
        const qrBoxSize = 640;
        const qrBoxX = (W - qrBoxSize) / 2; // 130
        const qrBoxY = 195;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 32);
        } else {
          ctx.rect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize);
        }
        ctx.fill();

        // Draw QR code from scratch element
        const qrWrap = document.getElementById('qr-share-qr-wrap');
        const qrCanvas = qrWrap ? qrWrap.querySelector('canvas') : null;
        const qrImg = qrWrap ? qrWrap.querySelector('img') : null;
        const pad = 36;
        const qrInnerSize = qrBoxSize - pad * 2; // 568

        if (qrCanvas && qrCanvas.width > 0 && qrCanvas.height > 0) {
          ctx.drawImage(qrCanvas, qrBoxX + pad, qrBoxY + pad, qrInnerSize, qrInnerSize);
        } else if (qrImg && qrImg.complete && qrImg.naturalWidth > 0) {
          ctx.drawImage(qrImg, qrBoxX + pad, qrBoxY + pad, qrInnerSize, qrInnerSize);
        } else {
          throw new Error('QR code element failed to generate');
        }

        // 5. Action Instruction Prompt
        ctx.fillStyle = '#c0dbc0';
        ctx.font = '600 23px "Cal Sans", -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Scan with camera to import project', W / 2, 905);

        // 6. Branding Footer: Premium Capsule Pill Badge (App Icon + "FishTools Studio")
        let iconLoaded = false;
        const appIcon = new Image();
        try {
          await new Promise((res, rej) => {
            appIcon.onload = res;
            appIcon.onerror = rej;
            appIcon.src = 'assets/icon-192.png';
          });
          iconLoaded = true;
        } catch (_) {
          try {
            await new Promise((res, rej) => {
              appIcon.onload = res;
              appIcon.onerror = rej;
              appIcon.src = 'assets/icon.svg';
            });
            iconLoaded = true;
          } catch (_) {}
        }

        const brandPillY = 1015;
        const brandPillH = 72;
        const iconSize = 44;
        const gap = 16;
        const brandText = 'FishTools Studio';

        ctx.font = 'bold 30px "Cal Sans", -apple-system, BlinkMacSystemFont, sans-serif';
        const textW = ctx.measureText(brandText).width;
        const innerW = (iconLoaded ? iconSize + gap : 0) + textW;
        const pillPaddingX = 32;
        const pillW = innerW + pillPaddingX * 2;
        const pillX = (W - pillW) / 2;
        const pillY = brandPillY - brandPillH / 2;

        // Draw pill container
        ctx.fillStyle = '#151c12';
        ctx.strokeStyle = '#2d3e26';
        ctx.lineWidth = 2;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(pillX, pillY, pillW, brandPillH, brandPillH / 2);
        } else {
          ctx.rect(pillX, pillY, pillW, brandPillH);
        }
        ctx.fill();
        ctx.stroke();

        // Draw icon & text inside pill
        const contentStartX = pillX + pillPaddingX;
        if (iconLoaded) {
          ctx.save();
          ctx.beginPath();
          if (typeof ctx.roundRect === 'function') {
            ctx.roundRect(contentStartX, brandPillY - iconSize / 2, iconSize, iconSize, 10);
          } else {
            ctx.rect(contentStartX, brandPillY - iconSize / 2, iconSize, iconSize);
          }
          ctx.clip();
          ctx.drawImage(appIcon, contentStartX, brandPillY - iconSize / 2, iconSize, iconSize);
          ctx.restore();
        }

        const textStartX = iconLoaded ? contentStartX + iconSize + gap : contentStartX;
        ctx.fillStyle = '#98ce7b';
        ctx.font = 'bold 30px "Cal Sans", -apple-system, BlinkMacSystemFont, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(brandText, textStartX, brandPillY);

        return c;
      }

      async function openQRShareModal(shareUrl, record) {
        window.isExporting = false;
        if (typeof document !== 'undefined') document.body.classList.remove('is-exporting');
        if (typeof updatePlayButtonUI === 'function') {
          try { updatePlayButtonUI(); } catch (_) {}
        }
        const backdrop = document.getElementById('qr-share-backdrop');
        if (!backdrop) return;

        _qrShareUrl = shareUrl || `${window.location.origin}/1`;
        _cachedQRCardDataUrl = '';

        const qrWrap = document.getElementById('qr-share-qr-wrap');
        const cardContainer = backdrop.querySelector('.qr-share-card');
        const renderedImg = document.getElementById('qr-share-rendered-img');
        const downloadBtn = document.getElementById('qr-btn-download');

        const handleQrFailure = () => {
          _cachedQRCardDataUrl = '';
          if (qrWrap) qrWrap.innerHTML = '';
          if (cardContainer) {
            cardContainer.classList.remove('skeleton-loading');
            cardContainer.classList.add('is-hidden');
          }
          if (renderedImg) {
            renderedImg.removeAttribute('src');
            renderedImg.classList.add('is-hidden');
          }
          if (downloadBtn) downloadBtn.classList.add('is-hidden');
          backdrop.classList.add('is-active');
          if (typeof showEditorToast === 'function') {
            showEditorToast('Gagal membuat QR Code. Silakan gunakan tombol Copy Link.', 3500, 'error');
          }
        };

        // 1. Generate QR code in hidden container with 500px resolution
        let qrOk = false;
        if (qrWrap) {
          if (!window.QRCode && typeof window.ensureQRCode === 'function') {
            try { await window.ensureQRCode(); } catch (_) {}
          }
          qrOk = generateQRToElement(_qrShareUrl, qrWrap, 500);
          if (qrOk) {
            await new Promise(r => setTimeout(r, 80));
            const qrImgEl = qrWrap.querySelector('img');
            if (qrImgEl && !qrImgEl.complete) {
              await new Promise(r => {
                qrImgEl.onload = r;
                qrImgEl.onerror = r;
                setTimeout(r, 200);
              });
            }
          }
        }

        if (!qrOk) {
          handleQrFailure();
          return;
        }

        if (cardContainer) {
          cardContainer.classList.remove('is-hidden');
          cardContainer.classList.add('skeleton-loading');
        }
        if (renderedImg) renderedImg.classList.add('is-hidden');
        if (downloadBtn) downloadBtn.classList.remove('is-hidden');

        backdrop.classList.add('is-active');

        // 2. Render pixel-perfect WYSIWYG canvas and bind directly to image preview
        try {
          const cardCanvas = await generateQRCardCanvas(_qrShareUrl, record);
          _cachedQRCardDataUrl = cardCanvas.toDataURL('image/png');
          if (qrWrap) qrWrap.innerHTML = '';
          if (renderedImg) {
            renderedImg.src = _cachedQRCardDataUrl;
            renderedImg.onload = () => {
              if (cardContainer) cardContainer.classList.remove('skeleton-loading');
              renderedImg.classList.remove('is-hidden');
            };
            if (renderedImg.complete) {
              if (cardContainer) cardContainer.classList.remove('skeleton-loading');
              renderedImg.classList.remove('is-hidden');
            }
          }
        } catch (err) {
          console.error('[FishExport:QRCard]', err);
          handleQrFailure();
        }
      }

      // QR close button & backdrop outside click
      const _qrCloseBtn = document.getElementById('qr-btn-close');
      if (_qrCloseBtn) {
        _qrCloseBtn.addEventListener('click', () => {
          const backdrop = document.getElementById('qr-share-backdrop');
          if (backdrop) backdrop.classList.remove('is-active');
        });
      }

      const _qrBackdropEl = document.getElementById('qr-share-backdrop');
      if (_qrBackdropEl) {
        _qrBackdropEl.addEventListener('click', (e) => {
          if (e.target === _qrBackdropEl) {
            _qrBackdropEl.classList.remove('is-active');
          }
        });
      }

      // Editor Toast Notification
      let _editorToastTimer = null;
      function showEditorToast(text, duration = 2200, type = 'info') {
        let toast = document.querySelector('.editor-toast');
        if (!toast) {
          toast = document.createElement('div');
          toast.className = 'editor-toast';
          document.body.appendChild(toast);
        }
        toast.textContent = text;
        if (type === 'error' || type === 'warn') {
          toast.classList.add('toast-error');
        } else {
          toast.classList.remove('toast-error');
        }
        toast.classList.add('is-visible');
        if (_editorToastTimer) clearTimeout(_editorToastTimer);
        _editorToastTimer = setTimeout(() => {
          toast.classList.remove('is-visible');
          toast.classList.remove('toast-error');
        }, duration);
      }
      window.showEditorToast = showEditorToast;
      if (typeof window.showDashboardToast !== 'function') {
        window.showDashboardToast = showEditorToast;
      }


      // QR Copy button
      const _qrCopyBtn = document.getElementById('qr-btn-copy');
      if (_qrCopyBtn) {
        _qrCopyBtn.addEventListener('click', async () => {
          if (_qrShareUrl) {
            const cleanUrl = _qrShareUrl.replace(/^https?:\/\//i, '');
            try {
              await navigator.clipboard.writeText(cleanUrl);
              const origTitle = _qrCopyBtn.title;
              _qrCopyBtn.title = 'Copied!';
              showEditorToast('Link copied to clipboard!');
              setTimeout(() => { _qrCopyBtn.title = origTitle; }, 1800);
            } catch (_) {
              try {
                const ta = document.createElement('textarea');
                ta.value = cleanUrl;
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
                showEditorToast('Link copied to clipboard!');
              } catch (_) {}
            }
          }
        });
      }

      // QR Download button — directly downloads the rendered canvas image
      const _qrDownloadBtn = document.getElementById('qr-btn-download');
      if (_qrDownloadBtn) {
        _qrDownloadBtn.addEventListener('click', () => {
          if (!_cachedQRCardDataUrl) return;
          const a = document.createElement('a');
          a.href = _cachedQRCardDataUrl;
          const name = (currentProjectState && currentProjectState.name) || 'Project';
          a.download = `${name.replace(/[^a-zA-Z0-9_-]/g, '_')}_QR.png`;
          document.body.appendChild(a);
          a.click();
          setTimeout(() => { document.body.removeChild(a); }, 1000);
        });
      }

      // Legacy backward-compat: btn-export-png still works if exists
      const btnExportPNGLegacy = document.getElementById('btn-export-png');
      if (btnExportPNGLegacy) {
        btnExportPNGLegacy.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          exportCurrentFrameAsPNG();
        });
      }

      // Legacy backward-compat: btn-export-video still works if exists
      const btnExportVideoLegacy = document.getElementById('btn-export-video');
      if (btnExportVideoLegacy) {
        btnExportVideoLegacy.addEventListener('click', (e) => {
          e.preventDefault();
          exportVideoMP4('normal');
        });
      }
    })();
  })();


    // Global UI Protection: Disable Ctrl + Wheel Browser Zoom to avoid distorting editor panes & preview canvas
    window.addEventListener('wheel', (e) => {
      if (e.ctrlKey && !e.target.closest('#editor-preview-container')) {
        e.preventDefault();
      }
    }, { passive: false });

    // Welcome and Donate modal helpers in editor
    window.closeWelcomeModal = function() {
      const checkbox = document.getElementById('welcome-dismiss-checkbox');
      if (checkbox && checkbox.checked) {
        try { localStorage.setItem('oft_seen_welcome_v1', '1'); } catch (_) {}
      }
      if (window.Modal) window.Modal.close();
    };

    window.openDonateFromWelcome = function() {
      const checkbox = document.getElementById('welcome-dismiss-checkbox');
      if (checkbox && checkbox.checked) {
        try { localStorage.setItem('oft_seen_welcome_v1', '1'); } catch (_) {}
      }
      if (window.Modal) window.Modal.open('modal-donate');
    };

    window.toggleQrisDisplay = function() {
      const content = document.getElementById('donate-qris-content');
      const arrow = document.getElementById('qris-arrow-icon');
      if (!content) return;
      const isHidden = content.classList.contains('is-hidden') || content.style.display === 'none' || (!content.style.display && getComputedStyle(content).display === 'none');
      if (isHidden) {
        content.classList.remove('is-hidden');
        content.style.display = 'flex';
        if (arrow) arrow.classList.add('is-open');
      } else {
        content.classList.add('is-hidden');
        content.style.display = 'none';
        if (arrow) arrow.classList.remove('is-open');
      }
    };

    // =========================================================================
    // Preview AI Matting Progress Single Morphing Widget (Circle -> Card)
    // =========================================================================
    function initPreviewMattingWidget() {
      const widget = document.getElementById('preview-matting-widget');
      const percentEl = document.getElementById('preview-matting-percent');
      const ringFill = document.getElementById('preview-matting-ring-fill');
      const list = document.getElementById('matting-widget-list');
      const closeBtn = document.getElementById('matting-widget-close');

      if (!widget) return;

      let isExpanded = false;

      function expandWidget() {
        if (isExpanded) return;
        isExpanded = true;
        widget.classList.add('is-expanded');
      }

      function collapseWidget() {
        isExpanded = false;
        widget.classList.remove('is-expanded');
      }

      widget.addEventListener('click', (e) => {
        if (!isExpanded) {
          e.stopPropagation();
          expandWidget();
        }
      });

      if (closeBtn) {
        closeBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (hideTimeout) {
            clearTimeout(hideTimeout);
            hideTimeout = null;
          }
          collapseWidget();
          widget.classList.add('hidden');
        });
      }

      document.addEventListener('click', (e) => {
        if (isExpanded && !widget.contains(e.target)) {
          collapseWidget();
        }
      });

      let hideTimeout = null;

      function getAllActiveTasks() {
        const bgTasks = (window.FishBgRemovalEngine && typeof window.FishBgRemovalEngine.getActiveTasks === 'function')
          ? window.FishBgRemovalEngine.getActiveTasks().filter(t => !t.cancelled)
          : [];
        return bgTasks;
      }

      function updateUI() {
        const activeTasks = getAllActiveTasks();
        const errorTasks = activeTasks.filter(t => !t.cancelled && t.status === 'error');
        const inProgressTasks = activeTasks.filter(t => {
          return !t.cancelled && t.status !== 'error' && t.percent < 100 && t.status !== 'done' && t.status !== 'Ready' && !String(t.status).includes('100% Ready');
        });

        if (activeTasks.length === 0) {
          widget.classList.add('hidden');
          if (isExpanded) collapseWidget();
          return;
        }

        // If no tasks in progress and no error tasks and widget is already hidden, keep it hidden
        if (inProgressTasks.length === 0 && errorTasks.length === 0 && widget.classList.contains('hidden')) {
          return;
        }

        // Auto-dismiss when everything is complete (or after displaying error briefly)
        if (inProgressTasks.length === 0) {
          if (errorTasks.length > 0) {
            widget.classList.remove('hidden');
          }
          if (!hideTimeout) {
            hideTimeout = setTimeout(() => {
              collapseWidget();
              widget.classList.add('hidden');
              hideTimeout = null;
            }, errorTasks.length > 0 ? 4500 : 3000);
          }
        } else {
          if (hideTimeout) {
            clearTimeout(hideTimeout);
            hideTimeout = null;
          }
          widget.classList.remove('hidden');
        }

        const hasOnlyErrors = (inProgressTasks.length === 0 && errorTasks.length > 0);
        const displayPct = inProgressTasks.length > 0
          ? Math.round(inProgressTasks.reduce((sum, t) => sum + (t.percent || 0), 0) / inProgressTasks.length)
          : (hasOnlyErrors ? 0 : 100);

        if (percentEl) {
          percentEl.textContent = hasOnlyErrors ? '!' : `${displayPct}%`;
        }

        if (ringFill) {
          const circumference = 84.823;
          const offset = circumference * (1 - Math.max(0, Math.min(100, displayPct)) / 100);
          ringFill.style.strokeDashoffset = offset;
        }

        widget.title = hasOnlyErrors
          ? `${errorTasks.length} failed task(s) - Click to expand`
          : `${activeTasks.length} task(s) (${displayPct}%) - Click to expand`;

        if (!list) return;
        list.innerHTML = '';

        activeTasks.forEach(task => {
          const row = document.createElement('div');
          row.className = 'matting-task-row';

          const isError = (task.status === 'error');
          const isDone = !isError && (task.percent >= 100 || task.status === 'done' || task.status === 'Ready' || String(task.status).includes('100% Ready'));
          let statusText = '';

          if (isError) {
            statusText = `Error: ${task.error || 'Processing failed'}`;
          } else if (task.status && task.status.startsWith('Downloading model')) {
            statusText = task.status;
          } else if (task.status === 'downloading_model') {
            statusText = 'Downloading model...';
          } else if (task.type === 'video') {
            statusText = task.status && task.status.includes('Waiting')
              ? task.status
              : (isDone ? 'Background Removed (100% Ready)' : `Removing BG: Frame ${task.currentFrame || 0}/${task.totalFrames || 0} (${task.percent || 0}%)`);
          } else {
            statusText = isDone ? 'Background Removed (100% Ready)' : `Processing (${task.percent || 0}%)`;
          }

          const actionHtml = isDone
            ? `<span class="matting-task-done-badge" style="color:var(--color-primary);font-size:12px;display:flex;align-items:center;" title="Complete">
                 <i class='fticon fticon-check' aria-hidden='true'></i>
               </span>`
            : `<button type="button" class="matting-task-cancel" title="${isError ? 'Dismiss' : 'Cancel'}" data-task-id="${task.id}">
                 <i class='fticon fticon-close' style='width:12px;height:12px;font-size:12px;line-height:1;' aria-hidden='true'></i>
               </button>`;

          row.innerHTML = `
            <div class="matting-task-meta">
              <span class="matting-task-name">${task.layerName || 'Media'}</span>
              ${actionHtml}
            </div>
            <div class="matting-task-status">${statusText}</div>
            <div class="matting-task-bar">
              <div class="matting-task-fill" style="width: ${isError ? 0 : (isDone ? 100 : (task.percent || 0))}%;"></div>
            </div>
          `;

          const cancelBtn = row.querySelector('.matting-task-cancel');
          if (cancelBtn) {
            cancelBtn.addEventListener('click', (e) => {
              e.stopPropagation();
              if (window.FishBgRemovalEngine) {
                window.FishBgRemovalEngine.cancelTask(task.id);
              }
            });
          }

          list.appendChild(row);
        });
      }

      if (window.FishBgRemovalEngine && typeof window.FishBgRemovalEngine.addProgressListener === 'function') {
        window.FishBgRemovalEngine.addProgressListener(updateUI);
      }
      updateUI();
    }
    window.initPreviewMattingWidget = initPreviewMattingWidget;

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initPreviewMattingWidget);
    } else {
      initPreviewMattingWidget();
    }
})();
