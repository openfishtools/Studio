/**
 * FishTools Studio - Background Removal Engine (AI Matting)
 * 
 * Supports:
 * 1. Single-frame photo matting (MediaPipe / Selfie Segmenter ~1MB)
 * 2. Multi-frame video image sequence matting with RobustVideoMatting (RVM ~15MB)
 *    using recurrent temporal states (r1, r2, r3, r4) for flicker-free video.
 * 3. ONNX Runtime Web (WebGPU -> WebGL -> WASM CPU fallback).
 * 4. Cache API persistence for model weights (zero redundant downloads).
 * 5. Non-blocking UI background queue with real-time progress callbacks.
 * 6. Non-blocking fallback rendering (renders raw footage until frames are ready).
 */

(function(window) {
  'use strict';

  const ORT_SOURCES = [
    'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.17.3/dist/ort.all.min.js',
    'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.17.3/dist/ort.webgpu.min.js',
    'https://unpkg.com/onnxruntime-web@1.17.3/dist/ort.webgpu.min.js'
  ];

  const MODEL_META = {
    rvm_mobilenetv3: {
      id: 'rvm_mobilenetv3',
      label: 'RobustVideoMatting (~15MB)',
      file: 'rvm_mobilenetv3_fp32.onnx',
      url: 'https://huggingface.co/cutefishae/resource-cutefish/resolve/main/models/rvm_mobilenetv3_fp32.onnx',
      type: 'rvm',
      w: 512,
      h: 512
    },
    mediapipe_multiclass: {
      id: 'mediapipe_multiclass',
      label: 'MediaPipe Selfie Multiclass (~16MB)',
      file: 'selfie_multiclass_256x256.tflite',
      url: 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite',
      type: 'mediapipe_multiclass',
      w: 256,
      h: 256
    },
    rmbg14_q8: {
      id: 'rmbg14_q8',
      label: 'BRIA RMBG-1.4 Quantized (~42MB)',
      file: 'rmbg14_model_quantized.onnx',
      url: 'https://huggingface.co/briaai/RMBG-1.4/resolve/main/onnx/model_quantized.onnx',
      type: 'rmbg',
      w: 1024,
      h: 1024
    }
  };

  const HF_BASE_URL = 'https://huggingface.co/cutefishae/resource-cutefish/resolve/main/models';
  const CACHE_NAME = 'fish-ai-models-v1';
  const DB_NAME = 'FishMattingCacheDB';
  const DB_VERSION = 1;
  const STORE_FRAMES = 'matting_frames';

  function yieldToUI(delayMs = 20) {
    if (typeof window !== 'undefined' && (window.isTimelinePlaying || window._isScrubbingTimeline)) {
      return new Promise(resolve => setTimeout(resolve, 60));
    }
    return new Promise(resolve => setTimeout(resolve, delayMs));
  }

  function smoothstepAlpha(raw) {
    if (raw <= 0.15) return 0.0;
    if (raw >= 0.70) return 1.0;
    const t = (raw - 0.15) / 0.55;
    return t * t * (3.0 - 2.0 * t);
  }

  class BgRemovalEngine {
    constructor() {
      this._ortPromise = null;
      this._sessions = new Map(); // modelId:device -> session
      this._activeTasks = new Map(); // taskId -> TaskInfo
      this._taskQueue = [];
      this._isQueueRunning = false;
      this._progressListeners = new Set();
      this._failedSources = new Map(); // `${sourceKey}|${modelId}` -> errMsg

      // RAM/VRAM Caches:
      // Photo: sourceKey -> ImageBitmap
      this._photoCutoutCache = new Map();
      // Video: sourceKey -> Map<frameIdx, ImageBitmap> (bounded LRU in VRAM, spilled over to IndexedDB)
      this._videoFrameCache = new Map();
      this._persistedVideoFrames = new Map(); // sourceKey -> Set<frameIdx>
      this._inflightVideoHydrations = new Set();
      const isMobileEnv = (typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || ''));
      this._maxHotVideoBitmaps = isMobileEnv ? 90 : 240;
      this._totalHotVideoBitmaps = 0;
      this._spillCanvas = null;
      this._spillCtx = null;

      this._dbPromise = this._openDB();
    }

    _openDB() {
      if (typeof window === 'undefined' || !window.indexedDB) return Promise.resolve(null);
      return new Promise(resolve => {
        try {
          const req = indexedDB.open(DB_NAME, DB_VERSION);
          req.onupgradeneeded = (e) => {
            const db = e.target.result;
            if (!db.objectStoreNames.contains(STORE_FRAMES)) {
              const store = db.createObjectStore(STORE_FRAMES, { keyPath: 'key' });
              store.createIndex('sourceKey', 'sourceKey', { unique: false });
            }
          };
          req.onsuccess = (e) => resolve(e.target.result);
          req.onerror = () => resolve(null);
        } catch (_) {
          resolve(null);
        }
      });
    }

    async ensureOnnxRuntime() {
      if (typeof window.ort !== 'undefined' && window.ort.InferenceSession) {
        if (window.ort.env && window.ort.env.wasm && !window.ort.env.wasm.wasmPaths) {
          window.ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.17.3/dist/';
          window.ort.env.wasm.numThreads = 1;
        }
        return true;
      }
      if (!this._ortPromise) {
        this._ortPromise = new Promise((resolve, reject) => {
          let idx = 0;
          const tryNext = () => {
            if (idx >= ORT_SOURCES.length) {
              this._ortPromise = null;
              reject(new Error('ONNX Runtime Web failed to load from CDN.'));
              return;
            }
            const s = document.createElement('script');
            s.src = ORT_SOURCES[idx++];
            s.async = true;
            s.onload = () => {
              setTimeout(() => {
                if (typeof window.ort !== 'undefined' && window.ort.InferenceSession) {
                  if (window.ort.env && window.ort.env.wasm) {
                    window.ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.17.3/dist/';
                    window.ort.env.wasm.numThreads = 1;
                  }
                  resolve(true);
                } else {
                  tryNext();
                }
              }, 10);
            };
            s.onerror = () => tryNext();
            document.head.appendChild(s);
          };
          tryNext();
        });
      }
      return this._ortPromise;
    }

    async _fetchModelBuffer(fileOrUrl, onProgress) {
      const url = fileOrUrl.startsWith('http') ? fileOrUrl : `${HF_BASE_URL}/${fileOrUrl}`;
      // Check CacheStorage first
      if (typeof window !== 'undefined' && 'caches' in window) {
        try {
          const cache = await caches.open(CACHE_NAME);
          const cachedResp = await cache.match(url);
          if (cachedResp) {
            return await cachedResp.arrayBuffer();
          }
        } catch (_) {}
      }

      // Download model online
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`Model not found at: ${url}`);

      const contentLength = resp.headers.get('content-length');
      const total = contentLength ? parseInt(contentLength, 10) : 0;
      let loaded = 0;

      let buffer;
      if (resp.body && total > 0 && typeof ReadableStream !== 'undefined') {
        const reader = resp.body.getReader();
        const chunks = [];
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          loaded += value.length;
          if (onProgress && total > 0) {
            onProgress(Math.round((loaded / total) * 100));
          }
        }
        const totalArr = new Uint8Array(loaded);
        let offset = 0;
        for (const chunk of chunks) {
          totalArr.set(chunk, offset);
          offset += chunk.length;
        }
        buffer = totalArr.buffer;
      } else {
        buffer = await resp.arrayBuffer();
      }

      // Store in CacheStorage
      if (typeof window !== 'undefined' && 'caches' in window) {
        try {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(url, new Response(buffer.slice(0), {
            headers: { 'Content-Type': 'application/octet-stream' }
          }));
        } catch (_) {}
      }

      return buffer;
    }

    async getSession(modelId = 'rvm_mobilenetv3', preferredDevice = 'gpu', onModelDownloadProgress) {
      const meta = MODEL_META[modelId] || MODEL_META.rvm_mobilenetv3;
      const cacheKey = `${modelId}:${preferredDevice}`;
      if (this._sessions.has(cacheKey)) {
        return this._sessions.get(cacheKey);
      }

      if (meta.type === 'mediapipe_multiclass') {
        const visionModule = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs');
        const { FilesetResolver, ImageSegmenter } = visionModule;
        const vision = await FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm');
        if (onModelDownloadProgress) onModelDownloadProgress(50);
        const segmenter = await ImageSegmenter.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: meta.url,
            delegate: 'GPU'
          },
          runningMode: 'IMAGE',
          outputCategoryMask: false,
          outputConfidenceMasks: true
        });
        if (onModelDownloadProgress) onModelDownloadProgress(100);

        const sessionObj = { segmenter, activeEP: 'webgl2', meta, recurrentStates: null };
        this._sessions.set(cacheKey, sessionObj);
        return sessionObj;
      }

      await this.ensureOnnxRuntime();
      const targetUrl = meta.url || meta.file;
      const buffer = await this._fetchModelBuffer(targetUrl, onModelDownloadProgress);
      const modelBytes = new Uint8Array(buffer.slice(0));

      let epList = [];
      if (preferredDevice === 'cpu' || meta.type === 'rmbg' || meta.type === 'rvm') {
        epList = ['wasm'];
      } else {
        epList = ['webgpu', 'webgl', 'wasm'];
      }

      let session = null;
      let activeEP = 'wasm';

      for (const ep of epList) {
        try {
          session = await window.ort.InferenceSession.create(modelBytes, {
            executionProviders: [ep],
            graphOptimizationLevel: 'all'
          });
          activeEP = typeof ep === 'string' ? ep : ep.name;
          break;
        } catch (_) {}
      }

      if (!session) {
        session = await window.ort.InferenceSession.create(modelBytes, {
          executionProviders: ['wasm']
        });
        activeEP = 'wasm';
      }

      const sessionObj = { session, activeEP, meta, recurrentStates: null };
      this._sessions.set(cacheKey, sessionObj);
      return sessionObj;
    }

    /**
     * Segment a single image/canvas/bitmap using specified model.
     * Returns an alpha mask canvas.
     */
    async segmentSource(srcLike, modelId = 'rvm_mobilenetv3', sessionObj = null) {
      if (!sessionObj) {
        sessionObj = await this.getSession(modelId);
      }
      const { session, meta } = sessionObj;

      const srcW = srcLike.videoWidth || srcLike.naturalWidth || srcLike.width;
      const srcH = srcLike.videoHeight || srcLike.naturalHeight || srcLike.height;
      if (!srcW || !srcH) throw new Error('Invalid source dimensions.');

      // 1. MediaPipe Selfie Multiclass (WebGL GPU Delegate)
      if (meta.type === 'mediapipe_multiclass') {
        const result = sessionObj.segmenter.segment(srcLike);
        const masks = result.confidenceMasks;
        const maskW = masks[0].width;
        const maskH = masks[0].height;
        const area = maskW * maskH;
        const cMasks = masks.map(m => m.getAsFloat32Array());
        const alphaData = new Float32Array(area);

        // Argmax / Winner-take-all: 0=bg, 1=hair, 2=body, 3=face, 4=clothes, 5=others
        for (let i = 0; i < area; i++) {
          let bestClass = 0;
          let bestConf = cMasks[0][i];
          for (let c = 1; c < 6; c++) {
            if (cMasks[c][i] > bestConf) {
              bestConf = cMasks[c][i];
              bestClass = c;
            }
          }
          alphaData[i] = bestClass > 0 ? 1.0 : 0.0;
        }
        result.close();

        const maskCanvas = document.createElement('canvas');
        maskCanvas.width = maskW;
        maskCanvas.height = maskH;
        const mctx = maskCanvas.getContext('2d');
        const maskImgData = mctx.createImageData(maskW, maskH);
        for (let i = 0; i < area; i++) {
          const v = Math.round(alphaData[i] * 255);
          maskImgData.data[i * 4] = 255;
          maskImgData.data[i * 4 + 1] = 255;
          maskImgData.data[i * 4 + 2] = 255;
          maskImgData.data[i * 4 + 3] = v;
        }
        mctx.putImageData(maskImgData, 0, 0);
        return maskCanvas;
      }

      // 2. BRIA RMBG-1.4 Quantized (HD 1024x1024)
      if (meta.type === 'rmbg') {
        const inferW = 1024;
        const inferH = 1024;
        const inputCanvas = document.createElement('canvas');
        inputCanvas.width = inferW;
        inputCanvas.height = inferH;
        const ictx = inputCanvas.getContext('2d', { willReadFrequently: true });
        ictx.imageSmoothingEnabled = true;
        ictx.imageSmoothingQuality = 'high';
        ictx.drawImage(srcLike, 0, 0, inferW, inferH);

        const imgData = ictx.getImageData(0, 0, inferW, inferH).data;
        const totalPixels = inferW * inferH;
        const floatData = new Float32Array(3 * totalPixels);
        const inv255 = 1.0 / 255.0;
        for (let i = 0, p = 0; i < totalPixels; i++, p += 4) {
          floatData[i] = (imgData[p] * inv255) - 0.5;
          floatData[totalPixels + i] = (imgData[p + 1] * inv255) - 0.5;
          floatData[2 * totalPixels + i] = (imgData[p + 2] * inv255) - 0.5;
        }

        const inputTensor = new window.ort.Tensor('float32', floatData, [1, 3, inferH, inferW]);
        const results = await session.run({ [session.inputNames[0]]: inputTensor });
        const outTensor = results[session.outputNames[0]];
        const rawData = outTensor.data;

        let minV = Infinity, maxV = -Infinity;
        for (let i = 0; i < totalPixels; i++) {
          const v = rawData[i];
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
        const range = (maxV - minV) || 1.0;

        const maskCanvas = document.createElement('canvas');
        maskCanvas.width = inferW;
        maskCanvas.height = inferH;
        const mctx = maskCanvas.getContext('2d');
        const maskImgData = mctx.createImageData(inferW, inferH);
        for (let i = 0; i < totalPixels; i++) {
          const a = Math.max(0, Math.min(1, (rawData[i] - minV) / range));
          const v = Math.round(a * 255);
          maskImgData.data[i * 4] = 255;
          maskImgData.data[i * 4 + 1] = 255;
          maskImgData.data[i * 4 + 2] = 255;
          maskImgData.data[i * 4 + 3] = v;
        }
        mctx.putImageData(maskImgData, 0, 0);
        return maskCanvas;
      }

      let inferW = meta.w;
      let inferH = meta.h;
      if (meta.type === 'rvm') {
        // Capping max dimension to 512px drops tensor size by 14x, speeding up RVM from ~4000ms down to ~50ms
        const maxDim = 512;
        let scale = 1;
        if (srcW > maxDim || srcH > maxDim) {
          scale = maxDim / Math.max(srcW, srcH);
        }
        inferW = Math.max(256, Math.round((srcW * scale) / 64) * 64);
        inferH = Math.max(256, Math.round((srcH * scale) / 64) * 64);
      }

      const inputCanvas = document.createElement('canvas');
      inputCanvas.width = inferW;
      inputCanvas.height = inferH;
      const ictx = inputCanvas.getContext('2d', { willReadFrequently: true });
      ictx.imageSmoothingEnabled = true;
      ictx.imageSmoothingQuality = 'high';
      ictx.drawImage(srcLike, 0, 0, inferW, inferH);

      const imgData = ictx.getImageData(0, 0, inferW, inferH).data;
      const totalPixels = inferW * inferH;
      const floatData = new Float32Array(3 * totalPixels);

      if (meta.type === 'modnet') {
        const inv127 = 1.0 / 127.5;
        for (let i = 0, p = 0; i < totalPixels; i++, p += 4) {
          floatData[i] = imgData[p] * inv127 - 1.0;
          floatData[totalPixels + i] = imgData[p + 1] * inv127 - 1.0;
          floatData[2 * totalPixels + i] = imgData[p + 2] * inv127 - 1.0;
        }
      } else {
        const inv255 = 1.0 / 255.0;
        for (let i = 0, p = 0; i < totalPixels; i++, p += 4) {
          floatData[i] = imgData[p] * inv255;
          floatData[totalPixels + i] = imgData[p + 1] * inv255;
          floatData[2 * totalPixels + i] = imgData[p + 2] * inv255;
        }
      }

      const inputTensor = new window.ort.Tensor('float32', floatData, [1, 3, inferH, inferW]);
      const feeds = {};

      if (meta.type === 'rvm') {
        feeds['src'] = inputTensor;
        if (!sessionObj.recurrentStates) {
          sessionObj.recurrentStates = {
            r1: new window.ort.Tensor('float32', new Float32Array([0]), [1, 1, 1, 1]),
            r2: new window.ort.Tensor('float32', new Float32Array([0]), [1, 1, 1, 1]),
            r3: new window.ort.Tensor('float32', new Float32Array([0]), [1, 1, 1, 1]),
            r4: new window.ort.Tensor('float32', new Float32Array([0]), [1, 1, 1, 1])
          };
        }
        feeds['r1i'] = sessionObj.recurrentStates.r1;
        feeds['r2i'] = sessionObj.recurrentStates.r2;
        feeds['r3i'] = sessionObj.recurrentStates.r3;
        feeds['r4i'] = sessionObj.recurrentStates.r4;
        feeds['downsample_ratio'] = new window.ort.Tensor('float32', new Float32Array([0.25]), [1]);
      } else {
        feeds[session.inputNames[0]] = inputTensor;
      }

      const results = await session.run(feeds);
      let alphaData = null;
      let maskW = inferW;
      let maskH = inferH;

      if (meta.type === 'rvm') {
        const phaKey = Object.keys(results).find(k => k.toLowerCase().includes('pha')) || 'pha';
        const phaTensor = results[phaKey];
        const rawPha = phaTensor.data;
        maskW = phaTensor.dims[3] || inferW;
        maskH = phaTensor.dims[2] || inferH;
        alphaData = rawPha.subarray(0, maskW * maskH);

        if (results['r1o']) {
          sessionObj.recurrentStates = {
            r1: results['r1o'],
            r2: results['r2o'],
            r3: results['r3o'],
            r4: results['r4o']
          };
        }
      } else if (meta.type === 'modnet') {
        const outKey = session.outputNames[0];
        const rawData = results[outKey].data;
        maskW = inferW;
        maskH = inferH;
        alphaData = new Float32Array(maskW * maskH);
        for (let i = 0; i < alphaData.length; i++) {
          alphaData[i] = smoothstepAlpha(rawData[i]);
        }
      } else {
        const outKey = session.outputNames[0];
        const outTensor = results[outKey];
        const rawData = outTensor.data;
        maskW = outTensor.dims[outTensor.dims.length - 1] || inferW;
        maskH = outTensor.dims[outTensor.dims.length - 2] || inferH;
        const area = maskW * maskH;
        alphaData = new Float32Array(area);
        if (outTensor.dims[1] === 2) {
          for (let i = 0; i < area; i++) {
            alphaData[i] = smoothstepAlpha(1.0 / (1.0 + Math.exp(rawData[i] - rawData[area + i])));
          }
        } else {
          for (let i = 0; i < area; i++) {
            alphaData[i] = smoothstepAlpha(rawData[i]);
          }
        }
      }

      // Generate Mask Canvas
      const maskCanvas = document.createElement('canvas');
      maskCanvas.width = maskW;
      maskCanvas.height = maskH;
      const mctx = maskCanvas.getContext('2d');
      const maskImgData = mctx.createImageData(maskW, maskH);
      for (let i = 0; i < maskW * maskH; i++) {
        const v = Math.max(0, Math.min(255, Math.round(alphaData[i] * 255)));
        maskImgData.data[i * 4] = 255;
        maskImgData.data[i * 4 + 1] = 255;
        maskImgData.data[i * 4 + 2] = 255;
        maskImgData.data[i * 4 + 3] = v;
      }
      mctx.putImageData(maskImgData, 0, 0);
      return maskCanvas;
    }

    /**
     * Composite source with alpha mask to produce a transparent canvas or ImageBitmap.
     */
    async compositeCutout(srcLike, maskCanvas) {
      const W = srcLike.videoWidth || srcLike.naturalWidth || srcLike.width;
      const H = srcLike.videoHeight || srcLike.naturalHeight || srcLike.height;

      const outCanvas = document.createElement('canvas');
      outCanvas.width = W;
      outCanvas.height = H;
      const octx = outCanvas.getContext('2d');

      // Draw source
      octx.drawImage(srcLike, 0, 0, W, H);
      // Destination-in mask
      octx.globalCompositeOperation = 'destination-in';
      octx.imageSmoothingEnabled = true;
      octx.imageSmoothingQuality = 'high';
      octx.drawImage(maskCanvas, 0, 0, W, H);
      octx.globalCompositeOperation = 'source-over';

      if (typeof createImageBitmap === 'function') {
        try {
          return await createImageBitmap(outCanvas);
        } catch (_) {}
      }
      return outCanvas;
    }

    /**
     * Check if a layer has Background Removal effect enabled.
     */
    isLayerMattingActive(layer) {
      if (!layer) return false;
      if (layer.removeBg === true) return true;
      if (Array.isArray(layer.effects)) {
        return layer.effects.some(e => {
          if (!e || e.disabled === true) return false;
          return e.type === 'remove_bg' || e.id === 'remove_bg' || (typeof e.id === 'string' && e.id.startsWith('fx_remove_bg'));
        });
      }
      return false;
    }

    getLayerMattingEffect(layer) {
      if (!layer || !Array.isArray(layer.effects)) return null;
      return layer.effects.find(e => {
        if (!e || e.disabled === true) return false;
        return e.type === 'remove_bg' || e.id === 'remove_bg' || (typeof e.id === 'string' && e.id.startsWith('fx_remove_bg'));
      }) || null;
    }

    /**
     * Get processed cutout ImageBitmap/Canvas for a photo layer (or null if pending).
     */
    getPhotoCutout(layer) {
      if (!layer) return null;
      if (layer._bgCutoutBitmap) return layer._bgCutoutBitmap;
      const key = layer.mediaId || layer.dataUrl || layer.id;
      if (this._photoCutoutCache.has(key)) {
        return this._photoCutoutCache.get(key);
      }
      if (layer.mediaId && this._photoCutoutCache.has(layer.mediaId)) {
        const bmp = this._photoCutoutCache.get(layer.mediaId);
        layer._bgCutoutBitmap = bmp;
        return bmp;
      }
      if (layer.dataUrl && this._photoCutoutCache.has(layer.dataUrl)) {
        const bmp = this._photoCutoutCache.get(layer.dataUrl);
        layer._bgCutoutBitmap = bmp;
        return bmp;
      }
      if (window.currentProjectState && Array.isArray(window.currentProjectState.layers)) {
        for (const l of window.currentProjectState.layers) {
          if (l && l !== layer) {
            const matchesMedia = (layer.mediaId && l.mediaId === layer.mediaId) || (layer.dataUrl && l.dataUrl === layer.dataUrl);
            if (matchesMedia && l._bgCutoutBitmap) {
              layer._bgCutoutBitmap = l._bgCutoutBitmap;
              this._photoCutoutCache.set(key, l._bgCutoutBitmap);
              return l._bgCutoutBitmap;
            }
          }
        }
      }
      if (!this._dbLoadingKeys) this._dbLoadingKeys = new Set();
      if (!this._dbLoadingKeys.has(key)) {
        this._dbLoadingKeys.add(key);
        this._loadPhotoCutoutFromDB(key, layer);
      }
      return null;
    }

    async _loadPhotoCutoutFromDB(key, layer) {
      if (!key) return;
      try {
        const db = await this._dbPromise;
        if (!db) return;
        const tx = db.transaction(STORE_FRAMES, 'readonly');
        const req = tx.objectStore(STORE_FRAMES).get(`photo_${key}`);
        req.onsuccess = async () => {
          if (req.result && req.result.blob) {
            try {
              const bmp = await createImageBitmap(req.result.blob);
              this._photoCutoutCache.set(key, bmp);
              if (layer) layer._bgCutoutBitmap = bmp;
              if (typeof window.redrawComposition === 'function') {
                window.redrawComposition('cutout-restored-from-db');
              }
              if (window.FishTemplateEditor && typeof window.FishTemplateEditor.renderFrame === 'function') {
                window.FishTemplateEditor.renderFrame();
              }
            } catch (_) {}
          }
        };
      } catch (_) {}
    }

    async _savePhotoCutoutToDB(key, bmpOrCanvas) {
      if (!key || !bmpOrCanvas) return;
      try {
        const db = await this._dbPromise;
        if (!db) return;
        let blob = null;
        if (typeof bmpOrCanvas.toBlob === 'function') {
          blob = await new Promise(resolve => bmpOrCanvas.toBlob(resolve, 'image/png'));
        } else {
          const c = document.createElement('canvas');
          c.width = bmpOrCanvas.width;
          c.height = bmpOrCanvas.height;
          const ctx = c.getContext('2d');
          ctx.drawImage(bmpOrCanvas, 0, 0);
          blob = await new Promise(resolve => c.toBlob(resolve, 'image/png'));
        }
        if (!blob) return;
        const tx = db.transaction(STORE_FRAMES, 'readwrite');
        tx.objectStore(STORE_FRAMES).put({
          key: `photo_${key}`,
          sourceKey: key,
          blob: blob,
          timestamp: Date.now()
        });
      } catch (_) {}
    }

    async _deletePhotoCutoutFromDB(key) {
      if (!key) return;
      try {
        const db = await this._dbPromise;
        if (!db) return;
        const tx = db.transaction(STORE_FRAMES, 'readwrite');
        tx.objectStore(STORE_FRAMES).delete(`photo_${key}`);
      } catch (_) {}
    }

    _storeHotVideoBitmap(sourceKey, frameIndex, bmp, persistToDB = true) {
      if (!sourceKey || !bmp) return;
      let cache = this._videoFrameCache.get(sourceKey);
      if (!cache) {
        cache = new Map();
        this._videoFrameCache.set(sourceKey, cache);
      }
      if (cache.has(frameIndex)) {
        const prev = cache.get(frameIndex);
        cache.delete(frameIndex);
        if (prev && prev !== bmp && typeof prev.close === 'function') {
          try { prev.close(); } catch (_) {}
        }
      } else {
        this._totalHotVideoBitmaps++;
      }
      cache.set(frameIndex, bmp);

      let pSet = this._persistedVideoFrames.get(sourceKey);
      if (!pSet) {
        pSet = new Set();
        this._persistedVideoFrames.set(sourceKey, pSet);
      }
      pSet.add(frameIndex);

      if (persistToDB) {
        this._saveVideoCutoutFrameToDB(sourceKey, frameIndex, bmp);
      }

      // Enforce global VRAM LRU cap across all matted video layers
      while (this._totalHotVideoBitmaps > this._maxHotVideoBitmaps) {
        let evicted = false;
        for (const [sKey, sMap] of this._videoFrameCache.entries()) {
          if (sMap.size === 0) continue;
          // Prefer evicting from streams other than the active insertion first if possible, else oldest key in map
          if (sKey === sourceKey && this._videoFrameCache.size > 1 && sMap.size <= Math.floor(this._maxHotVideoBitmaps / 2)) {
            continue;
          }
          const oldestIdx = sMap.keys().next().value;
          const victimBmp = sMap.get(oldestIdx);
          sMap.delete(oldestIdx);
          this._totalHotVideoBitmaps = Math.max(0, this._totalHotVideoBitmaps - 1);
          if (victimBmp && typeof victimBmp.close === 'function') {
            try { victimBmp.close(); } catch (_) {}
          }
          evicted = true;
          break;
        }
        if (!evicted) {
          const curMap = this._videoFrameCache.get(sourceKey);
          if (!curMap || curMap.size <= 1) break;
          const oldestIdx = curMap.keys().next().value;
          const victimBmp = curMap.get(oldestIdx);
          curMap.delete(oldestIdx);
          this._totalHotVideoBitmaps = Math.max(0, this._totalHotVideoBitmaps - 1);
          if (victimBmp && typeof victimBmp.close === 'function') {
            try { victimBmp.close(); } catch (_) {}
          }
        }
      }
    }

    async _saveVideoCutoutFrameToDB(sourceKey, frameIndex, bmp) {
      if (!sourceKey || !bmp || typeof document === 'undefined') return;
      try {
        const db = await this._dbPromise;
        if (!db) return;
        const w = bmp.width || 0;
        const h = bmp.height || 0;
        if (w <= 0 || h <= 0) return;
        if (!this._spillCanvas) {
          this._spillCanvas = (typeof OffscreenCanvas !== 'undefined')
            ? new OffscreenCanvas(w, h)
            : document.createElement('canvas');
          this._spillCtx = this._spillCanvas.getContext('2d');
        }
        if (this._spillCanvas.width !== w || this._spillCanvas.height !== h) {
          this._spillCanvas.width = w;
          this._spillCanvas.height = h;
        }
        this._spillCtx.clearRect(0, 0, w, h);
        this._spillCtx.drawImage(bmp, 0, 0);
        let blob = null;
        if (typeof this._spillCanvas.convertToBlob === 'function') {
          blob = await this._spillCanvas.convertToBlob({ type: 'image/webp', quality: 0.9 });
        } else if (typeof this._spillCanvas.toBlob === 'function') {
          blob = await new Promise(res => this._spillCanvas.toBlob(res, 'image/webp', 0.9));
        }
        if (!blob) return;
        const tx = db.transaction(STORE_FRAMES, 'readwrite');
        tx.objectStore(STORE_FRAMES).put({
          key: `vid_${sourceKey}_${frameIndex}`,
          sourceKey: sourceKey,
          frameIndex: frameIndex,
          blob: blob,
          timestamp: Date.now()
        });
      } catch (_) {}
    }

    async ensureVideoCutoutFrameReady(sourceKey, frameIndex) {
      if (!sourceKey || frameIndex === undefined || frameIndex === null) return null;
      const cache = this._videoFrameCache.get(sourceKey);
      if (cache && cache.has(frameIndex)) {
        const bmp = cache.get(frameIndex);
        cache.delete(frameIndex);
        cache.set(frameIndex, bmp);
        return bmp;
      }
      const dbKey = `vid_${sourceKey}_${frameIndex}`;
      if (this._inflightVideoHydrations.has(dbKey)) return null;
      this._inflightVideoHydrations.add(dbKey);
      try {
        const db = await this._dbPromise;
        if (!db) return null;
        const rec = await new Promise(resolve => {
          const tx = db.transaction(STORE_FRAMES, 'readonly');
          const req = tx.objectStore(STORE_FRAMES).get(dbKey);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        });
        if (rec && rec.blob && typeof createImageBitmap === 'function') {
          const bmp = await createImageBitmap(rec.blob);
          this._storeHotVideoBitmap(sourceKey, frameIndex, bmp, false);
          return bmp;
        }
      } catch (_) {
      } finally {
        this._inflightVideoHydrations.delete(dbKey);
      }
      return null;
    }

    _prefetchVideoWindowFromDB(sourceKey, startFrameIndex) {
      const pSet = this._persistedVideoFrames.get(sourceKey);
      if (!pSet) return;
      const cache = this._videoFrameCache.get(sourceKey);
      for (let offset = 0; offset <= 8; offset++) {
        const idx = startFrameIndex + offset;
        if (pSet.has(idx) && (!cache || !cache.has(idx))) {
          this.ensureVideoCutoutFrameReady(sourceKey, idx).then((bmp) => {
            if (bmp && offset === 0 && typeof window !== 'undefined' && !window.isExporting && !window.isTimelinePlaying && typeof window.redrawComposition === 'function') {
              window.redrawComposition('cutout-lru-hydrated');
            }
          });
        }
      }
    }

    async _deleteSourceFramesFromDB(sourceKey) {
      if (!sourceKey) return;
      try {
        const db = await this._dbPromise;
        if (!db) return;
        await new Promise((resolve) => {
          try {
            const tx = db.transaction(STORE_FRAMES, 'readwrite');
            const store = tx.objectStore(STORE_FRAMES);
            store.delete(`photo_${sourceKey}`);
            if (store.indexNames.contains('sourceKey')) {
              const idx = store.index('sourceKey');
              const req = idx.openKeyCursor(IDBKeyRange.only(sourceKey));
              req.onsuccess = (e) => {
                const cursor = e.target.result;
                if (cursor) {
                  store.delete(cursor.primaryKey);
                  cursor.continue();
                }
              };
            }
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
            tx.onabort = () => resolve();
          } catch (_) {
            resolve();
          }
        });
      } catch (_) {}
    }

    async _cleanupFailedTask(layer, sourceKey) {
      const keysToClean = new Set();
      if (sourceKey) keysToClean.add(sourceKey);
      if (layer) {
        delete layer._bgVideoDoneSig;
        delete layer._bgCutoutBitmap;
        delete layer._bgMaskCanvas;
        delete layer._bgSrcElement;
        layer._extractComplete = false;
        layer._extractProgress = 0;
        if (layer.mediaId) keysToClean.add(layer.mediaId);
        if (layer.fillMediaId) keysToClean.add(layer.fillMediaId);
        if (layer.dataUrl) keysToClean.add(layer.dataUrl);
        if (layer.id) keysToClean.add(layer.id);
      }
      if (this._dbLoadingKeys) {
        for (const k of keysToClean) this._dbLoadingKeys.delete(k);
      }
      for (const k of keysToClean) {
        const pBmp = this._photoCutoutCache.get(k);
        if (pBmp && typeof pBmp.close === 'function') {
          try { pBmp.close(); } catch (_) {}
        }
        this._photoCutoutCache.delete(k);

        const vMap = this._videoFrameCache.get(k);
        if (vMap) {
          for (const bmp of vMap.values()) {
            if (bmp && typeof bmp.close === 'function') {
              try { bmp.close(); } catch (_) {}
            }
            this._totalHotVideoBitmaps = Math.max(0, this._totalHotVideoBitmaps - 1);
          }
          vMap.clear();
          this._videoFrameCache.delete(k);
        }
        this._persistedVideoFrames.delete(k);
        await this._deleteSourceFramesFromDB(k);
      }
    }

    /**
     * Get processed cutout ImageBitmap for a specific video frame (or null if pending).
     */
    getVideoCutoutFrame(sourceKey, frameIndex) {
      if (!sourceKey) return null;
      const cache = this._videoFrameCache.get(sourceKey);
      if (cache && cache.has(frameIndex)) {
        const bmp = cache.get(frameIndex);
        // Touch LRU order in O(1)
        cache.delete(frameIndex);
        cache.set(frameIndex, bmp);
        return bmp;
      }
      const pSet = this._persistedVideoFrames.get(sourceKey);
      if (pSet && pSet.has(frameIndex)) {
        this._prefetchVideoWindowFromDB(sourceKey, frameIndex);
      }
      return null;
    }

    /**
     * Signature of the range/model a video matting pass covers (invalidates when trimmed / retimed / model swapped).
     */
    _videoDoneSig(layer, modelId) {
      const trCount = (layer.keyframes && Array.isArray(layer.keyframes.timeRemap)) ? layer.keyframes.timeRemap.length : 0;
      const spdCount = (layer.keyframes && Array.isArray(layer.keyframes.speed)) ? layer.keyframes.speed.length : 0;
      return `${modelId}|${layer.sourceOffsetSec || 0}|${layer.durationSec !== undefined ? layer.durationSec : layer.widthPx}|${layer.speed || 1}|${layer.speedMode || 'standard'}|${trCount}|${spdCount}`;
    }

    /**
     * Clear cached cutouts for a layer when model or footage is changed.
     */
    clearLayerCutouts(layer) {
      if (!layer) return;
      delete layer._bgVideoDoneSig;
      delete layer._bgCutoutBitmap;
      delete layer._bgMaskCanvas;
      delete layer._bgSrcElement;
      layer._bgRemovalError = null;
      layer._bgRemovalErrorSig = null;
      layer._extractComplete = false;
      layer._extractProgress = 0;
      const sourceKey = (layer.mediaId || layer.dataUrl || layer.id);
      for (const fKey of Array.from(this._failedSources.keys())) {
        if (
          (sourceKey && fKey.startsWith(sourceKey + '|')) ||
          (layer.mediaId && fKey.startsWith(layer.mediaId + '|')) ||
          (layer.id && fKey.startsWith(layer.id + '|'))
        ) {
          this._failedSources.delete(fKey);
        }
      }
      const releasePhotoKey = (k) => {
        if (!k) return;
        const bmp = this._photoCutoutCache.get(k);
        if (bmp && typeof bmp.close === 'function') {
          try { bmp.close(); } catch (_) {}
        }
        this._photoCutoutCache.delete(k);
        if (this._dbLoadingKeys) this._dbLoadingKeys.delete(k);
        this._deleteSourceFramesFromDB(k);
      };
      const releaseVideoKey = (k) => {
        if (!k) return;
        const vMap = this._videoFrameCache.get(k);
        if (vMap) {
          for (const bmp of vMap.values()) {
            if (bmp && typeof bmp.close === 'function') {
              try { bmp.close(); } catch (_) {}
            }
            this._totalHotVideoBitmaps = Math.max(0, this._totalHotVideoBitmaps - 1);
          }
          vMap.clear();
          this._videoFrameCache.delete(k);
        }
        this._persistedVideoFrames.delete(k);
        this._deleteSourceFramesFromDB(k);
      };

      releasePhotoKey(sourceKey);
      if (layer.mediaId) releasePhotoKey(layer.mediaId);
      if (layer.fillMediaId) releasePhotoKey(layer.fillMediaId);
      if (layer.dataUrl) releasePhotoKey(layer.dataUrl);
      if (layer.id) releasePhotoKey(layer.id);

      releaseVideoKey(sourceKey);
      if (layer.mediaId) releaseVideoKey(layer.mediaId);
    }

    /**
     * Add progress listener for UI updates.
     */
    addProgressListener(fn) {
      if (typeof fn === 'function') {
        this._progressListeners.add(fn);
        try {
          fn(Array.from(this._activeTasks.values()));
        } catch (_) {}
      }
    }

    removeProgressListener(fn) {
      this._progressListeners.delete(fn);
    }

    _notifyProgress() {
      const activeList = Array.from(this._activeTasks.values());
      for (const fn of this._progressListeners) {
        try {
          fn(activeList);
        } catch (_) {}
      }
    }

    getActiveTasks() {
      return Array.from(this._activeTasks.values());
    }

    hasPendingTasks() {
      return Array.from(this._activeTasks.values()).some(t => {
        return !t.cancelled && (t.status === 'queued' || t.status === 'processing' || (typeof t.status === 'string' && (t.status.startsWith('Download') || t.status === 'downloading_model')));
      });
    }

    cancelTask(taskId) {
      const task = this._activeTasks.get(taskId);
      if (task) {
        task.cancelled = true;
        task.status = 'cancelled';
        this._activeTasks.delete(taskId);
        if (task._layerRef || task.sourceKey) {
          this._cleanupFailedTask(task._layerRef || null, task.sourceKey || null).catch(() => {});
        }
        this._notifyProgress();
      }
    }

    /**
     * Main entry point: process a layer (Photo or Video sequence).
     */
    async processLayer(layer, force = false) {
      if (!layer) return;
      if (!this.isLayerMattingActive(layer) && !force) {
        layer._bgRemovalError = null;
        layer._bgRemovalErrorSig = null;
        return;
      }

      const isVideo = (layer.type === 'video');
      const sourceKey = (layer.mediaId || layer.dataUrl || layer.id);
      const eff = this.getLayerMattingEffect(layer);
      const modelId = (eff && (eff.model || (eff.params && eff.params.model))) || 'rvm_mobilenetv3';
      const errorSig = `${sourceKey}|${modelId}`;

      // Reset error state when explicitly forced (user toggled BG removal / switched model / retried)
      // or when model/source signature changed since the previous failure.
      if (force || (layer._bgRemovalErrorSig && layer._bgRemovalErrorSig !== errorSig)) {
        layer._bgRemovalError = null;
        layer._bgRemovalErrorSig = null;
        this._failedSources.delete(errorSig);
      }

      // Never re-queue endlessly every render frame if this (sourceKey, modelId) already failed
      if (!force && ((layer._bgRemovalError && (!layer._bgRemovalErrorSig || layer._bgRemovalErrorSig === errorSig)) || this._failedSources.has(errorSig))) {
        const prevErr = layer._bgRemovalError || this._failedSources.get(errorSig) || 'Processing failed';
        layer._bgRemovalError = prevErr;
        layer._bgRemovalErrorSig = errorSig;
        return;
      }

      // Check if already cached (bypass when forced)
      if (!force && !isVideo && this.getPhotoCutout(layer)) {
        return;
      }

      // Deduplicate: avoid queuing duplicate active task for same layer/source
      const isAlreadyRunning = Array.from(this._activeTasks.values()).some(t => {
        return !t.cancelled && (t.layerId === layer.id || t.sourceKey === sourceKey) &&
               (t.status === 'queued' || t.status === 'processing' || (typeof t.status === 'string' && (t.status.startsWith('Download') || t.status === 'downloading_model')));
      });
      if (isAlreadyRunning) return;

      if (this._taskQueue.some(item => !item.task.cancelled && (item.sourceKey === sourceKey || item.layer.id === layer.id))) {
        return;
      }

      // Remove any finished/errored tasks for this footage before adding fresh task so UI never duplicates
      Array.from(this._activeTasks.values()).forEach(t => {
        if (t.sourceKey === sourceKey || t.layerId === layer.id) {
          this._activeTasks.delete(t.id);
        }
      });

      const taskId = `task_${layer.id}_${Date.now()}`;

      // Video already fully matted for this exact range/model: the render loop calls processLayer()
      // every frame while a cutout is missing, so never re-queue a finished task.
      if (!force && isVideo && layer._extractComplete && layer._bgVideoDoneSig === this._videoDoneSig(layer, modelId)) return;

      let initialTotalFrames = 1;
      if (isVideo) {
        const fps = (window.currentProjectState && window.currentProjectState.fps) || 60;
        const pps = window.currentPixelsPerSecond || 80;
        const durSec = layer.durationSec !== undefined ? layer.durationSec : ((layer.widthPx || 400) / pps);
        initialTotalFrames = Math.max(1, Math.round(durSec * fps));
      }

      const task = {
        id: taskId,
        layerId: layer.id,
        _layerRef: layer,
        sourceKey: sourceKey,
        layerName: layer.name || (isVideo ? 'Video Clip' : 'Photo Layer'),
        type: isVideo ? 'video' : 'photo',
        thumbUrl: layer.thumbUrl || layer.mediaUrl || layer.dataUrl || '',
        status: 'queued',
        currentFrame: 0,
        totalFrames: initialTotalFrames,
        percent: 0,
        cancelled: false
      };

      this._activeTasks.set(taskId, task);
      this._notifyProgress();

      this._taskQueue.push({ task, layer, sourceKey, modelId });
      this._runQueue();
    }

    async _runQueue() {
      if (this._isQueueRunning) return;
      this._isQueueRunning = true;

      while (this._taskQueue.length > 0) {
        const item = this._taskQueue.shift();
        if (item.task.cancelled) {
          this._activeTasks.delete(item.task.id);
          continue;
        }

        item.task.status = 'processing';
        this._notifyProgress();

        // Critical: yield to requestAnimationFrame so browser paints the progress badge to DOM first
        await new Promise(r => requestAnimationFrame(() => setTimeout(r, 40)));
        await yieldToUI();

        try {
          if (item.task.type === 'video') {
            await this._processVideoTask(item);
          } else {
            await this._processPhotoTask(item);
          }
          if (!item.task.cancelled) {
            const okSig = `${item.sourceKey}|${item.modelId}`;
            this._failedSources.delete(okSig);
            item.layer._bgRemovalError = null;
            item.layer._bgRemovalErrorSig = null;
            item.task.status = 'done';
            item.task.percent = 100;
          }
        } catch (err) {
          const errMsg = (err && err.message) ? err.message : String(err || 'Processing error');
          const failSig = `${item.sourceKey}|${item.modelId}`;
          console.warn('[FishBgRemovalEngine] Task error:', err);
          item.task.status = 'error';
          item.task.error = errMsg;
          item.task.percent = 0;
          item.layer._extractComplete = false;
          item.layer._extractProgress = 0;
          item.layer._bgRemovalError = errMsg;
          item.layer._bgRemovalErrorSig = failSig;
          this._failedSources.set(failSig, errMsg);
          await this._cleanupFailedTask(item.layer, item.sourceKey);
          if (typeof window !== 'undefined' && typeof window.showEditorToast === 'function') {
            window.showEditorToast('AI Background Removal gagal: ' + errMsg, 4000, 'error');
          }
        }

        this._notifyProgress();
        // Remove completed task from active tasks after 4 seconds
        setTimeout(() => {
          this._activeTasks.delete(item.task.id);
          this._notifyProgress();
        }, 4000);

        if (typeof window.invalidatePreviewCacheForLayer === 'function') {
          window.invalidatePreviewCacheForLayer(item.layer);
        }
        if (window.PreviewCacheManager && typeof window.PreviewCacheManager.clear === 'function') {
          window.PreviewCacheManager.clear();
        }
        if (typeof window.redrawComposition === 'function') {
          window.redrawComposition('bg-removed-complete');
        }
        if (window.FishTemplateEditor && typeof window.FishTemplateEditor.renderFrame === 'function') {
          window.FishTemplateEditor.renderFrame();
        }
      }

      this._isQueueRunning = false;
    }

    async _processPhotoTask({ task, layer, sourceKey, modelId }) {
      task.status = 'downloading_model';
      this._notifyProgress();

      const sessionObj = await this.getSession(modelId, 'gpu', (pct) => {
        task.status = `Downloading model (${pct}%)`;
        this._notifyProgress();
      });

      task.status = 'processing';
      this._notifyProgress();

      // Retrieve source image
      let srcEl = null;
      if (layer._fillMediaImg && (layer._fillMediaImg.complete || layer._fillMediaImg instanceof ImageBitmap)) {
        srcEl = layer._fillMediaImg;
      } else if (window.layerMediaCache) {
        const cached = window.layerMediaCache.get(layer.id) || (layer.mediaId ? window.layerMediaCache.get(layer.mediaId) : null);
        if (cached && cached.el && (cached.el.complete || cached.isReady)) {
          srcEl = cached.el;
        }
      }

      if (!srcEl && typeof window.getOrLoadLayerMedia === 'function') {
        const m = window.getOrLoadLayerMedia(layer);
        if (m && m.el && (m.el.complete || m.isReady)) {
          srcEl = m.el;
        } else if (m && m.el) {
          await new Promise((resolve) => {
            if (m.el.complete && m.el.naturalWidth > 0) return resolve();
            m.el.addEventListener('load', resolve, { once: true });
            m.el.addEventListener('error', resolve, { once: true });
            setTimeout(resolve, 3000);
          });
          if (m.el.naturalWidth > 0) srcEl = m.el;
        }
      }

      if (!srcEl && (layer.dataUrl || layer.mediaUrl || layer.thumbUrl)) {
        const url = layer.dataUrl || layer.mediaUrl || layer.thumbUrl;
        srcEl = await new Promise((resolve) => {
          const img = new Image();
          if (!url.startsWith('blob:') && !url.startsWith('data:')) img.crossOrigin = 'anonymous';
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = url;
        });
      }

      if (!srcEl && (layer.mediaId || layer.fillMediaId) && window.FishDatabase && typeof window.FishDatabase.getMedia === 'function') {
        let tempPhotoUrl = null;
        try {
          const m = await window.FishDatabase.getMedia(layer.mediaId || layer.fillMediaId);
          if (m && (m.dataUrl || m.blob || m.thumbUrl)) {
            if (!m.dataUrl && m.blob) {
              tempPhotoUrl = URL.createObjectURL(m.blob);
            }
            const url = m.dataUrl || tempPhotoUrl || m.thumbUrl;
            srcEl = await new Promise((resolve) => {
              const img = new Image();
              if (!url.startsWith('blob:') && !url.startsWith('data:')) img.crossOrigin = 'anonymous';
              img.onload = () => resolve(img);
              img.onerror = () => resolve(null);
              img.src = url;
            });
          }
        } catch (_) {
        } finally {
          if (tempPhotoUrl) {
            try { URL.revokeObjectURL(tempPhotoUrl); } catch (_) {}
          }
        }
      }

      if (!srcEl) throw new Error('Could not resolve photo source image.');

      const maskCanvas = await this.segmentSource(srcEl, modelId, sessionObj);
      let cutout = null;
      try {
        cutout = await this.compositeCutout(srcEl, maskCanvas);
      } finally {
        if (maskCanvas) {
          maskCanvas.width = 1;
          maskCanvas.height = 1;
        }
      }
      if (!cutout) throw new Error('Failed to composite photo cutout.');

      layer._bgCutoutBitmap = cutout;
      this._photoCutoutCache.set(sourceKey, cutout);
      if (layer.mediaId) this._photoCutoutCache.set(layer.mediaId, cutout);
      if (layer.id) this._photoCutoutCache.set(layer.id, cutout);

      this._savePhotoCutoutToDB(sourceKey, cutout);
      if (layer.mediaId && layer.mediaId !== sourceKey) {
        this._savePhotoCutoutToDB(layer.mediaId, cutout);
      }
      if (layer.id && layer.id !== sourceKey) {
        this._savePhotoCutoutToDB(layer.id, cutout);
      }

      if (window.currentProjectState && Array.isArray(window.currentProjectState.layers)) {
        const syncCutouts = (layers) => {
          layers.forEach(l => {
            if (l.id === layer.id || (layer.mediaId && l.mediaId === layer.mediaId) || (sourceKey && (l.mediaId === sourceKey || l.dataUrl === sourceKey))) {
              l._bgCutoutBitmap = cutout;
            }
            if (Array.isArray(l.layers)) syncCutouts(l.layers);
          });
        };
        syncCutouts(window.currentProjectState.layers);
      }

      task.percent = 100;
      task.currentFrame = 1;
    }

    async _processVideoTask({ task, layer, sourceKey, modelId }) {
      task.status = 'downloading_model';
      this._notifyProgress();

      const sessionObj = await this.getSession(modelId, 'gpu', (pct) => {
        task.status = `Downloading model (${pct}%)`;
        this._notifyProgress();
      });

      task.status = 'processing';
      this._notifyProgress();

      // Get frame range from layer duration & fps
      const fps = (window.currentProjectState && window.currentProjectState.fps) || 60;
      const pps = window.currentPixelsPerSecond || 80;
      const startSec = layer.startSec !== undefined ? layer.startSec : ((layer.startPx || 0) / pps);
      const durSec = layer.durationSec !== undefined ? layer.durationSec : ((layer.widthPx || 400) / pps);
      const effSpeed = layer.speed || 1.0;

      const totalFramesToProcess = Math.max(1, Math.round(durSec * fps));
      task.totalFrames = totalFramesToProcess;

      let frameCache = this._videoFrameCache.get(sourceKey);
      if (!frameCache) {
        frameCache = new Map();
        this._videoFrameCache.set(sourceKey, frameCache);
      }

      // Resolve video URL for dedicated decoding element (or WebCodecs stream)
      let videoUrl = layer.dataUrl;
      let tempVideoUrl = null;
      if (!videoUrl && window.FishDatabase && window.currentProjectState && window.currentProjectState.id) {
        try {
          const medias = await window.FishDatabase.getProjectMedia(window.currentProjectState.id);
          let m = (medias || []).find(item => item.id === (layer.mediaId || sourceKey));
          if (!m && layer.name) m = (medias || []).find(item => item.name === layer.name);
          if (m) {
            if (m.dataUrl) videoUrl = m.dataUrl;
            else if (m.blob) {
              tempVideoUrl = URL.createObjectURL(m.blob);
              videoUrl = tempVideoUrl;
            }
          }
        } catch (_) {}
      }

      const vsm = (typeof window !== 'undefined') ? window.VideoStreamManager : null;
      const vsmKey = (vsm && vsm.isSupported) ? vsm.getSourceKey(layer) : '';
      const isNonMp4 = (typeof window !== 'undefined' && typeof window.isNonMp4FallbackContainer === 'function')
        ? window.isNonMp4FallbackContainer(layer)
        : false;
      let useVsm = false;
      if (vsm && vsm.isSupported && !isNonMp4 && vsmKey && videoUrl && !vsm.isFailed(vsmKey)) {
        useVsm = await vsm.ensureLoaded(vsmKey, videoUrl);
      }

      let decoderVideo = null;
      let offCanvas = null;
      let offCtx = null;

      try {
        if (!useVsm && !videoUrl) {
          throw new Error('Sumber video tidak ditemukan.');
        }

        if (!useVsm && videoUrl) {
          decoderVideo = document.createElement('video');
          decoderVideo.muted = true;
          decoderVideo.playsInline = true;
          decoderVideo.preload = 'auto';
          decoderVideo.style.cssText = 'position:fixed;bottom:0;right:0;width:32px;height:32px;opacity:0.01;pointer-events:none;z-index:-9999;';
          const mountPool = document.getElementById('editor-video-mount-pool') || document.body;
          mountPool.appendChild(decoderVideo);
          decoderVideo.src = videoUrl;

          await new Promise(resolve => {
            let ready = false;
            const onReady = () => { if (!ready) { ready = true; cleanup(); resolve(); } };
            const timer = setTimeout(() => { if (!ready) { ready = true; cleanup(); resolve(); } }, 2500);
            const cleanup = () => {
              clearTimeout(timer);
              decoderVideo.removeEventListener('loadedmetadata', onReady);
              decoderVideo.removeEventListener('loadeddata', onReady);
              decoderVideo.removeEventListener('canplay', onReady);
              decoderVideo.removeEventListener('error', onReady);
            };
            decoderVideo.addEventListener('loadedmetadata', onReady, { once: true });
            decoderVideo.addEventListener('loadeddata', onReady, { once: true });
            decoderVideo.addEventListener('canplay', onReady, { once: true });
            decoderVideo.addEventListener('error', onReady, { once: true });
          });

          if (decoderVideo.error || decoderVideo.readyState < 1) {
            throw new Error('Codec atau format video tidak dapat didekode.');
          }

          const vw = decoderVideo.videoWidth || layer.mediaWidth || 640;
          const vh = decoderVideo.videoHeight || layer.mediaHeight || 360;
          const maxDim = 960;
          const scale = Math.min(1, maxDim / Math.max(vw, vh));
          const targetW = Math.max(160, Math.round(vw * scale));
          const targetH = Math.max(90, Math.round(vh * scale));

          if (typeof OffscreenCanvas !== 'undefined') {
            offCanvas = new OffscreenCanvas(targetW, targetH);
          } else {
            offCanvas = document.createElement('canvas');
            offCanvas.width = targetW;
            offCanvas.height = targetH;
          }
          offCtx = offCanvas.getContext('2d', { willReadFrequently: true });
        }

        let segmentedCount = 0;
        let cachedCount = 0;
        let consecutiveErrors = 0;
        let lastSegError = null;

        // Process sequentially for temporal recurrent state stability
        for (let i = 0; i < totalFramesToProcess; i++) {
          if (task.cancelled) break;

          // If user is playing or scrubbing timeline, yield/pause so 60 FPS playback is completely smooth
          while (typeof window !== 'undefined' && (window.isTimelinePlaying || window._isScrubbingTimeline) && !task.cancelled) {
            await new Promise(r => setTimeout(r, 80));
          }
          if (task.cancelled) break;

          const timelineSec = startSec + (i / fps);
          let timeInClip = 0;
          if (typeof window !== 'undefined' && window.VideoCompEngine && typeof window.VideoCompEngine.computeLayerClipTime === 'function') {
            timeInClip = window.VideoCompEngine.computeLayerClipTime(layer, timelineSec, pps);
          } else if (effSpeed < 0) {
            timeInClip = Math.max(0, (layer.sourceOffsetSec || 0) + Math.max(0, (durSec - (i / fps)) * Math.abs(effSpeed)));
          } else {
            timeInClip = Math.max(0, (layer.sourceOffsetSec || 0) + (i / fps) * effSpeed);
          }
          const fIdx = Math.round(timeInClip * fps);

          // Skip if already extracted (either hot in VRAM or spilled to IndexedDB)
          const pSet = this._persistedVideoFrames.get(sourceKey);
          if (frameCache.has(fIdx) || (pSet && pSet.has(fIdx))) {
            cachedCount++;
            task.currentFrame = i + 1;
            task.percent = Math.round(((i + 1) / totalFramesToProcess) * 100);
            layer._extractProgress = (i + 1) / totalFramesToProcess;
            continue;
          }

          let rawFrame = null;
          let rawFrameOwned = false;
          if (useVsm && vsm && vsm.hasStream(vsmKey)) {
            // ownCopy: private bitmap that never enters the playback LRU (we close it ourselves below)
            rawFrame = await Promise.race([
              vsm.getFrameAsync(vsmKey, timeInClip, { isExport: false, ownCopy: true }),
              new Promise(resolve => setTimeout(() => resolve(null), 2000))
            ]);
            rawFrameOwned = !!rawFrame;
          }

          // Otherwise seek dedicated decoder video directly to exact timestamp as fallback
          if (!rawFrame && decoderVideo && decoderVideo.readyState >= 1) {
            const targetTime = Math.min(Math.max(0, (decoderVideo.duration || 3600) - 0.01), Math.max(0, timeInClip));
            await new Promise(resolve => {
              if (Math.abs(decoderVideo.currentTime - targetTime) < 0.003) return resolve(true);
              let resolved = false;
              const cleanup = () => {
                decoderVideo.removeEventListener('seeked', onSeek);
                decoderVideo.removeEventListener('error', onError);
              };
              const timer = setTimeout(() => {
                if (!resolved) { resolved = true; cleanup(); resolve(false); }
              }, 600);
              const onSeek = () => {
                if (resolved) return;
                resolved = true;
                clearTimeout(timer);
                cleanup();
                resolve(true);
              };
              const onError = () => {
                if (resolved) return;
                resolved = true;
                clearTimeout(timer);
                cleanup();
                resolve(false);
              };
              decoderVideo.addEventListener('seeked', onSeek, { once: true });
              decoderVideo.addEventListener('error', onError, { once: true });
              try { decoderVideo.currentTime = targetTime; } catch (_) { onError(); }
            });

            if (!decoderVideo.error && decoderVideo.videoWidth > 0) {
              if (offCtx && offCanvas) {
                offCtx.clearRect(0, 0, offCanvas.width, offCanvas.height);
                offCtx.drawImage(decoderVideo, 0, 0, offCanvas.width, offCanvas.height);
                rawFrame = offCanvas;
              } else {
                rawFrame = decoderVideo;
              }
            }
          }

          if (rawFrame) {
            let maskCanvas = null;
            try {
              maskCanvas = await this.segmentSource(rawFrame, modelId, sessionObj);
              const cutout = await this.compositeCutout(rawFrame, maskCanvas);
              if (!cutout) throw new Error('Cutout frame kosong');
              this._storeHotVideoBitmap(sourceKey, fIdx, cutout, true);
              segmentedCount++;
              consecutiveErrors = 0;
            } catch (segErr) {
              lastSegError = segErr;
              consecutiveErrors++;
              console.warn('[FishBgRemovalEngine] Frame segment error at', fIdx, segErr);
              const errLower = String(segErr || '').toLowerCase();
              if (
                consecutiveErrors >= 3 ||
                errLower.includes('memory') ||
                errLower.includes('abort') ||
                errLower.includes('out of bounds') ||
                errLower.includes('session')
              ) {
                throw segErr;
              }
            } finally {
              if (maskCanvas) {
                maskCanvas.width = 1;
                maskCanvas.height = 1;
              }
              if (rawFrameOwned && typeof rawFrame.close === 'function') {
                try { rawFrame.close(); } catch (_) {}
              }
            }
          } else {
            consecutiveErrors++;
            if (consecutiveErrors >= 5 && segmentedCount === 0 && cachedCount === 0) {
              throw new Error('Gagal mengekstrak frame video untuk AI Background Removal.');
            }
          }

          task.currentFrame = i + 1;
          task.percent = Math.min(99, Math.round(((i + 1) / totalFramesToProcess) * 100));
          task.status = `Frame ${task.currentFrame}/${task.totalFrames} (${task.percent}%)`;
          layer._extractProgress = Math.min(0.99, (i + 1) / totalFramesToProcess);

          // Notify progress every 2 frames or at completion
          if (i % 2 === 0 || i === totalFramesToProcess - 1) {
            this._notifyProgress();
          }

          // Selectively redraw composition to show live cutouts
          if (typeof window.redrawComposition === 'function' && (i % 6 === 0 || i === totalFramesToProcess - 1)) {
            window.redrawComposition('cutoutFrameReady');
          }

          // Yield to browser UI loop so scrubbing & playback remain 60 FPS smooth
          await yieldToUI(25);
        }

        if (task.cancelled) {
          await this._cleanupFailedTask(layer, sourceKey);
          return;
        }

        if ((segmentedCount + cachedCount) === 0 || (lastSegError && segmentedCount === 0)) {
          throw lastSegError || new Error('Tidak ada frame video yang berhasil diproses.');
        }

        layer._extractComplete = true;
        layer._extractProgress = 1;
        layer._bgVideoDoneSig = this._videoDoneSig(layer, modelId);
        task.percent = 100;
        task.status = 'done';
        this._notifyProgress();
        if (typeof window.redrawComposition === 'function') {
          window.redrawComposition('bgRemovalDone');
        }
      } finally {
        if (decoderVideo) {
          try {
            decoderVideo.pause();
            decoderVideo.removeAttribute('src');
            decoderVideo.load();
            if (decoderVideo.parentNode) decoderVideo.parentNode.removeChild(decoderVideo);
          } catch (_) {}
          decoderVideo = null;
        }
        if (offCanvas) {
          try {
            offCanvas.width = 1;
            offCanvas.height = 1;
          } catch (_) {}
          offCanvas = null;
          offCtx = null;
        }
        if (tempVideoUrl) {
          try { URL.revokeObjectURL(tempVideoUrl); } catch (_) {}
          tempVideoUrl = null;
        }
      }
    }
  }

  window.FishBgRemovalEngine = new BgRemovalEngine();
})(window);
