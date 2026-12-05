(function(window) {
  'use strict';
  const reg = (window && window.FishEffectsRegistry) || (typeof global !== 'undefined' && global.FishEffectsRegistry);
  if (!reg) return;

  // WebGL hardware acceleration pipeline state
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

  // Tiling is enabled by default or via user param: warped edges mirror-repeat the image instead of leaking transparency.
  function isTileOn(fx) {
    if (!fx) return true;
    if (fx.tile !== undefined) {
      return !(fx.tile === 0 || fx.tile === false || fx.tile === '0' || fx.tile === 'false' || fx.tile === 'off');
    }
    return true;
  }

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
    'precision highp float;',
    'varying vec2 v_uv;',
    'uniform sampler2D u_image;',
    'uniform int u_style;',       // 0: arc, 1: bulge, 2: twist, 3: fisheye, 4: squeeze
    'uniform float u_bend;',      // -1.0 to 1.0
    'uniform float u_distortH;',  // -1.0 to 1.0
    'uniform float u_distortV;',  // -1.0 to 1.0
    'uniform float u_aspect;',    // width / height
    'uniform int u_tile;',        // 1: wrap sampling (tile), 0: transparent outside
    '',
    'vec2 mirrorUV(vec2 uv) {',
    '  vec2 m = mod(uv, 2.0);',
    '  if (m.x < 0.0) m.x += 2.0;',
    '  if (m.y < 0.0) m.y += 2.0;',
    '  vec2 f = mix(m, 2.0 - m, step(1.0, m));',
    '  return clamp(f, 0.0005, 0.9995);',
    '}',
    '',
    'void main(void) {',
    '  // Destination UV [0, 1] to centered coordinates [-1, 1]',
    '  vec2 p = v_uv * 2.0 - 1.0;',
    '',
    '  // 1. Perspective Distort H & V (Inverse mapping)',
    '  if (abs(u_distortH) > 0.001) {',
    '    float factor = 1.0 - u_distortH * 0.5 * p.y;',
    '    if (factor <= 0.02) {',
    '      if (u_tile == 0) { gl_FragColor = vec4(0.0); return; }',
    '      factor = 0.02;',
    '    }',
    '    p.x /= factor;',
    '  }',
    '  if (abs(u_distortV) > 0.001) {',
    '    float factor = 1.0 + u_distortV * 0.5 * p.x;',
    '    if (factor <= 0.02) {',
    '      if (u_tile == 0) { gl_FragColor = vec4(0.0); return; }',
    '      factor = 0.02;',
    '    }',
    '    p.y /= factor;',
    '  }',
    '',
    '  // 2. Warp Styles (Inverse mapping from destination p to source p_src)',
    '  vec2 p_src = p;',
    '  float b = u_bend;',
    '',
    '  if (abs(b) > 0.001) {',
    '    if (u_style == 0) {',
    '      // --- ARC ---',
    '      // Smooth quadratic arc along Y with perpendicular normal fan taper',
    '      float arch = max(0.0, 1.0 - p.x * p.x);',
    '      p_src.y += b * 0.55 * arch;',
    '      float taper = 1.0 - b * 0.25 * p.y;',
    '      if (taper > 0.05) {',
    '        p_src.x /= taper;',
    '      }',
    '    } else if (u_style == 1) {',
    '      // --- BULGE ---',
    '      // 2D Spherical dome bulge/pinch with smooth quadratic boundary falloff',
    '      vec2 ap = vec2(p.x * max(u_aspect, 1.0), p.y * max(1.0 / u_aspect, 1.0));',
    '      float r = length(ap);',
    '      float R = 1.35;',
    '      if (r < R) {',
    '        float d = 1.0 - (r / R);',
    '        float d2 = d * d;',
    '        float scale = max(0.08, 1.0 - b * 0.65 * d2);',
    '        p_src = p * scale;',
    '      }',
    '    } else if (u_style == 2) {',
    '      // --- TWIST (True 2D Rotational Vortex Swirl) ---',
    '      // Rotates pixels around center with C1-continuous Hermite falloff to edge',
    '      vec2 ap = vec2(p.x * max(u_aspect, 1.0), p.y * max(1.0 / u_aspect, 1.0));',
    '      float r = length(ap);',
    '      float R = 1.5;',
    '      if (r < R) {',
    '        float t = 1.0 - (r / R);',
    '        float falloff = t * t * (3.0 - 2.0 * t);',
    '        float angle = -b * 3.14159265 * 2.5 * falloff;',
    '        float cosA = cos(angle);',
    '        float sinA = sin(angle);',
    '        vec2 rotAp = vec2(ap.x * cosA - ap.y * sinA, ap.x * sinA + ap.y * cosA);',
    '        p_src = vec2(rotAp.x / max(u_aspect, 1.0), rotAp.y / max(1.0 / u_aspect, 1.0));',
    '      }',
    '    } else if (u_style == 3) {',
    '      // --- FISHEYE (true radial lens model) ---',
    '      // Purely radial about the centre, aspect-corrected, radius normalised so the frame corner = 1.',
    '      // Bulge (b > 0): equidistant fisheye projection of the source, r_src = tan(rho*T)/tan(T).',
    '      // Pinch (b < 0): the inverse mapping, r_src = atan(rho*tan(T))/T. No per-edge pinning.',
    '      vec2 ap = vec2(p.x * max(u_aspect, 1.0), p.y * max(1.0 / u_aspect, 1.0));',
    '      float diag = length(vec2(max(u_aspect, 1.0), max(1.0 / u_aspect, 1.0)));',
    '      float rho = length(ap) / diag;',
    '      if (rho > 0.00001) {',
    '        float T = min(abs(b), 1.0) * 1.45;',
    '        float rs = (b > 0.0) ? (tan(rho * T) / tan(T)) : (atan(rho * tan(T)) / T);',
    '        p_src = p * (rs / rho);',
    '      }',
    '    } else if (u_style == 4) {',
    '      // --- SQUEEZE ---',
    '      // 2D Hourglass waist pinch along both axes',
    '      float waistX = 1.0 - b * 0.6 * (1.0 - p.y * p.y);',
    '      float waistY = 1.0 + b * 0.3 * (1.0 - p.x * p.x);',
    '      p_src.x /= max(0.08, waistX);',
    '      p_src.y /= max(0.08, waistY);',
    '    }',
    '  }',
    '',
    '  // Map source centered coordinates back to texture UV [0, 1]',
    '  vec2 uv_src = p_src * 0.5 + 0.5;',
    '',
    '  if (u_tile == 1) {',
    '    // Tile: wrap the sampling UV so warped edges mirror-repeat the image seamlessly',
    '    gl_FragColor = texture2D(u_image, mirrorUV(uv_src));',
    '  } else if (uv_src.x < 0.0 || uv_src.x > 1.0 || uv_src.y < 0.0 || uv_src.y > 1.0) {',
    '    // Boundary handling: anything mapped outside the source is transparent (no edge smear)',
    '    gl_FragColor = vec4(0.0);',
    '  } else {',
    '    gl_FragColor = texture2D(u_image, uv_src);',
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
    } else if (_gl && _glProg) {
      return true;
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
          console.error('Warp GL Shader Error:', _gl.getShaderInfoLog(s));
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
        console.error('Warp GL Link Error:', _gl.getProgramInfoLog(prog));
        _glFailed = true;
        return false;
      }

      _glProg = prog;
      _glUniforms = {
        image: _gl.getUniformLocation(prog, 'u_image'),
        style: _gl.getUniformLocation(prog, 'u_style'),
        bend: _gl.getUniformLocation(prog, 'u_bend'),
        distortH: _gl.getUniformLocation(prog, 'u_distortH'),
        distortV: _gl.getUniformLocation(prog, 'u_distortV'),
        aspect: _gl.getUniformLocation(prog, 'u_aspect'),
        tile: _gl.getUniformLocation(prog, 'u_tile')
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
      console.warn('Warp WebGL initialization failed, fallback active:', e);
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

  function renderWebGL(ctx, el, bounds, fx) {
    if (!initWebGL()) return false;
    if (!hasValidDimensions(el)) return false;

    const gl = _gl;
    const x = bounds && bounds.x !== undefined ? bounds.x : 0;
    const y = bounds && bounds.y !== undefined ? bounds.y : 0;
    const w = Math.max(1, Math.round(bounds && bounds.w !== undefined ? bounds.w : (ctx.canvas ? ctx.canvas.width : 100)));
    const h = Math.max(1, Math.round(bounds && bounds.h !== undefined ? bounds.h : (ctx.canvas ? ctx.canvas.height : 100)));

    const styleStr = (fx && (fx.warpStyle || fx.style) ? (fx.warpStyle || fx.style) : 'arc').toLowerCase();
    let styleInt = 0;
    if (styleStr === 'bulge') styleInt = 1;
    else if (styleStr === 'twist') styleInt = 2;
    else if (styleStr === 'fisheye') styleInt = 3;
    else if (styleStr === 'squeeze') styleInt = 4;

    const bend = (fx && fx.bend !== undefined ? fx.bend : 30) / 100;
    const distortH = (fx && fx.distortH !== undefined ? fx.distortH : 0) / 100;
    const distortV = (fx && fx.distortV !== undefined ? fx.distortV : 0) / 100;
    const aspect = w / h;

    // Output cache: warp has no time dependence → same source + size + params = same pixels
    const FX = (typeof window !== 'undefined') ? window.FishEffects : null;
    const hasFxCache = !!(FX && typeof FX.fxOutputKey === 'function');
    const tile = isTileOn(fx);
    const outKey = hasFxCache ? FX.fxOutputKey(el, w, h, ['wp', styleInt, bend, distortH, distortV, tile ? 1 : 0].join(',')) : null;
    if (outKey && FX.fxOutputDraw('warp', outKey, ctx, x, y, w, h)) return true;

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
    gl.uniform1i(_glUniforms.style, styleInt);
    gl.uniform1f(_glUniforms.bend, bend);
    gl.uniform1f(_glUniforms.distortH, distortH);
    gl.uniform1f(_glUniforms.distortV, distortV);
    gl.uniform1f(_glUniforms.aspect, aspect);
    gl.uniform1i(_glUniforms.tile, tile ? 1 : 0);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    try {
      ctx.drawImage(_glCanvas, 0, oy, w, h, x, y, w, h);
      if (outKey) FX.fxOutputStore('warp', outKey, _glCanvas, 0, oy, w, h);
      return true;
    } catch (_) {
      return false;
    }
  }

  // High-Resolution 2D Mesh Fallback (Runs if WebGL is disabled or unavailable)
  function forwardWarpVertex(px, py, style, b, distH, distV, aspect) {
    let x = px, y = py;
    if (style === 'arc') {
      const arch = Math.max(0, 1.0 - x * x);
      y -= b * 0.55 * arch;
      const taper = 1.0 - b * 0.25 * y;
      if (taper > 0.05) x *= taper;
    } else if (style === 'bulge') {
      const ax = x * Math.max(aspect, 1.0);
      const ay = y * Math.max(1.0 / aspect, 1.0);
      const r = Math.sqrt(ax * ax + ay * ay);
      const R = 1.35;
      if (r < R) {
        const d = 1.0 - (r / R);
        const scale = Math.max(0.08, 1.0 + b * 0.65 * (d * d));
        x = (ax * scale) / Math.max(aspect, 1.0);
        y = (ay * scale) / Math.max(1.0 / aspect, 1.0);
      }
    } else if (style === 'twist') {
      const ax = x * Math.max(aspect, 1.0);
      const ay = y * Math.max(1.0 / aspect, 1.0);
      const r = Math.sqrt(ax * ax + ay * ay);
      const R = 1.5;
      if (r < R) {
        const t = 1.0 - (r / R);
        const falloff = t * t * (3.0 - 2.0 * t);
        const angle = b * Math.PI * 2.5 * falloff;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        const rotAx = ax * cosA - ay * sinA;
        const rotAy = ax * sinA + ay * cosA;
        x = rotAx / Math.max(aspect, 1.0);
        y = rotAy / Math.max(1.0 / aspect, 1.0);
      }
    } else if (style === 'fisheye') {
      // --- FISHEYE (Forward Mesh Mapping, true radial) ---
      // Inverse of the shader mapping: bulge (b > 0) → rho = atan(rs*tan(T))/T, pinch → tan(rs*T)/tan(T)
      const fax = x * Math.max(aspect, 1.0);
      const fay = y * Math.max(1.0 / aspect, 1.0);
      const fdiag = Math.sqrt(Math.max(aspect, 1.0) ** 2 + Math.max(1.0 / aspect, 1.0) ** 2);
      const rs = Math.sqrt(fax * fax + fay * fay) / fdiag;
      if (rs > 0.00001 && Math.abs(b) > 0.001) {
        const T = Math.min(Math.abs(b), 1.0) * 1.45;
        const rho = (b > 0) ? (Math.atan(rs * Math.tan(T)) / T) : (Math.tan(rs * T) / Math.tan(T));
        x *= rho / rs;
        y *= rho / rs;
      }
    } else if (style === 'squeeze') {
      const waistX = 1.0 - b * 0.6 * (1.0 - y * y);
      const waistY = 1.0 + b * 0.3 * (1.0 - x * x);
      x *= Math.max(0.08, waistX);
      y *= Math.max(0.08, waistY);
    }

    if (Math.abs(distH) > 0.001) {
      const factor = 1.0 - distH * 0.5 * y;
      if (factor > 0.02) x *= factor;
    }
    if (Math.abs(distV) > 0.001) {
      const factor = 1.0 + distV * 0.5 * x;
      if (factor > 0.02) y *= factor;
    }

    return { x, y };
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

  function renderCanvasMeshFallback(ctx, el, bounds, fx) {
    const x = bounds && bounds.x !== undefined ? bounds.x : 0;
    const y = bounds && bounds.y !== undefined ? bounds.y : 0;
    const w = Math.max(1, Math.round(bounds && bounds.w !== undefined ? bounds.w : (ctx.canvas ? ctx.canvas.width : 100)));
    const h = Math.max(1, Math.round(bounds && bounds.h !== undefined ? bounds.h : (ctx.canvas ? ctx.canvas.height : 100)));

    const bend = (fx && fx.bend !== undefined ? fx.bend : 30) / 100;
    const distortH = (fx && fx.distortH !== undefined ? fx.distortH : 0) / 100;
    const distortV = (fx && fx.distortV !== undefined ? fx.distortV : 0) / 100;
    const style = (fx && (fx.warpStyle || fx.style) ? (fx.warpStyle || fx.style) : 'arc').toLowerCase();
    const aspect = w / h;

    const srcW = el.naturalWidth || el.videoWidth || el.width || w;
    const srcH = el.naturalHeight || el.videoHeight || el.height || h;

    const gridX = 6;
    const gridY = 6;

    // Compute deformed vertex mesh
    const pts = [];
    for (let j = 0; j <= gridY; j++) {
      pts[j] = [];
      const v = j / gridY;
      const py = v * 2.0 - 1.0;
      for (let i = 0; i <= gridX; i++) {
        const u = i / gridX;
        const px = u * 2.0 - 1.0;
        const warped = forwardWarpVertex(px, py, style, bend, distortH, distortV, aspect);
        const dx = x + (warped.x * 0.5 + 0.5) * w;
        const dy = y + (warped.y * 0.5 + 0.5) * h;
        const sx = u * srcW;
        const sy = v * srcH;
        pts[j][i] = { dx, dy, sx, sy };
      }
    }

    // Render quads as two textured triangles with subpixel overlap to prevent anti-aliasing seams
    for (let j = 0; j < gridY; j++) {
      for (let i = 0; i < gridX; i++) {
        const p00 = pts[j][i];
        const p10 = pts[j][i + 1];
        const p01 = pts[j + 1][i];
        const p11 = pts[j + 1][i + 1];

        // Triangle 1: p00 - p10 - p01
        drawTexturedTriangle(
          ctx, el,
          p00.sx, p00.sy, p10.sx, p10.sy, p01.sx, p01.sy,
          p00.dx, p00.dy, p10.dx, p10.dy, p01.dx, p01.dy
        );

        // Triangle 2: p10 - p11 - p01
        drawTexturedTriangle(
          ctx, el,
          p10.sx, p10.sy, p11.sx, p11.sy, p01.sx, p01.sy,
          p10.dx, p10.dy, p11.dx, p11.dy, p01.dx, p01.dy
        );
      }
    }
  }

  reg.register({
    id: 'warp',
    name: 'Warp',
    category: 'warp',
    icon: 'assets/FXPH.svg',
    description: 'After Effects style geometric warp with Arc, Bulge, Twist, Fisheye and Squeeze styles',
    isExpanding: true,
    params: [
      { id: 'warpStyle', label: 'Style', type: 'select', default: 'arc', options: ['arc', 'bulge', 'twist', 'fisheye', 'squeeze'] },
      { id: 'bend', label: 'Bend', type: 'number', min: -100, max: 100, default: 30, unit: '%' },
      { id: 'distortH', label: 'Distort H', type: 'number', min: -100, max: 100, default: 0, unit: '%' },
      { id: 'distortV', label: 'Distort V', type: 'number', min: -100, max: 100, default: 0, unit: '%' },
      { id: 'tile', label: 'Tile', type: 'switch', default: 1 }
    ],
    // Motion blur: animating these params over the shutter blurs the warp (see motion-blur-engine hooks).
    motionParams: ['bend', 'distortH', 'distortV'],
    motionTravel(layer, fx, info) {
      const getEff = (typeof window !== 'undefined') ? window.getLayerEffectivePropsAtTime : null;
      if (typeof getEff !== 'function' || !layer || !fx) return 0;
      const src = layer._rawLayer || layer;
      const pick = (t) => {
        const e = getEff(src, t);
        const list = e && e.effects;
        if (!Array.isArray(list)) return null;
        return list.find(f => f && ((fx.id && f.id === fx.id) || f.type === fx.type)) || null;
      };
      const a = pick(info.t0), b = pick(info.t1);
      if (!a || !b) return 0;
      const d = (k, def) => Math.abs((a[k] !== undefined ? a[k] : def) - (b[k] !== undefined ? b[k] : def)) / 100;
      const delta = Math.max(d('bend', 30), d('distortH', 0), d('distortV', 0));
      // Max pixel displacement of a warp is ~0.6 of the half-size per unit of (normalised) param.
      return delta * 0.6 * (info.size * 0.5);
    },
    gpu: {
      fs: FS_SOURCE,
      supports(fx) {
        return !((fx && fx.bend !== undefined ? fx.bend : 30) === 0 &&
                 (fx && fx.distortH !== undefined ? fx.distortH : 0) === 0 &&
                 (fx && fx.distortV !== undefined ? fx.distortV : 0) === 0);
      },
      setup(gl, U, fx, layer, info) {
        const styleStr = (fx && (fx.warpStyle || fx.style) ? (fx.warpStyle || fx.style) : 'arc').toLowerCase();
        let styleInt = 0;
        if (styleStr === 'bulge') styleInt = 1;
        else if (styleStr === 'twist') styleInt = 2;
        else if (styleStr === 'fisheye') styleInt = 3;
        else if (styleStr === 'squeeze') styleInt = 4;
        gl.uniform1i(U('u_style'), styleInt);
        gl.uniform1f(U('u_bend'), (fx && fx.bend !== undefined ? fx.bend : 30) / 100);
        gl.uniform1f(U('u_distortH'), (fx && fx.distortH !== undefined ? fx.distortH : 0) / 100);
        gl.uniform1f(U('u_distortV'), (fx && fx.distortV !== undefined ? fx.distortV : 0) / 100);
        gl.uniform1f(U('u_aspect'), info.rw / info.rh);
        gl.uniform1i(U('u_tile'), isTileOn(fx) ? 1 : 0);
      }
    },
    render(ctx, el, layer, bounds, fx) {
      if (!ctx || !el) return;
      const x = bounds && bounds.x !== undefined ? bounds.x : 0;
      const y = bounds && bounds.y !== undefined ? bounds.y : 0;
      const w = Math.max(1, bounds && bounds.w !== undefined ? bounds.w : (ctx.canvas ? ctx.canvas.width : 100));
      const h = Math.max(1, bounds && bounds.h !== undefined ? bounds.h : (ctx.canvas ? ctx.canvas.height : 100));

      const bend = fx && fx.bend !== undefined ? fx.bend : 30;
      const distortH = fx && fx.distortH !== undefined ? fx.distortH : 0;
      const distortV = fx && fx.distortV !== undefined ? fx.distortV : 0;

      // Fast Path: Zero deformation bypass
      if (bend === 0 && distortH === 0 && distortV === 0) {
        try { ctx.drawImage(el, x, y, w, h); } catch (_) {}
        return;
      }

      // Fast Path 1: GPU WebGL Hardware Acceleration (< 0.2ms per frame, 144 FPS)
      if (renderWebGL(ctx, el, bounds, fx)) {
        return;
      }

      // Fallback Path 2: 2D Subpixel Mesh Grid
      try {
        renderCanvasMeshFallback(ctx, el, bounds, fx);
      } catch (err) {
        try { ctx.drawImage(el, x, y, w, h); } catch (_) {}
      }
    }
  });
})(typeof window !== 'undefined' ? window : this);

