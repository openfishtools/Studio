/**
 * OpenFishTools Studio - On-Demand Vendor Script Loader
 * Lazily loads heavy third-party bundles (JSZip, FFmpeg, LameJS, Mp4Muxer, QRCode)
 * only when the corresponding feature is invoked, keeping initial startup fast.
 */
(function (global) {
  'use strict';

  const _inflight = new Map();

  function resolveVendorUrl(relPath) {
    try {
      const base = (typeof document !== 'undefined' && document.baseURI) ||
        (typeof window !== 'undefined' && window.location && window.location.href) ||
        '';
      return base ? new URL(relPath, base).href : relPath;
    } catch (_) {
      return relPath;
    }
  }

  function loadScriptOnce(relPath, getExportFn, label) {
    const existing = getExportFn();
    if (existing) return Promise.resolve(existing);

    if (_inflight.has(relPath)) {
      return _inflight.get(relPath);
    }

    if (typeof document === 'undefined' || !document.head) {
      return Promise.reject(new Error(`[VendorLoader] DOM unavailable for ${label || relPath}`));
    }

    const promise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = resolveVendorUrl(relPath);
      script.async = true;
      script.onload = () => {
        const exported = getExportFn();
        if (exported) {
          resolve(exported);
        } else {
          _inflight.delete(relPath);
          reject(new Error(`[VendorLoader] ${label || relPath} loaded without registering expected global`));
        }
      };
      script.onerror = () => {
        _inflight.delete(relPath);
        try {
          if (script.parentNode) script.parentNode.removeChild(script);
        } catch (_) {}
        reject(new Error(`[VendorLoader] Failed to load ${relPath}`));
      };
      document.head.appendChild(script);
    });

    _inflight.set(relPath, promise);
    return promise;
  }

  function ensureJSZip() {
    return loadScriptOnce(
      'vendor/jszip.min.js',
      () => global.JSZip || null,
      'JSZip'
    );
  }

  function ensureLameJS() {
    return loadScriptOnce(
      'vendor/lamejs/lame.min.js',
      () => (global.lamejs && global.lamejs.Mp3Encoder) ? global.lamejs : null,
      'lamejs'
    );
  }

  function ensureFFmpegScript() {
    return loadScriptOnce(
      'vendor/ffmpeg/ffmpeg.min.js',
      () => (global.FFmpeg && typeof global.FFmpeg.createFFmpeg === 'function') ? global.FFmpeg : null,
      'FFmpeg'
    );
  }

  function ensureMp4Muxer() {
    return loadScriptOnce(
      'vendor/mp4-muxer.js',
      () => global.Mp4Muxer || null,
      'Mp4Muxer'
    );
  }

  function ensureQRCode() {
    return loadScriptOnce(
      'vendor/qrcode.min.js',
      () => global.QRCode || null,
      'QRCode'
    );
  }

  const api = {
    ensureJSZip,
    ensureLameJS,
    ensureFFmpegScript,
    ensureMp4Muxer,
    ensureQRCode
  };

  global.FishVendorLoader = api;
  global.ensureJSZip = ensureJSZip;
  global.ensureLameJS = ensureLameJS;
  global.ensureLameLoaded = ensureLameJS;
  global.ensureFFmpegScript = ensureFFmpegScript;
  global.ensureMp4Muxer = ensureMp4Muxer;
  global.ensureQRCode = ensureQRCode;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
