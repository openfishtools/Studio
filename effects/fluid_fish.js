/**
 * OpenFishTools Studio - Fluid Fish Effect (Pure JavaScript + WebGL)
 *
 * High-performance fluid motion effect with a 28x28 mesh grid deformation
 * solver (iOS Curvature Morph & macOS Genie Funnel), hardware-accelerated WebGL
 * rendering, and sub-pixel corner radius matching.
 */
(function (global) {
  'use strict';
  const reg = global.FishEffectsRegistry || (global.FishEffects && global.FishEffects.registry);
  if (!reg) return;

  const NX = 28;
  const NY = 28;
  const TOTAL_VERTS = (NX + 1) * (NY + 1); // 841
  const POS_FLOATS = TOTAL_VERTS * 2;      // 1682

  // Pre-allocated scratch buffers (zero per-frame GC allocation)
  const posArray = new Float32Array(POS_FLOATS);
  const meshMetrics = { mixVal: 0, shadowVal: 0 };
  const scratchQuadW = { x: 0, y: 0 };
  const scratchQuadI = { x: 0, y: 0 };
  const scratchQuadL = { x: 0, y: 0 };
  const scratchQuadR = { x: 0, y: 0 };

  let glCanvas = null;
  let gl = null;
  let glGen = -1;
  let prog = null;
  let uLocs = {};
  let posBuf = null;
  let uvBuf = null;
  let idxBuf = null;
  let lineIdxBuf = null;
  let numTriIndices = 0;
  let numLineIndices = 0;
  let texFirst = null;
  let texDest = null;
  let glFailed = false;

  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(t) { return t * t * (3.0 - 2.0 * t); }
  function smootherstep(t) { return t * t * t * (t * (t * 6.0 - 15.0) + 10.0); }

  function writeQuadPoint(u, v, corners, cx, cy, w, h, rotDeg, out) {
    if (corners && corners.length >= 4) {
      const c0 = corners[0], c1 = corners[1], c2 = corners[2], c3 = corners[3];
      const topX = lerp(c0.x, c1.x, u);
      const topY = lerp(c0.y, c1.y, u);
      const botX = lerp(c3.x, c2.x, u);
      const botY = lerp(c3.y, c2.y, u);
      out.x = lerp(topX, botX, v);
      out.y = lerp(topY, botY, v);
      return;
    }
    const rx = (u - 0.5) * w;
    const ry = (v - 0.5) * h;
    if (rotDeg === 0) {
      out.x = cx + rx;
      out.y = cy + ry;
    } else {
      const rad = rotDeg * Math.PI / 180.0;
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      out.x = cx + (rx * c - ry * s);
      out.y = cy + (rx * s + ry * c);
    }
  }

  /**
   * Compute 28x28 deformation mesh into pre-allocated `posArray` and `meshMetrics`.
   * @param {number} mode - 0 = morph (iOS curvature), 1 = genie (macOS suction funnel)
   */
  function computeMesh(
    mode, rawP, compW,
    fCorners, fX, fY, fW, fH, fRot,
    dCorners, dX, dY, dW, dH, dRot,
    isWarp, isDip, isDrift, isGenie, isShadow
  ) {
    const pClamped = clamp(rawP, 0.0, 1.0);
    const hasFCorners = !!(fCorners && fCorners.length >= 4);
    const hasDCorners = !!(dCorners && dCorners.length >= 4);

    if (mode === 1) {
      // Genie Algorithm (macOS Suction Funnel Physics)
      const tGenie = 1.0 - pClamped;
      const sLag = 0.38; // Bottleneck lag factor
      const dockBelow = fY >= dY;

      if (isGenie) {
        for (let j = 0; j <= NY; j++) {
          const v = j / NY;
          const vNorm = dockBelow ? v : 1.0 - v;
          const a = clamp((tGenie - (1.0 - vNorm) * sLag) / (1.0 - sLag), 0.0, 1.0);

          writeQuadPoint(0.5, v, dCorners, dX, dY, dW, dH, dRot, scratchQuadW);
          writeQuadPoint(0.5, v, fCorners, fX, fY, fW, fH, fRot, scratchQuadI);

          writeQuadPoint(0.0, v, dCorners, dX, dY, dW, dH, dRot, scratchQuadL);
          writeQuadPoint(1.0, v, dCorners, dX, dY, dW, dH, dRot, scratchQuadR);
          const wHalfX = (scratchQuadR.x - scratchQuadL.x) * 0.5;
          const wHalfY = (scratchQuadR.y - scratchQuadL.y) * 0.5;

          writeQuadPoint(0.0, v, fCorners, fX, fY, fW, fH, fRot, scratchQuadL);
          writeQuadPoint(1.0, v, fCorners, fX, fY, fW, fH, fRot, scratchQuadR);
          const iHalfX = (scratchQuadR.x - scratchQuadL.x) * 0.5;
          const iHalfY = (scratchQuadR.y - scratchQuadL.y) * 0.5;

          const aSq = a * a;
          const curCenterX = lerp(scratchQuadW.x, scratchQuadI.x, aSq);
          const curCenterY = lerp(scratchQuadW.y, scratchQuadI.y, aSq);

          const pinch = smooth(a);
          const curHalfX = lerp(wHalfX, iHalfX, pinch);
          const curHalfY = lerp(wHalfY, iHalfY, pinch);

          for (let i = 0; i <= NX; i++) {
            const u = i / NX;
            const off = (u - 0.5) * 2.0;
            const k = (j * (NX + 1) + i) * 2;
            posArray[k] = curCenterX + off * curHalfX;
            posArray[k + 1] = curCenterY + off * curHalfY;
          }
        }
      } else {
        for (let j = 0; j <= NY; j++) {
          const v = j / NY;
          for (let i = 0; i <= NX; i++) {
            const u = i / NX;
            writeQuadPoint(u, v, dCorners, dX, dY, dW, dH, dRot, scratchQuadW);
            writeQuadPoint(u, v, fCorners, fX, fY, fW, fH, fRot, scratchQuadI);
            const k = (j * (NX + 1) + i) * 2;
            posArray[k] = lerp(scratchQuadI.x, scratchQuadW.x, pClamped);
            posArray[k + 1] = lerp(scratchQuadI.y, scratchQuadW.y, pClamped);
          }
        }
      }

      meshMetrics.mixVal = clamp((pClamped - 0.1) / 0.45, 0.0, 1.0);
      meshMetrics.shadowVal = isShadow ? Math.sin(Math.PI * pClamped) * 0.8 : 0.0;
      return;
    }

    // Morph Algorithm (iOS Curvature Deformation)
    const warpActive = !!isWarp;
    const dipActive = !!isDip;
    const driftActive = !!isDrift;

    const q = 1.0 - pClamped;
    const arcFactor = warpActive ? Math.sin(Math.PI * clamp(q, 0.0, 1.0)) : 0.0;

    const dx = dX - fX;
    const dy = dY - fY;
    const dist = Math.max(1.0, Math.sqrt(dx * dx + dy * dy));
    const dirNx = warpActive ? dx / dist : 0.0;
    const dirNy = warpActive ? dy / dist : -1.0;

    const tiltAngle = (warpActive && driftActive)
      ? clamp(dx / (compW * 0.4), -1.0, 1.0) * 0.14 * arcFactor
      : 0.0;

    const qA = q <= 0.001 ? 0.0 : Math.pow(q, 0.74);
    const qB = q <= 0.001 ? 0.0 : Math.pow(q, 1.36);
    const aspectK = dH / Math.max(1.0, dW);

    const overSq = (dipActive && q > 0.5)
      ? Math.sin((q - 0.5) / 0.5 * Math.PI) * 0.085
      : 0.0;

    const cosTilt = tiltAngle !== 0.0 ? Math.cos(tiltAngle) : 1.0;
    const sinTilt = tiltAngle !== 0.0 ? Math.sin(tiltAngle) : 0.0;

    const dRad = dRot * Math.PI / 180.0;
    const cosD = dRot !== 0.0 ? Math.cos(dRad) : 1.0;
    const sinD = dRot !== 0.0 ? Math.sin(dRad) : 0.0;

    for (let j = 0; j <= NY; j++) {
      const v = j / NY;
      const vTerm = (v - 0.5) * dirNy * aspectK;
      const base = warpActive ? lerp(qA, qB, Math.pow(v, 1.15)) : q;

      for (let i = 0; i <= NX; i++) {
        const u = i / NX;
        const k = (j * (NX + 1) + i) * 2;

        let ph = base;
        if (warpActive) {
          const proj = (u - 0.5) * dirNx + vTerm;
          ph = clamp(base - proj * 0.35 * arcFactor, 0.0, 1.0);
          ph = smootherstep(ph);
        }

        // 1. Base icon point
        let baseIconX, baseIconY;
        if (hasFCorners) {
          const c0 = fCorners[0], c1 = fCorners[1], c2 = fCorners[2], c3 = fCorners[3];
          const topX = lerp(c0.x, c1.x, u);
          const topY = lerp(c0.y, c1.y, u);
          const botX = lerp(c3.x, c2.x, u);
          const botY = lerp(c3.y, c2.y, u);
          baseIconX = lerp(topX, botX, v);
          baseIconY = lerp(topY, botY, v);
        } else {
          baseIconX = fX + (u - 0.5) * fW;
          baseIconY = fY + (v - 0.5) * fH;
        }

        const localIconX = (baseIconX - fX) * (1.0 + overSq);
        const localIconY = (baseIconY - fY) * (1.0 - overSq);

        let finalLocalX, finalLocalY;
        if (tiltAngle !== 0.0) {
          finalLocalX = localIconX * cosTilt - localIconY * sinTilt;
          finalLocalY = localIconX * sinTilt + localIconY * cosTilt;
        } else {
          finalLocalX = localIconX;
          finalLocalY = localIconY;
        }

        const targetIconX = fX + finalLocalX;
        const targetIconY = fY + finalLocalY;

        // 2. Base destination point
        let targetDestX, targetDestY;
        if (hasDCorners) {
          const c0 = dCorners[0], c1 = dCorners[1], c2 = dCorners[2], c3 = dCorners[3];
          const topX = lerp(c0.x, c1.x, u);
          const topY = lerp(c0.y, c1.y, u);
          const botX = lerp(c3.x, c2.x, u);
          const botY = lerp(c3.y, c2.y, u);
          targetDestX = lerp(topX, botX, v);
          targetDestY = lerp(topY, botY, v);
        } else {
          const lDestX = (u - 0.5) * dW;
          const lDestY = (v - 0.5) * dH;
          if (dRot !== 0.0) {
            targetDestX = dX + (lDestX * cosD - lDestY * sinD);
            targetDestY = dY + (lDestX * sinD + lDestY * cosD);
          } else {
            targetDestX = dX + lDestX;
            targetDestY = dY + lDestY;
          }
        }

        posArray[k] = lerp(targetDestX, targetIconX, ph);
        posArray[k + 1] = lerp(targetDestY, targetIconY, ph);
      }
    }

    meshMetrics.mixVal = clamp((pClamped - 0.15) / 0.55, 0.0, 1.0);
    meshMetrics.shadowVal = warpActive ? Math.sin(Math.PI * pClamped) * 0.8 : 0.0;
  }

  function initWebGL() {
    if (glFailed || typeof document === 'undefined') return false;
    const shared = (global && global.FishEffects && typeof global.FishEffects.getSharedGL === 'function')
      ? global.FishEffects.getSharedGL({ flipY: false, premultiplyUnpack: true })
      : null;

    if (shared) {
      if (gl === shared.gl && glGen === shared.gen && prog) return true;
      glCanvas = shared.canvas;
      gl = shared.gl;
      glGen = shared.gen;
      prog = null; texFirst = null; texDest = null; posBuf = null; uvBuf = null; idxBuf = null; lineIdxBuf = null;
    } else {
      if (gl && gl.isContextLost && gl.isContextLost()) {
        gl = null; prog = null; glFailed = false;
        texFirst = null; texDest = null; posBuf = null; uvBuf = null; idxBuf = null; lineIdxBuf = null;
      }
      if (gl && prog) return true;
    }

    try {
      if (!shared) {
        glCanvas = document.createElement('canvas');
        const opts = { alpha: true, premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: false };
        gl = glCanvas.getContext('webgl2', opts) || glCanvas.getContext('webgl', opts);
        if (!gl) {
          glFailed = true;
          setTimeout(() => { glFailed = false; }, 1000);
          return false;
        }
      }

      const vs = [
        'attribute vec2 a_p;',
        'attribute vec2 a_uv;',
        'uniform vec2 u_res;',
        'varying vec2 v_uv;',
        'void main(){',
        '  v_uv = a_uv;',
        '  vec2 c = a_p / u_res * 2.0 - 1.0;',
        '  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);',
        '}'
      ].join('\n');

      const fs = [
        'precision mediump float;',
        'varying vec2 v_uv;',
        'uniform sampler2D u_first;',
        'uniform sampler2D u_dest;',
        'uniform vec2 u_size;',
        'uniform float u_rad;',
        'uniform float u_opacity;',
        'uniform float u_mix;',
        'uniform float u_shadow;',
        'uniform float u_wireframe;',
        'float sdRoundedBox(vec2 p, vec2 b, float r){',
        '  if (r <= 0.1) {',
        '    vec2 d = abs(p) - b;',
        '    return min(max(d.x, d.y), 0.0) + length(max(d, 0.0));',
        '  }',
        '  vec2 q = abs(p) - b + r;',
        '  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;',
        '}',
        'void main(){',
        '  if (u_wireframe > 0.5) {',
        '    gl_FragColor = vec4(0.25, 0.8, 1.0, 0.95);',
        '    return;',
        '  }',
        '  vec4 cFirst = texture2D(u_first, v_uv);',
        '  vec4 cDest = texture2D(u_dest, v_uv);',
        '  vec4 c = mix(cFirst, cDest, clamp(u_mix, 0.0, 1.0));',
        '  vec2 lp = (v_uv - 0.5) * u_size;',
        '  vec2 b = u_size * 0.5;',
        '  float d = sdRoundedBox(lp, b, max(0.0, u_rad));',
        '  float boxA = 1.0 - smoothstep(-0.8, 0.8, d);',
        '  float cardA = boxA * c.a * clamp(u_opacity, 0.0, 1.0);',
        '  float shDist = sdRoundedBox(lp - vec2(0.0, 8.0 * u_shadow), b + vec2(3.5 * u_shadow), max(0.0, u_rad + 5.0 * u_shadow));',
        '  float shA = (1.0 - smoothstep(-2.0, 16.0 * max(0.2, u_shadow), shDist)) * 0.32 * u_shadow * c.a * clamp(u_opacity, 0.0, 1.0);',
        '  float finalA = clamp(cardA + shA * (1.0 - cardA), 0.0, 1.0);',
        '  vec3 rgb = c.rgb * cardA;',
        '  gl_FragColor = vec4(rgb, finalA);',
        '}'
      ].join('\n');

      const sh = (t, src) => {
        const s = gl.createShader(t);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) return null;
        return s;
      };
      const vShader = sh(gl.VERTEX_SHADER, vs);
      const fShader = sh(gl.FRAGMENT_SHADER, fs);
      if (!vShader || !fShader) { glFailed = true; return false; }

      prog = gl.createProgram();
      gl.attachShader(prog, vShader);
      gl.attachShader(prog, fShader);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { glFailed = true; return false; }

      gl.useProgram(prog);
      ['u_res', 'u_size', 'u_rad', 'u_opacity', 'u_mix', 'u_shadow', 'u_wireframe', 'u_first', 'u_dest'].forEach(n => {
        uLocs[n] = gl.getUniformLocation(prog, n);
      });
      uLocs.a_p = gl.getAttribLocation(prog, 'a_p');
      uLocs.a_uv = gl.getAttribLocation(prog, 'a_uv');

      // UV coordinates
      const uvs = new Float32Array((NX + 1) * (NY + 1) * 2);
      for (let j = 0; j <= NY; j++) {
        for (let i = 0; i <= NX; i++) {
          const k = (j * (NX + 1) + i) * 2;
          uvs[k] = i / NX;
          uvs[k + 1] = j / NY;
        }
      }
      uvBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);

      // Triangle indices
      const triIdx = [];
      for (let j = 0; j < NY; j++) {
        for (let i = 0; i < NX; i++) {
          const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1;
          triIdx.push(a, c, b, b, c, d);
        }
      }
      idxBuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(triIdx), gl.STATIC_DRAW);
      numTriIndices = triIdx.length;

      // Wireframe line indices
      const lineIdx = [];
      for (let j = 0; j <= NY; j++) {
        for (let i = 0; i < NX; i++) {
          const p1 = j * (NX + 1) + i;
          lineIdx.push(p1, p1 + 1);
        }
      }
      for (let i = 0; i <= NX; i++) {
        for (let j = 0; j < NY; j++) {
          const p1 = j * (NX + 1) + i;
          const p2 = (j + 1) * (NX + 1) + i;
          lineIdx.push(p1, p2);
        }
      }
      lineIdxBuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lineIdxBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(lineIdx), gl.STATIC_DRAW);
      numLineIndices = lineIdx.length;

      posBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, POS_FLOATS * 4, gl.DYNAMIC_DRAW);

      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);

      texFirst = gl.createTexture();
      texDest = gl.createTexture();
      return true;
    } catch (_) {
      glFailed = true;
      return false;
    }
  }

  function uploadTexture(texture, sourceEl) {
    if (!gl || !texture) return;
    if (!sourceEl) {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return;
    }
    const inSub = !!(typeof window !== 'undefined' && window.FishMotionBlurEngine && typeof window.FishMotionBlurEngine.isInSubSample === 'function' && window.FishMotionBlurEngine.isInSubSample());
    const isStaticImg = (typeof HTMLImageElement !== 'undefined' && sourceEl instanceof HTMLImageElement);

    if (isStaticImg) {
      if (!sourceEl.complete || sourceEl.naturalWidth === 0) {
        texture._cachedSource = null;
        texture._cachedSrc = null;
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
        if (!sourceEl._fluidFishLoadBound) {
          sourceEl._fluidFishLoadBound = true;
          sourceEl.addEventListener('load', () => {
            sourceEl._contentVersion = (sourceEl._contentVersion || 0) + 1;
            if (texture) {
              texture._cachedSource = null;
              texture._cachedSrc = null;
            }
            if (typeof window !== 'undefined' && typeof window.redrawComposition === 'function') {
              window.redrawComposition('fluidFishImageLoaded');
            }
          }, { once: true });
        }
        return;
      }
    }

    const sw = sourceEl.naturalWidth || sourceEl.videoWidth || sourceEl.width || 0;
    const sh = sourceEl.naturalHeight || sourceEl.videoHeight || sourceEl.height || 0;
    if (sw <= 0 || sh <= 0) {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
      return;
    }

    const contentVer = sourceEl._contentVersion || 0;
    const currentSrc = isStaticImg ? (sourceEl.src || '') : (sourceEl._currentSrc || '');

    if (texture._cachedSource === sourceEl && (inSub || isStaticImg) && texture._cachedVersion === contentVer && (!isStaticImg || texture._cachedSrc === currentSrc)) {
      return;
    }

    gl.bindTexture(gl.TEXTURE_2D, texture);
    try {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceEl);
      texture._cachedSource = sourceEl;
      texture._cachedSrc = currentSrc;
      texture._cachedVersion = contentVer;
    } catch (_) {
      texture._cachedSource = null;
      texture._cachedSrc = null;
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  const effectDef = {
    id: 'fluid-fish',
    name: 'Fluid Fish',
    category: 'warp',
    icon: 'assets/effects/thumbs/fluid-fish.webp',
    description: 'Fluid app open, close & window transitions with Morph (iOS curvature) and Genie (macOS suction) physics',
    isExpanding: true,
    motionParams: ['progress'],
    hasDynamicParams: true,
    prewarm: () => {
      try { initWebGL(); } catch (_) {}
    },
    params: [
      {
        id: 'mode',
        label: 'Mode',
        type: 'select',
        options: [
          { value: 'morph', label: 'Morph' },
          { value: 'genie', label: 'Genie' }
        ],
        default: 'morph',
        display: 'segmented'
      },
      { id: 'progress', label: 'Progress', type: 'number', min: 0, max: 100, default: 0, unit: '%' },
      { id: 'reverse', label: 'Reverse Direction', type: 'switch', default: 0 },
      { id: 'firstLayer', label: 'First Layer', type: 'layer', default: '' },
      { id: 'destLayer', label: 'Destination Layer', type: 'layer', default: '' },

      // Morph specific parameters
      { id: 'warp', label: 'Warp (Fluid Mesh)', type: 'switch', default: 1, visibleIf: { param: 'mode', value: 'morph' } },
      { id: 'dip', label: 'Dip (Landing Bounce)', type: 'switch', default: 1, visibleIf: { param: 'mode', value: 'morph' } },
      { id: 'drift', label: 'Drift', type: 'switch', default: 1, visibleIf: { param: 'mode', value: 'morph' } },

      // Genie specific parameters
      { id: 'macGenie', label: 'macOS Genie Warp', type: 'switch', default: 1, visibleIf: { param: 'mode', value: 'genie' } },
      { id: 'shadow', label: 'Progressive Shadow', type: 'switch', default: 1, visibleIf: { param: 'mode', value: 'genie' } },

      // Common parameter
      { id: 'wireframe', label: 'Wireframe Mesh', type: 'switch', default: 0 }
    ],

    render(ctx, el, layer, bounds, fx, currentSec) {
      if (!ctx) return;
      const targetCanvas = ctx.canvas;
      const compW = Math.max(1, targetCanvas ? targetCanvas.width : (bounds.w || 1920));
      const compH = Math.max(1, targetCanvas ? targetCanvas.height : (bounds.h || 1080));

      // Draw background composition if on an adjustment layer
      if (el && layer && layer.type === 'adjustment') {
        try {
          ctx.drawImage(el, 0, 0, compW, compH);
        } catch (_) {}
      }

      const firstLayerId = fx.firstLayer || '';
      const destLayerId = fx.destLayer || '';

      const getSnapshot = (window.FishEffects && typeof window.FishEffects.getLayerSnapshot === 'function')
        ? window.FishEffects.getLayerSnapshot.bind(window.FishEffects)
        : null;

      const firstSnap = (firstLayerId && getSnapshot) ? getSnapshot(firstLayerId, currentSec, bounds) : null;
      const destSnap = (destLayerId && getSnapshot) ? getSnapshot(destLayerId, currentSec, bounds) : null;

      if (!firstSnap && !destSnap) {
        if (el) {
          try {
            if (layer && layer.type === 'adjustment') {
              ctx.drawImage(el, 0, 0, compW, compH);
            } else {
              ctx.drawImage(el, bounds.x || 0, bounds.y || 0, bounds.w || compW, bounds.h || compH);
            }
          } catch (_) {}
        }
        return;
      }

      const modeStr = String(fx.mode || 'morph').toLowerCase();
      const modeCode = modeStr === 'genie' ? 1 : 0;

      let rawP = clamp((Number(fx.progress) || 0) / 100, 0, 1);
      const isReverse = (fx.reverse === 1 || fx.reverse === true || fx.reverse === '1');
      if (isReverse) rawP = 1.0 - rawP;

      const firstEl = (firstSnap && firstSnap.el) || el;
      const destEl = (destSnap && destSnap.el) || firstEl || el;

      const compCenterX = compW / 2;
      const compCenterY = compH / 2;

      const fX = firstSnap ? firstSnap.cx : compCenterX;
      const fY = firstSnap ? firstSnap.cy : (modeCode === 1 ? compH * 0.9 : compH * 0.85);
      const fW = Math.max(10, firstSnap ? firstSnap.width : (destSnap ? destSnap.width * 0.5 : 120));
      const fH = Math.max(10, firstSnap ? firstSnap.height : (destSnap ? destSnap.height * 0.5 : 120));
      const fRot = firstSnap ? (firstSnap.rotation || 0) : 0;
      const fCorners = firstSnap ? firstSnap.corners : null;

      const dX = destSnap ? destSnap.cx : compCenterX;
      const dY = destSnap ? destSnap.cy : compCenterY;
      const dW = Math.max(10, destSnap ? destSnap.width : (firstSnap ? firstSnap.width * 1.5 : compW * 0.8));
      const dH = Math.max(10, destSnap ? destSnap.height : (firstSnap ? firstSnap.height * 1.5 : compH * 0.8));
      const dRot = destSnap ? (destSnap.rotation || 0) : 0;
      const dCorners = destSnap ? destSnap.corners : null;

      const isWireframe = (fx.wireframe === 1 || fx.wireframe === true || fx.wireframe === '1');

      const parseOp = (op) => {
        if (op === undefined || op === null) return 1.0;
        const num = Number(op);
        if (isNaN(num)) return 1.0;
        return num > 1.0 ? Math.max(0, Math.min(1, num / 100)) : Math.max(0, Math.min(1, num));
      };
      const firstOp = (firstSnap && firstSnap.layer) ? parseOp(firstSnap.layer.opacity) : 1.0;
      const destOp = (destSnap && destSnap.layer) ? parseOp(destSnap.layer.opacity) : 1.0;
      const curOpacity = lerp(firstOp, destOp, rawP);

      const iconCornerRad = (firstSnap && typeof firstSnap.roundness === 'number') ? firstSnap.roundness : 0;
      const destCornerRad = (destSnap && typeof destSnap.roundness === 'number') ? destSnap.roundness : 0;
      const curRad = Math.max(0, lerp(iconCornerRad, destCornerRad, rawP));

      const isWarp = (fx.warp !== 0 && fx.warp !== false && fx.warp !== '0');
      const isDip = (fx.dip !== 0 && fx.dip !== false && fx.dip !== '0');
      const isDrift = (fx.drift !== 0 && fx.drift !== false && fx.drift !== '0');
      const isGenie = (fx.macGenie !== 0 && fx.macGenie !== false && fx.macGenie !== '0');
      const isShadow = (fx.shadow !== 0 && fx.shadow !== false && fx.shadow !== '0');

      // Pure JS 28x28 Mesh Solver
      computeMesh(
        modeCode, rawP, compW,
        fCorners, fX, fY, fW, fH, fRot,
        dCorners, dX, dY, dW, dH, dRot,
        isWarp, isDip, isDrift, isGenie, isShadow
      );

      const mixVal = meshMetrics.mixVal;
      const shadowVal = meshMetrics.shadowVal;

      // Hardware-accelerated WebGL Render Pass
      if (initWebGL()) {
        try {
          if (glCanvas.width !== compW || glCanvas.height !== compH) {
            glCanvas.width = compW;
            glCanvas.height = compH;
            gl.viewport(0, 0, compW, compH);
          }

          uploadTexture(texFirst, firstEl);
          uploadTexture(texDest, destEl);

          gl.useProgram(prog);
          gl.uniform2f(uLocs.u_res, compW, compH);

          gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, posArray);
          gl.enableVertexAttribArray(uLocs.a_p);
          gl.vertexAttribPointer(uLocs.a_p, 2, gl.FLOAT, false, 0, 0);

          gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
          gl.enableVertexAttribArray(uLocs.a_uv);
          gl.vertexAttribPointer(uLocs.a_uv, 2, gl.FLOAT, false, 0, 0);

          const curW = lerp(fW, dW, rawP);
          const curH = lerp(fH, dH, rawP);
          gl.uniform2f(uLocs.u_size, curW, curH);
          gl.uniform1f(uLocs.u_rad, curRad);
          gl.uniform1f(uLocs.u_opacity, curOpacity);
          gl.uniform1f(uLocs.u_mix, mixVal);
          gl.uniform1f(uLocs.u_shadow, shadowVal);
          gl.uniform1f(uLocs.u_wireframe, isWireframe ? 1.0 : 0.0);

          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, texFirst);
          gl.uniform1i(uLocs.u_first, 0);

          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, texDest);
          gl.uniform1i(uLocs.u_dest, 1);

          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);

          if (isWireframe) {
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, lineIdxBuf);
            gl.drawElements(gl.LINES, numLineIndices, gl.UNSIGNED_SHORT, 0);
          } else {
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
            gl.drawElements(gl.TRIANGLES, numTriIndices, gl.UNSIGNED_SHORT, 0);
          }

          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.drawImage(glCanvas, 0, 0);
          ctx.restore();
          return;
        } catch (glErr) {
          console.warn('[FluidFish] WebGL render error, falling back to 2D canvas:', glErr);
        }
      }

      // 2D Canvas Fallback
      try {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = curOpacity;
        const curX = lerp(fX, dX, rawP);
        const curY = lerp(fY, dY, rawP);
        const curW = Math.max(1, lerp(fW, dW, rawP));
        const curH = Math.max(1, lerp(fH, dH, rawP));
        const curRot = lerp(fRot, dRot, rawP);

        ctx.translate(curX, curY);
        if (curRot !== 0) ctx.rotate(curRot * Math.PI / 180);
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(-curW / 2, -curH / 2, curW, curH, curRad);
        } else {
          ctx.rect(-curW / 2, -curH / 2, curW, curH);
        }
        ctx.clip();

        if (firstEl && mixVal < 0.999) {
          const ew = firstEl.naturalWidth || firstEl.videoWidth || firstEl.width || 0;
          const eh = firstEl.naturalHeight || firstEl.videoHeight || firstEl.height || 0;
          if (ew > 0 && eh > 0) {
            ctx.save();
            ctx.globalAlpha = (1.0 - mixVal);
            ctx.drawImage(firstEl, -curW / 2, -curH / 2, curW, curH);
            ctx.restore();
          }
        }
        if (destEl && mixVal > 0.001) {
          const ew = destEl.naturalWidth || destEl.videoWidth || destEl.width || 0;
          const eh = destEl.naturalHeight || destEl.videoHeight || destEl.height || 0;
          if (ew > 0 && eh > 0) {
            ctx.save();
            ctx.globalAlpha = mixVal;
            ctx.drawImage(destEl, -curW / 2, -curH / 2, curW, curH);
            ctx.restore();
          }
        }
        ctx.restore();
      } catch (_) {}
    }
  };

  reg.register(effectDef);
})(typeof window !== 'undefined' ? window : this);
