(function(window) {
  'use strict';
  const reg = (window && window.FishEffectsRegistry) || (typeof global !== 'undefined' && global.FishEffectsRegistry);
  if (!reg) return;

  // WebGL2 Luma Key Engine (key out dark/black or bright/white backgrounds by Rec.709 luminance)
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
    uniform float u_keyBrighter;
    uniform float u_threshold;
    uniform float u_feather;
    uniform float u_invert;

    void main() {
      vec4 tex = texture(u_src, vec2(v_uv.x, 1.0 - v_uv.y));
      if (tex.a <= 0.001) {
        fragColor = vec4(0.0);
        return;
      }
      float luma = dot(tex.rgb, vec3(0.2126, 0.7152, 0.0722));
      float fea = max(0.002, u_feather);
      float matte;
      if (u_keyBrighter > 0.5) {
        matte = 1.0 - smoothstep(u_threshold - fea, u_threshold, luma);
      } else {
        matte = smoothstep(u_threshold, u_threshold + fea, luma);
      }
      if (u_invert > 0.5) matte = 1.0 - matte;

      float outA = tex.a * matte;
      fragColor = vec4(tex.rgb * outA, outA);
    }
  `;

  let glCanvas = null, gl = null, prog = null, vao = null, srcTex = null, uLoc = null;
  let off2d = null, offCtx = null;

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
      keyBrighter: gl.getUniformLocation(prog, 'u_keyBrighter'),
      threshold: gl.getUniformLocation(prog, 'u_threshold'),
      feather: gl.getUniformLocation(prog, 'u_feather'),
      invert: gl.getUniformLocation(prog, 'u_invert')
    };
    return true;
  }

  reg.register({
    id: 'luma-key',
    name: 'Luma Key',
    category: 'keying',
    icon: 'assets/effects/thumbs/luma-key.svg',
    keywords: ['luma', 'luminance', 'black screen', 'white screen', 'unmult', 'key'],
    description: 'Key out dark or bright areas based on luminance (ideal for black-background fire, smoke, or overlays)',
    params: [
      { id: 'keyType', label: 'Key Type', type: 'select', default: 'Key Out Darker', options: ['Key Out Darker', 'Key Out Brighter'] },
      { id: 'threshold', label: 'Threshold', type: 'number', min: 0, max: 100, default: 20, unit: '%' },
      { id: 'edgeFeather', label: 'Edge Feather', type: 'number', min: 0, max: 100, default: 15, unit: '%' },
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

      const keyBrighter = (fx.keyType === 'Key Out Brighter') ? 1.0 : 0.0;
      const threshold = Math.max(0, Math.min(1, (fx.threshold !== undefined ? fx.threshold : 20) / 100));
      const feather = Math.max(0, Math.min(1, (fx.edgeFeather !== undefined ? fx.edgeFeather : 15) / 100)) * 0.5;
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
          gl.uniform1f(uLoc.keyBrighter, keyBrighter);
          gl.uniform1f(uLoc.threshold, threshold);
          gl.uniform1f(uLoc.feather, feather);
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
      const feaSafe = Math.max(0.002, feather);
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        const luma = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
        let t;
        if (keyBrighter > 0.5) {
          t = 1 - Math.max(0, Math.min(1, (luma - (threshold - feaSafe)) / feaSafe));
        } else {
          t = Math.max(0, Math.min(1, (luma - threshold) / feaSafe));
        }
        let matte = t * t * (3 - 2 * t);
        if (inv > 0.5) matte = 1 - matte;
        d[i + 3] = Math.round(d[i + 3] * matte);
      }
      offCtx.putImageData(img, 0, 0);
      ctx.drawImage(off2d, x, y, w, h);
    }
  });
})(typeof window !== 'undefined' ? window : this);
