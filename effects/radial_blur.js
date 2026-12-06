(function(window) {
  'use strict';
  const reg = (window && window.FishEffectsRegistry) || (typeof global !== 'undefined' && global.FishEffectsRegistry);
  if (!reg) return;

  let _glCanvas = null;
  let _gl = null;
  let _glGen = -1;
  let _progs = {};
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

  function getSampleCount(fx) {
    const q = String((fx && fx.quality) || 'high').toLowerCase();
    let count = 40;
    if (q === 'normal') count = 24;
    else if (q === 'ultra') count = 64;
    const isMobile = (typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent || ''));
    if (isMobile) count = Math.min(count, 32);
    return count;
  }

  function buildRadialFS(sampleCount) {
    return [
      '#ifdef GL_FRAGMENT_PRECISION_HIGH',
      'precision highp float;',
      '#else',
      'precision mediump float;',
      '#endif',
      'varying vec2 v_uv;',
      'uniform sampler2D u_image;',
      'uniform vec2 u_resolution;',
      'uniform int u_blurType;',   // 0: zoom, 1: spin
      'uniform float u_amount;',
      'uniform vec2 u_center;',
      'uniform float u_protect;',
      'uniform int u_zoomMode;',   // 0: standard, 1: brightest, 2: darkest
      '#define RADIAL_SAMPLES ' + sampleCount,
      'void main(void) {',
      '  if (u_amount <= 0.001) {',
      '    gl_FragColor = texture2D(u_image, v_uv);',
      '    return;',
      '  }',
      '  vec2 delta = v_uv - u_center;',
      '  float aspect = u_resolution.x / max(1.0, u_resolution.y);',
      '  vec2 aspectDelta = vec2(delta.x * aspect, delta.y);',
      '  float dist = length(aspectDelta);',
      '',
      '  // Smooth center protection falloff',
      '  float effAmt = u_amount;',
      '  if (u_protect > 0.001) {',
      '    float pFactor = smoothstep(u_protect * 0.15, u_protect * 0.72 + 0.05, dist);',
      '    effAmt *= pFactor;',
      '  }',
      '  if (effAmt <= 0.0005) {',
      '    gl_FragColor = texture2D(u_image, v_uv);',
      '    return;',
      '  }',
      '',
      '  // Interleaved Gradient Noise jitter eliminates radial stepping/banding',
      '  float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));',
      '',
      '  vec4 accum = vec4(0.0);',
      '  float totalW = 0.0;',
      '  vec4 bestCol = texture2D(u_image, v_uv);',
      '  float bestLum = dot(bestCol.rgb, vec3(0.2126, 0.7152, 0.0722));',
      '',
      '  float invN = 1.0 / float(RADIAL_SAMPLES);',
      '  for (int i = 0; i < RADIAL_SAMPLES; i++) {',
      '    float fi = (float(i) + ign) * invN;',
      '    vec2 sampleUV;',
      '    if (u_blurType == 0) {',
      '      // Zoom burst inward/outward along radial vector',
      '      float scale = 1.0 - fi * effAmt * 0.65;',
      '      sampleUV = u_center + delta * scale;',
      '    } else {',
      '      // Rotational spin blur centered around (u_center)',
      '      float ang = (fi - 0.5) * effAmt * 1.15;',
      '      float c = cos(ang);',
      '      float s = sin(ang);',
      '      vec2 rot = vec2(aspectDelta.x * c - aspectDelta.y * s, aspectDelta.x * s + aspectDelta.y * c);',
      '      sampleUV = u_center + vec2(rot.x / aspect, rot.y);',
      '    }',
      '    vec4 sCol = (sampleUV.x < 0.0 || sampleUV.x > 1.0 || sampleUV.y < 0.0 || sampleUV.y > 1.0)',
      '      ? vec4(0.0)',
      '      : texture2D(u_image, sampleUV);',
      '    float wt = 1.0 - fi * 0.45;',
      '    if (u_zoomMode == 0) {',
      '      accum += sCol * wt;',
      '      totalW += wt;',
      '    } else if (u_zoomMode == 1) {',
      '      float lum = dot(sCol.rgb, vec3(0.2126, 0.7152, 0.0722));',
      '      if (lum > bestLum) { bestLum = lum; bestCol = sCol; }',
      '      accum += sCol * wt;',
      '      totalW += wt;',
      '    } else {',
      '      float lum = dot(sCol.rgb, vec3(0.2126, 0.7152, 0.0722)) + (1.0 - sCol.a) * 2.0;',
      '      if (lum < bestLum) { bestLum = lum; bestCol = sCol; }',
      '      accum += sCol * wt;',
      '      totalW += wt;',
      '    }',
      '  }',
      '',
      '  vec4 avg = accum / max(0.0001, totalW);',
      '  if (u_zoomMode == 1) {',
      '    gl_FragColor = mix(avg, bestCol, 0.62);',
      '  } else if (u_zoomMode == 2) {',
      '    gl_FragColor = mix(avg, bestCol, 0.62);',
      '  } else {',
      '    gl_FragColor = avg;',
      '  }',
      '}'
    ].join('\n');
  }

  function parseParams(fx) {
    const blurTypeStr = String((fx && fx.blurType) || 'zoom').toLowerCase();
    const blurType = (blurTypeStr === 'spin') ? 1 : 0;
    const amount = Math.max(0, Math.min(100, Number(fx && fx.amount !== undefined ? fx.amount : 35))) / 100;
    const cx = 0.5 + (Math.max(-100, Math.min(100, Number(fx && fx.centerX !== undefined ? fx.centerX : 0))) / 200);
    const cy = 0.5 + (Math.max(-100, Math.min(100, Number(fx && fx.centerY !== undefined ? fx.centerY : 0))) / 200);
    const protect = Math.max(0, Math.min(100, Number(fx && fx.protectCenter !== undefined ? fx.protectCenter : 10))) / 100;
    const modeStr = String((fx && fx.zoomMode) || 'standard').toLowerCase();
    let zoomMode = 0;
    if (modeStr === 'brightest') zoomMode = 1;
    else if (modeStr === 'darkest') zoomMode = 2;
    const samples = getSampleCount(fx);
    return { blurType, amount, cx, cy, protect, zoomMode, samples };
  }

  function initRadialGL() {
    if (_glFailed || typeof document === 'undefined') return false;
    const shared = (window && window.FishEffects && typeof window.FishEffects.getSharedGL === 'function')
      ? window.FishEffects.getSharedGL({ flipY: false, premultiplyUnpack: true })
      : null;

    if (shared) {
      if (_gl === shared.gl && _glGen === shared.gen && _posBuf && _uvBuf && _tex) return true;
      _glCanvas = shared.canvas;
      _gl = shared.gl;
      _glGen = shared.gen;
      _progs = {}; _posBuf = null; _uvBuf = null; _tex = null;
    } else if (_gl && _posBuf && _uvBuf && _tex) {
      return true;
    }

    try {
      let gl = _gl;
      if (!shared) {
        if (!_glCanvas) {
          _glCanvas = document.createElement('canvas');
          _glCanvas.addEventListener('webglcontextlost', (e) => {
            if (e && e.preventDefault) e.preventDefault();
            _gl = null; _progs = {}; _posBuf = null; _uvBuf = null; _tex = null;
          }, false);
        }
        const opts = { alpha: true, depth: false, stencil: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false };
        gl = _glCanvas.getContext('webgl2', opts) || _glCanvas.getContext('webgl', opts) || _glCanvas.getContext('experimental-webgl', opts);
        if (!gl) { _glFailed = true; return false; }
        _gl = gl;
      }
      if (_glCanvas && !_glCanvas._radialRestoreBound) {
        _glCanvas._radialRestoreBound = true;
        _glCanvas.addEventListener('webglcontextrestored', () => {
          _glFailed = false; _warnedGLFail = false; _gl = null; _progs = {}; _posBuf = null; _uvBuf = null; _tex = null;
          if (typeof window !== 'undefined' && typeof window.redrawComposition === 'function') window.redrawComposition('radialBlurGLRestored');
        }, false);
      }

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

  function getRadialProgram(gl, samples) {
    const key = String(samples);
    if (_progs[key]) return _progs[key];
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        console.error('[RadialBlur GL] Shader error:', gl.getShaderInfoLog(s));
        return null;
      }
      return s;
    };
    const vs = compile(gl.VERTEX_SHADER, VS_SOURCE);
    const fs = compile(gl.FRAGMENT_SHADER, buildRadialFS(samples));
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    const entry = {
      prog,
      u: {
        image: gl.getUniformLocation(prog, 'u_image'),
        resolution: gl.getUniformLocation(prog, 'u_resolution'),
        blurType: gl.getUniformLocation(prog, 'u_blurType'),
        amount: gl.getUniformLocation(prog, 'u_amount'),
        center: gl.getUniformLocation(prog, 'u_center'),
        protect: gl.getUniformLocation(prog, 'u_protect'),
        zoomMode: gl.getUniformLocation(prog, 'u_zoomMode')
      }
    };
    _progs[key] = entry;
    return entry;
  }

  reg.register({
    id: 'radial-blur',
    name: 'Radial Blur',
    category: 'layer',
    icon: 'assets/FXPH.svg',
    keywords: ['radial blur', 'zoom blur', 'spin blur', 'fast blur', 'burst', 'speed', 'motion', 'cc radial'],
    description: 'CC Radial Fast Blur style GPU zoom burst and rotational spin blur with movable center point, center protection, and brightest streak mode',
    params: [
      {
        id: 'blurType',
        label: 'Blur Type',
        type: 'select',
        default: 'zoom',
        options: [
          { value: 'zoom', label: 'Zoom Burst' },
          { value: 'spin', label: 'Spin Rotate' }
        ]
      },
      { id: 'amount', label: 'Amount', type: 'number', min: 0, max: 100, default: 35, unit: '%' },
      { id: 'centerX', label: 'Center X', type: 'number', min: -100, max: 100, default: 0, unit: '%' },
      { id: 'centerY', label: 'Center Y', type: 'number', min: -100, max: 100, default: 0, unit: '%' },
      { id: 'protectCenter', label: 'Protect Center', type: 'number', min: 0, max: 100, default: 10, unit: '%' },
      {
        id: 'zoomMode',
        label: 'Zoom Mode',
        type: 'select',
        default: 'standard',
        options: [
          { value: 'standard', label: 'Standard' },
          { value: 'brightest', label: 'Brightest Streaks' },
          { value: 'darkest', label: 'Darkest' }
        ]
      },
      {
        id: 'quality',
        label: 'Quality',
        type: 'select',
        default: 'high',
        options: [
          { value: 'normal', label: 'Normal (24)' },
          { value: 'high', label: 'High (40)' },
          { value: 'ultra', label: 'Ultra (64)' }
        ]
      }
    ],
    gpu: {
      progKey(fx) { return 'radial-blur:' + getSampleCount(fx); },
      fs(fx) { return buildRadialFS(getSampleCount(fx)); },
      supports(fx) {
        return (fx && fx.amount !== undefined ? Number(fx.amount) : 35) > 0.05;
      },
      setup(gl, U, fx, layer, info) {
        const P = parseParams(fx);
        gl.uniform2f(U('u_resolution'), info.rw, info.rh);
        gl.uniform1i(U('u_blurType'), P.blurType);
        gl.uniform1f(U('u_amount'), P.amount);
        gl.uniform2f(U('u_center'), P.cx, P.cy);
        gl.uniform1f(U('u_protect'), P.protect);
        gl.uniform1i(U('u_zoomMode'), P.zoomMode);
      }
    },
    render(ctx, el, layer, bounds, fx) {
      if (!ctx || !el) return;
      const x = bounds && bounds.x !== undefined ? bounds.x : 0;
      const y = bounds && bounds.y !== undefined ? bounds.y : 0;
      const w = Math.max(1, bounds && bounds.w !== undefined ? bounds.w : (ctx.canvas ? ctx.canvas.width : 100));
      const h = Math.max(1, bounds && bounds.h !== undefined ? bounds.h : (ctx.canvas ? ctx.canvas.height : 100));

      const P = parseParams(fx);
      if (P.amount <= 0.001) {
        try { ctx.drawImage(el, x, y, w, h); } catch (_) {}
        return;
      }

      if (!_glFailed && initRadialGL()) {
        try {
          const gl = _gl;
          const entry = getRadialProgram(gl, P.samples);
          if (entry) {
            const rw = Math.max(1, Math.round(w));
            const rh = Math.max(1, Math.round(h));
            const FX = (typeof window !== 'undefined') ? window.FishEffects : null;
            const hasFxCache = !!(FX && typeof FX.fxOutputKey === 'function');
            const outKey = hasFxCache
              ? FX.fxOutputKey(el, rw, rh, ['rb', P.blurType, P.amount.toFixed(3), P.cx.toFixed(3), P.cy.toFixed(3), P.protect.toFixed(2), P.zoomMode, P.samples].join(','))
              : null;
            if (outKey && FX.fxOutputDraw('radial-blur', outKey, ctx, x, y, w, h)) return;

            const oy = hasFxCache ? FX.fxFitGLCanvas(_glCanvas, rw, rh) : 0;
            if (!hasFxCache && (_glCanvas.width !== rw || _glCanvas.height !== rh)) {
              _glCanvas.width = rw;
              _glCanvas.height = rh;
            }

            gl.viewport(0, 0, rw, rh);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.useProgram(entry.prog);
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
              const u = entry.u;
              gl.uniform1i(u.image, 0);
              gl.uniform2f(u.resolution, rw, rh);
              gl.uniform1i(u.blurType, P.blurType);
              gl.uniform1f(u.amount, P.amount);
              gl.uniform2f(u.center, P.cx, P.cy);
              gl.uniform1f(u.protect, P.protect);
              gl.uniform1i(u.zoomMode, P.zoomMode);

              const posLoc = gl.getAttribLocation(entry.prog, 'a_pos');
              gl.bindBuffer(gl.ARRAY_BUFFER, _posBuf);
              gl.enableVertexAttribArray(posLoc);
              gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

              const uvLoc = gl.getAttribLocation(entry.prog, 'a_uv');
              gl.bindBuffer(gl.ARRAY_BUFFER, _uvBuf);
              gl.enableVertexAttribArray(uvLoc);
              gl.vertexAttribPointer(uvLoc, 2, gl.FLOAT, false, 0, 0);

              gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
              ctx.drawImage(_glCanvas, 0, oy, rw, rh, x, y, w, h);
              if (outKey) FX.fxOutputStore('radial-blur', outKey, _glCanvas, 0, oy, rw, rh);
              return;
            }
          }
        } catch (_) {}
      }

      if (!_warnedGLFail && typeof window !== 'undefined' && typeof window.showEditorToast === 'function') {
        _warnedGLFail = true;
        window.showEditorToast('WebGL penuh/gagal pada efek Radial Blur.', 3500, 'error');
      }
      try { ctx.drawImage(el, x, y, w, h); } catch (_) {}
    }
  });
})(typeof window !== 'undefined' ? window : this);
