(function(window) {
  'use strict';
  const reg = (window && window.FishEffectsRegistry) || (typeof global !== 'undefined' && global.FishEffectsRegistry);
  if (!reg) return;

  function getCurrentTime(layer, currentSec) {
    if (typeof currentSec === 'number' && !isNaN(currentSec)) return currentSec;
    if (layer && typeof layer._currentSec === 'number' && !isNaN(layer._currentSec)) return layer._currentSec;
    if (typeof window !== 'undefined') {
      if (typeof window._currentRenderSec === 'number' && !isNaN(window._currentRenderSec)) return window._currentRenderSec;
      if (typeof window.currentPlaybackSec === 'number' && !isNaN(window.currentPlaybackSec)) return window.currentPlaybackSec;
      if (typeof window.currentSec === 'number' && !isNaN(window.currentSec)) return window.currentSec;
      if (window.timelinePanX !== undefined) return Math.max(0, -Math.min(0, window.timelinePanX)) / (window.currentPixelsPerSecond || 80);
    }
    return 0;
  }

  let _glCanvas = null;
  let _gl = null;
  let _glGen = -1;
  let _glProg = null;
  let _glUniforms = null;
  let _posBuf = null;
  let _uvBuf = null;
  let _tex = null;
  let _glFailed = false;
  let _warnedGLFail = false;
  let _scratchCanvas = null;
  let _scratchCtx = null;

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
    'uniform float u_amount;',
    'uniform float u_grainSize;',
    'uniform float u_roughness;',
    'uniform int u_colorMode;',      // 0: monochrome, 1: color
    'uniform float u_colorSat;',
    'uniform float u_shadowResp;',
    'uniform float u_highlightResp;',
    'uniform float u_seedOffset;',
    '',
    'float hash12(vec2 p) {',
    '  vec3 p3 = fract(vec3(p.xyx) * 0.1031);',
    '  p3 += dot(p3, p3.yzx + 33.33);',
    '  return fract((p3.x + p3.y) * p3.z);',
    '}',
    '',
    'float valueNoise(vec2 p) {',
    '  vec2 i = floor(p);',
    '  vec2 f = fract(p);',
    '  f = f * f * (3.0 - 2.0 * f);',
    '  float a = hash12(i);',
    '  float b = hash12(i + vec2(1.0, 0.0));',
    '  float c = hash12(i + vec2(0.0, 1.0));',
    '  float d = hash12(i + vec2(1.0, 1.0));',
    '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);',
    '}',
    '',
    '// Dual-octave organic film grain approximated toward bell-curve distribution',
    'float filmNoise(vec2 coord, float rough) {',
    '  float n1 = valueNoise(coord) + valueNoise(coord + vec2(37.2, 17.9)) - 1.0;',
    '  float n2 = valueNoise(coord * 2.13 + vec2(11.4, 53.7)) - 0.5;',
    '  return mix(n1 * 0.65, n1 * 0.55 + n2 * 0.85, rough);',
    '}',
    '',
    'void main(void) {',
    '  vec4 orig = texture2D(u_image, v_uv);',
    '  if (orig.a <= 0.001 || u_amount <= 0.001) {',
    '    gl_FragColor = orig;',
    '    return;',
    '  }',
    '  vec3 rgb = clamp(orig.rgb / orig.a, 0.0, 1.0);',
    '  float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));',
    '',
    '  // Realistic silver-halide tone curve: strongest in midtones, tunable shadow/highlight roll-off',
    '  float mid = 1.0 - abs(lum - 0.5) * 2.0;',
    '  float shWeight = mix(u_shadowResp, 1.0, smoothstep(0.0, 0.45, lum));',
    '  float hiWeight = mix(u_highlightResp, 1.0, 1.0 - smoothstep(0.55, 1.0, lum));',
    '  float toneEnv = clamp(0.45 + 0.55 * mid, 0.0, 1.0) * shWeight * hiWeight;',
    '',
    '  vec2 gCoord = (v_uv * u_resolution) / max(0.5, u_grainSize) + vec2(u_seedOffset * 17.31, u_seedOffset * 29.17);',
    '  float gLuma = filmNoise(gCoord, u_roughness);',
    '  vec3 grain = vec3(gLuma);',
    '',
    '  if (u_colorMode == 1) {',
    '    float gR = filmNoise(gCoord + vec2(13.7, 71.3), u_roughness);',
    '    float gG = filmNoise(gCoord + vec2(43.1, 19.9), u_roughness);',
    '    float gB = filmNoise(gCoord + vec2(89.3, 61.7), u_roughness);',
    '    grain = mix(vec3(gLuma), vec3(gR, gG, gB), u_colorSat);',
    '  }',
    '',
    '  vec3 outRgb = clamp(rgb + grain * u_amount * 0.42 * toneEnv, 0.0, 1.0);',
    '  gl_FragColor = vec4(outRgb * orig.a, orig.a);',
    '}'
  ].join('\n');

  function parseParams(fx, layer, currentSec, unitScale) {
    const amount = Math.max(0, Math.min(100, Number(fx && fx.amount !== undefined ? fx.amount : 28))) / 100;
    const rawSize = Math.max(0.5, Math.min(6.0, Number(fx && fx.grainSize !== undefined ? fx.grainSize : 1.4) || 1.4));
    const effSize = Math.max(0.5, rawSize * (unitScale > 0 ? unitScale : 1));
    const roughness = Math.max(0, Math.min(100, Number(fx && fx.roughness !== undefined ? fx.roughness : 50))) / 100;
    const colorModeStr = String((fx && fx.colorMode) || 'monochrome').toLowerCase();
    const colorMode = (colorModeStr === 'color') ? 1 : 0;
    const colorSat = Math.max(0, Math.min(100, Number(fx && fx.colorSaturation !== undefined ? fx.colorSaturation : 60))) / 100;
    const shadowResp = Math.max(0, Math.min(100, Number(fx && fx.shadowResponse !== undefined ? fx.shadowResponse : 65))) / 100;
    const highlightResp = Math.max(0, Math.min(100, Number(fx && fx.highlightResponse !== undefined ? fx.highlightResponse : 40))) / 100;
    const animated = !(fx && (fx.animated === 0 || fx.animated === false || fx.animated === '0'));
    const seed = Math.max(1, Number(fx && fx.seed !== undefined ? fx.seed : 1) || 1);

    let frameStep = 0;
    if (animated) {
      let curSec = getCurrentTime(layer, currentSec);
      const _mbE = (typeof window !== 'undefined') ? window.FishMotionBlurEngine : null;
      if (_mbE && typeof _mbE.snapEffectSec === 'function') curSec = _mbE.snapEffectSec(curSec);
      const fps = (typeof window !== 'undefined' && typeof window.getProjectFps === 'function') ? (window.getProjectFps() || 24) : 24;
      frameStep = Math.floor(curSec * fps) % 4096;
    }
    const seedOffset = (seed * 7.13 + frameStep * 1.6180339) % 1000.0;

    return { amount, effSize, roughness, colorMode, colorSat, shadowResp, highlightResp, seedOffset };
  }

  function initGrainGL() {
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
        if (!_glCanvas) {
          _glCanvas = document.createElement('canvas');
          _glCanvas.addEventListener('webglcontextlost', (e) => {
            if (e && e.preventDefault) e.preventDefault();
            _gl = null; _glProg = null;
          }, false);
        }
        const opts = { alpha: true, depth: false, stencil: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false };
        gl = _glCanvas.getContext('webgl2', opts) || _glCanvas.getContext('webgl', opts) || _glCanvas.getContext('experimental-webgl', opts);
        if (!gl) { _glFailed = true; return false; }
        _gl = gl;
      }
      if (_glCanvas && !_glCanvas._grainRestoreBound) {
        _glCanvas._grainRestoreBound = true;
        _glCanvas.addEventListener('webglcontextrestored', () => {
          _glFailed = false; _warnedGLFail = false; _gl = null; _glProg = null;
          if (typeof window !== 'undefined' && typeof window.redrawComposition === 'function') window.redrawComposition('filmGrainGLRestored');
        }, false);
      }

      const compile = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          console.error('[FilmGrain GL] Shader error:', gl.getShaderInfoLog(s));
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
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { _glFailed = true; return false; }

      _glProg = prog;
      _glUniforms = {
        image: gl.getUniformLocation(prog, 'u_image'),
        resolution: gl.getUniformLocation(prog, 'u_resolution'),
        amount: gl.getUniformLocation(prog, 'u_amount'),
        grainSize: gl.getUniformLocation(prog, 'u_grainSize'),
        roughness: gl.getUniformLocation(prog, 'u_roughness'),
        colorMode: gl.getUniformLocation(prog, 'u_colorMode'),
        colorSat: gl.getUniformLocation(prog, 'u_colorSat'),
        shadowResp: gl.getUniformLocation(prog, 'u_shadowResp'),
        highlightResp: gl.getUniformLocation(prog, 'u_highlightResp'),
        seedOffset: gl.getUniformLocation(prog, 'u_seedOffset')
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

  reg.register({
    id: 'film-grain',
    name: 'Film Grain',
    category: 'lightning',
    icon: 'assets/FXPH.svg',
    keywords: ['film grain', 'grain', 'noise', '35mm', 'analog', 'cinema', 'vintage', 'texture'],
    description: 'Organic photographic 35mm film grain with luminance midtone response, monochrome or color chroma grain, and frame-locked animation',
    params: [
      { id: 'amount', label: 'Amount', type: 'number', min: 0, max: 100, default: 28, unit: '%' },
      { id: 'grainSize', label: 'Grain Size', type: 'number', min: 0.5, max: 6.0, step: 0.1, default: 1.4, unit: 'px' },
      { id: 'roughness', label: 'Roughness', type: 'number', min: 0, max: 100, default: 50, unit: '%' },
      {
        id: 'colorMode',
        label: 'Grain Color',
        type: 'select',
        default: 'monochrome',
        options: [
          { value: 'monochrome', label: 'Monochrome' },
          { value: 'color', label: 'Color Chroma' }
        ]
      },
      { id: 'colorSaturation', label: 'Color Strength', type: 'number', min: 0, max: 100, default: 60, unit: '%', visibleIf: { param: 'colorMode', value: 'color' } },
      { id: 'shadowResponse', label: 'Shadow Grain', type: 'number', min: 0, max: 100, default: 65, unit: '%' },
      { id: 'highlightResponse', label: 'Highlight Grain', type: 'number', min: 0, max: 100, default: 40, unit: '%' },
      { id: 'animated', label: 'Animate Grain', type: 'switch', default: 1 },
      { id: 'seed', label: 'Seed', type: 'number', min: 1, max: 999, default: 1, unit: '' }
    ],
    gpu: {
      fs: FS_SOURCE,
      supports(fx) {
        return (fx && fx.amount !== undefined ? Number(fx.amount) : 28) > 0.05;
      },
      setup(gl, U, fx, layer, info) {
        const P = parseParams(fx, layer, info.sec, info.unitScale || 1);
        gl.uniform2f(U('u_resolution'), info.rw, info.rh);
        gl.uniform1f(U('u_amount'), P.amount);
        gl.uniform1f(U('u_grainSize'), P.effSize);
        gl.uniform1f(U('u_roughness'), P.roughness);
        gl.uniform1i(U('u_colorMode'), P.colorMode);
        gl.uniform1f(U('u_colorSat'), P.colorSat);
        gl.uniform1f(U('u_shadowResp'), P.shadowResp);
        gl.uniform1f(U('u_highlightResp'), P.highlightResp);
        gl.uniform1f(U('u_seedOffset'), P.seedOffset);
      }
    },
    render(ctx, el, layer, bounds, fx, currentSec) {
      if (!ctx || !el) return;
      const x = bounds && bounds.x !== undefined ? bounds.x : 0;
      const y = bounds && bounds.y !== undefined ? bounds.y : 0;
      const w = Math.max(1, bounds && bounds.w !== undefined ? bounds.w : (ctx.canvas ? ctx.canvas.width : 100));
      const h = Math.max(1, bounds && bounds.h !== undefined ? bounds.h : (ctx.canvas ? ctx.canvas.height : 100));
      const unitScale = (bounds && typeof bounds.unitScale === 'number' && bounds.unitScale > 0)
        ? bounds.unitScale
        : ((bounds && typeof bounds.bufferScale === 'number' && bounds.bufferScale > 0) ? bounds.bufferScale : 1);

      const P = parseParams(fx, layer, currentSec, unitScale);
      if (P.amount <= 0.001) {
        try { ctx.drawImage(el, x, y, w, h); } catch (_) {}
        return;
      }

      if (!_glFailed && initGrainGL()) {
        try {
          const gl = _gl;
          const rw = Math.max(1, Math.round(w));
          const rh = Math.max(1, Math.round(h));
          const FX = (typeof window !== 'undefined') ? window.FishEffects : null;
          const hasFxCache = !!(FX && typeof FX.fxOutputKey === 'function');
          const outKey = hasFxCache
            ? FX.fxOutputKey(el, rw, rh, ['fg', P.amount.toFixed(3), P.effSize.toFixed(2), P.roughness.toFixed(2), P.colorMode, P.colorSat.toFixed(2), P.shadowResp.toFixed(2), P.highlightResp.toFixed(2), P.seedOffset.toFixed(3)].join(','))
            : null;
          if (outKey && FX.fxOutputDraw('film-grain', outKey, ctx, x, y, w, h)) return;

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
            gl.uniform1f(u.amount, P.amount);
            gl.uniform1f(u.grainSize, P.effSize);
            gl.uniform1f(u.roughness, P.roughness);
            gl.uniform1i(u.colorMode, P.colorMode);
            gl.uniform1f(u.colorSat, P.colorSat);
            gl.uniform1f(u.shadowResp, P.shadowResp);
            gl.uniform1f(u.highlightResp, P.highlightResp);
            gl.uniform1f(u.seedOffset, P.seedOffset);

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
            if (outKey) FX.fxOutputStore('film-grain', outKey, _glCanvas, 0, oy, rw, rh);
            return;
          }
        } catch (_) {}
      }

      if (!_warnedGLFail && typeof window !== 'undefined' && typeof window.showEditorToast === 'function') {
        _warnedGLFail = true;
        window.showEditorToast('WebGL penuh/gagal pada efek Film Grain.', 3500, 'error');
      }
      try { ctx.drawImage(el, x, y, w, h); } catch (_) {}
    }
  });
})(typeof window !== 'undefined' ? window : this);
