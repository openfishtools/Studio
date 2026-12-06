(function(window) {
  'use strict';
  const reg = (window && window.FishEffectsRegistry) || (typeof global !== 'undefined' && global.FishEffectsRegistry);
  if (!reg) return;

  function hexToRgb01(hex) {
    let c = String(hex || '#080a0f').replace('#', '').trim();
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
    'uniform int u_style;',       // 0: square, 1: hexagon, 2: brick, 3: led_matrix
    'uniform float u_cellSize;',
    'uniform float u_aspect;',
    'uniform float u_gap;',
    'uniform vec3 u_gapColor;',
    'uniform float u_mix;',
    '',
    'float hexDist(vec2 p) {',
    '  p = abs(p);',
    '  return max(dot(p, normalize(vec2(1.0, 1.7320508))), p.x);',
    '}',
    '',
    'void main(void) {',
    '  vec4 orig = texture2D(u_image, v_uv);',
    '  vec2 px = v_uv * u_resolution;',
    '  float sz = max(2.0, u_cellSize);',
    '  vec2 cellDim = vec2(sz * u_aspect, sz);',
    '  vec2 sampleUV = v_uv;',
    '  float cellMask = 1.0;',
    '  float aa = max(0.015, 1.2 / sz);',
    '',
    '  if (u_style == 0) {',
    '    // Square mosaic',
    '    vec2 id = floor(px / cellDim);',
    '    vec2 local = fract(px / cellDim) - 0.5;',
    '    sampleUV = ((id + 0.5) * cellDim) / u_resolution;',
    '    if (u_gap > 0.001) {',
    '      float limit = 0.5 * (1.0 - u_gap * 0.75);',
    '      float d = max(abs(local.x), abs(local.y));',
    '      cellMask = 1.0 - smoothstep(limit - aa, limit + aa, d);',
    '    }',
    '  } else if (u_style == 1) {',
    '    // Exact hexagonal honeycomb grid',
    '    vec2 r = vec2(1.0, 1.7320508);',
    '    vec2 h = r * 0.5;',
    '    vec2 p = px / vec2(sz * u_aspect, sz);',
    '    vec2 a = mod(p, r) - h;',
    '    vec2 b = mod(p - h, r) - h;',
    '    vec2 gv = dot(a, a) < dot(b, b) ? a : b;',
    '    vec2 centerP = p - gv;',
    '    sampleUV = (centerP * vec2(sz * u_aspect, sz)) / u_resolution;',
    '    if (u_gap > 0.001) {',
    '      float limit = 0.5 * (1.0 - u_gap * 0.75);',
    '      cellMask = 1.0 - smoothstep(limit - aa, limit + aa, hexDist(gv));',
    '    }',
    '  } else if (u_style == 2) {',
    '    // Masonry Brick offset grid',
    '    vec2 brickDim = vec2(sz * u_aspect * 1.5, sz);',
    '    float row = floor(px.y / brickDim.y);',
    '    float rowOff = mod(row, 2.0) * 0.5;',
    '    float col = floor(px.x / brickDim.x + rowOff);',
    '    vec2 local = vec2(fract(px.x / brickDim.x + rowOff) - 0.5, fract(px.y / brickDim.y) - 0.5);',
    '    sampleUV = vec2(((col - rowOff + 0.5) * brickDim.x), ((row + 0.5) * brickDim.y)) / u_resolution;',
    '    if (u_gap > 0.001) {',
    '      float lx = 0.5 * (1.0 - u_gap * 0.55);',
    '      float ly = 0.5 * (1.0 - u_gap * 0.75);',
    '      float mx = 1.0 - smoothstep(lx - aa, lx + aa, abs(local.x));',
    '      float my = 1.0 - smoothstep(ly - aa, ly + aa, abs(local.y));',
    '      cellMask = mx * my;',
    '    }',
    '  } else {',
    '    // RGB LED Matrix / Subpixel Diode Display',
    '    vec2 id = floor(px / cellDim);',
    '    vec2 local = fract(px / cellDim);',
    '    sampleUV = ((id + 0.5) * cellDim) / u_resolution;',
    '    vec4 sLed = texture2D(u_image, clamp(sampleUV, 0.0005, 0.9995));',
    '    if (sLed.a <= 0.002) { gl_FragColor = vec4(0.0); return; }',
    '    vec3 rgb = clamp(sLed.rgb / sLed.a, 0.0, 1.0);',
    '    float subIdx = floor(local.x * 3.0);',
    '    vec2 subP = vec2(fract(local.x * 3.0) - 0.5, local.y - 0.5);',
    '    float diodeR = 0.44 * (1.0 - u_gap * 0.45);',
    '    float diode = 1.0 - smoothstep(diodeR - 0.08, diodeR + 0.08, length(subP * vec2(1.0, 1.25)));',
    '    vec3 subMask = vec3(step(subIdx, 0.5), step(0.5, subIdx) * step(subIdx, 1.5), step(1.5, subIdx));',
    '    vec3 diodeCol = rgb * (subMask * 1.95 + 0.25);',
    '    vec3 finalLed = mix(u_gapColor, clamp(diodeCol, 0.0, 1.0), diode);',
    '    vec4 fxLed = vec4(finalLed * sLed.a, sLed.a);',
    '    gl_FragColor = mix(orig, fxLed, u_mix);',
    '    return;',
    '  }',
    '',
    '  vec4 sCol = texture2D(u_image, clamp(sampleUV, 0.0005, 0.9995));',
    '  if (sCol.a <= 0.002) {',
    '    gl_FragColor = mix(orig, vec4(0.0), u_mix);',
    '    return;',
    '  }',
    '  vec3 rgb = clamp(sCol.rgb / sCol.a, 0.0, 1.0);',
    '  vec3 outRgb = mix(u_gapColor, rgb, cellMask);',
    '  vec4 fxCol = vec4(outRgb * sCol.a, sCol.a);',
    '  gl_FragColor = mix(orig, fxCol, u_mix);',
    '}'
  ].join('\n');

  function parseParams(fx, unitScale) {
    const style = String((fx && fx.style) || 'square').toLowerCase();
    let styleInt = 0;
    if (style === 'hexagon') styleInt = 1;
    else if (style === 'brick') styleInt = 2;
    else if (style === 'led_matrix') styleInt = 3;

    const rawCell = Math.max(2, Math.min(120, Number(fx && fx.cellSize !== undefined ? fx.cellSize : 16) || 16));
    const effCell = Math.max(2, rawCell * (unitScale > 0 ? unitScale : 1));
    const aspect = Math.max(0.25, Math.min(4.0, Number(fx && fx.aspectRatio !== undefined ? fx.aspectRatio : 1.0) || 1.0));
    const gap = Math.max(0, Math.min(60, Number(fx && fx.gap !== undefined ? fx.gap : 0))) / 100;
    const gapRgb = hexToRgb01((fx && fx.gapColor) || '#080a0f');
    const mix = Math.max(0, Math.min(100, Number(fx && fx.mix !== undefined ? fx.mix : 100))) / 100;

    return { styleInt, effCell, aspect, gap, gapRgb, mix };
  }

  function initPixelateGL() {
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
          console.error('[Pixelate GL] Shader error:', gl.getShaderInfoLog(s));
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
        style: gl.getUniformLocation(prog, 'u_style'),
        cellSize: gl.getUniformLocation(prog, 'u_cellSize'),
        aspect: gl.getUniformLocation(prog, 'u_aspect'),
        gap: gl.getUniformLocation(prog, 'u_gap'),
        gapColor: gl.getUniformLocation(prog, 'u_gapColor'),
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
    id: 'pixelate',
    name: 'Pixelate / Mosaic',
    category: 'warp',
    icon: 'assets/FXPH.svg',
    keywords: ['pixelate', 'mosaic', 'pixel', 'retro', '8bit', 'led', 'matrix', 'hex', 'censor', 'blocks'],
    description: 'GPU mosaic pixelation with Square, Hexagonal honeycomb, Masonry Brick, and RGB LED Matrix diode styles',
    params: [
      {
        id: 'style',
        label: 'Mosaic Style',
        type: 'select',
        default: 'square',
        options: [
          { value: 'square', label: 'Square Mosaic' },
          { value: 'hexagon', label: 'Hexagon Grid' },
          { value: 'brick', label: 'Brick Offset' },
          { value: 'led_matrix', label: 'LED Matrix (RGB)' }
        ]
      },
      { id: 'cellSize', label: 'Cell Size', type: 'number', min: 2, max: 120, default: 16, unit: 'px' },
      { id: 'aspectRatio', label: 'Aspect Ratio', type: 'number', min: 0.25, max: 4.0, step: 0.05, default: 1.0, unit: 'x' },
      { id: 'gap', label: 'Grid Gap', type: 'number', min: 0, max: 60, default: 0, unit: '%' },
      { id: 'gapColor', label: 'Gap Color', type: 'color', default: '#080a0f' },
      { id: 'mix', label: 'Mix', type: 'number', min: 0, max: 100, default: 100, unit: '%' }
    ],
    gpu: {
      fs: FS_SOURCE,
      supports(fx) {
        return (fx && fx.mix !== undefined ? Number(fx.mix) : 100) > 0.05;
      },
      setup(gl, U, fx, layer, info) {
        const P = parseParams(fx, info.unitScale || 1);
        gl.uniform2f(U('u_resolution'), info.rw, info.rh);
        gl.uniform1i(U('u_style'), P.styleInt);
        gl.uniform1f(U('u_cellSize'), P.effCell);
        gl.uniform1f(U('u_aspect'), P.aspect);
        gl.uniform1f(U('u_gap'), P.gap);
        gl.uniform3f(U('u_gapColor'), P.gapRgb[0], P.gapRgb[1], P.gapRgb[2]);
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

      if (!_glFailed && initPixelateGL()) {
        try {
          const gl = _gl;
          const rw = Math.max(1, Math.round(w));
          const rh = Math.max(1, Math.round(h));
          const FX = (typeof window !== 'undefined') ? window.FishEffects : null;
          const hasFxCache = !!(FX && typeof FX.fxOutputKey === 'function');
          const outKey = hasFxCache
            ? FX.fxOutputKey(el, rw, rh, ['px', P.styleInt, P.effCell.toFixed(1), P.aspect.toFixed(2), P.gap.toFixed(2), P.gapRgb.join('.'), P.mix.toFixed(2)].join(','))
            : null;
          if (outKey && FX.fxOutputDraw('pixelate', outKey, ctx, x, y, w, h)) return;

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
            gl.uniform1i(u.style, P.styleInt);
            gl.uniform1f(u.cellSize, P.effCell);
            gl.uniform1f(u.aspect, P.aspect);
            gl.uniform1f(u.gap, P.gap);
            gl.uniform3f(u.gapColor, P.gapRgb[0], P.gapRgb[1], P.gapRgb[2]);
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
            if (outKey) FX.fxOutputStore('pixelate', outKey, _glCanvas, 0, oy, rw, rh);
            return;
          }
        } catch (_) {}
      }

      // Crisp Canvas 2D fallback (square mosaic)
      if (!_scratchCanvas) {
        _scratchCanvas = document.createElement('canvas');
        _scratchCtx = _scratchCanvas.getContext('2d');
      }
      const gw = Math.max(1, Math.round(w / Math.max(2, P.effCell * P.aspect)));
      const gh = Math.max(1, Math.round(h / Math.max(2, P.effCell)));
      if (_scratchCanvas.width !== gw || _scratchCanvas.height !== gh) {
        _scratchCanvas.width = gw;
        _scratchCanvas.height = gh;
      }
      _scratchCtx.clearRect(0, 0, gw, gh);
      try {
        _scratchCtx.drawImage(el, 0, 0, gw, gh);
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(_scratchCanvas, 0, 0, gw, gh, x, y, w, h);
        ctx.restore();
      } catch (_) {}
    }
  });
})(typeof window !== 'undefined' ? window : this);
