/**
 * OpenFishTools Studio - Editor Media & Ingestion
 * Manages layerMediaCache, getOrLoadLayerMedia, media pool ingestion, Fill/Stretch/Fit modes,
 * gradient handles, audio decoding, video pooling, and media replacement.
 */
(function() {
  function seekVideoToTime(video, targetTime) {
    return new Promise((resolve) => {
      if (!video) return resolve();
      const onSeeked = () => {
        video.removeEventListener('seeked', onSeeked);
        resolve();
      };
      video.addEventListener('seeked', onSeeked);
      video.currentTime = Math.max(0, targetTime || 0);
    });
  }
  window.seekVideoToTime = seekVideoToTime;

  // Centralized Studio Object URL Tracking Registry
  const _studioObjectUrls = window._studioObjectUrls || new Set();
  window._studioObjectUrls = _studioObjectUrls;

  function trackStudioObjectUrl(url) {
    if (typeof url === 'string' && url.startsWith('blob:')) {
      _studioObjectUrls.add(url);
    }
    return url;
  }
  window.trackStudioObjectUrl = trackStudioObjectUrl;

  function revokeStudioObjectUrl(url) {
    if (typeof url === 'string' && url.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(url);
      } catch (_) {}
      _studioObjectUrls.delete(url);
    }
  }
  window.revokeStudioObjectUrl = revokeStudioObjectUrl;

  function releaseLayerMediaElement(layer) {
    if (!layer) return;
    const cacheKey = (layer.type === 'video' || layer.type === 'audio') ? layer.id : (layer.mediaId || layer.id);
    const media = window.layerMediaCache ? window.layerMediaCache.get(cacheKey) : null;

    if (media && media.videoEl && media.videoEl !== media.el) {
      try {
        media.videoEl.pause();
        media.videoEl.removeAttribute('src');
        if (typeof media.videoEl.load === 'function') media.videoEl.load();
      } catch (_) {}
      if (media.videoEl.parentNode) {
        try { media.videoEl.parentNode.removeChild(media.videoEl); } catch (_) {}
      }
      media.videoEl = null;
    }

    if (media && media.el) {
      if (typeof media.el.pause === 'function') {
        try { media.el.pause(); } catch (_) {}
      }
      try {
        media.el.src = '';
        if (typeof media.el.load === 'function') media.el.load();
      } catch (_) {}
      if (window.FishAudioEngine) {
        try { window.FishAudioEngine.detachMediaElement(media.el); } catch (_) {}
      }
      // Remove element from DOM (#editor-video-mount-pool or body)
      if (media.el.parentNode) {
        try { media.el.parentNode.removeChild(media.el); } catch (_) {}
      }
      // Zero freezeCanvas dimensions to release GPU textures
      if (media.freezeCanvas) {
        media.freezeCanvas.width = 0;
        media.freezeCanvas.height = 0;
        media.freezeCanvas = null;
      }
    }

    if (window.layerMediaCache) {
      window.layerMediaCache.delete(layer.id);
      if (layer.mediaId) {
        const isShared = (window.currentProjectState?.layers || []).some(l => l !== layer && (l.mediaId === layer.mediaId || l.fillMediaId === layer.mediaId));
        if (!isShared) {
          window.layerMediaCache.delete(layer.mediaId);
        }
      }
    }

    // Release scratch canvas GPU backing buffers
    if (layer._textBufferCanvas) {
      layer._textBufferCanvas.width = 0;
      layer._textBufferCanvas.height = 0;
      layer._textBufferCanvas = null;
    }
    if (layer._shapeBufferCanvas) {
      layer._shapeBufferCanvas.width = 0;
      layer._shapeBufferCanvas.height = 0;
      layer._shapeBufferCanvas = null;
    }
    if (layer._precompBufferCanvas) {
      layer._precompBufferCanvas.width = 0;
      layer._precompBufferCanvas.height = 0;
      layer._precompBufferCanvas = null;
    }
    if (layer._fillBufferCanvas) {
      layer._fillBufferCanvas.width = 0;
      layer._fillBufferCanvas.height = 0;
      layer._fillBufferCanvas = null;
    }
    if (layer._mediaFitCanvas) {
      layer._mediaFitCanvas.width = 0;
      layer._mediaFitCanvas.height = 0;
      layer._mediaFitCanvas = null;
    }

    // Invalidate effective animated properties cache for this layer
    if (typeof window.invalidateEffectivePropsCache === 'function') {
      window.invalidateEffectivePropsCache(layer.id);
    }
    if (layer.type === 'video' && window.VideoStreamManager && typeof window.VideoStreamManager.releaseMedia === 'function') {
      const streamKey = window.VideoStreamManager.getSourceKey(layer);
      if (streamKey) window.VideoStreamManager.releaseMedia(streamKey);
    }
  }
  window.releaseLayerMediaElement = releaseLayerMediaElement;

    if (!window.layerMediaCache) window.layerMediaCache = new Map();

    function getLayerMediaDuration(layer) {
      if (!layer) return null;
      if (layer.mediaDuration && isFinite(layer.mediaDuration) && layer.mediaDuration > 0) {
        return layer.mediaDuration;
      }
      if (layer.type === 'video' && window.VideoStreamManager && window.VideoStreamManager.streams) {
        const key = window.VideoStreamManager.getSourceKey(layer);
        const s = key ? window.VideoStreamManager.streams.get(key) : null;
        if (s && isFinite(s.duration) && s.duration > 0) {
          layer.mediaDuration = s.duration;
          return s.duration;
        }
      }
      const media = layerMediaCache.get(layer.mediaId || layer.id);
      if (media && media.el && isFinite(media.el.duration) && media.el.duration > 0) {
        layer.mediaDuration = media.el.duration;
        return media.el.duration;
      }
      return null;
    }
    window.getLayerMediaDuration = getLayerMediaDuration;

    function isNonMp4FallbackContainer(layer, activeItem) {
      if (!layer) return false;
      const lowerName = String(layer.name || (activeItem && activeItem.name) || '').toLowerCase();
      const lowerMime = String(layer.mimeType || (activeItem && activeItem.mimeType) || '').toLowerCase();
      const lowerUrl = (typeof layer.dataUrl === 'string') ? layer.dataUrl.slice(0, 64).toLowerCase() : '';
      return (
        lowerName.endsWith('.webm') || lowerName.endsWith('.mkv') || lowerName.endsWith('.ogv') ||
        lowerMime.includes('webm') || lowerMime.includes('matroska') || lowerMime.includes('ogg') ||
        lowerUrl.startsWith('data:video/webm') || lowerUrl.startsWith('data:video/x-matroska') || lowerUrl.startsWith('data:video/ogg')
      );
    }
    window.isNonMp4FallbackContainer = isNonMp4FallbackContainer;

    let _lastVideoDecodeToastAt = 0;
    function notifyVideoDecodeUnsupportedToast() {
      const nowMs = Date.now();
      if (nowMs - _lastVideoDecodeToastAt > 2500) {
        _lastVideoDecodeToastAt = nowMs;
        if (typeof window.showEditorToast === 'function') {
          window.showEditorToast('Gagal memuat video: codec atau format file tidak didukung.', 3500, 'error');
        } else if (typeof showEffectsRackToast === 'function') {
          showEffectsRackToast('Gagal memuat video: codec atau format file tidak didukung.');
        }
      }
    }

    function ensureFallbackVideoElement(layer, existingEntry) {
      if (!layer || layer.type !== 'video') return null;
      const entry = existingEntry || (window.layerMediaCache && window.layerMediaCache.get(layer.id)) || null;
      if (entry && entry.videoEl && entry.videoEl.tagName === 'VIDEO') {
        if (layer.dataUrl && (!entry.videoEl.getAttribute('src') || entry.videoEl.src !== layer.dataUrl)) {
          entry.videoEl._mediaDecodeError = false;
          entry.decodeFailed = false;
          layer._mediaDecodeError = false;
          entry.videoEl.src = layer.dataUrl;
          try { entry.videoEl.load(); } catch (_) {}
        }
        return entry.videoEl;
      }

      const vid = document.createElement('video');
      vid.muted = true;
      vid.defaultMuted = true;
      vid.loop = false;
      vid.preload = 'auto';
      vid.playsInline = true;
      vid.setAttribute('playsinline', 'true');
      vid.setAttribute('muted', 'true');
      vid.setAttribute('disableremoteplayback', 'true');
      if ('disableRemotePlayback' in vid) {
        try { vid.disableRemotePlayback = true; } catch (_) {}
      }
      vid.style.cssText = 'position:fixed;bottom:0;right:0;width:2px;height:2px;opacity:0.001;pointer-events:none;z-index:-9999;';

      const mountPool = document.getElementById('editor-video-mount-pool') || document.body;
      if (mountPool) {
        try { mountPool.appendChild(vid); } catch (_) {}
      }

      const syncFallbackReady = () => {
        vid._mediaDecodeError = false;
        layer._mediaDecodeError = false;
        if (entry) {
          entry.decodeFailed = false;
          entry.isReady = true;
        }
        if (vid.videoWidth > 0 && vid.videoHeight > 0) {
          if (!layer.mediaWidth || !layer.mediaHeight) {
            layer.mediaWidth = vid.videoWidth;
            layer.mediaHeight = vid.videoHeight;
            if (!layer._userResized && typeof fitLayerToComposition === 'function') {
              fitLayerToComposition(layer, vid.videoWidth, vid.videoHeight);
            }
          }
        }
        if (isFinite(vid.duration) && vid.duration > 0 && !layer.mediaDuration) {
          layer.mediaDuration = vid.duration;
        }
        if (!window.isExporting && !window.isTimelinePlaying && typeof redrawComposition === 'function') {
          redrawComposition('videoFallbackReady');
        }
      };

      const markDecodeFailed = () => {
        vid._mediaDecodeError = true;
        layer._mediaDecodeError = true;
        if (entry) entry.decodeFailed = true;
        notifyVideoDecodeUnsupportedToast();
        if (!window.isExporting && !window.isTimelinePlaying && typeof redrawComposition === 'function') {
          redrawComposition('videoDecodeFailed');
        }
      };

      vid.addEventListener('loadedmetadata', syncFallbackReady);
      vid.addEventListener('loadeddata', syncFallbackReady);
      vid.addEventListener('seeked', () => {
        if (window.VideoCompEngine && typeof window.VideoCompEngine.handleVideoSeeked === 'function') {
          window.VideoCompEngine.handleVideoSeeked(vid, entry);
        } else if (!window.isExporting && !window.isTimelinePlaying && typeof redrawComposition === 'function') {
          redrawComposition('videoFallbackSeeked');
        }
      });
      vid.addEventListener('error', () => {
        if (!vid._dbRetryAttempted && layer.mediaId && window.FishDatabase && typeof window.FishDatabase.getMedia === 'function') {
          vid._dbRetryAttempted = true;
          window.FishDatabase.getMedia(layer.mediaId).then(m => {
            if (m && m.dataUrl && m.dataUrl !== vid.src) {
              layer.dataUrl = m.dataUrl;
              vid.src = m.dataUrl;
              try { vid.load(); } catch (_) {}
            } else {
              markDecodeFailed();
            }
          }).catch(() => {
            markDecodeFailed();
          });
        } else {
          markDecodeFailed();
        }
      });

      if (layer.dataUrl) {
        vid.src = layer.dataUrl;
        try { vid.load(); } catch (_) {}
      }
      if (entry) {
        entry.videoEl = vid;
      }
      return vid;
    }
    window.ensureFallbackVideoElement = ensureFallbackVideoElement;

    function getOrLoadLayerMedia(layer) {
      if (!layer || layer.type === 'null' || layer.type === 'camera' || layer.type === 'adjustment' || layer.type === 'shape' || layer.type === 'text') return null;
      if (layer.type === 'precomp') {
        if (!layer._precompBufferCanvas || !(layer._precompBufferCanvas instanceof HTMLCanvasElement) || typeof layer._precompBufferCanvas.getContext !== 'function') {
          layer._precompBufferCanvas = document.createElement('canvas');
        }
        return {
          type: 'precomp',
          el: layer._precompBufferCanvas,
          isReady: true
        };
      }
      let activeItem = null;
      if (window._activeMediaMap) {
        activeItem = layer.mediaId ? window._activeMediaMap.get(layer.mediaId) : null;
        if (!activeItem && layer.name) {
          for (const item of window._activeMediaMap.values()) {
            if (item && item.name === layer.name && (!item.type || item.type === layer.type)) {
              activeItem = item;
              if (!layer.mediaId && item.id) layer.mediaId = item.id;
              break;
            }
          }
        }
        if (activeItem && activeItem.dataUrl && layer.dataUrl !== activeItem.dataUrl) {
          layer.dataUrl = activeItem.dataUrl;
        }
      }
      const key = (layer.type === 'video' || layer.type === 'audio') ? layer.id : (layer.mediaId || layer.id);
      if (layerMediaCache.has(key)) {
        const cachedEntry = layerMediaCache.get(key);
        if (layer.type === 'video') {
          if (layer.isMuted && cachedEntry.el) {
            try {
              cachedEntry.el.pause();
              cachedEntry.el.removeAttribute('src');
              if (typeof cachedEntry.el.load === 'function') cachedEntry.el.load();
            } catch (_) {}
            cachedEntry.el = null;
          }
          if (cachedEntry.videoEl && layer.dataUrl) {
            const curVidSrc = cachedEntry.videoEl.getAttribute('src') || cachedEntry.videoEl.src || '';
            if (!curVidSrc || curVidSrc !== layer.dataUrl) {
              cachedEntry.videoEl.src = layer.dataUrl;
              try { cachedEntry.videoEl.load(); } catch (_) {}
            }
          }
          const vsmCached = window.VideoStreamManager;
          const cachedStreamKey = (vsmCached && typeof vsmCached.getSourceKey === 'function') ? vsmCached.getSourceKey(layer) : null;
          if (!cachedEntry.videoEl && (isNonMp4FallbackContainer(layer, activeItem) || !vsmCached || !vsmCached.isSupported || (cachedStreamKey && vsmCached.isFailed(cachedStreamKey)))) {
            ensureFallbackVideoElement(layer, cachedEntry);
          }
        }
        if (cachedEntry && cachedEntry.el && layer.dataUrl) {
          const curSrc = cachedEntry.el.getAttribute('src') || cachedEntry.el.src || '';
          if (!curSrc || curSrc !== layer.dataUrl) {
            cachedEntry.el._contentVersion = (cachedEntry.el._contentVersion || 0) + 1;
            cachedEntry.el.src = layer.dataUrl;
            if (typeof cachedEntry.el.load === 'function') cachedEntry.el.load();
          }
        }
        if (layer.type === 'image' && cachedEntry && cachedEntry.el && cachedEntry.el.tagName === 'IMG' && !window.isExporting) {
          // A failed/never-hydrated image (dead blob URL, or created before the project id/DB was ready) would stay
          // cached as a permanently broken entry => layer invisible until the project is reopened. Self-heal it.
          const im = cachedEntry.el;
          window._mediaHealState = window._mediaHealState || new Map();
          if (im.complete && im.naturalWidth === 0) {
            const st = window._mediaHealState.get(key) || { n: 0, t: 0 };
            const nowMs = Date.now();
            if (st.n < 6 && (nowMs - st.t) > 1200) {
              st.n++;
              st.t = nowMs;
              window._mediaHealState.set(key, st);
              try { im.onload = null; im.onerror = null; } catch (_) {}
              layerMediaCache.delete(key);
              return getOrLoadLayerMedia(layer);
            }
          } else if (im.complete && im.naturalWidth > 0 && window._mediaHealState.has(key)) {
            window._mediaHealState.delete(key);
          }
        }
        return cachedEntry;
      }

      const entry = {
        type: layer.type,
        el: null,
        poster: null,
        isReady: false,
        freezeCanvas: null,
        hasFreezeFrame: false
      };

      if (layer.type === 'image') {
        const img = new Image();
        if (layer.dataUrl && !layer.dataUrl.startsWith('blob:')) {
          img.crossOrigin = 'anonymous';
        }
        img.onload = () => {
          entry.isReady = true;
          img._contentVersion = (img._contentVersion || 0) + 1;
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            layer.mediaWidth = img.naturalWidth;
            layer.mediaHeight = img.naturalHeight;
            if (!layer._userResized) {
              const curAspect = (layer.scaleW && layer.scaleH) ? (layer.scaleW / layer.scaleH) : null;
              const imgAspect = img.naturalWidth / img.naturalHeight;
              if (!curAspect || Math.abs(curAspect - imgAspect) > 0.02) {
                fitLayerToComposition(layer, img.naturalWidth, img.naturalHeight);
                if (!window.isTimelinePlaying && !window.isTimelineScrubbing && typeof saveCurrentProjectLayers === 'function') {
                  saveCurrentProjectLayers();
                }
                if (typeof syncTransformControllerValues === 'function') syncTransformControllerValues();
              }
            }
          }
          if (typeof invalidatePreviewCacheForLayer === 'function') {
            invalidatePreviewCacheForLayer(layer);
            // Image entries are shared per mediaId (e.g. split pieces): their cached frames must be refreshed too
            const siblings = (layer.mediaId && currentProjectState && Array.isArray(currentProjectState.layers))
              ? currentProjectState.layers : [];
            for (let i = 0; i < siblings.length; i++) {
              const s = siblings[i];
              if (s && s !== layer && s.type === 'image' && s.mediaId === layer.mediaId) {
                invalidatePreviewCacheForLayer(s);
              }
            }
          }
          if (!window.isTimelinePlaying) {
            redrawComposition();
          }
        };
        img.onerror = () => {
          console.warn('[Editor] Image load error for layer:', layer.id, layer.name);
          if (layer.mediaId && window.FishDatabase && typeof window.FishDatabase.getMedia === 'function') {
            window.FishDatabase.getMedia(layer.mediaId).then(m => {
              if (m) {
                if (!m.dataUrl && m.buffer) {
                  try {
                    m.blob = new Blob([m.buffer], { type: m.mimeType || 'image/png' });
                    m.dataUrl = trackStudioObjectUrl(URL.createObjectURL(m.blob));
                  } catch (_) {}
                } else if (!m.dataUrl && m.blob) {
                  try { m.dataUrl = trackStudioObjectUrl(URL.createObjectURL(m.blob)); } catch (_) {}
                }
                if (m.dataUrl && m.dataUrl !== img.src) {
                  layer.dataUrl = m.dataUrl;
                  img._contentVersion = (img._contentVersion || 0) + 1;
                  img.src = m.dataUrl;
                }
              }
            }).catch(() => {});
          }
        };
        if (layer.dataUrl) {
          img.src = layer.dataUrl;
        }
        entry.el = img;
      } else if (layer.type === 'video') {
        if (layer.thumbUrl) {
          const poster = new Image();
          poster.onload = () => {
            if (!entry.isReady && !window.isExporting) redrawComposition();
          };
          poster.src = layer.thumbUrl;
          entry.poster = poster;
        }

        // Visual frames are rendered exclusively via VideoFrameExtractor ImageBitmap sequences.
        // Only create a lightweight <audio> element if the video layer is unmuted.
        if (layer.isMuted) {
          entry.el = null;
          entry.isReady = true;
        } else {
          const vidAudio = document.createElement('audio');
          vidAudio.muted = false;
          vidAudio.loop = false;
          vidAudio.preload = 'metadata';
          vidAudio.setAttribute('playsinline', 'true');
          vidAudio.setAttribute('disableremoteplayback', 'true');
          if ('disableRemotePlayback' in vidAudio) {
            try { vidAudio.disableRemotePlayback = true; } catch (_) {}
          }
          try { vidAudio.playsInline = true; } catch (_) {}

          const suppressVidAudio = () => {
            if (window.FishAudioEngine && typeof window.FishAudioEngine.suppressMediaSession === 'function') {
              window.FishAudioEngine.suppressMediaSession();
            } else if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
              try {
                navigator.mediaSession.playbackState = 'none';
                navigator.mediaSession.metadata = null;
              } catch (_) {}
            }
          };
          vidAudio.addEventListener('play', suppressVidAudio, { passive: true });
          vidAudio.addEventListener('playing', suppressVidAudio, { passive: true });

          vidAudio.onloadedmetadata = () => {
            const hasFx = Array.isArray(layer.audioEffects) && layer.audioEffects.some(fx => !fx.disabled);
            if (window.FishAudioEngine && !layer.isMuted && hasFx) {
              window.FishAudioEngine.attachMediaElement(vidAudio);
              window.FishAudioEngine.applyAudioEffects(vidAudio, layer.audioEffects);
            }
            if (isFinite(vidAudio.duration) && vidAudio.duration > 0) {
              const trueDur = vidAudio.duration;
              layer.mediaDuration = trueDur;
              if (window._activeMediaMap && layer.mediaId && window._activeMediaMap.has(layer.mediaId)) {
                const mItem = window._activeMediaMap.get(layer.mediaId);
                mItem.duration = trueDur;
                mItem._durationVerified = true;
              }
              const layers = currentProjectState.layers || [];
              let updated = false;
              const pps = window.currentPixelsPerSecond || 80;
              layers.forEach(l => {
                const matchesMedia = (l.id === layer.id || (layer.mediaId && l.mediaId === layer.mediaId) || l.mediaId === layer.id || (l.name && layer.name && l.name === layer.name));
                if (matchesMedia) {
                  l.mediaDuration = trueDur;
                  const spd = (l.speed && l.speed > 0) ? l.speed : 1.0;
                  const srcOff = l.sourceOffsetSec || 0;
                  const targetDur = Math.max(0.05, (trueDur - srcOff) / spd);
                  const isTrimmed = !!(l._userTrimmed || l.userTrimmed);
                  if (!isTrimmed || l._pendingMediaDuration || (!l.durationSec && !l._userTrimmed)) {
                    l.durationSec = targetDur;
                    l.widthPx = Math.max(10, Math.round(targetDur * pps));
                    l.isDurationExplicit = true;
                    delete l._pendingMediaDuration;
                    updated = true;
                  } else if (isTrimmed && l.speedMode !== 'time_remap' && l.durationSec > targetDur + 0.01) {
                    l.durationSec = targetDur;
                    l.widthPx = Math.max(10, Math.round(targetDur * pps));
                    updated = true;
                  }
                }
              });
              if (updated) {
                if (typeof window.renderTimelineLayers === 'function') window.renderTimelineLayers();
                if (typeof window.updateTimelineDuration === 'function') window.updateTimelineDuration(true);
                saveCurrentProjectLayers();
              }
            }
            entry.isReady = true;
          };

          vidAudio.oncanplay = () => {
            entry.isReady = true;
          };

          vidAudio.onerror = () => {
            if (layer.mediaId && window.FishDatabase && typeof window.FishDatabase.getMedia === 'function') {
              window.FishDatabase.getMedia(layer.mediaId).then(m => {
                if (m && m.dataUrl && m.dataUrl !== vidAudio.src) {
                  layer.dataUrl = m.dataUrl;
                  vidAudio.src = m.dataUrl;
                  vidAudio.load();
                }
              }).catch(() => {});
            }
          };

          if (layer.dataUrl) {
            vidAudio.src = layer.dataUrl;
            vidAudio.load();
          }
          entry.el = vidAudio;
        }

        const isRawMediaPoolItem = layer.id && String(layer.id).startsWith('med_') && !layer.mediaId && layer.startSec === undefined && layer.startPx === undefined;
        const streamSource = (activeItem && activeItem.blob) || layer.dataUrl;
        const needsNativeVideoFallback = isNonMp4FallbackContainer(layer, activeItem) || !window.VideoStreamManager || !window.VideoStreamManager.isSupported;
        if (!isRawMediaPoolItem && needsNativeVideoFallback) {
          ensureFallbackVideoElement(layer, entry);
        } else if (window.VideoStreamManager && window.VideoStreamManager.isSupported && !isRawMediaPoolItem && streamSource) {
          const streamKey = window.VideoStreamManager.getSourceKey(layer);
          if (streamKey) {
            if (window.VideoStreamManager.isFailed(streamKey)) {
              ensureFallbackVideoElement(layer, entry);
            } else {
              window.VideoStreamManager.ensureLoaded(streamKey, streamSource);
            }
          }
        }
      } else if (layer.type === 'audio') {
        const audio = document.createElement('audio');
        audio.muted = !!layer.isMuted;
        audio.loop = false;
        audio.preload = 'auto';
        audio.setAttribute('playsinline', 'true');
        audio.setAttribute('disableremoteplayback', 'true');
        if ('disableRemotePlayback' in audio) {
          try { audio.disableRemotePlayback = true; } catch (_) {}
        }
        try { audio.playsInline = true; } catch (_) {}

        const suppressAudio = () => {
          if (window.FishAudioEngine && typeof window.FishAudioEngine.suppressMediaSession === 'function') {
            window.FishAudioEngine.suppressMediaSession();
          } else if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
            try {
              navigator.mediaSession.playbackState = 'none';
              navigator.mediaSession.metadata = null;
            } catch (_) {}
          }
        };
        audio.addEventListener('play', suppressAudio, { passive: true });
        audio.addEventListener('playing', suppressAudio, { passive: true });

        audio.onloadedmetadata = () => {
          const hasFx = Array.isArray(layer.audioEffects) && layer.audioEffects.some(fx => !fx.disabled);
          if (window.FishAudioEngine && !layer.isMuted && hasFx) {
            window.FishAudioEngine.attachMediaElement(audio);
            window.FishAudioEngine.applyAudioEffects(audio, layer.audioEffects);
          }
          if (isFinite(audio.duration) && audio.duration > 0) {
            const trueDur = audio.duration;
            layer.mediaDuration = trueDur;
            if (window._activeMediaMap && layer.mediaId && window._activeMediaMap.has(layer.mediaId)) {
              const mItem = window._activeMediaMap.get(layer.mediaId);
              mItem.duration = trueDur;
              mItem._durationVerified = true;
            }
            const layers = currentProjectState.layers || [];
            let updated = false;
            const pps = window.currentPixelsPerSecond || 80;
            layers.forEach(l => {
              const matchesMedia = (l.id === layer.id || (layer.mediaId && l.mediaId === layer.mediaId) || l.mediaId === layer.id);
              if (matchesMedia) {
                l.mediaDuration = trueDur;
                const spd = (l.speed && l.speed > 0) ? l.speed : 1.0;
                const srcOff = l.sourceOffsetSec || 0;
                const targetDur = Math.max(0.05, (trueDur - srcOff) / spd);
                const isTrimmed = !!(l._userTrimmed || l.userTrimmed || l.isDurationExplicit || (l.durationSec && l.durationSec < targetDur - 0.001));
                if (isTrimmed) { l._userTrimmed = true; l.userTrimmed = true; l.isDurationExplicit = true; }
                if (!isTrimmed && (!l.durationSec || Math.abs(l.durationSec - targetDur) > 0.01)) {
                  l.durationSec = targetDur;
                  l.widthPx = Math.max(10, Math.round(targetDur * pps));
                  l.isDurationExplicit = true;
                  updated = true;
                } else if (isTrimmed && l.speedMode !== 'time_remap' && l.durationSec > targetDur + 0.01) {
                  l.durationSec = targetDur;
                  l.widthPx = Math.max(10, Math.round(targetDur * pps));
                  updated = true;
                }
              }
            });
            if (updated) {
              if (typeof window.renderTimelineLayers === 'function') window.renderTimelineLayers();
              if (typeof window.updateTimelineDuration === 'function') window.updateTimelineDuration(true);
              saveCurrentProjectLayers();
            }
          }
          entry.isReady = true;
        };

        audio.oncanplay = () => {
          entry.isReady = true;
        };

        audio.onseeked = () => {
          entry.isReady = true;
          if (!window.isTimelinePlaying && audio._pendingScrubTime !== null && audio._pendingScrubTime !== undefined) {
            const nextTime = audio._pendingScrubTime;
            audio._pendingScrubTime = null;
            const maxSeek = (audio.duration && !isNaN(audio.duration) && audio.duration > 0)
              ? Math.max(0, audio.duration - 0.01)
              : Infinity;
            const targetSeek = Math.min(nextTime, maxSeek);
            if (Math.abs(audio.currentTime - targetSeek) > 0.03) {
              try { audio.currentTime = targetSeek; } catch (_) {}
            }
          }
        };

        audio.onerror = (e) => {
          console.warn('[Editor] Audio load error for layer:', layer.id, e);
          if (layer.mediaId && window.FishDatabase && typeof window.FishDatabase.getMedia === 'function') {
            window.FishDatabase.getMedia(layer.mediaId).then(m => {
              if (m && m.dataUrl && m.dataUrl !== audio.src) {
                layer.dataUrl = m.dataUrl;
                audio.src = m.dataUrl;
                audio.load();
              }
            }).catch(() => {});
          }
        };

        if (layer.dataUrl) {
          audio.src = layer.dataUrl;
          audio.load();
        }
        entry.el = audio;
      }

      // Fallback async hydration if layer.dataUrl is missing or dead blob URL
      const activePoolItem = (window._activeMediaMap && layer.mediaId) ? window._activeMediaMap.get(layer.mediaId) : null;
      const isDeadBlob = layer.dataUrl && typeof layer.dataUrl === 'string' && layer.dataUrl.startsWith('blob:') &&
        (!activePoolItem || !activePoolItem.dataUrl || activePoolItem.dataUrl !== layer.dataUrl);
      if ((!layer.dataUrl || isDeadBlob) && (layer.mediaId || layer.type === 'video' || layer.type === 'audio' || layer.type === 'image') && window.FishDatabase && currentProjectState.id) {
        window.FishDatabase.getProjectMedia(currentProjectState.id).then(async medias => {
          let m = (medias || []).find(item => item.id === layer.mediaId);
          if (!m) {
            m = (medias || []).find(item => item.id === layer.id || item.name === layer.name || (item.name && layer.name && (item.name.includes(layer.name) || layer.name.includes(item.name))));
            if (m) layer.mediaId = m.id;
          }
          if (m) {
            if (!m.dataUrl && m.buffer) {
              try {
                m.blob = new Blob([m.buffer], { type: m.mimeType || '' });
                m.dataUrl = trackStudioObjectUrl(URL.createObjectURL(m.blob));
              } catch (_) {}
            } else if (!m.dataUrl && m.blob) {
              try { m.dataUrl = trackStudioObjectUrl(URL.createObjectURL(m.blob)); } catch (_) {}
            }
          }
          // Local storage/files fallback recovery if IndexedDB write was previously interrupted
          const targetName = (m && m.name) || layer.name;
          if ((!m || !m.dataUrl) && targetName) {
            try {
              const res = await fetch('/storage/files/' + encodeURIComponent(targetName));
              if (res.ok) {
                const blob = await res.blob();
                if (blob && blob.size > 64) {
                  const freshUrl = trackStudioObjectUrl(URL.createObjectURL(blob));
                  if (!m) {
                    m = {
                      id: layer.mediaId || ('med_rec_' + Date.now()),
                      projectId: currentProjectState.id,
                      name: targetName,
                      type: layer.type || 'video',
                      mimeType: blob.type || (layer.type === 'video' ? 'video/mp4' : ''),
                      size: blob.size,
                      blob: blob,
                      dataUrl: freshUrl,
                      duration: layer.mediaDuration || layer.durationSec || 5,
                      width: layer.mediaWidth || null,
                      height: layer.mediaHeight || null,
                      createdAt: new Date().toISOString()
                    };
                    layer.mediaId = m.id;
                  } else {
                    m.blob = blob;
                    m.dataUrl = freshUrl;
                  }
                  if (window.FishDatabase && typeof window.FishDatabase.saveMedia === 'function') {
                    window.FishDatabase.saveMedia(m).catch(() => {});
                  }
                  if (typeof window.refreshProjectMediaGrid === 'function') {
                    window.refreshProjectMediaGrid();
                  }
                }
              }
            } catch (_) {}
          }
          if (m && m.dataUrl) {
            layer.dataUrl = m.dataUrl;
            window._activeMediaMap = window._activeMediaMap || new Map();
            window._activeMediaMap.set(m.id, m);
            if (entry.el && entry.el.src !== m.dataUrl) {
              entry.el._contentVersion = (entry.el._contentVersion || 0) + 1;
              entry.el.src = m.dataUrl;
              if (typeof entry.el.load === 'function') entry.el.load();
            }
            const isPoolOnly = layer.id && String(layer.id).startsWith('med_') && !layer.mediaId && layer.startSec === undefined && layer.startPx === undefined;
            if (layer.type === 'video' && window.VideoStreamManager && window.VideoStreamManager.isSupported && !isPoolOnly && (m.blob || m.dataUrl)) {
              const streamKey = window.VideoStreamManager.getSourceKey(layer);
              if (streamKey) window.VideoStreamManager.ensureLoaded(streamKey, m.blob || m.dataUrl);
            }
            if (typeof redrawComposition === 'function') {
              redrawComposition('mediaHydrated');
            }
          }
        }).catch(() => {});
      }

      layerMediaCache.set(key, entry);
      return entry;
    }
    window.getOrLoadLayerMedia = getOrLoadLayerMedia;

    function setActivePreviewMedia(item) {
      if (!item) {
        redrawComposition('setActivePreviewMedia:null');
        return;
      }
      if (item.startSec !== undefined || item.startPx !== undefined || item.mediaId) {
        getOrLoadLayerMedia(item);
      }
      redrawComposition('setActivePreviewMedia');
    }
    window.setActivePreviewMedia = setActivePreviewMedia;

    // Ultra-Fast Flat Placeholder Canvas Generator for unready video layers
    let _unreadyPlaceholderCanvas = null;
    let _lastPlaceholderW = 0;
    let _lastPlaceholderH = 0;
    let _lastPlaceholderProgress = -1;
    let _lastPlaceholderStatus = '';
    let _lastPlaceholderIsError = false;

    function getMediaNotReadyPlaceholder(w = 640, h = 360, progress = 0, customStatus = '', options = null) {
      const targetW = Math.max(320, Math.min(1920, Math.round(w)));
      const targetH = Math.max(180, Math.min(1080, Math.round(h)));
      const pct = Math.round((progress || 0) * 100);
      const media = (options && options.media) ? options.media : null;
      const isDecodeError = Boolean(
        (options && options.isError) ||
        customStatus === 'Video codec not supported' ||
        (media && (
          media.decodeFailed ||
          (media.videoEl && (media.videoEl.error || media.videoEl._mediaDecodeError)) ||
          (media.el && (media.el.error || media.el._mediaDecodeError))
        ))
      );

      if (!_unreadyPlaceholderCanvas) {
        _unreadyPlaceholderCanvas = document.createElement('canvas');
      }
      if (_unreadyPlaceholderCanvas.width !== targetW || _unreadyPlaceholderCanvas.height !== targetH || _lastPlaceholderProgress !== pct || _lastPlaceholderStatus !== customStatus || _lastPlaceholderIsError !== isDecodeError) {
        _unreadyPlaceholderCanvas.width = targetW;
        _unreadyPlaceholderCanvas.height = targetH;
        _lastPlaceholderProgress = pct;
        _lastPlaceholderStatus = customStatus;
        _lastPlaceholderIsError = isDecodeError;

        const pctx = _unreadyPlaceholderCanvas.getContext('2d');
        if (pctx) {
          const rootStyle = (typeof window !== 'undefined' && window.getComputedStyle) ? window.getComputedStyle(document.documentElement) : null;
          const bgPanel = (rootStyle && rootStyle.getPropertyValue('--bg-panel').trim()) || '#141814';
          const bgPanelInner = (rootStyle && rootStyle.getPropertyValue('--bg-panel-inner').trim()) || '#1c221c';
          const borderSubtle = (rootStyle && rootStyle.getPropertyValue('--border-subtle').trim()) || '#222c22';
          const colorPrimary = (rootStyle && rootStyle.getPropertyValue('--color-primary').trim()) || '#98ce7b';
          const textSec = (rootStyle && rootStyle.getPropertyValue('--text-secondary').trim()) || '#c5d2c0';
          const textMuted = (rootStyle && rootStyle.getPropertyValue('--text-muted').trim()) || '#788874';

          // Flat background surface (CSS token: var(--bg-panel))
          pctx.fillStyle = bgPanel;
          pctx.fillRect(0, 0, targetW, targetH);

          // Flat subtle border (CSS token: var(--border-subtle))
          pctx.strokeStyle = borderSubtle;
          pctx.lineWidth = Math.max(1, Math.round(targetW / 400));
          pctx.strokeRect(2, 2, targetW - 4, targetH - 4);

          const cx = targetW / 2;
          const cy = targetH / 2;

          // Geometric film strip badge (CSS token: var(--bg-panel-inner) / var(--border-subtle))
          const iconW = Math.max(28, Math.min(64, Math.round(targetW * 0.09)));
          const iconH = Math.round(iconW * 0.72);
          const ix = cx - iconW / 2;
          const iy = cy - iconH - 12;

          pctx.fillStyle = bgPanelInner;
          pctx.fillRect(ix, iy, iconW, iconH);
          pctx.strokeStyle = borderSubtle;
          pctx.lineWidth = 1;
          pctx.strokeRect(ix, iy, iconW, iconH);

          // Badge icon
          pctx.fillStyle = isDecodeError ? textMuted : colorPrimary;
          pctx.beginPath();
          const tw = iconW * 0.32;
          const th = iconH * 0.45;
          pctx.moveTo(cx - tw * 0.35, iy + (iconH - th) / 2);
          pctx.lineTo(cx + tw * 0.65, iy + iconH / 2);
          pctx.lineTo(cx - tw * 0.35, iy + (iconH + th) / 2);
          pctx.closePath();
          pctx.fill();

          const fontSize = Math.max(14, Math.min(24, Math.round(targetW * 0.04)));
          pctx.font = `600 ${fontSize}px "Cal Sans", sans-serif`;
          pctx.fillStyle = textSec;
          pctx.textAlign = 'center';
          pctx.textBaseline = 'middle';
          pctx.fillText(isDecodeError ? 'Video codec not supported' : 'Video is not ready yet', cx, cy + 8);

          const subFontSize = Math.max(11, Math.min(15, Math.round(fontSize * 0.75)));
          pctx.font = `500 ${subFontSize}px "Cal Sans", sans-serif`;
          if (isDecodeError) {
            pctx.fillStyle = textMuted;
            pctx.fillText('Format atau codec video tidak didukung browser', cx, cy + 12 + fontSize);
          } else {
            pctx.fillStyle = pct > 0 ? colorPrimary : textMuted;
            const defaultText = pct > 0 ? `Preparing frames... ${pct}%` : 'Loading video stream...';
            const statusText = customStatus ? (pct > 0 ? `${customStatus} ${pct}%` : customStatus) : defaultText;
            pctx.fillText(statusText, cx, cy + 12 + fontSize);

            // Visual Progress Bar (clean flat track & fill)
            const barW = Math.max(140, Math.min(360, Math.round(targetW * 0.45)));
            const barH = Math.max(4, Math.round(targetH * 0.018));
            const barX = cx - barW / 2;
            const barY = cy + 18 + fontSize + subFontSize;
            pctx.fillStyle = bgPanelInner;
            pctx.fillRect(barX, barY, barW, barH);
            if (pct > 0) {
              pctx.fillStyle = colorPrimary;
              pctx.fillRect(barX, barY, Math.round(barW * (pct / 100)), barH);
            }
          }
        }
      }
      return _unreadyPlaceholderCanvas;
    }
    window.getMediaNotReadyPlaceholder = getMediaNotReadyPlaceholder;

    // Generate unique cache key for layer fill rendering
    function getFillRenderKey(layer) {
      if (!layer) return '';
      const stopsKey = Array.isArray(layer.fillGradStops) ? layer.fillGradStops.map(s => `${s.offset}_${s.color}`).join(';') : '';
      const rawUrl = layer.fillMediaUrl || layer.dataUrl || '';
      const urlKey = (typeof rawUrl === 'string' && rawUrl.startsWith('data:') && rawUrl.length > 256)
        ? `data:${rawUrl.length}:${rawUrl.slice(0, 64)}:${rawUrl.slice(-32)}`
        : rawUrl;
      return `${layer.fillType || 'none'}:${layer.fillColor || ''}:${layer.fillGradType || ''}:${layer.fillGradAngle || ''}:${stopsKey}:${layer.fillGradColor1 || ''}:${layer.fillGradColor2 || ''}:${layer.fillMediaId || ''}:${urlKey}:${layer.mediaWidth || ''}:${layer.mediaHeight || ''}:${layer.fillMediaFit || 'fill'}`;
    }

    // Draw image/video element into a target box using fitMode ('fill' | 'fit' | 'stretch')
    function drawElementWithMediaFit(ctx, el, boxX, boxY, boxW, boxH, fitMode) {
      if (!ctx || !el) return;
      const iw = el.videoWidth || el.naturalWidth || el.width || boxW;
      const ih = el.videoHeight || el.naturalHeight || el.height || boxH;
      if (!iw || !ih || !boxW || !boxH) return;
      const mode = fitMode || 'fill';
      if (mode === 'stretch') {
        ctx.drawImage(el, boxX, boxY, boxW, boxH);
        return;
      }
      if (mode === 'fit') {
        const scale = Math.min(boxW / iw, boxH / ih);
        const dw = iw * scale;
        const dh = ih * scale;
        const dx = boxX + (boxW - dw) / 2;
        const dy = boxY + (boxH - dh) / 2;
        ctx.drawImage(el, dx, dy, dw, dh);
        return;
      }
      // Default: 'fill' (aspect-ratio-preserving cover crop)
      const scale = Math.max(boxW / iw, boxH / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      const dx = boxX + (boxW - dw) / 2;
      const dy = boxY + (boxH - dh) / 2;
      ctx.save();
      ctx.beginPath();
      ctx.rect(boxX, boxY, boxW, boxH);
      ctx.clip();
      ctx.drawImage(el, dx, dy, dw, dh);
      ctx.restore();
    }
    window.drawElementWithMediaFit = drawElementWithMediaFit;

    // Return fitted canvas element for native image/video layers when aspect ratio differs and fitMode is 'fill' or 'fit'
    function getFittedMediaElement(layer, el, boxW, boxH) {
      if (!layer || !el || (layer.type !== 'image' && layer.type !== 'video')) return el;
      if (el === _unreadyPlaceholderCanvas) return el;
      if (el.tagName === 'IMG' && (!el.complete || !el.naturalWidth || !el.naturalHeight)) return el;
      const fitMode = layer.fillMediaFit || 'fill';
      if (fitMode === 'stretch') return el;
      const iw = el.videoWidth || el.naturalWidth || (el.tagName === 'IMG' ? 0 : (el.width || 0));
      const ih = el.videoHeight || el.naturalHeight || (el.tagName === 'IMG' ? 0 : (el.height || 0));
      const bw = Math.abs(Number(boxW) || 0);
      const bh = Math.abs(Number(boxH) || 0);
      if (iw <= 0 || ih <= 0 || bw <= 0 || bh <= 0) return el;
      const srcRatio = iw / ih;
      const dstRatio = bw / bh;
      if (Math.abs(srcRatio - dstRatio) < 0.005) return el;

      const maxSide = Math.min(2048, Math.max(iw, ih, Math.round(bw), Math.round(bh)));
      const cw = dstRatio >= 1 ? maxSide : Math.max(1, Math.round(maxSide * dstRatio));
      const ch = dstRatio >= 1 ? Math.max(1, Math.round(maxSide / dstRatio)) : maxSide;

      if (!layer._mediaFitCanvas || !(layer._mediaFitCanvas instanceof HTMLCanvasElement)) {
        layer._mediaFitCanvas = document.createElement('canvas');
      }
      const fc = layer._mediaFitCanvas;
      const isDynamicVideo = (el && el.tagName === 'VIDEO') || layer.type === 'video' || (typeof ImageBitmap !== 'undefined' && el instanceof ImageBitmap && layer.type !== 'image');
      const rawElSrc = (el && typeof el.src === 'string') ? el.src : '';
      const elSrcKey = (rawElSrc.startsWith('data:') && rawElSrc.length > 256)
        ? `data:${rawElSrc.length}:${rawElSrc.slice(0, 64)}:${rawElSrc.slice(-32)}`
        : rawElSrc;
      const fitKey = isDynamicVideo ? '' : `${fitMode}:${cw}x${ch}:${iw}x${ih}:${layer.mediaId || ''}:${layer.fillMediaId || ''}:${elSrcKey}:${layer._contentVersion || 0}`;
      if (!isDynamicVideo && fc._lastFitKey === fitKey && fc.width === cw && fc.height === ch) {
        return fc;
      }
      if (fc.width !== cw || fc.height !== ch) {
        fc.width = cw;
        fc.height = ch;
      }
      const fctx = fc.getContext('2d');
      if (!fctx) return el;
      fctx.clearRect(0, 0, cw, ch);
      drawElementWithMediaFit(fctx, el, 0, 0, cw, ch, fitMode);
      fc._lastFitKey = isDynamicVideo ? null : fitKey;
      fc._contentVersion = (fc._contentVersion || 0) + 1;
      return fc;
    }
    window.getFittedMediaElement = getFittedMediaElement;

    // Dynamic Fill Canvas Generator (No Fill, Solid Color, Project Media, Linear/Radial Gradient)
    function getOrUpdateLayerFillCanvas(layer, width = 1920, height = 1080) {
      const targetW = Math.max(1, Math.round(width));
      const targetH = Math.max(1, Math.round(height));
      if (!layer._fillBufferCanvas || !(layer._fillBufferCanvas instanceof HTMLCanvasElement) || typeof layer._fillBufferCanvas.getContext !== 'function') {
        layer._fillBufferCanvas = document.createElement('canvas');
      }
      const canvas = layer._fillBufferCanvas;
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
        layer._fillDirty = true;
      }

      const currentKey = getFillRenderKey(layer);
      if (!layer._fillDirty && layer._lastFillRenderKey === currentKey) {
        return canvas;
      }

      const fctx = canvas.getContext('2d');
      if (!fctx) return canvas;

      fctx.clearRect(0, 0, targetW, targetH);

      const fillType = layer.fillType || 'none';
      if (fillType === 'color') {
        fctx.fillStyle = layer.fillColor || '#98ce7b';
        fctx.fillRect(0, 0, targetW, targetH);
      } else if (fillType === 'gradient') {
        const stops = (Array.isArray(layer.fillGradStops) && layer.fillGradStops.length >= 2)
          ? [...layer.fillGradStops].sort((a, b) => a.offset - b.offset)
          : [
              { offset: 0, color: layer.fillGradColor1 || '#000000' },
              { offset: 1, color: layer.fillGradColor2 || '#ffffff' }
            ];
        const gradType = layer.fillGradType || 'linear';
        const angleDeg = (layer.fillGradAngle !== undefined) ? Number(layer.fillGradAngle) : 90;

        let grad = null;
        if (gradType === 'radial') {
          const cx = targetW / 2;
          const cy = targetH / 2;
          const r = Math.max(targetW, targetH) / 2;
          grad = fctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        } else if (gradType === 'sweep' && typeof fctx.createConicGradient === 'function') {
          const cx = targetW / 2;
          const cy = targetH / 2;
          const rad = (angleDeg - 90) * (Math.PI / 180);
          grad = fctx.createConicGradient(rad, cx, cy);
        } else {
          const rad = (angleDeg - 90) * (Math.PI / 180);
          const cx = targetW / 2;
          const cy = targetH / 2;
          const dist = Math.sqrt(targetW * targetW + targetH * targetH) / 2;
          const x0 = cx - Math.cos(rad) * dist;
          const y0 = cy - Math.sin(rad) * dist;
          const x1 = cx + Math.cos(rad) * dist;
          const y1 = cy + Math.sin(rad) * dist;
          grad = fctx.createLinearGradient(x0, y0, x1, y1);
        }

        stops.forEach(s => {
          const off = Math.max(0, Math.min(1, Number(s.offset) || 0));
          grad.addColorStop(off, s.color || '#000000');
        });

        fctx.fillStyle = grad;
        fctx.fillRect(0, 0, targetW, targetH);
      } else if (fillType === 'media') {
        const mediaUrl = layer.fillMediaUrl || layer.thumbUrl || (layer.dataUrl && !layer.dataUrl.startsWith('data:video') ? layer.dataUrl : '');
        const cachedEntry = window.layerMediaCache ? (window.layerMediaCache.get(layer.id) || (layer.mediaId ? window.layerMediaCache.get(layer.mediaId) : null) || (layer.fillMediaId ? window.layerMediaCache.get(layer.fillMediaId) : null)) : null;
        const fitMode = layer.fillMediaFit || 'fill';
        let boxX = 0;
        let boxY = 0;
        let boxW = targetW;
        let boxH = targetH;
        const getVecBoundsFn = window.getVectorLocalBounds || window.computeVectorPathTightBounds;
        if (layer.type === 'shape' && layer.shapeType === 'vector' && typeof getVecBoundsFn === 'function') {
          const vBounds = getVecBoundsFn(layer.shapeProps || {});
          if (vBounds && vBounds.width > 0.5 && vBounds.height > 0.5) {
            boxW = vBounds.width;
            boxH = vBounds.height;
            boxX = (targetW / 2) + vBounds.minX;
            boxY = (targetH / 2) + vBounds.minY;
          }
        }
        if (cachedEntry && cachedEntry.el && cachedEntry.isReady && cachedEntry.el.tagName === 'IMG') {
          drawElementWithMediaFit(fctx, cachedEntry.el, boxX, boxY, boxW, boxH, fitMode);
        } else if (layer._fillMediaImg && layer._fillMediaImg.complete && layer._fillMediaImg.naturalWidth > 0 && layer._fillMediaImg.src === mediaUrl) {
          drawElementWithMediaFit(fctx, layer._fillMediaImg, boxX, boxY, boxW, boxH, fitMode);
        } else if (mediaUrl && !mediaUrl.startsWith('data:video')) {
          if (!layer._fillMediaImg || layer._fillMediaImg.src !== mediaUrl) {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
              layer._fillMediaImg = img;
              layer._fillDirty = true;
              if (layer._shapeBufferCanvas) {
                layer._shapeBufferCanvas._lastShapeKey = null;
              }
              if (typeof redrawComposition === 'function') redrawComposition('fill-media-loaded');
            };
            img.src = mediaUrl;
            layer._fillMediaImg = img;
          }
        }
      }
      // 'none' leaves canvas cleared transparently

      const cachedEntry = window.layerMediaCache ? (window.layerMediaCache.get(layer.id) || (layer.mediaId ? window.layerMediaCache.get(layer.mediaId) : null) || (layer.fillMediaId ? window.layerMediaCache.get(layer.fillMediaId) : null)) : null;
      const isMediaReady = (fillType !== 'media') ||
        (cachedEntry && cachedEntry.el && cachedEntry.isReady) ||
        (layer._fillMediaImg && layer._fillMediaImg.complete && layer._fillMediaImg.naturalWidth > 0);
      if (isMediaReady) {
        layer._fillDirty = false;
        layer._lastFillRenderKey = currentKey;
      }
      return canvas;
    }
    window.getFillRenderKey = getFillRenderKey;
    window.getOrUpdateLayerFillCanvas = getOrUpdateLayerFillCanvas;


    function getSelectedLayerForFill() {
      return (currentProjectState.layers || []).find(l => l.id === window.selectedLayerId);
    }
    window.getSelectedLayerForFill = getSelectedLayerForFill;

    function getLayerDefaultFillType(layer) {
      if (!layer) return 'none';
      if (layer.fillType) return layer.fillType;
      // Default based on layer characteristics
      if (layer.type === 'image' || layer.type === 'video' || layer.type === 'precomp' || layer.dataUrl || layer.mediaId || layer.fillMediaUrl) {
        return 'media';
      }
      if (layer.type === 'shape' || layer.type === 'text' || layer.fillColor) {
        return 'color';
      }
      return 'none';
    }
    window.getLayerDefaultFillType = getLayerDefaultFillType;

    async function applyFlexibleMediaReplacement(targetLayerInput, item) {
      if (!targetLayerInput || !item) return;

      let targetL = targetLayerInput;
      // If the user tries to replace a precomp layer from the outside, drill down and replace its inner media content instead
      if (targetL.type === 'precomp' && Array.isArray(targetL.layers) && targetL.layers.length > 0) {
        const innerMediaLayer = targetL.layers.find(l => l.type === 'image' || l.type === 'video' || l.fillType === 'media');
        if (innerMediaLayer) {
          targetL = innerMediaLayer;
        } else {
          targetL = targetL.layers[0];
        }
      }

      targetL.fillType = 'media';
      targetL.fillMediaFit = targetL.fillMediaFit || 'fill';
      targetL.fillMediaId = item.id;
      targetL.fillMediaName = item.name || 'Media';
      const isBloatedItemThumb = item.type === 'image' && typeof item.thumbUrl === 'string' && item.thumbUrl.startsWith('data:') && item.thumbUrl.length > 65536 && item.dataUrl && !item.dataUrl.startsWith('data:');
      targetL.fillMediaUrl = isBloatedItemThumb ? item.dataUrl : (item.thumbUrl || item.dataUrl || '');
      targetL._fillMediaImg = null;
      targetL._fillDirty = true;
      if (targetL._mediaFitCanvas) targetL._mediaFitCanvas._lastFitKey = null;
      targetL._text3dInvalGen = (targetL._text3dInvalGen || 0) + 1;
      if (window.Fish3DText && typeof window.Fish3DText.invalidateLayerMesh === 'function') {
        window.Fish3DText.invalidateLayerMesh(targetL);
      }

      const oldType = targetL.type;

      // 1. Release old layer media element and clean up GPU buffers/cache
      if (typeof window.releaseLayerMediaElement === 'function') {
        window.releaseLayerMediaElement(targetL);
      } else {
        if (window.FishAudioEngine && window.layerMediaCache) {
          const oldEntry = window.layerMediaCache.get(targetL.id) || (targetL.mediaId ? window.layerMediaCache.get(targetL.mediaId) : null);
          if (oldEntry && oldEntry.el) {
            try {
              window.FishAudioEngine.detachMediaElement(oldEntry.el);
              if (!oldEntry.el.paused) oldEntry.el.pause();
            } catch (_) {}
          }
        }
        if (window.layerMediaCache) {
          window.layerMediaCache.delete(targetL.id);
          if (targetL.mediaId) window.layerMediaCache.delete(targetL.mediaId);
        }
      }

      const isShape = (targetL.type === 'shape') || !!targetL.shapeType || !!targetL.shapeProps || (targetL.id && targetL.id.startsWith('layer_shape_'));
      const isAudio = item.type === 'audio' ||
        (item.dataUrl && (item.dataUrl.startsWith('data:audio') || /\.(mp3|wav|ogg|m4a|aac|flac)(\?.*)?$/i.test(item.dataUrl))) ||
        (item.name && /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(item.name));
      const isVideo = item.type === 'video' ||
        (item.dataUrl && (item.dataUrl.startsWith('data:video') || /\.(mp4|webm|mov|mkv)(\?.*)?$/i.test(item.dataUrl))) ||
        (item.name && /\.(mp4|webm|mov|mkv)$/i.test(item.name));

      const newType = item.type || (item.layers ? 'precomp' : (isAudio ? 'audio' : (isVideo ? 'video' : 'image')));

      if (!isShape) {
        if (typeof targetL.scaleW === 'number' && Math.abs(targetL.scaleW) > 0 &&
            typeof targetL.scaleH === 'number' && Math.abs(targetL.scaleH) > 0) {
          targetL._userResized = true;
        }
        targetL.fillType = 'media';
        targetL.type = newType;
        targetL.mediaId = item.id;
        if (item.name) targetL.name = item.name;
        // Break cut-linkage to old sibling: this layer now has its own unique media source
        targetL.sourceLayerId = targetL.id;
        targetL.sourceOffsetSec = 0;

        if (newType === 'precomp') {
          targetL.layers = Array.isArray(item.layers) ? (window.UndoRedoManager && window.UndoRedoManager._safeClone ? window.UndoRedoManager._safeClone(item.layers) : (Array.isArray(item.layers) ? [] : {})) : (targetL.layers || []);
          targetL.thumbUrl = item.thumbUrl || '';
          targetL.dataUrl = item.dataUrl || '';
          delete targetL._precompBufferCanvas;
          if (isFinite(item.duration) && item.duration > 0) {
            targetL.mediaDuration = item.duration;
            if (!targetL.isDurationExplicit) {
              targetL.durationSec = item.duration;
              const pps = window.currentPixelsPerSecond || 80;
              targetL.widthPx = Math.max(80, Math.round(item.duration * pps));
            }
          }
          if (item.width && item.height) {
            targetL.mediaWidth = item.width;
            targetL.mediaHeight = item.height;
            targetL.scaleW = item.width;
            targetL.scaleH = item.height;
          }
        } else if (newType === 'video') {
          targetL.dataUrl = item.dataUrl || '';
          targetL.thumbUrl = item.thumbUrl || '';
          delete targetL.layers;
          delete targetL._precompBufferCanvas;
          if (item.width && item.height) {
            targetL.mediaWidth = item.width;
            targetL.mediaHeight = item.height;
          }
          if (typeof getOrLoadLayerMedia === 'function') {
            const mediaEntry = getOrLoadLayerMedia(targetL);
            if (mediaEntry && mediaEntry.el) {
              mediaEntry.el.src = targetL.dataUrl;
              mediaEntry.el.load();
            }
          }
        } else if (newType === 'audio') {
          targetL.dataUrl = item.dataUrl || '';
          targetL.thumbUrl = item.thumbUrl || '';
          delete targetL.layers;
          delete targetL._precompBufferCanvas;
          if (isFinite(item.duration) && item.duration > 0) {
            targetL.mediaDuration = item.duration;
            if (!targetL.isDurationExplicit) {
              targetL.durationSec = item.duration;
              const pps = window.currentPixelsPerSecond || 80;
              targetL.widthPx = Math.max(80, Math.round(item.duration * pps));
            }
          }
          if (typeof getOrLoadLayerMedia === 'function') {
            const mediaEntry = getOrLoadLayerMedia(targetL);
            if (mediaEntry && mediaEntry.el) {
              mediaEntry.el.src = targetL.dataUrl;
              mediaEntry.el.load();
            }
          }
        } else {
          // image
          targetL.dataUrl = item.dataUrl || '';
          targetL.thumbUrl = item.thumbUrl || item.dataUrl || '';
          delete targetL.layers;
          delete targetL._precompBufferCanvas;
          if (typeof getOrLoadLayerMedia === 'function') {
            const mediaEntry = getOrLoadLayerMedia(targetL);
            const img = new Image();
            img.onload = () => {
              if (mediaEntry) {
                mediaEntry.isReady = true;
                mediaEntry.el = img;
              }
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                targetL.mediaWidth = img.naturalWidth;
                targetL.mediaHeight = img.naturalHeight;
                if (!targetL._userResized && typeof fitLayerToComposition === 'function') {
                  fitLayerToComposition(targetL, img.naturalWidth, img.naturalHeight);
                }
              }
              if (targetL._mediaFitCanvas) targetL._mediaFitCanvas._lastFitKey = null;
              targetL._text3dInvalGen = (targetL._text3dInvalGen || 0) + 1;
              if (window.Fish3DText && typeof window.Fish3DText.invalidateLayerMesh === 'function') {
                window.Fish3DText.invalidateLayerMesh(targetL);
              }
              if (typeof invalidatePreviewCacheForLayer === 'function') invalidatePreviewCacheForLayer(targetL);
              if (typeof redrawComposition === 'function') redrawComposition('fill-media-img-loaded');
            };
            img.src = targetL.dataUrl;
            if (mediaEntry) {
              mediaEntry.el = img;
              mediaEntry.type = 'image';
            }
          }
        }
      } else {
        // Shape layer filled with media (strictly static thumbnail fill — NEVER play video)
        targetL.type = 'shape';
        targetL.fillType = 'media';
        targetL.fillMediaId = item.id;
        targetL.fillMediaName = item.name || 'Media';
        if (item.name) targetL.name = item.name;
        delete targetL.mediaId; // Strict: do not assign mediaId so playback engine never plays it
        targetL.sourceLayerId = targetL.id;
        targetL.sourceOffsetSec = 0;
        delete targetL._fillBufferCanvas;
        delete targetL._fillMediaImg;
        if (targetL._shapeBufferCanvas) {
          targetL._shapeBufferCanvas._lastShapeKey = null;
        }
        delete targetL._shapeBufferCanvas;
        targetL._fillDirty = true;

        const thumbSrc = (item.thumbUrl && !item.thumbUrl.startsWith('data:video')) ? item.thumbUrl : '';
        if (isVideo) {
          targetL.fillMediaUrl = thumbSrc;
          targetL.thumbUrl = thumbSrc;
          targetL.dataUrl = thumbSrc;
          if (!thumbSrc && item.dataUrl && typeof captureVideoThumbnail === 'function') {
            captureVideoThumbnail(null, item.dataUrl).then(thumb => {
              if (thumb) {
                item.thumbUrl = thumb;
                targetL.fillMediaUrl = thumb;
                targetL.thumbUrl = thumb;
                targetL._fillDirty = true;
                if (targetL._shapeBufferCanvas) targetL._shapeBufferCanvas._lastShapeKey = null;
                if (typeof invalidatePreviewCacheForLayer === 'function') invalidatePreviewCacheForLayer(targetL);
                if (typeof redrawComposition === 'function') redrawComposition('fill-media-loaded');
              }
            });
          }
        } else {
          const freshMediaUrl = item.thumbUrl || item.dataUrl || '';
          targetL.fillMediaUrl = freshMediaUrl;
          targetL.dataUrl = item.dataUrl || '';
          targetL.thumbUrl = item.thumbUrl || item.dataUrl || '';

          if (freshMediaUrl && !freshMediaUrl.startsWith('data:video')) {
            const preImg = new Image();
            preImg.crossOrigin = 'anonymous';
            preImg.onload = () => {
              targetL._fillMediaImg = preImg;
              targetL._fillDirty = true;
              if (targetL._shapeBufferCanvas) targetL._shapeBufferCanvas._lastShapeKey = null;
              if (typeof invalidatePreviewCacheForLayer === 'function') invalidatePreviewCacheForLayer(targetL);
              if (typeof redrawComposition === 'function') redrawComposition('fill-media-img-ready');
            };
            preImg.src = freshMediaUrl;
          }
        }
      }

      // Update Edit Group button visibility if precomp
      const btnEditGroup = document.getElementById('btn-layer-edit-group');
      if (btnEditGroup) {
        btnEditGroup.style.display = (targetL.type === 'precomp') ? 'inline-flex' : 'none';
      }

      if (typeof invalidatePreviewCacheForLayer === 'function') {
        invalidatePreviewCacheForLayer(targetL);
        if (targetLayerInput && targetLayerInput.id !== targetL.id) {
          invalidatePreviewCacheForLayer(targetLayerInput);
        }
      }
      if (typeof saveCurrentProjectLayers === 'function') {
        await saveCurrentProjectLayers(true);
      } else if (window.FishDatabase && currentProjectState && currentProjectState.id) {
        const safeRootLayers = (window.compositionStack && window.compositionStack.length > 0) ? window.compositionStack[0].layers : (currentProjectState.layers || []);
        try { await window.FishDatabase.saveProject(Object.assign({}, currentProjectState, { layers: safeRootLayers })); } catch (_) {}
      }
      if (typeof renderTimelineLayers === 'function') renderTimelineLayers();
      if (typeof updateVolumeAndSpeedBtnState === 'function') updateVolumeAndSpeedBtnState(targetL);
      if (typeof updateCutBarRowState === 'function') updateCutBarRowState();
      if (typeof redrawComposition === 'function') redrawComposition('fill-media-swapped');
    }
    window.applyFlexibleMediaReplacement = applyFlexibleMediaReplacement;

    async function renderFillMediaPool() {
      const grid = document.getElementById('fill-media-pool-grid');
      if (!grid) return;

      const layer = getSelectedLayerForFill();
      const currentMediaId = layer ? (layer.fillMediaId || layer.mediaId) : null;
      const currentMediaUrl = layer ? (layer.fillMediaUrl || layer.thumbUrl || layer.dataUrl) : null;

      const projectId = currentProjectState.id;
      let mediaItems = [];
      try {
        if (window.FishDatabase && typeof window.FishDatabase.getProjectMedia === 'function') {
          mediaItems = await window.FishDatabase.getProjectMedia(projectId);
        }
      } catch (_) {
        mediaItems = [];
      }
      if (window._activeMediaMap) {
        window._activeMediaMap.forEach(item => {
          if (item && item.projectId === projectId && !mediaItems.some(m => m.id === item.id)) {
            mediaItems.push(item);
          }
        });
      }

      grid.innerHTML = '';

      // 1. Import (+) Tile
      const importTile = document.createElement('button');
      importTile.type = 'button';
      importTile.className = 'fill-media-import-tile';
      importTile.title = 'Import Image / Video';
      importTile.setAttribute('aria-label', 'Import Media');
      importTile.innerHTML = `
        <span class="fill-media-thumbbox fill-media-import-box"><i class="fticon fticon-icon-23" style="width:22px;height:22px;font-size:22px;line-height:1;" aria-hidden="true"></i></span>
        <span class="fill-media-name">Import</span>
      `;
      importTile.addEventListener('click', (e) => {
        e.stopPropagation();
        const fileInput = document.getElementById('fill-media-file-input');
        if (fileInput) fileInput.click();
      });
      grid.appendChild(importTile);

      // 2. Render Project Media Items
      mediaItems.forEach(item => {
        const tile = document.createElement('button');
        tile.type = 'button';
        tile.className = 'fill-media-tile';
        tile.title = item.name || 'Media Item';
        tile.dataset.mediaId = item.id;

        if (item._convertingAudio) {
          tile.classList.add('is-converting-audio');
          tile.disabled = true;
          const pct = Math.max(0, Math.min(100, Math.round(Number(item._convertProgress) || 0)));
          tile.innerHTML = `
            <span class="fill-media-thumbbox is-converting-audio">
              <div class="media-convert-progress-fill" style="width: ${pct}%;"></div>
              <span class="media-convert-progress-num">${pct}%</span>
            </span>
            <span class="fill-media-name" title="${item.name || 'AUD'}">${item.name || 'AUD'}</span>
          `;
          grid.appendChild(tile);
          return;
        }

        const isSelected = (currentMediaId && currentMediaId === item.id) ||
                           (currentMediaUrl && (currentMediaUrl === item.dataUrl || currentMediaUrl === item.thumbUrl));
        if (isSelected) {
          tile.classList.add('is-active');
        }

        const isAudioItem = item.type === 'audio' ||
          (item.dataUrl && item.dataUrl.startsWith('data:audio')) ||
          (item.name && /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(item.name));
        const isVideoItem = item.type === 'video' ||
          (item.dataUrl && (item.dataUrl.startsWith('data:video') || /\.(mp4|webm|mov|mkv)(\?.*)?$/i.test(item.dataUrl))) ||
          (item.name && /\.(mp4|webm|mov|mkv)$/i.test(item.name));

        let thumbboxHtml = '';
        if (isAudioItem) {
          thumbboxHtml = `<div class="fill-media-fallback fill-media-audio-fallback" title="${item.name || 'Audio'}">
            <i class='fticon fticon-track-audio' style='width:20px;height:20px;font-size:20px;line-height:1;' aria-hidden='true'></i>
          </div>`;
        } else if (isVideoItem) {
          const thumbSrc = item.thumbUrl || '';
          if (thumbSrc && !thumbSrc.startsWith('data:video')) {
            thumbboxHtml = `<img src="${thumbSrc}" class="fill-media-thumb" alt="${item.name || ''}" loading="lazy">`;
          } else {
            thumbboxHtml = `
              <div class="fill-media-fallback fill-media-vid-fallback" title="${item.name || 'Video'}">
                <i class='fticon fticon-icon' style='width:20px;height:20px;font-size:20px;line-height:1;' aria-hidden='true'></i>
              </div>
            `;
            if (item.dataUrl && typeof captureVideoThumbnail === 'function') {
              captureVideoThumbnail(null, item.dataUrl).then(thumb => {
                if (thumb) {
                  item.thumbUrl = thumb;
                  if (window.FishDatabase && typeof window.FishDatabase.saveMedia === 'function') {
                    window.FishDatabase.saveMedia(item).catch(() => {});
                  }
                  const fallback = tile.querySelector('.fill-media-vid-fallback');
                  if (fallback) {
                    const img = document.createElement('img');
                    img.className = 'fill-media-thumb';
                    img.src = thumb;
                    img.alt = item.name || '';
                    fallback.replaceWith(img);
                  }
                }
              });
            }
          }
        } else {
          // image or precomp
          const thumbUrl = item.thumbUrl || item.dataUrl || '';
          if (thumbUrl && !thumbUrl.startsWith('data:video')) {
            thumbboxHtml = `<img src="${thumbUrl}" class="fill-media-thumb" alt="${item.name || ''}" loading="lazy">`;
          } else {
            thumbboxHtml = `<div class="fill-media-fallback">${item.name ? item.name.slice(0, 4) : 'MED'}</div>`;
          }
        }
        const badge = isVideoItem ? 'VID' : (item.type === 'precomp' ? 'COMP' : (isAudioItem ? 'AUD' : 'IMG'));
        const mediaName = item.name || badge;
        tile.innerHTML = `<span class="fill-media-thumbbox">${thumbboxHtml}<span class="fill-media-badge">${badge}</span></span><span class="fill-media-name" title="${item.name || badge}">${mediaName}</span>`;

        tile.addEventListener('click', async (e) => {
          e.stopPropagation();
          const targetL = getSelectedLayerForFill();
          if (!targetL) return;

          await applyFlexibleMediaReplacement(targetL, item);

          grid.querySelectorAll('.fill-media-tile').forEach(t => t.classList.remove('is-active'));
          tile.classList.add('is-active');
        });

        grid.appendChild(tile);
      });
    }
    window.renderFillMediaPool = renderFillMediaPool;

    // Color interpolation for adding gradient stops
    function interpolateHexColor(color1, color2, t) {
      function hexToRgbSimple(hex) {
        let c = (hex || '#000000').replace('#', '').trim();
        if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
        const num = parseInt(c, 16) || 0;
        return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
      }
      const c1 = hexToRgbSimple(color1);
      const c2 = hexToRgbSimple(color2);
      const r = Math.round(c1.r + (c2.r - c1.r) * t);
      const g = Math.round(c1.g + (c2.g - c1.g) * t);
      const b = Math.round(c1.b + (c2.b - c1.b) * t);
      const toHex = n => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0').toUpperCase();
      return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
    }
    window.interpolateHexColor = interpolateHexColor;

    let activeGradStopIndex = 0;

    function ensureLayerGradStops(layer) {
      if (!layer) return [];
      if (!Array.isArray(layer.fillGradStops) || layer.fillGradStops.length < 2) {
        layer.fillGradStops = [
          { offset: 0, color: layer.fillGradColor1 || '#000000' },
          { offset: 1, color: layer.fillGradColor2 || '#ffffff' }
        ];
      }
      layer.fillGradStops.forEach(s => {
        s.offset = Math.max(0, Math.min(1, Number(s.offset) || 0));
        if (!s.color) s.color = '#000000';
      });
      layer.fillGradColor1 = layer.fillGradStops[0].color;
      layer.fillGradColor2 = layer.fillGradStops[layer.fillGradStops.length - 1].color;
      return layer.fillGradStops;
    }
    window.ensureLayerGradStops = ensureLayerGradStops;

    function getTrackGradientCss(stops) {
      const sorted = [...stops].sort((a, b) => a.offset - b.offset);
      const stopsStr = sorted.map(s => `${s.color} ${Math.round(s.offset * 100)}%`).join(', ');
      return `linear-gradient(90deg, ${stopsStr})`;
    }
    window.getTrackGradientCss = getTrackGradientCss;

    function renderGradHandles(layer) {
      const container = document.getElementById('fill-grad-handles-container');
      const trackBar = document.getElementById('fill-grad-track-bar');
      if (!container || !layer) return;

      const stops = ensureLayerGradStops(layer);
      if (activeGradStopIndex < 0 || activeGradStopIndex >= stops.length) {
        activeGradStopIndex = 0;
      }

      // Update track bar background
      if (trackBar) {
        trackBar.style.background = getTrackGradientCss(stops);
      }

      container.innerHTML = '';

      stops.forEach((stop, idx) => {
        const handle = document.createElement('button');
        handle.type = 'button';
        handle.className = 'fill-grad-handle';
        handle.style.left = (stop.offset * 100) + '%';
        handle.style.backgroundColor = stop.color;
        handle.title = `Stop ${idx + 1} (${Math.round(stop.offset * 100)}%) - Hold to delete`;
        handle.setAttribute('aria-label', `Stop ${idx + 1}`);

        if (stop.offset <= 0.05) {
          handle.classList.add('is-stop-first');
        } else if (stop.offset >= 0.95) {
          handle.classList.add('is-stop-last');
        } else {
          handle.classList.add('is-stop-mid');
        }

        if (idx === activeGradStopIndex) {
          handle.classList.add('is-active');
        }

        // Pointer Drag & Long-Press Handlers
        let longPressTimer = null;
        let isLongPressed = false;
        let isDragging = false;
        let startX = 0, startY = 0;

        handle.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          try { handle.setPointerCapture(e.pointerId); } catch (_) {}

          activeGradStopIndex = idx;
          container.querySelectorAll('.fill-grad-handle').forEach((h, hIdx) => {
            h.classList.toggle('is-active', hIdx === idx);
          });

          isDragging = false;
          isLongPressed = false;
          startX = e.clientX;
          startY = e.clientY;

          // 400ms long press to delete stop (if stops.length > 2)
          longPressTimer = setTimeout(() => {
            if (!isDragging && stops.length > 2) {
              isLongPressed = true;
              try { handle.releasePointerCapture(e.pointerId); } catch (_) {}
              layer.fillGradStops.splice(idx, 1);
              activeGradStopIndex = Math.max(0, idx - 1);
              layer.fillGradColor1 = layer.fillGradStops[0].color;
              layer.fillGradColor2 = layer.fillGradStops[layer.fillGradStops.length - 1].color;
              layer._fillDirty = true;
              if (typeof invalidatePreviewCacheForLayer === 'function') invalidatePreviewCacheForLayer(layer);
              if (typeof redrawComposition === 'function') redrawComposition('fill-grad-delete');
              if (typeof saveCurrentProjectLayers === 'function') saveCurrentProjectLayers(true);
              renderGradHandles(layer);
            }
          }, 400);

          const onPointerMove = (ev) => {
            ev.stopPropagation();
            if (isLongPressed) return;

            const dx = ev.clientX - startX;
            const dy = ev.clientY - startY;
            if (Math.hypot(dx, dy) > 5) {
              isDragging = true;
              if (longPressTimer) {
                clearTimeout(longPressTimer);
                longPressTimer = null;
              }
            }

            if (!isDragging) return;

            const currentRect = trackBar ? trackBar.getBoundingClientRect() : container.getBoundingClientRect();
            const rawOffset = (ev.clientX - currentRect.left) / currentRect.width;
            const clampedOffset = Math.max(0, Math.min(1, rawOffset));

            stop.offset = Math.round(clampedOffset * 1000) / 1000;
            handle.style.left = (stop.offset * 100) + '%';
            if (stop.offset <= 0.05) {
              handle.className = 'fill-grad-handle is-stop-first is-active';
            } else if (stop.offset >= 0.95) {
              handle.className = 'fill-grad-handle is-stop-last is-active';
            } else {
              handle.className = 'fill-grad-handle is-stop-mid is-active';
            }

            // Update track bar background in real-time
            if (trackBar) {
              trackBar.style.background = getTrackGradientCss(stops);
            }

            // Invalidate preview cache and redraw composition
            layer._fillDirty = true;
            if (layer.type === 'shape' && layer._shapeBufferCanvas) layer._shapeBufferCanvas._lastShapeKey = null;
            if (layer._fillBufferCanvas) layer._fillBufferCanvas._lastRenderKey = null;
            layer._contentVersion = (layer._contentVersion || 0) + 1;
            if (typeof invalidatePreviewCacheForLayer === 'function') invalidatePreviewCacheForLayer(layer);
            if (typeof redrawComposition === 'function') redrawComposition('fill-grad-drag');
          };

          const onPointerUp = (ev) => {
            if (longPressTimer) {
              clearTimeout(longPressTimer);
              longPressTimer = null;
            }
            try { handle.releasePointerCapture(ev.pointerId); } catch (_) {}
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', onPointerUp);

            if (isLongPressed) return;

            if (!isDragging) {
              // Clicked 1x without drag: open color picker to change stop color
              openFillColorPicker(handle, stop.color, (hex, alpha, commit) => {
                stop.color = hex;
                layer._fillDirty = true;
                if (layer.type === 'shape' && layer._shapeBufferCanvas) layer._shapeBufferCanvas._lastShapeKey = null;
                if (layer._fillBufferCanvas) layer._fillBufferCanvas._lastRenderKey = null;
                layer._contentVersion = (layer._contentVersion || 0) + 1;
                if (typeof invalidatePreviewCacheForLayer === 'function') invalidatePreviewCacheForLayer(layer);
                if (typeof redrawComposition === 'function') redrawComposition('fill-grad-color');
                if (commit && typeof saveCurrentProjectLayers === 'function') saveCurrentProjectLayers(true);
                renderGradHandles(layer);
              });
              return;
            }

            // Re-sort stops by offset and update active index
            const currentStop = stop;
            layer.fillGradStops.sort((a, b) => a.offset - b.offset);
            activeGradStopIndex = layer.fillGradStops.indexOf(currentStop);
            layer.fillGradColor1 = layer.fillGradStops[0].color;
            layer.fillGradColor2 = layer.fillGradStops[layer.fillGradStops.length - 1].color;
            layer._fillDirty = true;
            if (layer.type === 'shape' && layer._shapeBufferCanvas) layer._shapeBufferCanvas._lastShapeKey = null;
            if (layer._fillBufferCanvas) layer._fillBufferCanvas._lastRenderKey = null;
            layer._contentVersion = (layer._contentVersion || 0) + 1;

            if (typeof invalidatePreviewCacheForLayer === 'function') invalidatePreviewCacheForLayer(layer);
            if (typeof redrawComposition === 'function') redrawComposition('fill-grad-drag-end');
            if (typeof saveCurrentProjectLayers === 'function') saveCurrentProjectLayers(true);

            renderGradHandles(layer);
          };

          window.addEventListener('pointermove', onPointerMove);
          window.addEventListener('pointerup', onPointerUp);
        });

        container.appendChild(handle);
      });
    }
    window.renderGradHandles = renderGradHandles;

    function initGradTrackAdd(trackBar) {
      if (!trackBar) return;
      trackBar.addEventListener('click', (e) => {
        e.stopPropagation();
        const layer = getSelectedLayerForFill();
        if (!layer) return;

        const stops = ensureLayerGradStops(layer);
        const trackRect = trackBar.getBoundingClientRect();
        const clickOffset = Math.max(0, Math.min(1, (e.clientX - trackRect.left) / trackRect.width));
        const roundedOffset = Math.round(clickOffset * 100) / 100;

        // Find surrounding stops to interpolate color
        const sorted = [...stops].sort((a, b) => a.offset - b.offset);
        let leftStop = sorted[0];
        let rightStop = sorted[sorted.length - 1];

        for (let i = 0; i < sorted.length; i++) {
          if (sorted[i].offset <= roundedOffset) leftStop = sorted[i];
          if (sorted[i].offset >= roundedOffset) {
            rightStop = sorted[i];
            break;
          }
        }

        let interpolatedColor = leftStop.color;
        if (leftStop !== rightStop && rightStop.offset > leftStop.offset) {
          const t = (roundedOffset - leftStop.offset) / (rightStop.offset - leftStop.offset);
          interpolatedColor = interpolateHexColor(leftStop.color, rightStop.color, t);
        }

        const newStop = {
          offset: roundedOffset,
          color: interpolatedColor
        };

        layer.fillGradStops.push(newStop);
        layer.fillGradStops.sort((a, b) => a.offset - b.offset);
        activeGradStopIndex = layer.fillGradStops.indexOf(newStop);

        layer.fillGradColor1 = layer.fillGradStops[0].color;
        layer.fillGradColor2 = layer.fillGradStops[layer.fillGradStops.length - 1].color;
        layer._fillDirty = true;
        if (layer.type === 'shape' && layer._shapeBufferCanvas) layer._shapeBufferCanvas._lastShapeKey = null;
        if (layer._fillBufferCanvas) layer._fillBufferCanvas._lastRenderKey = null;
        layer._contentVersion = (layer._contentVersion || 0) + 1;

        if (typeof invalidatePreviewCacheForLayer === 'function') invalidatePreviewCacheForLayer(layer);
        if (typeof redrawComposition === 'function') redrawComposition('fill-grad-add');
        if (typeof saveCurrentProjectLayers === 'function') saveCurrentProjectLayers(true);

        renderGradHandles(layer);
      });
    }
    window.initGradTrackAdd = initGradTrackAdd;

    function syncFillControllerUI() {
      const layer = getSelectedLayerForFill();
      if (!layer) return;

      // Auto-detect default fill type if not explicitly set
      if (!layer.fillType) {
        layer.fillType = getLayerDefaultFillType(layer);
        if (layer.fillType === 'media') {
          if (!layer.fillMediaId && layer.mediaId) layer.fillMediaId = layer.mediaId;
          if (!layer.fillMediaUrl) layer.fillMediaUrl = layer.thumbUrl || layer.dataUrl || '';
          if (!layer.fillMediaName) layer.fillMediaName = layer.name || 'Media';
        }
      }

      const isLight = (layer && layer.type === 'light');
      const fillType = isLight ? 'color' : (layer.fillType || 'none');

      // 1. Switch active category tab in top segmented bar
      const tabBtns = document.querySelectorAll('#fill-category-bar .fill-tab-btn');
      tabBtns.forEach(btn => {
        const t = btn.dataset.fillTab;
        if (isLight) {
          btn.style.display = (t === 'color') ? '' : 'none';
        } else {
          btn.style.display = '';
        }
        const isActive = (t === fillType);
        btn.classList.toggle('is-active', isActive);
        btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
      });

      // 2. Switch panel views
      const views = document.querySelectorAll('#layer-drawer-fill-view .fill-panel-view');
      views.forEach(v => {
        v.classList.toggle('is-active', v.id === `fill-view-${fillType}`);
      });

      // 3. Sync Color UI (Inline Popover Color Picker)
      const currentColor = layer.fillColor || '#3D4CF5';
      const currentOpacity = layer.opacity !== undefined ? layer.opacity : 1.0;
      if (window.inlineFillColorPicker) {
        window.inlineFillColorPicker.setColor(currentColor, false, currentOpacity);
      }

      // 4. Sync Media UI (Direct Media Pool + Media Fit Mode)
      const activeFitLayer = (layer.type === 'precomp' && Array.isArray(layer.layers) && layer.layers.length > 0)
        ? (layer.layers.find(l => l.type === 'image' || l.type === 'video' || l.fillType === 'media') || layer)
        : layer;
      const currentFitMode = activeFitLayer.fillMediaFit || layer.fillMediaFit || 'fill';
      const mediaFitBtns = document.querySelectorAll('#fill-media-fit-bar .fill-media-fit-btn');
      mediaFitBtns.forEach(btn => {
        const isActive = (btn.dataset.mediaFit === currentFitMode);
        btn.classList.toggle('is-active', isActive);
        btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
      });
      renderFillMediaPool();

      // 5. Sync Gradient UI (Multi-stop track & types)
      const gradType = layer.fillGradType || 'linear';
      const gradTypeBtns = document.querySelectorAll('#fill-grad-types-bar .fill-grad-type-btn');
      gradTypeBtns.forEach(btn => {
        const isActive = (btn.dataset.gradType === gradType);
        btn.classList.toggle('is-active', isActive);
        btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
      });

      renderGradHandles(layer);
    }
    window.syncFillControllerUI = syncFillControllerUI;

    function openFillColorPicker(anchorEl, currentColor, onApply, initialAlpha = null) {
      if (!anchorEl || !anchorEl.isConnected) {
        anchorEl = document.querySelector('#fill-grad-handles-container .fill-grad-handle.is-active') ||
                   document.getElementById('fill-grad-track-bar');
      }
      if (window.FishColorPicker && typeof window.FishColorPicker.open === 'function') {
        window.FishColorPicker.open({
          anchor: anchorEl,
          color: currentColor || '#3D4CF5',
          opacity: typeof initialAlpha === 'number' ? initialAlpha : 1.0,
          onChange: (hex, alpha, rgba) => {
            onApply(hex, alpha, false, rgba);
          },
          onCommit: (hex, alpha, rgba) => {
            onApply(hex, alpha, true, rgba);
          }
        });
      }
    }
    window.openFillColorPicker = openFillColorPicker;

    (function initFillController() {
      // 1. Layer Action Grid Fill Button
      const btnLayerFill = document.getElementById('btn-layer-fill');
      if (btnLayerFill) {
        btnLayerFill.addEventListener('click', (e) => {
          e.stopPropagation();
          switchLayerDrawerSubview('fill');
        });
      }

      // 2. Back Button: Fill -> Main
      const btnFillBack = document.getElementById('btn-fill-back');
      if (btnFillBack) {
        btnFillBack.addEventListener('click', (e) => {
          e.stopPropagation();
          switchLayerDrawerSubview('main');
        });
      }

      // 3. Category Tab Switch (No Fill, Color, Gradient, Media)
      const tabBtns = document.querySelectorAll('#fill-category-bar .fill-tab-btn');
      tabBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const tab = btn.dataset.fillTab;
          if (!tab) return;

          const layer = getSelectedLayerForFill();
          if (layer) {
            layer.fillType = tab;
            if (tab === 'color') {
              if (!layer.fillColor) layer.fillColor = '#3D4CF5';
              // Detach audio/video playback if previously a video/audio layer
              if (window.FishAudioEngine && window.layerMediaCache) {
                const oldEntry = window.layerMediaCache.get(layer.id) || (layer.mediaId ? window.layerMediaCache.get(layer.mediaId) : null);
                if (oldEntry && oldEntry.el) {
                  try {
                    window.FishAudioEngine.detachMediaElement(oldEntry.el);
                    if (!oldEntry.el.paused) oldEntry.el.pause();
                  } catch (_) {}
                }
              }
            } else if (tab === 'gradient') {
              ensureLayerGradStops(layer);
              if (layer.fillGradAngle === undefined) layer.fillGradAngle = 90;
              if (!layer.fillGradType) layer.fillGradType = 'linear';
              // Detach audio/video playback if previously a video/audio layer
              if (window.FishAudioEngine && window.layerMediaCache) {
                const oldEntry = window.layerMediaCache.get(layer.id) || (layer.mediaId ? window.layerMediaCache.get(layer.mediaId) : null);
                if (oldEntry && oldEntry.el) {
                  try {
                    window.FishAudioEngine.detachMediaElement(oldEntry.el);
                    if (!oldEntry.el.paused) oldEntry.el.pause();
                  } catch (_) {}
                }
              }
            }
            layer._fillDirty = true;
            if (layer.type === 'shape' && layer._shapeBufferCanvas) layer._shapeBufferCanvas._lastShapeKey = null;
            if (layer._fillBufferCanvas) layer._fillBufferCanvas._lastRenderKey = null;
            layer._contentVersion = (layer._contentVersion || 0) + 1;
            if (typeof invalidatePreviewCacheForLayer === 'function') invalidatePreviewCacheForLayer(layer);
            if (typeof renderTimelineLayers === 'function') renderTimelineLayers();
            if (typeof updateVolumeAndSpeedBtnState === 'function') updateVolumeAndSpeedBtnState(layer);
            if (typeof updateCutBarRowState === 'function') updateCutBarRowState();
            if (typeof saveCurrentProjectLayers === 'function') saveCurrentProjectLayers(true);
            if (typeof redrawComposition === 'function') redrawComposition('fill-tab-switch');
          }
          syncFillControllerUI();
        });
      });

      // 3b. Media Fit Mode Switch (Stretch, Fit, Fill)
      const mediaFitBtns = document.querySelectorAll('#fill-media-fit-bar .fill-media-fit-btn');
      mediaFitBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const fitMode = btn.dataset.mediaFit;
          if (!fitMode) return;
          const layer = getSelectedLayerForFill();
          if (layer) {
            layer.fillMediaFit = fitMode;
            layer._fillDirty = true;
            if (layer.type === 'shape' && layer._shapeBufferCanvas) layer._shapeBufferCanvas._lastShapeKey = null;
            if (layer._fillBufferCanvas) layer._fillBufferCanvas._lastRenderKey = null;
            if (layer._mediaFitCanvas) layer._mediaFitCanvas._lastFitKey = null;
            if (layer.type === 'precomp' && Array.isArray(layer.layers)) {
              delete layer._precompBufferCanvas;
              layer.layers.forEach(innerL => {
                if (innerL.type === 'image' || innerL.type === 'video' || innerL.fillType === 'media') {
                  innerL.fillMediaFit = fitMode;
                  innerL._fillDirty = true;
                  if (innerL._shapeBufferCanvas) innerL._shapeBufferCanvas._lastShapeKey = null;
                  if (innerL._fillBufferCanvas) innerL._fillBufferCanvas._lastRenderKey = null;
                  if (innerL._mediaFitCanvas) innerL._mediaFitCanvas._lastFitKey = null;
                  innerL._contentVersion = (innerL._contentVersion || 0) + 1;
                }
              });
            }
            layer._contentVersion = (layer._contentVersion || 0) + 1;
            if (typeof invalidatePreviewCacheForLayer === 'function') invalidatePreviewCacheForLayer(layer);
            if (typeof saveCurrentProjectLayers === 'function') saveCurrentProjectLayers(true);
            if (typeof redrawComposition === 'function') redrawComposition('fill-media-fit');
          }
          syncFillControllerUI();
        });
      });

      // 4. No Fill button (Clicking the whole watermark empty card)
      const btnApplyNoFill = document.getElementById('btn-apply-no-fill');
      if (btnApplyNoFill) {
        btnApplyNoFill.addEventListener('click', (e) => {
          e.stopPropagation();
          const layer = getSelectedLayerForFill();
          if (!layer) return;
          layer.fillType = 'none';
          layer._fillDirty = true;
          if (layer.type === 'shape' && layer._shapeBufferCanvas) layer._shapeBufferCanvas._lastShapeKey = null;
          if (layer._fillBufferCanvas) layer._fillBufferCanvas._lastRenderKey = null;
          layer._contentVersion = (layer._contentVersion || 0) + 1;
          if (typeof invalidatePreviewCacheForLayer === 'function') invalidatePreviewCacheForLayer(layer);
          if (typeof saveCurrentProjectLayers === 'function') saveCurrentProjectLayers(true);
          if (typeof redrawComposition === 'function') redrawComposition('fill-apply-none');
          syncFillControllerUI();
        });
      }

      // 5. Solid Color Helper & Inline Color Picker Instance
      function applySolidColor(hex, alpha = null, commit = true) {
        const layer = getSelectedLayerForFill();
        if (!layer) return;
        layer.fillType = 'color';
        layer.fillColor = hex;
        if (layer.type === 'light') {
          layer.color = hex;
          if (typeof invalidateEffectivePropsCache === 'function') invalidateEffectivePropsCache();
        }
        if (typeof alpha === 'number') {
          layer.opacity = Number(alpha.toFixed(2));
          if (typeof recordLayerPropertyChange === 'function') {
            recordLayerPropertyChange(layer, 'opacity');
          }
          if (typeof syncBlendOverlayValues === 'function') {
            syncBlendOverlayValues();
          }
        }
        // Detach audio/video playback if previously video/audio layer
        if (window.FishAudioEngine && window.layerMediaCache) {
          const oldEntry = window.layerMediaCache.get(layer.id) || (layer.mediaId ? window.layerMediaCache.get(layer.mediaId) : null);
          if (oldEntry && oldEntry.el) {
            try {
              window.FishAudioEngine.detachMediaElement(oldEntry.el);
              if (!oldEntry.el.paused) oldEntry.el.pause();
            } catch (_) {}
          }
        }
        layer._fillDirty = true;
        if (layer.type === 'shape' && layer._shapeBufferCanvas) layer._shapeBufferCanvas._lastShapeKey = null;
        if (layer._fillBufferCanvas) layer._fillBufferCanvas._lastRenderKey = null;
        layer._contentVersion = (layer._contentVersion || 0) + 1;

        if (typeof invalidatePreviewCacheForLayer === 'function') invalidatePreviewCacheForLayer(layer);
        if (typeof renderTimelineLayers === 'function') renderTimelineLayers();
        if (typeof redrawComposition === 'function') redrawComposition('fill-color-change');
        if (commit && typeof saveCurrentProjectLayers === 'function') saveCurrentProjectLayers(true);
      }

      const colorRootEl = document.getElementById('fill-view-color');
      if (colorRootEl && window.FishColorPicker && window.FishColorPicker.ColorPickerComponent) {
        window.inlineFillColorPicker = new window.FishColorPicker.ColorPickerComponent({
          rootEl: colorRootEl,
          isInline: true,
          initialTab: 'palette',
          onChange: (hex, alpha) => {
            applySolidColor(hex, alpha, false);
          },
          onCommit: (hex, alpha) => {
            applySolidColor(hex, alpha, true);
          }
        });
      }

      // 6. Gradient Controls (Types Toggle, Click to Add, Draggable Stops)
      const gradTypeBtns = document.querySelectorAll('#fill-grad-types-bar .fill-grad-type-btn');
      gradTypeBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const gType = btn.dataset.gradType;
          if (!gType) return;
          const layer = getSelectedLayerForFill();
          if (!layer) return;
          layer.fillType = 'gradient';
          layer.fillGradType = gType;
          layer._fillDirty = true;
          if (layer.type === 'shape' && layer._shapeBufferCanvas) layer._shapeBufferCanvas._lastShapeKey = null;
          if (layer._fillBufferCanvas) layer._fillBufferCanvas._lastRenderKey = null;
          layer._contentVersion = (layer._contentVersion || 0) + 1;
          if (typeof invalidatePreviewCacheForLayer === 'function') invalidatePreviewCacheForLayer(layer);
          if (typeof renderTimelineLayers === 'function') renderTimelineLayers();
          if (typeof saveCurrentProjectLayers === 'function') saveCurrentProjectLayers(true);
          if (typeof redrawComposition === 'function') redrawComposition('fill-grad-type');
          syncFillControllerUI();
        });
      });

      const trackBar = document.getElementById('fill-grad-track-bar');
      if (trackBar) {
        initGradTrackAdd(trackBar);
      }

      // 7. File Input for Direct Media Pool Import
      const fillFileInput = document.getElementById('fill-media-file-input');
      if (fillFileInput) {
        fillFileInput.addEventListener('change', async (e) => {
          const files = e.target.files;
          if (!files || files.length === 0) return;
          const file = files[0];
          const projectId = currentProjectState.id;
          if (!projectId || !window.FishDatabase) return;

          try {
            const rawObjUrl = URL.createObjectURL(file);
            const blobUrl = (typeof trackStudioObjectUrl === 'function') ? trackStudioObjectUrl(rawObjUrl) : rawObjUrl;

            const isVideo = file.type.startsWith('video') || /\.(mp4|webm|mov|mkv)$/i.test(file.name);
            const isAudio = file.type.startsWith('audio') || /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(file.name);
            let thumbUrl = isVideo ? '' : blobUrl;
            let vidDims = null;
            let mediaDur = null;
            let mediaFps = null;
            if (isVideo && typeof inspectVideoMetadata === 'function') {
              try {
                const meta = await inspectVideoMetadata(file, blobUrl);
                if (meta) {
                  thumbUrl = meta.thumbUrl || '';
                  if (meta.width > 0 && meta.height > 0) vidDims = { width: meta.width, height: meta.height };
                  if (meta.duration && meta.duration > 0) mediaDur = meta.duration;
                  if (meta.fps && meta.fps > 0) mediaFps = meta.fps;
                }
              } catch (_) {}
            } else if (!isVideo && !isAudio) {
              await new Promise((resolve) => {
                const img = new Image();
                img.onload = () => {
                  if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                    vidDims = { width: img.naturalWidth, height: img.naturalHeight };
                  }
                  resolve();
                };
                img.onerror = () => resolve();
                img.src = blobUrl;
              });
            } else if (isAudio) {
              thumbUrl = '';
              await new Promise((resolve) => {
                const aud = new Audio();
                aud.preload = 'metadata';
                aud.onloadedmetadata = () => {
                  if (isFinite(aud.duration) && aud.duration > 0) {
                    mediaDur = aud.duration;
                  }
                  resolve();
                };
                aud.onerror = () => resolve();
                aud.src = blobUrl;
              });
            }

            const mediaItem = {
              id: 'med_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
              projectId: projectId,
              name: file.name,
              type: isAudio ? 'audio' : (isVideo ? 'video' : 'image'),
              mimeType: file.type || '',
              size: file.size || 0,
              blob: file,
              dataUrl: blobUrl,
              thumbUrl: thumbUrl,
              duration: mediaDur || null,
              fps: mediaFps || null,
              width: vidDims ? vidDims.width : null,
              height: vidDims ? vidDims.height : null,
              createdAt: Date.now()
            };

            window._activeMediaMap = window._activeMediaMap || new Map();
            window._activeMediaMap.set(mediaItem.id, mediaItem);
            await window.FishDatabase.saveMedia(mediaItem);

            if (typeof window.refreshProjectMediaGrid === 'function') {
              window.refreshProjectMediaGrid();
            }

            const targetL = getSelectedLayerForFill();
            if (targetL) {
              await applyFlexibleMediaReplacement(targetL, mediaItem);
            }

            await renderFillMediaPool();
          } catch (err) {
            console.error('Failed to import media for fill:', err);
          }
          fillFileInput.value = '';
        });
      }
    })();

    let mediaPoolInitialized = false;
    let _currentMediaFilter = 'all'; // 'all' | 'video' | 'image' | 'audio' | 'precomp'
    let _mediaSearchQuery = '';

    function formatMediaDuration(sec) {
      if (!sec || isNaN(sec) || !isFinite(sec) || sec <= 0) return '';
      const totalSec = Math.floor(sec);
      const hrs = Math.floor(totalSec / 3600);
      const mins = Math.floor((totalSec % 3600) / 60);
      const s = totalSec % 60;
      const sStr = s < 10 ? '0' + s : String(s);
      if (hrs > 0) {
        const mStr = mins < 10 ? '0' + mins : String(mins);
        return `${hrs}:${mStr}:${sStr}`;
      }
      return `${mins}:${sStr}`;
    }

    function syncMediaFilterPillsUI() {
      document.querySelectorAll('.media-filter-pill').forEach(pill => {
        const filter = pill.dataset.mediaFilter;
        const isActive = (filter === _currentMediaFilter);
        pill.classList.toggle('is-active', isActive);
        pill.setAttribute('aria-selected', isActive ? 'true' : 'false');
      });
    }

    function initProjectMediaPool() {
      const gridEl = document.getElementById('drawer-media-grid');
      const importBtn = document.getElementById('btn-import-media');
      const fileInput = document.getElementById('media-file-input');
      if (!gridEl || !importBtn || !fileInput) return;

      // Delete media item helper — purges media from database and removes all active timeline layers
      async function deleteMediaItem(item) {
        if (!item || !item.id) return;

        // 1. Instant optimistic DOM & timeline removal (0ms visual latency)
        document.querySelectorAll(`.media-item-tile[data-media-id="${item.id}"]`).forEach(t => t.remove());
        document.querySelectorAll(`.fill-media-tile[data-media-id="${item.id}"]`).forEach(t => t.remove());

        if (window.selectedMediaId === item.id) {
          window.selectedMediaId = null;
          if (typeof setActivePreviewMedia === 'function') {
            setActivePreviewMedia(null);
          }
        }

        if (window._activeMediaMap && window._activeMediaMap.has(item.id)) {
          window._activeMediaMap.delete(item.id);
        }

        if (item.type === '3d_model') {
          if (typeof window.forgetImported3DModelMem === 'function') {
            window.forgetImported3DModelMem(item.id);
          }
          if (window.Fish3DLoader && typeof window.Fish3DLoader.removeModel === 'function') {
            window.Fish3DLoader.removeModel(item.id);
          }
          const ps = window.currentProjectState;
          if (ps && Array.isArray(ps.layers)) {
            const toRemove = ps.layers.filter(l => l && l.modelMediaId === item.id).map(l => l.id);
            toRemove.forEach(lid => {
              if (typeof window.removeTimelineLayer === 'function') {
                window.removeTimelineLayer(lid);
              }
            });
          }
        }

        // Immediately purge any timeline layers referencing this media
        if (typeof window.removeTimelineLayersForMedia === 'function') {
          window.removeTimelineLayersForMedia(item.id, item.dataUrl, item);
        }

        // Revoke object URLs if no other media item or active layer references them
        const urlToRevoke = item.dataUrl;
        const thumbToRevoke = item.thumbUrl;
        const activeMedias = Array.from(window._activeMediaMap?.values() || []);
        const activeLayers = (window.currentProjectState?.layers || []);

        if (urlToRevoke && typeof urlToRevoke === 'string' && urlToRevoke.startsWith('blob:')) {
          const isReferenced = activeMedias.some(m => m !== item && m.dataUrl === urlToRevoke) ||
                               activeLayers.some(l => l.dataUrl === urlToRevoke || l.fillMediaUrl === urlToRevoke);
          if (!isReferenced) {
            if (typeof window.revokeStudioObjectUrl === 'function') {
              window.revokeStudioObjectUrl(urlToRevoke);
            } else {
              try { URL.revokeObjectURL(urlToRevoke); } catch (_) {}
            }
          }
        }
        if (thumbToRevoke && typeof thumbToRevoke === 'string' && thumbToRevoke.startsWith('blob:') && thumbToRevoke !== urlToRevoke) {
          const isReferenced = activeMedias.some(m => m !== item && m.thumbUrl === thumbToRevoke) ||
                               activeLayers.some(l => l.thumbUrl === thumbToRevoke);
          if (!isReferenced) {
            if (typeof window.revokeStudioObjectUrl === 'function') {
              window.revokeStudioObjectUrl(thumbToRevoke);
            } else {
              try { URL.revokeObjectURL(thumbToRevoke); } catch (_) {}
            }
          }
        }

        // 2. Background database & frame cache cleanup
        try {
          if (window.FishDatabase) {
            await window.FishDatabase.deleteMedia(item.id);
          }
        } catch (err) {
          console.warn('[MediaPool] Error during media deletion:', err);
        } finally {
          await renderMediaGrid();
          if (typeof renderFillMediaPool === 'function') {
            renderFillMediaPool();
          }
          if (typeof window.renderEnvironmentMediaPool === 'function') {
            window.renderEnvironmentMediaPool();
          }
        }
      }

      // Helper to dynamically guarantee vendor/lamejs/lame.min.js is ready
      async function ensureLameLoaded() {
        if (window.lamejs && window.lamejs.Mp3Encoder) return window.lamejs;
        if (typeof lamejs !== 'undefined' && lamejs.Mp3Encoder) return lamejs;
        return new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'vendor/lamejs/lame.min.js';
          script.onload = () => {
            const lib = window.lamejs || (typeof lamejs !== 'undefined' ? lamejs : null);
            resolve(lib);
          };
          script.onerror = () => reject(new Error('Failed to load vendor/lamejs/lame.min.js'));
          document.head.appendChild(script);
        });
      }
      window.ensureLameLoaded = ensureLameLoaded;

      // Pure client-side MP3 Encoder (Offline, Fast, 192kbps true MP3)
      async function audioBufferToMp3(buffer, kbps = 192, onProgress = null) {
        let activeBuffer = buffer;
        const supportedRates = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000];
        if (!supportedRates.includes(activeBuffer.sampleRate)) {
          try {
            const targetRate = 44100;
            const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
            if (OfflineCtx) {
              const targetLen = Math.ceil(activeBuffer.duration * targetRate);
              const offCtx = new OfflineCtx(Math.min(2, activeBuffer.numberOfChannels), targetLen, targetRate);
              const src = offCtx.createBufferSource();
              src.buffer = activeBuffer;
              src.connect(offCtx.destination);
              src.start(0);
              activeBuffer = await offCtx.startRendering();
            }
          } catch (resampleErr) {
            console.warn('[audioBufferToMp3] Resample fallback failed:', resampleErr);
          }
        }

        const Lame = await ensureLameLoaded();
        if (!Lame || !Lame.Mp3Encoder) {
          throw new Error('Lame MP3 Encoder not available');
        }

        const numChannels = activeBuffer.numberOfChannels;
        const sampleRate = activeBuffer.sampleRate;
        const numSamples = activeBuffer.length;
        const isStereo = numChannels >= 2;
        const encoderChannels = isStereo ? 2 : 1;

        const mp3encoder = new Lame.Mp3Encoder(encoderChannels, sampleRate, kbps);

        function floatTo16BitPCM(input) {
          const output = new Int16Array(input.length);
          for (let i = 0; i < input.length; i++) {
            const s = Math.max(-1, Math.min(1, input[i]));
            output[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
          }
          return output;
        }

        const leftPCM = floatTo16BitPCM(activeBuffer.getChannelData(0));
        const rightPCM = isStereo ? floatTo16BitPCM(activeBuffer.getChannelData(1)) : null;

        const mp3Data = [];
        const sampleBlockSize = 1152;
        let lastYieldMs = performance.now();

        for (let i = 0; i < numSamples; i += sampleBlockSize) {
          const leftChunk = leftPCM.subarray(i, i + sampleBlockSize);
          let mp3buf;
          if (isStereo) {
            const rightChunk = rightPCM.subarray(i, i + sampleBlockSize);
            mp3buf = mp3encoder.encodeBuffer(leftChunk, rightChunk);
          } else {
            mp3buf = mp3encoder.encodeBuffer(leftChunk);
          }
          if (mp3buf && mp3buf.length > 0) {
            mp3Data.push(mp3buf);
          }

          const now = performance.now();
          if (now - lastYieldMs >= 16) {
            lastYieldMs = now;
            if (typeof onProgress === 'function' && numSamples > 0) {
              try { onProgress(Math.min(1, (i + sampleBlockSize) / numSamples)); } catch (_) {}
            }
            await new Promise(r => setTimeout(r, 0));
          }
        }

        const endBuf = mp3encoder.flush();
        if (endBuf && endBuf.length > 0) {
          mp3Data.push(endBuf);
        }
        if (typeof onProgress === 'function') {
          try { onProgress(1); } catch (_) {}
        }

        return new Blob(mp3Data, { type: 'audio/mp3' });
      }
      window.audioBufferToMp3 = audioBufferToMp3;

      // Helper to update live progress on any placeholder tiles or timeline clips matching itemId / layerId
      function updateAudioConvertProgressUI(targetId, pct) {
        const clampedPct = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
        if (window._activeMediaMap && window._activeMediaMap.has(targetId)) {
          const item = window._activeMediaMap.get(targetId);
          if (item) item._convertProgress = clampedPct;
        }
        const layers = (window.currentProjectState && window.currentProjectState.layers) || [];
        layers.forEach(l => {
          if (l.id === targetId || l.mediaId === targetId) {
            l._convertProgress = clampedPct;
          }
        });

        // Update Media Pool & Fill Media Pool tiles
        document.querySelectorAll(`[data-media-id="${targetId}"]`).forEach(tile => {
          const fillEl = tile.querySelector('.media-convert-progress-fill');
          const numEl = tile.querySelector('.media-convert-progress-num');
          if (fillEl) fillEl.style.width = `${clampedPct}%`;
          if (numEl) numEl.textContent = `${clampedPct}%`;
        });

        // Update Timeline Clip placeholder if present
        document.querySelectorAll(`.timeline-clip-block[data-layer-id="${targetId}"], .timeline-clip-block[data-media-id="${targetId}"]`).forEach(clip => {
          const fillEl = clip.querySelector('.clip-convert-progress-fill');
          const numEl = clip.querySelector('.clip-convert-progress-num');
          if (fillEl) fillEl.style.width = `${clampedPct}%`;
          if (numEl) numEl.textContent = `${clampedPct}%`;
        });
      }
      window.updateAudioConvertProgressUI = updateAudioConvertProgressUI;

      // Universal Cross-Browser Video Audio Extractor (Direct Decode -> Safari Recast -> MediaRecorder Fast Capture)
      async function decodeAudioFromBlob(blob, onProgress = null) {
        if (!blob) return null;
        if (typeof onProgress === 'function') {
          try { onProgress(0.08); } catch (_) {}
        }
        const arrayBuffer = await blob.arrayBuffer();
        if (typeof onProgress === 'function') {
          try { onProgress(0.18); } catch (_) {}
        }
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) throw new Error('Web Audio API not supported');

        // Start a gentle indeterminate ticker while native decodeAudioData runs
        let decodeTicker = null;
        let fakeDecodeFrac = 0.20;
        if (typeof onProgress === 'function') {
          decodeTicker = setInterval(() => {
            fakeDecodeFrac = Math.min(0.88, fakeDecodeFrac + (0.90 - fakeDecodeFrac) * 0.14);
            try { onProgress(fakeDecodeFrac); } catch (_) {}
          }, 60);
        }

        try {
          // Attempt 1: Direct decodeAudioData without redundant full-file arrayBuffer.slice(0) copy
          try {
            const ctx1 = new AudioCtx();
            try {
              const buf = await ctx1.decodeAudioData(arrayBuffer);
              if (buf && buf.numberOfChannels > 0) {
                if (typeof onProgress === 'function') try { onProgress(1); } catch (_) {}
                return buf;
              }
            } finally {
              try { ctx1.close(); } catch (_) {}
            }
          } catch (_) {}

          // Attempt 2: Safari audio/mp4 container recast (re-reads from source Blob only on fallback)
          try {
            const safariBuf = (arrayBuffer && arrayBuffer.byteLength > 0) ? arrayBuffer : await blob.arrayBuffer();
            const audioMimeBlob = new Blob([safariBuf], { type: 'audio/mp4' });
            const ctx2 = new AudioCtx();
            try {
              const buf = await ctx2.decodeAudioData(await audioMimeBlob.arrayBuffer());
              if (buf && buf.numberOfChannels > 0) {
                if (typeof onProgress === 'function') try { onProgress(1); } catch (_) {}
                return buf;
              }
            } finally {
              try { ctx2.close(); } catch (_) {}
            }
          } catch (_) {}
        } finally {
          if (decodeTicker) {
            clearInterval(decodeTicker);
            decodeTicker = null;
          }
        }

        return null;
      }
      window.decodeAudioFromBlob = decodeAudioFromBlob;

      // Convert Video Media Item to Audio in Media Pool (True MP3) with empty progress bar slot
      async function convertVideoMediaToAudio(mediaItem) {
        if (!mediaItem || mediaItem.type !== 'video' || !mediaItem.dataUrl) return;
        const projectId = currentProjectState.id || (new URLSearchParams(window.location.search).get('id')) || 'default_project';

        const cleanBaseName = (mediaItem.name || 'Video').replace(/\.[^/.]+$/, '');
        const audioItemName = cleanBaseName + ' (Audio).mp3';
        const placeholderId = 'med_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);

        // Create optimistic placeholder item in Media Pool immediately
        const audioMediaItem = {
          id: placeholderId,
          projectId: projectId,
          name: audioItemName,
          type: 'audio',
          mimeType: 'audio/mp3',
          size: 0,
          dataUrl: '',
          blob: null,
          thumbUrl: '',
          duration: mediaItem.duration || 5,
          _convertingAudio: true,
          _convertProgress: 0,
          createdAt: new Date().toISOString()
        };

        window._activeMediaMap = window._activeMediaMap || new Map();
        window._activeMediaMap.set(placeholderId, audioMediaItem);
        await renderMediaGrid(true);
        if (typeof renderFillMediaPool === 'function') {
          renderFillMediaPool();
        }
        await new Promise(r => requestAnimationFrame(r));

        try {
          updateAudioConvertProgressUI(placeholderId, 4);
          const blob = (mediaItem.blob instanceof Blob)
            ? mediaItem.blob
            : await (await fetch(mediaItem.dataUrl)).blob();
          updateAudioConvertProgressUI(placeholderId, 10);

          const decodedBuffer = await decodeAudioFromBlob(blob, (decFrac) => {
            updateAudioConvertProgressUI(placeholderId, 10 + Math.round(decFrac * 35));
          });

          if (!decodedBuffer || decodedBuffer.numberOfChannels === 0) {
            window._activeMediaMap.delete(placeholderId);
            await renderMediaGrid();
            if (typeof renderFillMediaPool === 'function') renderFillMediaPool();
            const noTrackMsg = 'Gagal konversi ke MP3: video tidak memiliki track audio atau format tidak didukung.';
            if (typeof window.showEditorToast === 'function') {
              window.showEditorToast(noTrackMsg, 3500, 'error');
            } else if (typeof showEffectsRackToast === 'function') {
              showEffectsRackToast(noTrackMsg);
            }
            return;
          }

          updateAudioConvertProgressUI(placeholderId, 45);
          const mp3Blob = await audioBufferToMp3(decodedBuffer, 192, (encFrac) => {
            updateAudioConvertProgressUI(placeholderId, 45 + Math.round(encFrac * 50));
          });

          updateAudioConvertProgressUI(placeholderId, 96);
          const mp3DataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(mp3Blob);
          });

          updateAudioConvertProgressUI(placeholderId, 100);
          await new Promise(r => requestAnimationFrame(r));

          const audioDur = decodedBuffer.duration || mediaItem.duration || 5;
          audioMediaItem.size = mp3Blob.size || mp3DataUrl.length;
          audioMediaItem.dataUrl = mp3DataUrl;
          audioMediaItem.blob = mp3Blob;
          audioMediaItem.duration = audioDur;
          delete audioMediaItem._convertingAudio;
          delete audioMediaItem._convertProgress;

          if (window.FishDatabase) {
            await window.FishDatabase.saveMedia(audioMediaItem);
          }
          await renderMediaGrid();
          if (typeof renderFillMediaPool === 'function') {
            renderFillMediaPool();
          }
          if (typeof window.renderEnvironmentMediaPool === 'function') {
            window.renderEnvironmentMediaPool();
          }

          if (typeof showEffectsRackToast === 'function') {
            showEffectsRackToast('Audio converted to MP3');
          }
        } catch (err) {
          console.error('[MediaPool] Failed to convert video to audio:', err);
          if (window._activeMediaMap) window._activeMediaMap.delete(placeholderId);
          await renderMediaGrid();
          if (typeof renderFillMediaPool === 'function') renderFillMediaPool();
          const failMsg = 'Gagal konversi ke MP3: video tidak memiliki track audio atau format tidak didukung.';
          if (typeof window.showEditorToast === 'function') {
            window.showEditorToast(failMsg, 3500, 'error');
          } else if (typeof showEffectsRackToast === 'function') {
            showEffectsRackToast(failMsg);
          }
        }
      }

      // Replace media item helper — picks a new file, updates all referencing layers (keeping transforms/effects), and disposes the old asset
      function replaceMediaItem(oldItem) {
        if (!oldItem || !oldItem.id) return;
        const input = document.createElement('input');
        input.type = 'file';
        if (oldItem.type === '3d_model') {
          input.accept = '.obj,.mtl,.fbx,.glb,.zip,image/*';
          input.multiple = true;
        } else if (oldItem.type === 'video') {
          input.accept = 'video/*';
        } else if (oldItem.type === 'audio') {
          input.accept = 'audio/*';
        } else {
          input.accept = 'image/*';
        }

        input.addEventListener('change', async () => {
          const files = input.files;
          if (!files || files.length === 0) return;

          if (oldItem.type === '3d_model') {
            if (typeof window.replace3DModelMediaItem === 'function') {
              await window.replace3DModelMediaItem(oldItem, files);
            }
            return;
          }

          const file = files[0];
          if (!file) return;
          const ps = window.currentProjectState;
          const projectId = oldItem.projectId || (ps ? ps.id : '');
          const oldId = oldItem.id;
          const oldName = oldItem.name || '';
          const oldDataUrl = oldItem.dataUrl;
          const oldThumbUrl = oldItem.thumbUrl;

          try {
            const ext = (file.name.split('.').pop() || '').toLowerCase();
            const mime = (file.type || '').toLowerCase();
            const isVid = mime.startsWith('video/') || ['mp4', 'mov', 'webm', 'mkv'].includes(ext);
            const isAud = mime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'].includes(ext);
            const newType = isVid ? 'video' : (isAud ? 'audio' : 'image');

            const newId = 'med_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
            const objUrl = (typeof window.trackStudioObjectUrl === 'function')
              ? window.trackStudioObjectUrl(URL.createObjectURL(file))
              : URL.createObjectURL(file);

            let newW = 0, newH = 0, newDur = 0, newThumbUrl = '';
            if (newType === 'image') {
              newThumbUrl = objUrl;
              await new Promise((resolve) => {
                const img = new Image();
                img.onload = () => { newW = img.naturalWidth || 0; newH = img.naturalHeight || 0; resolve(); };
                img.onerror = () => resolve();
                img.src = objUrl;
              });
            } else if (newType === 'video') {
              if (typeof inspectVideoMetadata === 'function') {
                try {
                  const meta = await inspectVideoMetadata(file, objUrl);
                  if (meta) {
                    newW = meta.width || 0;
                    newH = meta.height || 0;
                    newDur = meta.duration || 0;
                    newThumbUrl = meta.thumbUrl || '';
                  }
                } catch (_) {}
              } else {
                await new Promise((resolve) => {
                  const v = document.createElement('video');
                  v.muted = true;
                  v.preload = 'metadata';
                  v.src = objUrl;
                  v.onloadedmetadata = () => {
                    newW = v.videoWidth || 0;
                    newH = v.videoHeight || 0;
                    newDur = isFinite(v.duration) ? v.duration : 0;
                    resolve();
                  };
                  v.onerror = () => resolve();
                  setTimeout(resolve, 1500);
                });
              }
            } else if (newType === 'audio') {
              await new Promise((resolve) => {
                const a = new Audio();
                a.preload = 'metadata';
                a.src = objUrl;
                a.onloadedmetadata = () => { newDur = isFinite(a.duration) ? a.duration : 0; resolve(); };
                a.onerror = () => resolve();
                setTimeout(resolve, 1500);
              });
            }

            const newMediaItem = {
              id: newId,
              projectId: projectId,
              name: file.name,
              type: newType,
              mimeType: file.type || '',
              size: file.size || 0,
              blob: file,
              dataUrl: objUrl,
              thumbUrl: newThumbUrl,
              width: newW || undefined,
              height: newH || undefined,
              duration: newDur || undefined,
              createdAt: Date.now()
            };

            window._activeMediaMap = window._activeMediaMap || new Map();
            window._activeMediaMap.set(newId, newMediaItem);

            if (window.UndoRedoManager && typeof window.UndoRedoManager.pushState === 'function') {
              window.UndoRedoManager.pushState('Replace Media');
            }

            // Recursively update all layers (root + nested precomps) referencing oldId
            let replacedCount = 0;
            const walkAndSwap = (layersArr) => {
              if (!Array.isArray(layersArr)) return;
              for (let i = 0; i < layersArr.length; i++) {
                const l = layersArr[i];
                if (!l) continue;
                let touched = false;
                if (l.mediaId === oldId || (oldDataUrl && l.dataUrl === oldDataUrl)) {
                  if (typeof window.releaseLayerMediaElement === 'function') {
                    window.releaseLayerMediaElement(l);
                  }
                  if (window.layerMediaCache) {
                    window.layerMediaCache.delete(l.id);
                    window.layerMediaCache.delete(oldId);
                  }
                  l.mediaId = newId;
                  l.type = newType;
                  l.dataUrl = objUrl;
                  l.thumbUrl = newThumbUrl;
                  if (!l.name || l.name === oldName) l.name = file.name;
                  if (newW > 0 && newH > 0) {
                    l.mediaWidth = newW;
                    l.mediaHeight = newH;
                  }
                  if (newDur > 0) {
                    l.mediaDuration = newDur;
                  }
                  touched = true;
                }
                if (l.fillMediaId === oldId) {
                  l.fillMediaId = newId;
                  l.fillMediaName = file.name;
                  l.fillMediaUrl = newThumbUrl || objUrl;
                  l._fillMediaImg = null;
                  l._fillDirty = true;
                  if (l._mediaFitCanvas) l._mediaFitCanvas._lastFitKey = null;
                  touched = true;
                }
                if (touched) {
                  replacedCount++;
                  if (typeof window.invalidateEffectivePropsCache === 'function') {
                    window.invalidateEffectivePropsCache(l.id);
                  }
                  if (typeof window.invalidatePreviewCacheForLayer === 'function') {
                    window.invalidatePreviewCacheForLayer(l);
                  }
                }
                if (Array.isArray(l.layers)) walkAndSwap(l.layers);
              }
            };
            if (ps && Array.isArray(ps.layers)) {
              walkAndSwap(ps.layers);
            }

            // Dispose & purge old media item
            if (window.VideoStreamManager && typeof window.VideoStreamManager.releaseMedia === 'function') {
              try { window.VideoStreamManager.releaseMedia(oldId); } catch (_) {}
            }
            if (window.layerMediaCache) window.layerMediaCache.delete(oldId);
            window._activeMediaMap.delete(oldId);
            if (window.selectedMediaId === oldId) window.selectedMediaId = newId;
            document.querySelectorAll(`.media-item-tile[data-media-id="${oldId}"]`).forEach(t => t.remove());

            if (oldDataUrl && typeof oldDataUrl === 'string' && oldDataUrl.startsWith('blob:')) {
              if (typeof window.revokeStudioObjectUrl === 'function') window.revokeStudioObjectUrl(oldDataUrl);
              else { try { URL.revokeObjectURL(oldDataUrl); } catch (_) {} }
            }
            if (oldThumbUrl && typeof oldThumbUrl === 'string' && oldThumbUrl.startsWith('blob:') && oldThumbUrl !== oldDataUrl) {
              if (typeof window.revokeStudioObjectUrl === 'function') window.revokeStudioObjectUrl(oldThumbUrl);
              else { try { URL.revokeObjectURL(oldThumbUrl); } catch (_) {} }
            }

            if (window.FishDatabase) {
              try { await window.FishDatabase.deleteMedia(oldId); } catch (_) {}
              try { await window.FishDatabase.saveMedia(newMediaItem); } catch (_) {}
            }

            if (window.FishAudioEngine && typeof window.FishAudioEngine.invalidateLayerCache === 'function') {
              window.FishAudioEngine.invalidateLayerCache();
            }
            if (typeof window.invalidateEffectivePropsCache === 'function') {
              window.invalidateEffectivePropsCache();
            }
            if (window.PreviewCacheManager && typeof window.PreviewCacheManager.invalidateAll === 'function') {
              window.PreviewCacheManager.invalidateAll();
            }
            await renderMediaGrid();
            if (typeof renderFillMediaPool === 'function') renderFillMediaPool();
            if (typeof window.renderEnvironmentMediaPool === 'function') window.renderEnvironmentMediaPool();
            if (typeof renderTimelineLayers === 'function') renderTimelineLayers();
            if (typeof redrawComposition === 'function') redrawComposition('replaceMediaItem');
            if (typeof saveCurrentProjectLayers === 'function') saveCurrentProjectLayers();

            if (typeof window.showEditorToast === 'function') {
              const suffix = replacedCount > 0 ? ` (${replacedCount} layer diperbarui)` : '';
              window.showEditorToast(`Media replaced: ${file.name}${suffix}`, 2600, 'success');
            }
          } catch (err) {
            console.error('[MediaPool] Replace media failed:', err);
            if (typeof window.showEditorToast === 'function') {
              window.showEditorToast(`Gagal replace media: ${(err && err.message) || err}`, 3000, 'error');
            }
          }
        }, { once: true });

        input.click();
      }
      window.replaceMediaItem = replaceMediaItem;

      // Bind actions on #popover-media-item-menu once
      const popoverMediaMenu = document.getElementById('popover-media-item-menu');
      if (popoverMediaMenu && !popoverMediaMenu._eventsBound) {
        popoverMediaMenu._eventsBound = true;
        const btnReplace = popoverMediaMenu.querySelector('#btn-media-replace');
        const btnDelete = popoverMediaMenu.querySelector('#btn-media-delete');
        const btnConvertAudio = popoverMediaMenu.querySelector('#btn-media-convert-audio');
        const btnReplace3D = popoverMediaMenu.querySelector('#btn-media-replace-3d');

        if (btnReplace) {
          btnReplace.addEventListener('click', (e) => {
            e.stopPropagation();
            const item = window._activeMediaPoolItem;
            if (window.Popover) window.Popover.close(false);
            if (item) replaceMediaItem(item);
          });
        }

        if (btnReplace3D) {
          btnReplace3D.addEventListener('click', (e) => {
            e.stopPropagation();
            const item = window._activeMediaPoolItem;
            if (window.Popover) window.Popover.close(false);
            if (item && item.type === '3d_model' && typeof window.addOrReplace3DModelFromMedia === 'function') {
              window.addOrReplace3DModelFromMedia(item, true);
            }
          });
        }

        if (btnDelete) {
          btnDelete.addEventListener('click', (e) => {
            e.stopPropagation();
            const item = window._activeMediaPoolItem;
            if (window.Popover) window.Popover.close(false);
            if (item) deleteMediaItem(item);
          });
        }

        if (btnConvertAudio) {
          btnConvertAudio.addEventListener('click', (e) => {
            e.stopPropagation();
            const item = window._activeMediaPoolItem;
            if (window.Popover) window.Popover.close(false);
            if (item && item.type === 'video') convertVideoMediaToAudio(item);
          });
        }
      }

      window.deleteMediaItem = deleteMediaItem;
      window.convertVideoMediaToAudio = convertVideoMediaToAudio;
      window.renderMediaGrid = renderMediaGrid;

      // 1. Render all stored media for current project
      async function renderMediaGrid(useMemoryFastPath = false) {
        const projectId = currentProjectState.id;
        if (!projectId || !window.FishDatabase) return;

        window._activeMediaMap = window._activeMediaMap || new Map();
        let mediaItems = [];
        if (useMemoryFastPath && window._activeMediaMap.size > 0) {
          window._activeMediaMap.forEach(item => {
            if (item && (!item.projectId || item.projectId === projectId)) {
              mediaItems.push(item);
            }
          });
        } else {
          try {
            mediaItems = await window.FishDatabase.getProjectMedia(projectId);
          } catch (e) {
            mediaItems = [];
          }
        }
        // Hydrate or merge in-memory session media items so live dataUrls are never lost
        mediaItems.forEach(item => {
          if (!item.dataUrl && item.buffer) {
            try {
              item.blob = new Blob([item.buffer], { type: item.mimeType || '' });
              item.dataUrl = trackStudioObjectUrl(URL.createObjectURL(item.blob));
            } catch (_) {}
          } else if (!item.dataUrl && item.blob) {
            try {
              item.dataUrl = trackStudioObjectUrl(URL.createObjectURL(item.blob));
            } catch (_) {}
          }
          if ((!item.dataUrl || item.dataUrl.startsWith('blob:')) && window._activeMediaMap.has(item.id)) {
            const cached = window._activeMediaMap.get(item.id);
            if (cached && cached.dataUrl) item.dataUrl = cached.dataUrl;
          }
          if ((item.dataUrl || item.type === '3d_model') && !window._activeMediaMap.has(item.id)) {
            window._activeMediaMap.set(item.id, item);
          }
        });
        window._activeMediaMap.forEach(item => {
          if (item && (!item.projectId || item.projectId === projectId) && !mediaItems.some(m => m.id === item.id)) {
            mediaItems.push(item);
          }
        });

        // Calculate counts for each media category
        const counts = {
          all: mediaItems.length,
          video: 0,
          image: 0,
          audio: 0,
          model3d: 0,
          precomp: 0
        };
        mediaItems.forEach(item => {
          if (item.type === 'video') counts.video++;
          else if (item.type === 'image') counts.image++;
          else if (item.type === 'audio') counts.audio++;
          else if (item.type === '3d_model') counts.model3d++;
          else if (item.type === 'precomp') counts.precomp++;
        });

        // Update count badges across mobile and desktop
        document.querySelectorAll('#media-count-all').forEach(el => el.textContent = String(counts.all));
        document.querySelectorAll('#media-count-video').forEach(el => el.textContent = String(counts.video));
        document.querySelectorAll('#media-count-image').forEach(el => el.textContent = String(counts.image));
        document.querySelectorAll('#media-count-audio').forEach(el => el.textContent = String(counts.audio));
        document.querySelectorAll('#media-count-3d').forEach(el => el.textContent = String(counts.model3d));
        document.querySelectorAll('#media-count-precomp').forEach(el => el.textContent = String(counts.precomp));

        // Show/hide precomp pill if there are precomps
        document.querySelectorAll('#media-filter-pill-precomp').forEach(el => {
          el.style.display = counts.precomp > 0 ? 'inline-flex' : 'none';
        });

        // Fallback filter if precomp selected but none exist
        if (_currentMediaFilter === 'precomp' && counts.precomp === 0) {
          _currentMediaFilter = 'all';
          syncMediaFilterPillsUI();
        }

        // Filter items by category and search query
        const query = (_mediaSearchQuery || '').trim().toLowerCase();
        const filteredItems = mediaItems.filter(item => {
          if (_currentMediaFilter !== 'all') {
            if (_currentMediaFilter === 'video' && item.type !== 'video') return false;
            if (_currentMediaFilter === 'image' && item.type !== 'image') return false;
            if (_currentMediaFilter === 'audio' && item.type !== 'audio') return false;
            if (_currentMediaFilter === '3d_model' && item.type !== '3d_model') return false;
            if (_currentMediaFilter === 'precomp' && item.type !== 'precomp') return false;
          }
          if (query) {
            const name = (item.name || '').toLowerCase();
            if (!name.includes(query)) return false;
          }
          return true;
        });

        // Update contextual empty state
        const emptyEls = document.querySelectorAll('#media-pool-empty');
        if (emptyEls.length > 0) {
          if (filteredItems.length === 0) {
            let emptyIconClass = 'fticon-media-category';
            let emptyTitle = 'No media yet';
            let emptyDesc = 'Click the + button or drag files here to add media.';

            if (query) {
              emptyIconClass = 'fticon-search';
              emptyTitle = 'No media found';
              emptyDesc = `No media matches "${_mediaSearchQuery.trim()}".`;
            } else if (_currentMediaFilter === 'video') {
              emptyIconClass = 'fticon-track-video';
              emptyTitle = 'No videos yet';
              emptyDesc = 'Import video files (MP4) to see them here.';
            } else if (_currentMediaFilter === 'image') {
              emptyIconClass = 'fticon-media-fill';
              emptyTitle = 'No photos or images yet';
              emptyDesc = 'Import image files (PNG, JPG) to see them here.';
            } else if (_currentMediaFilter === 'audio') {
              emptyIconClass = 'fticon-track-audio';
              emptyTitle = 'No audio yet';
              emptyDesc = 'Import audio files (MP3) to see them here.';
            } else if (_currentMediaFilter === '3d_model') {
              emptyIconClass = 'fticon-media-category';
              emptyTitle = 'No 3D models yet';
              emptyDesc = 'Click + or drag .obj, .fbx, .glb, or .zip files here to add 3D models.';
            } else if (_currentMediaFilter === 'precomp') {
              emptyIconClass = 'fticon-edit-group-enter-precompose';
              emptyTitle = 'No precompositions yet';
              emptyDesc = 'Create a precomposition from the timeline to see it here.';
            }

            emptyEls.forEach(emptyEl => {
              emptyEl.style.display = 'flex';
              const iconEl = emptyEl.querySelector('.media-empty-icon');
              if (iconEl) {
                iconEl.className = `fticon ${emptyIconClass} media-empty-icon`;
              }
              const titleEl = emptyEl.querySelector('#media-empty-title') || emptyEl.querySelector('.media-empty-title');
              if (titleEl) titleEl.textContent = emptyTitle;
              const descEl = emptyEl.querySelector('#media-empty-desc') || emptyEl.querySelector('.media-empty-desc');
              if (descEl) descEl.textContent = emptyDesc;
            });
          } else {
            emptyEls.forEach(emptyEl => {
              emptyEl.style.display = 'none';
            });
          }
        }

        // Remove existing media item tiles
        gridEl.querySelectorAll('.media-item-tile').forEach(el => el.remove());

        // Render each media item tile before importBtn
        filteredItems.forEach(item => {
          const tile = document.createElement('div');
          tile.className = 'media-item-tile';
          tile.dataset.mediaId = item.id;
          tile.title = item.name;

          if (item._convertingAudio) {
            tile.classList.add('is-converting-audio');
            const pct = Math.max(0, Math.min(100, Math.round(Number(item._convertProgress) || 0)));
            tile.innerHTML = `
              <div class="media-convert-progress-fill" style="width: ${pct}%;"></div>
              <span class="media-convert-progress-num">${pct}%</span>
            `;
            gridEl.insertBefore(tile, importBtn);
            return;
          }

          if (window.selectedMediaId && window.selectedMediaId === item.id) {
            tile.classList.add('is-selected');
          }

          const durStr = (item.type !== 'image' && item.duration > 0) ? formatMediaDuration(item.duration) : '';
          const durHtml = durStr ? `<span class="media-item-duration">${durStr}</span>` : '';

          let previewHtml = '';
          if (item.type === 'image') {
            previewHtml = `<img class="media-item-thumb" src="${item.dataUrl}" alt="${item.name}"><span class="media-item-type-badge">IMG</span>`;
          } else if (item.type === 'video') {
            const thumbSrc = item.thumbUrl || '';
            if (thumbSrc) {
              previewHtml = `<img class="media-item-thumb" src="${thumbSrc}" alt="${item.name}"><span class="media-item-type-badge">VID</span>`;
            } else {
              previewHtml = `
                <div class="media-item-fallback media-item-vid-placeholder">
                  <i class='fticon fticon-icon-20' aria-hidden='true'></i>
                </div>
                <span class="media-item-type-badge">VID</span>
              `;
              // Lazily generate missing thumbnail and persist (skip if handleFiles Phase 3 is already ingesting)
              if (item.dataUrl && !item._ingesting) {
                captureVideoThumbnail(null, item.dataUrl).then(thumb => {
                  if (thumb) {
                    item.thumbUrl = thumb;
                    if (window.lastCapturedVideoDims && window.lastCapturedVideoDims.width > 0) {
                      item.width = window.lastCapturedVideoDims.width;
                      item.height = window.lastCapturedVideoDims.height;
                    }
                    if (window.FishDatabase && !item._ingesting) window.FishDatabase.saveMedia(item);
                    const placeholder = tile.querySelector('.media-item-vid-placeholder');
                    if (placeholder) {
                      const img = document.createElement('img');
                      img.className = 'media-item-thumb';
                      img.src = thumb;
                      img.alt = item.name;
                      placeholder.replaceWith(img);
                    }
                  }
                });
              }
            }
          } else if (item.type === 'audio') {
            tile.classList.add('is-audio');
            const safeName = (item.name || 'Audio').replace(/"/g, '&quot;');
            previewHtml = `
              <div class="media-item-audio-card">
                <div class="media-audio-icon-wrap">
                  <i class='fticon fticon-track-audio' aria-hidden='true'></i>
                </div>
                <div class="media-audio-title" title="${safeName}">${safeName}</div>
              </div>
              <span class="media-item-type-badge">AUD</span>
            `;
          } else if (item.type === '3d_model') {
            const safe3DName = (item.name || '3D Model').replace(/"/g, '&quot;');
            if (item.thumbUrl) {
              previewHtml = `<img class="media-item-thumb is-3d-thumb" src="${item.thumbUrl}" alt="${safe3DName}"><span class="media-item-type-badge">3D</span>`;
            } else {
              previewHtml = `
                <div class="media-item-fallback">
                  <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><path d="M12 2L3 7v10l9 5 9-5V7l-9-5zm0 2.18L18.56 7.8 12 11.45 5.44 7.8 12 4.18zM5 9.65l6 3.33v6.84l-6-3.33V9.65zm8 10.17v-6.84l6-3.33v6.84l-6 3.33z"/></svg>
                </div>
                <span class="media-item-type-badge">3D</span>
              `;
            }
          } else if (item.type === 'precomp') {
            previewHtml = `
              <div class="media-item-fallback media-item-precomp-placeholder">
                <i class='fticon fticon-icon-29' aria-hidden='true'></i>
              </div>
              <span class="media-item-type-badge">COMP</span>
            `;
          } else {
            previewHtml = `
              <div class="media-item-fallback">
                <i class='fticon fticon-icon-18' aria-hidden='true'></i>
              </div>
              <span class="media-item-type-badge">AUD</span>
            `;
          }

          tile.innerHTML = `
            ${previewHtml}
            ${durHtml}
            <button type="button" class="media-item-delete-btn" title="Delete Media" aria-label="Delete Media">
              <i class='fticon fticon-delete-media' aria-hidden='true'></i>
            </button>
          `;

          let longPressTimer = null;
          let startX = 0;
          let startY = 0;

          const openMediaItemPopover = (anchor) => {
            if (!window.Popover) return;
            window._activeMediaPoolItem = item;
            window._activeMediaPoolTile = tile;

            const popoverEl = document.getElementById('popover-media-item-menu');
            if (popoverEl) {
              const btnConvert = popoverEl.querySelector('#btn-media-convert-audio');
              const divider = popoverEl.querySelector('#divider-media-convert-audio');
              if (btnConvert && divider) {
                const isVid = (item.type === 'video');
                btnConvert.style.display = isVid ? 'flex' : 'none';
                divider.style.display = isVid ? 'block' : 'none';
              }
              const btnRep3D = popoverEl.querySelector('#btn-media-replace-3d');
              const divRep3D = popoverEl.querySelector('#divider-media-replace-3d');
              if (btnRep3D && divRep3D) {
                const ps = window.currentProjectState;
                const selL = (ps && Array.isArray(ps.layers) && window.selectedLayerId)
                  ? ps.layers.find(l => l && l.id === window.selectedLayerId)
                  : null;
                const canReplace3D = Boolean(item.type === '3d_model' && selL && selL.shapeType === '3d_model' && selL.modelMediaId !== item.id);
                btnRep3D.classList.toggle('is-hidden-item', !canReplace3D);
                divRep3D.classList.toggle('is-hidden-item', !canReplace3D);
              }
            }
            window.Popover.open(anchor, 'popover-media-item-menu');
          };

          // 1. Desktop: Right-Click (contextmenu)
          tile.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const mouseAnchor = {
              isVirtual: true,
              isContextMenu: true,
              getBoundingClientRect: () => ({
                left: e.clientX,
                top: e.clientY,
                right: e.clientX,
                bottom: e.clientY,
                width: 0,
                height: 0
              }),
              dataset: {}
            };
            openMediaItemPopover(mouseAnchor);
          });

          // 2. Mobile & Touch: Long-Press (500ms)
          // Touch holds must not start a native HTML5 drag: draggable tiles
          // fire pointercancel on touch-hold, which would kill the timer and
          // the popover would never appear. Re-enabled on release.
          tile.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return; // Primary button only (touch/stylus always pass)
            startX = e.clientX;
            startY = e.clientY;

            if (e.pointerType === 'touch' && 'draggable' in tile) tile.draggable = false;
            if (longPressTimer) clearTimeout(longPressTimer);
            longPressTimer = setTimeout(() => {
              tile._suppressClick = true;
              longPressTimer = null;
              if (typeof navigator !== 'undefined' && navigator.vibrate) {
                try { navigator.vibrate(40); } catch (_) {}
              }
              openMediaItemPopover(tile);
            }, 500);
          });

          tile.addEventListener('pointermove', (e) => {
            if (!longPressTimer) return;
            if (Math.hypot(e.clientX - startX, e.clientY - startY) > 10) {
              clearTimeout(longPressTimer);
              longPressTimer = null;
            }
          });

          const cancelLongPress = () => {
            if (longPressTimer) {
              clearTimeout(longPressTimer);
              longPressTimer = null;
            }
            if ('draggable' in tile) tile.draggable = true;
          };
          tile.addEventListener('pointerup', cancelLongPress);
          tile.addEventListener('pointercancel', cancelLongPress);

          // 2b. Drag and drop from project asset tile to timeline or canvas
          tile.draggable = true;
          tile.addEventListener('dragstart', (e) => {
            cancelLongPress();
            window._draggedProjectAsset = { type: 'media', item: item };
            tile.classList.add('is-dragging');
            if (e.dataTransfer) {
              e.dataTransfer.effectAllowed = 'copy';
              try {
                e.dataTransfer.setData('application/json', JSON.stringify({
                  source: 'fishtools-project-asset',
                  assetType: 'media',
                  id: item.id
                }));
                e.dataTransfer.setData('text/plain', item.name || 'Media Asset');
              } catch (_) {}
            }
          });
          tile.addEventListener('dragend', () => {
            window._draggedProjectAsset = null;
            tile.classList.remove('is-dragging');
            if (typeof window.hideTimelineDropIndicator === 'function') {
              window.hideTimelineDropIndicator();
            }
            const previewEl = document.getElementById('editor-preview-container');
            if (previewEl) previewEl.classList.remove('is-asset-dragover');
          });

          // 3. Click tile to import/add a new layer instance of this media onto timeline
          tile.addEventListener('click', (e) => {
            if (e.target.closest('.media-item-delete-btn')) return;
            if (tile._suppressClick) {
              tile._suppressClick = false;
              return;
            }
            window.selectedMediaId = item.id;
            gridEl.querySelectorAll('.media-item-tile').forEach(t => t.classList.remove('is-selected'));
            tile.classList.add('is-selected');
            if (item.type === '3d_model') {
              if (typeof window.addOrReplace3DModelFromMedia === 'function') {
                window.addOrReplace3DModelFromMedia(item, false);
              }
              return;
            }
            setActivePreviewMedia(item);
            if (typeof window.addOrSelectMediaLayer === 'function') {
              window.addOrSelectMediaLayer(item);
            }
          });

          // Delete media item on clicking delete button - purges media and ALL its layers from timeline (Desktop mouse only)
          const delBtn = tile.querySelector('.media-item-delete-btn');
          if (delBtn) {
            delBtn.addEventListener('pointerdown', (e) => {
              e.stopPropagation();
            });
            delBtn.addEventListener('click', async (e) => {
              e.stopPropagation();
              e.preventDefault();
              // Prevent accidental touch trigger or non-hover click
              if (e.pointerType === 'touch' || (window.matchMedia && window.matchMedia('(hover: none)').matches)) {
                return;
              }
              await deleteMediaItem(item);
            });
          }

          gridEl.insertBefore(tile, importBtn);
        });
      }

      window.refreshProjectMediaGrid = renderMediaGrid;
      window.renderProjectMediaGrid = renderMediaGrid;
      window.renderMediaGrid = renderMediaGrid;

      if (mediaPoolInitialized) {
        renderMediaGrid();
        return;
      }
      mediaPoolInitialized = true;

      // 1b. Media Pool Toolbar Filter Pills (Delegated for mobile & desktop)
      document.addEventListener('click', (e) => {
        const pill = e.target.closest('.media-filter-pill');
        if (!pill) return;
        const filter = pill.dataset.mediaFilter;
        if (!filter || filter === _currentMediaFilter) return;
        _currentMediaFilter = filter;
        syncMediaFilterPillsUI();
        renderMediaGrid();
      });

      // 1c. Media Pool Search Input (Delegated & synced across panels)
      document.addEventListener('input', (e) => {
        const searchInput = e.target.closest('.media-search-input');
        if (!searchInput) return;
        _mediaSearchQuery = searchInput.value || '';
        document.querySelectorAll('.media-search-input').forEach(inp => {
          if (inp !== searchInput && inp.value !== _mediaSearchQuery) {
            inp.value = _mediaSearchQuery;
          }
        });
        document.querySelectorAll('.media-search-clear-btn').forEach(btn => {
          btn.style.display = _mediaSearchQuery.trim() ? 'flex' : 'none';
        });
        renderMediaGrid();
      });

      // 1d. Clear Media Pool Search Button
      document.addEventListener('click', (e) => {
        const clearBtn = e.target.closest('.media-search-clear-btn');
        if (!clearBtn) return;
        e.preventDefault();
        e.stopPropagation();
        _mediaSearchQuery = '';
        document.querySelectorAll('.media-search-input').forEach(inp => {
          inp.value = '';
          try { inp.focus(); } catch (_) {}
        });
        document.querySelectorAll('.media-search-clear-btn').forEach(btn => {
          btn.style.display = 'none';
        });
        renderMediaGrid();
      });

      // 1e. Escape key in search input clears query
      document.addEventListener('keydown', (e) => {
        const searchInput = e.target.closest('.media-search-input');
        if (!searchInput) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          _mediaSearchQuery = '';
          document.querySelectorAll('.media-search-input').forEach(inp => {
            inp.value = '';
          });
          document.querySelectorAll('.media-search-clear-btn').forEach(btn => {
            btn.style.display = 'none';
          });
          renderMediaGrid();
        }
      });

      // 2. Click & Keyboard accessibility on import box
      importBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        fileInput.click();
      });

      fileInput.addEventListener('click', (e) => {
        e.stopPropagation();
      });

      importBtn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          fileInput.click();
        }
      });

      // 3. File ingestion logic (Strictly MP4, MP3, PNG, JPG/JPEG with Instant Optimistic Rendering)
      async function handleFiles(files, autoAddToTimeline = false) {
        if (!files || files.length === 0) return [];
        const addedItems = [];
        let projectId = currentProjectState.id;
        if (!projectId && window.FishDatabase) {
          try {
            const created = await window.FishDatabase.createProject({
              name: currentProjectState.name || 'New_Project',
              aspectRatio: currentProjectState.aspectRatio || '16:9',
              resolution: currentProjectState.resolution || '1080p',
              fps: currentProjectState.fps || 60,
              bgColor: currentProjectState.bgColor || 'transparent'
            });
            if (created && created.id) {
              currentProjectState.id = created.id;
              projectId = created.id;
            }
          } catch (_) {}
        }
        if (!projectId) {
          projectId = 'prj_' + Date.now();
          currentProjectState.id = projectId;
        }

        const defaultDur = currentProjectState.defaultDuration || 5;
        const validFilePairs = [];

        // Phase 1: Instant synchronous registration (< 1ms per file)
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          if (file && file.name && file.name.toLowerCase().endsWith('.ofts')) {
            if (window.FishDatabase && typeof window.FishDatabase.importOFTSPackage === 'function') {
              try {
                const imported = await window.FishDatabase.importOFTSPackage(file);
                if (imported && imported.id) {
                  const isDesktop = window.location.pathname.includes('desktop.html') || window.location.pathname.includes('/desktop');
                  const target = isDesktop ? 'desktop.html' : 'editor.html';
                  window.location.href = `${target}?id=${encodeURIComponent(imported.id)}&template=1`;
                  return [];
                }
              } catch (e) {
                console.warn('Error importing dropped .ofts file:', e);
              }
            }
            continue;
          }

          const ext = (file.name.split('.').pop() || '').toLowerCase();
          const mime = (file.type || '').toLowerCase();

          let mediaType = '';
          if (['mp4', 'mov', 'webm', 'mkv'].includes(ext) || mime.startsWith('video/')) {
            mediaType = 'video';
          } else if (['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'].includes(ext) || mime.startsWith('audio/') || mime.includes('mpeg') || mime.includes('mp3')) {
            mediaType = 'audio';
          } else if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext) || mime.startsWith('image/')) {
            mediaType = 'image';
          }

          if (!mediaType) {
            console.warn('[MediaPool] Skipping unsupported file format:', file.name, ext, mime);
            continue;
          }

          try {
            const blobUrl = trackStudioObjectUrl(URL.createObjectURL(file));
            const mediaItem = {
              id: 'med_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6) + '_' + i,
              projectId: projectId,
              name: file.name,
              type: mediaType,
              mimeType: file.type || (mediaType === 'video' ? 'video/mp4' : (mediaType === 'audio' ? 'audio/mpeg' : 'image/' + (ext === 'png' ? 'png' : 'jpeg'))),
              size: file.size,
              dataUrl: blobUrl,
              blob: file,
              buffer: null,
              thumbUrl: (mediaType === 'image' ? blobUrl : ''),
              duration: (mediaType === 'video' || mediaType === 'audio') ? null : defaultDur,
              _durationVerified: (mediaType === 'image'),
              fps: null,
              width: null,
              height: null,
              _ingesting: true,
              createdAt: new Date().toISOString()
            };

            window._activeMediaMap = window._activeMediaMap || new Map();
            window._activeMediaMap.set(mediaItem.id, mediaItem);
            addedItems.push(mediaItem);
            validFilePairs.push({ file, mediaItem });
          } catch (err) {
            console.error('[MediaPool] Failed creating object URL for file:', file.name, err);
          }
        }

        // Phase 2: Instant Render (< 16ms) — read directly from in-memory map without waiting for IndexedDB
        await renderMediaGrid(true);

        // If dropped directly onto Timeline/Canvas or auto-add requested, instantiate layers immediately
        if (autoAddToTimeline && addedItems.length > 0 && typeof window.addOrSelectMediaLayer === 'function') {
          addedItems.forEach(item => window.addOrSelectMediaLayer(item));
        }

        // Phase 3: Non-blocking background worker for metadata & persistent database storage
        // Throttle concurrent <video> metadata/thumbnail decoders (max 2) and coalesce UI/save refreshes.
        let activeVideoProbes = 0;
        const maxConcurrentVideoProbes = 2;
        const videoProbeWaiters = [];
        const acquireVideoProbeSlot = () => {
          if (activeVideoProbes < maxConcurrentVideoProbes) {
            activeVideoProbes++;
            return Promise.resolve();
          }
          return new Promise(resolve => videoProbeWaiters.push(resolve));
        };
        const releaseVideoProbeSlot = () => {
          activeVideoProbes = Math.max(0, activeVideoProbes - 1);
          const next = videoProbeWaiters.shift();
          if (next) {
            activeVideoProbes++;
            next();
          }
        };

        let batchRefreshRaf = 0;
        const scheduleBatchMediaRefresh = () => {
          if (batchRefreshRaf) return;
          batchRefreshRaf = requestAnimationFrame(() => {
            batchRefreshRaf = 0;
            if (typeof window.updateTimelineDuration === 'function') window.updateTimelineDuration(true);
            if (typeof renderTimelineLayers === 'function') renderTimelineLayers();
            if (typeof redrawComposition === 'function') redrawComposition();
            if (typeof saveCurrentProjectLayers === 'function') saveCurrentProjectLayers();
          });
        };

        const purgeFailedMediaImport = async (mediaItem, fileName) => {
          delete mediaItem._ingesting;
          if (window._activeMediaMap) window._activeMediaMap.delete(mediaItem.id);
          if (window.importedMediaMap) window.importedMediaMap.delete(mediaItem.id);
          if (window.VideoStreamManager && typeof window.VideoStreamManager.releaseMedia === 'function') {
            try { window.VideoStreamManager.releaseMedia(mediaItem.id); } catch (_) {}
          }
          if (mediaItem.dataUrl) revokeStudioObjectUrl(mediaItem.dataUrl);
          if (mediaItem.thumbUrl && mediaItem.thumbUrl !== mediaItem.dataUrl) {
            revokeStudioObjectUrl(mediaItem.thumbUrl);
          }
          mediaItem.dataUrl = '';
          mediaItem.thumbUrl = '';
          mediaItem.blob = null;

          if (currentProjectState && Array.isArray(currentProjectState.layers)) {
            const removedLayers = [];
            currentProjectState.layers = currentProjectState.layers.filter(l => {
              if (l && l.mediaId === mediaItem.id) {
                removedLayers.push(l);
                return false;
              }
              return true;
            });
            if (removedLayers.length > 0) {
              removedLayers.forEach(l => releaseLayerMediaElement(l));
              if (typeof window.invalidateEffectivePropsCache === 'function') {
                window.invalidateEffectivePropsCache();
              }
              scheduleBatchMediaRefresh();
            }
          }

          await renderMediaGrid(true);
          if (typeof renderFillMediaPool === 'function') renderFillMediaPool();

          const failImportMsg = 'Gagal mengimpor "' + (fileName || mediaItem.name || 'file') + '": file rusak atau format tidak didukung.';
          if (typeof window.showEditorToast === 'function') {
            window.showEditorToast(failImportMsg, 3500, 'error');
          } else if (typeof showEffectsRackToast === 'function') {
            showEffectsRackToast(failImportMsg);
          }
        };

        validFilePairs.forEach(({ file, mediaItem }) => {
          (async () => {
            try {
              if (!file || file.size === 0) {
                await purgeFailedMediaImport(mediaItem, file ? file.name : mediaItem.name);
                return;
              }
              if (mediaItem.type === 'image') {
                const img = new Image();
                let imgErrored = false;
                try {
                  img.src = mediaItem.dataUrl;
                  await new Promise(r => {
                    if (img.complete && img.naturalWidth > 0) return r();
                    img.onload = () => r();
                    img.onerror = () => { imgErrored = true; r(); };
                    setTimeout(r, 1200);
                  });
                  if (imgErrored && (!img.naturalWidth || img.naturalWidth === 0)) {
                    await purgeFailedMediaImport(mediaItem, file.name);
                    return;
                  }
                  if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                    mediaItem.width = img.naturalWidth;
                    mediaItem.height = img.naturalHeight;
                    const layers = (currentProjectState && currentProjectState.layers) || [];
                    layers.forEach(l => {
                      if (l.mediaId === mediaItem.id && (!l.mediaWidth || !l.mediaHeight)) {
                        l.mediaWidth = img.naturalWidth;
                        l.mediaHeight = img.naturalHeight;
                        if (!l._userResized) {
                          fitLayerToComposition(l, img.naturalWidth, img.naturalHeight);
                        }
                      }
                    });
                    if (typeof redrawComposition === 'function') redrawComposition();
                  }
                } finally {
                  img.onload = null;
                  img.onerror = null;
                }
              } else if (mediaItem.type === 'video') {
                if (file.size < 16) {
                  await purgeFailedMediaImport(mediaItem, file.name);
                  return;
                }
                let videoUnreadable = false;
                await acquireVideoProbeSlot();
                try {
                  const meta = await inspectVideoMetadata(file, mediaItem.dataUrl);
                  const hasAnyMeta = Boolean(meta && ((meta.duration && meta.duration > 0) || meta.width > 0 || meta.height > 0));
                  if (!hasAnyMeta) {
                    const verifyVid = document.createElement('video');
                    verifyVid.muted = true;
                    verifyVid.preload = 'metadata';
                    try {
                      const verifyErr = await new Promise(resolve => {
                        let settled = false;
                        const done = (errored) => {
                          if (settled) return;
                          settled = true;
                          verifyVid.onloadedmetadata = null;
                          verifyVid.onerror = null;
                          resolve(errored);
                        };
                        verifyVid.onloadedmetadata = () => done(false);
                        verifyVid.onerror = () => done(true);
                        verifyVid.src = mediaItem.dataUrl;
                        setTimeout(() => done(false), 1500);
                      });
                      if (verifyErr) {
                        videoUnreadable = true;
                      }
                    } finally {
                      try {
                        verifyVid.pause();
                        verifyVid.removeAttribute('src');
                        verifyVid.load();
                      } catch (_) {}
                    }
                  }
                  if (meta && !videoUnreadable) {
                    if (meta.thumbUrl) mediaItem.thumbUrl = meta.thumbUrl;
                    if (meta.width > 0) mediaItem.width = meta.width;
                    if (meta.height > 0) mediaItem.height = meta.height;
                    if (meta.fps && meta.fps > 0) mediaItem.fps = meta.fps;
                    const layers = (currentProjectState && currentProjectState.layers) || [];
                    if (meta.width > 0 && meta.height > 0) {
                      layers.forEach(l => {
                        if (l.mediaId === mediaItem.id && (!l.mediaWidth || !l.mediaHeight)) {
                          l.mediaWidth = meta.width;
                          l.mediaHeight = meta.height;
                          if (!l._userResized) {
                            fitLayerToComposition(l, meta.width, meta.height);
                          }
                        }
                      });
                    }
                    if (meta.duration && meta.duration > 0) {
                      mediaItem.duration = meta.duration;
                      mediaItem._durationVerified = true;
                      const pps = window.currentPixelsPerSecond || 80;
                      layers.forEach(l => {
                        if (l.mediaId === mediaItem.id) {
                          l.mediaDuration = meta.duration;
                          if (meta.fps && meta.fps > 0 && !l.mediaFps) l.mediaFps = meta.fps;
                          if (meta.width > 0 && !l.mediaWidth) l.mediaWidth = meta.width;
                          if (meta.height > 0 && !l.mediaHeight) l.mediaHeight = meta.height;
                          const spd = (l.speed && l.speed > 0) ? l.speed : 1.0;
                          const srcOff = l.sourceOffsetSec || 0;
                          const targetDur = Math.max(0.05, (meta.duration - srcOff) / spd);
                          const isTrimmed = !!(l._userTrimmed || l.userTrimmed);
                          if (!isTrimmed || l._pendingMediaDuration) {
                            l.durationSec = targetDur;
                            l.widthPx = Math.max(10, Math.round(targetDur * pps));
                            l.isDurationExplicit = true;
                            delete l._pendingMediaDuration;
                          } else if (l.speedMode !== 'time_remap' && l.durationSec > targetDur + 0.01) {
                            l.durationSec = targetDur;
                            l.widthPx = Math.max(10, Math.round(targetDur * pps));
                          }
                        }
                      });
                    }
                    scheduleBatchMediaRefresh();
                  }
                } catch (_) {
                } finally {
                  releaseVideoProbeSlot();
                }

                if (videoUnreadable) {
                  await purgeFailedMediaImport(mediaItem, file.name);
                  return;
                }

                // Update video tile placeholder with generated thumbnail
                if (mediaItem.thumbUrl) {
                  const grid = document.getElementById('drawer-media-grid') || document.getElementById('project-media-grid');
                  const tile = grid ? grid.querySelector(`.media-item-tile[data-media-id="${mediaItem.id}"]`) : null;
                  if (tile) {
                    const ph = tile.querySelector('.media-item-vid-placeholder');
                    if (ph) {
                      const thumbImg = document.createElement('img');
                      thumbImg.className = 'media-item-thumb';
                      thumbImg.src = mediaItem.thumbUrl;
                      thumbImg.alt = mediaItem.name;
                      ph.replaceWith(thumbImg);
                    }
                  }
                }
              } else if (mediaItem.type === 'audio') {
                let audioUnreadable = false;
                const a = new Audio();
                try {
                  let audioErrored = false;
                  a.preload = 'metadata';
                  a.src = mediaItem.dataUrl;
                  await new Promise(r => {
                    a.onloadedmetadata = () => r();
                    a.onerror = () => { audioErrored = true; r(); };
                    setTimeout(r, 1200);
                  });
                  if (isFinite(a.duration) && a.duration > 0) {
                    mediaItem.duration = a.duration;
                    mediaItem._durationVerified = true;
                    const layers = (currentProjectState && currentProjectState.layers) || [];
                    const pps = window.currentPixelsPerSecond || 80;
                    layers.forEach(l => {
                      if (l.mediaId === mediaItem.id) {
                        l.mediaDuration = a.duration;
                        const spd = (l.speed && l.speed > 0) ? l.speed : 1.0;
                        const srcOff = l.sourceOffsetSec || 0;
                        const targetDur = Math.max(0.05, (a.duration - srcOff) / spd);
                        const isTrimmed = !!(l._userTrimmed || l.userTrimmed);
                        if (!isTrimmed || l._pendingMediaDuration) {
                          l.durationSec = targetDur;
                          l.widthPx = Math.max(10, Math.round(targetDur * pps));
                          l.isDurationExplicit = true;
                          delete l._pendingMediaDuration;
                        } else if (l.speedMode !== 'time_remap' && l.durationSec > targetDur + 0.01) {
                          l.durationSec = targetDur;
                          l.widthPx = Math.max(10, Math.round(targetDur * pps));
                        }
                      }
                    });
                    if (window.FishAudioEngine && typeof window.FishAudioEngine.invalidateLayerCache === 'function') {
                      window.FishAudioEngine.invalidateLayerCache();
                    }
                    if (window.FishAudioScheduler && typeof window.FishAudioScheduler.prefetch === 'function') {
                      window.FishAudioScheduler.prefetch(layers);
                    }
                    if (typeof window.updateTimelineDuration === 'function') {
                      window.updateTimelineDuration(true);
                    }
                    if (typeof renderTimelineLayers === 'function') renderTimelineLayers();
                    if (typeof saveCurrentProjectLayers === 'function') saveCurrentProjectLayers();
                  } else if (audioErrored) {
                    const decFallback = await decodeAudioFromBlob(file);
                    if (!decFallback || !(decFallback.duration > 0)) {
                      audioUnreadable = true;
                    } else {
                      mediaItem.duration = decFallback.duration;
                      mediaItem._durationVerified = true;
                    }
                  }
                } catch (_) {
                } finally {
                  try {
                    a.onloadedmetadata = null;
                    a.onerror = null;
                    a.pause();
                    a.removeAttribute('src');
                    a.load();
                  } catch (_) {}
                }
                if (audioUnreadable) {
                  await purgeFailedMediaImport(mediaItem, file.name);
                  return;
                }
              }

              delete mediaItem._ingesting;
              if (window.FishDatabase) {
                // Serialize & stagger background disk/IDB persistence so uploading 1-10 large videos
                // never floods main-thread IPC or disk I/O while the user edits/scrubs.
                const saveJob = async () => {
                  if (mediaItem.type === 'video' && file && file.size > 8 * 1024 * 1024) {
                    await new Promise(r => setTimeout(r, 120));
                  }
                  try {
                    await window.FishDatabase.saveMedia(mediaItem);
                  } catch (saveErr) {
                    console.warn('[MediaPool] FishDatabase.saveMedia background error:', saveErr);
                  }
                };
                window._mediaDbSaveChain = (window._mediaDbSaveChain || Promise.resolve()).then(saveJob, saveJob);
                await window._mediaDbSaveChain;
              }
            } catch (err) {
              delete mediaItem._ingesting;
              console.warn(`[MediaPool] Background worker warning for ${mediaItem.name}:`, err);
            }
          })();
        });

        return addedItems;
      }

      function isVideoFile(file) {
        if (!file) return false;
        const ext = (file.name.split('.').pop() || '').toLowerCase();
        const mime = (file.type || '').toLowerCase();
        return ['mp4', 'mov', 'webm', 'mkv'].includes(ext) || mime.startsWith('video/');
      }

      async function convertVideoFileToAudioItem(file, projectId) {
        if (!file) return null;
        const cleanBaseName = (file.name || 'Video').replace(/\.[^/.]+$/, '');
        const audioItemName = cleanBaseName + ' (Audio).mp3';
        const placeholderId = 'med_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);

        const audioMediaItem = {
          id: placeholderId,
          projectId: projectId,
          name: audioItemName,
          type: 'audio',
          mimeType: 'audio/mp3',
          size: 0,
          dataUrl: '',
          blob: null,
          thumbUrl: '',
          duration: 5,
          _convertingAudio: true,
          _convertProgress: 0,
          createdAt: new Date().toISOString()
        };

        window._activeMediaMap = window._activeMediaMap || new Map();
        window._activeMediaMap.set(placeholderId, audioMediaItem);
        await renderMediaGrid(true);
        if (typeof renderFillMediaPool === 'function') {
          renderFillMediaPool();
        }
        await new Promise(r => requestAnimationFrame(r));

        try {
          updateAudioConvertProgressUI(placeholderId, 6);
          const decodedBuffer = await decodeAudioFromBlob(file, (decFrac) => {
            updateAudioConvertProgressUI(placeholderId, 6 + Math.round(decFrac * 39));
          });
          if (!decodedBuffer || decodedBuffer.numberOfChannels === 0) {
            window._activeMediaMap.delete(placeholderId);
            await renderMediaGrid();
            if (typeof renderFillMediaPool === 'function') renderFillMediaPool();
            const noAudMsg = 'Gagal konversi ke MP3: video tidak memiliki track audio atau format tidak didukung.';
            if (typeof window.showEditorToast === 'function') {
              window.showEditorToast(noAudMsg, 3500, 'error');
            } else if (typeof showEffectsRackToast === 'function') {
              showEffectsRackToast(noAudMsg);
            }
            return null;
          }

          updateAudioConvertProgressUI(placeholderId, 45);
          const mp3Blob = await audioBufferToMp3(decodedBuffer, 192, (encFrac) => {
            updateAudioConvertProgressUI(placeholderId, 45 + Math.round(encFrac * 52));
          });

          updateAudioConvertProgressUI(placeholderId, 100);
          await new Promise(r => requestAnimationFrame(r));

          const dataUrl = trackStudioObjectUrl(URL.createObjectURL(mp3Blob));
          const audioDur = decodedBuffer.duration || 5;

          audioMediaItem.size = mp3Blob.size;
          audioMediaItem.dataUrl = dataUrl;
          audioMediaItem.blob = mp3Blob;
          audioMediaItem.duration = audioDur;
          delete audioMediaItem._convertingAudio;
          delete audioMediaItem._convertProgress;

          if (window.FishDatabase) {
            try {
              await window.FishDatabase.saveMedia(audioMediaItem);
            } catch (_) {}
          }
          await renderMediaGrid();
          if (typeof renderFillMediaPool === 'function') {
            renderFillMediaPool();
          }
          if (typeof window.renderEnvironmentMediaPool === 'function') {
            window.renderEnvironmentMediaPool();
          }

          if (typeof showEffectsRackToast === 'function') {
            showEffectsRackToast('Audio converted to MP3');
          }
          return audioMediaItem;
        } catch (err) {
          console.error('[MediaPool] Failed to convert video file to audio:', err);
          if (audioMediaItem && audioMediaItem.dataUrl) {
            revokeStudioObjectUrl(audioMediaItem.dataUrl);
            audioMediaItem.dataUrl = '';
          }
          if (window._activeMediaMap) window._activeMediaMap.delete(placeholderId);
          await renderMediaGrid();
          if (typeof renderFillMediaPool === 'function') renderFillMediaPool();
          const failAudMsg = 'Gagal konversi ke MP3: video tidak memiliki track audio atau format tidak didukung.';
          if (typeof window.showEditorToast === 'function') {
            window.showEditorToast(failAudMsg, 3500, 'error');
          } else if (typeof showEffectsRackToast === 'function') {
            showEffectsRackToast(failAudMsg);
          }
          return null;
        }
      }

      const DROP_IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp', 'avif', 'jfif'];
      const DROP_VIDEO_EXTS = ['mp4', 'mov', 'webm', 'mkv'];
      const DROP_AUDIO_EXTS = ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'];
      const DROP_3D_EXTS = ['obj', 'mtl', 'fbx', 'glb', 'zip'];

      function classifyDroppedFile(file) {
        if (!file) return 'unsupported';
        const name = (file.name || '').toLowerCase();
        const ext = name.includes('.') ? (name.split('.').pop() || '') : '';
        const mime = (file.type || '').toLowerCase().trim();

        if (ext === 'ofts') return 'ofts';
        if (DROP_3D_EXTS.includes(ext) || mime === 'application/zip' || mime === 'application/x-zip-compressed' || mime === 'multipart/x-zip') {
          return '3d';
        }
        if (DROP_VIDEO_EXTS.includes(ext) || mime.startsWith('video/')) return 'video';
        if (DROP_AUDIO_EXTS.includes(ext) || mime.startsWith('audio/') || mime === 'application/ogg') return 'audio';
        if (DROP_IMAGE_EXTS.includes(ext) || mime.startsWith('image/')) return 'image';
        return 'unsupported';
      }

      function classifyDraggedItem(item) {
        if (!item || item.kind !== 'file') return 'ignore';
        const mime = (item.type || '').toLowerCase().trim();
        if (!mime) return 'unknown';
        if (mime.startsWith('video/')) return 'video';
        if (mime.startsWith('image/')) return 'image';
        if (mime.startsWith('audio/') || mime === 'application/ogg' || mime.includes('mpeg') || mime.includes('mp3') || mime.includes('wav')) {
          return 'audio';
        }
        if (mime === 'application/zip' || mime === 'application/x-zip-compressed' || mime === 'multipart/x-zip' || mime === 'model/obj' || mime === 'model/gltf-binary') {
          return '3d';
        }
        return 'unsupported';
      }

      function notifyUnsupportedDrop(unsupportedFiles) {
        if (!unsupportedFiles || unsupportedFiles.length === 0) return;
        const exts = [];
        for (let i = 0; i < unsupportedFiles.length; i++) {
          const n = (unsupportedFiles[i].name || '').trim();
          const dotIdx = n.lastIndexOf('.');
          const label = dotIdx >= 0 ? n.slice(dotIdx).toLowerCase() : (n || 'file');
          if (!exts.includes(label)) exts.push(label);
        }
        const msg = 'Unsupported file format: ' + exts.slice(0, 3).join(', ');
        if (typeof window.showEditorToast === 'function') {
          window.showEditorToast(msg, 2800, 'error');
        } else if (typeof showEffectsRackToast === 'function') {
          showEffectsRackToast(msg);
        }
      }

      async function handleDropFilesWithAction(filesArr, action, autoAddToTimeline = false) {
        if (!filesArr || filesArr.length === 0) return;
        const projectId = currentProjectState.id || 'default_project';

        const model3dFiles = [];
        const supportedMediaFiles = [];
        const unsupportedFiles = [];
        let hasExplicitMesh = false;

        for (let i = 0; i < filesArr.length; i++) {
          const f = filesArr[i];
          const kind = classifyDroppedFile(f);
          if (kind === '3d') {
            model3dFiles.push(f);
            const ext = ((f.name || '').split('.').pop() || '').toLowerCase();
            if (ext === 'obj' || ext === 'mtl' || ext === 'fbx' || ext === 'glb') hasExplicitMesh = true;
          } else if (kind === 'video' || kind === 'audio' || kind === 'image' || kind === 'ofts') {
            supportedMediaFiles.push(f);
          } else {
            unsupportedFiles.push(f);
          }
        }

        if (unsupportedFiles.length > 0) {
          notifyUnsupportedDrop(unsupportedFiles);
        }

        // Route 3D bundles (.obj/.mtl/.fbx/.zip + accompanying texture images) to 3D importer
        if (model3dFiles.length > 0) {
          let bundleFiles = model3dFiles;
          let remainingMedia = supportedMediaFiles;
          if (hasExplicitMesh && supportedMediaFiles.length > 0) {
            const texImages = [];
            const nonTex = [];
            for (let i = 0; i < supportedMediaFiles.length; i++) {
              if (classifyDroppedFile(supportedMediaFiles[i]) === 'image') {
                texImages.push(supportedMediaFiles[i]);
              } else {
                nonTex.push(supportedMediaFiles[i]);
              }
            }
            bundleFiles = model3dFiles.concat(texImages);
            remainingMedia = nonTex;
          }
          if (typeof window.import3DModelFiles === 'function') {
            await window.import3DModelFiles(bundleFiles);
          }
          if (remainingMedia.length === 0) return;
          filesArr = remainingMedia;
        } else {
          if (supportedMediaFiles.length === 0) return;
          filesArr = supportedMediaFiles;
        }

        // When action is convert-mp3, strictly isolate video files for audio extraction
        // Images and pure audio files MUST NEVER be converted to MP3!
        if (action === 'convert-mp3') {
          const videoFiles = filesArr.filter(f => isVideoFile(f));
          const nonVideoFiles = filesArr.filter(f => !isVideoFile(f));

          const addedItems = [];
          for (const file of videoFiles) {
            const audioItem = await convertVideoFileToAudioItem(file, projectId);
            if (audioItem) {
              addedItems.push(audioItem);
            }
          }

          // Import photos or audio directly without audio conversion
          if (nonVideoFiles.length > 0) {
            const imported = await handleFiles(nonVideoFiles, autoAddToTimeline);
            if (imported && imported.length > 0) addedItems.push(...imported);
          }

          await renderMediaGrid();
          if (autoAddToTimeline && addedItems.length > 0 && typeof window.addOrSelectMediaLayer === 'function') {
            addedItems.filter(item => item.type === 'audio' && item.name.includes('(Audio)')).forEach(item => window.addOrSelectMediaLayer(item));
          }
          return;
        }

        // action === 'import-video', 'import-image', 'import-audio', 'import-media', or default
        await handleFiles(filesArr, autoAddToTimeline);
      }

      function setupSplitDropzone(containerEl, overlayEl, autoAddToTimeline) {
        if (!containerEl || !overlayEl) return;

        let dragDepth = 0;
        let activeHoverCol = null;
        let currentMode = null;
        const initialOverlayHtml = overlayEl.innerHTML;
        overlayEl._renderOverlayMode = renderOverlayMode;

        function detectDraggedMediaType(dataTransfer) {
          if (!dataTransfer) return 'unsupported';

          // Prefer dataTransfer.files when populated (exact filename + extension available)
          if (dataTransfer.files && dataTransfer.files.length > 0) {
            let hasImage = false;
            let hasVideo = false;
            let hasAudio = false;
            let has3d = false;
            let hasOfts = false;
            let hasUnsupported = false;

            for (let i = 0; i < dataTransfer.files.length; i++) {
              const kind = classifyDroppedFile(dataTransfer.files[i]);
              if (kind === 'video') hasVideo = true;
              else if (kind === 'image') hasImage = true;
              else if (kind === 'audio') hasAudio = true;
              else if (kind === '3d') has3d = true;
              else if (kind === 'ofts') hasOfts = true;
              else hasUnsupported = true;
            }

            if (hasVideo) return 'video';
            if (has3d) return '3d';
            if (hasOfts) return 'ofts';
            if (hasImage && !hasAudio) return 'image';
            if (hasAudio && !hasImage) return 'audio';
            if (hasImage && hasAudio) return 'media';
            if (hasUnsupported) return 'unsupported';
          }

          // During dragenter/dragover, browsers expose MIME via dataTransfer.items
          if (dataTransfer.items && dataTransfer.items.length > 0) {
            let hasImage = false;
            let hasVideo = false;
            let hasAudio = false;
            let has3d = false;
            let hasUnknown = false;
            let hasUnsupported = false;
            let fileItemCount = 0;

            for (let i = 0; i < dataTransfer.items.length; i++) {
              const kind = classifyDraggedItem(dataTransfer.items[i]);
              if (kind === 'ignore') continue;
              fileItemCount++;
              if (kind === 'video') hasVideo = true;
              else if (kind === 'image') hasImage = true;
              else if (kind === 'audio') hasAudio = true;
              else if (kind === '3d') has3d = true;
              else if (kind === 'unknown') hasUnknown = true;
              else hasUnsupported = true;
            }

            if (fileItemCount > 0) {
              if (hasVideo) return 'video';
              if (has3d) return '3d';
              if (hasImage && !hasAudio && !hasUnknown && !hasUnsupported) return 'image';
              if (hasAudio && !hasImage && !hasUnknown && !hasUnsupported) return 'audio';
              if (hasImage || hasAudio) return 'media';
              if (hasUnsupported && !hasUnknown) return 'unsupported';
              if (hasUnknown) return 'unknown';
            }
          }

          return 'unsupported';
        }

        function renderOverlayMode(mode) {
          if (currentMode === mode) return;
          currentMode = mode;

          if (mode === 'video') {
            overlayEl.innerHTML = initialOverlayHtml;
          } else if (mode === 'image') {
            overlayEl.innerHTML = `
              <div class="media-dropzone-col media-dropzone-image" data-drop-action="import-image">
                <div class="media-dropzone-content">
                  <div class="media-dropzone-icon">
                    <i class='fticon fticon-icon-30' style='width:28px;height:28px;font-size:28px;line-height:1;' aria-hidden='true'></i>
                  </div>
                  <div class="media-dropzone-title">${autoAddToTimeline ? 'Import Photo to Timeline' : 'Import Photo to Project'}</div>
                  <div class="media-dropzone-desc">${autoAddToTimeline ? 'Add photo layer to composition' : 'Add photo to media pool'}</div>
                  <span class="media-dropzone-badge">Photo</span>
                </div>
              </div>
            `;
          } else if (mode === 'audio') {
            overlayEl.innerHTML = `
              <div class="media-dropzone-col media-dropzone-mp3" data-drop-action="import-audio">
                <div class="media-dropzone-content">
                  <div class="media-dropzone-icon">
                    <i class='fticon fticon-track-audio' style='width:28px;height:28px;font-size:28px;line-height:1;' aria-hidden='true'></i>
                  </div>
                  <div class="media-dropzone-title">${autoAddToTimeline ? 'Import Audio to Timeline' : 'Import Audio to Project'}</div>
                  <div class="media-dropzone-desc">${autoAddToTimeline ? 'Add audio track to composition' : 'Add audio to media pool'}</div>
                  <span class="media-dropzone-badge">Audio</span>
                </div>
              </div>
            `;
          } else if (mode === '3d') {
            overlayEl.innerHTML = `
              <div class="media-dropzone-col media-dropzone-3d" data-drop-action="import-3d">
                <div class="media-dropzone-content">
                  <div class="media-dropzone-icon">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2L3 7v10l9 5 9-5V7l-9-5zm0 2.18L18.56 7.8 12 11.45 5.44 7.8 12 4.18zM5 9.65l6 3.33v6.84l-6-3.33V9.65zm8 10.17v-6.84l6-3.33v6.84l-6 3.33z"/></svg>
                  </div>
                  <div class="media-dropzone-title">Import 3D Model</div>
                  <div class="media-dropzone-desc">Add .obj, .fbx, .glb, or .zip 3D bundle</div>
                  <span class="media-dropzone-badge">3D Model</span>
                </div>
              </div>
            `;
          } else if (mode === 'ofts') {
            overlayEl.innerHTML = `
              <div class="media-dropzone-col media-dropzone-file" data-drop-action="import-media">
                <div class="media-dropzone-content">
                  <div class="media-dropzone-icon">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm0 2.5L18.5 9H14V4.5zM6 20V4h6v7h6v9H6z"/></svg>
                  </div>
                  <div class="media-dropzone-title">Open Project Package</div>
                  <div class="media-dropzone-desc">Import .ofts project file</div>
                  <span class="media-dropzone-badge">OFTS</span>
                </div>
              </div>
            `;
          } else if (mode === 'media') {
            overlayEl.innerHTML = `
              <div class="media-dropzone-col media-dropzone-file" data-drop-action="import-media">
                <div class="media-dropzone-content">
                  <div class="media-dropzone-icon">
                    <i class='fticon fticon-icon-30' style='width:28px;height:28px;font-size:28px;line-height:1;' aria-hidden='true'></i>
                  </div>
                  <div class="media-dropzone-title">${autoAddToTimeline ? 'Import Media to Timeline' : 'Import Media to Project'}</div>
                  <div class="media-dropzone-desc">${autoAddToTimeline ? 'Add media layers to composition' : 'Add media to media pool'}</div>
                  <span class="media-dropzone-badge">Media</span>
                </div>
              </div>
            `;
          } else if (mode === 'unknown') {
            overlayEl.innerHTML = `
              <div class="media-dropzone-col media-dropzone-file" data-drop-action="import-auto">
                <div class="media-dropzone-content">
                  <div class="media-dropzone-icon">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6zm0 2.5L18.5 9H14V4.5zM11 18v-4H8.5L12 10.5 15.5 14H13v4h-2z"/></svg>
                  </div>
                  <div class="media-dropzone-title">Drop to Import</div>
                </div>
              </div>
            `;
          } else {
            overlayEl.innerHTML = '';
          }
        }

        function updateHoverState(clientX, clientY) {
          const currentCols = overlayEl.querySelectorAll('.media-dropzone-col');
          currentCols.forEach(col => {
            const rect = col.getBoundingClientRect();
            if (
              clientX >= rect.left &&
              clientX <= rect.right &&
              clientY >= rect.top &&
              clientY <= rect.bottom
            ) {
              col.classList.add('is-hover');
              activeHoverCol = col;
            } else {
              col.classList.remove('is-hover');
            }
          });
        }

        function clearHoverState() {
          const currentCols = overlayEl.querySelectorAll('.media-dropzone-col');
          currentCols.forEach(col => col.classList.remove('is-hover'));
          activeHoverCol = null;
        }

        function hideOverlay() {
          dragDepth = 0;
          clearHoverState();
          overlayEl.classList.remove('is-active');
          containerEl.classList.remove('has-dropzone-active');
          currentMode = null;
        }

        function isExternalFileDrag(e) {
          if (window._draggedProjectAsset) return false;
          if (!e.dataTransfer) return false;
          const types = Array.from(e.dataTransfer.types || []);
          return types.includes('Files');
        }

        containerEl.addEventListener('dragenter', (e) => {
          if (!isExternalFileDrag(e)) return;
          e.preventDefault();
          e.stopPropagation();
          dragDepth++;
          const detected = detectDraggedMediaType(e.dataTransfer);
          if (detected === 'unsupported') {
            overlayEl.classList.remove('is-active');
            containerEl.classList.remove('has-dropzone-active');
            clearHoverState();
            return;
          }
          renderOverlayMode(detected);
          overlayEl.classList.add('is-active');
          containerEl.classList.add('has-dropzone-active');
          updateHoverState(e.clientX, e.clientY);
        });

        containerEl.addEventListener('dragover', (e) => {
          if (!isExternalFileDrag(e)) return;
          e.preventDefault();
          e.stopPropagation();
          const detected = detectDraggedMediaType(e.dataTransfer);
          if (detected === 'unsupported') {
            if (e.dataTransfer) e.dataTransfer.dropEffect = 'none';
            overlayEl.classList.remove('is-active');
            containerEl.classList.remove('has-dropzone-active');
            clearHoverState();
            return;
          }
          if (e.dataTransfer) {
            e.dataTransfer.dropEffect = 'copy';
          }
          renderOverlayMode(detected);
          overlayEl.classList.add('is-active');
          containerEl.classList.add('has-dropzone-active');
          updateHoverState(e.clientX, e.clientY);
        });

        containerEl.addEventListener('dragleave', (e) => {
          if (!isExternalFileDrag(e)) return;
          e.preventDefault();
          e.stopPropagation();
          dragDepth--;
          if (dragDepth <= 0) {
            hideOverlay();
          }
        });

        containerEl.addEventListener('drop', async (e) => {
          if (!isExternalFileDrag(e)) return;
          e.preventDefault();
          e.stopPropagation();

          const targetCol = activeHoverCol || e.target.closest('.media-dropzone-col');
          const chosenAction = targetCol ? (targetCol.getAttribute('data-drop-action') || 'import-media') : 'import-media';

          hideOverlay();

          if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            const droppedFiles = Array.from(e.dataTransfer.files);
            await handleDropFilesWithAction(droppedFiles, chosenAction, autoAddToTimeline);
          }
        });

        window.addEventListener('dragend', hideOverlay);
        window.addEventListener('drop', hideOverlay);
        window.addEventListener('pointerdown', hideOverlay);
        window.addEventListener('dragleave', (e) => {
          if (e.clientX <= 0 || e.clientY <= 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight) {
            hideOverlay();
          }
        });
      }

      fileInput.addEventListener('change', async () => {
        if (fileInput.files && fileInput.files.length > 0) {
          const filesToProcess = Array.from(fileInput.files);
          try {
            await handleDropFilesWithAction(filesToProcess, 'import-video', false);
          } catch (err) {
            console.error('[MediaPool] Error importing files:', err);
          } finally {
            try { fileInput.value = ''; } catch (_) {}
          }
        }
      });

      // 4. Attach Split Dropzones
      const mediaPoolEl = document.getElementById('add-layer-media-pool');
      const mediaPoolOverlay = document.getElementById('media-pool-dropzone-split');
      if (mediaPoolEl && mediaPoolOverlay) {
        setupSplitDropzone(mediaPoolEl, mediaPoolOverlay, false);
      }

      const timelineVp = document.getElementById('timeline-layers-viewport');
      const timelineOverlay = document.getElementById('timeline-dropzone-split');
      if (timelineVp && timelineOverlay) {
        setupSplitDropzone(timelineVp, timelineOverlay, true);
      }

      const canvasContainer = document.getElementById('editor-preview-container');
      const canvasOverlay = document.getElementById('canvas-dropzone-split');
      if (canvasContainer && canvasOverlay) {
        setupSplitDropzone(canvasContainer, canvasOverlay, true);
      }

      // 4b. Setup Drag & Drop from Project Assets to Timeline & Preview Canvas
      function setupProjectAssetDropTargets() {
        const timelineVp = document.getElementById('timeline-layers-viewport');
        const canvasContainer = document.getElementById('editor-preview-container');

        // Timeline Drop Indicator
        let dropIndicator = null;
        let badgeEl = null;
        if (timelineVp) {
          dropIndicator = timelineVp.querySelector('.timeline-drag-drop-indicator');
          if (!dropIndicator) {
            dropIndicator = document.createElement('div');
            dropIndicator.className = 'timeline-drag-drop-indicator';
            dropIndicator.innerHTML = '<span class="timeline-drag-drop-badge">00:00</span>';
            timelineVp.appendChild(dropIndicator);
          }
          badgeEl = dropIndicator.querySelector('.timeline-drag-drop-badge');
        }

        function getDropSecAtClientX(clientX) {
          if (!timelineVp) return { sec: 0, x: 0 };
          const rect = timelineVp.getBoundingClientRect();
          const mouseXInVp = clientX - rect.left;
          const pps = window.currentPixelsPerSecond || 80;
          const isDesktop = Boolean(document.querySelector('.desktop-workstation, .desktop-viewport'));
          let sec = 0;
          if (isDesktop) {
            const scrollX = typeof window.getDesktopScrollX === 'function' ? window.getDesktopScrollX() : 0;
            sec = Math.max(0, (mouseXInVp + scrollX) / pps);
          } else {
            const curPan = window.timelinePanX !== undefined ? window.timelinePanX : 0;
            sec = Math.max(0, (mouseXInVp - curPan) / pps);
          }
          return { sec, x: mouseXInVp };
        }

        function formatDropTime(sec) {
          const fps = (currentProjectState && currentProjectState.fps) || 30;
          const totalFrames = Math.round(sec * fps);
          const m = Math.floor(totalFrames / (fps * 60));
          const s = Math.floor((totalFrames % (fps * 60)) / fps);
          const f = totalFrames % fps;
          return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(f).padStart(2, '0')}`;
        }

        function instantiateDroppedAsset(asset, opts = {}) {
          if (!asset) return;
          if (asset.type === 'media') {
            if (asset.item && asset.item.type === '3d_model') {
              if (typeof window.addOrReplace3DModelFromMedia === 'function') {
                window.addOrReplace3DModelFromMedia(asset.item, false, opts);
              }
            } else if (typeof window.addOrSelectMediaLayer === 'function') {
              window.addOrSelectMediaLayer(asset.item, opts);
            }
          } else if (asset.type === 'shape') {
            if (typeof addShapeLayer === 'function') {
              addShapeLayer(asset.shapeType, opts);
            }
          } else if (asset.type === 'control') {
            if (asset.controlType === 'camera') {
              if (typeof addCameraLayer === 'function') {
                addCameraLayer(null, opts.targetSec !== undefined ? opts.targetSec : null);
              }
            } else if (asset.controlType === 'overlap-camera') {
              if (typeof addOverlapCameraLayer === 'function') {
                addOverlapCameraLayer(null, opts.targetSec !== undefined ? opts.targetSec : null);
              }
            } else if (asset.controlType === 'null') {
              if (typeof addNullLayer === 'function') {
                addNullLayer(false, opts);
              }
            } else if (asset.controlType === 'overlap-null') {
              if (typeof addOverlapNullLayer === 'function') {
                addOverlapNullLayer(false, opts);
              }
            } else if (asset.controlType === 'adjustment') {
              if (typeof addAdjustmentLayer === 'function') {
                addAdjustmentLayer(null, opts.targetSec !== undefined ? opts.targetSec : null);
              }
            } else if (asset.controlType === 'solid') {
              if (typeof addSolidLayer === 'function') {
                addSolidLayer(null, opts.targetSec !== undefined ? opts.targetSec : null);
              }
            } else if (asset.controlType === 'point-light') {
              if (typeof addLightLayer === 'function') {
                addLightLayer('point', opts);
              }
            } else if (asset.controlType === 'sun-light') {
              if (typeof addLightLayer === 'function') {
                addLightLayer('sun', opts);
              }
            } else if (asset.controlType === 'ambient-light') {
              if (typeof addLightLayer === 'function') {
                addLightLayer('ambient', opts);
              }
            }
          } else if (asset.type === 'text') {
            if (typeof addTextLayer === 'function') {
              addTextLayer(asset.presetId || 'default', opts);
            }
          }
        }

        if (timelineVp) {
          timelineVp.addEventListener('dragover', (e) => {
            if (!window._draggedProjectAsset) return;
            e.preventDefault();
            if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
            const { sec, x } = getDropSecAtClientX(e.clientX);
            if (dropIndicator) {
              dropIndicator.style.transform = `translate3d(${x}px, 0, 0)`;
              dropIndicator.classList.add('is-active');
            }
            if (badgeEl) badgeEl.textContent = formatDropTime(sec);
          });

          timelineVp.addEventListener('dragleave', (e) => {
            const rect = timelineVp.getBoundingClientRect();
            if (e.clientX <= rect.left || e.clientX >= rect.right || e.clientY <= rect.top || e.clientY >= rect.bottom) {
              if (dropIndicator) dropIndicator.classList.remove('is-active');
            }
          });

          timelineVp.addEventListener('drop', (e) => {
            if (!window._draggedProjectAsset) return;
            e.preventDefault();
            e.stopPropagation();
            if (dropIndicator) dropIndicator.classList.remove('is-active');
            const asset = window._draggedProjectAsset;
            window._draggedProjectAsset = null;
            const { sec } = getDropSecAtClientX(e.clientX);
            instantiateDroppedAsset(asset, { targetSec: sec });
          });
        }

        if (canvasContainer) {
          canvasContainer.addEventListener('dragover', (e) => {
            if (!window._draggedProjectAsset) return;
            e.preventDefault();
            if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
            canvasContainer.classList.add('is-asset-dragover');
          });

          canvasContainer.addEventListener('dragleave', (e) => {
            const rect = canvasContainer.getBoundingClientRect();
            if (e.clientX <= rect.left || e.clientX >= rect.right || e.clientY <= rect.top || e.clientY >= rect.bottom) {
              canvasContainer.classList.remove('is-asset-dragover');
            }
          });

          canvasContainer.addEventListener('drop', (e) => {
            if (!window._draggedProjectAsset) return;
            e.preventDefault();
            e.stopPropagation();
            canvasContainer.classList.remove('is-asset-dragover');
            const asset = window._draggedProjectAsset;
            window._draggedProjectAsset = null;
            instantiateDroppedAsset(asset, {});
          });
        }

        window.hideTimelineDropIndicator = () => {
          if (dropIndicator) dropIndicator.classList.remove('is-active');
          if (canvasContainer) canvasContainer.classList.remove('is-asset-dragover');
        };

        window.addEventListener('dragend', () => {
          window._draggedProjectAsset = null;
          if (dropIndicator) dropIndicator.classList.remove('is-active');
          if (canvasContainer) canvasContainer.classList.remove('is-asset-dragover');
        });
      }

      setupProjectAssetDropTargets();


      // 5. Re-render media grid when the drawer is opened or tab changes to media
      const addFab = document.getElementById('timeline-btn-add');
      if (addFab) {
        addFab.addEventListener('click', () => {
          setTimeout(renderMediaGrid, 20);
        });
      }

      function updateAddLayerCategoryPanels(cat) {
        const mediaPool = document.getElementById('add-layer-media-pool');
        const controlPanel = document.getElementById('add-layer-control-panel');
        const shapePanel = document.getElementById('add-layer-shape-panel');
        const textPanel = document.getElementById('add-layer-text-panel');
        const elementPanel = document.getElementById('add-layer-element-panel');
        if (mediaPool) mediaPool.style.display = (cat === 'media') ? '' : 'none';
        if (controlPanel) controlPanel.style.display = (cat === 'control') ? '' : 'none';
        if (shapePanel) shapePanel.style.display = (cat === 'shape') ? '' : 'none';
        if (textPanel) textPanel.style.display = (cat === 'text') ? '' : 'none';
        if (elementPanel) elementPanel.style.display = (cat === 'element') ? '' : 'none';
        if (cat === 'media') renderMediaGrid();
        if (cat === 'control' && typeof window.syncAddLightButtons === 'function') window.syncAddLightButtons();
        if (cat === 'shape' && typeof syncShapeButtonsUI === 'function') syncShapeButtonsUI();
        if (cat === 'text' && typeof renderTextPresetsGrid === 'function') renderTextPresetsGrid();
        if (cat === 'element' && typeof renderSavedElementsGrid === 'function') renderSavedElementsGrid();
      }

      window.addEventListener('drawer-opened', (e) => {
        if (e.detail && e.detail.id === 'timeline-add-drawer') {
          const catSwitch = document.querySelector('#timeline-add-drawer .add-layer-categories-switch');
          const activeItem = catSwitch ? catSwitch.querySelector('.segmented-switch-item.is-active, .segmented-switch-item.is-selected') : null;
          const cat = activeItem ? (activeItem.dataset.category || activeItem.dataset.value) : 'media';
          updateAddLayerCategoryPanels(cat);
        }
      });

      document.addEventListener('switch:change', (e) => {
        if (e.detail && e.detail.track && e.detail.track.closest('#timeline-add-drawer')) {
          updateAddLayerCategoryPanels(e.detail.value);
        }
      });

      document.querySelector('#timeline-add-drawer .add-layer-categories-switch')?.addEventListener('click', (e) => {
        const item = e.target.closest('.segmented-switch-item');
        if (item) {
          const cat = item.dataset.category || item.dataset.value;
          updateAddLayerCategoryPanels(cat);
        }
      });

      // Initial render
      renderMediaGrid();
    }

    window.initProjectMediaPool = initProjectMediaPool;

    // Call initProjectMediaPool immediately so upload events are always ready
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initProjectMediaPool);
    } else {
      initProjectMediaPool();
    }

    // Dynamic version synchronization for editor
    async function initEditorVersion() {
      try {
        const res = await fetch('./version.json');
        if (res.ok) {
          const data = await res.json();
          if (data && data.version) {
            const clean = String(data.version).trim().replace(/^v\.?/i, '');
            window.OFT_VERSION = clean;
            const welcomeBadge = document.querySelector('.welcome-header-title-box .welcome-badge');
            if (welcomeBadge) welcomeBadge.textContent = `v${clean}`;
          }
        }
      } catch (_) {}
    }
    window.initEditorVersion = initEditorVersion;
    initEditorVersion();

    // Apply persisted UI scale immediately (Editor/Desktop default 100%).
    try {
      const _p = (window.location.pathname || '').indexOf('desktop') !== -1 ? 'desktop' : 'editor';
      const _v = (() => {
        try {
          const raw = localStorage.getItem('oft_ui_scale_' + _p);
          const n = parseInt(raw, 10);
          if (!isNaN(n)) return Math.max(80, Math.min(130, n));
        } catch (_) {}
        return 100;
      })();
      document.documentElement.style.setProperty('--oft-ui-scale', String(_v / 100));
      if (_v !== 100) document.documentElement.style.fontSize = `${((16 * _v) / 100).toFixed(3)}px`;
      else document.documentElement.style.fontSize = '';
    } catch (_) {}

    // Interactive Option Selectors for Modal Dialogs (Custom Dropdowns, Aspect Frames, Swatches)
    document.addEventListener('DOMContentLoaded', () => {
      // 1. Custom Themed Dropdowns
      document.querySelectorAll('.custom-dropdown').forEach(dropdown => {
        const trigger = dropdown.querySelector('.custom-dropdown-trigger');
        const label = dropdown.querySelector('.custom-dropdown-label');
        const items = dropdown.querySelectorAll('.custom-dropdown-item');

        if (trigger) {
          trigger.addEventListener('click', (e) => {
            e.stopPropagation();
            document.querySelectorAll('.custom-dropdown.is-open').forEach(other => {
              if (other !== dropdown) {
                if (window.FishDropdownPortal) window.FishDropdownPortal.dockBack(other);
                other.classList.remove('is-open', 'is-dropup');
                const otherCat = other.closest('.settings-category, .effects-card');
                if (otherCat) otherCat.classList.remove('has-dropdown-open');
              }
            });
            const willOpen = !dropdown.classList.contains('is-open');
            dropdown.classList.toggle('is-open', willOpen);
            trigger.setAttribute('aria-expanded', String(willOpen));
            const cat = dropdown.closest('.settings-category, .effects-card');
            if (cat) cat.classList.toggle('has-dropdown-open', willOpen);
            if (window.FishDropdownPortal) {
              window.FishDropdownPortal.sync(dropdown);
            }
          });
        }

        items.forEach(item => {
          item.addEventListener('click', (e) => {
            e.stopPropagation();
            const val = item.dataset.val;
            dropdown.dataset.value = val;
            if (label) label.textContent = item.textContent;
            items.forEach(i => i.classList.remove('is-selected'));
            item.classList.add('is-selected');
            if (window.FishDropdownPortal) window.FishDropdownPortal.dockBack(dropdown);
            dropdown.classList.remove('is-open', 'is-dropup');
            if (trigger) trigger.setAttribute('aria-expanded', 'false');
            const cat = dropdown.closest('.settings-category, .effects-card');
            if (cat) cat.classList.remove('has-dropdown-open');
            if (typeof updateProjectSettingsSummaries === 'function') {
              updateProjectSettingsSummaries();
            }
          });
        });
      });

      // Close custom dropdowns on outside click
      document.addEventListener('click', (e) => {
        if (e && e.target && e.target.closest && e.target.closest('.custom-dropdown-menu.is-portal-open')) return;
        document.querySelectorAll('.custom-dropdown.is-open').forEach(dropdown => {
          if (window.FishDropdownPortal) window.FishDropdownPortal.dockBack(dropdown);
          dropdown.classList.remove('is-open', 'is-dropup');
          const trigger = dropdown.querySelector('.custom-dropdown-trigger');
          if (trigger) trigger.setAttribute('aria-expanded', 'false');
          const c = dropdown.closest('.settings-category, .effects-card');
          if (c) c.classList.remove('has-dropdown-open');
        });
      });

      // 2. Aspect Ratio Visual Frames
      document.querySelectorAll('.modal-aspect-grid').forEach(grid => {
        grid.addEventListener('click', (e) => {
          const frame = e.target.closest('.aspect-ratio-frame');
          if (!frame) return;
          grid.querySelectorAll('.aspect-ratio-frame').forEach(f => f.classList.remove('is-selected'));
          frame.classList.add('is-selected');

          const isSettings = grid.id === 'settings-options-aspect-ratio';
          const containerId = isSettings ? 'settings-container-resolution' : 'container-resolution';
          if (typeof window.toggleResolutionUI === 'function') {
            window.toggleResolutionUI(containerId, frame.dataset.val);
          }
          if (typeof updateProjectSettingsSummaries === 'function') {
            updateProjectSettingsSummaries();
          }
        });
      });

      // 3. Color Swatches
      document.querySelectorAll('.modal-color-swatches').forEach(row => {
        row.addEventListener('click', (e) => {
          const swatch = e.target.closest('.modal-color-swatch');
          if (!swatch) return;
          row.querySelectorAll('.modal-color-swatch').forEach(s => s.classList.remove('is-selected'));
          swatch.classList.add('is-selected');
        });
        // Custom background swatch: universal FishColorPicker popover (above the modal)
        row.addEventListener('click', (e) => {
          const custom = e.target.closest('.swatch-custom');
          if (!custom || !window.FishColorPicker || typeof window.FishColorPicker.open !== 'function') return;
          const apply = (hex) => {
            if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return;
            custom.dataset.val = hex;
            custom.style.backgroundColor = hex;
            custom.classList.add('is-picked');
            row.querySelectorAll('.modal-color-swatch').forEach(s => s.classList.remove('is-selected'));
            custom.classList.add('is-selected');
          };
          window.FishColorPicker.open({
            anchor: custom,
            color: (/^#[0-9a-f]{6}$/i.test(custom.dataset.val || '') ? custom.dataset.val : '#ffffff'),
            onChange: (hex) => apply(hex),
            onCommit: (hex) => apply(hex),
            onClose: () => {
              const pop = document.getElementById('popover-color-picker');
              if (pop) pop.style.zIndex = '';
            }
          });
          const pop = document.getElementById('popover-color-picker');
          if (pop) pop.style.zIndex = '10002';
        });
      });

      // 4. Settings Category Accordion Expand/Collapse Toggles (Capture phase to bypass modal-card stopPropagation)
      document.addEventListener('click', (e) => {
        const header = e.target.closest('.settings-category-header');
        if (!header) return;
        const category = header.closest('.settings-category');
        if (!category) return;
        const isCollapsed = category.classList.toggle('is-collapsed');
        header.setAttribute('aria-expanded', String(!isCollapsed));
        if (isCollapsed) {
          category.classList.remove('has-dropdown-open');
          category.querySelectorAll('.custom-dropdown.is-open').forEach(d => {
            d.classList.remove('is-open');
            const trig = d.querySelector('.custom-dropdown-trigger');
            if (trig) trig.setAttribute('aria-expanded', 'false');
          });
        }
      }, true);

      // 4. Grid overlay button live redraw & persistence
      const gridBtn = document.getElementById('editor-icon-grid');
      if (gridBtn) {
        gridBtn.addEventListener('click', () => {
          gridBtn.classList.toggle('is-active');
          const isActive = gridBtn.classList.contains('is-active');
          try {
            localStorage.setItem('oft_more_settings_grid', isActive ? 'true' : 'false');
          } catch (err) {}
          if (window.CanvasOverlay) {
            window.CanvasOverlay.syncSize();
            window.CanvasOverlay.redraw();
          }
          const canvas = document.getElementById('editor-active-canvas');
          if (canvas) {
            renderCanvasFrame(canvas, currentProjectState.bgColor, canvas.width, canvas.height);
          }
        });
      }

      // 5. Speed Draft Mode button (Display-Adaptive Draft Resolution toggle & persistence)
      const draftBtn = document.getElementById('editor-icon-low-quality');
      if (draftBtn) {
        try {
          if (localStorage.getItem('oft_more_settings_draft') === 'true') {
            draftBtn.classList.add('is-active');
            const initScale = (typeof window.getAdaptiveDraftScale === 'function') ? window.getAdaptiveDraftScale() : 0.5;
            window._adaptiveDraftState = { scale: initScale, emaMs: 8.0, fastStreak: 0 };
            window._currentAdaptiveDraftScale = initScale;
            if (window.PreviewCacheManager) {
              window.PreviewCacheManager.setDraftMode(true);
            }
          }
        } catch (_) {}
        draftBtn.addEventListener('click', () => {
          draftBtn.classList.toggle('is-active');
          const isActive = draftBtn.classList.contains('is-active');
          try {
            localStorage.setItem('oft_more_settings_draft', isActive ? 'true' : 'false');
          } catch (err) {}
          if (window.PreviewCacheManager) {
            window.PreviewCacheManager.setDraftMode(isActive);
            window.PreviewCacheManager.clearAll('all');
          }
          if (typeof fitPreviewCanvasBox === 'function') {
            fitPreviewCanvasBox();
          }
          updatePreviewCanvas();
          const nextScale = isActive
            ? ((typeof window.getAdaptiveDraftScale === 'function') ? window.getAdaptiveDraftScale() : 0.5)
            : 1.0;
          window._adaptiveDraftState = { scale: nextScale, emaMs: 8.0, fastStreak: 0 };
          window._currentAdaptiveDraftScale = nextScale;
          redrawComposition('draftToggle', true);
        });
      }

      // 6. Global Motion Blur button live redraw & persistence
      const globalMbBtn = document.getElementById('editor-icon-motion-blur');
      if (globalMbBtn) {
        globalMbBtn.addEventListener('click', () => {
          globalMbBtn.classList.toggle('is-active');
          const isActive = globalMbBtn.classList.contains('is-active');
          const targetState = currentActivePrecomp || currentProjectState;
          targetState.motionBlur = targetState.motionBlur || {};
          targetState.motionBlur.enabled = isActive;
          try {
            localStorage.setItem('oft_global_motion_blur', String(isActive));
          } catch (_) {}
          if (typeof redrawComposition === 'function') {
            redrawComposition('globalMotionBlurToggle');
          }
          if (typeof saveCurrentProjectLayers === 'function') {
            saveCurrentProjectLayers(true);
          }
        });
      }

      // 7. Magnet Snapping button live toggle & persistence
      const magnetBtn = document.getElementById('editor-icon-magnet');
      if (magnetBtn) {
        if (window.isTimelineSnapEnabled === undefined) {
          try {
            const savedSnap = localStorage.getItem('oft_timeline_snap_enabled');
            window.isTimelineSnapEnabled = savedSnap !== null ? (savedSnap === 'true') : true;
          } catch (_) {
            window.isTimelineSnapEnabled = true;
          }
        }
        magnetBtn.classList.toggle('is-active', window.isTimelineSnapEnabled !== false);
        magnetBtn.addEventListener('click', () => {
          window.isTimelineSnapEnabled = !window.isTimelineSnapEnabled;
          try {
            localStorage.setItem('oft_timeline_snap_enabled', String(window.isTimelineSnapEnabled));
          } catch (_) {}
          document.querySelectorAll('#editor-icon-magnet, #editor-btn-magnet').forEach(btn => {
            btn.classList.toggle('is-active', window.isTimelineSnapEnabled);
            btn.setAttribute('title', window.isTimelineSnapEnabled ? 'Snapping Enabled' : 'Snapping Disabled');
          });
          if (!window.isTimelineSnapEnabled && typeof window.hideTimelineSnapGuide === 'function') {
            window.hideTimelineSnapGuide();
          }
        });
      }
    });
})();

