(function(window) {
  'use strict';
  const reg = (window && window.FishEffectsRegistry) || (typeof global !== 'undefined' && global.FishEffectsRegistry);
  if (!reg) return;

  function hexToRgb255(hex) {
    let c = String(hex || '#000000').replace('#', '').trim();
    if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
    const num = parseInt(c, 16) || 0;
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  }

  // Shared GPU state for Ordered (Bayer 4x4 / 8x8) & Noise dithering
  let _glCanvas = null;
  let _gl = null;
  let _glGen = -1;
  let _glProg = null;
  let _glUniforms = null;
  let _posBuf = null;
  let _uvBuf = null;
  let _tex = null;
  let _glFailed = false;
  let _scratchCanvas = null;
  let _scratchCtx = null;

  // Reusable zero-allocation CPU error-diffusion buffers
  let _workCanvas = null;
  let _workCtx = null;
  let _errCap = 0;
  let _errRow0 = null;
  let _errRow1 = null;
  let _errRow2 = null;

  const VS_SOURCE = [
    'attribute vec2 a_pos;',
    'attribute vec2 a_uv;',
    'varying vec2 v_uv;',
    'void main(void) {',
    '  v_uv = a_uv;',
    '  gl_Position = vec4(a_pos, 0.0, 1.0);',
    '}'
  ].join('\n');

  const FS_SOURCE = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH',
    'precision highp float;',
    '#else',
    'precision mediump float;',
    '#endif',
    'varying vec2 v_uv;',
    'uniform sampler2D u_image;',
    'uniform vec2 u_resolution;',
    'uniform float u_pixelSize;',
    'uniform int u_algo;',      // 0: bayer4, 1: bayer8, 2: noise
    'uniform int u_colorMode;', // 0: duotone, 1: grayscale, 2: rgb
    'uniform float u_levels;',
    'uniform float u_threshold;',
    'uniform float u_contrast;',
    'uniform float u_diffusion;',
    'uniform vec3 u_darkColor;',
    'uniform vec3 u_lightColor;',
    'uniform int u_preserveAlpha;',
    'uniform float u_mix;',
    '',
    'float bayer2(vec2 p) {',
    '  vec2 q = floor(mod(p, 2.0));',
    '  return (q.x * 2.0 + q.y * 3.0 - 4.0 * q.x * q.y) * 0.25;',
    '}',
    'float bayer4(vec2 p) {',
    '  return bayer2(p) + bayer2(floor(p * 0.5)) * 0.25 + 0.03125;',
    '}',
    'float bayer8(vec2 p) {',
    '  return bayer2(p) + bayer2(floor(p * 0.5)) * 0.25 + bayer2(floor(p * 0.25)) * 0.0625 + 0.0078125;',
    '}',
    'float hash12(vec2 p) {',
    '  vec3 p3 = fract(vec3(p.xyx) * 0.1031);',
    '  p3 += dot(p3, p3.yzx + 33.33);',
    '  return fract((p3.x + p3.y) * p3.z);',
    '}',
    'vec3 applyContrast(vec3 c, float ctr) {',
    '  float f = (1.0 + ctr) / max(0.05, 1.0 - ctr * 0.92);',
    '  return clamp((c - 0.5) * f + 0.5, 0.0, 1.0);',
    '}',
    'void main(void) {',
    '  vec4 orig = texture2D(u_image, v_uv);',
    '  float pSize = max(1.0, u_pixelSize);',
    '  vec2 cell = floor((v_uv * u_resolution) / pSize);',
    '  vec2 sampleUV = clamp(((cell + 0.5) * pSize) / u_resolution, 0.0005, 0.9995);',
    '  vec4 sCol = texture2D(u_image, sampleUV);',
    '  float a = sCol.a;',
    '  if (u_preserveAlpha == 1 && a <= 0.002) {',
    '    gl_FragColor = vec4(0.0);',
    '    return;',
    '  }',
    '  vec3 rgb = (a > 0.001) ? clamp(sCol.rgb / a, 0.0, 1.0) : vec3(0.0);',
    '  rgb = applyContrast(rgb, u_contrast);',
    '',
    '  float ditherVal = 0.5;',
    '  if (u_algo == 0) {',
    '    ditherVal = bayer4(cell);',
    '  } else if (u_algo == 1) {',
    '    ditherVal = bayer8(cell);',
    '  } else {',
    '    ditherVal = hash12(cell);',
    '  }',
    '  float dOffset = (ditherVal - 0.5) * u_diffusion;',
    '',
    '  vec3 outRgb = rgb;',
    '  if (u_colorMode == 0) {',
    '    float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));',
    '    float bit = step(u_threshold, lum + dOffset);',
    '    outRgb = mix(u_darkColor, u_lightColor, bit);',
    '  } else if (u_colorMode == 1) {',
    '    float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));',
    '    float steps = max(1.0, u_levels - 1.0);',
    '    float q = floor(clamp(lum + dOffset / steps, 0.0, 1.0) * steps + 0.5) / steps;',
    '    outRgb = vec3(q);',
    '  } else {',
    '    float steps = max(1.0, u_levels - 1.0);',
    '    vec3 q = floor(clamp(rgb + vec3(dOffset / steps), 0.0, 1.0) * steps + 0.5) / steps;',
    '    outRgb = q;',
    '  }',
    '',
    '  float outAlpha = (u_preserveAlpha == 1) ? a : 1.0;',
    '  vec4 fxCol = vec4(clamp(outRgb, 0.0, 1.0) * outAlpha, outAlpha);',
    '  gl_FragColor = mix(orig, fxCol, u_mix);',
    '}'
  ].join('\n');

  function isGpuAlgorithm(algo) {
    const a = String(algo || 'floyd_steinberg').toLowerCase();
    return a === 'bayer_4x4' || a === 'bayer_8x8' || a === 'noise';
  }

  function parseParams(fx, unitScale) {
    const algo = String((fx && fx.algorithm) || 'floyd_steinberg').toLowerCase();
    const colorMode = String((fx && fx.colorMode) || 'duotone').toLowerCase();
    const rawPixel = Math.max(1, Math.min(32, Number(fx && fx.pixelSize !== undefined ? fx.pixelSize : 2) || 2));
    const effPixel = Math.max(1, rawPixel * (unitScale > 0 ? unitScale : 1));
    const levels = Math.max(2, Math.min(8, Math.round(Number(fx && fx.levels !== undefined ? fx.levels : 2) || 2)));
    const threshold = Math.max(0, Math.min(100, Number(fx && fx.threshold !== undefined ? fx.threshold : 50))) / 100;
    const contrast = Math.max(-100, Math.min(100, Number(fx && fx.contrast !== undefined ? fx.contrast : 10))) / 100;
    const diffusion = Math.max(0, Math.min(150, Number(fx && fx.diffusion !== undefined ? fx.diffusion : 100))) / 100;
    const serpentine = !(fx && (fx.serpentine === 0 || fx.serpentine === false || fx.serpentine === '0'));
    const preserveAlpha = !(fx && (fx.preserveAlpha === 0 || fx.preserveAlpha === false || fx.preserveAlpha === '0'));
    const darkRgb = hexToRgb255((fx && fx.darkColor) || '#0b0e14');
    const lightRgb = hexToRgb255((fx && fx.lightColor) || '#f5f5f0');
    const mix = Math.max(0, Math.min(100, Number(fx && fx.mix !== undefined ? fx.mix : 100))) / 100;

    let algoInt = 0;
    if (algo === 'bayer_8x8') algoInt = 1;
    else if (algo === 'noise') algoInt = 2;

    let modeInt = 0;
    if (colorMode === 'grayscale') modeInt = 1;
    else if (colorMode === 'rgb') modeInt = 2;

    return {
      algo, algoInt, colorMode, modeInt, rawPixel, effPixel,
      levels, threshold, contrast, diffusion, serpentine,
      preserveAlpha, darkRgb, lightRgb, mix
    };
  }

  function initDitherGL() {
    if (_glFailed || typeof document === 'undefined') return false;
    const shared = (window && window.FishEffects && typeof window.FishEffects.getSharedGL === 'function')
      ? window.FishEffects.getSharedGL({ flipY: false, premultiplyUnpack: true })
      : null;

    if (shared) {
      if (_gl === shared.gl && _glGen === shared.gen && _glProg) return true;
      _glCanvas = shared.canvas;
      _gl = shared.gl;
      _glGen = shared.gen;
      _glProg = null;
    } else if (_gl && _glProg) {
      return true;
    }

    try {
      let gl = _gl;
      if (!shared) {
        if (!_glCanvas) _glCanvas = document.createElement('canvas');
        const opts = { alpha: true, depth: false, stencil: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false };
        gl = _glCanvas.getContext('webgl2', opts) || _glCanvas.getContext('webgl', opts) || _glCanvas.getContext('experimental-webgl', opts);
        if (!gl) { _glFailed = true; return false; }
        _gl = gl;
      }

      const compile = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          console.error('[DitherDiffusion GL] Shader error:', gl.getShaderInfoLog(s));
          return null;
        }
        return s;
      };

      const vs = compile(gl.VERTEX_SHADER, VS_SOURCE);
      const fs = compile(gl.FRAGMENT_SHADER, FS_SOURCE);
      if (!vs || !fs) { _glFailed = true; return false; }

      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        _glFailed = true;
        return false;
      }

      _glProg = prog;
      _glUniforms = {
        image: gl.getUniformLocation(prog, 'u_image'),
        resolution: gl.getUniformLocation(prog, 'u_resolution'),
        pixelSize: gl.getUniformLocation(prog, 'u_pixelSize'),
        algo: gl.getUniformLocation(prog, 'u_algo'),
        colorMode: gl.getUniformLocation(prog, 'u_colorMode'),
        levels: gl.getUniformLocation(prog, 'u_levels'),
        threshold: gl.getUniformLocation(prog, 'u_threshold'),
        contrast: gl.getUniformLocation(prog, 'u_contrast'),
        diffusion: gl.getUniformLocation(prog, 'u_diffusion'),
        darkColor: gl.getUniformLocation(prog, 'u_darkColor'),
        lightColor: gl.getUniformLocation(prog, 'u_lightColor'),
        preserveAlpha: gl.getUniformLocation(prog, 'u_preserveAlpha'),
        mix: gl.getUniformLocation(prog, 'u_mix')
      };

      _posBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, _posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, 1, -1, -1, 1, 1, 1, -1]), gl.STATIC_DRAW);

      _uvBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, _uvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 0, 1, 1, 0, 1, 1]), gl.STATIC_DRAW);

      _tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, _tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      return true;
    } catch (_) {
      _glFailed = true;
      return false;
    }
  }

  function ensureErrorBuffers(gridW) {
    const needed = (gridW + 4) * 3;
    if (!_errRow0 || _errCap < needed) {
      _errCap = needed;
      _errRow0 = new Float32Array(needed);
      _errRow1 = new Float32Array(needed);
      _errRow2 = new Float32Array(needed);
    } else {
      _errRow0.fill(0, 0, needed);
      _errRow1.fill(0, 0, needed);
      _errRow2.fill(0, 0, needed);
    }
  }

  // Error diffusion kernel tables: [rowOffset (0..2), dx, weight]
  const KERNELS = {
    floyd_steinberg: [
      [0, 1, 7 / 16],
      [1, -1, 3 / 16], [1, 0, 5 / 16], [1, 1, 1 / 16]
    ],
    atkinson: [
      [0, 1, 1 / 8], [0, 2, 1 / 8],
      [1, -1, 1 / 8], [1, 0, 1 / 8], [1, 1, 1 / 8],
      [2, 0, 1 / 8]
    ],
    jarvis: [
      [0, 1, 7 / 48], [0, 2, 5 / 48],
      [1, -2, 3 / 48], [1, -1, 5 / 48], [1, 0, 7 / 48], [1, 1, 5 / 48], [1, 2, 3 / 48],
      [2, -2, 1 / 48], [2, -1, 3 / 48], [2, 0, 5 / 48], [2, 1, 3 / 48], [2, 2, 1 / 48]
    ],
    stucki: [
      [0, 1, 8 / 42], [0, 2, 4 / 42],
      [1, -2, 2 / 42], [1, -1, 4 / 42], [1, 0, 8 / 42], [1, 1, 4 / 42], [1, 2, 2 / 42],
      [2, -2, 1 / 42], [2, -1, 2 / 42], [2, 0, 4 / 42], [2, 1, 2 / 42], [2, 2, 1 / 42]
    ],
    sierra: [
      [0, 1, 5 / 32], [0, 2, 3 / 32],
      [1, -2, 2 / 32], [1, -1, 4 / 32], [1, 0, 5 / 32], [1, 1, 4 / 32], [1, 2, 2 / 32],
      [2, -1, 2 / 32], [2, 0, 3 / 32], [2, 1, 2 / 32]
    ],
    burkes: [
      [0, 1, 8 / 32], [0, 2, 4 / 32],
      [1, -2, 2 / 32], [1, -1, 4 / 32], [1, 0, 8 / 32], [1, 1, 4 / 32], [1, 2, 2 / 32]
    ]
  };

  function runErrorDiffusionCPU(ctx, el, x, y, w, h, P) {
    if (typeof document === 'undefined') return;
    const rw = Math.max(1, Math.round(w));
    const rh = Math.max(1, Math.round(h));

    // Clamp working grid resolution for interactive performance while keeping crisp pixel scale
    const maxGridSide = 1280;
    let gw = Math.max(2, Math.round(rw / P.effPixel));
    let gh = Math.max(2, Math.round(rh / P.effPixel));
    if (gw > maxGridSide || gh > maxGridSide) {
      const s = maxGridSide / Math.max(gw, gh);
      gw = Math.max(2, Math.round(gw * s));
      gh = Math.max(2, Math.round(gh * s));
    }

    const FX = (typeof window !== 'undefined') ? window.FishEffects : null;
    const hasFxCache = !!(FX && typeof FX.fxOutputKey === 'function');
    const outKey = hasFxCache
      ? FX.fxOutputKey(el, gw, gh, [
          'dd', P.algo, P.modeInt, P.levels,
          P.threshold.toFixed(3), P.contrast.toFixed(3), P.diffusion.toFixed(3),
          P.serpentine ? 1 : 0, P.preserveAlpha ? 1 : 0,
          P.darkRgb.join('.'), P.lightRgb.join('.'), P.mix.toFixed(3)
        ].join('|'))
      : null;

    if (outKey) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      const hit = FX.fxOutputDraw('dither-diffusion', outKey, ctx, x, y, w, h);
      ctx.restore();
      if (hit) return;
    }

    if (!_workCanvas) {
      _workCanvas = document.createElement('canvas');
      _workCtx = _workCanvas.getContext('2d', { willReadFrequently: true });
    }
    if (_workCanvas.width !== gw || _workCanvas.height !== gh) {
      _workCanvas.width = gw;
      _workCanvas.height = gh;
    }

    _workCtx.clearRect(0, 0, gw, gh);
    _workCtx.imageSmoothingEnabled = true;
    try {
      _workCtx.drawImage(el, 0, 0, gw, gh);
    } catch (_) {
      try { ctx.drawImage(el, x, y, w, h); } catch (__) {}
      return;
    }

    let imgData;
    try {
      imgData = _workCtx.getImageData(0, 0, gw, gh);
    } catch (_) {
      try { ctx.drawImage(el, x, y, w, h); } catch (__) {}
      return;
    }

    const data = imgData.data;
    ensureErrorBuffers(gw);
    const kernel = KERNELS[P.algo] || KERNELS.floyd_steinberg;
    const kLen = kernel.length;
    const diffGain = P.diffusion;
    const cFactor = (1.0 + P.contrast) / Math.max(0.05, 1.0 - P.contrast * 0.92);
    const thresh255 = P.threshold * 255.0;
    const steps = Math.max(1, P.levels - 1);
    const invStep255 = 255.0 / steps;
    const modeInt = P.modeInt;
    const dr = P.darkRgb[0], dg = P.darkRgb[1], db = P.darkRgb[2];
    const lr = P.lightRgb[0], lg = P.lightRgb[1], lb = P.lightRgb[2];
    const keepAlpha = P.preserveAlpha;
    const serp = P.serpentine;

    let row0 = _errRow0;
    let row1 = _errRow1;
    let row2 = _errRow2;
    const rowLen = (gw + 4) * 3;

    for (let py = 0; py < gh; py++) {
      const reverse = serp && ((py & 1) === 1);
      const dir = reverse ? -1 : 1;
      const startX = reverse ? (gw - 1) : 0;
      const endX = reverse ? -1 : gw;

      for (let px = startX; px !== endX; px += dir) {
        const pi = (py * gw + px) * 4;
        const a = data[pi + 3];
        const ei = (px + 2) * 3;

        if (keepAlpha && a <= 2) {
          data[pi] = 0; data[pi + 1] = 0; data[pi + 2] = 0; data[pi + 3] = 0;
          continue;
        }

        let r = (data[pi] - 127.5) * cFactor + 127.5;
        let g = (data[pi + 1] - 127.5) * cFactor + 127.5;
        let b = (data[pi + 2] - 127.5) * cFactor + 127.5;
        if (r < 0) r = 0; else if (r > 255) r = 255;
        if (g < 0) g = 0; else if (g > 255) g = 255;
        if (b < 0) b = 0; else if (b > 255) b = 255;

        if (modeInt === 2) {
          // RGB multi-level per-channel error diffusion
          const nr = r + row0[ei];
          const ng = g + row0[ei + 1];
          const nb = b + row0[ei + 2];

          const qr = Math.max(0, Math.min(255, Math.round(nr / invStep255) * invStep255));
          const qg = Math.max(0, Math.min(255, Math.round(ng / invStep255) * invStep255));
          const qb = Math.max(0, Math.min(255, Math.round(nb / invStep255) * invStep255));

          data[pi] = qr;
          data[pi + 1] = qg;
          data[pi + 2] = qb;
          if (!keepAlpha) data[pi + 3] = 255;

          const er = (nr - qr) * diffGain;
          const eg = (ng - qg) * diffGain;
          const eb = (nb - qb) * diffGain;

          for (let ki = 0; ki < kLen; ki++) {
            const tap = kernel[ki];
            const tx = px + tap[1] * dir;
            if (tx < 0 || tx >= gw) continue;
            const wt = tap[2];
            const ti = (tx + 2) * 3;
            const targetRow = tap[0] === 0 ? row0 : (tap[0] === 1 ? row1 : row2);
            targetRow[ti] += er * wt;
            targetRow[ti + 1] += eg * wt;
            targetRow[ti + 2] += eb * wt;
          }
        } else {
          // Luminance error diffusion (Duotone 1-bit or Grayscale N-levels)
          const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b + row0[ei];
          let qLum;
          if (modeInt === 0) {
            const isLight = lum >= thresh255;
            qLum = isLight ? 255 : 0;
            data[pi] = isLight ? lr : dr;
            data[pi + 1] = isLight ? lg : dg;
            data[pi + 2] = isLight ? lb : db;
          } else {
            qLum = Math.max(0, Math.min(255, Math.round(lum / invStep255) * invStep255));
            data[pi] = qLum;
            data[pi + 1] = qLum;
            data[pi + 2] = qLum;
          }
          if (!keepAlpha) data[pi + 3] = 255;

          const err = (lum - qLum) * diffGain;
          for (let ki = 0; ki < kLen; ki++) {
            const tap = kernel[ki];
            const tx = px + tap[1] * dir;
            if (tx < 0 || tx >= gw) continue;
            const ti = (tx + 2) * 3;
            const targetRow = tap[0] === 0 ? row0 : (tap[0] === 1 ? row1 : row2);
            targetRow[ti] += err * tap[2];
          }
        }
      }

      // Rotate rolling error rows with zero allocation
      const tmp = row0;
      row0 = row1;
      row1 = row2;
      row2 = tmp;
      row2.fill(0, 0, rowLen);
    }

    _workCtx.putImageData(imgData, 0, 0);

    if (P.mix < 0.999) {
      try { ctx.drawImage(el, x, y, w, h); } catch (_) {}
      ctx.save();
      ctx.globalAlpha = P.mix;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(_workCanvas, 0, 0, gw, gh, x, y, w, h);
      ctx.restore();
    } else {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(_workCanvas, 0, 0, gw, gh, x, y, w, h);
      ctx.restore();
      if (outKey) FX.fxOutputStore('dither-diffusion', outKey, _workCanvas, 0, 0, gw, gh);
    }
  }

  reg.register({
    id: 'dither-diffusion',
    name: 'Dither Diffusion',
    category: 'lightning',
    icon: 'assets/FXPH.svg',
    keywords: ['omino', 'diffusion', 'dither', 'error diffusion', 'floyd steinberg', 'atkinson', 'jarvis', 'stucki', 'sierra', 'burkes', 'bayer', '1-bit', 'retro', 'pixel'],
    description: 'Omino Diffusion style error-diffusion and ordered dithering (Floyd-Steinberg, Atkinson, Jarvis, Stucki, Sierra, Burkes, Bayer 4x4/8x8) with 1-bit duotone, grayscale, and RGB quantization',
    params: [
      {
        id: 'algorithm',
        label: 'Algorithm',
        type: 'select',
        default: 'floyd_steinberg',
        options: [
          { value: 'floyd_steinberg', label: 'Floyd-Steinberg' },
          { value: 'atkinson', label: 'Atkinson (Mac)' },
          { value: 'jarvis', label: 'Jarvis-Judice-Ninke' },
          { value: 'stucki', label: 'Stucki' },
          { value: 'sierra', label: 'Sierra' },
          { value: 'burkes', label: 'Burkes' },
          { value: 'bayer_4x4', label: 'Bayer 4x4 (GPU)' },
          { value: 'bayer_8x8', label: 'Bayer 8x8 (GPU)' },
          { value: 'noise', label: 'Random Noise (GPU)' }
        ]
      },
      {
        id: 'colorMode',
        label: 'Color Mode',
        type: 'select',
        default: 'duotone',
        options: [
          { value: 'duotone', label: '1-Bit Duotone' },
          { value: 'grayscale', label: 'Grayscale Levels' },
          { value: 'rgb', label: 'RGB Quantized' }
        ]
      },
      { id: 'pixelSize', label: 'Pixel Scale', type: 'number', min: 1, max: 32, default: 2, unit: 'px' },
      { id: 'levels', label: 'Color Levels', type: 'number', min: 2, max: 8, step: 1, default: 2, unit: '', visibleIf: { param: 'colorMode', value: ['grayscale', 'rgb'] } },
      { id: 'threshold', label: 'Threshold', type: 'number', min: 0, max: 100, default: 50, unit: '%', visibleIf: { param: 'colorMode', value: 'duotone' } },
      { id: 'contrast', label: 'Contrast', type: 'number', min: -100, max: 100, default: 10, unit: '%' },
      { id: 'diffusion', label: 'Diffusion Strength', type: 'number', min: 0, max: 150, default: 100, unit: '%' },
      { id: 'serpentine', label: 'Serpentine Scan', type: 'switch', default: 1, visibleIf: { param: 'algorithm', value: ['floyd_steinberg', 'atkinson', 'jarvis', 'stucki', 'sierra', 'burkes'] } },
      { id: 'darkColor', label: 'Dark Color', type: 'color', default: '#0b0e14', visibleIf: { param: 'colorMode', value: 'duotone' } },
      { id: 'lightColor', label: 'Light Color', type: 'color', default: '#f5f5f0', visibleIf: { param: 'colorMode', value: 'duotone' } },
      { id: 'preserveAlpha', label: 'Preserve Alpha', type: 'switch', default: 1 },
      { id: 'mix', label: 'Mix', type: 'number', min: 0, max: 100, default: 100, unit: '%' }
    ],
    gpu: {
      fs: FS_SOURCE,
      supports(fx) {
        const mix = fx && fx.mix !== undefined ? Number(fx.mix) : 100;
        return mix > 0.05 && isGpuAlgorithm(fx && fx.algorithm);
      },
      setup(gl, U, fx, layer, info) {
        const P = parseParams(fx, info.unitScale || 1);
        gl.uniform2f(U('u_resolution'), info.rw, info.rh);
        gl.uniform1f(U('u_pixelSize'), P.effPixel);
        gl.uniform1i(U('u_algo'), P.algoInt);
        gl.uniform1i(U('u_colorMode'), P.modeInt);
        gl.uniform1f(U('u_levels'), P.levels);
        gl.uniform1f(U('u_threshold'), P.threshold);
        gl.uniform1f(U('u_contrast'), P.contrast);
        gl.uniform1f(U('u_diffusion'), P.diffusion);
        gl.uniform3f(U('u_darkColor'), P.darkRgb[0] / 255, P.darkRgb[1] / 255, P.darkRgb[2] / 255);
        gl.uniform3f(U('u_lightColor'), P.lightRgb[0] / 255, P.lightRgb[1] / 255, P.lightRgb[2] / 255);
        gl.uniform1i(U('u_preserveAlpha'), P.preserveAlpha ? 1 : 0);
        gl.uniform1f(U('u_mix'), P.mix);
      }
    },
    render(ctx, el, layer, bounds, fx) {
      if (!ctx || !el) return;
      const x = bounds && bounds.x !== undefined ? bounds.x : 0;
      const y = bounds && bounds.y !== undefined ? bounds.y : 0;
      const w = Math.max(1, bounds && bounds.w !== undefined ? bounds.w : (ctx.canvas ? ctx.canvas.width : 100));
      const h = Math.max(1, bounds && bounds.h !== undefined ? bounds.h : (ctx.canvas ? ctx.canvas.height : 100));
      const unitScale = (bounds && typeof bounds.unitScale === 'number' && bounds.unitScale > 0)
        ? bounds.unitScale
        : ((bounds && typeof bounds.bufferScale === 'number' && bounds.bufferScale > 0) ? bounds.bufferScale : 1);

      const P = parseParams(fx, unitScale);
      if (P.mix <= 0.001) {
        try { ctx.drawImage(el, x, y, w, h); } catch (_) {}
        return;
      }

      // GPU path for ordered Bayer & Noise dithering
      if (isGpuAlgorithm(P.algo) && !_glFailed && initDitherGL()) {
        try {
          const gl = _gl;
          const rw = Math.max(1, Math.round(w));
          const rh = Math.max(1, Math.round(h));
          const FX = (typeof window !== 'undefined') ? window.FishEffects : null;
          const hasFxCache = !!(FX && typeof FX.fxOutputKey === 'function');
          const outKey = hasFxCache
            ? FX.fxOutputKey(el, rw, rh, ['ddg', P.algoInt, P.modeInt, P.effPixel.toFixed(2), P.levels, P.threshold.toFixed(3), P.contrast.toFixed(3), P.diffusion.toFixed(3), P.darkRgb.join('.'), P.lightRgb.join('.'), P.preserveAlpha ? 1 : 0, P.mix.toFixed(3)].join(','))
            : null;
          if (outKey && FX.fxOutputDraw('dither-diffusion', outKey, ctx, x, y, w, h)) return;

          const oy = hasFxCache ? FX.fxFitGLCanvas(_glCanvas, rw, rh) : 0;
          if (!hasFxCache && (_glCanvas.width !== rw || _glCanvas.height !== rh)) {
            _glCanvas.width = rw;
            _glCanvas.height = rh;
          }

          gl.viewport(0, 0, rw, rh);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.useProgram(_glProg);
          gl.activeTexture(gl.TEXTURE0);

          let uploaded = !!(hasFxCache && FX.fxBindSourceTexture(gl, el));
          if (!uploaded) {
            gl.bindTexture(gl.TEXTURE_2D, _tex);
            try {
              gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el);
              uploaded = true;
            } catch (_) {
              if (!_scratchCanvas) {
                _scratchCanvas = document.createElement('canvas');
                _scratchCtx = _scratchCanvas.getContext('2d');
              }
              const maxTex = (_gl && _gl.getParameter(_gl.MAX_TEXTURE_SIZE)) || 4096;
              const rawW = el.videoWidth || el.naturalWidth || el.width || w;
              const rawH = el.videoHeight || el.naturalHeight || el.height || h;
              const sScale = Math.min(1, maxTex / Math.max(1, rawW, rawH));
              const sw = Math.max(1, Math.round(rawW * sScale));
              const sh = Math.max(1, Math.round(rawH * sScale));
              if (_scratchCanvas.width !== sw || _scratchCanvas.height !== sh) {
                _scratchCanvas.width = sw;
                _scratchCanvas.height = sh;
              }
              _scratchCtx.clearRect(0, 0, sw, sh);
              _scratchCtx.drawImage(el, 0, 0, sw, sh);
              try {
                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, _scratchCanvas);
                uploaded = true;
              } catch (__) {}
            }
          }

          if (uploaded) {
            const u = _glUniforms;
            gl.uniform1i(u.image, 0);
            gl.uniform2f(u.resolution, rw, rh);
            gl.uniform1f(u.pixelSize, P.effPixel);
            gl.uniform1i(u.algo, P.algoInt);
            gl.uniform1i(u.colorMode, P.modeInt);
            gl.uniform1f(u.levels, P.levels);
            gl.uniform1f(u.threshold, P.threshold);
            gl.uniform1f(u.contrast, P.contrast);
            gl.uniform1f(u.diffusion, P.diffusion);
            gl.uniform3f(u.darkColor, P.darkRgb[0] / 255, P.darkRgb[1] / 255, P.darkRgb[2] / 255);
            gl.uniform3f(u.lightColor, P.lightRgb[0] / 255, P.lightRgb[1] / 255, P.lightRgb[2] / 255);
            gl.uniform1i(u.preserveAlpha, P.preserveAlpha ? 1 : 0);
            gl.uniform1f(u.mix, P.mix);

            const posLoc = gl.getAttribLocation(_glProg, 'a_pos');
            gl.bindBuffer(gl.ARRAY_BUFFER, _posBuf);
            gl.enableVertexAttribArray(posLoc);
            gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

            const uvLoc = gl.getAttribLocation(_glProg, 'a_uv');
            gl.bindBuffer(gl.ARRAY_BUFFER, _uvBuf);
            gl.enableVertexAttribArray(uvLoc);
            gl.vertexAttribPointer(uvLoc, 2, gl.FLOAT, false, 0, 0);

            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
            ctx.drawImage(_glCanvas, 0, oy, rw, rh, x, y, w, h);
            if (outKey) FX.fxOutputStore('dither-diffusion', outKey, _glCanvas, 0, oy, rw, rh);
            return;
          }
        } catch (_) {}
      }

      // True sequential Error Diffusion (Floyd-Steinberg, Atkinson, Jarvis, Stucki, Sierra, Burkes)
      runErrorDiffusionCPU(ctx, el, x, y, w, h, P);
    }
  });
})(typeof window !== 'undefined' ? window : this);
