(function(window) {
  'use strict';
  const reg = (window && window.FishEffectsRegistry) || (typeof global !== 'undefined' && global.FishEffectsRegistry);
  if (!reg) return;

  // =========================================================================
  // Universal WebGL2 / WebGL1 Linear-Light Deep Glow Engine (Mobile & Desktop)
  // - Universal GLSL ES 1.00 shaders: runs natively on WebGL2 & WebGL1 across
  //   iOS Safari (WebKit Metal), Android Chrome/WebView (Adreno/Mali), & Desktop
  // - Exact sRGB <-> Linear Light EOTF (FP16/mediump safe, zero subnormal NaN)
  // - 8-level Pyramid (1/2 .. 1/256) with 4x4 Tent downsample & Jimenez 13-tap
  // - Progressive 9-tap circular 3x3 tent upsample + 4-tap Cubic B-Spline final
  // - Re-binds FBO color attachments after every texture allocation (TBDR safe)
  // - Auto-downscales oversized mobile camera photos (>MAX_TEXTURE_SIZE)
  // - Canvas 2D multi-octave bloom fallback if WebGL is completely unavailable
  // =========================================================================
  const NUM_LEVELS = 8;

  const VS_QUAD = [
    'attribute vec2 a_pos;',
    'varying vec2 v_uv;',
    'void main(void) {',
    '  v_uv = a_pos * 0.5 + 0.5;',
    '  gl_Position = vec4(a_pos, 0.0, 1.0);',
    '}'
  ].join('\n');

  const FS_COMMON = [
    '#ifdef GL_FRAGMENT_PRECISION_HIGH',
    'precision highp float;',
    '#else',
    'precision mediump float;',
    '#endif',
    'varying vec2 v_uv;',
    '',
    'const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);',
    'const float PACK_RANGE = 2.0;',
    '',
    'vec3 toLinear(vec3 c) {',
    '  vec3 hi = pow(max((c + 0.055) / 1.055, vec3(0.0005)), vec3(2.4));',
    '  vec3 lo = c / 12.92;',
    '  return mix(lo, hi, step(vec3(0.04045), c));',
    '}',
    '',
    'vec3 toSrgb(vec3 l) {',
    '  vec3 s = max(l, 0.0);',
    '  vec3 hi = 1.055 * pow(max(s, vec3(0.0005)), vec3(1.0 / 2.4)) - 0.055;',
    '  vec3 lo = s * 12.92;',
    '  return mix(lo, hi, step(vec3(0.0031308), s));',
    '}',
    '',
    'float ign() {',
    '  vec2 p = mod(gl_FragCoord.xy, 2048.0);',
    '  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5;',
    '}',
    '',
    'vec4 packLight(vec4 l) {',
    '  vec3 scaled = clamp(max(l.rgb, 0.0) / PACK_RANGE, 0.0, 1.0);',
    '  return vec4(clamp(sqrt(scaled) + ign() / 255.0, 0.0, 1.0), clamp(l.a, 0.0, 1.0));',
    '}',
    '',
    'vec4 unpackLight(vec4 g) {',
    '  return vec4(g.rgb * g.rgb * PACK_RANGE, g.a);',
    '}'
  ].join('\n');

  const FS_EXTRACT = FS_COMMON + '\n' + [
    'uniform sampler2D u_src;',
    'uniform vec2 u_srcSize;',
    'uniform vec4 u_padRect;', // x: padX, y: padY, z: srcW, w: srcH
    'uniform vec2 u_outSize;',
    'uniform float u_threshold;',
    'uniform float u_knee;',
    'uniform float u_saturation;',
    '',
    'vec4 sampleBright(vec2 texelPos, vec2 invSrcSize) {',
    '  if (texelPos.x < 0.0 || texelPos.y < 0.0 || texelPos.x >= u_srcSize.x || texelPos.y >= u_srcSize.y) {',
    '    return vec4(0.0);',
    '  }',
    '  vec2 tc = (clamp(floor(texelPos), vec2(0.0), max(u_srcSize - 1.0, vec2(0.0))) + 0.5) * invSrcSize;',
    '  vec4 c = texture2D(u_src, tc);',
    '  if (c.a <= 0.001) return vec4(0.0);',
    '  vec3 rgb = c.rgb;',
    '  float luma = dot(rgb, LUMA);',
    '  float mask;',
    '  if (u_threshold <= 0.001) {',
    '    mask = c.a;',
    '  } else {',
    '    float softGate = smoothstep(u_threshold, min(u_threshold + u_knee, 1.0), luma);',
    '    float excess = clamp((luma - u_threshold) / max(1.0 - u_threshold, 0.01), 0.0, 1.0);',
    '    mask = softGate * mix(0.35, 1.0, pow(max(excess, 0.0005), 0.65)) * c.a;',
    '  }',
    '  if (mask <= 0.0001) return vec4(0.0);',
    '  vec3 lin = toLinear(rgb);',
    '  if (abs(u_saturation - 1.0) > 0.01) {',
    '    float linLuma = dot(lin, LUMA);',
    '    lin = max(mix(vec3(linLuma), lin, u_saturation), vec3(0.0));',
    '  }',
    '  return vec4(lin * mask, mask);',
    '}',
    '',
    'void main(void) {',
    '  vec2 outPx = v_uv * u_outSize;',
    '  vec2 invSrcSize = 1.0 / max(u_srcSize, vec2(1.0));',
    '  vec2 srcPx = (outPx - u_padRect.xy) * (u_srcSize / max(u_padRect.zw, vec2(1.0)));',
    '  vec2 t0 = floor(srcPx) - 2.0;',
    '  vec4 sum = vec4(0.0);',
    '  float wSum = 0.0;',
    '  for (int j = 0; j < 4; j++) {',
    '    for (int i = 0; i < 4; i++) {',
    '      vec2 t = t0 + vec2(float(i), float(j));',
    '      vec2 w = max(2.0 - abs(t + 0.5 - srcPx), 0.0);',
    '      float wt = w.x * w.y;',
    '      sum += sampleBright(t, invSrcSize) * wt;',
    '      wSum += wt;',
    '    }',
    '  }',
    '  gl_FragColor = packLight(sum / max(wSum, 0.0001));',
    '}'
  ].join('\n');

  const FS_DOWN = FS_COMMON + '\n' + [
    'uniform sampler2D u_prev;',
    'uniform vec2 u_texelSize;',
    '',
    'vec4 tap(vec2 uv) {',
    '  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec4(0.0);',
    '  return unpackLight(texture2D(u_prev, uv));',
    '}',
    '',
    'void main(void) {',
    '  vec2 d = u_texelSize;',
    '  vec4 a = tap(v_uv + vec2(-2.0, -2.0) * d);',
    '  vec4 b = tap(v_uv + vec2( 0.0, -2.0) * d);',
    '  vec4 c = tap(v_uv + vec2( 2.0, -2.0) * d);',
    '  vec4 e = tap(v_uv + vec2(-2.0,  0.0) * d);',
    '  vec4 f = tap(v_uv);',
    '  vec4 g = tap(v_uv + vec2( 2.0,  0.0) * d);',
    '  vec4 h = tap(v_uv + vec2(-2.0,  2.0) * d);',
    '  vec4 i = tap(v_uv + vec2( 0.0,  2.0) * d);',
    '  vec4 j = tap(v_uv + vec2( 2.0,  2.0) * d);',
    '',
    '  vec4 k = tap(v_uv + vec2(-1.0, -1.0) * d);',
    '  vec4 l = tap(v_uv + vec2( 1.0, -1.0) * d);',
    '  vec4 m = tap(v_uv + vec2(-1.0,  1.0) * d);',
    '  vec4 n = tap(v_uv + vec2( 1.0,  1.0) * d);',
    '',
    '  vec4 sum = f * 0.125;',
    '  sum += (a + c + h + j) * 0.03125;',
    '  sum += (b + e + g + i) * 0.0625;',
    '  sum += (k + l + m + n) * 0.125;',
    '  gl_FragColor = packLight(sum);',
    '}'
  ].join('\n');

  const FS_UP = FS_COMMON + '\n' + [
    'uniform sampler2D u_coarse;',
    'uniform sampler2D u_fine;',
    'uniform vec2 u_coarseTexel;',
    'uniform float u_coarseWeight;',
    'uniform float u_fineWeight;',
    '',
    'vec4 tapCoarse(vec2 uv) {',
    '  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec4(0.0);',
    '  return unpackLight(texture2D(u_coarse, uv));',
    '}',
    '',
    'void main(void) {',
    '  vec2 d = u_coarseTexel * 1.15;',
    '  vec4 c = tapCoarse(v_uv) * 4.0;',
    '  c += (tapCoarse(v_uv + vec2(-d.x, 0.0)) + tapCoarse(v_uv + vec2(d.x, 0.0))',
    '      + tapCoarse(v_uv + vec2(0.0, -d.y)) + tapCoarse(v_uv + vec2(0.0, d.y))) * 2.0;',
    '  c += (tapCoarse(v_uv + vec2(-d.x, -d.y)) + tapCoarse(v_uv + vec2(d.x, -d.y))',
    '      + tapCoarse(v_uv + vec2(-d.x,  d.y)) + tapCoarse(v_uv + vec2(d.x,  d.y)));',
    '  vec4 coarseBlur = c * (1.0 / 16.0);',
    '  vec4 fine = unpackLight(texture2D(u_fine, v_uv));',
    '  gl_FragColor = packLight(coarseBlur * u_coarseWeight + fine * u_fineWeight);',
    '}'
  ].join('\n');

  const FS_COMPOSITE = FS_COMMON + '\n' + [
    'uniform sampler2D u_src;',
    'uniform sampler2D u_bloom;',
    'uniform vec2 u_bloomSize;',
    'uniform vec4 u_padRect;',
    'uniform vec2 u_outSize;',
    'uniform vec3 u_tintLin;',
    'uniform float u_tintStrength;',
    'uniform float u_exposure;',
    'uniform float u_dispersion;',
    'uniform float u_compress;',
    'uniform float u_glowOnly;',
    'uniform float u_opacity;',
    'uniform int u_blendMode;', // 0: screen/compress, 1: lighter/add, 2: source-over
    '',
    'vec4 sampleCubic(sampler2D t, vec2 uv) {',
    '  vec2 sz = max(u_bloomSize, vec2(1.0));',
    '  vec2 p = uv * sz - 0.5;',
    '  vec2 i = floor(p);',
    '  vec2 f = p - i;',
    '  vec2 f2 = f * f;',
    '  vec2 f3 = f2 * f;',
    '  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;',
    '  vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;',
    '  vec2 w2 = (1.0 + 3.0 * f + 3.0 * f2 - 3.0 * f3) / 6.0;',
    '  vec2 w3 = f3 / 6.0;',
    '  vec2 g0 = w0 + w1;',
    '  vec2 g1 = w2 + w3;',
    '  vec2 a = (i - 1.0 + w1 / max(g0, 0.0005) + 0.5) / sz;',
    '  vec2 b = (i + 1.0 + w3 / max(g1, 0.0005) + 0.5) / sz;',
    '  return unpackLight(texture2D(t, vec2(a.x, a.y))) * g0.x * g0.y',
    '       + unpackLight(texture2D(t, vec2(b.x, a.y))) * g1.x * g0.y',
    '       + unpackLight(texture2D(t, vec2(a.x, b.y))) * g0.x * g1.y',
    '       + unpackLight(texture2D(t, vec2(b.x, b.y))) * g1.x * g1.y;',
    '}',
    '',
    'vec3 compressInHeadroom(vec3 baseLin, vec3 halo) {',
    '  float haloPeak = max(halo.r, max(halo.g, halo.b));',
    '  if (haloPeak <= 0.0001) return baseLin;',
    '  vec3 hdr = baseLin + halo;',
    '  float peak = max(hdr.r, max(hdr.g, hdr.b));',
    '  float excess = max(peak - 0.85, 0.0);',
    '  float coreGate = smoothstep(0.0, 0.25, haloPeak);',
    '  float whiteMix = (excess / (excess + 1.8)) * 0.72 * coreGate;',
    '  vec3 lit = mix(hdr, vec3(peak), whiteMix);',
    '  vec3 headroom = max(vec3(1.0) - baseLin, vec3(0.002));',
    '  vec3 added = max(lit - baseLin, vec3(0.0));',
    '  return baseLin + headroom * (1.0 - exp(-min(added / headroom, vec3(16.0))));',
    '}',
    '',
    'void main(void) {',
    '  vec2 outPx = v_uv * u_outSize;',
    '  vec2 srcUv = (outPx - u_padRect.xy) / max(u_padRect.zw, vec2(1.0));',
    '  vec4 base = (srcUv.x >= 0.0 && srcUv.x <= 1.0 && srcUv.y >= 0.0 && srcUv.y <= 1.0)',
    '    ? texture2D(u_src, srcUv)',
    '    : vec4(0.0);',
    '',
    '  vec4 light = sampleCubic(u_bloom, v_uv);',
    '  if (u_dispersion > 0.001) {',
    '    vec2 delta = (v_uv - vec2(0.5)) * u_dispersion * 0.04;',
    '    vec4 warm = sampleCubic(u_bloom, clamp(v_uv + delta, 0.0, 1.0));',
    '    vec4 cool = sampleCubic(u_bloom, clamp(v_uv - delta, 0.0, 1.0));',
    '    light = vec4(warm.r, light.g, cool.b, light.a);',
    '  }',
    '  if (u_padRect.x > 1.0) {',
    '    vec2 halfSrc = u_padRect.zw * 0.5;',
    '    vec2 center = u_padRect.xy + halfSrc;',
    '    float distFromSrc = length(max(abs(outPx - center) - halfSrc, vec2(0.0)));',
    '    float edgeFade = 1.0 - smoothstep(u_padRect.x * 0.55, u_padRect.x * 0.98, distFromSrc);',
    '    light *= edgeFade;',
    '  }',
    '',
    '  vec3 tintMul = mix(vec3(1.0), u_tintLin, u_tintStrength);',
    '  vec3 halo = light.rgb * tintMul * u_exposure * u_opacity;',
    '',
    '  float ab = (u_glowOnly > 0.5) ? 0.0 : base.a;',
    '  float dither = ign() / 255.0;',
    '  vec3 baseLin = toLinear(base.rgb);',
    '',
    '  vec3 overLin;',
    '  vec3 lightOnlyLin;',
    '  if (u_blendMode == 1) {',
    '    overLin = baseLin + halo;',
    '    lightOnlyLin = halo;',
    '  } else if (u_blendMode == 2) {',
    '    lightOnlyLin = (u_compress > 0.5) ? compressInHeadroom(vec3(0.0), halo) : clamp(halo, 0.0, 1.0);',
    '    float haloA = clamp(max(lightOnlyLin.r, max(lightOnlyLin.g, lightOnlyLin.b)), 0.0, 1.0);',
    '    overLin = mix(baseLin, lightOnlyLin, haloA);',
    '  } else if (u_compress > 0.5) {',
    '    overLin = compressInHeadroom(baseLin, halo);',
    '    lightOnlyLin = compressInHeadroom(vec3(0.0), halo);',
    '  } else {',
    '    vec3 clampedHalo = clamp(halo, 0.0, 1.0);',
    '    overLin = 1.0 - (1.0 - baseLin) * (1.0 - clampedHalo);',
    '    lightOnlyLin = clampedHalo;',
    '  }',
    '',
    '  vec3 overSrgb = clamp(toSrgb(overLin) + dither, 0.0, 1.0);',
    '  vec3 lightSrgb = clamp(toSrgb(lightOnlyLin) + dither, 0.0, 1.0);',
    '',
    '  vec3 premul = overSrgb * ab + lightSrgb * (1.0 - ab);',
    '  float lightAlpha = max(lightSrgb.r, max(lightSrgb.g, lightSrgb.b));',
    '  float outAlpha = 1.0 - (1.0 - ab) * (1.0 - lightAlpha);',
    '  gl_FragColor = vec4(clamp(premul, 0.0, 1.0), clamp(outAlpha, 0.0, 1.0));',
    '}'
  ].join('\n');

  let _glState = null;
  let _uploadScratchCanvas = null;
  let _uploadScratchCtx = null;
  let _fallbackPyr = null;
  let _fallbackTintCanvas = null;
  let _fallbackTintCtx = null;
  const _weightsScratch = new Float32Array(NUM_LEVELS);

  function hexToLinearRgb(hex) {
    let c = (hex || '#ffffff').replace('#', '').trim();
    if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
    const n = parseInt(c, 16);
    const sr = isNaN(n) ? 1 : ((n >> 16) & 255) / 255;
    const sg = isNaN(n) ? 1 : ((n >> 8) & 255) / 255;
    const sb = isNaN(n) ? 1 : (n & 255) / 255;
    const lin = v => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    return [lin(sr), lin(sg), lin(sb)];
  }

  function compileShader(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.warn('[DeepGlowGL] Shader error:', gl.getShaderInfoLog(s));
      gl.deleteShader(s);
      return null;
    }
    return s;
  }

  function linkProg(gl, vs, fsSrc) {
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
    if (!fs) return null;
    const p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.bindAttribLocation(p, 0, 'a_pos');
    gl.linkProgram(p);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      console.warn('[DeepGlowGL] Link error:', gl.getProgramInfoLog(p));
      gl.deleteProgram(p);
      return null;
    }
    return p;
  }

  function getElementDimensions(el) {
    if (!el) return { w: 0, h: 0 };
    const w = el.videoWidth || el.naturalWidth || el.displayWidth || el.codedWidth || el.width || 0;
    const h = el.videoHeight || el.naturalHeight || el.displayHeight || el.codedHeight || el.height || 0;
    return { w: Math.round(w), h: Math.round(h) };
  }

  function createConfiguredTex(gl) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  function resizePyramidSlot(gl, slot, lw, lh) {
    if (slot.w === lw && slot.h === lh && slot.complete) return true;
    gl.bindTexture(gl.TEXTURE_2D, slot.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, lw, lh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, slot.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, slot.tex, 0);
    const ok = (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE);
    slot.w = ok ? lw : 0;
    slot.h = ok ? lh : 0;
    slot.complete = ok;
    return ok;
  }

  function ensureGL(ew, eh) {
    if (typeof document === 'undefined') return null;
    const shared = (window && window.FishEffects && typeof window.FishEffects.getSharedGL === 'function')
      ? window.FishEffects.getSharedGL({ flipY: true, premultiplyUnpack: false })
      : null;

    if (shared) {
      if (_glState && (_glState.gl !== shared.gl || _glState.gen !== shared.gen)) {
        _glState = null;
      }
    } else if (_glState && _glState.gl && typeof _glState.gl.isContextLost === 'function' && _glState.gl.isContextLost()) {
      _glState = null;
    }

    if (!_glState) {
      try {
        let canvas = shared ? shared.canvas : null;
        let gl = shared ? shared.gl : null;
        if (!gl) {
          canvas = document.createElement('canvas');
          const opts = {
            alpha: true,
            antialias: false,
            depth: false,
            stencil: false,
            premultipliedAlpha: true,
            preserveDrawingBuffer: false
          };
          gl = canvas.getContext('webgl2', opts) ||
               canvas.getContext('webgl', opts) ||
               canvas.getContext('experimental-webgl', opts);
        }
        if (!gl || (typeof gl.isContextLost === 'function' && gl.isContextLost())) {
          return null;
        }

        const vs = compileShader(gl, gl.VERTEX_SHADER, VS_QUAD);
        if (!vs) return null;
        const pExtract = linkProg(gl, vs, FS_EXTRACT);
        const pDown = linkProg(gl, vs, FS_DOWN);
        const pUp = linkProg(gl, vs, FS_UP);
        const pComp = linkProg(gl, vs, FS_COMPOSITE);
        gl.deleteShader(vs);
        if (!pExtract || !pDown || !pUp || !pComp) return null;

        const vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

        const srcTex = createConfiguredTex(gl);
        const pyr = [];
        for (let i = 0; i < NUM_LEVELS; i++) {
          pyr.push({ tex: createConfiguredTex(gl), fbo: gl.createFramebuffer(), w: 0, h: 0, complete: false });
        }
        const upPyr = [];
        for (let i = 0; i < NUM_LEVELS - 1; i++) {
          upPyr.push({ tex: createConfiguredTex(gl), fbo: gl.createFramebuffer(), w: 0, h: 0, complete: false });
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);

        let maxTexSize = (shared && shared.maxTexSize) || 4096;
        try {
          const mts = gl.getParameter(gl.MAX_TEXTURE_SIZE);
          if (mts > 0) maxTexSize = mts;
        } catch (_) {}

        _glState = {
          canvas,
          gl,
          gen: shared ? shared.gen : 0,
          maxTexSize,
          vbo,
          srcTex,
          pyr,
          upPyr,
          w: 0,
          h: 0,
          pExtract,
          pDown,
          pUp,
          pComp,
          uExt: {
            src: gl.getUniformLocation(pExtract, 'u_src'),
            srcSize: gl.getUniformLocation(pExtract, 'u_srcSize'),
            padRect: gl.getUniformLocation(pExtract, 'u_padRect'),
            outSize: gl.getUniformLocation(pExtract, 'u_outSize'),
            threshold: gl.getUniformLocation(pExtract, 'u_threshold'),
            knee: gl.getUniformLocation(pExtract, 'u_knee'),
            saturation: gl.getUniformLocation(pExtract, 'u_saturation')
          },
          uDown: {
            prev: gl.getUniformLocation(pDown, 'u_prev'),
            texelSize: gl.getUniformLocation(pDown, 'u_texelSize')
          },
          uUp: {
            coarse: gl.getUniformLocation(pUp, 'u_coarse'),
            fine: gl.getUniformLocation(pUp, 'u_fine'),
            coarseTexel: gl.getUniformLocation(pUp, 'u_coarseTexel'),
            coarseWeight: gl.getUniformLocation(pUp, 'u_coarseWeight'),
            fineWeight: gl.getUniformLocation(pUp, 'u_fineWeight')
          },
          uComp: {
            src: gl.getUniformLocation(pComp, 'u_src'),
            bloom: gl.getUniformLocation(pComp, 'u_bloom'),
            bloomSize: gl.getUniformLocation(pComp, 'u_bloomSize'),
            padRect: gl.getUniformLocation(pComp, 'u_padRect'),
            outSize: gl.getUniformLocation(pComp, 'u_outSize'),
            tintLin: gl.getUniformLocation(pComp, 'u_tintLin'),
            tintStrength: gl.getUniformLocation(pComp, 'u_tintStrength'),
            exposure: gl.getUniformLocation(pComp, 'u_exposure'),
            dispersion: gl.getUniformLocation(pComp, 'u_dispersion'),
            compress: gl.getUniformLocation(pComp, 'u_compress'),
            glowOnly: gl.getUniformLocation(pComp, 'u_glowOnly'),
            opacity: gl.getUniformLocation(pComp, 'u_opacity'),
            blendMode: gl.getUniformLocation(pComp, 'u_blendMode')
          }
        };
      } catch (e) {
        console.warn('[DeepGlowGL] WebGL init failed:', e);
        _glState = null;
        return null;
      }
    }

    const st = _glState;
    const gl = st.gl;
    // Always sync shared canvas dimensions even if another effect resized st.canvas
    if (st.canvas.width !== ew || st.canvas.height !== eh) {
      st.canvas.width = ew;
      st.canvas.height = eh;
    }

    if (st.w !== ew || st.h !== eh || !st.pyr[0].complete) {
      st.w = ew;
      st.h = eh;
      gl.activeTexture(gl.TEXTURE0);
      for (let i = 0; i < NUM_LEVELS; i++) {
        const lw = Math.max(2, Math.round(ew / Math.pow(2, i + 1)));
        const lh = Math.max(2, Math.round(eh / Math.pow(2, i + 1)));
        if (!resizePyramidSlot(gl, st.pyr[i], lw, lh)) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          return null;
        }
        if (i < NUM_LEVELS - 1) {
          if (!resizePyramidSlot(gl, st.upPyr[i], lw, lh)) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            return null;
          }
        }
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    return st;
  }

  function computePyramidWeights(out, radiusPx, tail) {
    const t = Math.max(0, Math.min(1, tail));
    const octaveRatio = 0.72 + 0.76 * t;
    const maxOctave = Math.log2(Math.max(radiusPx, 1.5)) + 0.35;
    let wSum = 0;
    for (let k = 0; k < NUM_LEVELS; k++) {
      const baseW = Math.pow(octaveRatio, k);
      const reach = 1.0 / (1.0 + Math.exp((k - maxOctave) * 1.15));
      const w = baseW * reach;
      out[k] = w;
      wSum += w;
    }
    const invSum = wSum > 0.0001 ? (1.0 / wSum) : 1.0;
    for (let k = 0; k < NUM_LEVELS; k++) {
      out[k] *= invSum;
    }
  }

  function renderCanvas2DFallback(ctx, el, x, y, w, h, pad, rawW, rawH, ew, eh, scaledRadius, tail, exposure, tintColor, tintStrength, blendMode, glowOnly, outLayer, opacity) {
    const levels = 6;
    if (!_fallbackPyr) {
      _fallbackPyr = [];
      for (let i = 0; i < levels; i++) {
        const dc = document.createElement('canvas');
        const ac = document.createElement('canvas');
        _fallbackPyr.push({ dc, dctx: dc.getContext('2d'), ac, actx: ac.getContext('2d') });
      }
    }
    for (let i = 0; i < levels; i++) {
      const lw = Math.max(2, Math.round(ew / Math.pow(2, i + 1)));
      const lh = Math.max(2, Math.round(eh / Math.pow(2, i + 1)));
      const lv = _fallbackPyr[i];
      if (lv.dc.width !== lw || lv.dc.height !== lh) { lv.dc.width = lw; lv.dc.height = lh; }
      if (lv.ac.width !== lw || lv.ac.height !== lh) { lv.ac.width = lw; lv.ac.height = lh; }
    }

    const p0 = _fallbackPyr[0];
    p0.dctx.clearRect(0, 0, p0.dc.width, p0.dc.height);
    p0.dctx.imageSmoothingEnabled = true;
    const downScale = ew / Math.max(1, rawW);
    const dw0 = Math.max(1, Math.round(w * downScale * 0.5));
    const dh0 = Math.max(1, Math.round(h * downScale * 0.5));
    const dx0 = Math.round((p0.dc.width - dw0) * 0.5);
    const dy0 = Math.round((p0.dc.height - dh0) * 0.5);
    try { p0.dctx.drawImage(el, dx0, dy0, dw0, dh0); } catch (_) { return; }

    for (let k = 1; k < levels; k++) {
      const prev = _fallbackPyr[k - 1];
      const cur = _fallbackPyr[k];
      cur.dctx.clearRect(0, 0, cur.dc.width, cur.dc.height);
      cur.dctx.imageSmoothingEnabled = true;
      cur.dctx.drawImage(prev.dc, 0, 0, prev.dc.width, prev.dc.height, 0, 0, cur.dc.width, cur.dc.height);
    }

    computePyramidWeights(_weightsScratch, scaledRadius * 1.15, tail);
    for (let k = levels - 1; k >= 0; k--) {
      const cur = _fallbackPyr[k];
      const g = cur.actx;
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
      g.clearRect(0, 0, cur.ac.width, cur.ac.height);
      g.globalCompositeOperation = 'lighter';
      g.imageSmoothingEnabled = true;
      const wt = Math.min(3.5, _weightsScratch[k] * exposure);
      let rem = wt;
      while (rem > 0.01) {
        g.globalAlpha = Math.min(1, rem);
        g.drawImage(cur.dc, 0, 0, cur.ac.width, cur.ac.height);
        rem -= 1;
      }
      if (k < levels - 1) {
        const coarse = _fallbackPyr[k + 1];
        g.globalAlpha = 1;
        g.drawImage(coarse.ac, 0, 0, coarse.ac.width, coarse.ac.height, 0, 0, cur.ac.width, cur.ac.height);
      }
    }

    const glowCanvas = _fallbackPyr[0].ac;
    const glowCtx = _fallbackPyr[0].actx;
    const isWhite = (!tintColor || tintColor.toLowerCase() === '#ffffff' || tintColor.toLowerCase() === '#fff');
    if (!isWhite && tintStrength > 0.01) {
      if (!_fallbackTintCanvas) {
        _fallbackTintCanvas = document.createElement('canvas');
        _fallbackTintCtx = _fallbackTintCanvas.getContext('2d');
      }
      if (_fallbackTintCanvas.width !== glowCanvas.width || _fallbackTintCanvas.height !== glowCanvas.height) {
        _fallbackTintCanvas.width = glowCanvas.width;
        _fallbackTintCanvas.height = glowCanvas.height;
      }
      _fallbackTintCtx.globalCompositeOperation = 'source-over';
      _fallbackTintCtx.clearRect(0, 0, glowCanvas.width, glowCanvas.height);
      _fallbackTintCtx.drawImage(glowCanvas, 0, 0);
      _fallbackTintCtx.globalCompositeOperation = 'source-in';
      _fallbackTintCtx.fillStyle = tintColor;
      _fallbackTintCtx.fillRect(0, 0, glowCanvas.width, glowCanvas.height);
      glowCtx.save();
      glowCtx.globalAlpha = tintStrength;
      glowCtx.globalCompositeOperation = 'source-over';
      glowCtx.drawImage(_fallbackTintCanvas, 0, 0);
      glowCtx.restore();
    }

    ctx.save();
    if (!outLayer) {
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
    }
    if (!glowOnly) {
      try { ctx.drawImage(el, x, y, w, h); } catch (_) {}
    }
    ctx.globalAlpha = opacity;
    ctx.globalCompositeOperation = (blendMode === 'lighter') ? 'lighter' : (blendMode === 'source-over' ? 'source-over' : 'screen');
    ctx.imageSmoothingEnabled = true;
    try { ctx.drawImage(glowCanvas, x - pad, y - pad, rawW, rawH); } catch (_) {}
    ctx.restore();
  }

  reg.register({
    id: 'deep-glow',
    name: 'Deep Glow',
    category: 'layer',
    icon: 'assets/FXPH.svg',
    isExpanding: false,
    params: [
      { id: 'radius', label: 'Radius', type: 'number', min: 2, max: 400, default: 80, unit: 'px' },
      { id: 'exposure', label: 'Exposure', type: 'number', min: 10, max: 500, default: 150, unit: '%' },
      { id: 'coreBoost', label: 'Core / Tail', type: 'number', min: 50, max: 500, default: 200, unit: '%' },
      { id: 'threshold', label: 'Threshold', type: 'number', min: 0, max: 100, default: 25, unit: '%' },
      { id: 'thresholdSmooth', label: 'Soft Knee', type: 'number', min: 1, max: 50, default: 25, unit: '%' },
      { id: 'saturation', label: 'Saturation', type: 'number', min: 50, max: 300, default: 120, unit: '%' },
      { id: 'color', label: 'Glow Color', type: 'color', default: '#ffffff' },
      { id: 'tintStrength', label: 'Tint Amount', type: 'number', min: 0, max: 100, default: 100, unit: '%' },
      { id: 'dispersion', label: 'Dispersion', type: 'number', min: 0, max: 100, default: 0, unit: '%' },
      { id: 'compress', label: 'Compress Highlights', type: 'switch', default: true },
      { id: 'blendMode', label: 'Blend Mode', type: 'select', options: ['screen', 'lighter', 'source-over'], default: 'screen' },
      { id: 'glowOnly', label: 'Glow Only', type: 'switch', default: false },
      { id: 'outLayer', label: 'Out Layer', type: 'switch', default: true },
      { id: 'opacity', label: 'Opacity', type: 'number', min: 0, max: 100, default: 100, unit: '%' }
    ],

    render(ctx, el, layer, bounds, fx, currentSec) {
      if (!ctx || !el) return;
      const x = bounds && bounds.x !== undefined ? bounds.x : 0;
      const y = bounds && bounds.y !== undefined ? bounds.y : 0;
      const w = Math.max(1, Math.round(bounds && bounds.w !== undefined ? bounds.w : (ctx.canvas ? ctx.canvas.width : 500)));
      const h = Math.max(1, Math.round(bounds && bounds.h !== undefined ? bounds.h : (ctx.canvas ? ctx.canvas.height : 500)));

      const unitScale = (bounds && typeof bounds.unitScale === 'number' && bounds.unitScale > 0)
        ? bounds.unitScale
        : ((bounds && typeof bounds.bufferScale === 'number' && bounds.bufferScale > 0) ? bounds.bufferScale : 1);

      const radius = Math.max(2, (fx.radius !== undefined ? Number(fx.radius) : 80) * unitScale);
      const exposure = Math.max(0.05, (fx.exposure !== undefined ? Number(fx.exposure) : 150) / 100) * 2.65;
      const coreBoost = Math.max(50, Math.min(500, fx.coreBoost !== undefined ? Number(fx.coreBoost) : 200));
      const tail = Math.max(0, Math.min(1, (coreBoost - 50) / 450));
      const threshold = Math.max(0, Math.min(100, fx.threshold !== undefined ? Number(fx.threshold) : 25)) / 100;
      const knee = Math.max(0.01, Math.min(0.5, (fx.thresholdSmooth !== undefined ? Number(fx.thresholdSmooth) : 25) / 100));
      const saturation = Math.max(50, Math.min(300, fx.saturation !== undefined ? Number(fx.saturation) : 120)) / 100;
      const tintColor = fx.color || '#ffffff';
      const tintStrength = Math.max(0, Math.min(100, fx.tintStrength !== undefined ? Number(fx.tintStrength) : 100)) / 100;
      const dispersion = Math.max(0, Math.min(100, fx.dispersion !== undefined ? Number(fx.dispersion) : 0)) / 100;
      const compress = (fx.compress === undefined) ? true : !(fx.compress === false || fx.compress === 0 || fx.compress === '0' || fx.compress === 'false');
      const blendMode = fx.blendMode || 'screen';
      const glowOnly = !!(fx.glowOnly === true || fx.glowOnly === 1 || fx.glowOnly === '1' || fx.glowOnly === 'true');
      const opacity = Math.max(0, Math.min(100, fx.opacity !== undefined ? Number(fx.opacity) : 100)) / 100;
      const outLayer = (fx.outLayer === undefined) ? true : (fx.outLayer === 1 || fx.outLayer === true || fx.outLayer === '1' || fx.outLayer === 'true' || fx.outLayer === 'on');

      if (opacity <= 0.001) {
        if (!glowOnly) { try { ctx.drawImage(el, x, y, w, h); } catch (_) {} }
        return;
      }

      const isMobileGpu = (typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '')) ||
                          (typeof window !== 'undefined' && 'ontouchstart' in window && window.innerWidth <= 900);
      const maxDim = isMobileGpu ? 1536 : 4096;
      const pad = outLayer ? Math.min(Math.round(900 * unitScale), Math.ceil(radius * 3.0 + 48 * unitScale)) : 0;
      const rawW = w + pad * 2;
      const rawH = h + pad * 2;
      const downK = Math.min(1, maxDim / Math.max(1, rawW, rawH));
      const ew = Math.max(4, Math.round(rawW * downK));
      const eh = Math.max(4, Math.round(rawH * downK));
      const scaledPad = pad * downK;
      const scaledW = w * downK;
      const scaledH = h * downK;
      const scaledRadius = radius * downK;

      const st = ensureGL(ew, eh);
      if (!st) {
        renderCanvas2DFallback(ctx, el, x, y, w, h, pad, rawW, rawH, ew, eh, scaledRadius, tail, exposure, tintColor, tintStrength, blendMode, glowOnly, outLayer, opacity);
        return;
      }

      const srcDims = getElementDimensions(el);
      let uploadEl = el;
      let uploadW = srcDims.w || Math.max(1, Math.round(scaledW));
      let uploadH = srcDims.h || Math.max(1, Math.round(scaledH));
      const maxUploadDim = Math.min(st.maxTexSize || 4096, isMobileGpu ? 2048 : 4096);
      const isBitmapSource = (typeof ImageBitmap !== 'undefined' && el instanceof ImageBitmap) ||
                             (typeof VideoFrame !== 'undefined' && el instanceof VideoFrame);

      // Rasterize to bounded scratch canvas when source exceeds mobile GPU MAX_TEXTURE_SIZE
      // or when ImageBitmap/VideoFrame ignores UNPACK_FLIP_Y_WEBGL on mobile browsers
      if (uploadW > maxUploadDim || uploadH > maxUploadDim || isBitmapSource || !(srcDims.w > 0 && srcDims.h > 0)) {
        const s = Math.min(1, maxUploadDim / Math.max(1, uploadW, uploadH));
        uploadW = Math.max(1, Math.round(uploadW * s));
        uploadH = Math.max(1, Math.round(uploadH * s));
        if (!_uploadScratchCanvas) {
          _uploadScratchCanvas = document.createElement('canvas');
          _uploadScratchCtx = _uploadScratchCanvas.getContext('2d');
        }
        if (_uploadScratchCanvas.width !== uploadW || _uploadScratchCanvas.height !== uploadH) {
          _uploadScratchCanvas.width = uploadW;
          _uploadScratchCanvas.height = uploadH;
        }
        if (_uploadScratchCtx) {
          _uploadScratchCtx.clearRect(0, 0, uploadW, uploadH);
          try {
            _uploadScratchCtx.drawImage(el, 0, 0, uploadW, uploadH);
            uploadEl = _uploadScratchCanvas;
          } catch (_) {
            if (!glowOnly) { try { ctx.drawImage(el, x, y, w, h); } catch (__) {} }
            return;
          }
        }
      }

      const gl = st.gl;
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.SCISSOR_TEST);
      gl.bindBuffer(gl.ARRAY_BUFFER, st.vbo);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

      // Upload source texture (straight alpha, flipped Y to match Canvas 2D top-down)
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, st.srcTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, uploadEl);
      } catch (_) {
        renderCanvas2DFallback(ctx, el, x, y, w, h, pad, rawW, rawH, ew, eh, scaledRadius, tail, exposure, tintColor, tintStrength, blendMode, glowOnly, outLayer, opacity);
        return;
      }

      // Pass 0: Linear-light soft-knee threshold + 4x4 Tent downsample to level 0
      const p0 = st.pyr[0];
      gl.bindFramebuffer(gl.FRAMEBUFFER, p0.fbo);
      gl.viewport(0, 0, p0.w, p0.h);
      gl.useProgram(st.pExtract);
      gl.uniform1i(st.uExt.src, 0);
      gl.uniform2f(st.uExt.srcSize, uploadW, uploadH);
      gl.uniform4f(st.uExt.padRect, scaledPad, scaledPad, scaledW, scaledH);
      gl.uniform2f(st.uExt.outSize, ew, eh);
      gl.uniform1f(st.uExt.threshold, threshold);
      gl.uniform1f(st.uExt.knee, knee);
      gl.uniform1f(st.uExt.saturation, saturation);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      // Passes 1..7: Jimenez 13-tap isotropic circular downsample chain in linear light
      gl.useProgram(st.pDown);
      gl.uniform1i(st.uDown.prev, 0);
      for (let k = 1; k < NUM_LEVELS; k++) {
        const prev = st.pyr[k - 1];
        const cur = st.pyr[k];
        gl.bindFramebuffer(gl.FRAMEBUFFER, cur.fbo);
        gl.viewport(0, 0, cur.w, cur.h);
        gl.bindTexture(gl.TEXTURE_2D, prev.tex);
        gl.uniform2f(st.uDown.texelSize, 1.0 / prev.w, 1.0 / prev.h);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }

      // Passes 8..14: Progressive 9-tap circular tent upsample chain (p7 -> up6 -> ... -> up0)
      computePyramidWeights(_weightsScratch, scaledRadius * 1.15, tail);
      gl.useProgram(st.pUp);
      gl.uniform1i(st.uUp.coarse, 0);
      gl.uniform1i(st.uUp.fine, 1);
      for (let k = NUM_LEVELS - 2; k >= 0; k--) {
        const coarseSrc = (k === NUM_LEVELS - 2) ? st.pyr[NUM_LEVELS - 1] : st.upPyr[k + 1];
        const fineSrc = st.pyr[k];
        const dst = st.upPyr[k];
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
        gl.viewport(0, 0, dst.w, dst.h);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, coarseSrc.tex);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, fineSrc.tex);
        gl.uniform2f(st.uUp.coarseTexel, 1.0 / coarseSrc.w, 1.0 / coarseSrc.h);
        gl.uniform1f(st.uUp.coarseWeight, (k === NUM_LEVELS - 2) ? _weightsScratch[NUM_LEVELS - 1] : 1.0);
        gl.uniform1f(st.uUp.fineWeight, _weightsScratch[k]);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }

      // Final Pass: Cubic B-Spline upsample from upPyr[0] + incandescent HDR compression + dither
      const tintLin = hexToLinearRgb(tintColor);
      const isWhiteTint = (!tintColor || tintColor.toLowerCase() === '#ffffff' || tintColor.toLowerCase() === '#fff');
      const bloom0 = st.upPyr[0];

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, ew, eh);
      gl.useProgram(st.pComp);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, st.srcTex);
      gl.uniform1i(st.uComp.src, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, bloom0.tex);
      gl.uniform1i(st.uComp.bloom, 1);
      gl.uniform2f(st.uComp.bloomSize, bloom0.w, bloom0.h);
      gl.uniform4f(st.uComp.padRect, scaledPad, scaledPad, scaledW, scaledH);
      gl.uniform2f(st.uComp.outSize, ew, eh);
      gl.uniform3f(st.uComp.tintLin, tintLin[0], tintLin[1], tintLin[2]);
      gl.uniform1f(st.uComp.tintStrength, isWhiteTint ? 0.0 : tintStrength);
      gl.uniform1f(st.uComp.exposure, exposure);
      gl.uniform1f(st.uComp.dispersion, dispersion);
      gl.uniform1f(st.uComp.compress, compress ? 1.0 : 0.0);
      gl.uniform1f(st.uComp.glowOnly, glowOnly ? 1.0 : 0.0);
      gl.uniform1f(st.uComp.opacity, opacity);
      gl.uniform1i(st.uComp.blendMode, blendMode === 'lighter' ? 1 : (blendMode === 'source-over' ? 2 : 0));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      gl.activeTexture(gl.TEXTURE0);

      // Blit GPU output onto destination 2D canvas
      ctx.save();
      if (!outLayer) {
        ctx.beginPath();
        ctx.rect(x, y, w, h);
        ctx.clip();
      }
      if (glowOnly && blendMode !== 'source-over') {
        ctx.globalCompositeOperation = (blendMode === 'lighter') ? 'lighter' : 'screen';
      }
      try {
        ctx.drawImage(st.canvas, 0, 0, ew, eh, x - pad, y - pad, rawW, rawH);
      } catch (_) {}
      ctx.restore();
    }
  });
})(typeof window !== 'undefined' ? window : this);
