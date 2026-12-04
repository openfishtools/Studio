(function(window) {
  'use strict';
  const reg = (window && window.FishEffectsRegistry) || (typeof global !== 'undefined' && global.FishEffectsRegistry);
  if (!reg) return;

  // WebGL2 YCbCr Chroma Key Engine (broadcast-grade shadow/highlight tolerant green/blue screen keying)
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
    uniform float u_similarity;
    uniform float u_smoothness;
    uniform float u_spill;
    uniform float u_invert;

    vec2 rgbToCbCr(vec3 c) {
      float cb = -0.168736 * c.r - 0.331264 * c.g + 0.500000 * c.b;
      float cr =  0.500000 * c.r - 0.418688 * c.g - 0.081312 * c.b;
      return vec2(cb, cr);
    }

    void main() {
      vec4 tex = texture(u_src, vec2(v_uv.x, 1.0 - v_uv.y));
      if (tex.a <= 0.001) {
        fragColor = vec4(0.0);
        return;
      }
      vec3 rgb = tex.rgb;
      vec2 chroma = rgbToCbCr(rgb);
      vec2 keyChroma = rgbToCbCr(u_keyRgb);
      float dist = distance(chroma, keyChroma);

      float sim = max(0.001, u_similarity);
      float sm = max(0.001, u_smoothness);
      float matte = smoothstep(sim, sim + sm, dist);
      if (u_invert > 0.5) matte = 1.0 - matte;

      // Spill suppression along key hue axis
      if (u_spill > 0.001) {
        float luma = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
        float spillAmt = 1.0 - smoothstep(sim * 0.85, sim + sm * 1.8 + 0.15, dist);
        spillAmt *= u_spill;
        // Neutralize dominant key channel toward average of other two channels while keeping luma
        vec3 desat = vec3(luma);
        if (u_keyRgb.g >= u_keyRgb.r && u_keyRgb.g >= u_keyRgb.b) {
          float limit = 0.5 * (rgb.r + rgb.b);
          float excess = max(0.0, rgb.g - limit);
          vec3 clean = vec3(rgb.r, rgb.g - excess * spillAmt, rgb.b);
          float newLuma = dot(clean, vec3(0.2126, 0.7152, 0.0722));
          rgb = clamp(clean + vec3((luma - newLuma) * 0.55 * spillAmt), 0.0, 1.0);
        } else if (u_keyRgb.b >= u_keyRgb.r && u_keyRgb.b >= u_keyRgb.g) {
          float limit = 0.5 * (rgb.r + rgb.g);
          float excess = max(0.0, rgb.b - limit);
          vec3 clean = vec3(rgb.r, rgb.g, rgb.b - excess * spillAmt);
          float newLuma = dot(clean, vec3(0.2126, 0.7152, 0.0722));
          rgb = clamp(clean + vec3((luma - newLuma) * 0.55 * spillAmt), 0.0, 1.0);
        } else {
          rgb = mix(rgb, desat, spillAmt * 0.65);
        }
      }

      float outA = tex.a * matte;
      fragColor = vec4(rgb * outA, outA);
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
      similarity: gl.getUniformLocation(prog, 'u_similarity'),
      smoothness: gl.getUniformLocation(prog, 'u_smoothness'),
      spill: gl.getUniformLocation(prog, 'u_spill'),
      invert: gl.getUniformLocation(prog, 'u_invert')
    };
    return true;
  }

  reg.register({
    id: 'chroma-key',
    name: 'Chroma Key',
    category: 'keying',
    icon: 'assets/effects/thumbs/chroma-key.svg',
    keywords: ['green screen', 'blue screen', 'keylight', 'remove background', 'matte'],
    description: 'Remove green screen or blue screen using YCbCr chroma-plane keying with automatic spill suppression',
    params: [
      { id: 'keyColor', label: 'Key Color', type: 'color', default: '#00b140' },
      { id: 'similarity', label: 'Similarity', type: 'number', min: 0, max: 100, default: 40, unit: '%' },
      { id: 'smoothness', label: 'Smoothness', type: 'number', min: 0, max: 100, default: 15, unit: '%' },
      { id: 'spillSuppression', label: 'Spill Suppression', type: 'number', min: 0, max: 100, default: 50, unit: '%' },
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

      const keyRgb = parseHex(fx.keyColor || '#00b140');
      const sim = Math.max(0, Math.min(1, (fx.similarity !== undefined ? fx.similarity : 40) / 100)) * 0.65;
      const sm = Math.max(0, Math.min(1, (fx.smoothness !== undefined ? fx.smoothness : 15) / 100)) * 0.35;
      const spill = Math.max(0, Math.min(1, (fx.spillSuppression !== undefined ? fx.spillSuppression : 50) / 100));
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
          gl.uniform1f(uLoc.similarity, sim);
          gl.uniform1f(uLoc.smoothness, sm);
          gl.uniform1f(uLoc.spill, spill);
          gl.uniform1f(uLoc.invert, inv);

          gl.bindVertexArray(vao);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          gl.bindVertexArray(null);

          ctx.drawImage(glCanvas, x, y, w, h);
          return;
        } catch (_) {}
      }

      // Canvas 2D Fallback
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
      const kCb = -0.168736 * keyRgb[0] - 0.331264 * keyRgb[1] + 0.5 * keyRgb[2];
      const kCr = 0.5 * keyRgb[0] - 0.418688 * keyRgb[1] - 0.081312 * keyRgb[2];
      const simSafe = Math.max(0.001, sim);
      const smSafe = Math.max(0.001, sm);
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
        const cb = -0.168736 * r - 0.331264 * g + 0.5 * b;
        const cr = 0.5 * r - 0.418688 * g - 0.081312 * b;
        const dist = Math.hypot(cb - kCb, cr - kCr);
        let t = Math.max(0, Math.min(1, (dist - simSafe) / smSafe));
        let matte = t * t * (3 - 2 * t);
        if (inv > 0.5) matte = 1 - matte;
        if (spill > 0.001 && keyRgb[1] >= keyRgb[0] && keyRgb[1] >= keyRgb[2]) {
          const lim = 0.5 * (r + b);
          if (g > lim) d[i + 1] = Math.round((g - (g - lim) * spill) * 255);
        }
        d[i + 3] = Math.round(d[i + 3] * matte);
      }
      offCtx.putImageData(img, 0, 0);
      ctx.drawImage(off2d, x, y, w, h);
    }
  });
})(typeof window !== 'undefined' ? window : this);
