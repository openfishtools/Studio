(function(window) {
  'use strict';
  const reg = (window && window.FishEffectsRegistry) || (typeof global !== 'undefined' && global.FishEffectsRegistry);
  if (!reg) return;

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
    'uniform int u_mirroring;',   // 0: radial, 1: flower, 2: star, 3: wheel, 4: unfold, 5: mirror
    'uniform float u_segments;',
    'uniform float u_size;',
    'uniform float u_rotation;',
    'uniform float u_sourceAngle;',
    'uniform vec2 u_center;',
    'uniform float u_mix;',
    '',
    'const float PI = 3.141592653589793;',
    'const float TWO_PI = 6.283185307179586;',
    '',
    'mat2 rot2(float a) {',
    '  float c = cos(a);',
    '  float s = sin(a);',
    '  return mat2(c, -s, s, c);',
    '}',
    '',
    'vec2 mirrorUV(vec2 uv) {',
    '  vec2 m = mod(uv, 2.0);',
    '  if (m.x < 0.0) m.x += 2.0;',
    '  if (m.y < 0.0) m.y += 2.0;',
    '  vec2 f = mix(m, 2.0 - m, step(1.0, m));',
    '  return clamp(f, 0.0005, 0.9995);',
    '}',
    '',
    'vec2 foldPolar(vec2 p, float segs) {',
    '  float r = length(p);',
    '  float a = atan(p.y, p.x);',
    '  float slice = TWO_PI / max(2.0, segs);',
    '  a = mod(a + TWO_PI * 4.0, slice);',
    '  if (a > slice * 0.5) a = slice - a;',
    '  return vec2(cos(a), sin(a)) * r;',
    '}',
    '',
    'void main(void) {',
    '  vec4 orig = texture2D(u_image, v_uv);',
    '  float aspect = u_resolution.x / max(1.0, u_resolution.y);',
    '  vec2 p = v_uv - u_center;',
    '  p.x *= aspect;',
    '  p = rot2(u_rotation) * p;',
    '  p /= max(0.05, u_size);',
    '',
    '  vec2 q = p;',
    '  if (u_mirroring == 0) {',
    '    // Radial Mandala Kaleidoscope (N segments)',
    '    q = foldPolar(p, u_segments);',
    '  } else if (u_mirroring == 1) {',
    '    // CC Kaleida Flower: hexagonal cell repeat + 6-petal mirror fold',
    '    vec2 r = vec2(1.0, 1.7320508);',
    '    vec2 h = r * 0.5;',
    '    vec2 gp = p * 2.0;',
    '    vec2 a = mod(gp, r) - h;',
    '    vec2 b = mod(gp - h, r) - h;',
    '    vec2 gv = dot(a, a) < dot(b, b) ? a : b;',
    '    q = foldPolar(gv, 6.0);',
    '  } else if (u_mirroring == 2) {',
    '    // CC Kaleida Star: mirrored triangular lattice + 12-way fold',
    '    vec2 tp = abs(mod(p * 2.0 + 1.0, 2.0) - 1.0) - 0.5;',
    '    q = foldPolar(tp, 12.0);',
    '  } else if (u_mirroring == 3) {',
    '    // CC Kaleida Wheel: tiled 8-way octagonal pinwheel',
    '    vec2 tp = abs(mod(p * 2.0 + 1.0, 2.0) - 1.0) - 0.5;',
    '    q = foldPolar(tp, 8.0);',
    '  } else if (u_mirroring == 4) {',
    '    // CC Kaleida Unfold: 4-quadrant symmetric mirror tiling',
    '    q = abs(mod(p * 2.0 + 1.0, 2.0) - 1.0) - 0.5;',
    '  } else {',
    '    // Clean Single-Axis Mirror',
    '    q = vec2(abs(p.x), p.y);',
    '  }',
    '',
    '  q = rot2(u_sourceAngle) * q;',
    '  q.x /= aspect;',
    '  vec2 sampleUV = mirrorUV(q + u_center);',
    '  vec4 fxCol = texture2D(u_image, sampleUV);',
    '  gl_FragColor = mix(orig, fxCol, u_mix);',
    '}'
  ].join('\n');

  function parseParams(fx) {
    const mirrorStr = String((fx && fx.mirroring) || 'radial').toLowerCase();
    let mirrorInt = 0;
    if (mirrorStr === 'flower') mirrorInt = 1;
    else if (mirrorStr === 'star') mirrorInt = 2;
    else if (mirrorStr === 'wheel') mirrorInt = 3;
    else if (mirrorStr === 'unfold') mirrorInt = 4;
    else if (mirrorStr === 'mirror') mirrorInt = 5;

    const segments = Math.max(2, Math.min(24, Math.round(Number(fx && fx.segments !== undefined ? fx.segments : 8) || 8)));
    const size = Math.max(0.1, Math.min(4.0, (Number(fx && fx.size !== undefined ? fx.size : 100) || 100) / 100));
    const rotRad = ((Number(fx && fx.rotation !== undefined ? fx.rotation : 0) || 0) * Math.PI) / 180;
    const srcRad = ((Number(fx && fx.sourceAngle !== undefined ? fx.sourceAngle : 0) || 0) * Math.PI) / 180;
    const cx = 0.5 + (Math.max(-100, Math.min(100, Number(fx && fx.centerX !== undefined ? fx.centerX : 0))) / 200);
    const cy = 0.5 + (Math.max(-100, Math.min(100, Number(fx && fx.centerY !== undefined ? fx.centerY : 0))) / 200);
    const mix = Math.max(0, Math.min(100, Number(fx && fx.mix !== undefined ? fx.mix : 100))) / 100;

    return { mirrorInt, segments, size, rotRad, srcRad, cx, cy, mix };
  }

  function initKaleidoGL() {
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
      if (_glCanvas && !_glCanvas._kaleidoRestoreBound) {
        _glCanvas._kaleidoRestoreBound = true;
        _glCanvas.addEventListener('webglcontextrestored', () => {
          _glFailed = false; _warnedGLFail = false; _gl = null; _glProg = null;
          if (typeof window !== 'undefined' && typeof window.redrawComposition === 'function') window.redrawComposition('kaleidoGLRestored');
        }, false);
      }

      const compile = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          console.error('[Kaleidoscope GL] Shader error:', gl.getShaderInfoLog(s));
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
        mirroring: gl.getUniformLocation(prog, 'u_mirroring'),
        segments: gl.getUniformLocation(prog, 'u_segments'),
        size: gl.getUniformLocation(prog, 'u_size'),
        rotation: gl.getUniformLocation(prog, 'u_rotation'),
        sourceAngle: gl.getUniformLocation(prog, 'u_sourceAngle'),
        center: gl.getUniformLocation(prog, 'u_center'),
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

  reg.register({
    id: 'kaleidoscope',
    name: 'Kaleidoscope',
    category: 'warp',
    icon: 'assets/FXPH.svg',
    keywords: ['kaleidoscope', 'cc kaleida', 'kaleida', 'mirror', 'symmetry', 'mandala', 'flower', 'trippy'],
    description: 'CC Kaleida style GPU mirroring kaleidoscope with Radial Mandala, Flower, Star, Wheel, Unfold, and Mirror symmetry patterns',
    params: [
      {
        id: 'mirroring',
        label: 'Mirroring',
        type: 'select',
        default: 'radial',
        options: [
          { value: 'radial', label: 'Radial Mandala' },
          { value: 'flower', label: 'Flower' },
          { value: 'star', label: 'Star' },
          { value: 'wheel', label: 'Wheel' },
          { value: 'unfold', label: 'Unfold' },
          { value: 'mirror', label: 'Single Mirror' }
        ]
      },
      { id: 'segments', label: 'Segments', type: 'number', min: 2, max: 24, step: 1, default: 8, unit: '', visibleIf: { param: 'mirroring', value: 'radial' } },
      { id: 'size', label: 'Size', type: 'number', min: 10, max: 400, default: 100, unit: '%' },
      { id: 'rotation', label: 'Rotation', type: 'angle', default: 0, unit: '°' },
      { id: 'sourceAngle', label: 'Source Angle', type: 'angle', default: 0, unit: '°' },
      { id: 'centerX', label: 'Center X', type: 'number', min: -100, max: 100, default: 0, unit: '%' },
      { id: 'centerY', label: 'Center Y', type: 'number', min: -100, max: 100, default: 0, unit: '%' },
      { id: 'mix', label: 'Mix', type: 'number', min: 0, max: 100, default: 100, unit: '%' }
    ],
    gpu: {
      fs: FS_SOURCE,
      supports(fx) {
        return (fx && fx.mix !== undefined ? Number(fx.mix) : 100) > 0.05;
      },
      setup(gl, U, fx, layer, info) {
        const P = parseParams(fx);
        gl.uniform2f(U('u_resolution'), info.rw, info.rh);
        gl.uniform1i(U('u_mirroring'), P.mirrorInt);
        gl.uniform1f(U('u_segments'), P.segments);
        gl.uniform1f(U('u_size'), P.size);
        gl.uniform1f(U('u_rotation'), P.rotRad);
        gl.uniform1f(U('u_sourceAngle'), P.srcRad);
        gl.uniform2f(U('u_center'), P.cx, P.cy);
        gl.uniform1f(U('u_mix'), P.mix);
      }
    },
    render(ctx, el, layer, bounds, fx) {
      if (!ctx || !el) return;
      const x = bounds && bounds.x !== undefined ? bounds.x : 0;
      const y = bounds && bounds.y !== undefined ? bounds.y : 0;
      const w = Math.max(1, bounds && bounds.w !== undefined ? bounds.w : (ctx.canvas ? ctx.canvas.width : 100));
      const h = Math.max(1, bounds && bounds.h !== undefined ? bounds.h : (ctx.canvas ? ctx.canvas.height : 100));

      const P = parseParams(fx);
      if (P.mix <= 0.001) {
        try { ctx.drawImage(el, x, y, w, h); } catch (_) {}
        return;
      }

      if (!_glFailed && initKaleidoGL()) {
        try {
          const gl = _gl;
          const rw = Math.max(1, Math.round(w));
          const rh = Math.max(1, Math.round(h));
          const FX = (typeof window !== 'undefined') ? window.FishEffects : null;
          const hasFxCache = !!(FX && typeof FX.fxOutputKey === 'function');
          const outKey = hasFxCache
            ? FX.fxOutputKey(el, rw, rh, ['kl', P.mirrorInt, P.segments, P.size.toFixed(2), P.rotRad.toFixed(3), P.srcRad.toFixed(3), P.cx.toFixed(3), P.cy.toFixed(3), P.mix.toFixed(2)].join(','))
            : null;
          if (outKey && FX.fxOutputDraw('kaleidoscope', outKey, ctx, x, y, w, h)) return;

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
            gl.uniform1i(u.mirroring, P.mirrorInt);
            gl.uniform1f(u.segments, P.segments);
            gl.uniform1f(u.size, P.size);
            gl.uniform1f(u.rotation, P.rotRad);
            gl.uniform1f(u.sourceAngle, P.srcRad);
            gl.uniform2f(u.center, P.cx, P.cy);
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
            if (outKey) FX.fxOutputStore('kaleidoscope', outKey, _glCanvas, 0, oy, rw, rh);
            return;
          }
        } catch (_) {}
      }

      if (!_warnedGLFail && typeof window !== 'undefined' && typeof window.showEditorToast === 'function') {
        _warnedGLFail = true;
        window.showEditorToast('WebGL penuh/gagal pada efek Kaleidoscope.', 3500, 'error');
      }
      try { ctx.drawImage(el, x, y, w, h); } catch (_) {}
    }
  });
})(typeof window !== 'undefined' ? window : this);
