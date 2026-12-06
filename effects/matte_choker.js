(function(window) {
  'use strict';
  const reg = (window && window.FishEffectsRegistry) || (typeof global !== 'undefined' && global.FishEffectsRegistry);
  if (!reg) return;

  // WebGL2 Simple Choker / Matte Cleaner (erode/dilate alpha matte edges to remove keying fringes)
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
    uniform vec2 u_texel;
    uniform float u_choke;
    uniform float u_softness;
    uniform float u_invert;

    void main() {
      vec2 uv = vec2(v_uv.x, 1.0 - v_uv.y);
      vec4 center = texture(u_src, uv);
      float radius = abs(u_choke);
      float outA = center.a;

      if (radius > 0.05) {
        bool erode = u_choke > 0.0;
        float acc = erode ? 1.0 : 0.0;
        // 12-tap radial morphology kernel
        for (int k = 0; k < 12; k++) {
          float ang = float(k) * 0.52359878;
          vec2 dir = vec2(cos(ang), sin(ang)) * u_texel;
          float a1 = texture(u_src, uv + dir * radius).a;
          float a2 = texture(u_src, uv + dir * (radius * 0.5)).a;
          if (erode) {
            acc = min(acc, min(a1, a2));
          } else {
            acc = max(acc, max(a1, a2));
          }
        }
        outA = erode ? min(center.a, acc) : max(center.a, acc);
      }

      if (u_softness > 0.05) {
        float sum = outA * 2.0;
        float wSum = 2.0;
        for (int k = 0; k < 8; k++) {
          float ang = float(k) * 0.78539816;
          vec2 off = vec2(cos(ang), sin(ang)) * u_texel * u_softness;
          sum += texture(u_src, uv + off).a;
          wSum += 1.0;
        }
        outA = mix(outA, sum / wSum, 0.65);
      }

      if (u_invert > 0.5) outA = 1.0 - outA;
      fragColor = vec4(center.rgb * outA, outA);
    }
  `;

  let glCanvas = null, gl = null, prog = null, vao = null, srcTex = null, uLoc = null;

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
      texel: gl.getUniformLocation(prog, 'u_texel'),
      choke: gl.getUniformLocation(prog, 'u_choke'),
      softness: gl.getUniformLocation(prog, 'u_softness'),
      invert: gl.getUniformLocation(prog, 'u_invert')
    };
    return true;
  }

  reg.register({
    id: 'matte-choker',
    name: 'Simple Choker',
    category: 'keying',
    icon: 'assets/effects/thumbs/matte-choker.svg',
    keywords: ['choker', 'matte', 'shrink', 'expand', 'edge', 'keying', 'fringe'],
    description: 'Shrink or expand alpha matte edges with edge softness to clean up keying fringes',
    params: [
      { id: 'chokeMatte', label: 'Choke Matte', type: 'number', min: -20, max: 20, default: 2, unit: 'px' },
      { id: 'softness', label: 'Edge Softness', type: 'number', min: 0, max: 20, default: 1, unit: 'px' },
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

      const unitScale = (bounds && typeof bounds.unitScale === 'number' && bounds.unitScale > 0)
        ? bounds.unitScale
        : ((bounds && typeof bounds.bufferScale === 'number' && bounds.bufferScale > 0) ? bounds.bufferScale : 1);

      const choke = (fx.chokeMatte !== undefined ? Number(fx.chokeMatte) : 2) * unitScale;
      const softness = Math.max(0, (fx.softness !== undefined ? Number(fx.softness) : 1) * unitScale);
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
          gl.uniform2f(uLoc.texel, 1 / absW, 1 / absH);
          gl.uniform1f(uLoc.choke, choke);
          gl.uniform1f(uLoc.softness, softness);
          gl.uniform1f(uLoc.invert, inv);

          gl.bindVertexArray(vao);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
          gl.bindVertexArray(null);

          ctx.drawImage(glCanvas, x, y, w, h);
          return;
        } catch (_) {}
      }

      try { ctx.drawImage(el, x, y, w, h); } catch (_) {}
    }
  });
})(typeof window !== 'undefined' ? window : this);
