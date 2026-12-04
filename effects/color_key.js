(function(window) {
  'use strict';
  const reg = (window && window.FishEffectsRegistry) || (typeof global !== 'undefined' && global.FishEffectsRegistry);
  if (!reg) return;

  // WebGL2 Color Key Engine (perceptual RGB color distance keying for any target color)
  const VS = `#version 300 es
    in vec2 a_pos;
    out vec2 v_uv;
    void main() {
      v_uv = a_pos * 0.5 + 0.5;
      gl_Position = vec4(a_pos, 0.0, 1.0);
    }
  `;

  const FS = `#version 300 es
    precision highp float;
    in vec2 v_uv;
    out vec4 fragColor;

    uniform sampler2D u_src;
    uniform vec3 u_keyRgb;
    uniform float u_tolerance;
    uniform float u_feather;
    uniform float u_invert;

    void main() {
      vec4 tex = texture(u_src, vec2(v_uv.x, 1.0 - v_uv.y));
      if (tex.a <= 0.001) {
        fragColor = vec4(0.0);
        return;
      }
      // Redmean perceptual weighted RGB distance
      vec3 diff = tex.rgb - u_keyRgb;
      float rMean = 0.5 * (tex.r + u_keyRgb.r);
      vec3 weights = vec3(2.0 + rMean, 4.0, 3.0 - rMean) / 9.0;
      float dist = sqrt(dot(diff * diff, weights));

      float tol = max(0.001, u_tolerance);
      float fea = max(0.001, u_feather);
      float matte = smoothstep(tol, tol + fea, dist);
      if (u_invert > 0.5) matte = 1.0 - matte;

      float outA = tex.a * matte;
      fragColor = vec4(tex.rgb * outA, outA);
    }
  `;

  let glCanvas = null, gl = null, prog = null, vao = null, srcTex = null, uLoc = null;
  let off2d = null, offCtx = null;

  function parseHex(hex) {
    const s = String(hex || '#00b4ff').replace('#', '');
    if (s.length === 3) {
      return [
        parseInt(s[0] + s[0], 16) / 255,
        parseInt(s[1] + s[1], 16) / 255,
        parseInt(s[2] + s[2], 16) / 255
      ];
    }
    const n = parseInt(s.slice(0, 6), 16);
    if (isNaN(n)) return [0, 0.7, 1];
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  function ensureGL() {
    if (gl && !gl.isContextLost()) return true;
    if (typeof document === 'undefined') return false;
    glCanvas = document.createElement('canvas');
    gl = glCanvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl) return false;
    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, VS); gl.compileShader(vs);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, FS); gl.compileShader(fs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS) || !gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
      gl = null; return false;
    }
    prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl = null; return false; }

    vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const posLoc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    srcTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    uLoc = {
      src: gl.getUniformLocation(prog, 'u_src'),
      keyRgb: gl.getUniformLocation(prog, 'u_keyRgb'),
      tolerance: gl.getUniformLocation(prog, 'u_tolerance'),
      feather: gl.getUniformLocation(prog, 'u_feather'),
      invert: gl.getUniformLocation(prog, 'u_invert')
    };
    return true;
  }

  reg.register({
    id: 'color-key',
    name: 'Color Key',
    category: 'keying',
    icon: 'assets/effects/thumbs/color-key.svg',
    keywords: ['color', 'key', 'remove color', 'transparent', 'matte'],
    description: 'Key out any specific solid color using perceptual RGB distance and soft edge feathering',
    params: [
      { id: 'keyColor', label: 'Key Color', type: 'color', default: '#00b4ff' },
      { id: 'tolerance', label: 'Color Tolerance', type: 'number', min: 0, max: 100, default: 25, unit: '%' },
      { id: 'edgeFeather', label: 'Edge Feather', type: 'number', min: 0, max: 100, default: 12, unit: '%' },
      { id: 'invertMatte', label: 'Invert Matte', type: 'boolean', default: false }
    ],
    render(ctx, el, layer, bounds, fx) {
      if (!ctx || !el) return;
      const x = bounds && bounds.x !== undefined ? bounds.x : 0;
      const y = bounds && bounds.y !== undefined ? bounds.y : 0;
      const w = bounds && bounds.w !== undefined ? bounds.w : (ctx.canvas ? ctx.canvas.width : 100);
      const h = bounds && bounds.h !== undefined ? bounds.h : (ctx.canvas ? ctx.canvas.height : 100);
      const absW = Math.max(1, Math.min(4096, Math.round(Math.abs(w))));
      const absH = Math.max(1, Math.min(4096, Math.round(Math.abs(h))));

      const keyRgb = parseHex(fx.keyColor || '#00b4ff');
      const tol = Math.max(0, Math.min(1, (fx.tolerance !== undefined ? fx.tolerance : 25) / 100)) * 0.85;
      const fea = Math.max(0, Math.min(1, (fx.edgeFeather !== undefined ? fx.edgeFeather : 12) / 100)) * 0.45;
      const inv = (fx.invertMatte === true || fx.invertMatte === 1 || fx.invertMatte === '1' || fx.invertMatte === 'true' || fx.invertMatte === 'on') ? 1.0 : 0.0;

      if (ensureGL()) {
        try {
          if (glCanvas.width !== absW || glCanvas.height !== absH) {
            glCanvas.width = absW;
            glCanvas.height = absH;
          }
          gl.viewport(0, 0, absW, absH);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.useProgram(prog);
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, srcTex);
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el);

          gl.uniform1i(uLoc.src, 0);
          gl.uniform3f(uLoc.keyRgb, keyRgb[0], keyRgb[1], keyRgb[2]);
          gl.uniform1f(uLoc.tolerance, tol);
          gl.uniform1f(uLoc.feather, fea);
          gl.uniform1f(uLoc.invert, inv);

          gl.bindVertexArray(vao);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          gl.bindVertexArray(null);

          ctx.drawImage(glCanvas, x, y, w, h);
          return;
        } catch (_) {}
      }

      if (!off2d && typeof document !== 'undefined') {
        off2d = document.createElement('canvas');
        offCtx = off2d.getContext('2d', { willReadFrequently: true });
      }
      if (!off2d || !offCtx) {
        try { ctx.drawImage(el, x, y, w, h); } catch (_) {}
        return;
      }
      if (off2d.width !== absW || off2d.height !== absH) {
        off2d.width = absW; off2d.height = absH;
      }
      offCtx.clearRect(0, 0, absW, absH);
      offCtx.drawImage(el, 0, 0, absW, absH);
      const img = offCtx.getImageData(0, 0, absW, absH);
      const d = img.data;
      const tolSafe = Math.max(0.001, tol);
      const feaSafe = Math.max(0.001, fea);
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        const dr = d[i] / 255 - keyRgb[0];
        const dg = d[i + 1] / 255 - keyRgb[1];
        const db = d[i + 2] / 255 - keyRgb[2];
        const rMean = 0.5 * (d[i] / 255 + keyRgb[0]);
        const dist = Math.sqrt(((2 + rMean) * dr * dr + 4 * dg * dg + (3 - rMean) * db * db) / 9);
        let t = Math.max(0, Math.min(1, (dist - tolSafe) / feaSafe));
        let matte = t * t * (3 - 2 * t);
        if (inv > 0.5) matte = 1 - matte;
        d[i + 3] = Math.round(d[i + 3] * matte);
      }
      offCtx.putImageData(img, 0, 0);
      ctx.drawImage(off2d, x, y, w, h);
    }
  });
})(typeof window !== 'undefined' ? window : this);
