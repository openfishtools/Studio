(function(window) {
  'use strict';
  const reg = (window && window.FishEffectsRegistry) || (typeof global !== 'undefined' && global.FishEffectsRegistry);
  if (!reg) return;

  function hexToRgb01(hex) {
    let c = String(hex || '#000000').replace('#', '').trim();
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
    'uniform int u_mode;',       // 0: cmyk, 1: duotone, 2: color_dots, 3: rgb
    'uniform int u_dotShape;',   // 0: circle, 1: diamond, 2: square, 3: line, 4: cross, 5: ring
    'uniform float u_dotSize;',
    'uniform float u_angle;',
    'uniform float u_dotScale;',
    'uniform float u_softness;',
    'uniform float u_contrast;',
    'uniform int u_invert;',
    'uniform vec3 u_inkColor;',
    'uniform vec3 u_paperColor;',
    'uniform int u_transparentBg;',
    'uniform float u_mix;',
    '',
    'mat2 rot2(float a) {',
    '  float c = cos(a);',
    '  float s = sin(a);',
    '  return mat2(c, -s, s, c);',
    '}',
    '',
    'vec3 applyContrast(vec3 c, float ctr) {',
    '  float f = (1.0 + ctr) / max(0.05, 1.0 - ctr * 0.92);',
    '  return clamp((c - 0.5) * f + 0.5, 0.0, 1.0);',
    '}',
    '',
    'float shapeMetric(vec2 p, int shape) {',
    '  vec2 ap = abs(p);',
    '  if (shape == 0) return length(p);',
    '  if (shape == 1) return (ap.x + ap.y) * 0.72;',
    '  if (shape == 2) return max(ap.x, ap.y);',
    '  if (shape == 3) return ap.y * 1.05;',
    '  if (shape == 4) return min(max(ap.x, ap.y * 0.32), max(ap.y, ap.x * 0.32)) * 1.15;',
    '  return length(p);',
    '}',
    '',
    'float evalScreen(vec2 px, float angleRad, float cellSize, float tone, float scale, float aaWidth, int shape) {',
    '  mat2 R = rot2(angleRad);',
    '  vec2 rp = R * px;',
    '  vec2 local = fract(rp / cellSize) - 0.5;',
    '  float radius = sqrt(clamp(tone, 0.0, 1.0)) * 0.54 * scale;',
    '  if (shape == 5) {',
    '    float d = abs(length(local) - radius * 0.78);',
    '    float halfThick = max(0.03, radius * 0.24);',
    '    return 1.0 - smoothstep(halfThick - aaWidth, halfThick + aaWidth, d);',
    '  }',
    '  float dist = shapeMetric(local, shape);',
    '  return 1.0 - smoothstep(radius - aaWidth, radius + aaWidth, dist);',
    '}',
    '',
    'vec4 samplePlate(vec2 px, float angleRad, float cellSize, vec2 res) {',
    '  mat2 R = rot2(angleRad);',
    '  mat2 invR = rot2(-angleRad);',
    '  vec2 cellIdx = floor((R * px) / cellSize);',
    '  vec2 cellCenterPx = invR * ((cellIdx + 0.5) * cellSize);',
    '  vec2 uv = clamp(cellCenterPx / res, 0.0005, 0.9995);',
    '  return texture2D(u_image, uv);',
    '}',
    '',
    'void main(void) {',
    '  vec4 orig = texture2D(u_image, v_uv);',
    '  if (orig.a <= 0.002 && u_transparentBg == 1) {',
    '    gl_FragColor = vec4(0.0);',
    '    return;',
    '  }',
    '  float cellSize = max(2.0, u_dotSize);',
    '  float aaWidth = max(0.015, (1.2 / cellSize) + u_softness * 0.35);',
    '  vec2 px = v_uv * u_resolution;',
    '',
    '  vec3 outRgb = u_paperColor;',
    '  float outAlpha = orig.a;',
    '',
    '  if (u_mode == 0) {',
    '    // Authentic 4-angle CMYK Print Halftone',
    '    float aC = u_angle + 0.26179939;', // +15 deg
    '    float aM = u_angle + 1.30899694;', // +75 deg
    '    float aY = u_angle;',              // +0 deg
    '    float aK = u_angle + 0.78539816;', // +45 deg
    '',
    '    vec4 sC = samplePlate(px, aC, cellSize, u_resolution);',
    '    vec4 sM = samplePlate(px, aM, cellSize, u_resolution);',
    '    vec4 sY = samplePlate(px, aY, cellSize, u_resolution);',
    '    vec4 sK = samplePlate(px, aK, cellSize, u_resolution);',
    '',
    '    vec3 rgbC = applyContrast(sC.a > 0.001 ? clamp(sC.rgb / sC.a, 0.0, 1.0) : vec3(1.0), u_contrast);',
    '    vec3 rgbM = applyContrast(sM.a > 0.001 ? clamp(sM.rgb / sM.a, 0.0, 1.0) : vec3(1.0), u_contrast);',
    '    vec3 rgbY = applyContrast(sY.a > 0.001 ? clamp(sY.rgb / sY.a, 0.0, 1.0) : vec3(1.0), u_contrast);',
    '    vec3 rgbK = applyContrast(sK.a > 0.001 ? clamp(sK.rgb / sK.a, 0.0, 1.0) : vec3(1.0), u_contrast);',
    '',
    '    if (u_invert == 1) {',
    '      rgbC = 1.0 - rgbC; rgbM = 1.0 - rgbM; rgbY = 1.0 - rgbY; rgbK = 1.0 - rgbK;',
    '    }',
    '',
    '    float kVal = (1.0 - max(rgbK.r, max(rgbK.g, rgbK.b))) * sK.a;',
    '    float kC = 1.0 - max(rgbC.r, max(rgbC.g, rgbC.b));',
    '    float kM = 1.0 - max(rgbM.r, max(rgbM.g, rgbM.b));',
    '    float kY = 1.0 - max(rgbY.r, max(rgbY.g, rgbY.b));',
    '    float cVal = ((1.0 - rgbC.r - kC * 0.75) / max(0.05, 1.0 - kC * 0.75)) * sC.a;',
    '    float mVal = ((1.0 - rgbM.g - kM * 0.75) / max(0.05, 1.0 - kM * 0.75)) * sM.a;',
    '    float yVal = ((1.0 - rgbY.b - kY * 0.75) / max(0.05, 1.0 - kY * 0.75)) * sY.a;',
    '',
    '    float dotC = evalScreen(px, aC, cellSize, cVal, u_dotScale, aaWidth, u_dotShape);',
    '    float dotM = evalScreen(px, aM, cellSize, mVal, u_dotScale, aaWidth, u_dotShape);',
    '    float dotY = evalScreen(px, aY, cellSize, yVal, u_dotScale, aaWidth, u_dotShape);',
    '    float dotK = evalScreen(px, aK, cellSize, kVal * 0.92, u_dotScale, aaWidth, u_dotShape);',
    '',
    '    vec3 inkSub = vec3(1.0 - dotC * 0.90, 1.0 - dotM * 0.90, 1.0 - dotY * 0.90) * (1.0 - dotK * 0.92);',
    '    if (u_transparentBg == 1) {',
    '      float cov = clamp(max(max(dotC, dotM), max(dotY, dotK)), 0.0, 1.0);',
    '      outRgb = clamp(inkSub, 0.0, 1.0);',
    '      outAlpha = cov * orig.a;',
    '    } else {',
    '      outRgb = clamp(u_paperColor * inkSub, 0.0, 1.0);',
    '      outAlpha = orig.a;',
    '    }',
    '  } else if (u_mode == 1) {',
    '    // Duotone Ink / Paper Comic Screen',
    '    vec4 s = samplePlate(px, u_angle, cellSize, u_resolution);',
    '    vec3 rgb = applyContrast(s.a > 0.001 ? clamp(s.rgb / s.a, 0.0, 1.0) : vec3(1.0), u_contrast);',
    '    float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));',
    '    float tone = (u_invert == 1) ? lum : (1.0 - lum);',
    '    float cov = evalScreen(px, u_angle, cellSize, tone * s.a, u_dotScale, aaWidth, u_dotShape);',
    '    if (u_transparentBg == 1) {',
    '      outRgb = u_inkColor;',
    '      outAlpha = cov * s.a;',
    '    } else {',
    '      outRgb = mix(u_paperColor, u_inkColor, cov);',
    '      outAlpha = orig.a;',
    '    }',
    '  } else if (u_mode == 2) {',
    '    // Color Dots (source color inside luminance-sized halftone dots)',
    '    vec4 s = samplePlate(px, u_angle, cellSize, u_resolution);',
    '    vec3 rgb = applyContrast(s.a > 0.001 ? clamp(s.rgb / s.a, 0.0, 1.0) : vec3(0.0), u_contrast);',
    '    float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));',
    '    float tone = (u_invert == 1) ? (1.0 - lum) : lum;',
    '    float cov = evalScreen(px, u_angle, cellSize, max(0.08, tone) * s.a, u_dotScale, aaWidth, u_dotShape);',
    '    if (u_transparentBg == 1) {',
    '      outRgb = rgb;',
    '      outAlpha = cov * s.a;',
    '    } else {',
    '      outRgb = mix(u_paperColor, rgb, cov);',
    '      outAlpha = orig.a;',
    '    }',
    '  } else {',
    '    // RGB Additive Subpixel Screen',
    '    float aR = u_angle + 0.26179939;',
    '    float aG = u_angle + 1.30899694;',
    '    float aB = u_angle + 0.78539816;',
    '    vec4 sR = samplePlate(px, aR, cellSize, u_resolution);',
    '    vec4 sG = samplePlate(px, aG, cellSize, u_resolution);',
    '    vec4 sB = samplePlate(px, aB, cellSize, u_resolution);',
    '    vec3 cR = applyContrast(sR.a > 0.001 ? clamp(sR.rgb / sR.a, 0.0, 1.0) : vec3(0.0), u_contrast);',
    '    vec3 cG = applyContrast(sG.a > 0.001 ? clamp(sG.rgb / sG.a, 0.0, 1.0) : vec3(0.0), u_contrast);',
    '    vec3 cB = applyContrast(sB.a > 0.001 ? clamp(sB.rgb / sB.a, 0.0, 1.0) : vec3(0.0), u_contrast);',
    '    if (u_invert == 1) { cR = 1.0 - cR; cG = 1.0 - cG; cB = 1.0 - cB; }',
    '    float dR = evalScreen(px, aR, cellSize, cR.r * sR.a, u_dotScale, aaWidth, u_dotShape);',
    '    float dG = evalScreen(px, aG, cellSize, cG.g * sG.a, u_dotScale, aaWidth, u_dotShape);',
    '    float dB = evalScreen(px, aB, cellSize, cB.b * sB.a, u_dotScale, aaWidth, u_dotShape);',
    '    vec3 addRgb = vec3(dR, dG, dB);',
    '    if (u_transparentBg == 1) {',
    '      float cov = max(dR, max(dG, dB));',
    '      outRgb = cov > 0.001 ? (addRgb / cov) : vec3(0.0);',
    '      outAlpha = cov * orig.a;',
    '    } else {',
    '      outRgb = clamp(u_paperColor * 0.12 + addRgb, 0.0, 1.0);',
    '      outAlpha = orig.a;',
    '    }',
    '  }',
    '',
    '  vec4 fxCol = vec4(clamp(outRgb, 0.0, 1.0) * outAlpha, outAlpha);',
    '  gl_FragColor = mix(orig, fxCol, u_mix);',
    '}'
  ].join('\n');

  function parseParams(fx, unitScale) {
    const mode = String((fx && fx.mode) || 'cmyk').toLowerCase();
    const dotShape = String((fx && fx.dotShape) || 'circle').toLowerCase();
    const rawDotSize = Math.max(3, Math.min(80, Number(fx && fx.dotSize !== undefined ? fx.dotSize : 10) || 10));
    const effDotSize = Math.max(2, rawDotSize * (unitScale > 0 ? unitScale : 1));
    const angleDeg = Number(fx && fx.angle !== undefined ? fx.angle : 45) || 0;
    const angleRad = (angleDeg * Math.PI) / 180;
    const dotScale = Math.max(0.2, Math.min(2.0, (Number(fx && fx.dotScale !== undefined ? fx.dotScale : 105) || 105) / 100));
    const softness = Math.max(0, Math.min(100, Number(fx && fx.softness !== undefined ? fx.softness : 12))) / 100;
    const contrast = Math.max(-100, Math.min(100, Number(fx && fx.contrast !== undefined ? fx.contrast : 10))) / 100;
    const invert = !!(fx && (fx.invert === 1 || fx.invert === true || fx.invert === '1'));
    const transparentBg = !!(fx && (fx.transparentBg === 1 || fx.transparentBg === true || fx.transparentBg === '1'));
    const inkRgb = hexToRgb01((fx && fx.inkColor) || '#111318');
    const paperRgb = hexToRgb01((fx && fx.paperColor) || '#f7f4eb');
    const mix = Math.max(0, Math.min(100, Number(fx && fx.mix !== undefined ? fx.mix : 100))) / 100;

    let modeInt = 0;
    if (mode === 'duotone') modeInt = 1;
    else if (mode === 'color_dots') modeInt = 2;
    else if (mode === 'rgb') modeInt = 3;

    let shapeInt = 0;
    if (dotShape === 'diamond') shapeInt = 1;
    else if (dotShape === 'square') shapeInt = 2;
    else if (dotShape === 'line') shapeInt = 3;
    else if (dotShape === 'cross') shapeInt = 4;
    else if (dotShape === 'ring') shapeInt = 5;

    return {
      modeInt, shapeInt, effDotSize, angleRad, dotScale, softness,
      contrast, invert, transparentBg, inkRgb, paperRgb, mix
    };
  }

  function initHalftoneGL() {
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
          console.error('[Halftone GL] Shader error:', gl.getShaderInfoLog(s));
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
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        _glFailed = true;
        return false;
      }

      _glProg = prog;
      _glUniforms = {
        image: gl.getUniformLocation(prog, 'u_image'),
        resolution: gl.getUniformLocation(prog, 'u_resolution'),
        mode: gl.getUniformLocation(prog, 'u_mode'),
        dotShape: gl.getUniformLocation(prog, 'u_dotShape'),
        dotSize: gl.getUniformLocation(prog, 'u_dotSize'),
        angle: gl.getUniformLocation(prog, 'u_angle'),
        dotScale: gl.getUniformLocation(prog, 'u_dotScale'),
        softness: gl.getUniformLocation(prog, 'u_softness'),
        contrast: gl.getUniformLocation(prog, 'u_contrast'),
        invert: gl.getUniformLocation(prog, 'u_invert'),
        inkColor: gl.getUniformLocation(prog, 'u_inkColor'),
        paperColor: gl.getUniformLocation(prog, 'u_paperColor'),
        transparentBg: gl.getUniformLocation(prog, 'u_transparentBg'),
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
    id: 'halftone',
    name: 'Halftone',
    category: 'lightning',
    icon: 'assets/FXPH.svg',
    keywords: ['halftone', 'cmyk', 'dots', 'ben-day', 'comic', 'print', 'newspaper', 'pop art', 'manga', 'screen'],
    description: 'GPU halftone screen with authentic 4-angle CMYK print plates, duotone comic dots, color dots, RGB subpixel, and 6 dot shapes',
    params: [
      {
        id: 'mode',
        label: 'Color Mode',
        type: 'select',
        default: 'cmyk',
        options: [
          { value: 'cmyk', label: 'CMYK Print' },
          { value: 'duotone', label: 'Duotone Ink' },
          { value: 'color_dots', label: 'Color Dots' },
          { value: 'rgb', label: 'RGB Subpixel' }
        ]
      },
      {
        id: 'dotShape',
        label: 'Dot Shape',
        type: 'select',
        default: 'circle',
        options: [
          { value: 'circle', label: 'Circle' },
          { value: 'diamond', label: 'Diamond' },
          { value: 'square', label: 'Square' },
          { value: 'line', label: 'Line Screen' },
          { value: 'cross', label: 'Cross' },
          { value: 'ring', label: 'Ring' }
        ]
      },
      { id: 'dotSize', label: 'Dot Size', type: 'number', min: 3, max: 80, default: 10, unit: 'px' },
      { id: 'angle', label: 'Screen Angle', type: 'angle', default: 45, unit: '°' },
      { id: 'dotScale', label: 'Dot Gain', type: 'number', min: 20, max: 200, default: 105, unit: '%' },
      { id: 'softness', label: 'Edge Softness', type: 'number', min: 0, max: 100, default: 12, unit: '%' },
      { id: 'contrast', label: 'Contrast', type: 'number', min: -100, max: 100, default: 10, unit: '%' },
      { id: 'invert', label: 'Invert Tone', type: 'switch', default: 0 },
      { id: 'inkColor', label: 'Ink Color', type: 'color', default: '#111318', visibleIf: { param: 'mode', value: 'duotone' } },
      { id: 'paperColor', label: 'Paper Color', type: 'color', default: '#f7f4eb', visibleIf: { param: 'transparentBg', value: 0 } },
      { id: 'transparentBg', label: 'Transparent BG', type: 'switch', default: 0 },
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
        gl.uniform1i(U('u_mode'), P.modeInt);
        gl.uniform1i(U('u_dotShape'), P.shapeInt);
        gl.uniform1f(U('u_dotSize'), P.effDotSize);
        gl.uniform1f(U('u_angle'), P.angleRad);
        gl.uniform1f(U('u_dotScale'), P.dotScale);
        gl.uniform1f(U('u_softness'), P.softness);
        gl.uniform1f(U('u_contrast'), P.contrast);
        gl.uniform1i(U('u_invert'), P.invert ? 1 : 0);
        gl.uniform3f(U('u_inkColor'), P.inkRgb[0], P.inkRgb[1], P.inkRgb[2]);
        gl.uniform3f(U('u_paperColor'), P.paperRgb[0], P.paperRgb[1], P.paperRgb[2]);
        gl.uniform1i(U('u_transparentBg'), P.transparentBg ? 1 : 0);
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

      if (!_glFailed && initHalftoneGL()) {
        try {
          const gl = _gl;
          const rw = Math.max(1, Math.round(w));
          const rh = Math.max(1, Math.round(h));
          const FX = (typeof window !== 'undefined') ? window.FishEffects : null;
          const hasFxCache = !!(FX && typeof FX.fxOutputKey === 'function');
          const outKey = hasFxCache
            ? FX.fxOutputKey(el, rw, rh, ['ht', P.modeInt, P.shapeInt, P.effDotSize.toFixed(2), P.angleRad.toFixed(3), P.dotScale.toFixed(2), P.softness.toFixed(2), P.contrast.toFixed(2), P.invert ? 1 : 0, P.transparentBg ? 1 : 0, P.inkRgb.join('.'), P.paperRgb.join('.'), P.mix.toFixed(2)].join(','))
            : null;
          if (outKey && FX.fxOutputDraw('halftone', outKey, ctx, x, y, w, h)) return;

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
            gl.uniform1i(u.mode, P.modeInt);
            gl.uniform1i(u.dotShape, P.shapeInt);
            gl.uniform1f(u.dotSize, P.effDotSize);
            gl.uniform1f(u.angle, P.angleRad);
            gl.uniform1f(u.dotScale, P.dotScale);
            gl.uniform1f(u.softness, P.softness);
            gl.uniform1f(u.contrast, P.contrast);
            gl.uniform1i(u.invert, P.invert ? 1 : 0);
            gl.uniform3f(u.inkColor, P.inkRgb[0], P.inkRgb[1], P.inkRgb[2]);
            gl.uniform3f(u.paperColor, P.paperRgb[0], P.paperRgb[1], P.paperRgb[2]);
            gl.uniform1i(u.transparentBg, P.transparentBg ? 1 : 0);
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
            if (outKey) FX.fxOutputStore('halftone', outKey, _glCanvas, 0, oy, rw, rh);
            return;
          }
        } catch (_) {}
      }

      // Lightweight Canvas 2D fallback
      try {
        ctx.drawImage(el, x, y, w, h);
      } catch (_) {}
    }
  });
})(typeof window !== 'undefined' ? window : this);
