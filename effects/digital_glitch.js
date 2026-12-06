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
    'uniform float u_intensity;',
    'uniform float u_blockSize;',
    'uniform float u_rgbSplit;',
    'uniform float u_scanJitter;',
    'uniform float u_colorDrift;',
    'uniform float u_timeStep;',
    'uniform int u_wrapEdges;',
    '',
    'float hash11(float p) {',
    '  p = fract(p * 0.1031);',
    '  p *= p + 33.33;',
    '  p *= p + p;',
    '  return fract(p);',
    '}',
    'float hash12(vec2 p) {',
    '  vec3 p3 = fract(vec3(p.xyx) * 0.1031);',
    '  p3 += dot(p3, p3.yzx + 33.33);',
    '  return fract((p3.x + p3.y) * p3.z);',
    '}',
    'vec4 sampleSafe(vec2 uv) {',
    '  if (u_wrapEdges == 1) {',
    '    return texture2D(u_image, fract(uv));',
    '  }',
    '  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec4(0.0);',
    '  return texture2D(u_image, uv);',
    '}',
    'void main(void) {',
    '  float inten = u_intensity;',
    '  if (inten <= 0.001) {',
    '    gl_FragColor = texture2D(u_image, v_uv);',
    '    return;',
    '  }',
    '  vec2 px = v_uv * u_resolution;',
    '  float bSize = max(4.0, u_blockSize);',
    '  float t = u_timeStep;',
    '',
    '  // Layer 1: Wide horizontal slice tear',
    '  float sliceRow = floor(px.y / bSize);',
    '  float sliceRnd = hash12(vec2(sliceRow, t));',
    '  float sliceActive = step(1.0 - inten * 0.65, sliceRnd);',
    '  float sliceDir = (hash12(vec2(sliceRow + 19.3, t * 1.37)) - 0.5) * 2.0;',
    '  float sliceShift = sliceActive * sliceDir * inten * 0.14;',
    '',
    '  // Layer 2: Rectangular macroblock displacement',
    '  vec2 blockCoord = floor(px / vec2(bSize * 2.6, bSize * 0.85));',
    '  float blockRnd = hash12(blockCoord + vec2(t * 7.13, t * 3.91));',
    '  float blockActive = step(1.0 - inten * 0.48, blockRnd);',
    '  float blockShiftX = (hash12(blockCoord + vec2(t * 11.7, 5.2)) - 0.5) * 2.0 * blockActive * inten * 0.10;',
    '  float blockShiftY = (hash12(blockCoord + vec2(3.1, t * 13.3)) - 0.5) * 2.0 * blockActive * inten * 0.025;',
    '',
    '  // Layer 3: High-frequency horizontal scanline jitter',
    '  float lineIdx = floor(px.y * 0.5);',
    '  float lineRnd = hash12(vec2(lineIdx, t * 2.31));',
    '  float lineActive = step(1.0 - u_scanJitter * inten * 0.55, lineRnd);',
    '  float lineShift = lineActive * (hash11(lineIdx + t * 17.0) - 0.5) * 0.055 * u_scanJitter * inten;',
    '',
    '  vec2 dispUV = v_uv + vec2(sliceShift + blockShiftX + lineShift, blockShiftY);',
    '',
    '  // Asymmetric RGB channel separation amplified on active glitch regions',
    '  float boost = 1.0 + (sliceActive + blockActive) * 1.8;',
    '  float splitAmt = u_rgbSplit * inten * 0.022 * boost;',
    '  float splitDir = (hash12(vec2(sliceRow, t + 41.0)) > 0.5) ? 1.0 : -1.0;',
    '  vec2 rUV = dispUV + vec2(splitAmt * splitDir, 0.0);',
    '  vec2 bUV = dispUV - vec2(splitAmt * splitDir, splitAmt * 0.15);',
    '',
    '  vec4 cR = sampleSafe(rUV);',
    '  vec4 cG = sampleSafe(dispUV);',
    '  vec4 cB = sampleSafe(bUV);',
    '',
    '  float outA = max(cG.a, max(cR.a, cB.a));',
    '  if (outA <= 0.001) {',
    '    gl_FragColor = vec4(0.0);',
    '    return;',
    '  }',
    '  float r = cR.a > 0.001 ? (cR.r / cR.a) : 0.0;',
    '  float g = cG.a > 0.001 ? (cG.g / cG.a) : 0.0;',
    '  float b = cB.a > 0.001 ? (cB.b / cB.a) : 0.0;',
    '  vec3 rgb = vec3(r * cR.a, g * cG.a, b * cB.a) / outA;',
    '',
    '  // Optional color drift / signal corruption bursts on macroblocks',
    '  if (u_colorDrift > 0.001) {',
    '    float corrRnd = hash12(blockCoord + vec2(t * 23.1, 9.7));',
    '    if (corrRnd > 1.0 - inten * u_colorDrift * 0.35) {',
    '      vec3 tint = vec3(',
    '        step(0.33, hash12(blockCoord + vec2(t, 1.0))),',
    '        step(0.33, hash12(blockCoord + vec2(t, 2.0))),',
    '        step(0.33, hash12(blockCoord + vec2(t, 3.0)))',
    '      );',
    '      rgb = mix(rgb, abs(1.0 - rgb * 0.65) * mix(vec3(1.0), tint, 0.65), u_colorDrift * 0.72);',
    '    }',
    '    // Subtle static noise snow along active glitch slices',
    '    float snow = (hash12(floor(px * 0.5) + vec2(t * 53.0, t * 19.0)) - 0.5) * 0.28 * u_colorDrift * inten * (sliceActive + lineActive * 0.6);',
    '    rgb = clamp(rgb + vec3(snow), 0.0, 1.0);',
    '  }',
    '',
    '  gl_FragColor = vec4(clamp(rgb, 0.0, 1.0) * outA, outA);',
    '}'
  ].join('\n');

  function parseParams(fx, layer, currentSec, unitScale) {
    const intensity = Math.max(0, Math.min(100, Number(fx && fx.intensity !== undefined ? fx.intensity : 45))) / 100;
    const rawBlock = Math.max(4, Math.min(120, Number(fx && fx.blockSize !== undefined ? fx.blockSize : 28) || 28));
    const effBlock = Math.max(3, rawBlock * (unitScale > 0 ? unitScale : 1));
    const rgbSplit = Math.max(0, Math.min(100, Number(fx && fx.rgbSplit !== undefined ? fx.rgbSplit : 40))) / 100;
    const scanJitter = Math.max(0, Math.min(100, Number(fx && fx.scanJitter !== undefined ? fx.scanJitter : 30))) / 100;
    const colorDrift = Math.max(0, Math.min(100, Number(fx && fx.colorDrift !== undefined ? fx.colorDrift : 25))) / 100;
    const speed = Math.max(0, Math.min(60, Number(fx && fx.speed !== undefined ? fx.speed : 12)));
    const seed = Math.max(1, Number(fx && fx.seed !== undefined ? fx.seed : 17) || 17);
    const wrapEdges = !(fx && (fx.wrapEdges === 0 || fx.wrapEdges === false || fx.wrapEdges === '0'));

    let curSec = getCurrentTime(layer, currentSec);
    const _mbE = (typeof window !== 'undefined') ? window.FishMotionBlurEngine : null;
    if (_mbE && typeof _mbE.snapEffectSec === 'function') curSec = _mbE.snapEffectSec(curSec);
    const timeStep = (speed > 0 ? Math.floor(curSec * speed) : 0) + seed * 13.37;

    return { intensity, effBlock, rgbSplit, scanJitter, colorDrift, timeStep, wrapEdges };
  }

  function initGlitchGL() {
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
      if (_glCanvas && !_glCanvas._glitchRestoreBound) {
        _glCanvas._glitchRestoreBound = true;
        _glCanvas.addEventListener('webglcontextrestored', () => {
          _glFailed = false; _warnedGLFail = false; _gl = null; _glProg = null;
          if (typeof window !== 'undefined' && typeof window.redrawComposition === 'function') window.redrawComposition('glitchGLRestored');
        }, false);
      }

      const compile = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          console.error('[DigitalGlitch GL] Shader error:', gl.getShaderInfoLog(s));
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
        intensity: gl.getUniformLocation(prog, 'u_intensity'),
        blockSize: gl.getUniformLocation(prog, 'u_blockSize'),
        rgbSplit: gl.getUniformLocation(prog, 'u_rgbSplit'),
        scanJitter: gl.getUniformLocation(prog, 'u_scanJitter'),
        colorDrift: gl.getUniformLocation(prog, 'u_colorDrift'),
        timeStep: gl.getUniformLocation(prog, 'u_timeStep'),
        wrapEdges: gl.getUniformLocation(prog, 'u_wrapEdges')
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
    id: 'digital-glitch',
    name: 'Digital Glitch',
    category: 'warp',
    icon: 'assets/FXPH.svg',
    keywords: ['glitch', 'rgb', 'datamosh', 'vhs', 'cyberpunk', 'tear', 'distortion', 'corrupt', 'slice'],
    description: 'Procedural digital signal glitch with macroblock displacement, horizontal tear slices, asymmetric RGB split, scanline jitter, and color corruption bursts',
    params: [
      { id: 'intensity', label: 'Intensity', type: 'number', min: 0, max: 100, default: 45, unit: '%' },
      { id: 'blockSize', label: 'Block Size', type: 'number', min: 4, max: 120, default: 28, unit: 'px' },
      { id: 'rgbSplit', label: 'RGB Split', type: 'number', min: 0, max: 100, default: 40, unit: '%' },
      { id: 'scanJitter', label: 'Scan Jitter', type: 'number', min: 0, max: 100, default: 30, unit: '%' },
      { id: 'colorDrift', label: 'Color Corrupt', type: 'number', min: 0, max: 100, default: 25, unit: '%' },
      { id: 'speed', label: 'Glitch Rate', type: 'number', min: 0, max: 60, default: 12, unit: 'Hz' },
      { id: 'seed', label: 'Seed', type: 'number', min: 1, max: 999, default: 17, unit: '' },
      { id: 'wrapEdges', label: 'Wrap Edges', type: 'switch', default: 1 }
    ],
    gpu: {
      fs: FS_SOURCE,
      supports(fx) {
        return (fx && fx.intensity !== undefined ? Number(fx.intensity) : 45) > 0.05;
      },
      setup(gl, U, fx, layer, info) {
        const P = parseParams(fx, layer, info.sec, info.unitScale || 1);
        gl.uniform2f(U('u_resolution'), info.rw, info.rh);
        gl.uniform1f(U('u_intensity'), P.intensity);
        gl.uniform1f(U('u_blockSize'), P.effBlock);
        gl.uniform1f(U('u_rgbSplit'), P.rgbSplit);
        gl.uniform1f(U('u_scanJitter'), P.scanJitter);
        gl.uniform1f(U('u_colorDrift'), P.colorDrift);
        gl.uniform1f(U('u_timeStep'), P.timeStep);
        gl.uniform1i(U('u_wrapEdges'), P.wrapEdges ? 1 : 0);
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
      if (P.intensity <= 0.001) {
        try { ctx.drawImage(el, x, y, w, h); } catch (_) {}
        return;
      }

      if (!_glFailed && initGlitchGL()) {
        try {
          const gl = _gl;
          const rw = Math.max(1, Math.round(w));
          const rh = Math.max(1, Math.round(h));
          const FX = (typeof window !== 'undefined') ? window.FishEffects : null;
          const hasFxCache = !!(FX && typeof FX.fxOutputKey === 'function');
          const outKey = hasFxCache
            ? FX.fxOutputKey(el, rw, rh, ['dg', P.intensity.toFixed(3), P.effBlock.toFixed(1), P.rgbSplit.toFixed(2), P.scanJitter.toFixed(2), P.colorDrift.toFixed(2), P.timeStep.toFixed(2), P.wrapEdges ? 1 : 0].join(','))
            : null;
          if (outKey && FX.fxOutputDraw('digital-glitch', outKey, ctx, x, y, w, h)) return;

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
            gl.uniform1f(u.intensity, P.intensity);
            gl.uniform1f(u.blockSize, P.effBlock);
            gl.uniform1f(u.rgbSplit, P.rgbSplit);
            gl.uniform1f(u.scanJitter, P.scanJitter);
            gl.uniform1f(u.colorDrift, P.colorDrift);
            gl.uniform1f(u.timeStep, P.timeStep);
            gl.uniform1i(u.wrapEdges, P.wrapEdges ? 1 : 0);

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
            if (outKey) FX.fxOutputStore('digital-glitch', outKey, _glCanvas, 0, oy, rw, rh);
            return;
          }
        } catch (_) {}
      }

      if (!_warnedGLFail && typeof window !== 'undefined' && typeof window.showEditorToast === 'function') {
        _warnedGLFail = true;
        window.showEditorToast('WebGL penuh/gagal pada efek Digital Glitch.', 3500, 'error');
      }
      try { ctx.drawImage(el, x, y, w, h); } catch (_) {}
    }
  });
})(typeof window !== 'undefined' ? window : this);
