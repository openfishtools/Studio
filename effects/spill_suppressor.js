(function(window) {
  'use strict';
  const reg = (window && window.FishEffectsRegistry) || (typeof global !== 'undefined' && global.FishEffectsRegistry);
  if (!reg) return;

  // WebGL2 Spill Suppressor Engine (removes green/blue screen color bounce while preserving luma)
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
    uniform float u_suppression;
    uniform float u_balance;
    uniform float u_preserveLuma;

    void main() {
      vec4 tex = texture(u_src, vec2(v_uv.x, 1.0 - v_uv.y));
      if (tex.a <= 0.001) {
        fragColor = vec4(0.0);
        return;
      }
      vec3 rgb = tex.rgb;
      float origLuma = dot(rgb, vec3(0.2126, 0.7152, 0.0722));

      if (u_keyRgb.g >= u_keyRgb.r && u_keyRgb.g >= u_keyRgb.b) {
        float limit = mix(rgb.r, rgb.b, u_balance);
        float excess = max(0.0, rgb.g - limit);
        rgb.g -= excess * u_suppression;
      } else if (u_keyRgb.b >= u_keyRgb.r && u_keyRgb.b >= u_keyRgb.g) {
        float limit = mix(rgb.r, rgb.g, u_balance);
        float excess = max(0.0, rgb.b - limit);
        rgb.b -= excess * u_suppression;
      } else {
        float limit = mix(rgb.g, rgb.b, u_balance);
        float excess = max(0.0, rgb.r - limit);
        rgb.r -= excess * u_suppression;
      }

      if (u_preserveLuma > 0.5) {
        float newLuma = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
        rgb = clamp(rgb + vec3(origLuma - newLuma), 0.0, 1.0);
      }

      fragColor = vec4(rgb * tex.a, tex.a);
    }
  `;

  let glCanvas = null, gl = null, prog = null, vao = null, srcTex = null, uLoc = null;
  let off2d = null, offCtx = null;

  function parseHex(hex) {
    const s = String(hex || '#00ff00').replace('#', '');
    if (s.length === 3) {
      return [
        parseInt(s[0] + s[0], 16) / 255,
        parseInt(s[1] + s[1], 16) / 255,
        parseInt(s[2] + s[2], 16) / 255
      ];
    }
    const n = parseInt(s.slice(0, 6), 16);
    if (isNaN(n)) return [0, 1, 0];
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
      suppression: gl.getUniformLocation(prog, 'u_suppression'),
      balance: gl.getUniformLocation(prog, 'u_balance'),
      preserveLuma: gl.getUniformLocation(prog, 'u_preserveLuma')
    };
    return true;
  }

  reg.register({
    id: 'spill-suppressor',
    name: 'Spill Suppressor',
    category: 'keying',
    icon: 'assets/effects/thumbs/spill-suppressor.svg',
    keywords: ['despill', 'green spill', 'blue spill', 'chroma', 'keying'],
    description: 'Neutralize green or blue screen color spill on edges and hair while preserving natural luminance',
    params: [
      { id: 'keyColor', label: 'Spill Color', type: 'color', default: '#00ff00' },
      { id: 'suppression', label: 'Suppression', type: 'number', min: 0, max: 100, default: 75, unit: '%' },
      { id: 'balance', label: 'Balance', type: 'number', min: 0, max: 100, default: 50, unit: '%' },
      { id: 'preserveLuminance', label: 'Preserve Luma', type: 'boolean', default: true }
    ],
    render(ctx, el, layer, bounds, fx) {
      if (!ctx || !el) return;
      const x = bounds && bounds.x !== undefined ? bounds.x : 0;
      const y = bounds && bounds.y !== undefined ? bounds.y : 0;
      const w = bounds && bounds.w !== undefined ? bounds.w : (ctx.canvas ? ctx.canvas.width : 100);
      const h = bounds && bounds.h !== undefined ? bounds.h : (ctx.canvas ? ctx.canvas.height : 100);
      const absW = Math.max(1, Math.min(4096, Math.round(Math.abs(w))));
      const absH = Math.max(1, Math.min(4096, Math.round(Math.abs(h))));

      const keyRgb = parseHex(fx.keyColor || '#00ff00');
      const sup = Math.max(0, Math.min(1, (fx.suppression !== undefined ? fx.suppression : 75) / 100));
      const bal = Math.max(0, Math.min(1, (fx.balance !== undefined ? fx.balance : 50) / 100));
      const rawPL = fx.preserveLuminance;
      const pLuma = (rawPL === undefined || rawPL === true || rawPL === 1 || rawPL === '1' || rawPL === 'true' || rawPL === 'on') ? 1.0 : 0.0;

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
          gl.uniform1f(uLoc.suppression, sup);
          gl.uniform1f(uLoc.balance, bal);
          gl.uniform1f(uLoc.preserveLuma, pLuma);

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
      const isG = keyRgb[1] >= keyRgb[0] && keyRgb[1] >= keyRgb[2];
      const isB = !isG && keyRgb[2] >= keyRgb[0] && keyRgb[2] >= keyRgb[1];
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        let r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
        const origL = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        if (isG) {
          const lim = r * (1 - bal) + b * bal;
          if (g > lim) g -= (g - lim) * sup;
        } else if (isB) {
          const lim = r * (1 - bal) + g * bal;
          if (b > lim) b -= (b - lim) * sup;
        } else {
          const lim = g * (1 - bal) + b * bal;
          if (r > lim) r -= (r - lim) * sup;
        }
        if (pLuma > 0.5) {
          const dl = origL - (0.2126 * r + 0.7152 * g + 0.0722 * b);
          r = Math.max(0, Math.min(1, r + dl));
          g = Math.max(0, Math.min(1, g + dl));
          b = Math.max(0, Math.min(1, b + dl));
        }
        d[i] = Math.round(r * 255);
        d[i + 1] = Math.round(g * 255);
        d[i + 2] = Math.round(b * 255);
      }
      offCtx.putImageData(img, 0, 0);
      ctx.drawImage(off2d, x, y, w, h);
    }
  });
})(typeof window !== 'undefined' ? window : this);
