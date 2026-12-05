(function(window) {
  'use strict';
  const reg = (window && window.FishEffectsRegistry) || (typeof global !== 'undefined' && global.FishEffectsRegistry);
  if (!reg) return;

  // WebGL hardware acceleration pipeline state cached at module level
  let _glCanvas = null;
  let _gl = null;
  let _glGen = -1;
  let _glProg = null;
  let _glUniforms = null;
  let _posBuf = null;
  let _uvBuf = null;
  let _glTex = null;
  let _lastEl = null;
  let _lastSrc = '';
  let _glFailed = false;

  const VS_SOURCE = [
    'attribute vec2 a_pos;',
    'attribute vec2 a_uv;',
    'varying vec2 v_uv;',
    'void main(void) {',
    '  v_uv = a_uv;',
    '  gl_Position = vec4(a_pos, 0.0, 1.0);',
    '}'
  ].join('\n');

  // After Effects style lens model (pixel space, measured from the optical center):
  //   Reverse OFF (add lens distortion):    r_src = f * tan(r_dst / f)    -> barrel / fisheye look
  //   Reverse ON  (remove lens distortion): r_src = f * atan(r_dst / f)   -> straightens barrel footage
  // f = (reference half-extent) / tan(FOV / 2); the reference is the horizontal, vertical or diagonal half-size.
  // u_zoom implements "Optimal Pixels" (>1 fills the frame, <1 fits the whole picture).
  const FS_SOURCE = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH',
    'precision highp float;',
    '#else',
    'precision mediump float;',
    '#endif',
    'varying vec2 v_uv;',
    'uniform sampler2D u_image;',
    'uniform vec2 u_size;',
    'uniform float u_f;',
    'uniform float u_zoom;',
    'uniform int u_reverse;',
    'uniform vec2 u_center;',
    '',
    'void main(void) {',
    '  vec2 half_px = 0.5 * u_size;',
    '  vec2 p = v_uv * 2.0 - 1.0;',
    '  vec2 dp = (p - u_center) * half_px;',
    '  float rd = length(dp);',
    '  vec2 p2 = p;',
    '  if (rd > 0.0001) {',
    '    vec2 dir = dp / rd;',
    '    float re = rd / u_zoom;',
    '    float rs;',
    '    if (u_reverse == 1) {',
    '      rs = u_f * atan(re / u_f);',
    '    } else {',
    '      float th = re / u_f;',
    '      if (th >= 1.5600) { gl_FragColor = vec4(0.0); return; }',
    '      rs = u_f * tan(th);',
    '    }',
    '    p2 = u_center + dir * rs / half_px;',
    '  }',
    '  vec2 uv_sample = p2 * 0.5 + 0.5;',
    '  if (uv_sample.x < 0.0 || uv_sample.x > 1.0 || uv_sample.y < 0.0 || uv_sample.y > 1.0) {',
    '    gl_FragColor = vec4(0.0);',
    '  } else {',
    '    gl_FragColor = texture2D(u_image, uv_sample);',
    '  }',
    '}'
  ].join('\n');

  function initWebGL() {
    if (typeof document === 'undefined' || _glFailed) return false;
    const shared = (window && window.FishEffects && typeof window.FishEffects.getSharedGL === 'function')
      ? window.FishEffects.getSharedGL({ flipY: false, premultiplyUnpack: true })
      : null;

    if (shared) {
      if (_gl === shared.gl && _glGen === shared.gen && _glProg) return true;
      _glCanvas = shared.canvas;
      _gl = shared.gl;
      _glGen = shared.gen;
      _glProg = null; _lastEl = null; _lastSrc = '';
    } else {
      if (_gl && _gl.isContextLost && _gl.isContextLost()) {
        _gl = null; _glProg = null; _glFailed = false; _lastEl = null; _lastSrc = '';
      }
      if (_gl && _glProg) return true;
    }

    try {
      if (!shared) {
        if (!_glCanvas) _glCanvas = document.createElement('canvas');
        const opts = { alpha: true, depth: false, stencil: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false };
        _gl = _glCanvas.getContext('webgl2', opts) || _glCanvas.getContext('webgl', opts) || _glCanvas.getContext('experimental-webgl', opts);
        if (!_gl) { _glFailed = true; return false; }
      }
      _gl.pixelStorei(_gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);

      function compileShader(type, src) {
        const s = _gl.createShader(type);
        _gl.shaderSource(s, src);
        _gl.compileShader(s);
        if (!_gl.getShaderParameter(s, _gl.COMPILE_STATUS)) {
          console.error('Optic Compensation GL Shader Error:', _gl.getShaderInfoLog(s));
          return null;
        }
        return s;
      }

      const vs = compileShader(_gl.VERTEX_SHADER, VS_SOURCE);
      const fs = compileShader(_gl.FRAGMENT_SHADER, FS_SOURCE);
      if (!vs || !fs) {
        _glFailed = true;
        return false;
      }

      const prog = _gl.createProgram();
      _gl.attachShader(prog, vs);
      _gl.attachShader(prog, fs);
      _gl.linkProgram(prog);
      if (!_gl.getProgramParameter(prog, _gl.LINK_STATUS)) {
        console.error('Optic Compensation GL Link Error:', _gl.getProgramInfoLog(prog));
        _glFailed = true;
        return false;
      }

      _glProg = prog;
      _glUniforms = {
        image: _gl.getUniformLocation(prog, 'u_image'),
        size: _gl.getUniformLocation(prog, 'u_size'),
        focal: _gl.getUniformLocation(prog, 'u_f'),
        zoom: _gl.getUniformLocation(prog, 'u_zoom'),
        reverse: _gl.getUniformLocation(prog, 'u_reverse'),
        center: _gl.getUniformLocation(prog, 'u_center')
      };

      // Fullscreen quad: [-1, 1] clip space and [0, 1] texture UV
      const positions = new Float32Array([
        -1.0,  1.0,
        -1.0, -1.0,
         1.0,  1.0,
         1.0, -1.0
      ]);
      const texCoords = new Float32Array([
        0.0, 0.0,
        0.0, 1.0,
        1.0, 0.0,
        1.0, 1.0
      ]);

      _posBuf = _gl.createBuffer();
      _gl.bindBuffer(_gl.ARRAY_BUFFER, _posBuf);
      _gl.bufferData(_gl.ARRAY_BUFFER, positions, _gl.STATIC_DRAW);

      _uvBuf = _gl.createBuffer();
      _gl.bindBuffer(_gl.ARRAY_BUFFER, _uvBuf);
      _gl.bufferData(_gl.ARRAY_BUFFER, texCoords, _gl.STATIC_DRAW);

      _glTex = _gl.createTexture();
      _gl.bindTexture(_gl.TEXTURE_2D, _glTex);
      _gl.texParameteri(_gl.TEXTURE_2D, _gl.TEXTURE_WRAP_S, _gl.CLAMP_TO_EDGE);
      _gl.texParameteri(_gl.TEXTURE_2D, _gl.TEXTURE_WRAP_T, _gl.CLAMP_TO_EDGE);
      _gl.texParameteri(_gl.TEXTURE_2D, _gl.TEXTURE_MIN_FILTER, _gl.LINEAR);
      _gl.texParameteri(_gl.TEXTURE_2D, _gl.TEXTURE_MAG_FILTER, _gl.LINEAR);

      _gl.disable(_gl.DEPTH_TEST);
      _gl.enable(_gl.BLEND);
      _gl.blendFunc(_gl.ONE, _gl.ONE_MINUS_SRC_ALPHA);

      return true;
    } catch (e) {
      console.warn('Optic Compensation WebGL initialization failed, fallback active:', e);
      _glFailed = true;
      return false;
    }
  }

  function hasValidDimensions(el) {
    if (!el) return false;
    if (el.tagName === 'VIDEO') {
      return el.readyState >= 2 && el.videoWidth > 0 && el.videoHeight > 0;
    }
    if (el.tagName === 'IMG') {
      return el.complete && el.naturalWidth > 0 && el.naturalHeight > 0;
    }
    if (typeof el.width === 'number' && typeof el.height === 'number') {
      return el.width > 0 && el.height > 0;
    }
    return true;
  }

  function isOn(v) { return v === 1 || v === true || v === '1' || v === 'true' || v === 'on'; }

  function srcRadius(re, f, reverse) {
    if (reverse) return f * Math.atan(re / f);
    const th = re / f;
    if (th >= 1.56) return Infinity;
    return f * Math.tan(th);
  }

  // "Optimal Pixels": solve the zoom so the distorted picture exactly fills (or fits inside) the frame.
  function solveOptimalZoom(f, reverse, w, h) {
    const hw = w * 0.5, hh = h * 0.5;
    const pts = [];
    const N = 32;
    for (let i = 0; i < N; i++) {
      const t = (i / N) * 4;
      const side = Math.floor(t), u = t - side;
      let x, y;
      if (side === 0) { x = -hw + u * 2 * hw; y = -hh; }
      else if (side === 1) { x = hw; y = -hh + u * 2 * hh; }
      else if (side === 2) { x = hw - u * 2 * hw; y = hh; }
      else { x = -hw; y = hh - u * 2 * hh; }
      const r = Math.hypot(x, y) || 1e-6;
      const ext = Math.min(Math.abs(x / r) > 1e-6 ? hw / Math.abs(x / r) : Infinity, Math.abs(y / r) > 1e-6 ? hh / Math.abs(y / r) : Infinity);
      pts.push({ r, ext });
    }
    const ratio = (z) => {
      let mx = 0, mn = Infinity;
      for (const p of pts) {
        const q = srcRadius(p.r / z, f, reverse) / p.ext;
        if (q > mx) mx = q;
        if (q < mn) mn = q;
      }
      return reverse ? mn : mx;
    };
    if (!reverse) {
      if (ratio(1) <= 1) return 1;
      let lo = 1, hi = 64;
      for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (ratio(m) > 1) lo = m; else hi = m; }
      return hi;
    }
    if (ratio(1) >= 1) return 1;
    let lo = 0.02, hi = 1;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (ratio(m) < 1) hi = m; else lo = m; }
    return lo;
  }

  const _zoomCache = new Map();

  // Reads the effect params into everything the shader / fallback need.
  function deriveLens(fx, w, h) {
    const fov = Math.max(0.01, Math.min(179, fx && fx.fov !== undefined ? Number(fx.fov) : 40));
    const orient = (fx && fx.fovOrientation) || 'horizontal';
    const reverse = !!(fx && isOn(fx.reverseLensDistortion));
    const optimal = !!(fx && isOn(fx.optimalPixels));
    const centerX = fx && fx.centerX !== undefined ? Number(fx.centerX) : 0;
    const centerY = fx && fx.centerY !== undefined ? Number(fx.centerY) : 0;
    const refHalf = orient === 'vertical' ? h * 0.5 : (orient === 'diagonal' ? Math.hypot(w, h) * 0.5 : w * 0.5);
    const f = refHalf / Math.tan(fov * Math.PI / 360);
    let zoom = 1;
    if (optimal) {
      const key = [Math.round(f * 100), reverse ? 1 : 0, w, h].join('_');
      zoom = _zoomCache.get(key);
      if (zoom === undefined) {
        zoom = solveOptimalZoom(f, reverse, w, h);
        if (_zoomCache.size > 64) _zoomCache.clear();
        _zoomCache.set(key, zoom);
      }
    }
    return {
      f, zoom, reverse, optimal, fov, orient,
      cx: Math.max(-1, Math.min(1, centerX / 100)),
      cy: Math.max(-1, Math.min(1, centerY / 100))
    };
  }

  function renderWebGL(ctx, el, bounds, fx) {
    if (!initWebGL()) return false;
    if (!hasValidDimensions(el)) return false;

    const gl = _gl;
    const x = bounds && bounds.x !== undefined ? bounds.x : 0;
    const y = bounds && bounds.y !== undefined ? bounds.y : 0;
    const w = Math.max(1, Math.round(bounds && bounds.w !== undefined ? bounds.w : (ctx.canvas ? ctx.canvas.width : 100)));
    const h = Math.max(1, Math.round(bounds && bounds.h !== undefined ? bounds.h : (ctx.canvas ? ctx.canvas.height : 100)));

    const lens = deriveLens(fx, w, h);

    // Output cache: no time dependence → same source + size + params = same pixels
    const FX = (typeof window !== 'undefined') ? window.FishEffects : null;
    const hasFxCache = !!(FX && typeof FX.fxOutputKey === 'function');
    const outKey = hasFxCache ? FX.fxOutputKey(el, w, h, ['oc2', lens.fov, lens.orient, lens.reverse ? 1 : 0, lens.optimal ? 1 : 0, lens.cx, lens.cy].join(',')) : null;
    if (outKey && FX.fxOutputDraw('optic-compensation', outKey, ctx, x, y, w, h)) return true;

    let oy = 0;
    if (hasFxCache) {
      oy = FX.fxFitGLCanvas(_glCanvas, w, h);
    } else if (_glCanvas.width !== w || _glCanvas.height !== h) {
      _glCanvas.width = w;
      _glCanvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    gl.useProgram(_glProg);

    const aPos = gl.getAttribLocation(_glProg, 'a_pos');
    gl.bindBuffer(gl.ARRAY_BUFFER, _posBuf);
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const aUv = gl.getAttribLocation(_glProg, 'a_uv');
    gl.bindBuffer(gl.ARRAY_BUFFER, _uvBuf);
    gl.enableVertexAttribArray(aUv);
    gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);

    gl.activeTexture(gl.TEXTURE0);

    if (!(hasFxCache && FX.fxBindSourceTexture(gl, el))) {
      gl.bindTexture(gl.TEXTURE_2D, _glTex);
      const isStaticImg = (el.tagName === 'IMG');
      const src = el.src || '';
      if (!isStaticImg || _lastEl !== el || _lastSrc !== src) {
        try {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el);
          _lastEl = el;
          _lastSrc = src;
        } catch (err) {
          return false;
        }
      }
    }

    gl.uniform1i(_glUniforms.image, 0);
    gl.uniform2f(_glUniforms.size, w, h);
    gl.uniform1f(_glUniforms.focal, lens.f);
    gl.uniform1f(_glUniforms.zoom, lens.zoom);
    gl.uniform1i(_glUniforms.reverse, lens.reverse ? 1 : 0);
    gl.uniform2f(_glUniforms.center, lens.cx, lens.cy);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    try {
      ctx.drawImage(_glCanvas, 0, oy, w, h, x, y, w, h);
      if (outKey) FX.fxOutputStore('optic-compensation', outKey, _glCanvas, 0, oy, w, h);
      return true;
    } catch (_) {
      return false;
    }
  }

  // Forward mapping (source vertex -> destination vertex) for the 2D mesh fallback
  function forwardOpticVertex(px, py, lens, w, h) {
    const hx = w * 0.5, hy = h * 0.5;
    const dx = (px - lens.cx) * hx;
    const dy = (py - lens.cy) * hy;
    const rs = Math.hypot(dx, dy);
    if (rs < 1e-6) return { x: px, y: py };
    const re = lens.reverse ? lens.f * Math.tan(Math.min(rs / lens.f, 1.5)) : lens.f * Math.atan(rs / lens.f);
    const rd = re * lens.zoom;
    const k = rd / rs;
    return { x: lens.cx + dx * k / hx, y: lens.cy + dy * k / hy };
  }

  function drawTexturedTriangle(ctx, img, sx0, sy0, sx1, sy1, sx2, sy2, dx0, dy0, dx1, dy1, dx2, dy2) {
    const denom = (sx0 * (sy1 - sy2) - sx1 * (sy0 - sy2) + sx2 * (sy0 - sy1));
    if (Math.abs(denom) < 1e-6) return;

    const a = (dx0 * (sy1 - sy2) + dx1 * (sy2 - sy0) + dx2 * (sy0 - sy1)) / denom;
    const c = (dx0 * (sx2 - sx1) + dx1 * (sx0 - sx2) + dx2 * (sx1 - sx0)) / denom;
    const e = (dx0 * (sx1 * sy2 - sx2 * sy1) + dx1 * (sx2 * sy0 - sx0 * sy2) + dx2 * (sx0 * sy1 - sx1 * sy0)) / denom;

    const b = (dy0 * (sy1 - sy2) + dy1 * (sy2 - sy0) + dy2 * (sy0 - sy1)) / denom;
    const d = (dy0 * (sx2 - sx1) + dy1 * (sx0 - sx2) + dy2 * (sx1 - sx0)) / denom;
    const f = (dy0 * (sx1 * sy2 - sx2 * sy1) + dy1 * (sx2 * sy0 - sx0 * sy2) + dy2 * (sx0 * sy1 - sx1 * sy0)) / denom;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(dx0, dy0);
    ctx.lineTo(dx1, dy1);
    ctx.lineTo(dx2, dy2);
    ctx.closePath();
    ctx.clip();
    ctx.transform(a, b, c, d, e, f);
    ctx.drawImage(img, 0, 0);
    ctx.restore();
  }
  // 2D Mesh Fallback (Runs if WebGL is unavailable or fails)
  function renderCanvasMeshFallback(ctx, el, bounds, fx) {
    const x = bounds && bounds.x !== undefined ? bounds.x : 0;
    const y = bounds && bounds.y !== undefined ? bounds.y : 0;
    const w = Math.max(1, Math.round(bounds && bounds.w !== undefined ? bounds.w : (ctx.canvas ? ctx.canvas.width : 100)));
    const h = Math.max(1, Math.round(bounds && bounds.h !== undefined ? bounds.h : (ctx.canvas ? ctx.canvas.height : 100)));

    const lens = deriveLens(fx, w, h);

    const srcW = el.naturalWidth || el.videoWidth || el.width || w;
    const srcH = el.naturalHeight || el.videoHeight || el.height || h;

    const gridX = 40;
    const gridY = 40;

    const pts = [];
    for (let j = 0; j <= gridY; j++) {
      pts[j] = [];
      const v = j / gridY;
      const py = v * 2.0 - 1.0;
      for (let i = 0; i <= gridX; i++) {
        const u = i / gridX;
        const px = u * 2.0 - 1.0;
        const warped = forwardOpticVertex(px, py, lens, w, h);
        const dx = x + (warped.x * 0.5 + 0.5) * w;
        const dy = y + (warped.y * 0.5 + 0.5) * h;
        pts[j][i] = { dx, dy, sx: u * srcW, sy: v * srcH };
      }
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    for (let j = 0; j < gridY; j++) {
      for (let i = 0; i < gridX; i++) {
        const p00 = pts[j][i];
        const p10 = pts[j][i + 1];
        const p01 = pts[j + 1][i];
        const p11 = pts[j + 1][i + 1];
        drawTexturedTriangle(ctx, el, p00.sx, p00.sy, p10.sx, p10.sy, p01.sx, p01.sy, p00.dx, p00.dy, p10.dx, p10.dy, p01.dx, p01.dy);
        drawTexturedTriangle(ctx, el, p10.sx, p10.sy, p11.sx, p11.sy, p01.sx, p01.sy, p10.dx, p10.dy, p11.dx, p11.dy, p01.dx, p01.dy);
      }
    }

    ctx.restore();
  }

  reg.register({
    id: 'optic-compensation',
    name: 'Optic Compensation',
    category: 'warp',
    icon: 'assets/FXPH.svg',
    description: 'After Effects style Optics Compensation: add or remove barrel lens distortion with FOV, orientation, view center and Optimal Pixels',
    params: [
      { id: 'fov', label: 'Field of View', type: 'number', min: 0, max: 180, default: 40, unit: '°' },
      { id: 'reverseLensDistortion', label: 'Reverse Lens Distortion', type: 'switch', default: 0 },
      { id: 'fovOrientation', label: 'FOV Orientation', type: 'select', default: 'horizontal', options: ['horizontal', 'vertical', 'diagonal'] },
      { id: 'optimalPixels', label: 'Optimal Pixels', type: 'switch', default: 0 },
      { id: 'centerX', label: 'View Center X', type: 'number', min: -100, max: 100, default: 0, unit: '%' },
      { id: 'centerY', label: 'View Center Y', type: 'number', min: -100, max: 100, default: 0, unit: '%' }
    ],
    gpu: {
      fs: FS_SOURCE,
      setup(gl, U, fx, layer, info) {
        const lens = deriveLens(fx, info.rw, info.rh);
        gl.uniform2f(U('u_size'), info.rw, info.rh);
        gl.uniform1f(U('u_f'), lens.f);
        gl.uniform1f(U('u_zoom'), lens.zoom);
        gl.uniform1i(U('u_reverse'), lens.reverse ? 1 : 0);
        gl.uniform2f(U('u_center'), lens.cx, lens.cy);
      }
    },
    render(ctx, el, layer, bounds, fx, currentSec) {
      if (!ctx || !el) return;
      const x = bounds && bounds.x !== undefined ? bounds.x : 0;
      const y = bounds && bounds.y !== undefined ? bounds.y : 0;
      const w = Math.max(1, bounds && bounds.w !== undefined ? bounds.w : (ctx.canvas ? ctx.canvas.width : 100));
      const h = Math.max(1, bounds && bounds.h !== undefined ? bounds.h : (ctx.canvas ? ctx.canvas.height : 100));

      if (renderWebGL(ctx, el, bounds, fx)) return;

      try {
        renderCanvasMeshFallback(ctx, el, bounds, fx);
      } catch (err) {
        try { ctx.drawImage(el, x, y, w, h); } catch (_) {}
      }
    }
  });
})(typeof window !== 'undefined' ? window : this);
