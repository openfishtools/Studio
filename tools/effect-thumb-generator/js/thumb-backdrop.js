/**
 * OpenFishTools Studio - Thumbnail Generator Category Stock & Matte Helper
 * Manages the 8 curated square-cropped PhotoStock category images (160x160 output,
 * 240x240/320x320 supersampled source), subject matte extraction, and checkerboard.
 */
(function (global) {
  'use strict';

  const THUMB_SIZE = 160;

  const CATEGORY_STOCK_SLUGS = [
    'lightning',
    'warp',
    'movement',
    'layer',
    '3d',
    'wipe',
    'artificial-intelligence',
    'background'
  ];

  const CATEGORY_STOCK_LABELS = {
    'lightning': 'Lightning - Beach Sun Flare',
    'warp': 'Warp - Terracotta Architecture',
    'movement': 'Movement - Beach Lifebuoy Horizon',
    'layer': 'Layer - Green Hillside & Blue Sky',
    '3d': '3D - Textured Pastry Plate (1:1)',
    'wipe': 'Wipe - Wooden Gazebo & Bridge',
    'artificial-intelligence': 'AI - Studio Poppies & Vase',
    'background': 'Background - Monochrome Lake Tree'
  };

  const _stockImages = new Map();
  let _aiFlowerMaskCache = null;

  function normalizeCategorySlug(cat) {
    const slug = String(cat || 'lightning').toLowerCase().trim().replace(/\s+/g, '-');
    if (CATEGORY_STOCK_SLUGS.indexOf(slug) !== -1) return slug;
    return 'lightning';
  }

  function tryLoadImage(url) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = url;
    });
  }

  async function loadAllCategoryStock() {
    await Promise.all(CATEGORY_STOCK_SLUGS.map(async function (slug) {
      if (_stockImages.has(slug)) return;
      let img = await tryLoadImage('tools/effect-thumb-generator/stock/' + slug + '.webp');
      if (!img) {
        img = await tryLoadImage('tools/effect-thumb-generator/stock/' + slug + '.jpg');
      }
      if (img) {
        _stockImages.set(slug, img);
      }
    }));
    return _stockImages;
  }

  function getStockImage(slug) {
    const key = normalizeCategorySlug(slug);
    return _stockImages.get(key) || _stockImages.values().next().value || null;
  }

  function paintSourceCanvas(targetCanvas, presetSlug, customImage, sizeOverride) {
    if (!targetCanvas) return;
    const size = sizeOverride || THUMB_SIZE;
    if (targetCanvas.width !== size) targetCanvas.width = size;
    if (targetCanvas.height !== size) targetCanvas.height = size;
    const ctx = targetCanvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';

    const img = customImage || getStockImage(presetSlug);
    if (!img) return;

    const iw = img.naturalWidth || img.width || size;
    const ih = img.naturalHeight || img.height || size;
    const scale = Math.max(size / Math.max(1, iw), size / Math.max(1, ih));
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(img, (size - dw) * 0.5, (size - dh) * 0.5, dw, dh);
  }

  function drawCheckerboard(ctx, w, h, cellSize) {
    const cell = cellSize || 8;
    for (let y = 0; y < h; y += cell) {
      for (let x = 0; x < w; x += cell) {
        const odd = (((x / cell) | 0) + ((y / cell) | 0)) & 1;
        ctx.fillStyle = odd ? '#1a2028' : '#2a3340';
        ctx.fillRect(x, y, cell, cell);
      }
    }
  }

  /**
   * Computes a clean foreground subject matte against the uniform studio wall
   * in the AI flowers+vase stock photo by sampling wall gradient at left/right borders.
   */
  function getUniformWallSubjectMask(srcCanvas) {
    const w = srcCanvas.width;
    const h = srcCanvas.height;
    if (_aiFlowerMaskCache && _aiFlowerMaskCache.w === w && _aiFlowerMaskCache.h === h) {
      return _aiFlowerMaskCache.mask;
    }
    const ctx = srcCanvas.getContext('2d');
    const d = ctx.getImageData(0, 0, w, h).data;
    const raw = new Float32Array(w * h);

    for (let y = 0; y < h; y++) {
      // Sample left & right border pixels at row y to follow subtle studio wall falloff
      const lIdx = (y * w + 2) * 4;
      const rIdx = (y * w + (w - 3)) * 4;
      const lR = d[lIdx], lG = d[lIdx + 1], lB = d[lIdx + 2];
      const rR = d[rIdx], rG = d[rIdx + 1], rB = d[rIdx + 2];

      for (let x = 0; x < w; x++) {
        const u = x / Math.max(1, w - 1);
        const bgR = lR + (rR - lR) * u;
        const bgG = lG + (rG - lG) * u;
        const bgB = lB + (rB - lB) * u;
        const idx = (y * w + x) * 4;
        const r = d[idx], g = d[idx + 1], b = d[idx + 2];
        const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
        const maxC = Math.max(r, g, b);
        const minC = Math.min(r, g, b);
        const sat = maxC - minC;
        const bgSat = Math.max(bgR, bgG, bgB) - Math.min(bgR, bgG, bgB);
        const chromaDiff = Math.max(0, sat - bgSat);
        // Reject soft neutral wall shadow behind stems while keeping petals, stems, and terracotta vase
        const effectiveSignal = chromaDiff * 1.45 + (maxC > 218 ? (maxC - 200) * 1.6 : dist * 0.55);
        let a = Math.max(0, Math.min(1, (effectiveSignal - 20) / 14));
        a = a * a * (3 - 2 * a);
        raw[y * w + x] = a;
      }
    }

    // 1px morphological close to keep bright white petals solid inside silhouette
    const mask = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let maxN = raw[y * w + x];
        if (x > 3 && x < w - 4 && y > 3 && y < h - 4) {
          let sum = 0;
          for (let dy = -2; dy <= 2; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
              sum += raw[(y + dy) * w + (x + dx)];
            }
          }
          if (sum > 16.5) maxN = Math.max(maxN, 1);
        }
        mask[y * w + x] = maxN;
      }
    }

    _aiFlowerMaskCache = { w: w, h: h, mask: mask };
    return mask;
  }

  /**
   * Exports all loaded stock images compressed into 240x240 WebP data URLs (~8 KB each).
   */
  function exportCompressedStockWebpMap(quality) {
    const q = typeof quality === 'number' ? quality : 0.82;
    const c = document.createElement('canvas');
    c.width = 240;
    c.height = 240;
    const out = {};
    CATEGORY_STOCK_SLUGS.forEach(function (slug) {
      if (!_stockImages.has(slug)) return;
      paintSourceCanvas(c, slug, null, 240);
      out[slug] = c.toDataURL('image/webp', q);
    });
    return out;
  }

  global.FishThumbBackdrop = {
    THUMB_SIZE: THUMB_SIZE,
    CATEGORY_STOCK_SLUGS: CATEGORY_STOCK_SLUGS,
    CATEGORY_STOCK_LABELS: CATEGORY_STOCK_LABELS,
    normalizeCategorySlug: normalizeCategorySlug,
    loadAllCategoryStock: loadAllCategoryStock,
    getStockImage: getStockImage,
    paintSourceCanvas: paintSourceCanvas,
    drawCheckerboard: drawCheckerboard,
    getUniformWallSubjectMask: getUniformWallSubjectMask,
    exportCompressedStockWebpMap: exportCompressedStockWebpMap
  };
})(typeof window !== 'undefined' ? window : globalThis);
