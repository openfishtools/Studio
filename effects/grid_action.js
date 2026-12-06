(function(window) {
  'use strict';
  const reg = (window && window.FishEffectsRegistry) || (typeof global !== 'undefined' && global.FishEffectsRegistry);
  if (!reg) return;

  function hexToRgb01(hex) {
    let c = String(hex || '#ffffff').replace('#', '').trim();
    if (c.length === 3) c = c[0] + c[0] + c[1] + c[1] + c[2] + c[2];
    const num = parseInt(c, 16) || 0;
    return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
  }

  function getCurrentTime(layer, currentSec) {
    if (typeof currentSec === 'number' && !isNaN(currentSec)) return currentSec;
    if (layer && typeof layer._currentSec === 'number' && !isNaN(layer._currentSec)) return layer._currentSec;
    if (layer && typeof layer._timeInClip === 'number' && !isNaN(layer._timeInClip)) return layer._timeInClip;
    if (typeof window !== 'undefined') {
      if (typeof window._currentRenderSec === 'number' && !isNaN(window._currentRenderSec)) return window._currentRenderSec;
      if (typeof window.currentPlaybackSec === 'number' && !isNaN(window.currentPlaybackSec)) return window.currentPlaybackSec;
      if (typeof window.currentSec === 'number' && !isNaN(window.currentSec)) return window.currentSec;
      if (typeof window.getCurrentPlayheadTime === 'function') {
        const pt = window.getCurrentPlayheadTime();
        if (typeof pt === 'number' && !isNaN(pt)) return pt;
      }
      const pps = window.currentPixelsPerSecond || 80;
      const panX = window.timelinePanX !== undefined ? Math.min(0, window.timelinePanX) : 0;
      return Math.max(0, -panX) / pps;
    }
    return 0;
  }

  // 3D Camera resolution matching shatter.js & FishToolEngine
  let _camMemo = null;
  let _camMemoClearScheduled = false;

  function scheduleCamMemoClear() {
    if (_camMemoClearScheduled) return;
    _camMemoClearScheduled = true;
    Promise.resolve().then(() => {
      _camMemo = null;
      _camMemoClearScheduled = false;
    });
  }

  function resolveCameraState(curTime) {
    let compLayers = null;
    if (typeof window !== 'undefined') {
      if (window.currentActivePrecomp && Array.isArray(window.currentActivePrecomp.layers)) {
        compLayers = window.currentActivePrecomp.layers;
      } else if (window.currentProjectState && Array.isArray(window.currentProjectState.layers)) {
        compLayers = window.currentProjectState.layers;
      }
    }

    if (_camMemo && _camMemo.time === curTime && _camMemo.layers === compLayers) {
      return _camMemo.state;
    }

    const state = { found: false, posX: 0, posY: 0, posZ: 0, rotX: 0, rotY: 0, rotZ: 0, zoom: 1.0, lens: 50 };
    if (compLayers) {
      let cam = null;
      for (let i = 0; i < compLayers.length; i++) {
        const l = compLayers[i];
        if (l && l.type === 'camera' && !l.hidden) { cam = l; break; }
      }
      if (cam) {
        const camEff = (typeof window !== 'undefined' && typeof window.getLayerEffectivePropsAtTime === 'function' && typeof curTime === 'number')
          ? window.getLayerEffectivePropsAtTime(cam, curTime, null, compLayers)
          : cam;
        state.found = true;
        state.posX = camEff.posX || 0;
        state.posY = camEff.posY || 0;
        state.posZ = camEff.posZ || 0;
        state.rotX = camEff.rotX || 0;
        state.rotY = camEff.rotY || 0;
        state.rotZ = camEff.rotZ !== undefined ? camEff.rotZ : (camEff.rotation || 0);
        state.zoom = (camEff.cameraZoom !== undefined ? camEff.cameraZoom : 100) / 100;
        state.lens = Math.max(1, camEff.cameraLens !== undefined ? camEff.cameraLens : 50);
        state.scaleW = camEff.scaleW;
        state.scaleH = camEff.scaleH;
      }
    }

    _camMemo = { time: curTime, layers: compLayers, state };
    scheduleCamMemoClear();
    return state;
  }

  // Reusable scratch matrices (zero per-frame allocations)
  const _viewMat = new Float32Array(16);
  const _rotMat = new Float32Array(9);

  function buildEulerMat3(rotXDeg, rotYDeg, rotZDeg, out) {
    const rx = (rotXDeg * Math.PI) / 180;
    const ry = (rotYDeg * Math.PI) / 180;
    const rz = (rotZDeg * Math.PI) / 180;
    const cx = Math.cos(rx), sx = Math.sin(rx);
    const cy = Math.cos(ry), sy = Math.sin(ry);
    const cz = Math.cos(rz), sz = Math.sin(rz);

    // Column-major 3x3 rotation Rz * Ry * Rx
    out[0] = cy * cz;
    out[1] = cy * sz;
    out[2] = -sy;
    out[3] = sx * sy * cz - cx * sz;
    out[4] = sx * sy * sz + cx * cz;
    out[5] = sx * cy;
    out[6] = cx * sy * cz + sx * sz;
    out[7] = cx * sy * sz - sx * cz;
    out[8] = cx * cy;
    return out;
  }

  function computeCameraView(outW, outH, centerX, centerY, curTime, fx, layer, unitScale) {
    let camPosX = 0, camPosY = 0, camPosZ = 0;
    let camRotX = 0, camRotY = 0, camRotZ = 0;
    let camZoom = 1.0, camLens = 50;

    const useCamera = !(fx && (fx.useCamera === 0 || fx.useCamera === false || fx.useCamera === '0'));
    if (useCamera && typeof window !== 'undefined') {
      const cam = resolveCameraState(curTime);
      if (cam && cam.found) {
        const isLayer3D = !!(layer && layer.is3D);
        if (!isLayer3D) {
          camPosX = cam.posX;
          camPosY = cam.posY;
          camPosZ = cam.posZ;
          camRotX = cam.rotX;
          camRotY = cam.rotY;
          camRotZ = cam.rotZ;
        }
        camZoom = cam.zoom;
        camLens = cam.lens;
      }
    }

    const radZ = (-camRotZ * Math.PI) / 180;
    const cZ = Math.cos(radZ), sZ = Math.sin(radZ);
    const radY = (camRotY * Math.PI) / 180;
    const cY = Math.cos(radY), sY = Math.sin(radY);
    const radX = (camRotX * Math.PI) / 180;
    const cX = Math.cos(radX), sX = Math.sin(radX);

    const m00 = cY * cZ;
    const m01 = -cY * sZ;
    const m02 = sY;
    const m10 = cX * sZ + sX * sY * cZ;
    const m11 = cX * cZ - sX * sY * sZ;
    const m12 = -sX * cY;
    const m20 = sX * sZ - cX * sY * cZ;
    const m21 = sX * cZ + cX * sY * sZ;
    const m22 = cX * cY;

    const lensFactor = Math.max(0.05, camLens / 50);
    const totalZoom = Math.max(0.05, lensFactor * camZoom);
    const u = (unitScale > 0) ? unitScale : 1;
    const D = 1000 * lensFactor * u;

    // Layer world center offset inside the padded viewport
    const offsetCenterX = (centerX - outW * 0.5) - camPosX * u;
    const offsetCenterY = (centerY - outH * 0.5) - camPosY * u;
    const tz = -(camPosZ * u + D);

    // View matrix maps local grid pos (centered at 0,0,0) into camera view space
    // viewPos = camRot * (localPos + vec3(offsetCenterX, offsetCenterY, tz))
    // Note: in view space, camera looks down -Z (objects at z=0 sit at viewZ = -D)
    _viewMat[0] = m00; _viewMat[1] = m10; _viewMat[2] = m20; _viewMat[3] = 0;
    _viewMat[4] = m01; _viewMat[5] = m11; _viewMat[6] = m21; _viewMat[7] = 0;
    _viewMat[8] = m02; _viewMat[9] = m12; _viewMat[10] = m22; _viewMat[11] = 0;
    _viewMat[12] = offsetCenterX * m00 + offsetCenterY * m01 + tz * m02;
    _viewMat[13] = offsetCenterX * m10 + offsetCenterY * m11 + tz * m12;
    _viewMat[14] = offsetCenterX * m20 + offsetCenterY * m21 + tz * m22;
    _viewMat[15] = 1;

    return { viewMat: _viewMat, D, totalZoom };
  }

  // Dedicated depth-buffered WebGL 3D Engine Singleton
  let _glCanvas = null;
  let _gl = null;
  let _glProg = null;
  let _glUniforms = null;
  let _glAttribs = null;
  let _vbo = null;
  let _tex = null;
  let _glFailed = false;
  let _hasVsTex = false;
  let _scratchCanvas = null;
  let _scratchCtx = null;

  let _cachedMeshKey = '';
  let _vertexCount = 0;
  let _meshBuf = null;

  function initGridActionGL() {
    if (_gl && _gl.isContextLost && _gl.isContextLost()) {
      _gl = null; _glProg = null; _vbo = null; _tex = null; _cachedMeshKey = '';
    }
    if (_gl && _glProg) return true;
    if (_glFailed || typeof document === 'undefined') return false;

    try {
      if (!_glCanvas) {
        _glCanvas = document.createElement('canvas');
        _glCanvas.addEventListener('webglcontextlost', function(e) {
          if (e && e.preventDefault) e.preventDefault();
          _gl = null; _glProg = null; _vbo = null; _tex = null; _cachedMeshKey = '';
        }, false);
      }

      const opts = {
        alpha: true,
        depth: true,
        stencil: false,
        antialias: true,
        premultipliedAlpha: true,
        preserveDrawingBuffer: false
      };

      const gl = _glCanvas.getContext('webgl2', opts) ||
                 _glCanvas.getContext('webgl', opts) ||
                 _glCanvas.getContext('experimental-webgl', opts);
      if (!gl) { _glFailed = true; return false; }
      _gl = gl;

      let vsTexUnits = 0;
      try { vsTexUnits = gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) || 0; } catch (_) {}
      _hasVsTex = vsTexUnits > 0;

      const vsSource = [
        'attribute vec2 a_cellPos;',
        'attribute vec2 a_uv;',
        'attribute vec2 a_corner;',
        'attribute vec3 a_rand;',
        'attribute vec2 a_phase;',
        '',
        _hasVsTex ? 'uniform sampler2D u_image;' : '',
        'uniform mat4 u_viewMat;',
        'uniform mat3 u_gridRot;',
        'uniform vec2 u_layerSize;',
        'uniform vec2 u_viewport;',
        'uniform float u_focalD;',
        'uniform float u_zoom;',
        'uniform float u_ballRadius;',
        'uniform int u_sizeBy;',       // 0: uniform, 1: brightness, 2: invert_brightness, 3: alpha, 4: red, 5: green, 6: blue
        'uniform float u_scatter;',
        'uniform float u_twistRad;',
        'uniform int u_twistAxis;',    // 0:x, 1:y, 2:z, 3:xy, 4:radial, 5:diamond, 6:rectangle, 7:brightness, 8:red, 9:green, 10:blue, 11:alpha
        'uniform float u_instability;',
        'uniform float u_time;',
        'uniform float u_lumaDepth;',
        'uniform int u_displaceProp;', // 0: brightness, 1: red, 2: green, 3: blue, 4: alpha, 5: saturation
        '',
        'varying vec2 v_uv;',
        'varying vec2 v_corner;',
        'varying float v_depthFade;',
        '',
        'void main(void) {',
        '  v_uv = a_uv;',
        '  v_corner = a_corner;',
        '',
        '  float lumaZ = 0.0;',
        '  float sizeScale = 1.0;',
        '  vec3 sRgb = vec3(0.5);',
        '  float sAlpha = 1.0;',
        '  float sLum = 0.5;',
        '  float sSat = 0.0;',
        _hasVsTex ? [
          '  vec4 sTex = texture2D(u_image, a_uv);',
          '  sAlpha = sTex.a;',
          '  if (sAlpha <= 0.01) {',
          '    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);',
          '    v_depthFade = 0.0;',
          '    return;',
          '  }',
          '  sRgb = clamp(sTex.rgb / max(0.001, sAlpha), 0.0, 1.0);',
          '  sLum = dot(sRgb, vec3(0.2126, 0.7152, 0.0722));',
          '  float cMax = max(sRgb.r, max(sRgb.g, sRgb.b));',
          '  float cMin = min(sRgb.r, min(sRgb.g, sRgb.b));',
          '  sSat = (cMax > 0.001) ? ((cMax - cMin) / cMax) : 0.0;',
          '  if (u_sizeBy == 1) sizeScale = 0.12 + sLum * 0.88;',
          '  else if (u_sizeBy == 2) sizeScale = 0.12 + (1.0 - sLum) * 0.88;',
          '  else if (u_sizeBy == 3) sizeScale = sAlpha;',
          '  else if (u_sizeBy == 4) sizeScale = 0.12 + sRgb.r * 0.88;',
          '  else if (u_sizeBy == 5) sizeScale = 0.12 + sRgb.g * 0.88;',
          '  else if (u_sizeBy == 6) sizeScale = 0.12 + sRgb.b * 0.88;',
          '  if (abs(u_lumaDepth) > 0.01) {',
          '    float dVal = sLum;',
          '    if (u_displaceProp == 1) dVal = sRgb.r;',
          '    else if (u_displaceProp == 2) dVal = sRgb.g;',
          '    else if (u_displaceProp == 3) dVal = sRgb.b;',
          '    else if (u_displaceProp == 4) dVal = sAlpha;',
          '    else if (u_displaceProp == 5) dVal = sSat;',
          '    lumaZ = (dVal - 0.5) * u_lumaDepth;',
          '  }'
        ].join('\n') : '',
        '',
        '  vec3 p = vec3(a_cellPos.x, a_cellPos.y, lumaZ);',
        '',
        '  // CC Ball Action Twist Property (geometric & pixel channel modes)',
        '  if (abs(u_twistRad) > 0.0001) {',
        '    vec2 normPos = a_cellPos / max(vec2(1.0), u_layerSize * 0.5);',
        '    if (u_twistAxis == 0) {',
        '      float ang = u_twistRad * normPos.x;',
        '      float c = cos(ang); float s = sin(ang);',
        '      p = vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c);',
        '    } else if (u_twistAxis == 1) {',
        '      float ang = u_twistRad * normPos.y;',
        '      float c = cos(ang); float s = sin(ang);',
        '      p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);',
        '    } else if (u_twistAxis == 2) {',
        '      float ang = u_twistRad * (normPos.x + normPos.y) * 0.5;',
        '      float c = cos(ang); float s = sin(ang);',
        '      p = vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z);',
        '    } else if (u_twistAxis == 3) {',
        '      float ax = u_twistRad * normPos.x;',
        '      float cx = cos(ax); float sx = sin(ax);',
        '      p = vec3(p.x, p.y * cx - p.z * sx, p.y * sx + p.z * cx);',
        '      float ay = u_twistRad * normPos.y;',
        '      float cy = cos(ay); float sy = sin(ay);',
        '      p = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);',
        '    } else if (u_twistAxis == 4) {',
        '      float rad = length(normPos);',
        '      float ang = u_twistRad * rad;',
        '      float c = cos(ang); float s = sin(ang);',
        '      p = vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z);',
        '    } else if (u_twistAxis == 5) {',
        '      float dm = (abs(normPos.x) + abs(normPos.y)) * 0.7;',
        '      float ang = u_twistRad * dm;',
        '      float c = cos(ang); float s = sin(ang);',
        '      p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);',
        '    } else if (u_twistAxis == 6) {',
        '      float rc = max(abs(normPos.x), abs(normPos.y));',
        '      float ang = u_twistRad * rc;',
        '      float c = cos(ang); float s = sin(ang);',
        '      p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);',
        '    } else {',
        '      // Channel-driven twist (7: Brightness, 8: Red, 9: Green, 10: Blue, 11: Alpha)',
        '      float ch = sLum;',
        '      if (u_twistAxis == 8) ch = sRgb.r;',
        '      else if (u_twistAxis == 9) ch = sRgb.g;',
        '      else if (u_twistAxis == 10) ch = sRgb.b;',
        '      else if (u_twistAxis == 11) ch = sAlpha;',
        '      float ang = u_twistRad * (1.0 - ch);',
        '      float c = cos(ang); float s = sin(ang);',
        '      p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);',
        '    }',
        '  }',
        '',
        '  // Deterministic 3D Scatter & Organic Instability',
        '  p += a_rand * u_scatter;',
        '  if (u_instability > 0.01) {',
        '    float t = u_time;',
        '    float ph = a_phase.x;',
        '    vec3 wobble = vec3(',
        '      sin(t * 1.3 + ph + p.y * 0.015),',
        '      cos(t * 1.1 + ph * 1.7 + p.x * 0.015),',
        '      sin(t * 0.9 + ph * 2.3 + (p.x - p.y) * 0.01)',
        '    );',
        '    p += wobble * u_instability;',
        '  }',
        '',
        '  // 3D Grid Rotation around center',
        '  p = u_gridRot * p;',
        '',
        '  // Camera View Transform (camera looks down -Z)',
        '  vec4 viewPos = u_viewMat * vec4(p, 1.0);',
        '  float depth = -viewPos.z;',
        '  if (depth < u_focalD * 0.04) {',
        '    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);',
        '    v_depthFade = 0.0;',
        '    return;',
        '  }',
        '',
        '  float persp = (u_focalD * u_zoom) / depth;',
        '  float pxRadius = max(0.75, u_ballRadius * sizeScale * persp);',
        '  vec2 ndcCenter = vec2(',
        '    (viewPos.x * persp) * (2.0 / u_viewport.x),',
        '    -(viewPos.y * persp) * (2.0 / u_viewport.y)',
        '  );',
        '  vec2 ndcOffset = vec2(',
        '    a_corner.x * pxRadius * (2.0 / u_viewport.x),',
        '    -a_corner.y * pxRadius * (2.0 / u_viewport.y)',
        '  );',
        '',
        '  // Standard OpenGL depth mapping [near=0.04*D, far=12.0*D] -> [-1, 1]',
        '  float nZ = u_focalD * 0.04;',
        '  float fZ = u_focalD * 12.0;',
        '  float ndcZ = ((fZ + nZ) / (fZ - nZ)) - ((2.0 * fZ * nZ) / ((fZ - nZ) * depth));',
        '  v_depthFade = clamp(1.18 - (depth / (u_focalD * 3.2)) * 0.35, 0.35, 1.15);',
        '  gl_Position = vec4(ndcCenter + ndcOffset, clamp(ndcZ, -0.999, 0.999), 1.0);',
        '}'
      ].join('\n');

      const fsSource = [
        '#ifdef GL_FRAGMENT_PRECISION_HIGH',
        'precision highp float;',
        '#else',
        'precision mediump float;',
        '#endif',
        'varying vec2 v_uv;',
        'varying vec2 v_corner;',
        'varying float v_depthFade;',
        '',
        'uniform sampler2D u_image;',
        'uniform int u_ballShape;', // 0: sphere, 1: flat_dot, 2: cube, 3: diamond, 4: ring
        'uniform float u_shading;',
        'uniform float u_lightIntensity;',
        'uniform vec3 u_lightColor;',
        'uniform float u_ambient;',
        'uniform float u_diffuse;',
        'uniform float u_specular;',
        'uniform vec3 u_lightDir;',
        '',
        'void main(void) {',
        '  vec4 tex = texture2D(u_image, v_uv);',
        '  if (tex.a <= 0.01) discard;',
        '  vec3 baseRgb = clamp(tex.rgb / tex.a, 0.0, 1.0);',
        '  vec2 p = v_corner;',
        '  float mask = 1.0;',
        '  vec3 normal = vec3(0.0, 0.0, 1.0);',
        '  float shadeMult = 1.0;',
        '',
        '  if (u_ballShape == 0) {',
        '    float r2 = dot(p, p);',
        '    if (r2 > 1.0) discard;',
        '    mask = 1.0 - smoothstep(0.84, 1.0, sqrt(r2));',
        '    normal = normalize(vec3(p.x, -p.y, sqrt(max(0.001, 1.0 - r2))));',
        '  } else if (u_ballShape == 1) {',
        '    float r2 = dot(p, p);',
        '    if (r2 > 1.0) discard;',
        '    mask = 1.0 - smoothstep(0.84, 1.0, sqrt(r2));',
        '    shadeMult = 0.0;',
        '  } else if (u_ballShape == 2) {',
        '    vec2 ap = abs(p);',
        '    float m = max(ap.x, ap.y);',
        '    if (m > 0.96) discard;',
        '    mask = 1.0 - smoothstep(0.84, 0.96, m);',
        '    vec2 bevel = smoothstep(0.55, 0.96, ap) * sign(p);',
        '    normal = normalize(vec3(bevel.x * 0.7, -bevel.y * 0.7, 0.75));',
        '  } else if (u_ballShape == 3) {',
        '    vec2 ap = abs(p);',
        '    float d = ap.x + ap.y;',
        '    if (d > 1.0) discard;',
        '    mask = 1.0 - smoothstep(0.85, 1.0, d);',
        '    normal = normalize(vec3(sign(p.x) * 0.45, -sign(p.y) * 0.45, 0.8));',
        '  } else {',
        '    float r = length(p);',
        '    if (r > 1.0 || r < 0.42) discard;',
        '    float outer = 1.0 - smoothstep(0.86, 1.0, r);',
        '    float inner = smoothstep(0.42, 0.56, r);',
        '    mask = outer * inner;',
        '    float tube = (r - 0.71) / 0.29;',
        '    vec2 radDir = p / max(0.001, r);',
        '    normal = normalize(vec3(radDir.x * tube, -radDir.y * tube, sqrt(max(0.01, 1.0 - tube * tube))));',
        '  }',
        '',
        '  vec3 litRgb = baseRgb;',
        '  float effShade = u_shading * shadeMult;',
        '  if (effShade > 0.001) {',
        '    vec3 L = normalize(u_lightDir);',
        '    float ndl = max(0.0, dot(normal, L));',
        '    float rim = pow(1.0 - max(0.0, normal.z), 2.4) * 0.22 * u_lightIntensity;',
        '    vec3 halfVec = normalize(L + vec3(0.0, 0.0, 1.0));',
        '    float spec = pow(max(0.0, dot(normal, halfVec)), 28.0) * u_specular;',
        '    vec3 direct = (baseRgb * (ndl * u_diffuse) + vec3(spec)) * u_lightColor * u_lightIntensity;',
        '    vec3 shaded = baseRgb * u_ambient + direct + baseRgb * rim * u_lightColor;',
        '    litRgb = mix(baseRgb, shaded, effShade);',
        '  }',
        '',
        '  litRgb = clamp(litRgb * v_depthFade, 0.0, 1.0);',
        '  float alpha = tex.a * mask;',
        '  if (alpha <= 0.02) discard;',
        '  gl_FragColor = vec4(litRgb * alpha, alpha);',
        '}'
      ].join('\n');

      const compile = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          console.error('[GridAction GL] Shader error:', gl.getShaderInfoLog(s));
          return null;
        }
        return s;
      };

      const vs = compile(gl.VERTEX_SHADER, vsSource);
      const fs = compile(gl.FRAGMENT_SHADER, fsSource);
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
        viewMat: gl.getUniformLocation(prog, 'u_viewMat'),
        gridRot: gl.getUniformLocation(prog, 'u_gridRot'),
        layerSize: gl.getUniformLocation(prog, 'u_layerSize'),
        viewport: gl.getUniformLocation(prog, 'u_viewport'),
        focalD: gl.getUniformLocation(prog, 'u_focalD'),
        zoom: gl.getUniformLocation(prog, 'u_zoom'),
        ballRadius: gl.getUniformLocation(prog, 'u_ballRadius'),
        sizeBy: gl.getUniformLocation(prog, 'u_sizeBy'),
        scatter: gl.getUniformLocation(prog, 'u_scatter'),
        twistRad: gl.getUniformLocation(prog, 'u_twistRad'),
        twistAxis: gl.getUniformLocation(prog, 'u_twistAxis'),
        instability: gl.getUniformLocation(prog, 'u_instability'),
        time: gl.getUniformLocation(prog, 'u_time'),
        lumaDepth: gl.getUniformLocation(prog, 'u_lumaDepth'),
        displaceProp: gl.getUniformLocation(prog, 'u_displaceProp'),
        ballShape: gl.getUniformLocation(prog, 'u_ballShape'),
        shading: gl.getUniformLocation(prog, 'u_shading'),
        lightIntensity: gl.getUniformLocation(prog, 'u_lightIntensity'),
        lightColor: gl.getUniformLocation(prog, 'u_lightColor'),
        ambient: gl.getUniformLocation(prog, 'u_ambient'),
        diffuse: gl.getUniformLocation(prog, 'u_diffuse'),
        specular: gl.getUniformLocation(prog, 'u_specular'),
        lightDir: gl.getUniformLocation(prog, 'u_lightDir')
      };
      _glAttribs = {
        cellPos: gl.getAttribLocation(prog, 'a_cellPos'),
        uv: gl.getAttribLocation(prog, 'a_uv'),
        corner: gl.getAttribLocation(prog, 'a_corner'),
        rand: gl.getAttribLocation(prog, 'a_rand'),
        phase: gl.getAttribLocation(prog, 'a_phase')
      };

      _vbo = gl.createBuffer();
      _tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, _tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);

      return true;
    } catch (_) {
      _glFailed = true;
      return false;
    }
  }

  function rebuildBallGridVBO(gl, w, h, spacingPx, seed) {
    const maxBallsPerAxis = 175;
    let cols = Math.max(2, Math.round(w / Math.max(2, spacingPx)));
    let rows = Math.max(2, Math.round(h / Math.max(2, spacingPx)));
    if (cols > maxBallsPerAxis || rows > maxBallsPerAxis) {
      const k = maxBallsPerAxis / Math.max(cols, rows);
      cols = Math.max(2, Math.round(cols * k));
      rows = Math.max(2, Math.round(rows * k));
    }

    const totalBalls = cols * rows;
    const FLOATS_PER_VERT = 11;
    const VERTS_PER_BALL = 6;
    const needed = totalBalls * VERTS_PER_BALL * FLOATS_PER_VERT;
    if (!_meshBuf || _meshBuf.length < needed) {
      _meshBuf = new Float32Array(needed);
    }
    const buf = _meshBuf;

    let s = ((Math.round(seed) * 1664525 + 1013904223) >>> 0) || 1234567;
    function rnd() {
      s = (1664525 * s + 1013904223) >>> 0;
      return s / 4294967296;
    }

    const corners = [
      -1, -1,  1, -1,  1,  1,
      -1, -1,  1,  1, -1,  1
    ];

    let ptr = 0;
    const stepX = w / cols;
    const stepY = h / rows;

    for (let r = 0; r < rows; r++) {
      const v = (r + 0.5) / rows;
      const gy = (r + 0.5) * stepY - h * 0.5;
      for (let c = 0; c < cols; c++) {
        const u = (c + 0.5) / cols;
        const gx = (c + 0.5) * stepX - w * 0.5;

        // Uniform 3D spherical scatter vector
        const theta = rnd() * Math.PI * 2;
        const zDir = rnd() * 2 - 1;
        const radXY = Math.sqrt(Math.max(0, 1 - zDir * zDir));
        const mag = 0.2 + Math.cbrt(rnd()) * 0.8;
        const rx = radXY * Math.cos(theta) * mag;
        const ry = radXY * Math.sin(theta) * mag;
        const rz = zDir * mag;
        const ph0 = rnd() * Math.PI * 2;
        const ph1 = rnd();

        for (let k = 0; k < 6; k++) {
          buf[ptr++] = gx;
          buf[ptr++] = gy;
          buf[ptr++] = u;
          buf[ptr++] = v;
          buf[ptr++] = corners[k * 2];
          buf[ptr++] = corners[k * 2 + 1];
          buf[ptr++] = rx;
          buf[ptr++] = ry;
          buf[ptr++] = rz;
          buf[ptr++] = ph0;
          buf[ptr++] = ph1;
        }
      }
    }

    _vertexCount = totalBalls * VERTS_PER_BALL;
    gl.bindBuffer(gl.ARRAY_BUFFER, _vbo);
    gl.bufferData(gl.ARRAY_BUFFER, buf.subarray(0, ptr), gl.STATIC_DRAW);
  }

  reg.register({
    id: 'grid-action',
    name: 'Grid Action',
    category: 'layer',
    icon: 'assets/FXPH.svg',
    isExpanding: true,
    cameraDriven: true,
    motionParams: ['scatter', 'twistAngle', 'rotX', 'rotY', 'rotZ', 'lumaDepth', 'ballSize', 'gridSpacing', 'instability'],
    keywords: ['cc ball action', 'ball action', 'grid action', 'balls', 'spheres', '3d grid', 'scatter', 'twist', 'particles', 'dots'],
    description: 'CC Ball Action style 3D sphere grid simulation with 3D scatter, multi-axis twist, 3D rotation, instability turbulence, luminance depth, analytic sphere lighting, and 3D camera integration',
    getExpandPadding(fx, unitScale) {
      const u = (unitScale > 0) ? unitScale : 1;
      const scatter = Math.abs(Number(fx && fx.scatter !== undefined ? fx.scatter : 0)) || 0;
      const instab = Math.abs(Number(fx && fx.instability !== undefined ? fx.instability : 0)) || 0;
      const lumaZ = Math.abs(Number(fx && fx.lumaDepth !== undefined ? fx.lumaDepth : 0)) || 0;
      const spacing = Math.max(4, Number(fx && fx.gridSpacing !== undefined ? fx.gridSpacing : 14) || 14);
      const twist = Math.abs(Number(fx && fx.twistAngle !== undefined ? fx.twistAngle : 0)) || 0;
      const has3DRot = Math.abs(Number(fx && fx.rotX) || 0) > 0.5 || Math.abs(Number(fx && fx.rotY) || 0) > 0.5 || Math.abs(Number(fx && fx.rotZ) || 0) > 0.5;
      const extra3D = (twist > 1 ? 320 : 0) + (has3DRot ? 640 : 0) + lumaZ * 0.75;
      return Math.min(2048, Math.ceil((scatter * 1.35 + instab * 1.1 + spacing * 3 + extra3D + 96) * u));
    },
    params: [
      { id: 'scatter', label: 'Scatter', type: 'number', min: 0, max: 1000, default: 0, unit: 'px' },
      { id: 'gridSpacing', label: 'Grid Spacing', type: 'number', min: 4, max: 60, default: 14, unit: 'px' },
      { id: 'ballSize', label: 'Ball Size', type: 'number', min: 5, max: 250, default: 72, unit: '%' },
      {
        id: 'sizeBy',
        label: 'Size Property',
        type: 'select',
        default: 'uniform',
        options: [
          { value: 'uniform', label: 'Uniform' },
          { value: 'brightness', label: 'Brightness' },
          { value: 'invert_brightness', label: 'Invert Brightness' },
          { value: 'alpha', label: 'Alpha' },
          { value: 'red', label: 'Red Channel' },
          { value: 'green', label: 'Green Channel' },
          { value: 'blue', label: 'Blue Channel' }
        ]
      },
      {
        id: 'ballShape',
        label: 'Ball Shape',
        type: 'select',
        default: 'sphere',
        options: [
          { value: 'sphere', label: '3D Sphere' },
          { value: 'flat_dot', label: 'Flat Dot' },
          { value: 'cube', label: 'Bevel Cube' },
          { value: 'diamond', label: 'Diamond' },
          { value: 'ring', label: '3D Ring' }
        ]
      },
      { id: 'twistAngle', label: 'Twist Angle', type: 'angle', default: 0, unit: '°' },
      {
        id: 'twistAxis',
        label: 'Twist Property',
        type: 'select',
        default: 'y',
        options: [
          { value: 'x', label: 'X Axis' },
          { value: 'y', label: 'Y Axis' },
          { value: 'z', label: 'Z Axis' },
          { value: 'xy', label: 'XY Helix' },
          { value: 'radial', label: 'Radial Swirl' },
          { value: 'diamond', label: 'Diamond' },
          { value: 'rectangle', label: 'Rectangle' },
          { value: 'brightness', label: 'Brightness' },
          { value: 'red', label: 'Red Channel' },
          { value: 'green', label: 'Green Channel' },
          { value: 'blue', label: 'Blue Channel' },
          { value: 'alpha', label: 'Alpha Channel' }
        ]
      },
      { id: 'rotX', label: 'Rotation X', type: 'angle', default: 0, unit: '°' },
      { id: 'rotY', label: 'Rotation Y', type: 'angle', default: 0, unit: '°' },
      { id: 'rotZ', label: 'Rotation Z', type: 'angle', default: 0, unit: '°' },
      { id: 'instability', label: 'Instability', type: 'number', min: 0, max: 200, default: 0, unit: 'px' },
      { id: 'instabilitySpeed', label: 'Instability Speed', type: 'number', min: 0, max: 10, step: 0.1, default: 1.5, unit: 'x' },
      { id: 'lumaDepth', label: 'Displace (Z)', type: 'number', min: -300, max: 300, default: 0, unit: 'px' },
      {
        id: 'displaceProperty',
        label: 'Displace Property',
        type: 'select',
        default: 'brightness',
        options: [
          { value: 'brightness', label: 'Brightness' },
          { value: 'red', label: 'Red Channel' },
          { value: 'green', label: 'Green Channel' },
          { value: 'blue', label: 'Blue Channel' },
          { value: 'alpha', label: 'Alpha Channel' },
          { value: 'saturation', label: 'Saturation' }
        ]
      },
      { id: 'shading', label: '3D Shading', type: 'number', min: 0, max: 100, default: 70, unit: '%' },
      { id: 'lightIntensity', label: 'Light Intensity', type: 'number', min: 0, max: 300, default: 100, unit: '%' },
      { id: 'lightColor', label: 'Light Color', type: 'color', default: '#ffffff' },
      { id: 'ambient', label: 'Ambient', type: 'number', min: 0, max: 100, default: 28, unit: '%' },
      { id: 'diffuse', label: 'Diffuse', type: 'number', min: 0, max: 150, default: 88, unit: '%' },
      { id: 'specular', label: 'Specular', type: 'number', min: 0, max: 100, default: 45, unit: '%' },
      { id: 'lightAngle', label: 'Light Angle', type: 'angle', default: 45, unit: '°' },
      { id: 'lightHeight', label: 'Light Height', type: 'number', min: -100, max: 100, default: 65, unit: '%' },
      { id: 'seed', label: 'Scatter Seed', type: 'number', min: 1, max: 999, default: 42, unit: '' },
      { id: 'useCamera', label: 'Use Camera 3D', type: 'switch', default: 1 }
    ],
    render(ctx, el, layer, bounds, fx, currentSec) {
      if (!ctx || !el) return;
      const x = bounds && bounds.x !== undefined ? bounds.x : 0;
      const y = bounds && bounds.y !== undefined ? bounds.y : 0;
      const w = Math.max(1, Math.round(bounds && bounds.w !== undefined ? bounds.w : (ctx.canvas ? ctx.canvas.width : 100)));
      const h = Math.max(1, Math.round(bounds && bounds.h !== undefined ? bounds.h : (ctx.canvas ? ctx.canvas.height : 100)));

      const unitScale = (bounds && typeof bounds.unitScale === 'number' && bounds.unitScale > 0)
        ? bounds.unitScale
        : ((bounds && typeof bounds.bufferScale === 'number' && bounds.bufferScale > 0) ? bounds.bufferScale : 1);

      const curTime = getCurrentTime(layer, currentSec);
      const scatter = Math.max(0, Number(fx && fx.scatter !== undefined ? fx.scatter : 0)) * unitScale;
      const rawSpacing = Math.max(4, Math.min(60, Number(fx && fx.gridSpacing !== undefined ? fx.gridSpacing : 14) || 14));
      const effSpacing = Math.max(3, rawSpacing * unitScale);
      const ballSizePct = Math.max(5, Math.min(250, Number(fx && fx.ballSize !== undefined ? fx.ballSize : 72) || 72));
      const ballRadius = effSpacing * 0.5 * (ballSizePct / 100);

      const sizeByStr = String((fx && fx.sizeBy) || 'uniform').toLowerCase();
      let sizeByInt = 0;
      if (sizeByStr === 'brightness') sizeByInt = 1;
      else if (sizeByStr === 'invert_brightness') sizeByInt = 2;
      else if (sizeByStr === 'alpha') sizeByInt = 3;
      else if (sizeByStr === 'red') sizeByInt = 4;
      else if (sizeByStr === 'green') sizeByInt = 5;
      else if (sizeByStr === 'blue') sizeByInt = 6;

      const shapeStr = String((fx && fx.ballShape) || 'sphere').toLowerCase();
      let shapeInt = 0;
      if (shapeStr === 'flat_dot') shapeInt = 1;
      else if (shapeStr === 'cube') shapeInt = 2;
      else if (shapeStr === 'diamond') shapeInt = 3;
      else if (shapeStr === 'ring') shapeInt = 4;

      const twistDeg = Number(fx && fx.twistAngle !== undefined ? fx.twistAngle : 0) || 0;
      const twistRad = (twistDeg * Math.PI) / 180;
      const axisStr = String((fx && fx.twistAxis) || 'y').toLowerCase();
      let axisInt = 1;
      if (axisStr === 'x') axisInt = 0;
      else if (axisStr === 'z') axisInt = 2;
      else if (axisStr === 'xy') axisInt = 3;
      else if (axisStr === 'radial') axisInt = 4;
      else if (axisStr === 'diamond') axisInt = 5;
      else if (axisStr === 'rectangle') axisInt = 6;
      else if (axisStr === 'brightness') axisInt = 7;
      else if (axisStr === 'red') axisInt = 8;
      else if (axisStr === 'green') axisInt = 9;
      else if (axisStr === 'blue') axisInt = 10;
      else if (axisStr === 'alpha') axisInt = 11;

      const rotX = Number(fx && fx.rotX !== undefined ? fx.rotX : 0) || 0;
      const rotY = Number(fx && fx.rotY !== undefined ? fx.rotY : 0) || 0;
      const rotZ = Number(fx && fx.rotZ !== undefined ? fx.rotZ : 0) || 0;

      const instability = Math.max(0, Number(fx && fx.instability !== undefined ? fx.instability : 0)) * unitScale;
      const instabSpeed = Math.max(0, Number(fx && fx.instabilitySpeed !== undefined ? fx.instabilitySpeed : 1.5));
      const lumaDepth = (Number(fx && fx.lumaDepth !== undefined ? fx.lumaDepth : 0) || 0) * unitScale;

      const dispPropStr = String((fx && fx.displaceProperty) || 'brightness').toLowerCase();
      let dispPropInt = 0;
      if (dispPropStr === 'red') dispPropInt = 1;
      else if (dispPropStr === 'green') dispPropInt = 2;
      else if (dispPropStr === 'blue') dispPropInt = 3;
      else if (dispPropStr === 'alpha') dispPropInt = 4;
      else if (dispPropStr === 'saturation') dispPropInt = 5;

      const shading = Math.max(0, Math.min(100, Number(fx && fx.shading !== undefined ? fx.shading : 70))) / 100;
      const lightIntensity = Math.max(0, Math.min(300, Number(fx && fx.lightIntensity !== undefined ? fx.lightIntensity : 100))) / 100;
      const lightRgb = hexToRgb01((fx && fx.lightColor) || '#ffffff');
      const ambient = Math.max(0, Math.min(100, Number(fx && fx.ambient !== undefined ? fx.ambient : 28))) / 100;
      const diffuse = Math.max(0, Math.min(150, Number(fx && fx.diffuse !== undefined ? fx.diffuse : 88))) / 100;
      const specular = Math.max(0, Math.min(100, Number(fx && fx.specular !== undefined ? fx.specular : 45))) / 100;
      const lightAngleRad = ((Number(fx && fx.lightAngle !== undefined ? fx.lightAngle : 45) || 0) * Math.PI) / 180;
      const lightHeight = Math.max(-100, Math.min(100, Number(fx && fx.lightHeight !== undefined ? fx.lightHeight : 65))) / 100;
      const seed = Math.max(1, Math.round(Number(fx && fx.seed !== undefined ? fx.seed : 42) || 42));

      // Unbounded composition-wide output viewport: map full target canvas into ctx local space
      // so scattered, twisted, or rotated balls never clip at the source layer boundary.
      const canvasW = (ctx.canvas && ctx.canvas.width > 0) ? ctx.canvas.width : w;
      const canvasH = (ctx.canvas && ctx.canvas.height > 0) ? ctx.canvas.height : h;
      let drawX = Math.min(0, x);
      let drawY = Math.min(0, y);
      let drawW = Math.max(canvasW, x + w) - drawX;
      let drawH = Math.max(canvasH, y + h) - drawY;
      if (typeof ctx.getTransform === 'function') {
        const T = ctx.getTransform();
        const isIdentity = (
          Math.abs(T.a - 1) < 1e-4 && Math.abs(T.b) < 1e-4 &&
          Math.abs(T.c) < 1e-4 && Math.abs(T.d - 1) < 1e-4 &&
          Math.abs(T.e) < 1e-3 && Math.abs(T.f) < 1e-3
        );
        if (!isIdentity) {
          const det = T.a * T.d - T.b * T.c;
          if (Math.abs(det) > 1e-6) {
            const invDet = 1 / det;
            let minLx = x, maxLx = x + w;
            let minLy = y, maxLy = y + h;
            for (let ci = 0; ci < 4; ci++) {
              const sx = (ci === 1 || ci === 2) ? canvasW : 0;
              const sy = (ci >= 2) ? canvasH : 0;
              const dx = sx - T.e;
              const dy = sy - T.f;
              const lx = (T.d * dx - T.c * dy) * invDet;
              const ly = (-T.b * dx + T.a * dy) * invDet;
              if (lx < minLx) minLx = lx;
              if (lx > maxLx) maxLx = lx;
              if (ly < minLy) minLy = ly;
              if (ly > maxLy) maxLy = ly;
            }
            const maxSpan = Math.max(canvasW, canvasH, w, h) * 4;
            drawX = Math.floor(minLx);
            drawY = Math.floor(minLy);
            drawW = Math.min(maxSpan, Math.max(1, Math.ceil(maxLx) - drawX));
            drawH = Math.min(maxSpan, Math.max(1, Math.ceil(maxLy) - drawY));
          } else {
            drawX = x;
            drawY = y;
            drawW = w;
            drawH = h;
          }
        }
      }
      const centerInOutX = (x - drawX) + w * 0.5;
      const centerInOutY = (y - drawY) + h * 0.5;

      if (!_glFailed && initGridActionGL()) {
        try {
          const gl = _gl;
          const isMobileEnv = (typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || ''));
          const maxDim = isMobileEnv ? 2048 : 3072;
          let glW = Math.max(1, Math.round(drawW));
          let glH = Math.max(1, Math.round(drawH));
          let resScale = 1;
          if (glW > maxDim || glH > maxDim) {
            resScale = maxDim / Math.max(glW, glH);
            glW = Math.max(1, Math.round(glW * resScale));
            glH = Math.max(1, Math.round(glH * resScale));
          }

          if (_glCanvas.width !== glW || _glCanvas.height !== glH) {
            _glCanvas.width = glW;
            _glCanvas.height = glH;
          }

          // Build VBO in unscaled layer coordinates so rotation/pan viewport changes never trigger VBO rebuilds
          const meshKey = `${Math.round(w)}_${Math.round(h)}_${effSpacing.toFixed(2)}_${seed}`;
          if (_cachedMeshKey !== meshKey) {
            rebuildBallGridVBO(gl, w, h, effSpacing, seed);
            _cachedMeshKey = meshKey;
          }

          if (_vertexCount > 0) {
            gl.viewport(0, 0, glW, glH);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

            gl.enable(gl.DEPTH_TEST);
            gl.depthFunc(gl.LEQUAL);
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

            gl.useProgram(_glProg);
            gl.activeTexture(gl.TEXTURE0);
            gl.bindTexture(gl.TEXTURE_2D, _tex);

            let uploaded = false;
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

            if (uploaded) {
              const cam = computeCameraView(drawW, drawH, centerInOutX, centerInOutY, curTime, fx, layer, unitScale);
              buildEulerMat3(rotX, rotY, rotZ, _rotMat);

              const u = _glUniforms;
              gl.uniform1i(u.image, 0);
              gl.uniformMatrix4fv(u.viewMat, false, cam.viewMat);
              gl.uniformMatrix3fv(u.gridRot, false, _rotMat);
              gl.uniform2f(u.layerSize, w, h);
              gl.uniform2f(u.viewport, drawW, drawH);
              gl.uniform1f(u.focalD, cam.D);
              gl.uniform1f(u.zoom, cam.totalZoom);
              gl.uniform1f(u.ballRadius, ballRadius);
              gl.uniform1i(u.sizeBy, sizeByInt);
              gl.uniform1f(u.scatter, scatter);
              gl.uniform1f(u.twistRad, twistRad);
              gl.uniform1i(u.twistAxis, axisInt);
              gl.uniform1f(u.instability, instability);
              gl.uniform1f(u.time, curTime * instabSpeed);
              gl.uniform1f(u.lumaDepth, lumaDepth);
              gl.uniform1i(u.displaceProp, dispPropInt);
              gl.uniform1i(u.ballShape, shapeInt);
              gl.uniform1f(u.shading, shading);
              gl.uniform1f(u.lightIntensity, lightIntensity);
              gl.uniform3f(u.lightColor, lightRgb[0], lightRgb[1], lightRgb[2]);
              gl.uniform1f(u.ambient, ambient);
              gl.uniform1f(u.diffuse, diffuse);
              gl.uniform1f(u.specular, specular);

              const horiz = Math.sqrt(Math.max(0.02, 1.0 - lightHeight * lightHeight * 0.85));
              const lx = Math.cos(lightAngleRad) * horiz;
              const ly = Math.sin(lightAngleRad) * horiz;
              const lz = lightHeight * 0.92 + 0.12;
              const lLen = Math.hypot(lx, ly, lz) || 1;
              gl.uniform3f(u.lightDir, lx / lLen, ly / lLen, lz / lLen);

              const STRIDE = 11 * 4;
              const a = _glAttribs;
              gl.bindBuffer(gl.ARRAY_BUFFER, _vbo);
              if (a.cellPos >= 0) { gl.enableVertexAttribArray(a.cellPos); gl.vertexAttribPointer(a.cellPos, 2, gl.FLOAT, false, STRIDE, 0); }
              if (a.uv >= 0)      { gl.enableVertexAttribArray(a.uv);      gl.vertexAttribPointer(a.uv, 2, gl.FLOAT, false, STRIDE, 2 * 4); }
              if (a.corner >= 0)  { gl.enableVertexAttribArray(a.corner);  gl.vertexAttribPointer(a.corner, 2, gl.FLOAT, false, STRIDE, 4 * 4); }
              if (a.rand >= 0)    { gl.enableVertexAttribArray(a.rand);    gl.vertexAttribPointer(a.rand, 3, gl.FLOAT, false, STRIDE, 6 * 4); }
              if (a.phase >= 0)   { gl.enableVertexAttribArray(a.phase);   gl.vertexAttribPointer(a.phase, 2, gl.FLOAT, false, STRIDE, 9 * 4); }

              gl.drawArrays(gl.TRIANGLES, 0, _vertexCount);
              ctx.drawImage(_glCanvas, 0, 0, glW, glH, drawX, drawY, drawW, drawH);
              return;
            }
          }
        } catch (err) {
          console.warn('[GridAction] WebGL render error, falling back to 2D:', err);
        }
      }

      // 2D Canvas Fallback
      try {
        ctx.drawImage(el, x, y, w, h);
      } catch (_) {}
    }
  });
})(typeof window !== 'undefined' ? window : this);
