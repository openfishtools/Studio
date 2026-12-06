(function(window) {
  'use strict';
  const reg = (window && window.FishEffectsRegistry) || (typeof global !== 'undefined' && global.FishEffectsRegistry);
  if (!reg) return;

  function hexToRgb01(hex) {
    let c = String(hex || '#000000').replace('#', '').trim();
    if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
    const num = parseInt(c, 16) || 0;
    return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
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
    'uniform vec2 u_texel;',
    'uniform int u_style;',        // 0: paper_ink, 1: neon_dark, 2: colored_edges, 3: comic_overlay
    'uniform float u_strength;',
    'uniform float u_threshold;',
    'uniform vec3 u_edgeColor;',
    'uniform vec3 u_bgColor;',
    'uniform int u_invert;',
    'uniform int u_transparentBg;',
    'uniform float u_blendOrig;',
    '',
    'vec3 sampleRgb(vec2 uv) {',
    '  vec4 c = texture2D(u_image, clamp(uv, 0.0005, 0.9995));',
    '  return c.a > 0.001 ? clamp(c.rgb / c.a, 0.0, 1.0) : vec3(0.0);',
    '}',
    '',
    'void main(void) {',
    '  vec4 orig = texture2D(u_image, v_uv);',
    '  if (orig.a <= 0.002) {',
    '    gl_FragColor = vec4(0.0);',
    '    return;',
    '  }',
    '  vec2 t = u_texel;',
    '  vec3 c00 = sampleRgb(v_uv + vec2(-t.x, -t.y));',
    '  vec3 c10 = sampleRgb(v_uv + vec2( 0.0, -t.y));',
    '  vec3 c20 = sampleRgb(v_uv + vec2( t.x, -t.y));',
    '  vec3 c01 = sampleRgb(v_uv + vec2(-t.x,  0.0));',
    '  vec3 c11 = clamp(orig.rgb / orig.a, 0.0, 1.0);',
    '  vec3 c21 = sampleRgb(v_uv + vec2( t.x,  0.0));',
    '  vec3 c02 = sampleRgb(v_uv + vec2(-t.x,  t.y));',
    '  vec3 c12 = sampleRgb(v_uv + vec2( 0.0,  t.y));',
    '  vec3 c22 = sampleRgb(v_uv + vec2( t.x,  t.y));',
    '',
    '  // Scharr 3x3 cross-channel gradient operator',
    '  vec3 gx = (c20 * 3.0 + c21 * 10.0 + c22 * 3.0) - (c00 * 3.0 + c01 * 10.0 + c02 * 3.0);',
    '  vec3 gy = (c02 * 3.0 + c12 * 10.0 + c22 * 3.0) - (c00 * 3.0 + c10 * 10.0 + c20 * 3.0);',
    '  vec3 grad = sqrt(gx * gx + gy * gy) / 16.0;',
    '  float rawEdge = max(length(grad) * 0.85, max(grad.r, max(grad.g, grad.b)));',
    '  float edge = clamp((rawEdge - u_threshold * 0.65) * u_strength * 2.4, 0.0, 1.0);',
    '  if (u_invert == 1) edge = 1.0 - edge;',
    '',
    '  vec3 outRgb = c11;',
    '  float outAlpha = orig.a;',
    '',
    '  if (u_style == 0) {',
    '    // Paper Ink (classic Find Edges)',
    '    if (u_transparentBg == 1) {',
    '      outRgb = u_edgeColor;',
    '      outAlpha = edge * orig.a;',
    '    } else {',
    '      outRgb = mix(u_bgColor, u_edgeColor, edge);',
    '      outAlpha = orig.a;',
    '    }',
    '  } else if (u_style == 1) {',
    '    // Dark Neon Glow Edges',
    '    vec3 neon = u_edgeColor * (0.75 + 0.55 * edge);',
    '    if (u_transparentBg == 1) {',
    '      outRgb = clamp(neon, 0.0, 1.0);',
    '      outAlpha = edge * orig.a;',
    '    } else {',
    '      outRgb = clamp(mix(u_bgColor * 0.14, neon, edge), 0.0, 1.0);',
    '      outAlpha = orig.a;',
    '    }',
    '  } else if (u_style == 2) {',
    '    // Colored Edges inheriting source hue',
    '    vec3 boostCol = clamp(c11 * 1.45 + 0.08, 0.0, 1.0);',
    '    if (u_transparentBg == 1) {',
    '      outRgb = boostCol;',
    '      outAlpha = edge * orig.a;',
    '    } else {',
    '      outRgb = mix(u_bgColor * 0.12, boostCol, edge);',
    '      outAlpha = orig.a;',
    '    }',
    '  } else {',
    '    // Comic Ink Overlay directly over source image',
    '    outRgb = mix(c11, u_edgeColor, edge * 0.92);',
    '    outAlpha = orig.a;',
    '  }',
    '',
    '  vec4 fxCol = vec4(clamp(outRgb, 0.0, 1.0) * outAlpha, outAlpha);',
    '  gl_FragColor = mix(fxCol, orig, u_blendOrig);',
    '}'
  ].join('\n');

  function parseParams(fx, unitScale) {
    const styleStr = String((fx && fx.style) || 'paper_ink').toLowerCase();
    let styleInt = 0;
    if (styleStr === 'neon_dark') styleInt = 1;
    else if (styleStr === 'colored_edges') styleInt = 2;
    else if (styleStr === 'comic_overlay') styleInt = 3;

    const strength = Math.max(0, Math.min(300, Number(fx && fx.strength !== undefined ? fx.strength : 120))) / 100;
    const rawThick = Math.max(0.5, Math.min(6.0, Number(fx && fx.thickness !== undefined ? fx.thickness : 1.2) || 1.2));
    const effThick = Math.max(0.5, rawThick * (unitScale > 0 ? unitScale : 1));
    const threshold = Math.max(0, Math.min(100, Number(fx && fx.threshold !== undefined ? fx.threshold : 10))) / 100;
    const edgeRgb = hexToRgb01((fx && fx.edgeColor) || '#111318');
    const bgRgb = hexToRgb01((fx && fx.bgColor) || '#f6f4ef');
    const invert = !!(fx && (fx.invert === 1 || fx.invert === true || fx.invert === '1'));
    const transparentBg = !!(fx && (fx.transparentBg === 1 || fx.transparentBg === true || fx.transparentBg === '1'));
    const blendOrig = Math.max(0, Math.min(100, Number(fx && fx.blendOriginal !== undefined ? fx.blendOriginal : 0))) / 100;

    return { styleInt, strength, effThick, threshold, edgeRgb, bgRgb, invert, transparentBg, blendOrig };
  }

  function initEdgesGL() {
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
      if (_glCanvas && !_glCanvas._edgesRestoreBound) {
        _glCanvas._edgesRestoreBound = true;
        _glCanvas.addEventListener('webglcontextrestored', () => {
          _glFailed = false; _warnedGLFail = false; _gl = null; _glProg = null;
          if (typeof window !== 'undefined' && typeof window.redrawComposition === 'function') window.redrawComposition('findEdgesGLRestored');
        }, false);
      }

      const compile = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          console.error('[FindEdges GL] Shader error:', gl.getShaderInfoLog(s));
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
        texel: gl.getUniformLocation(prog, 'u_texel'),
        style: gl.getUniformLocation(prog, 'u_style'),
        strength: gl.getUniformLocation(prog, 'u_strength'),
        threshold: gl.getUniformLocation(prog, 'u_threshold'),
        edgeColor: gl.getUniformLocation(prog, 'u_edgeColor'),
        bgColor: gl.getUniformLocation(prog, 'u_bgColor'),
        invert: gl.getUniformLocation(prog, 'u_invert'),
        transparentBg: gl.getUniformLocation(prog, 'u_transparentBg'),
        blendOrig: gl.getUniformLocation(prog, 'u_blendOrig')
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
    id: 'find-edges',
    name: 'Find Edges',
    category: 'lightning',
    icon: 'assets/FXPH.svg',
    keywords: ['find edges', 'edges', 'outline', 'sobel', 'scharr', 'sketch', 'comic', 'ink', 'neon', 'contour', 'line art'],
    description: 'Scharr/Sobel cross-channel contour detection with Paper Ink, Dark Neon, Colored Edges, and Comic Ink Overlay styles',
    params: [
      {
        id: 'style',
        label: 'Edge Style',
        type: 'select',
        default: 'paper_ink',
        options: [
          { value: 'paper_ink', label: 'Paper Ink' },
          { value: 'neon_dark', label: 'Dark Neon' },
          { value: 'colored_edges', label: 'Colored Edges' },
          { value: 'comic_overlay', label: 'Comic Ink Overlay' }
        ]
      },
      { id: 'strength', label: 'Edge Strength', type: 'number', min: 0, max: 300, default: 120, unit: '%' },
      { id: 'thickness', label: 'Line Thickness', type: 'number', min: 0.5, max: 6.0, step: 0.1, default: 1.2, unit: 'px' },
      { id: 'threshold', label: 'Threshold', type: 'number', min: 0, max: 100, default: 10, unit: '%' },
      { id: 'edgeColor', label: 'Edge Color', type: 'color', default: '#111318', visibleIf: { param: 'style', value: ['paper_ink', 'neon_dark', 'comic_overlay'] } },
      { id: 'bgColor', label: 'Background Color', type: 'color', default: '#f6f4ef', visibleIf: { param: 'style', value: ['paper_ink', 'neon_dark', 'colored_edges'] } },
      { id: 'invert', label: 'Invert Edges', type: 'switch', default: 0 },
      { id: 'transparentBg', label: 'Transparent BG', type: 'switch', default: 0, visibleIf: { param: 'style', value: ['paper_ink', 'neon_dark', 'colored_edges'] } },
      { id: 'blendOriginal', label: 'Blend Original', type: 'number', min: 0, max: 100, default: 0, unit: '%' }
    ],
    gpu: {
      fs: FS_SOURCE,
      supports(fx) {
        return (fx && fx.blendOriginal !== undefined ? Number(fx.blendOriginal) : 0) < 99.95;
      },
      setup(gl, U, fx, layer, info) {
        const P = parseParams(fx, info.unitScale || 1);
        gl.uniform2f(U('u_texel'), P.effThick / Math.max(1, info.rw), P.effThick / Math.max(1, info.rh));
        gl.uniform1i(U('u_style'), P.styleInt);
        gl.uniform1f(U('u_strength'), P.strength);
        gl.uniform1f(U('u_threshold'), P.threshold);
        gl.uniform3f(U('u_edgeColor'), P.edgeRgb[0], P.edgeRgb[1], P.edgeRgb[2]);
        gl.uniform3f(U('u_bgColor'), P.bgRgb[0], P.bgRgb[1], P.bgRgb[2]);
        gl.uniform1i(U('u_invert'), P.invert ? 1 : 0);
        gl.uniform1i(U('u_transparentBg'), P.transparentBg ? 1 : 0);
        gl.uniform1f(U('u_blendOrig'), P.blendOrig);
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
      if (P.blendOrig >= 0.999) {
        try { ctx.drawImage(el, x, y, w, h); } catch (_) {}
        return;
      }

      if (!_glFailed && initEdgesGL()) {
        try {
          const gl = _gl;
          const rw = Math.max(1, Math.round(w));
          const rh = Math.max(1, Math.round(h));
          const FX = (typeof window !== 'undefined') ? window.FishEffects : null;
          const hasFxCache = !!(FX && typeof FX.fxOutputKey === 'function');
          const outKey = hasFxCache
            ? FX.fxOutputKey(el, rw, rh, ['fe', P.styleInt, P.strength.toFixed(2), P.effThick.toFixed(2), P.threshold.toFixed(2), P.edgeRgb.join('.'), P.bgRgb.join('.'), P.invert ? 1 : 0, P.transparentBg ? 1 : 0, P.blendOrig.toFixed(2)].join(','))
            : null;
          if (outKey && FX.fxOutputDraw('find-edges', outKey, ctx, x, y, w, h)) return;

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
            gl.uniform2f(u.texel, P.effThick / Math.max(1, rw), P.effThick / Math.max(1, rh));
            gl.uniform1i(u.style, P.styleInt);
            gl.uniform1f(u.strength, P.strength);
            gl.uniform1f(u.threshold, P.threshold);
            gl.uniform3f(u.edgeColor, P.edgeRgb[0], P.edgeRgb[1], P.edgeRgb[2]);
            gl.uniform3f(u.bgColor, P.bgRgb[0], P.bgRgb[1], P.bgRgb[2]);
            gl.uniform1i(u.invert, P.invert ? 1 : 0);
            gl.uniform1i(u.transparentBg, P.transparentBg ? 1 : 0);
            gl.uniform1f(u.blendOrig, P.blendOrig);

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
            if (outKey) FX.fxOutputStore('find-edges', outKey, _glCanvas, 0, oy, rw, rh);
            return;
          }
        } catch (_) {}
      }

      if (!_warnedGLFail && typeof window !== 'undefined' && typeof window.showEditorToast === 'function') {
        _warnedGLFail = true;
        window.showEditorToast('WebGL penuh/gagal pada efek Find Edges.', 3500, 'error');
      }
      try { ctx.drawImage(el, x, y, w, h); } catch (_) {}
    }
  });
})(typeof window !== 'undefined' ? window : this);
