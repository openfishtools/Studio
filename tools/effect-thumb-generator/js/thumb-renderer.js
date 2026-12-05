/**
 * OpenFishTools Studio - Unified 160x160 Static & Animated WebP Thumbnail Renderer
 * Supports:
 *   - 39 Static 160x160 WebP showcase effects (~3-5 KB/file)
 *   - 19 Animated 160x160 WebP motion/time effects (~20-40 KB/file, seamless loops)
 *   - Authentic RSMB-style Adjustment Layer optical flow motion blur for FSMB!
 */
(function (global) {
  'use strict';

  const THUMB_SIZE = 160;
  const DEFAULT_WEBP_QUALITY = 0.80;
  const ANIM_WEBP_QUALITY = 0.72;
  const ANIM_FRAME_COUNT = 16;
  const ANIM_DELAY_MS = 75; // ~13.3 FPS -> 1.2s silky loop

  const _workCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  const _auxCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  if (_workCanvas) { _workCanvas.width = THUMB_SIZE; _workCanvas.height = THUMB_SIZE; }
  if (_auxCanvas) { _auxCanvas.width = THUMB_SIZE; _auxCanvas.height = THUMB_SIZE; }

  /* Curated static & baseline showcase presets */
  const SHOWCASE_PRESETS = {
    // 1. Lightning (31)
    'anamorphic-flare':    { params: { boost: 135, threshold: 56, thresholdSoftness: 24, size: 92, thickness: 6, tint: '#3a86ff', coreGlow: 65, chromatic: 55 } },
    'ascii-art':           { params: { charset: 'classic', cellSize: 8, colorMode: 'matrix_green', bgColor: '#070b0f', transparentBg: 0, contrast: 32, brightness: 6, invert: 0, mix: 100 } },
    'brightness-contrast': { params: { brightness: 26, contrast: 48 } },
    'chromatic-aberration':{ params: { amount: 62, redShift: 9, blueShift: -9, falloff: 42 } },
    'color-balance':       { params: { red: -38, green: 12, blue: 58 } },
    'color-temperature':   { params: { temperature: 68, tint: 16 } },
    'colorize':            { params: { color: '#38bdf8', intensity: 92, blendMode: 'color', brightness: 6 } },
    'curve':               { params: { contrast: 58, curve: [[0, 0.04], [0.26, 0.12], [0.74, 0.90], [1, 0.98]] } },
    'diffusion':           { params: { intensity: 74, radius: 38, threshold: 42, color: '#fff3d6', blendMode: 'screen' } },
    'dither-diffusion':    { params: { algorithm: 'atkinson', colorMode: 'duotone', pixelSize: 2, threshold: 50, contrast: 22, diffusion: 100, serpentine: 1, darkColor: '#0e141f', lightColor: '#f4f1e8', preserveAlpha: 1, mix: 100 } },
    'exposure-gamma':      { params: { exposure: 62, gamma: 18, offset: 4 } },
    'film-grain':          { sec: 0.4, params: { amount: 72, grainSize: 1.8, roughness: 65, colorMode: 'monochrome', shadowResponse: 80, highlightResponse: 55, animated: 0, seed: 12 } },
    'find-edges':          { params: { style: 'neon_dark', strength: 165, thickness: 1.3, threshold: 10, edgeColor: '#00e5ff', bgColor: '#0a0f18', invert: 0, transparentBg: 0, blendOriginal: 0 } },
    'flicker':             { animated: true, sec: 0.37, params: { frequency: 18, amount: 78, randomness: 80, mode: 'brightness', seed: 42 } },
    'grad-exposure':       { params: { exposure: 72, angle: -35, softness: 44, offset: 8 } },
    'gradient-overlay':    { params: { blendMode: 'overlay', color1: '#ff2a85', color2: '#00e5ff', opacity: 84, angle: 135, scale: 100 } },
    'halftone':            { params: { mode: 'cmyk', dotShape: 'circle', dotSize: 8, angle: 35, dotScale: 112, softness: 10, contrast: 18, invert: 0, paperColor: '#f7f3e6', transparentBg: 0, mix: 100 } },
    'haze-flare':          { params: { spillage: 68, softness: 62, reach: 65, exposure: 135, tint: '#ffd699', blendMode: 'screen' } },
    'highlight-shadow':    { params: { highlights: -55, shadows: 78 } },
    'hue-shift':           { params: { hue: 145 } },
    'invert':              { params: { amount: 100 } },
    'lumia':               { params: { threshold: 48, smoothness: 18, intensity: 145 } },
    'mono':                { params: { intensity: 100, contrast: 28, brightness: 4 } },
    'rays':                { params: { intensity: 86, length: 68, threshold: 46, color: '#ffe8a3', originX: -12, originY: -28 } },
    'rgb-split':           { params: { distance: 8, angle: 18 } },
    'saturation-vibrant':  { params: { saturation: 76, vibrance: 65 } },
    'scanline':            { params: { lineWidth: 2, spacing: 4, opacity: 62, speed: 0, color: '#000000', blendMode: 'multiply' } },
    'sharpen':             { params: { sharpenAmp: 4.5, sharpenWidth: 1.4, edgeThreshold: 0.08, scaleTiny: 5, scaleSmall: 3.5, scaleMedium: 2, scaleLarge: 2.5, sharpenLuma: 1.8, sharpenChroma: 0.5 } },
    'tint':                { params: { mapBlackTo: '#160b36', mapWhiteTo: '#ffd166', amount: 92 } },
    'unsharp-mask':        { params: { amount: 260, radius: 3.2, threshold: 2 } },
    'vignette':            { params: { amount: -82, midpoint: 42, roundness: 15, feather: 45, color: '#000000' } },

    // 2. Warp (9)
    'digital-glitch':      { sec: 0.65, params: { intensity: 68, blockSize: 14, rgbSplit: 72, scanJitter: 45, colorDrift: 42, speed: 12, seed: 23, wrapEdges: 1 } },
    'fluid-fish':          { animated: true, special: 'fluid-fish', bg: '#0e131a', params: { mode: 'genie', progress: 46, warp: 1, dip: 1, drift: 1, macGenie: 1, shadow: 1, wireframe: 0 } },
    'kaleidoscope':        { params: { mirroring: 'radial', segments: 8, size: 105, rotation: 22, sourceAngle: 18, centerX: 0, centerY: 0, mix: 100 } },
    'optic-compensation':  { params: { fov: 118, reverseLensDistortion: 1, fovOrientation: 'diagonal', optimalPixels: 0 } },
    'pixelate':            { params: { style: 'hexagon', cellSize: 12, aspectRatio: 1.0, gap: 14, gapColor: '#0b0e14', mix: 100 } },
    'tile':                { params: { mirror: 1, scale: 48, offsetX: 15, offsetY: 15 } },
    'turbulent-displace':  { animated: true, params: { displacementType: 'turbulent', amount: 80, size: 42, complexity: 3, evolution: 65 } },
    'warp':                { bg: '#0e131a', pad: 12, params: { warpStyle: 'arc', bend: 52, distortH: 0, distortV: 0, tile: 0 } },
    'wave-warp':           { animated: true, bg: '#0e131a', params: { waveType: 'sine', waveHeight: 14, waveWidth: 44, direction: 0, speed: 0, phase: 45, tile: 0 } },

    // 3. Movement (5 - ALL animated!)
    'fsmb':                { animated: true, special: 'fsmb', params: { blur: 100 } },
    'oscillate':           { animated: true, bg: '#0e131a', pad: 18, sec: 0.18, params: { frequency: 1.0, amplitude: 20, angle: 24, phase: 0, decay: 0 } },
    'shake':               { animated: true, bg: '#0e131a', pad: 15, sec: 0.42, params: { amplitude: 3.2, frequency: 12, amplitudeX: 18, amplitudeY: 14, rotation: 8, randomness: 85, seed: 77 } },
    'swing':               { animated: true, bg: '#0e131a', pad: 18, sec: 0.25, params: { frequency: 1.0, swingAngle: 26, originX: 50, originY: 12, decay: 0 } },
    'transform':           { animated: true, bg: '#0e131a', pad: 15, params: { posX: 0, posY: 0, scale: 84, rotation: -14, skew: 14, opacity: 100 } },

    // 4. Layer (12)
    'bevel':               { bg: '#0e131a', pad: 14, params: { edgeThickness: 9, lightAngle: 45, lightIntensity: 95, lightColor: '#ffffff', shadowIntensity: 90, shadowColor: '#000000' } },
    'camera-lens-blur':    { params: { radius: 22, irisShape: 'hexagon', diffraction: 55, highlightGain: 110, highlightThreshold: 55, chromaticAberration: 25, quality: 'high' } },
    'deep-glow':           { params: { radius: 55, exposure: 175, coreBoost: 220, threshold: 38, thresholdSmooth: 25, saturation: 145, color: '#a8f0ff', tintStrength: 45, blendMode: 'screen', opacity: 100 } },
    'drop-shadow':         { bg: '#28323e', pad: 22, params: { color: '#000000', opacity: 92, distance: 12, angle: 135, blur: 10 } },
    'fast-box-blur':       { params: { radius: 13, iterations: 2 } },
    'fill':                { bg: '#0e131a', pad: 14, params: { color: '#ff2d6f', opacity: 74, blendMode: 'overlay' } },
    'glow-aura':           { animated: true, bg: '#0a0e14', pad: 18, sec: 0.8, params: { glowWidth: 26, twist: 3.5, frequency: 4.0, colorStyle: 'rainbow', threshold: 25, intensity: 165, speed: 1.8, glowUnderSource: 1, blendMode: 'screen' } },
    'grid-action':         { bg: '#0a0e14', pad: 12, params: { scatter: 16, gridSpacing: 9, ballSize: 82, ballShape: 'sphere', twistAngle: 42, twistAxis: 'y', rotX: -12, rotY: 18, rotZ: 0, instability: 0, lumaDepth: 22, shading: 78, specular: 55, lightAngle: 45, seed: 42, useCamera: 0 } },
    'particle-engine':     { animated: true, sec: 1.2, params: { emitterType: 'Full Space (Comp Volume)', motionType: 'Floating Ambient (In-Place)', birthRate: 240, velocity: 45, particleType: 'Glow Sphere', size: 11, color: '#38bdf8', color2: '#fde047', colorMode: 'Two Color Blend', blendMode: 'Screen / Additive', glow: 65, hideSource: 0, preRun: 2.5 } },
    'radial-blur':         { params: { blurType: 'zoom', amount: 64, centerX: 0, centerY: -8, protectCenter: 14, zoomMode: 'brightest', quality: 'high' } },
    'shatter':             { animated: true, bg: '#0a0e14', sec: 0.9, params: { progress: 32, autoAnimate: 0, force: 175, pieces: 44, thickness: 4, spin: 85, gravity: 42, glint: 40, pattern: 'glass' } },
    'solid-aura':          { animated: true, bg: '#0a0e14', pad: 20, sec: 0.8, params: { thickness: 14, fluxScale: 30, fluxSpeed: 80, color1: '#ff0066', color2: '#00f0ff', roughness: 3, opacity: 100 } },

    // 5. 3D (4)
    'box_3d':              { bg: '#0d1218', bounds: { x: 34, y: 38, w: 92, h: 92 }, layerProps: { rotX: -24, rotY: 28, scaleZ: 54 }, params: { sideMode: 'texture', faceOpacity: 100, edgeColor: '#ffffff', edgeOpacity: 35, shading: 55 } },
    'extrude_3d':          { bg: '#0d1218', bounds: { x: 34, y: 34, w: 96, h: 96 }, layerProps: { rotX: -20, rotY: -26, scaleZ: 40 }, params: { sideMode: 'solid color', faceColor: '#d97706', faceOpacity: 100, edgeColor: '#ffffff', edgeOpacity: 25, shading: 55, steps: 14 } },
    'pyramid_3d':          { bg: '#0d1218', bounds: { x: 18, y: 18, w: 124, h: 124 }, layerProps: { rotX: -18, rotY: 22, scaleZ: 68 }, params: { sideMode: 'texture', faceOpacity: 100, edgeColor: '#ffffff', edgeOpacity: 40, shading: 60, apexX: 50, apexY: 18 } },
    'sphere_3d':           { bg: '#0d1218', bounds: { x: 14, y: 14, w: 132, h: 132 }, params: { sideMode: 'texture', faceOpacity: 100, shading: 68, lightX: 30, lightY: 25, highlightColor: '#ffffff', highlightOpacity: 45, shadowColor: '#000000', shadowOpacity: 65, rimColor: '#38bdf8', rimWidth: 7, squeeze: 100 } },

    // 6. Wipe (2 - ALL animated!)
    'linear_wipe':         { animated: true, checker: true, params: { completion: 42, angle: 108, feather: 12 } },
    'wipe_jaws':           { animated: true, checker: true, params: { completion: 42, angle: -12, teeth: 7, sharpness: 115, reverse: false } },

    // 7. Artificial Intelligence (1)
    'remove_bg':           { special: 'remove_bg', checker: true, params: { model: 'rvm_mobilenetv3', feather: 1, threshold: 50, choke: 0 } },

    // 8. Background (4 - ALL animated!)
    'grid':                { animated: true, dimPhoto: 0.72, params: { size: 26, border: 1.8, color: '#00e5ff', opacity: 85, speedX: 26, speedY: 26, overlay: 1 } },
    'radio-waves':         { animated: true, underlayPhoto: 0.52, sec: 2.2, params: { frequency: 1.5, expansion: 34, lifespan: 2.2, shape: 'circle', startWidth: 2, endWidth: 5, color: '#00ffcc', startOpacity: 100, endOpacity: 8, spin: 0 } },
    'star-burst':          { animated: true, dimPhoto: 0.52, sec: 1.2, params: { speed: 2.5, density: 400, scatter: 140, size: 3.5, streak: 58, depth: 900, color: '#e0f2fe', useCamera: 0 } },
    'texture-flux':        { animated: true, sec: 1.1, params: { fluxScale: 30, fluxSpeed: 75, color1: '#ff0066', color2: '#00f0ff', roughness: 3, opacity: 72, blendMode: 'overlay' } }
  };

  function isEffectAnimated(def) {
    if (!def) return false;
    const m = SHOWCASE_PRESETS[def.id];
    return Boolean(m && m.animated);
  }

  function buildDefaultParams(def, useShowcase) {
    const fx = {};
    if (def && Array.isArray(def.params)) {
      for (let i = 0; i < def.params.length; i++) {
        const p = def.params[i];
        if (!p || !p.id || p.type === 'button' || p.type === 'action') continue;
        if (p.default !== undefined) {
          fx[p.id] = p.default;
        } else if (p.type === 'color') {
          fx[p.id] = '#ffffff';
        } else if (p.type === 'switch' || p.type === 'boolean') {
          fx[p.id] = true;
        } else if (p.type === 'select' && Array.isArray(p.options) && p.options.length > 0) {
          const first = p.options[0];
          fx[p.id] = (first && typeof first === 'object' && first.value !== undefined) ? first.value : first;
        } else {
          fx[p.id] = p.min !== undefined ? p.min : 0;
        }
      }
    }
    if (useShowcase !== false && def && SHOWCASE_PRESETS[def.id] && SHOWCASE_PRESETS[def.id].params) {
      Object.assign(fx, SHOWCASE_PRESETS[def.id].params);
    }
    return fx;
  }

  function getShowcaseMeta(def) {
    if (!def) return null;
    return SHOWCASE_PRESETS[def.id] || null;
  }

  function prepareDimmedPhoto(srcCanvas, factor) {
    if (!_auxCanvas) return srcCanvas;
    const size = srcCanvas.width;
    if (_auxCanvas.width !== size) _auxCanvas.width = size;
    if (_auxCanvas.height !== size) _auxCanvas.height = size;
    const actx = _auxCanvas.getContext('2d');
    actx.clearRect(0, 0, size, size);
    actx.fillStyle = '#070a0f';
    actx.fillRect(0, 0, size, size);
    actx.save();
    actx.globalAlpha = factor;
    actx.drawImage(srcCanvas, 0, 0, size, size);
    actx.restore();
    return _auxCanvas;
  }

  function renderAiCutoutShowcase(outCtx, srcCanvas, size) {
    if (!global.FishThumbBackdrop) {
      outCtx.drawImage(srcCanvas, 0, 0, size, size);
      return;
    }
    global.FishThumbBackdrop.drawCheckerboard(outCtx, size, size, 8);
    const mask = global.FishThumbBackdrop.getUniformWallSubjectMask(srcCanvas);
    const sCtx = srcCanvas.getContext('2d');
    const srcImg = sCtx.getImageData(0, 0, size, size);
    const outImg = outCtx.getImageData(0, 0, size, size);
    const sd = srcImg.data;
    const od = outImg.data;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const p = y * size + x;
        const idx = p * 4;
        const diag = x + y * 0.48;
        const splitPos = size * 0.56;
        const inOriginalZone = diag < splitPos;
        const a = inOriginalZone ? 1.0 : mask[p];
        const inv = 1.0 - a;
        od[idx] = Math.round(sd[idx] * a + od[idx] * inv);
        od[idx + 1] = Math.round(sd[idx + 1] * a + od[idx + 1] * inv);
        od[idx + 2] = Math.round(sd[idx + 2] * a + od[idx + 2] * inv);
        od[idx + 3] = 255;

        if (Math.abs(diag - splitPos) < 1.1 && mask[p] < 0.65) {
          od[idx] = 199;
          od[idx + 1] = 220;
          od[idx + 2] = 156;
        }
      }
    }
    outCtx.putImageData(outImg, 0, 0);
  }

  /**
   * Authentic RSMB / Adjustment-Layer FSMB showcase:
   * A photo layer underneath pans rapidly left-and-right (`dx(u)`), and an Adjustment Layer
   * containing `FSMB` sits on top so GPU optical flow blurs the moving pixels naturally!
   */
  function renderFsmbAdjustmentStep(wCtx, stockImg, srcCanvas, def, fx, size, phaseU, secVal) {
    if (!_auxCanvas) {
      def.render(wCtx, srcCanvas, { id: 'fsmb_adj' }, { x: 0, y: 0, w: size, h: size }, fx, secVal);
      return;
    }
    if (_auxCanvas.width !== size) _auxCanvas.width = size;
    if (_auxCanvas.height !== size) _auxCanvas.height = size;
    const actx = _auxCanvas.getContext('2d');
    actx.clearRect(0, 0, size, size);
    actx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in actx) actx.imageSmoothingQuality = 'high';

    // Overscan underlying photo by 1.44x (230x230 on 160x160) so +/-30px whip-pan never shows black edges
    const overSize = Math.round(size * 1.44);
    const maxPan = (overSize - size) * 0.46;
    const dx = maxPan * Math.sin(phaseU * Math.PI * 2);
    const dy = (maxPan * 0.18) * Math.cos(phaseU * Math.PI * 2);
    const drawEl = stockImg || srcCanvas;
    actx.drawImage(drawEl, (size - overSize) * 0.5 + dx, (size - overSize) * 0.5 + dy, overSize, overSize);

    const prevExportFlag = global.isExporting;
    global.isExporting = true;
    try {
      const bounds = { x: 0, y: 0, w: size, h: size, width: size, height: size, baseW: size, baseH: size, bufferScale: 1 };
      const adjLayer = { id: 'fsmb_adj_showcase', type: 'adjustment', posX: size * 0.5, posY: size * 0.5, scaleW: size, scaleH: size };
      def.render(wCtx, _auxCanvas, adjLayer, bounds, fx, secVal);
    } finally {
      global.isExporting = prevExportFlag;
    }
  }

  function renderFluidFishShowcase(wCtx, srcCanvas, def, fx, size) {
    const fishFx = global.FishEffects;
    const origSnap = fishFx && fishFx.getLayerSnapshot;
    const makeQuad = function (cx, cy, qw, qh) {
      const hw = qw * 0.5;
      const hh = qh * 0.5;
      return {
        centerX: cx,
        centerY: cy,
        width: qw,
        height: qh,
        rotation: 0,
        opacity: 1,
        roundness: Math.round(Math.min(qw, qh) * 0.14),
        el: srcCanvas,
        corners: [
          { x: cx - hw, y: cy - hh, z: 0, scale: 1, isBehind: false },
          { x: cx + hw, y: cy - hh, z: 0, scale: 1, isBehind: false },
          { x: cx + hw, y: cy + hh, z: 0, scale: 1, isBehind: false },
          { x: cx - hw, y: cy + hh, z: 0, scale: 1, isBehind: false }
        ]
      };
    };

    if (fishFx) {
      fishFx.getLayerSnapshot = function (layerId) {
        if (layerId === 'mock_dock') return makeQuad(size * 0.5, size * 0.90, size * 0.18, size * 0.18);
        return makeQuad(size * 0.5, size * 0.40, size * 0.78, size * 0.68);
      };
    }
    try {
      const runFx = Object.assign({}, fx, { firstLayer: 'mock_dock', destLayer: 'mock_win' });
      const bounds = { x: 0, y: 0, w: size, h: size, width: size, height: size, baseW: size, baseH: size, bufferScale: 1 };
      def.render(wCtx, srcCanvas, { id: 'fluid_thumb', type: 'image' }, bounds, runFx, 0.5);
    } finally {
      if (fishFx && origSnap) fishFx.getLayerSnapshot = origSnap;
    }
  }

  function renderEffectToCanvas(outCanvas, srcCanvas, def, fxParams, options) {
    if (!outCanvas || !srcCanvas) return { ok: false, error: 'Missing canvas' };
    const opt = options || {};
    const size = THUMB_SIZE;
    if (outCanvas.width !== size) outCanvas.width = size;
    if (outCanvas.height !== size) outCanvas.height = size;

    const meta = (opt.useShowcaseMeta !== false) ? getShowcaseMeta(def) : null;
    const outCtx = outCanvas.getContext('2d');
    outCtx.clearRect(0, 0, size, size);

    if (meta && meta.special === 'remove_bg') {
      renderAiCutoutShowcase(outCtx, srcCanvas, size);
      return { ok: true };
    }

    if ((opt.showCheckerboard || (meta && meta.checker)) && global.FishThumbBackdrop) {
      global.FishThumbBackdrop.drawCheckerboard(outCtx, size, size, 8);
    } else if (meta && meta.bg) {
      outCtx.fillStyle = meta.bg;
      outCtx.fillRect(0, 0, size, size);
    } else {
      outCtx.fillStyle = '#0d1218';
      outCtx.fillRect(0, 0, size, size);
    }

    if (!_workCanvas) {
      outCtx.drawImage(srcCanvas, 0, 0, size, size);
      return { ok: true };
    }

    const wCtx = _workCanvas.getContext('2d');
    wCtx.setTransform(1, 0, 0, 1, 0, 0);
    wCtx.filter = 'none';
    wCtx.globalAlpha = 1;
    wCtx.globalCompositeOperation = 'source-over';
    wCtx.clearRect(0, 0, size, size);

    const sec = (typeof opt.sec === 'number' && isFinite(opt.sec))
      ? opt.sec
      : ((meta && typeof meta.sec === 'number') ? meta.sec : 0.5);
    const fx = Object.assign({ id: 'fx_thumb', type: def ? def.id : '' }, fxParams || {});

    const effectiveSrc = (meta && typeof meta.dimPhoto === 'number')
      ? prepareDimmedPhoto(srcCanvas, meta.dimPhoto)
      : srcCanvas;

    const pad = (meta && typeof meta.pad === 'number') ? meta.pad : 0;
    const bounds = (meta && meta.bounds)
      ? Object.assign({ width: meta.bounds.w, height: meta.bounds.h, baseW: size, baseH: size, bufferScale: 1, unitScale: 1 }, meta.bounds)
      : { x: pad, y: pad, w: size - pad * 2, h: size - pad * 2, width: size - pad * 2, height: size - pad * 2, baseW: size, baseH: size, bufferScale: 1, unitScale: 1 };

    const mockLayer = Object.assign({
      id: 'thumb_preview_layer',
      type: 'image',
      posX: bounds.x + bounds.w * 0.5,
      posY: bounds.y + bounds.h * 0.5,
      scaleW: bounds.w,
      scaleH: bounds.h,
      width: bounds.w,
      height: bounds.h,
      opacity: 100,
      effects: [fx]
    }, (meta && meta.layerProps) ? meta.layerProps : {});

    if (meta && typeof meta.underlayPhoto === 'number') {
      outCtx.save();
      outCtx.fillStyle = '#070a0f';
      outCtx.fillRect(0, 0, size, size);
      outCtx.globalAlpha = meta.underlayPhoto;
      outCtx.drawImage(srcCanvas, 0, 0, size, size);
      outCtx.restore();
    }

    try {
      if (!def) {
        wCtx.drawImage(effectiveSrc, bounds.x, bounds.y, bounds.w, bounds.h);
      } else if (meta && meta.special === 'fsmb') {
        const stockImg = opt.stockImg || (global.FishThumbBackdrop ? global.FishThumbBackdrop.getStockImage('movement') : null);
        if (!opt.skipFsmbWarmup) {
          if (global.FishSMBEngine && typeof global.FishSMBEngine.invalidateLayer === 'function') {
            global.FishSMBEngine.invalidateLayer('fsmb_adj_showcase');
          }
          renderFsmbAdjustmentStep(wCtx, stockImg, effectiveSrc, def, fx, size, (opt.phaseU || 0) - (1 / ANIM_FRAME_COUNT), sec - 0.0625);
          wCtx.clearRect(0, 0, size, size);
        }
        renderFsmbAdjustmentStep(wCtx, stockImg, effectiveSrc, def, fx, size, opt.phaseU || 0, sec);
      } else if (meta && meta.special === 'fluid-fish') {
        renderFluidFishShowcase(wCtx, effectiveSrc, def, fx, size);
      } else if (typeof def.render === 'function') {
        def.render(wCtx, effectiveSrc, mockLayer, bounds, fx, sec, { isThumbnail: true });
      } else if (typeof def.filter === 'function') {
        const filterStr = def.filter(fx);
        wCtx.save();
        if (filterStr) wCtx.filter = filterStr;
        wCtx.drawImage(effectiveSrc, bounds.x, bounds.y, bounds.w, bounds.h);
        wCtx.restore();
      } else {
        wCtx.drawImage(effectiveSrc, bounds.x, bounds.y, bounds.w, bounds.h);
      }

      if (def && typeof def.renderPost === 'function') {
        def.renderPost(wCtx, effectiveSrc, mockLayer, bounds, fx, sec);
      }
    } catch (err) {
      outCtx.drawImage(effectiveSrc, bounds.x, bounds.y, bounds.w, bounds.h);
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }

    outCtx.drawImage(_workCanvas, 0, 0, size, size);
    return { ok: true };
  }

  /**
   * Computes frame-specific parameters & time `sec` for phase `u` in `[0, 1)` so all 19 animated
   * effects loop smoothly without seam pops at `u = 0`.
   */
  function computeAnimFrameState(def, baseFx, u) {
    const fx = Object.assign({}, baseFx);
    const twoPiU = u * Math.PI * 2;
    const pingPong = 0.5 - 0.5 * Math.cos(twoPiU); // 0 -> 1 -> 0 C1 smooth
    let sec = 0.5;

    switch (def.id) {
      case 'fsmb':
        // Monotonically increasing sec (dt = 0.0625s) while phaseU drives periodic pan
        sec = 1.0 + u * 1.0;
        break;
      case 'oscillate':
      case 'swing':
        // Exact 1.0 Hz period over 1.0s
        sec = u * 1.0;
        break;
      case 'shake':
        // Smooth periodic time window across high-frequency handheld shake
        sec = 0.25 + 0.55 * pingPong;
        break;
      case 'transform':
        fx.rotation = Math.round(-16 * Math.sin(twoPiU) * 10) / 10;
        fx.skew = Math.round(14 * Math.cos(twoPiU) * 10) / 10;
        fx.scale = Math.round((82 + 10 * Math.sin(twoPiU + 1.1)) * 10) / 10;
        fx.posX = Math.round(7 * Math.cos(twoPiU));
        break;
      case 'linear_wipe':
        fx.completion = 10 + 76 * pingPong;
        break;
      case 'wipe_jaws':
        fx.completion = 8 + 76 * pingPong;
        break;
      case 'fluid-fish':
        fx.progress = 6 + 82 * pingPong;
        break;
      case 'wave-warp':
        fx.phase = u * 360;
        sec = 0;
        break;
      case 'turbulent-displace':
        fx.evolution = 160 * pingPong;
        break;
      case 'grid':
        // Exact 1-cell scroll period (size = 26, speedX = 26 -> 1.0s period)
        sec = u * 1.0;
        break;
      case 'radio-waves':
        // Exact 1-wave period (frequency = 1.5 Hz -> period = 1/1.5s) after 2.2s warm-up
        sec = 2.2 + u * (1 / 1.5);
        break;
      case 'star-burst':
        // Seamless forward-and-drift starfield
        fx.phase = 40 * pingPong;
        sec = 1.0 + 0.65 * pingPong;
        break;
      case 'shatter':
        fx.progress = 54 * pingPong;
        break;
      default:
        // flicker, glow-aura, solid-aura, particle-engine, texture-flux
        sec = 0.8 + 0.85 * pingPong;
        break;
    }

    return { fx: fx, sec: sec };
  }

  /**
   * Renders a 16-frame seamless 160x160 Animated WebP for a motion effect.
   * Returns `{ dataUrl, frames: Array<HTMLCanvasElement> }`.
   */
  function renderAnimatedEffectFrames(srcCanvas, stockImg, def, baseFx, quality) {
    const muxer = global.FishWebpAnimMuxer;
    const size = THUMB_SIZE;
    const q = typeof quality === 'number' ? Math.min(quality, ANIM_WEBP_QUALITY) : ANIM_WEBP_QUALITY;
    const meta = getShowcaseMeta(def);
    const frameCanvases = [];
    const frameUrls = [];

    if (def && def.id === 'fsmb') {
      if (global.FishSMBEngine && typeof global.FishSMBEngine.invalidateLayer === 'function') {
        global.FishSMBEngine.invalidateLayer('fsmb_adj_showcase');
      }
      // Seed optical-flow previous-frame buffer with frame N-1 so frame 0 has exact wrap-around velocity!
      const warmC = document.createElement('canvas');
      warmC.width = size;
      warmC.height = size;
      const warmU = (ANIM_FRAME_COUNT - 1) / ANIM_FRAME_COUNT;
      renderEffectToCanvas(warmC, srcCanvas, def, baseFx, {
        sec: 1.0 - (1 / ANIM_FRAME_COUNT),
        phaseU: warmU,
        stockImg: stockImg,
        skipFsmbWarmup: true,
        useShowcaseMeta: true
      });
    }

    for (let k = 0; k < ANIM_FRAME_COUNT; k++) {
      const u = k / ANIM_FRAME_COUNT;
      const state = computeAnimFrameState(def, baseFx, u);
      const fc = document.createElement('canvas');
      fc.width = size;
      fc.height = size;
      renderEffectToCanvas(fc, srcCanvas, def, state.fx, {
        showCheckerboard: Boolean(meta && meta.checker),
        sec: state.sec,
        phaseU: u,
        stockImg: stockImg,
        skipFsmbWarmup: true,
        useShowcaseMeta: true
      });
      frameCanvases.push(fc);
      frameUrls.push(fc.toDataURL('image/webp', q));
    }

    const animDataUrl = muxer
      ? muxer.encodeAnimatedWebPDataUrl(frameUrls, size, size, ANIM_DELAY_MS)
      : frameUrls[0];

    return {
      dataUrl: animDataUrl,
      frames: frameCanvases
    };
  }

  function loadThumbImage(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = src + (src.indexOf('?') === -1 ? ('?t=' + Date.now()) : '');
    });
  }

  function drawCollageGridFrame(ctx, size, grid, cellSources) {
    ctx.clearRect(0, 0, size, size);
    const cell = Math.floor(size / grid);
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';

    for (let gy = 0; gy < grid; gy++) {
      for (let gx = 0; gx < grid; gx++) {
        const img = cellSources[(gy * grid + gx) % cellSources.length];
        const ox = gx * cell;
        const oy = gy * cell;
        const cw = gx === grid - 1 ? (size - ox) : cell;
        const ch = gy === grid - 1 ? (size - oy) : cell;
        ctx.drawImage(img, ox, oy, cw, ch);
      }
    }

    if (grid > 1) {
      ctx.fillStyle = 'rgba(10, 14, 20, 0.72)';
      for (let g = 1; g < grid; g++) {
        const pos = g * cell;
        ctx.fillRect(pos, 0, 1, size);
        ctx.fillRect(0, pos, size, 1);
      }
    }
  }

  async function renderCategoryCollageToCanvas(outCanvas, effectDefs, renderedMap, renderedAnimFramesMap, quality) {
    const size = THUMB_SIZE;
    if (outCanvas.width !== size) outCanvas.width = size;
    if (outCanvas.height !== size) outCanvas.height = size;
    const ctx = outCanvas.getContext('2d');

    const defs = Array.isArray(effectDefs) ? effectDefs : [];
    const grid = defs.length <= 1 ? 1 : (defs.length >= 7 ? 3 : 2);
    const maxNeeded = grid * grid;
    const loadedDefs = [];
    const loadedStatic = [];
    let hasAnimCell = false;

    for (let i = 0; i < defs.length && loadedStatic.length < maxNeeded; i++) {
      const def = defs[i];
      if (renderedAnimFramesMap && renderedAnimFramesMap[def.id]) {
        hasAnimCell = true;
      }
      if (renderedMap && renderedMap[def.id]) {
        loadedDefs.push(def);
        loadedStatic.push(renderedMap[def.id]);
        continue;
      }
      const hasDedicated = Boolean(def.icon && String(def.icon).indexOf('assets/effects/thumbs/') === 0);
      const primarySrc = hasDedicated ? def.icon : ('assets/effects/thumbs/' + def.id + '.webp');
      let img = await loadThumbImage(primarySrc);
      if (!img) img = await loadThumbImage('assets/effects/thumbs/' + def.id + '.png');
      if (!img && def.icon) img = await loadThumbImage(def.icon);
      if (img) {
        loadedDefs.push(def);
        loadedStatic.push(img);
      }
    }

    if (loadedStatic.length === 0) {
      return { ok: false, count: 0, grid: grid, dataUrl: '' };
    }

    drawCollageGridFrame(ctx, size, grid, loadedStatic);

    const q = typeof quality === 'number' ? quality : DEFAULT_WEBP_QUALITY;
    if (!hasAnimCell || !global.FishWebpAnimMuxer) {
      return {
        ok: true,
        animated: false,
        count: loadedStatic.length,
        grid: grid,
        dataUrl: outCanvas.toDataURL('image/webp', q)
      };
    }

    // Build synchronized multi-frame Animated WebP category tile!
    const animQ = Math.min(q, ANIM_WEBP_QUALITY);
    const frameUrls = [];
    const tmpC = document.createElement('canvas');
    tmpC.width = size;
    tmpC.height = size;
    const tmpCtx = tmpC.getContext('2d');

    for (let k = 0; k < ANIM_FRAME_COUNT; k++) {
      const frameCells = [];
      for (let c = 0; c < loadedDefs.length; c++) {
        const d = loadedDefs[c];
        const animFrames = renderedAnimFramesMap[d.id];
        frameCells.push(animFrames ? animFrames[k % animFrames.length] : loadedStatic[c]);
      }
      drawCollageGridFrame(tmpCtx, size, grid, frameCells);
      frameUrls.push(tmpC.toDataURL('image/webp', animQ));
    }

    const animUrl = global.FishWebpAnimMuxer.encodeAnimatedWebPDataUrl(frameUrls, size, size, ANIM_DELAY_MS);
    return {
      ok: true,
      animated: true,
      count: loadedStatic.length,
      grid: grid,
      dataUrl: animUrl
    };
  }

  function encodeCanvasWebP(canvas, quality) {
    const q = typeof quality === 'number' ? quality : DEFAULT_WEBP_QUALITY;
    return canvas.toDataURL('image/webp', q);
  }

  global.FishThumbRenderer = {
    THUMB_SIZE: THUMB_SIZE,
    DEFAULT_WEBP_QUALITY: DEFAULT_WEBP_QUALITY,
    ANIM_FRAME_COUNT: ANIM_FRAME_COUNT,
    ANIM_DELAY_MS: ANIM_DELAY_MS,
    SHOWCASE_PRESETS: SHOWCASE_PRESETS,
    isEffectAnimated: isEffectAnimated,
    buildDefaultParams: buildDefaultParams,
    getShowcaseMeta: getShowcaseMeta,
    renderEffectToCanvas: renderEffectToCanvas,
    renderAnimatedEffectFrames: renderAnimatedEffectFrames,
    renderCategoryCollageToCanvas: renderCategoryCollageToCanvas,
    encodeCanvasWebP: encodeCanvasWebP
  };
})(typeof window !== 'undefined' ? window : globalThis);
