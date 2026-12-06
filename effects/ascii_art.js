(function(window) {
  'use strict';
  const reg = (window && window.FishEffectsRegistry) || (typeof global !== 'undefined' && global.FishEffectsRegistry);
  if (!reg) return;

  function hexToRgb01(hex) {
    let c = String(hex || '#00ff88').replace('#', '').trim();
    if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
    const num = parseInt(c, 16) || 0;
    return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
  }

  // Pre-rendered procedural Glyph Atlas (6 charset rows x 16 glyph slots x 32x32px)
  const ATLAS_COLS = 16;
  const ATLAS_ROWS = 6;
  const GLYPH_PX = 32;
  const CHARSET_COUNTS = [10, 16, 8, 4, 12, 10]; // classic, dense, blocks, binary, matrix, dots

  let _atlasCanvas = null;
  function getGlyphAtlasCanvas() {
    if (_atlasCanvas || typeof document === 'undefined') return _atlasCanvas;
    const c = document.createElement('canvas');
    c.width = ATLAS_COLS * GLYPH_PX;
    c.height = ATLAS_ROWS * GLYPH_PX;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 26px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Courier New", monospace';

    const drawChars = (rowIdx, chars) => {
      const cy = rowIdx * GLYPH_PX + GLYPH_PX * 0.54;
      for (let i = 0; i < chars.length && i < ATLAS_COLS; i++) {
        const ch = chars[i];
        if (ch === ' ') continue;
        ctx.fillText(ch, i * GLYPH_PX + GLYPH_PX * 0.5, cy);
      }
    };

    // Row 0: Classic ASCII (10)
    drawChars(0, ' .:-=+*#%@');
    // Row 1: Dense ASCII (16)
    drawChars(1, ' .,:;i1tfLCG08#@');

    // Row 2: Procedural crisp dither/block shading (8 levels, font-independent)
    const blockY = 2 * GLYPH_PX;
    const bayer4 = [
      0,  8,  2, 10,
      12, 4, 14,  6,
      3, 11,  1,  9,
      15, 7, 13,  5
    ];
    for (let lvl = 1; lvl < 8; lvl++) {
      const ox = lvl * GLYPH_PX + 2;
      const oy = blockY + 2;
      const step = 7;
      const thresh = Math.round((lvl / 7) * 16);
      for (let by = 0; by < 4; by++) {
        for (let bx = 0; bx < 4; bx++) {
          if (bayer4[by * 4 + bx] < thresh) {
            ctx.fillRect(ox + bx * step, oy + by * step, step, step);
          }
        }
      }
    }

    // Row 3: Binary (4)
    drawChars(3, ' .01');

    // Row 4: Matrix / Terminal (12)
    drawChars(4, ' .:-=+01XZ#@');

    // Row 5: Procedural crisp density dot matrix (10 levels, font-independent)
    const dotY = 5 * GLYPH_PX;
    for (let lvl = 1; lvl < 10; lvl++) {
      const cx = lvl * GLYPH_PX + GLYPH_PX * 0.5;
      const cy = dotY + GLYPH_PX * 0.5;
      const r = 1.8 + (lvl / 9) * 11.8;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    _atlasCanvas = c;
    return _atlasCanvas;
  }

  let _glCanvas = null;
  let _gl = null;
  let _glGen = -1;
  let _glProg = null;
  let _glUniforms = null;
  let _posBuf = null;
  let _uvBuf = null;
  let _tex = null;
  let _atlasTex = null;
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
    'uniform sampler2D u_atlas;',
    'uniform vec2 u_resolution;',
    'uniform float u_cellSize;',
    'uniform float u_rowIndex;',
    'uniform float u_glyphCount;',
    'uniform int u_colorMode;',      // 0: original, 1: mono_tint, 2: matrix_green
    'uniform vec3 u_textColor;',
    'uniform vec3 u_bgColor;',
    'uniform int u_transparentBg;',
    'uniform float u_contrast;',
    'uniform float u_brightness;',
    'uniform int u_invert;',
    'uniform float u_mix;',
    '',
    'void main(void) {',
    '  vec4 orig = texture2D(u_image, v_uv);',
    '  float sz = max(4.0, u_cellSize);',
    '  vec2 px = v_uv * u_resolution;',
    '  vec2 cell = floor(px / sz);',
    '  vec2 local = fract(px / sz);',
    '  vec2 sampleUV = clamp(((cell + 0.5) * sz) / u_resolution, 0.0005, 0.9995);',
    '  vec4 sCol = texture2D(u_image, sampleUV);',
    '  if (sCol.a <= 0.002) {',
    '    gl_FragColor = mix(orig, vec4(0.0), u_mix);',
    '    return;',
    '  }',
    '  vec3 rgb = clamp(sCol.rgb / sCol.a, 0.0, 1.0);',
    '  float cFactor = (1.0 + u_contrast) / max(0.05, 1.0 - u_contrast * 0.92);',
    '  vec3 adj = clamp((rgb - 0.5) * cFactor + 0.5 + u_brightness * 0.5, 0.0, 1.0);',
    '  float lum = dot(adj, vec3(0.2126, 0.7152, 0.0722));',
    '  if (u_invert == 1) lum = 1.0 - lum;',
    '',
    '  float gIdx = floor(clamp(lum, 0.0, 0.999) * u_glyphCount);',
    '  vec2 atlasUV = vec2(',
    '    (gIdx + local.x) / 16.0,',
    '    (u_rowIndex + local.y) / 6.0',
    '  );',
    '  float glyphMask = texture2D(u_atlas, atlasUV).a;',
    '',
    '  vec3 fgColor = adj;',
    '  if (u_colorMode == 1) {',
    '    fgColor = u_textColor * (0.35 + 0.75 * lum);',
    '  } else if (u_colorMode == 2) {',
    '    fgColor = mix(vec3(0.0, 0.55, 0.22), vec3(0.45, 1.0, 0.62), lum);',
    '  }',
    '',
    '  vec3 outRgb;',
    '  float outAlpha;',
    '  if (u_transparentBg == 1) {',
    '    outRgb = clamp(fgColor, 0.0, 1.0);',
    '    outAlpha = glyphMask * sCol.a;',
    '  } else {',
    '    outRgb = clamp(mix(u_bgColor, fgColor, glyphMask), 0.0, 1.0);',
    '    outAlpha = sCol.a;',
    '  }',
    '',
    '  vec4 fxCol = vec4(outRgb * outAlpha, outAlpha);',
    '  gl_FragColor = mix(orig, fxCol, u_mix);',
    '}'
  ].join('\n');

  function parseParams(fx, unitScale) {
    const csStr = String((fx && fx.charset) || 'classic').toLowerCase();
    let rowIdx = 0;
    if (csStr === 'dense') rowIdx = 1;
    else if (csStr === 'blocks') rowIdx = 2;
    else if (csStr === 'binary') rowIdx = 3;
    else if (csStr === 'matrix') rowIdx = 4;
    else if (csStr === 'dots') rowIdx = 5;

    const glyphCount = CHARSET_COUNTS[rowIdx] || 10;
    const rawCell = Math.max(4, Math.min(48, Number(fx && fx.cellSize !== undefined ? fx.cellSize : 10) || 10));
    const effCell = Math.max(4, rawCell * (unitScale > 0 ? unitScale : 1));
    const cmStr = String((fx && fx.colorMode) || 'original').toLowerCase();
    let colorMode = 0;
    if (cmStr === 'mono_tint') colorMode = 1;
    else if (cmStr === 'matrix_green') colorMode = 2;

    const textRgb = hexToRgb01((fx && fx.textColor) || '#00ff88');
    const bgRgb = hexToRgb01((fx && fx.bgColor) || '#0a0d12');
    const transparentBg = !!(fx && (fx.transparentBg === 1 || fx.transparentBg === true || fx.transparentBg === '1'));
    const contrast = Math.max(-100, Math.min(100, Number(fx && fx.contrast !== undefined ? fx.contrast : 20))) / 100;
    const brightness = Math.max(-100, Math.min(100, Number(fx && fx.brightness !== undefined ? fx.brightness : 0))) / 100;
    const invert = !!(fx && (fx.invert === 1 || fx.invert === true || fx.invert === '1'));
    const mix = Math.max(0, Math.min(100, Number(fx && fx.mix !== undefined ? fx.mix : 100))) / 100;

    return { rowIdx, glyphCount, effCell, colorMode, textRgb, bgRgb, transparentBg, contrast, brightness, invert, mix };
  }

  function initAsciiGL() {
    if (_glFailed || typeof document === 'undefined') return false;
    const shared = (window && window.FishEffects && typeof window.FishEffects.getSharedGL === 'function')
      ? window.FishEffects.getSharedGL({ flipY: false, premultiplyUnpack: true })
      : null;

    if (shared) {
      if (_gl === shared.gl && _glGen === shared.gen && _glProg && _atlasTex) return true;
      _glCanvas = shared.canvas;
      _gl = shared.gl;
      _glGen = shared.gen;
      _glProg = null;
      _atlasTex = null;
    } else if (_gl && _glProg && _atlasTex) {
      return true;
    }

    try {
      let gl = _gl;
      if (!shared) {
        if (!_glCanvas) {
          _glCanvas = document.createElement('canvas');
          _glCanvas.addEventListener('webglcontextlost', (e) => {
            if (e && e.preventDefault) e.preventDefault();
            _gl = null; _glProg = null; _atlasTex = null;
          }, false);
        }
        const opts = { alpha: true, depth: false, stencil: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false };
        gl = _glCanvas.getContext('webgl2', opts) || _glCanvas.getContext('webgl', opts) || _glCanvas.getContext('experimental-webgl', opts);
        if (!gl) { _glFailed = true; return false; }
        _gl = gl;
      }
      if (_glCanvas && !_glCanvas._asciiRestoreBound) {
        _glCanvas._asciiRestoreBound = true;
        _glCanvas.addEventListener('webglcontextrestored', () => {
          _glFailed = false; _warnedGLFail = false; _gl = null; _glProg = null; _atlasTex = null;
          if (typeof window !== 'undefined' && typeof window.redrawComposition === 'function') window.redrawComposition('asciiGLRestored');
        }, false);
      }

      const compile = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          console.error('[AsciiArt GL] Shader error:', gl.getShaderInfoLog(s));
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
        atlas: gl.getUniformLocation(prog, 'u_atlas'),
        resolution: gl.getUniformLocation(prog, 'u_resolution'),
        cellSize: gl.getUniformLocation(prog, 'u_cellSize'),
        rowIndex: gl.getUniformLocation(prog, 'u_rowIndex'),
        glyphCount: gl.getUniformLocation(prog, 'u_glyphCount'),
        colorMode: gl.getUniformLocation(prog, 'u_colorMode'),
        textColor: gl.getUniformLocation(prog, 'u_textColor'),
        bgColor: gl.getUniformLocation(prog, 'u_bgColor'),
        transparentBg: gl.getUniformLocation(prog, 'u_transparentBg'),
        contrast: gl.getUniformLocation(prog, 'u_contrast'),
        brightness: gl.getUniformLocation(prog, 'u_brightness'),
        invert: gl.getUniformLocation(prog, 'u_invert'),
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

      // Upload procedural glyph atlas once
      const atlasCanvas = getGlyphAtlasCanvas();
      _atlasTex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, _atlasTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      if (atlasCanvas) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasCanvas);
      }
      gl.activeTexture(gl.TEXTURE0);

      return true;
    } catch (_) {
      _glFailed = true;
      return false;
    }
  }

  reg.register({
    id: 'ascii-art',
    name: 'ASCII Art',
    category: 'lightning',
    icon: 'assets/FXPH.svg',
    keywords: ['ascii', 'matrix', 'text', 'terminal', 'retro', 'glyph', 'blocks', 'binary', 'code', 'braille'],
    description: 'Real-time GPU glyph atlas renderer converting video or graphics into ASCII, dense text, shaded blocks, binary, terminal matrix, or dot patterns',
    params: [
      {
        id: 'charset',
        label: 'Character Set',
        type: 'select',
        default: 'classic',
        options: [
          { value: 'classic', label: 'ASCII Classic' },
          { value: 'dense', label: 'ASCII Dense' },
          { value: 'blocks', label: 'Shaded Blocks' },
          { value: 'binary', label: 'Binary (0/1)' },
          { value: 'matrix', label: 'Terminal Matrix' },
          { value: 'dots', label: 'Density Dots' }
        ]
      },
      { id: 'cellSize', label: 'Cell Size', type: 'number', min: 4, max: 48, default: 10, unit: 'px' },
      {
        id: 'colorMode',
        label: 'Color Mode',
        type: 'select',
        default: 'original',
        options: [
          { value: 'original', label: 'Original Color' },
          { value: 'mono_tint', label: 'Custom Phosphor' },
          { value: 'matrix_green', label: 'Matrix Green' }
        ]
      },
      { id: 'textColor', label: 'Glyph Color', type: 'color', default: '#00ff88', visibleIf: { param: 'colorMode', value: 'mono_tint' } },
      { id: 'bgColor', label: 'Background', type: 'color', default: '#0a0d12', visibleIf: { param: 'transparentBg', value: 0 } },
      { id: 'transparentBg', label: 'Transparent BG', type: 'switch', default: 0 },
      { id: 'contrast', label: 'Contrast', type: 'number', min: -100, max: 100, default: 20, unit: '%' },
      { id: 'brightness', label: 'Brightness', type: 'number', min: -100, max: 100, default: 0, unit: '%' },
      { id: 'invert', label: 'Invert Tone', type: 'switch', default: 0 },
      { id: 'mix', label: 'Mix', type: 'number', min: 0, max: 100, default: 100, unit: '%' }
    ],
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

      if (!_glFailed && initAsciiGL()) {
        try {
          const gl = _gl;
          const rw = Math.max(1, Math.round(w));
          const rh = Math.max(1, Math.round(h));
          const FX = (typeof window !== 'undefined') ? window.FishEffects : null;
          const hasFxCache = !!(FX && typeof FX.fxOutputKey === 'function');
          const outKey = hasFxCache
            ? FX.fxOutputKey(el, rw, rh, ['as', P.rowIdx, P.effCell.toFixed(1), P.colorMode, P.textRgb.join('.'), P.bgRgb.join('.'), P.transparentBg ? 1 : 0, P.contrast.toFixed(2), P.brightness.toFixed(2), P.invert ? 1 : 0, P.mix.toFixed(2)].join(','))
            : null;
          if (outKey && FX.fxOutputDraw('ascii-art', outKey, ctx, x, y, w, h)) return;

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
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, _atlasTex);

            const u = _glUniforms;
            gl.uniform1i(u.image, 0);
            gl.uniform1i(u.atlas, 1);
            gl.uniform2f(u.resolution, rw, rh);
            gl.uniform1f(u.cellSize, P.effCell);
            gl.uniform1f(u.rowIndex, P.rowIdx);
            gl.uniform1f(u.glyphCount, P.glyphCount);
            gl.uniform1i(u.colorMode, P.colorMode);
            gl.uniform3f(u.textColor, P.textRgb[0], P.textRgb[1], P.textRgb[2]);
            gl.uniform3f(u.bgColor, P.bgRgb[0], P.bgRgb[1], P.bgRgb[2]);
            gl.uniform1i(u.transparentBg, P.transparentBg ? 1 : 0);
            gl.uniform1f(u.contrast, P.contrast);
            gl.uniform1f(u.brightness, P.brightness);
            gl.uniform1i(u.invert, P.invert ? 1 : 0);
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
            gl.activeTexture(gl.TEXTURE0);
            ctx.drawImage(_glCanvas, 0, oy, rw, rh, x, y, w, h);
            if (outKey) FX.fxOutputStore('ascii-art', outKey, _glCanvas, 0, oy, rw, rh);
            return;
          }
        } catch (_) {}
      }

      if (!_warnedGLFail && typeof window !== 'undefined' && typeof window.showEditorToast === 'function') {
        _warnedGLFail = true;
        window.showEditorToast('WebGL penuh/gagal pada efek ASCII Art.', 3500, 'error');
      }
      try { ctx.drawImage(el, x, y, w, h); } catch (_) {}
    }
  });
})(typeof window !== 'undefined' ? window : this);
