/**
 * FISH3D-TEXT.JS - Zero-Dependency Advance 3D Extruded & Beveled Text Mesh Engine
 *
 * Converts any Text layer in Advance 3D mode into a cached multi-material 3D triangle mesh
 * with adjustable Extrude Depth, Bevel Size, Bevel Steps (1..8), Bevel Profile (round, step, concave),
 * and Bevel Sides (front, both). Supports 4 material slots (Front, Bevel, Side, Back), smooth curve
 * normals with sharp corner splitting, inner glyph holes, multi-line alignment, and per-glyph animation.
 */
(function (global) {
  'use strict';

  const REF_FONT_PX = 96;
  const GLYPH_PAD = 36;
  const MAX_BEVEL_COPIES = 5;
  const SHARP_CORNER_COS = Math.cos((38 * Math.PI) / 180);
  const INF = 1e20;

  // Multi-tier caches for zero per-frame allocations across static, animated, motion-blur, and bevel-scrub frames
  const _glyphContourCache = new Map(); // fontSig|char -> { isSpace, advW, trees, sdf, gw, gh, centerX, centerY }
  const _glyphVariantCache = new Map(); // fontSig|char|expand|outline|outlineW -> { trees, field }
  const _glyphCapCache = new Map();     // fontSig|char|expand|outline|outlineW|bevel|side -> Array<treeCap>
  const _glyphMeshCache = new Map();    // fontSig|char|copySig -> { isSpace, advRef, groups }
  const _layerMeshCache = new WeakMap(); // rawLayer -> staticGeomCacheEntry
  const _layerGpuCache = new WeakMap();  // rawLayer -> WeakMap<WebGLRenderingContext, gpuEntry>
  let _measureCanvas = null;
  let _measureCtx = null;
  let _rasterCanvas = null;
  let _rasterCtx = null;

  const _scratchMvp = new Float32Array(16);
  const _scratchModel = new Float32Array(16);
  const _scratchGlyphG = new Float32Array(16);
  const _scratchRgb = { r: 255, g: 255, b: 255 };
  const _scratchGlyphOrder = [];
  const _scratchCopySlots = [null, null, null, null, null];
  const _scratchCopyUnified = new Uint8Array(MAX_BEVEL_COPIES);
  const _scratchFaceSlots = [null, null, null, null];
  const _scratchAnimCfg = { aIn: {}, aMidIn: {}, aMidOut: {}, aOut: {} };
  const _scratchGlyphAnim = { offX: 0, offY: 0, offZ: 0, scaleX: 1, scaleY: 1, alpha: 1, rotX: 0, rotY: 0, rot: 0 };

  function ensure2DContexts() {
    if (!_measureCtx && typeof document !== 'undefined') {
      _measureCanvas = document.createElement('canvas');
      _measureCanvas.width = 16;
      _measureCanvas.height = 16;
      _measureCtx = _measureCanvas.getContext('2d');
    }
    if (!_rasterCtx && typeof document !== 'undefined') {
      _rasterCanvas = document.createElement('canvas');
      _rasterCtx = _rasterCanvas.getContext('2d', { willReadFrequently: true });
    }
    return Boolean(_measureCtx && _rasterCtx);
  }

  function hexToRgbInto(hex, out) {
    let s = String(hex || '#ffffff').trim();
    const rgbaMatch = s.match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
    if (rgbaMatch) {
      out.r = Math.max(0, Math.min(255, Math.round(Number(rgbaMatch[1]) || 0)));
      out.g = Math.max(0, Math.min(255, Math.round(Number(rgbaMatch[2]) || 0)));
      out.b = Math.max(0, Math.min(255, Math.round(Number(rgbaMatch[3]) || 0)));
      return out;
    }
    s = s.replace('#', '');
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    const num = parseInt(s.slice(0, 6), 16);
    if (isNaN(num)) {
      out.r = 255; out.g = 255; out.b = 255;
      return out;
    }
    out.r = (num >> 16) & 255;
    out.g = (num >> 8) & 255;
    out.b = num & 255;
    return out;
  }

  function scaleMatrixZ(out, src, zScale) {
    for (let i = 0; i < 16; i++) out[i] = src[i];
    out[8] *= zScale;
    out[9] *= zScale;
    out[10] *= zScale;
    out[11] *= zScale;
    return out;
  }

  // Multiply column-major 4x4 `a` by affine 4x4 `g` (where g[3]=g[7]=g[11]=0, g[15]=1)
  function mulMat4Affine(out, a, g) {
    const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
    const a04 = a[4], a05 = a[5], a06 = a[6], a07 = a[7];
    const a08 = a[8], a09 = a[9], a10 = a[10], a11 = a[11];
    const g0 = g[0], g1 = g[1], g2 = g[2];
    const g4 = g[4], g5 = g[5], g6 = g[6];
    const g8 = g[8], g9 = g[9], g10 = g[10];
    const g12 = g[12], g13 = g[13], g14 = g[14];

    out[0] = a00 * g0 + a04 * g1 + a08 * g2;
    out[1] = a01 * g0 + a05 * g1 + a09 * g2;
    out[2] = a02 * g0 + a06 * g1 + a10 * g2;
    out[3] = a03 * g0 + a07 * g1 + a11 * g2;

    out[4] = a00 * g4 + a04 * g5 + a08 * g6;
    out[5] = a01 * g4 + a05 * g5 + a09 * g6;
    out[6] = a02 * g4 + a06 * g5 + a10 * g6;
    out[7] = a03 * g4 + a07 * g5 + a11 * g6;

    out[8]  = a00 * g8 + a04 * g9 + a08 * g10;
    out[9]  = a01 * g8 + a05 * g9 + a09 * g10;
    out[10] = a02 * g8 + a06 * g9 + a10 * g10;
    out[11] = a03 * g8 + a07 * g9 + a11 * g10;

    out[12] = a00 * g12 + a04 * g13 + a08 * g14 + a[12];
    out[13] = a01 * g12 + a05 * g13 + a09 * g14 + a[13];
    out[14] = a02 * g12 + a06 * g13 + a10 * g14 + a[14];
    out[15] = a03 * g12 + a07 * g13 + a11 * g14 + a[15];
    return out;
  }

  // Multiply column-major 3x3 `b` by 3x3 rotation R (columns [r00,r10,r20], [r01,r11,r21], [r02,r12,r22])
  function mulMat3Rot(out, b, r00, r10, r20, r01, r11, r21, r02, r12, r22) {
    const b0 = b[0], b1 = b[1], b2 = b[2];
    const b3 = b[3], b4 = b[4], b5 = b[5];
    const b6 = b[6], b7 = b[7], b8 = b[8];
    out[0] = b0 * r00 + b3 * r10 + b6 * r20;
    out[1] = b1 * r00 + b4 * r10 + b7 * r20;
    out[2] = b2 * r00 + b5 * r10 + b8 * r20;
    out[3] = b0 * r01 + b3 * r11 + b6 * r21;
    out[4] = b1 * r01 + b4 * r11 + b7 * r21;
    out[5] = b2 * r01 + b5 * r11 + b8 * r21;
    out[6] = b0 * r02 + b3 * r12 + b6 * r22;
    out[7] = b1 * r02 + b4 * r12 + b7 * r22;
    out[8] = b2 * r02 + b5 * r12 + b8 * r22;
    return out;
  }

  function isAdvance3DActive(layer) {
    if (!layer || !layer.is3D) return false;
    const isText = layer.type === 'text';
    const isExtrudedImage = (layer.type === 'image' && Boolean(layer.image3DExtrude));
    if (!isText && !isExtrudedImage) return false;
    const w = typeof window !== 'undefined' ? window : global;
    if (layer._isCollapsedPrecompChild) {
      const mainPs = w.currentProjectState;
      return Boolean(mainPs && mainPs.threeDEngine === 'advance');
    }
    const activeComp = w.currentActivePrecomp || w.currentProjectState;
    if (activeComp && activeComp.collapseTransformations && w.currentProjectState && activeComp !== w.currentProjectState) {
      const hasInnerCam = Array.isArray(activeComp.layers) && activeComp.layers.some(l => l && l.type === 'camera' && !l.hidden);
      if (!hasInnerCam) {
        return Boolean(w.currentProjectState.threeDEngine === 'advance');
      }
    }
    return Boolean(activeComp && activeComp.threeDEngine === 'advance');
  }

  function makeDefaultBevelCopy(copyIndex, baseTp) {
    const tp = baseTp || {};
    if (copyIndex === 0) {
      const rawProf = String(tp.bevelProfile || 'round');
      return {
        extrude: Math.max(0, Number.isFinite(Number(tp.extrudeDepth)) ? Number(tp.extrudeDepth) : 40),
        bevelSize: Math.max(0, Math.min(40, Number.isFinite(Number(tp.bevelSize)) ? Number(tp.bevelSize) : 4)),
        expand: 0,
        zOffset: 0,
        outline: false,
        outlineWidth: 3,
        segments: Math.max(1, Math.min(8, Math.round(Number.isFinite(Number(tp.bevelSegments)) ? Number(tp.bevelSegments) : 3))),
        profile: (rawProf === 'step' || rawProf === 'concave' || rawProf === 'chamfer') ? rawProf : 'round',
        side: tp.bevelSide === 'front' ? 'front' : 'both'
      };
    }
    const presets = [
      null,
      { extrude: 24, bevelSize: 3.5, expand: 3.5, zOffset: -8, outline: false, outlineWidth: 3, segments: 3, profile: 'round', side: 'both' },
      { extrude: 14, bevelSize: 2.5, expand: 7.0, zOffset: -14, outline: true, outlineWidth: 3, segments: 3, profile: 'step', side: 'both' },
      { extrude: 18, bevelSize: 3.0, expand: 10.5, zOffset: -20, outline: false, outlineWidth: 3, segments: 3, profile: 'round', side: 'both' },
      { extrude: 10, bevelSize: 2.0, expand: 14.0, zOffset: -26, outline: true, outlineWidth: 2.5, segments: 2, profile: 'concave', side: 'both' }
    ];
    return Object.assign({}, presets[Math.min(4, copyIndex)]);
  }

  function sanitizeBevelCopy(raw, copyIndex, baseTp) {
    const def = makeDefaultBevelCopy(copyIndex, baseTp);
    if (!raw || typeof raw !== 'object') return def;
    const rawProf = String(raw.profile !== undefined ? raw.profile : def.profile);
    return {
      extrude: Math.max(0, Math.min(300, Number.isFinite(Number(raw.extrude)) ? Number(raw.extrude) : def.extrude)),
      bevelSize: Math.max(0, Math.min(40, Number.isFinite(Number(raw.bevelSize)) ? Number(raw.bevelSize) : def.bevelSize)),
      expand: Math.max(-20, Math.min(40, Number.isFinite(Number(raw.expand)) ? Number(raw.expand) : def.expand)),
      zOffset: Math.max(-250, Math.min(250, Number.isFinite(Number(raw.zOffset)) ? Number(raw.zOffset) : def.zOffset)),
      outline: Boolean(raw.outline),
      outlineWidth: Math.max(1, Math.min(24, Number.isFinite(Number(raw.outlineWidth)) ? Number(raw.outlineWidth) : def.outlineWidth)),
      segments: Math.max(1, Math.min(8, Math.round(Number.isFinite(Number(raw.segments)) ? Number(raw.segments) : def.segments))),
      profile: (rawProf === 'step' || rawProf === 'concave' || rawProf === 'chamfer') ? rawProf : 'round',
      side: raw.side === 'front' ? 'front' : 'both'
    };
  }

  function ensureLayerBevelCopies(layer) {
    const tp = (layer && layer.textProps) || {};
    const count = Math.max(1, Math.min(MAX_BEVEL_COPIES, Math.round(Number(tp.bevelCopies) || 1)));
    const rawList = Array.isArray(tp.bevels) ? tp.bevels : [];
    const list = [];
    for (let i = 0; i < count; i++) {
      list.push(sanitizeBevelCopy(rawList[i], i, tp));
    }
    return { count, bevels: list };
  }

  function getText3DParams(layer) {
    const tp = (layer && layer.textProps) || {};
    const { count: bevelCopies, bevels } = ensureLayerBevelCopies(layer);
    const b0 = bevels[0];
    let maxHalfSpanZ = 0.5;
    for (let i = 0; i < bevelCopies; i++) {
      const c = bevels[i];
      const bCountZ = c.bevelSize > 0.01 ? (c.side === 'both' ? 2 : 1) : 0;
      const copySpanZ = Math.max(0.5, c.extrude + c.bevelSize * bCountZ);
      const frontEdge = Math.abs(c.zOffset + copySpanZ * 0.5);
      const backEdge = Math.abs(c.zOffset - copySpanZ * 0.5);
      if (frontEdge > maxHalfSpanZ) maxHalfSpanZ = frontEdge;
      if (backEdge > maxHalfSpanZ) maxHalfSpanZ = backEdge;
    }
    const rawTotalZ = Math.max(1, maxHalfSpanZ * 2);
    const tz = (layer && typeof layer.transformScaleZ === 'number' && isFinite(layer.transformScaleZ) && layer.transformScaleZ > 0)
      ? layer.transformScaleZ
      : 1.0;
    const hasExplicitScaleZ = (layer && layer.type !== 'image' && typeof layer.scaleZ === 'number' && isFinite(layer.scaleZ) && layer.scaleZ > 0);
    const totalDepth = hasExplicitScaleZ ? Math.max(1, layer.scaleZ) : Math.max(1, rawTotalZ * tz);
    return {
      bevelCopies,
      bevels,
      extrudeDepth: b0.extrude,
      bevelSize: b0.bevelSize,
      bevelSegments: b0.segments,
      bevelProfile: b0.profile,
      bevelSide: b0.side,
      transformScaleZ: tz,
      rawTotalZ,
      totalDepth
    };
  }

  function hasActiveOpacity(layer, currentSec) {
    if (!layer || layer.type !== 'text') return false;
    const tp = layer.textProps || {};
    const rawIn = tp.animIn || tp.animation || 'none';
    const rawMid = tp.animMid || 'none';
    const rawOut = tp.animOut || 'none';
    if (rawIn === 'none' && rawMid === 'none' && rawOut === 'none') return false;
    const pps = (typeof global.currentPixelsPerSecond === 'number' && global.currentPixelsPerSecond > 0) ? global.currentPixelsPerSecond : 80;
    const startSec = layer.startSec !== undefined ? layer.startSec : ((layer.startPx || 0) / pps);
    const clipDur = layer.durationSec !== undefined ? layer.durationSec : ((layer.widthPx || 400) / pps);
    const localSec = Math.max(0, (typeof currentSec === 'number' ? currentSec : 0) - startSec);
    const inDur = Math.max(0.1, Number(tp.animInDuration || tp.animDuration) || 0.8);
    const outDur = Math.max(0.1, Number(tp.animOutDuration) || 0.6);
    const outStart = Math.max(inDur, clipDur - outDur);
    const hasInOp = (tp.animOpacity !== undefined && Number(tp.animOpacity) < 100);
    const hasOutOp = (tp.animOutOpacity !== undefined && Number(tp.animOutOpacity) < 100);
    if (rawIn !== 'none' && hasInOp && localSec <= inDur + 0.05) return true;
    if (rawOut !== 'none' && hasOutOp && localSec >= outStart - 0.05) return true;
    if (rawMid !== 'none' && ((tp.animMidInOpacity !== undefined && Number(tp.animMidInOpacity) < 100) || (tp.animMidOutOpacity !== undefined && Number(tp.animMidOutOpacity) < 100))) {
      return true;
    }
    return false;
  }

  // =========================================================================
  // 1. EXACT LINEAR-TIME 2D EUCLIDEAN SIGNED DISTANCE FIELD (Felzenszwalb-Huttenlocher)
  // =========================================================================
  let _edtF = null, _edtZ = null, _edtV = null, _edtGridA = null, _edtGridB = null;

  function ensureEdtScratch(nMax, totalCells) {
    if (!_edtF || _edtF.length < nMax) {
      const cap = Math.max(512, nMax);
      _edtF = new Float64Array(cap);
      _edtZ = new Float64Array(cap + 1);
      _edtV = new Int32Array(cap);
    }
    if (!_edtGridA || _edtGridA.length < totalCells) {
      const gCap = Math.max(65536, totalCells);
      _edtGridA = new Float64Array(gCap);
      _edtGridB = new Float64Array(gCap);
    }
  }

  function edt1D(grid, offset, stride, length) {
    const f = _edtF, z = _edtZ, v = _edtV;
    for (let q = 0; q < length; q++) {
      f[q] = grid[offset + q * stride];
    }
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < length; q++) {
      let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k--;
        s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < length; q++) {
      while (z[k + 1] < q) k++;
      const dx = q - v[k];
      grid[offset + q * stride] = dx * dx + f[v[k]];
    }
  }

  function computeSubpixelSdf(rgba, W, H) {
    const total = W * H;
    ensureEdtScratch(Math.max(W, H), total);
    const outGrid = _edtGridA;
    const inGrid = _edtGridB;

    for (let i = 0; i < total; i++) {
      const a = rgba[i * 4 + 3] / 255.0;
      if (a <= 0.0) {
        outGrid[i] = 0.0;
        inGrid[i] = INF;
      } else if (a >= 1.0) {
        outGrid[i] = INF;
        inGrid[i] = 0.0;
      } else {
        const dOut = Math.max(0.0, 0.5 - a);
        const dIn = Math.max(0.0, a - 0.5);
        outGrid[i] = dOut * dOut;
        inGrid[i] = dIn * dIn;
      }
    }

    for (let x = 0; x < W; x++) {
      edt1D(outGrid, x, W, H);
      edt1D(inGrid, x, W, H);
    }
    for (let y = 0; y < H; y++) {
      edt1D(outGrid, y * W, 1, W);
      edt1D(inGrid, y * W, 1, W);
    }

    const sdf = new Float32Array(total);
    for (let i = 0; i < total; i++) {
      const distToOutside = Math.sqrt(outGrid[i]);
      const distToInside = Math.sqrt(inGrid[i]);
      const a = rgba[i * 4 + 3] / 255.0;
      // Positive inside glyph, negative outside glyph, smooth subpixel zero-crossing at alpha = 0.5
      if (a > 0.0 && a < 1.0) {
        sdf[i] = a - 0.5;
      } else if (a >= 1.0) {
        sdf[i] = Math.max(0.5, distToOutside - 0.5);
      } else {
        sdf[i] = -Math.max(0.5, distToInside - 0.5);
      }
    }
    return sdf;
  }

  // =========================================================================
  // 2. MANIFOLD MARCHING SQUARES + EXACT INTEGER-EDGE LOOP CHAINING
  // =========================================================================
  let _msPtX = null, _msPtY = null, _msHasPt = null, _msNextEdge = null, _msVisited = null, _msActiveEdges = null;

  function ensureMarchingSquaresScratch(maxEdgeId) {
    if (!_msPtX || _msPtX.length < maxEdgeId) {
      const cap = Math.max(65536, maxEdgeId);
      _msPtX = new Float32Array(cap);
      _msPtY = new Float32Array(cap);
      _msHasPt = new Uint8Array(cap);
      _msNextEdge = new Int32Array(cap);
      _msVisited = new Uint8Array(cap);
      _msActiveEdges = new Int32Array(cap);
    }
  }

  function extractClosedLoopsFromSdf(sdf, W, H) {
    // Horizontal edges: y in [0..H-1], x in [0..W-2] -> id = y * W + x
    // Vertical edges:   y in [0..H-2], x in [0..W-1] -> id = H * W + y * W + x
    const hBase = 0;
    const vBase = W * H;
    const maxEdgeId = vBase * 2;

    ensureMarchingSquaresScratch(maxEdgeId);
    const ptX = _msPtX;
    const ptY = _msPtY;
    const hasPt = _msHasPt;
    const nextEdge = _msNextEdge;
    const visited = _msVisited;
    const activeEdges = _msActiveEdges;

    hasPt.fill(0, 0, maxEdgeId);
    nextEdge.fill(-1, 0, maxEdgeId);
    let activeCount = 0;

    const interp = (v0, v1) => {
      const denom = v0 - v1;
      if (Math.abs(denom) < 1e-9) return 0.5;
      const t = v0 / denom;
      return t < 0.001 ? 0.001 : (t > 0.999 ? 0.999 : t);
    };

    const getTop = (x, y, a, b) => {
      const id = hBase + y * W + x;
      if (!hasPt[id]) {
        hasPt[id] = 1;
        ptX[id] = x + interp(a, b) + 0.5;
        ptY[id] = y + 0.5;
      }
      return id;
    };
    const getBot = (x, y, d, c) => {
      const id = hBase + (y + 1) * W + x;
      if (!hasPt[id]) {
        hasPt[id] = 1;
        ptX[id] = x + interp(d, c) + 0.5;
        ptY[id] = y + 1.5;
      }
      return id;
    };
    const getLeft = (x, y, a, d) => {
      const id = vBase + y * W + x;
      if (!hasPt[id]) {
        hasPt[id] = 1;
        ptX[id] = x + 0.5;
        ptY[id] = y + interp(a, d) + 0.5;
      }
      return id;
    };
    const getRight = (x, y, b, c) => {
      const id = vBase + y * W + (x + 1);
      if (!hasPt[id]) {
        hasPt[id] = 1;
        ptX[id] = x + 1.5;
        ptY[id] = y + interp(b, c) + 0.5;
      }
      return id;
    };

    const link = (fromId, toId) => {
      nextEdge[fromId] = toId;
      activeEdges[activeCount++] = fromId;
    };

    for (let y = 0; y < H - 1; y++) {
      const row0 = y * W;
      const row1 = (y + 1) * W;
      for (let x = 0; x < W - 1; x++) {
        const a = sdf[row0 + x];
        const b = sdf[row0 + x + 1];
        const c = sdf[row1 + x + 1];
        const d = sdf[row1 + x];
        let idx = 0;
        if (a > 0) idx |= 8;
        if (b > 0) idx |= 4;
        if (c > 0) idx |= 2;
        if (d > 0) idx |= 1;
        if (idx === 0 || idx === 15) continue;

        switch (idx) {
          case 1:  link(getLeft(x, y, a, d), getBot(x, y, d, c)); break;
          case 2:  link(getBot(x, y, d, c), getRight(x, y, b, c)); break;
          case 3:  link(getLeft(x, y, a, d), getRight(x, y, b, c)); break;
          case 4:  link(getRight(x, y, b, c), getTop(x, y, a, b)); break;
          case 6:  link(getBot(x, y, d, c), getTop(x, y, a, b)); break;
          case 7:  link(getLeft(x, y, a, d), getTop(x, y, a, b)); break;
          case 8:  link(getTop(x, y, a, b), getLeft(x, y, a, d)); break;
          case 9:  link(getTop(x, y, a, b), getBot(x, y, d, c)); break;
          case 11: link(getTop(x, y, a, b), getRight(x, y, b, c)); break;
          case 12: link(getRight(x, y, b, c), getLeft(x, y, a, d)); break;
          case 13: link(getRight(x, y, b, c), getBot(x, y, d, c)); break;
          case 14: link(getBot(x, y, d, c), getLeft(x, y, a, d)); break;
          case 5: {
            const center = 0.25 * (a + b + c + d);
            if (center > 0) {
              link(getLeft(x, y, a, d), getTop(x, y, a, b));
              link(getRight(x, y, b, c), getBot(x, y, d, c));
            } else {
              link(getRight(x, y, b, c), getTop(x, y, a, b));
              link(getLeft(x, y, a, d), getBot(x, y, d, c));
            }
            break;
          }
          case 10: {
            const center = 0.25 * (a + b + c + d);
            if (center > 0) {
              link(getTop(x, y, a, b), getRight(x, y, b, c));
              link(getBot(x, y, d, c), getLeft(x, y, a, d));
            } else {
              link(getTop(x, y, a, b), getLeft(x, y, a, d));
              link(getBot(x, y, d, c), getRight(x, y, b, c));
            }
            break;
          }
        }
      }
    }

    visited.fill(0, 0, maxEdgeId);
    const loops = [];

    for (let i = 0; i < activeCount; i++) {
      const start = activeEdges[i];
      if (visited[start]) continue;
      const pts = [];
      let cur = start;
      let guard = 0;
      while (cur !== -1 && !visited[cur] && guard++ < maxEdgeId) {
        visited[cur] = 1;
        pts.push({ x: ptX[cur], y: ptY[cur] });
        cur = nextEdge[cur];
      }
      if (cur === start && pts.length >= 4) {
        const cleaned = smoothAndSimplifyLoop(pts);
        if (cleaned.length >= 3) {
          const area = signedArea(cleaned);
          // Filter tiny 1-2px dust specks
          if (Math.abs(area) >= 2.5) {
            loops.push({ pts: cleaned, area });
          }
        }
      }
    }
    return loops;
  }

  function signedArea(pts) {
    const n = pts.length;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % n];
      sum += p.x * q.y - q.x * p.y;
    }
    return sum * 0.5;
  }

  // Corner-preserving Taubin smoothing + Ramer-Douglas-Peucker simplification
  function smoothAndSimplifyLoop(rawPts) {
    let pts = [];
    const n0 = rawPts.length;
    for (let i = 0; i < n0; i++) {
      const p = rawPts[i];
      const prev = pts.length > 0 ? pts[pts.length - 1] : rawPts[n0 - 1];
      if (Math.hypot(p.x - prev.x, p.y - prev.y) > 0.04) {
        pts.push({ x: p.x, y: p.y });
      }
    }
    if (pts.length < 4) return pts;

    // Detect sharp corner apices (local minima of turn cosine) before smoothing so crisp 90-deg corners stay sharp
    // without locking adjacent 1px staircase steps next to the corner.
    const n = pts.length;
    const isCorner = new Uint8Array(n);
    const cosArr = new Float32Array(n);
    const span = Math.min(3, Math.max(1, Math.floor(n / 10)));
    for (let i = 0; i < n; i++) {
      const pPrev = pts[(i - span + n) % n];
      const pCur = pts[i];
      const pNext = pts[(i + span) % n];
      const v1x = pCur.x - pPrev.x, v1y = pCur.y - pPrev.y;
      const v2x = pNext.x - pCur.x, v2y = pNext.y - pCur.y;
      const l1 = Math.hypot(v1x, v1y) || 1;
      const l2 = Math.hypot(v2x, v2y) || 1;
      cosArr[i] = (v1x * v2x + v1y * v2y) / (l1 * l2);
    }
    for (let i = 0; i < n; i++) {
      const c = cosArr[i];
      if (c < 0.72 && c <= cosArr[(i - 1 + n) % n] && c <= cosArr[(i + 1) % n]) {
        isCorner[i] = 1;
      }
    }

    // 2 passes of shrink-free Taubin smoothing (lambda = 0.45, mu = -0.47) in flat Float32Arrays
    let ax = new Float32Array(n), ay = new Float32Array(n);
    let bx = new Float32Array(n), by = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      ax[i] = pts[i].x;
      ay[i] = pts[i].y;
    }
    const weights = [0.45, -0.47, 0.45, -0.47];
    for (let pass = 0; pass < 4; pass++) {
      const w = weights[pass];
      for (let i = 0; i < n; i++) {
        if (isCorner[i]) {
          bx[i] = ax[i];
          by[i] = ay[i];
        } else {
          const iPrev = (i - 1 + n) % n;
          const iNxt = (i + 1) % n;
          const mx = 0.5 * (ax[iPrev] + ax[iNxt]);
          const my = 0.5 * (ay[iPrev] + ay[iNxt]);
          bx[i] = ax[i] + w * (mx - ax[i]);
          by[i] = ay[i] + w * (my - ay[i]);
        }
      }
      const tx = ax; ax = bx; bx = tx;
      const ty = ay; ay = by; by = ty;
    }
    for (let i = 0; i < n; i++) {
      pts[i].x = ax[i];
      pts[i].y = ay[i];
    }

    // Simplify nearly collinear runs (reduces straight stem vertex count while preserving smooth curves)
    return simplifyClosedPolygon(pts, isCorner, 0.38);
  }

  function simplifyClosedPolygon(pts, isCorner, eps) {
    const n = pts.length;
    if (n <= 6) return pts;
    const keep = new Uint8Array(n);

    // Anchor at sharp corners or extreme X/Y points
    let minXIdx = 0, maxXIdx = 0;
    for (let i = 0; i < n; i++) {
      if (isCorner[i]) keep[i] = 1;
      if (pts[i].x < pts[minXIdx].x) minXIdx = i;
      if (pts[i].x > pts[maxXIdx].x) maxXIdx = i;
    }
    keep[minXIdx] = 1;
    keep[maxXIdx] = 1;

    const anchors = [];
    for (let i = 0; i < n; i++) {
      if (keep[i]) anchors.push(i);
    }
    if (anchors.length < 2) {
      anchors.push(0, Math.floor(n / 2));
      keep[0] = 1;
      keep[Math.floor(n / 2)] = 1;
    }

    const epsSq = eps * eps;
    const rdpRange = (startIdx, endIdx) => {
      const count = (endIdx - startIdx + n) % n;
      if (count <= 1) return;
      const a = pts[startIdx];
      const b = pts[endIdx];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lenSq = dx * dx + dy * dy;
      let maxDistSq = -1;
      let splitIdx = -1;

      for (let step = 1; step < count; step++) {
        const idx = (startIdx + step) % n;
        const p = pts[idx];
        let dSq;
        if (lenSq < 1e-9) {
          dSq = (p.x - a.x) * (p.x - a.x) + (p.y - a.y) * (p.y - a.y);
        } else {
          let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
          t = t < 0 ? 0 : (t > 1 ? 1 : t);
          const px = a.x + t * dx;
          const py = a.y + t * dy;
          dSq = (p.x - px) * (p.x - px) + (p.y - py) * (p.y - py);
        }
        if (dSq > maxDistSq) {
          maxDistSq = dSq;
          splitIdx = idx;
        }
      }

      if (maxDistSq > epsSq && splitIdx !== -1) {
        keep[splitIdx] = 1;
        rdpRange(startIdx, splitIdx);
        rdpRange(splitIdx, endIdx);
      }
    };

    for (let a = 0; a < anchors.length; a++) {
      rdpRange(anchors[a], anchors[(a + 1) % anchors.length]);
    }

    const out = [];
    for (let i = 0; i < n; i++) {
      if (keep[i]) out.push(pts[i]);
    }
    return out.length >= 3 ? out : pts;
  }

  // =========================================================================
  // 3. OUTER / HOLE HIERARCHY & EAR-CLIPPING TRIANGULATION WITH HOLE BRIDGING
  // =========================================================================
  function pointInPolygon(px, py, poly) {
    let inside = false;
    const n = poly.length;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      const intersect = ((yi > py) !== (yj > py)) &&
        (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-12) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function buildContourTrees(loops) {
    // In our Marching Squares convention:
    // area < 0 ? Wait: let's verify empirically via sign of largest-area loop!
    // The outermost bounding loop of any glyph MUST enclose all interior holes and have the largest |area|.
    if (!loops || loops.length === 0) return [];
    let maxAbs = -1;
    let outerSign = 1;
    for (let i = 0; i < loops.length; i++) {
      const absA = Math.abs(loops[i].area);
      if (absA > maxAbs) {
        maxAbs = absA;
        outerSign = loops[i].area >= 0 ? 1 : -1;
      }
    }

    const outers = [];
    const holes = [];
    for (let i = 0; i < loops.length; i++) {
      const lp = loops[i];
      // Normalize so outers are always clockwise in Y-down (area > 0) and holes are counter-clockwise (area < 0)
      let pts = lp.pts;
      let area = lp.area;
      const isOuter = (area * outerSign) > 0;
      if (isOuter && area < 0) {
        pts = pts.slice().reverse();
        area = -area;
      } else if (!isOuter && area > 0) {
        pts = pts.slice().reverse();
        area = -area;
      }
      if (isOuter) {
        outers.push({ outer: pts, area: Math.abs(area), holes: [] });
      } else {
        holes.push({ pts, area: Math.abs(area) });
      }
    }

    for (let h = 0; h < holes.length; h++) {
      const hole = holes[h];
      const probe = hole.pts[0];
      let bestOuter = null;
      let bestArea = INF;
      for (let o = 0; o < outers.length; o++) {
        const cand = outers[o];
        if (cand.area > hole.area && cand.area < bestArea && pointInPolygon(probe.x, probe.y, cand.outer)) {
          bestOuter = cand;
          bestArea = cand.area;
        }
      }
      if (bestOuter) {
        bestOuter.holes.push(hole.pts);
      }
    }
    return outers;
  }

  function cross2D(ax, ay, bx, by, cx, cy) {
    return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  }

  function pointInTri(px, py, ax, ay, bx, by, cx, cy) {
    const c1 = cross2D(ax, ay, bx, by, px, py);
    const c2 = cross2D(bx, by, cx, cy, px, py);
    const c3 = cross2D(cx, cy, ax, ay, px, py);
    return c1 >= -1e-7 && c2 >= -1e-7 && c3 >= -1e-7;
  }

  // Merge holes into outer polygon via rightmost-vertex ray bridges (Eberly) and ear-clip.
  // Returns { flatPts: Array<{x,y}>, triIndices: Uint32Array } where flatPts starts with
  // outer[0..nO-1], followed by hole0[0..nH0-1], hole1[...], etc. (no duplicate vertices needed!).
  function triangulatePolygonWithHoles(outerPts, holeLoops) {
    const flatPts = [];
    // Build working ring of { x, y, origIdx }
    let ring = [];
    for (let i = 0; i < outerPts.length; i++) {
      const idx = flatPts.length;
      flatPts.push(outerPts[i]);
      ring.push({ x: outerPts[i].x, y: outerPts[i].y, origIdx: idx });
    }

    if (holeLoops && holeLoops.length > 0) {
      // Prepare holes with rightmost vertex info and sort by maxX descending
      const preppedHoles = holeLoops.map(hPts => {
        const hRing = [];
        let maxX = -INF;
        let maxIdx = 0;
        for (let i = 0; i < hPts.length; i++) {
          const origIdx = flatPts.length;
          flatPts.push(hPts[i]);
          hRing.push({ x: hPts[i].x, y: hPts[i].y, origIdx });
          if (hPts[i].x > maxX) {
            maxX = hPts[i].x;
            maxIdx = i;
          }
        }
        return { hRing, maxX, maxIdx };
      });

      preppedHoles.sort((a, b) => b.maxX - a.maxX);

      for (let hi = 0; hi < preppedHoles.length; hi++) {
        const { hRing, maxIdx } = preppedHoles[hi];
        const mPt = hRing[maxIdx];
        const bridgeIdx = findHoleBridgeIndex(ring, mPt);
        if (bridgeIdx < 0) continue;

        const nextRing = [];
        for (let i = 0; i <= bridgeIdx; i++) nextRing.push(ring[i]);
        for (let i = 0; i < hRing.length; i++) {
          nextRing.push(hRing[(maxIdx + i) % hRing.length]);
        }
        nextRing.push(hRing[maxIdx]);
        nextRing.push(ring[bridgeIdx]);
        for (let i = bridgeIdx + 1; i < ring.length; i++) nextRing.push(ring[i]);
        ring = nextRing;
      }
    }

    const tris = earClipRing(ring);
    return { flatPts, triIndices: tris };
  }

  function findHoleBridgeIndex(ring, mPt) {
    const n = ring.length;
    const mx = mPt.x, my = mPt.y;
    let bestIx = INF;
    let edgeStart = -1;

    for (let i = 0; i < n; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % n];
      if ((a.y > my) === (b.y > my)) continue;
      const ix = a.x + ((my - a.y) * (b.x - a.x)) / ((b.y - a.y) || 1e-12);
      if (ix >= mx - 1e-6 && ix < bestIx) {
        bestIx = ix;
        edgeStart = i;
      }
    }

    if (edgeStart === -1) {
      // Fallback: nearest ring vertex to mPt
      let bestDist = INF;
      let bestI = 0;
      for (let i = 0; i < n; i++) {
        const d = (ring[i].x - mx) * (ring[i].x - mx) + (ring[i].y - my) * (ring[i].y - my);
        if (d < bestDist) { bestDist = d; bestI = i; }
      }
      return bestI;
    }

    const a = ring[edgeStart];
    const b = ring[(edgeStart + 1) % n];
    let candIdx = a.x >= b.x ? edgeStart : ((edgeStart + 1) % n);
    const pCand = ring[candIdx];
    if (Math.abs(mx - bestIx) < 1e-6) return candIdx;

    // Check if any reflex vertex of ring lies inside triangle (M, I, P)
    let bestAngle = INF;
    let chosen = candIdx;
    const triAx = mx, triAy = my;
    const triBx = bestIx, triBy = my;
    const triCx = pCand.x, triCy = pCand.y;
    const orient = cross2D(triAx, triAy, triBx, triBy, triCx, triCy);

    for (let i = 0; i < n; i++) {
      const r = ring[i];
      if (r.x < mx || r.x > Math.max(bestIx, triCx)) continue;
      const prev = ring[(i - 1 + n) % n];
      const next = ring[(i + 1) % n];
      // Reflex in Y-down CW polygon means cross2D(prev, r, next) < 0
      if (cross2D(prev.x, prev.y, r.x, r.y, next.x, next.y) >= 0) continue;
      const inside = orient >= 0
        ? pointInTri(r.x, r.y, triAx, triAy, triBx, triBy, triCx, triCy)
        : pointInTri(r.x, r.y, triAx, triAy, triCx, triCy, triBx, triBy);
      if (inside) {
        const dx = r.x - mx;
        const dy = Math.abs(r.y - my);
        const angle = Math.atan2(dy, Math.max(1e-9, dx));
        if (angle < bestAngle) {
          bestAngle = angle;
          chosen = i;
        }
      }
    }
    return chosen;
  }

  function earClipRing(ring) {
    const verts = ring.slice();
    // Remove adjacent zero-length duplicates
    for (let i = verts.length - 1; i >= 0; i--) {
      const a = verts[i];
      const b = verts[(i + 1) % verts.length];
      if (Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6) {
        verts.splice(i, 1);
      }
    }
    const tris = [];
    let guard = verts.length * verts.length + 32;
    let passMode = 0; // 0 = strict ear, 1 = relaxed epsilon, 2 = emergency fan

    while (verts.length > 3 && guard-- > 0) {
      const m = verts.length;
      let earFound = false;
      for (let i = 0; i < m; i++) {
        const prev = verts[(i - 1 + m) % m];
        const cur = verts[i];
        const next = verts[(i + 1) % m];
        const area2 = cross2D(prev.x, prev.y, cur.x, cur.y, next.x, next.y);
        const minConvex = passMode === 0 ? 1e-6 : (passMode === 1 ? -1e-4 : -INF);
        if (area2 <= minConvex) continue;

        if (passMode < 2 && area2 > 1e-8) {
          let hasPointInside = false;
          for (let j = 0; j < m; j++) {
            const p = verts[j];
            if (p.origIdx === prev.origIdx || p.origIdx === cur.origIdx || p.origIdx === next.origIdx) continue;
            if (pointInTri(p.x, p.y, prev.x, prev.y, cur.x, cur.y, next.x, next.y)) {
              // Ensure vertex is not merely touching on a bridge seam with outgoing edges outside
              const dPrev = (p.x - prev.x) * (p.x - prev.x) + (p.y - prev.y) * (p.y - prev.y);
              const dCur = (p.x - cur.x) * (p.x - cur.x) + (p.y - cur.y) * (p.y - cur.y);
              const dNext = (p.x - next.x) * (p.x - next.x) + (p.y - next.y) * (p.y - next.y);
              if (dPrev > 1e-7 && dCur > 1e-7 && dNext > 1e-7) {
                hasPointInside = true;
                break;
              }
            }
          }
          if (hasPointInside) continue;
        }

        if (prev.origIdx !== cur.origIdx && cur.origIdx !== next.origIdx && next.origIdx !== prev.origIdx) {
          tris.push(prev.origIdx, cur.origIdx, next.origIdx);
        }
        verts.splice(i, 1);
        earFound = true;
        passMode = 0;
        break;
      }
      if (!earFound) {
        if (passMode < 2) passMode++;
        else break;
      }
    }

    if (verts.length === 3) {
      const a = verts[0], b = verts[1], c = verts[2];
      if (a.origIdx !== b.origIdx && b.origIdx !== c.origIdx && c.origIdx !== a.origIdx) {
        tris.push(a.origIdx, b.origIdx, c.origIdx);
      }
    }
    return new Uint32Array(tris);
  }

  // =========================================================================
  // 4. SDF-CLAMPED SAFE MITER OFFSET & MULTI-BEVEL PROFILE EXTRUSION
  // =========================================================================
  function sampleSdfBilinear(sdf, W, H, x, y) {
    const gx = Math.max(0, Math.min(W - 1.001, x - 0.5));
    const gy = Math.max(0, Math.min(H - 1.001, y - 0.5));
    const ix = gx | 0;
    const iy = gy | 0;
    const fx = gx - ix;
    const fy = gy - iy;
    const r0 = iy * W + ix;
    const r1 = (iy + 1) * W + ix;
    const v00 = sdf[r0];
    const v10 = sdf[r0 + 1];
    const v01 = sdf[r1];
    const v11 = sdf[r1 + 1];
    return (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy;
  }

  // Compute miter inward offset vectors & local SDF-safe maximum bevel inset per loop vertex
  function computeLoopBevelBasis(loopPts, sdf, W, H, maxInsetRefPx) {
    const n = loopPts.length;
    const edgeNx = new Float32Array(n); // Outward 2D normal X
    const edgeNy = new Float32Array(n); // Outward 2D normal Y
    const edgeLen = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      const a = loopPts[i];
      const b = loopPts[(i + 1) % n];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1e-6;
      edgeLen[i] = len;
      // Outward normal in Y-down CW loop: (dy, -dx) / len
      edgeNx[i] = dy / len;
      edgeNy[i] = -dx / len;
    }

    const miterInX = new Float32Array(n);
    const miterInY = new Float32Array(n);
    const smoothOutNx = new Float32Array(n);
    const smoothOutNy = new Float32Array(n);
    const isSharp = new Uint8Array(n);
    const safeInset = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      const iPrev = (i - 1 + n) % n;
      const n0x = edgeNx[iPrev], n0y = edgeNy[iPrev];
      const n1x = edgeNx[i], n1y = edgeNy[i];
      const dot = n0x * n1x + n0y * n1y;
      if (dot < SHARP_CORNER_COS) isSharp[i] = 1;

      let sx = n0x + n1x;
      let sy = n0y + n1y;
      let sLen = Math.hypot(sx, sy);
      if (sLen < 1e-5) {
        sx = -n0y;
        sy = n0x;
        sLen = 1;
      } else {
        sx /= sLen;
        sy /= sLen;
      }
      smoothOutNx[i] = sx;
      smoothOutNy[i] = sy;

      // Miter scale 1 / dot(bisector, edgeNormal), clamped to [0.5, 1.75] so acute tips never spike
      const proj = Math.max(0.57, sx * n1x + sy * n1y);
      const miterScale = Math.min(1.75, 1.0 / proj);
      // Inward direction is opposite of outward normal
      const ix = -sx * miterScale;
      const iy = -sy * miterScale;
      miterInX[i] = ix;
      miterInY[i] = iy;

      // Probe SDF along inward miter ray to find medial ridge before opposite stroke wall
      if (maxInsetRefPx <= 0.001) {
        safeInset[i] = 0;
      } else {
        const px = loopPts[i].x;
        const py = loopPts[i].y;
        const step = 0.5;
        let prevD = sampleSdfBilinear(sdf, W, H, px, py);
        let maxAllowed = 0;
        for (let t = step; t <= maxInsetRefPx + step; t += step) {
          const curD = sampleSdfBilinear(sdf, W, H, px + ix * t, py + iy * t);
          // Stop as soon as SDF stops growing (medial skeleton ridge of thin stroke)
          if (curD < prevD + 0.06) break;
          prevD = curD;
          maxAllowed = t;
        }
        // Also prevent adjacent vertices on short curved/corner edges from crossing (edge collapse guard)
        const adjMinLen = Math.min(edgeLen[iPrev], edgeLen[i]);
        // Only clamp by edge length on concave/converging corners where edges shrink inward
        const nextPt = loopPts[(i + 1) % n];
        const prevPt = loopPts[iPrev];
        const turnCross = cross2D(prevPt.x, prevPt.y, loopPts[i].x, loopPts[i].y, nextPt.x, nextPt.y);
        let geomCap = maxInsetRefPx;
        if (turnCross > 0.05) {
          // Convex corner shrinks inward: cap so edge doesn't invert
          geomCap = Math.min(maxInsetRefPx, Math.max(maxAllowed * 0.85, adjMinLen * 2.5));
        }
        safeInset[i] = Math.min(maxInsetRefPx, maxAllowed * 0.82, geomCap);
      }
    }

    // Smooth safeInset around the loop (3 passes) so inset varies continuously without kinks
    if (maxInsetRefPx > 0.001 && n >= 3) {
      const tmp = new Float32Array(n);
      for (let pass = 0; pass < 3; pass++) {
        for (let i = 0; i < n; i++) {
          const a = safeInset[(i - 1 + n) % n];
          const b = safeInset[i];
          const c = safeInset[(i + 1) % n];
          tmp[i] = Math.min(b, 0.25 * a + 0.5 * b + 0.25 * c);
        }
        safeInset.set(tmp);
      }
      // Edge anti-inversion clamp: ensure dot(offsetEdge, origEdge) >= 0.08 * origEdgeLen^2
      for (let iter = 0; iter < 3; iter++) {
        let changed = false;
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          const ox = loopPts[j].x - loopPts[i].x;
          const oy = loopPts[j].y - loopPts[i].y;
          const diX = miterInX[j] * safeInset[j] - miterInX[i] * safeInset[i];
          const diY = miterInY[j] * safeInset[j] - miterInY[i] * safeInset[i];
          const newDx = ox + diX;
          const newDy = oy + diY;
          const origLenSq = ox * ox + oy * oy;
          const dot = newDx * ox + newDy * oy;
          if (dot < origLenSq * 0.12) {
            safeInset[i] *= 0.78;
            safeInset[j] *= 0.78;
            changed = true;
          }
        }
        if (!changed) break;
      }
    }

    return { edgeNx, edgeNy, smoothOutNx, smoothOutNy, miterInX, miterInY, isSharp, safeInset };
  }

  // Generate bevel profile rings: returns Array<{ uInset, zFrac, slopeR, slopeZ, hardNormal }>
  // uInset in [0..1] (0 = outer side wall, 1 = inner cap boundary)
  // zFrac in [0..1] (0 = side wall front Z, 1 = front-most cap Z)
  function buildBevelProfileSteps(segments, profile) {
    const segs = Math.max(1, Math.min(8, segments | 0));
    if (profile === 'step') {
      // Stepped architectural multi-tier bevel: `segs` distinct riser+tread tiers
      const steps = [];
      for (let s = 0; s < segs; s++) {
        const u0 = s / segs;
        const u1 = (s + 1) / segs;
        const z0 = s / segs;
        const z1 = (s + 1) / segs;
        // Riser: vertical-ish outer face going forward in Z (u0 -> u0 + 0.15/segs, z0 -> z1)
        const uMid = u0 + (u1 - u0) * 0.18;
        steps.push({
          u0, z0, u1: uMid, z1,
          nRadial: 0.96, nZ: 0.28, smooth: false
        });
        // Tread: flat-ish front shelf going inward (uMid -> u1, z1 -> z1)
        steps.push({
          u0: uMid, z0: z1, u1, z1,
          nRadial: 0.18, nZ: 0.984, smooth: false
        });
      }
      return steps;
    }

    if (profile === 'concave') {
      // Inward cove arc: steep Z rise at inner cap, scooped inward curve
      const steps = [];
      for (let s = 0; s < segs; s++) {
        const a0 = (s / segs) * (Math.PI * 0.5);
        const a1 = ((s + 1) / segs) * (Math.PI * 0.5);
        const u0 = Math.sin(a0);
        const z0 = 1.0 - Math.cos(a0);
        const u1 = Math.sin(a1);
        const z1 = 1.0 - Math.cos(a1);
        // Normal of concave curve points outward + forward
        const nr0 = Math.sin(a0), nz0 = Math.cos(a0);
        const nr1 = Math.sin(a1), nz1 = Math.cos(a1);
        steps.push({
          u0, z0, u1, z1,
          nr0, nz0, nr1, nz1,
          smooth: segs >= 3
        });
      }
      return steps;
    }

    if (profile === 'chamfer' || segs === 1) {
      // Linear chamfer divided into `segs` bands (1 band = classic 45-degree chamfer)
      const steps = [];
      const invSqrt2 = Math.SQRT1_2;
      for (let s = 0; s < segs; s++) {
        steps.push({
          u0: s / segs,
          z0: s / segs,
          u1: (s + 1) / segs,
          z1: (s + 1) / segs,
          nRadial: invSqrt2,
          nZ: invSqrt2,
          smooth: false
        });
      }
      return steps;
    }

    // Default 'round': convex quarter-circle arc divided into `segs` smooth segments
    const steps = [];
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * (Math.PI * 0.5);
      const a1 = ((s + 1) / segs) * (Math.PI * 0.5);
      const u0 = 1.0 - Math.cos(a0);
      const z0 = Math.sin(a0);
      const u1 = 1.0 - Math.cos(a1);
      const z1 = Math.sin(a1);
      const nr0 = Math.cos(a0), nz0 = Math.sin(a0);
      const nr1 = Math.cos(a1), nz1 = Math.sin(a1);
      steps.push({
        u0, z0, u1, z1,
        nr0, nz0, nr1, nz1,
        smooth: segs >= 3
      });
    }
    return steps;
  }

  // =========================================================================
  // 5. PER-GLYPH CONTOUR EXTRACTION & 3D MESH GENERATION (REF_FONT_PX SPACE)
  // =========================================================================
  function getOrExtractGlyphContours(fontStyle, fontWeight, fontFamily, ch) {
    const key = `${fontStyle}|${fontWeight}|${fontFamily}|${ch}`;
    const cached = _glyphContourCache.get(key);
    if (cached) return cached;

    if (!ensure2DContexts()) return null;
    const fontStr = `${fontStyle} ${fontWeight} ${REF_FONT_PX}px ${fontFamily}`;
    _measureCtx.font = fontStr;
    const metrics = _measureCtx.measureText(ch);
    const advW = Math.max(1, metrics.width || REF_FONT_PX * 0.35);

    if (!ch || /^\s+$/.test(ch)) {
      const spaceEntry = { isSpace: true, advW, trees: [] };
      _glyphContourCache.set(key, spaceEntry);
      return spaceEntry;
    }

    const leftOverhang = Math.max(0, Math.ceil(metrics.actualBoundingBoxLeft || REF_FONT_PX * 0.25));
    const rightOverhang = Math.max(Math.ceil(advW), Math.ceil(metrics.actualBoundingBoxRight || advW + REF_FONT_PX * 0.25));
    const gw = Math.max(16, Math.min(1024, leftOverhang + rightOverhang + GLYPH_PAD * 2));
    const gh = Math.max(16, Math.min(1024, Math.ceil(REF_FONT_PX * 1.65) + GLYPH_PAD * 2));

    if (_rasterCanvas.width < gw) _rasterCanvas.width = gw;
    if (_rasterCanvas.height < gh) _rasterCanvas.height = gh;

    _rasterCtx.setTransform(1, 0, 0, 1, 0, 0);
    _rasterCtx.clearRect(0, 0, gw, gh);
    _rasterCtx.font = fontStr;
    _rasterCtx.textBaseline = 'middle';
    _rasterCtx.fillStyle = '#ffffff';

    // Draw glyph centered horizontally around ox + advW/2, vertically at oy = gh/2
    const drawOriginX = GLYPH_PAD + leftOverhang;
    const centerX = drawOriginX + advW * 0.5;
    const centerY = gh * 0.5;
    _rasterCtx.fillText(ch, drawOriginX, centerY);

    const imgData = _rasterCtx.getImageData(0, 0, gw, gh);
    const sdf = computeSubpixelSdf(imgData.data, gw, gh);
    const loops = extractClosedLoopsFromSdf(sdf, gw, gh);
    const trees = buildContourTrees(loops);

    if (_glyphContourCache.size > 512) {
      const firstKey = _glyphContourCache.keys().next().value;
      _glyphContourCache.delete(firstKey);
    }

    const entry = {
      isSpace: trees.length === 0,
      advW,
      trees,
      sdf,
      gw,
      gh,
      centerX,
      centerY
    };
    _glyphContourCache.set(key, entry);
    return entry;
  }

  function getOrBuildCopyVariantContours(glyph, fontKey, expandRefPx, outline, outlineWidthRefPx) {
    const halfOutW = outline ? Math.max(0.75, outlineWidthRefPx * 0.5) : 0;
    const maxSafeExp = Math.max(4, GLYPH_PAD - 3 - halfOutW);
    const effExpand = Math.max(-24, Math.min(maxSafeExp, expandRefPx));
    if (!outline && Math.abs(effExpand) < 0.04) {
      return { trees: glyph.trees, field: glyph.sdf, effExpand: 0 };
    }
    const varKey = `${fontKey}|${effExpand.toFixed(2)}|${outline ? 1 : 0}|${outline ? outlineWidthRefPx.toFixed(2) : '0'}`;
    const cached = _glyphVariantCache.get(varKey);
    if (cached) return cached;

    const total = glyph.gw * glyph.gh;
    const field = new Float32Array(total);
    const baseSdf = glyph.sdf;
    if (outline) {
      for (let i = 0; i < total; i++) {
        field[i] = halfOutW - Math.abs(baseSdf[i] + effExpand);
      }
    } else {
      for (let i = 0; i < total; i++) {
        field[i] = baseSdf[i] + effExpand;
      }
    }

    const loops = extractClosedLoopsFromSdf(field, glyph.gw, glyph.gh);
    const trees = buildContourTrees(loops);

    if (_glyphVariantCache.size > 384) {
      const firstKey = _glyphVariantCache.keys().next().value;
      _glyphVariantCache.delete(firstKey);
    }
    const res = { trees, field, effExpand };
    _glyphVariantCache.set(varKey, res);
    return res;
  }

  function getOrBuildGlyphCapData(glyph, fontKey, variant, bevelRefPx, hasBevel, dualBevel) {
    const capKey = `${fontKey}|${variant.effExpand.toFixed(2)}|${variant.field === glyph.sdf ? 0 : 1}|${variant.trees.length}|${hasBevel ? bevelRefPx.toFixed(2) : '0'}|${dualBevel ? 1 : 0}`;
    // Include exact variant identity via WeakMap/key so outline changes never collide
    const cached = _glyphCapCache.get(capKey);
    if (cached && cached.variantField === variant.field) return cached.treeCaps;

    const cx = glyph.centerX;
    const cy = glyph.centerY;
    const treeCaps = new Array(variant.trees.length);

    for (let ti = 0; ti < variant.trees.length; ti++) {
      const tree = variant.trees[ti];
      const allLoops = [tree.outer].concat(tree.holes);
      const loopBases = new Array(allLoops.length);
      const frontCapLoops = new Array(allLoops.length);
      const backCapLoops = new Array(allLoops.length);

      for (let li = 0; li < allLoops.length; li++) {
        const pts = allLoops[li];
        const basis = computeLoopBevelBasis(pts, variant.field, glyph.gw, glyph.gh, bevelRefPx);
        loopBases[li] = basis;
        const n = pts.length;
        const fPts = new Array(n);
        const bPts = dualBevel ? fPts : new Array(n);
        for (let i = 0; i < n; i++) {
          const bx = pts[i].x - cx;
          const by = pts[i].y - cy;
          const inset = hasBevel ? basis.safeInset[i] : 0;
          fPts[i] = {
            x: bx + basis.miterInX[i] * inset,
            y: by + basis.miterInY[i] * inset
          };
          if (!dualBevel) {
            bPts[i] = { x: bx, y: by };
          }
        }
        frontCapLoops[li] = fPts;
        backCapLoops[li] = bPts;
      }

      const frontTri = triangulatePolygonWithHoles(frontCapLoops[0], frontCapLoops.slice(1));
      const fFlat = frontTri.flatPts;
      const fIdx = frontTri.triIndices;

      let bFlat = fFlat;
      let bIdx = fIdx;
      if (!dualBevel) {
        if (!hasBevel) {
          bFlat = fFlat;
          bIdx = fIdx;
        } else {
          const backTri = triangulatePolygonWithHoles(backCapLoops[0], backCapLoops.slice(1));
          bFlat = backTri.flatPts;
          bIdx = backTri.triIndices;
        }
      }

      treeCaps[ti] = { allLoops, loopBases, fFlat, fIdx, bFlat, bIdx };
    }

    if (_glyphCapCache.size > 384) {
      const firstKey = _glyphCapCache.keys().next().value;
      _glyphCapCache.delete(firstKey);
    }
    _glyphCapCache.set(capKey, { variantField: variant.field, treeCaps });
    return treeCaps;
  }

  // Build single Bevel Copy glyph mesh in REF_FONT_PX X/Y/Z units centered at (0, 0, 0),
  // decoupled from zOffset and rawTotalZ so scrubbing one bevel copy never invalidates sibling copies!
  function getOrBuildGlyphCopy3DMesh(fontStyle, fontWeight, fontFamily, ch, fontScaleToNat, copyCfg) {
    const glyph = getOrExtractGlyphContours(fontStyle, fontWeight, fontFamily, ch);
    if (!glyph || glyph.isSpace || glyph.trees.length === 0) {
      return { isSpace: true, advNat: glyph ? glyph.advW * fontScaleToNat : 0 };
    }

    const invFontScale = 1.0 / Math.max(0.01, fontScaleToNat);
    const bevelRefPx = copyCfg.bevelSize * invFontScale;
    const extrudeRefPx = copyCfg.extrude * invFontScale;
    const expandRefPx = copyCfg.expand * invFontScale;
    const outline = Boolean(copyCfg.outline);
    const outlineWRefPx = copyCfg.outlineWidth * invFontScale;
    const bevelSegments = copyCfg.segments;
    const bevelProfile = copyCfg.profile;
    const bevelSide = copyCfg.side;

    const hasBevel = bevelRefPx > 0.05;
    const dualBevel = hasBevel && bevelSide === 'both';
    const copySpanZRefPx = Math.max(0.4, extrudeRefPx + (hasBevel ? (dualBevel ? bevelRefPx * 2 : bevelRefPx) : 0));

    const fontKey = `${fontStyle}|${fontWeight}|${fontFamily}|${ch}`;
    const meshKey = `${fontKey}|${extrudeRefPx.toFixed(2)}|${bevelRefPx.toFixed(2)}|${expandRefPx.toFixed(2)}|${outline ? 1 : 0}|${outline ? outlineWRefPx.toFixed(2) : '0'}|${bevelSegments}|${bevelProfile}|${bevelSide}`;
    const cached = _glyphMeshCache.get(meshKey);
    if (cached) return cached;

    const variant = getOrBuildCopyVariantContours(glyph, fontKey, expandRefPx, outline, outlineWRefPx);
    if (!variant.trees || variant.trees.length === 0) {
      return { isSpace: true, advNat: glyph.advW * fontScaleToNat };
    }

    const treeCaps = getOrBuildGlyphCapData(glyph, fontKey, variant, bevelRefPx, hasBevel, dualBevel);

    const halfCopyZ = copySpanZRefPx * 0.5;
    const zFrontCap = halfCopyZ;
    const zFrontSide = hasBevel ? (zFrontCap - bevelRefPx) : zFrontCap;
    const zBackCap = -halfCopyZ;
    const zBackSide = dualBevel ? (zBackCap + bevelRefPx) : zBackCap;
    const hasSideWall = (zFrontSide - zBackSide) > 1e-4;

    const bevelSteps = hasBevel ? buildBevelProfileSteps(bevelSegments, bevelProfile) : null;
    const numBSteps = bevelSteps ? bevelSteps.length : 0;
    const bSidesCount = (hasBevel ? 1 : 0) + (dualBevel ? 1 : 0);

    // Count exact vertices per group upfront so we write straight into exact-sized Float32Arrays (zero JS Array .push!)
    let vc0 = 0, vc1 = 0, vc2 = 0, vc3 = 0;
    for (let ti = 0; ti < treeCaps.length; ti++) {
      const tc = treeCaps[ti];
      vc0 += (tc.fIdx.length - (tc.fIdx.length % 3));
      vc3 += (tc.bIdx.length - (tc.bIdx.length % 3));
      for (let li = 0; li < tc.allLoops.length; li++) {
        const n = tc.allLoops[li].length;
        if (hasSideWall) vc2 += n * 6;
        if (numBSteps > 0) vc1 += n * 6 * numBSteps * bSidesCount;
      }
    }

    const pos0 = new Float32Array(vc0 * 3), norm0 = new Float32Array(vc0 * 3);
    const pos1 = new Float32Array(vc1 * 3), norm1 = new Float32Array(vc1 * 3);
    const pos2 = new Float32Array(vc2 * 3), norm2 = new Float32Array(vc2 * 3);
    const pos3 = new Float32Array(vc3 * 3), norm3 = new Float32Array(vc3 * 3);
    let c0 = 0, c1 = 0, c2 = 0, c3 = 0;

    const cx = glyph.centerX;
    const cy = glyph.centerY;

    for (let ti = 0; ti < treeCaps.length; ti++) {
      const tc = treeCaps[ti];
      const { allLoops, loopBases, fFlat, fIdx, bFlat, bIdx } = tc;

      for (let li = 0; li < allLoops.length; li++) {
        const pts = allLoops[li];
        const basis = loopBases[li];
        const n = pts.length;

        if (hasSideWall) {
          for (let i = 0; i < n; i++) {
            const j = (i + 1) % n;
            const x0 = pts[i].x - cx, y0 = pts[i].y - cy;
            const x1 = pts[j].x - cx, y1 = pts[j].y - cy;
            const enx = basis.edgeNx[i], eny = basis.edgeNy[i];
            const n0x = basis.isSharp[i] ? enx : basis.smoothOutNx[i];
            const n0y = basis.isSharp[i] ? eny : basis.smoothOutNy[i];
            const n1x = basis.isSharp[j] ? enx : basis.smoothOutNx[j];
            const n1y = basis.isSharp[j] ? eny : basis.smoothOutNy[j];

            pos2[c2]     = x0; pos2[c2 + 1] = y0; pos2[c2 + 2] = zFrontSide;
            pos2[c2 + 3] = x1; pos2[c2 + 4] = y1; pos2[c2 + 5] = zFrontSide;
            pos2[c2 + 6] = x1; pos2[c2 + 7] = y1; pos2[c2 + 8] = zBackSide;
            pos2[c2 + 9] = x0; pos2[c2 + 10] = y0; pos2[c2 + 11] = zFrontSide;
            pos2[c2 + 12] = x1; pos2[c2 + 13] = y1; pos2[c2 + 14] = zBackSide;
            pos2[c2 + 15] = x0; pos2[c2 + 16] = y0; pos2[c2 + 17] = zBackSide;

            norm2[c2]     = n0x; norm2[c2 + 1] = n0y; norm2[c2 + 2] = 0;
            norm2[c2 + 3] = n1x; norm2[c2 + 4] = n1y; norm2[c2 + 5] = 0;
            norm2[c2 + 6] = n1x; norm2[c2 + 7] = n1y; norm2[c2 + 8] = 0;
            norm2[c2 + 9] = n0x; norm2[c2 + 10] = n0y; norm2[c2 + 11] = 0;
            norm2[c2 + 12] = n1x; norm2[c2 + 13] = n1y; norm2[c2 + 14] = 0;
            norm2[c2 + 15] = n0x; norm2[c2 + 16] = n0y; norm2[c2 + 17] = 0;
            c2 += 18;
          }
        }

        if (hasBevel && bevelSteps) {
          c1 = emitBevelRingsDirect(pts, basis, cx, cy, zFrontSide, bevelRefPx, +1, bevelSteps, pos1, norm1, c1);
        }
        if (dualBevel && bevelSteps) {
          c1 = emitBevelRingsDirect(pts, basis, cx, cy, zBackSide, bevelRefPx, -1, bevelSteps, pos1, norm1, c1);
        }
      }

      // Front Cap (Group 0)
      for (let t = 0; t + 2 < fIdx.length; t += 3) {
        const a = fFlat[fIdx[t]];
        const b = fFlat[fIdx[t + 1]];
        const c = fFlat[fIdx[t + 2]];
        pos0[c0]     = a.x; pos0[c0 + 1] = a.y; pos0[c0 + 2] = zFrontCap;
        pos0[c0 + 3] = c.x; pos0[c0 + 4] = c.y; pos0[c0 + 5] = zFrontCap;
        pos0[c0 + 6] = b.x; pos0[c0 + 7] = b.y; pos0[c0 + 8] = zFrontCap;
        norm0[c0 + 2] = 1; norm0[c0 + 5] = 1; norm0[c0 + 8] = 1;
        c0 += 9;
      }

      // Back Cap (Group 3)
      for (let t = 0; t + 2 < bIdx.length; t += 3) {
        const a = bFlat[bIdx[t]];
        const b = bFlat[bIdx[t + 1]];
        const c = bFlat[bIdx[t + 2]];
        pos3[c3]     = a.x; pos3[c3 + 1] = a.y; pos3[c3 + 2] = zBackCap;
        pos3[c3 + 3] = b.x; pos3[c3 + 4] = b.y; pos3[c3 + 5] = zBackCap;
        pos3[c3 + 6] = c.x; pos3[c3 + 7] = c.y; pos3[c3 + 8] = zBackCap;
        norm3[c3 + 2] = -1; norm3[c3 + 5] = -1; norm3[c3 + 8] = -1;
        c3 += 9;
      }
    }

    const groups = [
      { pos: pos0, norm: norm0, vertCount: vc0 },
      { pos: pos1, norm: norm1, vertCount: vc1 },
      { pos: pos2, norm: norm2, vertCount: vc2 },
      { pos: pos3, norm: norm3, vertCount: vc3 }
    ];

    if (_glyphMeshCache.size > 384) {
      const firstKey = _glyphMeshCache.keys().next().value;
      _glyphMeshCache.delete(firstKey);
    }

    const res = {
      isSpace: false,
      advRef: glyph.advW,
      groups
    };
    _glyphMeshCache.set(meshKey, res);
    return res;
  }

  function emitBevelRingsDirect(pts, basis, cx, cy, zStart, bevelRefPx, zDir, bevelSteps, pos, norm, cursor) {
    const n = pts.length;
    let w = cursor;
    for (let s = 0; s < bevelSteps.length; s++) {
      const st = bevelSteps[s];
      const u0 = st.u0, u1 = st.u1;
      const z0 = zStart + zDir * st.z0 * bevelRefPx;
      const z1 = zStart + zDir * st.z1 * bevelRefPx;

      const nrA = st.smooth ? st.nr0 : st.nRadial;
      const nzA = (st.smooth ? st.nz0 : st.nZ) * zDir;
      const nrB = st.smooth ? st.nr1 : st.nRadial;
      const nzB = (st.smooth ? st.nz1 : st.nZ) * zDir;

      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const bx0 = pts[i].x - cx, by0 = pts[i].y - cy;
        const bx1 = pts[j].x - cx, by1 = pts[j].y - cy;

        const ins0 = basis.safeInset[i];
        const ins1 = basis.safeInset[j];

        const p00x = bx0 + basis.miterInX[i] * (ins0 * u0);
        const p00y = by0 + basis.miterInY[i] * (ins0 * u0);
        const p10x = bx1 + basis.miterInX[j] * (ins1 * u0);
        const p10y = by1 + basis.miterInY[j] * (ins1 * u0);

        const p11x = bx1 + basis.miterInX[j] * (ins1 * u1);
        const p11y = by1 + basis.miterInY[j] * (ins1 * u1);
        const p01x = bx0 + basis.miterInX[i] * (ins0 * u1);
        const p01y = by0 + basis.miterInY[i] * (ins0 * u1);

        const enx = basis.edgeNx[i], eny = basis.edgeNy[i];
        const r0x = basis.isSharp[i] ? enx : basis.smoothOutNx[i];
        const r0y = basis.isSharp[i] ? eny : basis.smoothOutNy[i];
        const r1x = basis.isSharp[j] ? enx : basis.smoothOutNx[j];
        const r1y = basis.isSharp[j] ? eny : basis.smoothOutNy[j];

        const k0 = bevelRefPx > 1e-4 ? Math.max(0.2, ins0 / bevelRefPx) : 1.0;
        const k1 = bevelRefPx > 1e-4 ? Math.max(0.2, ins1 / bevelRefPx) : 1.0;
        const l0A = Math.hypot(nrA, nzA * k0) || 1;
        const l0B = Math.hypot(nrB, nzB * k0) || 1;
        const l1A = Math.hypot(nrA, nzA * k1) || 1;
        const l1B = Math.hypot(nrB, nzB * k1) || 1;

        const n0Ax = (r0x * nrA) / l0A, n0Ay = (r0y * nrA) / l0A, n0Az = (nzA * k0) / l0A;
        const n0Bx = (r0x * nrB) / l0B, n0By = (r0y * nrB) / l0B, n0Bz = (nzB * k0) / l0B;
        const n1Ax = (r1x * nrA) / l1A, n1Ay = (r1y * nrA) / l1A, n1Az = (nzA * k1) / l1A;
        const n1Bx = (r1x * nrB) / l1B, n1By = (r1y * nrB) / l1B, n1Bz = (nzB * k1) / l1B;

        if (zDir > 0) {
          pos[w]     = p00x; pos[w + 1] = p00y; pos[w + 2] = z0;
          pos[w + 3] = p01x; pos[w + 4] = p01y; pos[w + 5] = z1;
          pos[w + 6] = p11x; pos[w + 7] = p11y; pos[w + 8] = z1;
          pos[w + 9] = p00x; pos[w + 10] = p00y; pos[w + 11] = z0;
          pos[w + 12] = p11x; pos[w + 13] = p11y; pos[w + 14] = z1;
          pos[w + 15] = p10x; pos[w + 16] = p10y; pos[w + 17] = z0;

          norm[w]     = n0Ax; norm[w + 1] = n0Ay; norm[w + 2] = n0Az;
          norm[w + 3] = n0Bx; norm[w + 4] = n0By; norm[w + 5] = n0Bz;
          norm[w + 6] = n1Bx; norm[w + 7] = n1By; norm[w + 8] = n1Bz;
          norm[w + 9] = n0Ax; norm[w + 10] = n0Ay; norm[w + 11] = n0Az;
          norm[w + 12] = n1Bx; norm[w + 13] = n1By; norm[w + 14] = n1Bz;
          norm[w + 15] = n1Ax; norm[w + 16] = n1Ay; norm[w + 17] = n1Az;
        } else {
          pos[w]     = p00x; pos[w + 1] = p00y; pos[w + 2] = z0;
          pos[w + 3] = p10x; pos[w + 4] = p10y; pos[w + 5] = z0;
          pos[w + 6] = p11x; pos[w + 7] = p11y; pos[w + 8] = z1;
          pos[w + 9] = p00x; pos[w + 10] = p00y; pos[w + 11] = z0;
          pos[w + 12] = p11x; pos[w + 13] = p11y; pos[w + 14] = z1;
          pos[w + 15] = p01x; pos[w + 16] = p01y; pos[w + 17] = z1;

          norm[w]     = n0Ax; norm[w + 1] = n0Ay; norm[w + 2] = n0Az;
          norm[w + 3] = n1Ax; norm[w + 4] = n1Ay; norm[w + 5] = n1Az;
          norm[w + 6] = n1Bx; norm[w + 7] = n1By; norm[w + 8] = n1Bz;
          norm[w + 9] = n0Ax; norm[w + 10] = n0Ay; norm[w + 11] = n0Az;
          norm[w + 12] = n1Bx; norm[w + 13] = n1By; norm[w + 14] = n1Bz;
          norm[w + 15] = n0Bx; norm[w + 16] = n0By; norm[w + 17] = n0Bz;
        }
        w += 18;
      }
    }
    return w;
  }

  // =========================================================================
  // 6. STATIC LAYER VBO ASSEMBLY & ZERO-ALLOCATION GPU PER-GLYPH DISPATCH
  // =========================================================================
  function isStaticGeomMatch(entry, rawLayer, tp) {
    if (!entry || !entry.geom) return false;
    if (entry.invalGen !== (rawLayer._text3dInvalGen || 0)) return false;
    const textVal = (tp.text !== undefined && tp.text !== null && tp.text !== '') ? tp.text : 'Text';
    if (textVal !== entry.rawText) return false;
    if ((tp.fontStyle || 'normal') !== entry.fontStyle) return false;
    if ((tp.fontWeight !== undefined ? tp.fontWeight : '700') !== entry.rawFontWeight) return false;
    if ((tp.fontFamily || 'Cal Sans, Inter, sans-serif') !== entry.fontFamily) return false;
    if ((Number(tp.fontSize) || 64) !== entry.rawFontSize) return false;
    if ((Number(tp.letterSpacing) || 0) !== entry.letterSpacing) return false;
    if ((Number(tp.lineHeight) || 1.2) !== entry.lineHeightRatio) return false;
    if ((tp.textAlign || 'center') !== entry.textAlign) return false;
    if ((tp.animTarget || 'character') !== entry.animTarget) return false;

    const count = Math.max(1, Math.min(MAX_BEVEL_COPIES, Math.round(Number(tp.bevelCopies) || 1)));
    if (count !== entry.bevelCopies) return false;

    const rawList = Array.isArray(tp.bevels) ? tp.bevels : null;
    const snapNum = entry.bevelSnapNum;
    const snapProf = entry.bevelSnapProf;
    const snapSide = entry.bevelSnapSide;

    for (let i = 0; i < count; i++) {
      const rb = rawList ? rawList[i] : null;
      const o = i * 7;
      if (rb && typeof rb === 'object') {
        if ((Number(rb.extrude) || 0) !== snapNum[o]) return false;
        if ((Number(rb.bevelSize) || 0) !== snapNum[o + 1]) return false;
        if ((Number(rb.expand) || 0) !== snapNum[o + 2]) return false;
        if ((Number(rb.zOffset) || 0) !== snapNum[o + 3]) return false;
        if ((rb.outline ? 1 : 0) !== snapNum[o + 4]) return false;
        if ((Number(rb.outlineWidth) || 0) !== snapNum[o + 5]) return false;
        if ((Number(rb.segments) || 0) !== snapNum[o + 6]) return false;
        if ((rb.profile || '') !== snapProf[i]) return false;
        if ((rb.side || '') !== snapSide[i]) return false;
      } else {
        if (snapNum[o] !== -999999) return false;
        if (i === 0) {
          if ((Number(tp.extrudeDepth) || 0) !== entry.legacyExtrude) return false;
          if ((Number(tp.bevelSize) || 0) !== entry.legacyBevelSize) return false;
          if ((Number(tp.bevelSegments) || 0) !== entry.legacySegments) return false;
          if ((tp.bevelProfile || 'round') !== entry.legacyProfile) return false;
          if ((tp.bevelSide || 'both') !== entry.legacySide) return false;
        }
      }
    }
    return true;
  }

  function getOrBuildStaticTextGeometry(layer) {
    if (!ensure2DContexts()) return null;
    const rawLayer = (layer && layer._rawLayer) || layer;
    const tp = (rawLayer && rawLayer.textProps) || (layer && layer.textProps) || {};

    const existing = _layerMeshCache.get(rawLayer);
    if (isStaticGeomMatch(existing, rawLayer, tp)) {
      return existing.geom;
    }

    const textEngine = global.FishTextEngine;
    const rawText = (tp.text !== undefined && tp.text !== null && tp.text !== '') ? tp.text : 'Text';
    const textStr = String(rawText).length > 0 ? String(rawText) : 'Text';
    const rawFontSize = Number(tp.fontSize) || 64;
    const baseFontSize = Math.max(8, rawFontSize);
    const fontStyle = tp.fontStyle || 'normal';
    const rawFontWeight = tp.fontWeight !== undefined ? tp.fontWeight : '700';
    const fontWeight = String(rawFontWeight || '700');
    const fontFamily = tp.fontFamily || 'Cal Sans, Inter, sans-serif';
    const letterSpacing = Number(tp.letterSpacing) || 0;
    const lineHeightRatio = Number(tp.lineHeight) || 1.2;
    const textAlign = tp.textAlign || 'center';
    const animTarget = tp.animTarget || 'character';

    const t3d = getText3DParams(rawLayer);
    const numCopies = t3d.bevelCopies;
    const rawTotalZ = Math.max(1, t3d.rawTotalZ);
    const invRawZ = 1.0 / rawTotalZ;

    const nat = (textEngine && typeof textEngine.getNaturalSize === 'function')
      ? textEngine.getNaturalSize(rawLayer)
      : { width: 320, height: 100 };
    const natW = Math.max(1, nat.width);
    const natH = Math.max(1, nat.height);
    const invNatW = 1.0 / natW;
    const invNatH = 1.0 / natH;

    const fontStrNat = `${fontStyle} ${fontWeight} ${baseFontSize}px ${fontFamily}`;
    _measureCtx.font = fontStrNat;
    const lines = textStr.split('\n');
    const lineH = baseFontSize * lineHeightRatio;
    const totalLinesH = lines.length * lineH;
    const startY = -(totalLinesH * 0.5) + (lineH * 0.5);

    let maxLineW = 0;
    const lineCharWidths = new Array(lines.length);
    const lineTotalWidths = new Float64Array(lines.length);
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      const cwArr = new Float64Array(line.length);
      let tw = 0;
      for (let ci = 0; ci < line.length; ci++) {
        const cw = _measureCtx.measureText(line[ci]).width + letterSpacing;
        cwArr[ci] = cw;
        tw += cw;
      }
      lineCharWidths[li] = cwArr;
      lineTotalWidths[li] = tw;
      if (tw > maxLineW) maxLineW = tw;
    }

    const fullText = lines.join('');
    const totalChars = fullText.length || 1;
    const unitIndexByChar = new Int32Array(totalChars);
    let totalUnits = totalChars;
    if (animTarget === 'line') {
      let idx = 0;
      for (let li = 0; li < lines.length; li++) {
        for (let ci = 0; ci < lines[li].length; ci++) unitIndexByChar[idx++] = li;
      }
      totalUnits = lines.length;
    } else if (animTarget === 'word') {
      let wCount = 0;
      let prevWs = false;
      let idx = 0;
      for (let li = 0; li < lines.length; li++) {
        if (li > 0 && !prevWs) { wCount++; prevWs = true; }
        const line = lines[li];
        for (let ci = 0; ci < line.length; ci++) {
          const ws = /\s/.test(line[ci]);
          if (ws && !prevWs) wCount++;
          prevWs = ws;
          unitIndexByChar[idx++] = wCount;
        }
      }
      totalUnits = (totalChars > 0 ? unitIndexByChar[totalChars - 1] : 0) + 1;
    } else {
      for (let i = 0; i < totalChars; i++) unitIndexByChar[i] = i;
    }

    const fontScaleToNat = baseFontSize / REF_FONT_PX;
    const glyphSpecs = [];
    let totalVerts = 0;
    let globalCharIdx = 0;

    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      const cwArr = lineCharWidths[li];
      const lineW = lineTotalWidths[li];
      const curY = startY + li * lineH;
      let curX = -lineW * 0.5;
      if (textAlign === 'left') curX = -maxLineW * 0.5;
      else if (textAlign === 'right') curX = maxLineW * 0.5 - lineW;

      for (let ci = 0; ci < line.length; ci++) {
        const ch = line[ci];
        const chW = cwArr[ci];
        const charIndex = globalCharIdx++;

        const copyMeshes = [];
        let glyphVertTotal = 0;
        for (let ck = 0; ck < numCopies; ck++) {
          const gm = getOrBuildGlyphCopy3DMesh(
            fontStyle, fontWeight, fontFamily, ch,
            fontScaleToNat, t3d.bevels[ck]
          );
          if (gm && !gm.isSpace && gm.groups) {
            copyMeshes.push({ copyIndex: ck, gm, zOffPx: t3d.bevels[ck].zOffset });
            for (let fi = 0; fi < 4; fi++) {
              glyphVertTotal += gm.groups[fi].vertCount;
            }
          }
        }

        if (copyMeshes.length > 0 && glyphVertTotal > 0) {
          const restGx = curX + (chW - letterSpacing) * 0.5;
          const restGy = curY;
          glyphSpecs.push({
            charIndex,
            unitIndex: unitIndexByChar[charIndex] || 0,
            restGx,
            restGy,
            copyMeshes,
            glyphVertTotal
          });
          totalVerts += glyphVertTotal;
        }
        curX += chW;
      }
    }

    let posPool = existing && existing.posPool;
    let normPool = existing && existing.normPool;
    let uvPool = existing && existing.uvPool;
    let vertCap = existing ? (existing.vertCap || 0) : 0;
    if (!posPool || vertCap < totalVerts) {
      vertCap = Math.max(totalVerts, Math.ceil(totalVerts * 1.15));
      posPool = new Float32Array(vertCap * 3);
      normPool = new Float32Array(vertCap * 3);
      uvPool = new Float32Array(vertCap * 2);
    }
    const positions = posPool.subarray(0, totalVerts * 3);
    const normals = normPool.subarray(0, totalVerts * 3);
    const uvs = uvPool.subarray(0, totalVerts * 2);
    const prevGlyphs = existing && existing.geom ? existing.geom.glyphs : null;
    const glyphs = new Array(glyphSpecs.length);

    const scaleXToNorm = fontScaleToNat * invNatW;
    const scaleYToNorm = fontScaleToNat * invNatH;
    const scaleZToNorm = fontScaleToNat * invRawZ;

    let writeVert = 0;
    for (let gi = 0; gi < glyphSpecs.length; gi++) {
      const sp = glyphSpecs[gi];
      const glyphOffset = writeVert;
      const baseCx = sp.restGx * invNatW;
      const baseCy = sp.restGy * invNatH;
      const copySlices = new Array(sp.copyMeshes.length);

      for (let cm = 0; cm < sp.copyMeshes.length; cm++) {
        const { copyIndex, gm, zOffPx } = sp.copyMeshes[cm];
        const copyOffset = writeVert;
        const baseCz = zOffPx * invRawZ;
        const faceOffsets = new Int32Array(4);
        const faceCounts = new Int32Array(4);

        for (let fi = 0; fi < 4; fi++) {
          const srcGrp = gm.groups[fi];
          const sPos = srcGrp.pos;
          const sNorm = srcGrp.norm;
          const vCount = srcGrp.vertCount;
          faceOffsets[fi] = writeVert;
          faceCounts[fi] = vCount;
          if (vCount === 0) continue;

          // Native SIMD bulk copy for resting normals
          normals.set(sNorm, writeVert * 3);

          if (fi === 0 || fi === 3) {
            for (let v = 0; v < vCount; v++) {
              const s3 = v * 3;
              const wx = baseCx + sPos[s3] * scaleXToNorm;
              const wy = baseCy + sPos[s3 + 1] * scaleYToNorm;
              const wz = baseCz + sPos[s3 + 2] * scaleZToNorm;
              const d3 = writeVert * 3;
              const d2 = writeVert * 2;
              positions[d3] = wx;
              positions[d3 + 1] = wy;
              positions[d3 + 2] = wz;
              uvs[d2] = wx + 0.5;
              uvs[d2 + 1] = wy + 0.5;
              writeVert++;
            }
          } else {
            for (let v = 0; v < vCount; v++) {
              const s3 = v * 3;
              const wx = baseCx + sPos[s3] * scaleXToNorm;
              const wy = baseCy + sPos[s3 + 1] * scaleYToNorm;
              const wz = baseCz + sPos[s3 + 2] * scaleZToNorm;
              const nx = sNorm[s3];
              const ny = sNorm[s3 + 1];
              const d3 = writeVert * 3;
              const d2 = writeVert * 2;
              positions[d3] = wx;
              positions[d3 + 1] = wy;
              positions[d3 + 2] = wz;
              uvs[d2] = (Math.abs(nx) > Math.abs(ny) ? wy : wx) + 0.5;
              uvs[d2 + 1] = wz + 0.5;
              writeVert++;
            }
          }
        }

        copySlices[cm] = {
          copyIndex,
          offset: copyOffset,
          count: writeVert - copyOffset,
          faceOffsets,
          faceCounts
        };
      }

      const reuseG = prevGlyphs && prevGlyphs[gi];
      glyphs[gi] = {
        charIndex: sp.charIndex,
        unitIndex: sp.unitIndex,
        restGx: sp.restGx,
        restGy: sp.restGy,
        cx: baseCx,
        cy: baseCy,
        offset: glyphOffset,
        count: writeVert - glyphOffset,
        copySlices,
        vis: true,
        atRest: true,
        hasRot: false,
        alpha: 1,
        ndcZ: 0,
        curCx: baseCx,
        curCy: baseCy,
        curCz: 0,
        mvpMat: reuseG ? reuseG.mvpMat : new Float32Array(16),
        modelMat: reuseG ? reuseG.modelMat : new Float32Array(16),
        normMat: reuseG ? reuseG.normMat : new Float32Array(9)
      };
    }

    const geom = {
      positions,
      normals,
      uvs,
      glyphs,
      groups: glyphs,
      bevelCopies: numCopies,
      vertexCount: totalVerts,
      rawTotalZ,
      invRawZ,
      natW,
      natH,
      invNatW,
      invNatH,
      baseFontSize,
      totalChars,
      totalUnits
    };

    const snapNum = (existing && existing.bevelSnapNum && existing.bevelSnapNum.length === numCopies * 7)
      ? existing.bevelSnapNum
      : new Float64Array(numCopies * 7);
    const snapProf = (existing && existing.bevelSnapProf && existing.bevelSnapProf.length === numCopies)
      ? existing.bevelSnapProf
      : new Array(numCopies);
    const snapSide = (existing && existing.bevelSnapSide && existing.bevelSnapSide.length === numCopies)
      ? existing.bevelSnapSide
      : new Array(numCopies);
    const rawList = Array.isArray(tp.bevels) ? tp.bevels : null;
    for (let i = 0; i < numCopies; i++) {
      const rb = rawList ? rawList[i] : null;
      const o = i * 7;
      if (rb && typeof rb === 'object') {
        snapNum[o]     = Number(rb.extrude) || 0;
        snapNum[o + 1] = Number(rb.bevelSize) || 0;
        snapNum[o + 2] = Number(rb.expand) || 0;
        snapNum[o + 3] = Number(rb.zOffset) || 0;
        snapNum[o + 4] = rb.outline ? 1 : 0;
        snapNum[o + 5] = Number(rb.outlineWidth) || 0;
        snapNum[o + 6] = Number(rb.segments) || 0;
        snapProf[i] = rb.profile || '';
        snapSide[i] = rb.side || '';
      } else {
        snapNum[o] = -999999;
        snapProf[i] = '';
        snapSide[i] = '';
      }
    }

    _layerMeshCache.set(rawLayer, {
      invalGen: rawLayer._text3dInvalGen || 0,
      rawText,
      fontStyle,
      rawFontWeight,
      fontFamily,
      rawFontSize,
      letterSpacing,
      lineHeightRatio,
      textAlign,
      animTarget,
      bevelCopies: numCopies,
      bevelSnapNum: snapNum,
      bevelSnapProf: snapProf,
      bevelSnapSide: snapSide,
      legacyExtrude: Number(tp.extrudeDepth) || 0,
      legacyBevelSize: Number(tp.bevelSize) || 0,
      legacySegments: Number(tp.bevelSegments) || 0,
      legacyProfile: tp.bevelProfile || 'round',
      legacySide: tp.bevelSide || 'both',
      posPool,
      normPool,
      uvPool,
      vertCap,
      geom
    });

    return geom;
  }

  // =========================================================================
  // 6B. PNG IMAGE 3D SDF EXTRUDE + BEVEL GEOMETRY BUILDER
  // =========================================================================
  function getOrBuildStaticImageGeometry(layer, el) {
    if (!ensure2DContexts() || !layer || !el) return null;
    const rawLayer = (layer && layer._rawLayer) || layer;
    const tp = (rawLayer && rawLayer.textProps) || (layer && layer.textProps) || {};
    const imgW = el.naturalWidth || el.videoWidth || el.width || 0;
    const imgH = el.naturalHeight || el.videoHeight || el.height || 0;
    if (imgW < 2 || imgH < 2) return null;

    const params = getText3DParams(rawLayer);
    const bCopies = params.bevelCopies;
    const bevels = params.bevels;
    const copySigParts = [];
    for (let ck = 0; ck < bCopies; ck++) {
      const bc = bevels[ck];
      copySigParts.push(`${bc.extrude},${bc.bevelSize},${bc.expand},${bc.zOffset},${bc.segments},${bc.profile},${bc.side}`);
    }
    const cacheKey = [
      rawLayer._text3dInvalGen || 0,
      imgW, imgH,
      el.src || '',
      el._lastFitKey || '',
      el._contentVersion || 0,
      rawLayer.mediaId || '',
      rawLayer.fillMediaId || '',
      rawLayer.fillMediaFit || '',
      bCopies,
      copySigParts.join(';')
    ].join('|');

    const existing = _layerMeshCache.get(rawLayer);
    if (existing && existing.isImage3D && existing.imgKey === cacheKey && existing.geom) {
      return existing.geom;
    }

    // Rasterize PNG onto padded SDF canvas (max 256px inner + 28px border so expanded bevel copies fit cleanly)
    const maxInner = 256;
    const pad = 28;
    const scaleToSdf = Math.min(1, maxInner / Math.max(imgW, imgH));
    const innerW = Math.max(8, Math.round(imgW * scaleToSdf));
    const innerH = Math.max(8, Math.round(imgH * scaleToSdf));
    const W = innerW + pad * 2;
    const H = innerH + pad * 2;

    if (_rasterCanvas.width < W || _rasterCanvas.height < H) {
      _rasterCanvas.width = Math.max(_rasterCanvas.width, W);
      _rasterCanvas.height = Math.max(_rasterCanvas.height, H);
    }
    _rasterCtx.setTransform(1, 0, 0, 1, 0, 0);
    _rasterCtx.clearRect(0, 0, W, H);
    try {
      _rasterCtx.drawImage(el, pad, pad, innerW, innerH);
    } catch (_) {
      return null;
    }

    const rgba = _rasterCtx.getImageData(0, 0, W, H).data;
    // Compute average opaque RGB from the PNG for "Auto (Edge Color)" side fill
    let sumR = 0, sumG = 0, sumB = 0, sumCnt = 0;
    for (let pi = 0; pi < rgba.length; pi += 16) {
      if (rgba[pi + 3] > 180) {
        sumR += rgba[pi];
        sumG += rgba[pi + 1];
        sumB += rgba[pi + 2];
        sumCnt++;
      }
    }
    const autoEdgeColor = sumCnt > 0
      ? { r: Math.round(sumR / sumCnt), g: Math.round(sumG / sumCnt), b: Math.round(sumB / sumCnt) }
      : { r: 220, g: 220, b: 220 };
    const sdf = computeSubpixelSdf(rgba, W, H);
    let loops = extractClosedLoopsFromSdf(sdf, W, H);

    if (!loops || loops.length === 0) {
      const rectPts = [
        { x: pad, y: pad },
        { x: pad + innerW, y: pad },
        { x: pad + innerW, y: pad + innerH },
        { x: pad, y: pad + innerH }
      ];
      loops = [{ pts: rectPts, area: signedArea(rectPts) }];
    }

    const baseTrees = buildContourTrees(loops);
    if (!baseTrees || baseTrees.length === 0) return null;

    // Compute overall Z span across all bevel copies
    const rawTotalZ = Math.max(1, params.totalDepth || 30);
    const halfTotalZ = rawTotalZ * 0.5;
    const cx = pad + innerW * 0.5;
    const cy = pad + innerH * 0.5;
    const invW = 1 / innerW;
    const invH = 1 / innerH;
    const invZ = 1 / rawTotalZ;
    const pxToSdf = innerW / Math.max(120, Math.max(imgW, imgH));

    const allPos = [];
    const allNorm = [];
    const allUv = [];
    const copySlices = [];

    function pushVert(pArr, nArr, uArr, sx, sy, sz, nx, ny, nz, ux, uy) {
      const px = (sx - cx) * invW;
      const py = (sy - cy) * invH;
      pArr.push(px, py, sz * invZ);
      nArr.push(nx, ny, nz);
      const u = (ux !== undefined ? (ux - cx) * invW : px) + 0.5;
      const v = (uy !== undefined ? (uy - cy) * invH : py) + 0.5;
      uArr.push(Math.max(0.004, Math.min(0.996, u)), Math.max(0.004, Math.min(0.996, v)));
    }

    for (let ck = 0; ck < bCopies; ck++) {
      const bc = bevels[ck];
      const extrudeDepth = Math.max(0.5, Number(bc.extrude) || 20);
      const bevelSizePx = Math.max(0, Number(bc.bevelSize) || 0);
      const bevelSegs = Math.max(1, Math.min(8, Math.round(Number(bc.segments) || 3)));
      const bevelProfile = bc.profile || 'round';
      const dualBevel = bc.side !== 'front';
      const hasBevel = bevelSizePx > 0.05;
      const expandPx = Math.max(0, Number(bc.expand) || 0);
      const zOff = Number(bc.zOffset) || 0;

      // Extract contours at expanded SDF threshold if expand > 0, else reuse baseTrees
      let copyTrees = baseTrees;
      const expandSdf = expandPx > 0.05 ? Math.min(pad - 3, expandPx * pxToSdf * 1.4 + expandPx * 0.35) : 0;
      if (expandSdf > 0.1) {
        const expSdf = new Float32Array(sdf.length);
        for (let si = 0; si < sdf.length; si++) expSdf[si] = sdf[si] - expandSdf;
        const expLoops = extractClosedLoopsFromSdf(expSdf, W, H);
        if (expLoops && expLoops.length > 0) {
          const built = buildContourTrees(expLoops);
          if (built && built.length > 0) copyTrees = built;
        }
      }

      const bevelRefPx = hasBevel ? Math.min(Math.min(innerW, innerH) * 0.16, bevelSizePx * pxToSdf * 1.4 + bevelSizePx * 0.25) : 0;
      const bevelSteps = hasBevel ? buildBevelProfileSteps(bevelSegs, bevelProfile) : [];
      const bevelDepthZ = hasBevel ? bevelSizePx : 0;
      const copySpanZ = Math.max(0.5, extrudeDepth + bevelDepthZ * (dualBevel ? 2 : 1));
      const zFrontCap = Math.min(halfTotalZ, copySpanZ * 0.5 + zOff);
      const zFrontShoulder = zFrontCap - bevelDepthZ;
      const zBackShoulder = zFrontShoulder - extrudeDepth;
      const zBackCap = dualBevel ? (zBackShoulder - bevelDepthZ) : zBackShoulder;

      const frontPos = [], frontNorm = [], frontUv = [];
      const bevelPos = [], bevelNorm = [], bevelUv = [];
      const sidePos = [], sideNorm = [], sideUv = [];
      const backPos = [], backNorm = [], backUv = [];

      for (let ti = 0; ti < copyTrees.length; ti++) {
        const tree = copyTrees[ti];
        const outer = tree.outer;
        const holes = tree.holes || [];
        const allLoops = [outer].concat(holes);
        const bases = allLoops.map(lp => hasBevel ? computeLoopBevelBasis(lp, sdf, W, H, bevelRefPx) : null);

        const capOuter = (hasBevel && bases[0])
          ? outer.map((pt, i) => ({ x: pt.x + bases[0].miterInX[i] * bases[0].safeInset[i], y: pt.y + bases[0].miterInY[i] * bases[0].safeInset[i] }))
          : outer;
        const capHoles = holes.map((hl, hi) => {
          const b = bases[hi + 1];
          return (hasBevel && b)
            ? hl.map((pt, i) => ({ x: pt.x + b.miterInX[i] * b.safeInset[i], y: pt.y + b.miterInY[i] * b.safeInset[i] }))
            : hl;
        });

        const capTriRes = triangulatePolygonWithHoles(capOuter, capHoles);
        const flatPts = capTriRes && capTriRes.flatPts ? capTriRes.flatPts : [];
        const triIndices = capTriRes && capTriRes.triIndices ? capTriRes.triIndices : [];
        for (let t = 0; t < triIndices.length; t += 3) {
          const a = flatPts[triIndices[t]];
          const b = flatPts[triIndices[t + 1]];
          const c = flatPts[triIndices[t + 2]];
          if (!a || !b || !c) continue;
          pushVert(frontPos, frontNorm, frontUv, a.x, a.y, zFrontCap, 0, 0, 1);
          pushVert(frontPos, frontNorm, frontUv, b.x, b.y, zFrontCap, 0, 0, 1);
          pushVert(frontPos, frontNorm, frontUv, c.x, c.y, zFrontCap, 0, 0, 1);

          pushVert(backPos, backNorm, backUv, a.x, a.y, zBackCap, 0, 0, -1);
          pushVert(backPos, backNorm, backUv, c.x, c.y, zBackCap, 0, 0, -1);
          pushVert(backPos, backNorm, backUv, b.x, b.y, zBackCap, 0, 0, -1);
        }

        const uvInward = 2.0; // Nudge side/bevel UVs 2px inward into opaque PNG interior so Stretch never hits transparent anti-aliased edge
        for (let li = 0; li < allLoops.length; li++) {
          const lp = allLoops[li];
          const basis = bases[li];
          const n = lp.length;
          if (n < 2) continue;

          if (hasBevel && basis && bevelSteps.length > 0) {
            for (let s = 0; s < bevelSteps.length; s++) {
              const st = bevelSteps[s];
              const nr0 = st.nr0 !== undefined ? st.nr0 : (st.nRadial !== undefined ? st.nRadial : 0.707);
              const nz0 = st.nz0 !== undefined ? st.nz0 : (st.nZ !== undefined ? st.nZ : 0.707);
              const nr1 = st.nr1 !== undefined ? st.nr1 : nr0;
              const nz1 = st.nz1 !== undefined ? st.nz1 : nz0;

              const fz0 = zFrontShoulder + st.z0 * bevelDepthZ;
              const fz1 = zFrontShoulder + st.z1 * bevelDepthZ;
              const bz0 = zBackShoulder - st.z0 * bevelDepthZ;
              const bz1 = zBackShoulder - st.z1 * bevelDepthZ;

              for (let i = 0; i < n; i++) {
                const ni = (i + 1) % n;
                const p0 = lp[i], p1 = lp[ni];
                const m0x = basis.miterInX[i] * basis.safeInset[i];
                const m0y = basis.miterInY[i] * basis.safeInset[i];
                const m1x = basis.miterInX[ni] * basis.safeInset[ni];
                const m1y = basis.miterInY[ni] * basis.safeInset[ni];

                const ax = p0.x + m0x * st.u0, ay = p0.y + m0y * st.u0;
                const bx = p1.x + m1x * st.u0, by = p1.y + m1y * st.u0;
                const cx2 = p1.x + m1x * st.u1, cy2 = p1.y + m1y * st.u1;
                const dx = p0.x + m0x * st.u1, dy = p0.y + m0y * st.u1;

                const ox0 = basis.smoothOutNx[i], oy0 = basis.smoothOutNy[i];
                const ox1 = basis.smoothOutNx[ni], oy1 = basis.smoothOutNy[ni];
                const u0x = p0.x - ox0 * uvInward, u0y = p0.y - oy0 * uvInward;
                const u1x = p1.x - ox1 * uvInward, u1y = p1.y - oy1 * uvInward;

                pushVert(bevelPos, bevelNorm, bevelUv, ax, ay, fz0, ox0 * nr0, oy0 * nr0, nz0, u0x, u0y);
                pushVert(bevelPos, bevelNorm, bevelUv, bx, by, fz0, ox1 * nr0, oy1 * nr0, nz0, u1x, u1y);
                pushVert(bevelPos, bevelNorm, bevelUv, cx2, cy2, fz1, ox1 * nr1, oy1 * nr1, nz1, u1x, u1y);

                pushVert(bevelPos, bevelNorm, bevelUv, ax, ay, fz0, ox0 * nr0, oy0 * nr0, nz0, u0x, u0y);
                pushVert(bevelPos, bevelNorm, bevelUv, cx2, cy2, fz1, ox1 * nr1, oy1 * nr1, nz1, u1x, u1y);
                pushVert(bevelPos, bevelNorm, bevelUv, dx, dy, fz1, ox0 * nr1, oy0 * nr1, nz1, u0x, u0y);

                if (dualBevel) {
                  pushVert(bevelPos, bevelNorm, bevelUv, ax, ay, bz0, ox0 * nr0, oy0 * nr0, -nz0, u0x, u0y);
                  pushVert(bevelPos, bevelNorm, bevelUv, cx2, cy2, bz1, ox1 * nr1, oy1 * nr1, -nz1, u1x, u1y);
                  pushVert(bevelPos, bevelNorm, bevelUv, bx, by, bz0, ox1 * nr0, oy1 * nr0, -nz0, u1x, u1y);

                  pushVert(bevelPos, bevelNorm, bevelUv, ax, ay, bz0, ox0 * nr0, oy0 * nr0, -nz0, u0x, u0y);
                  pushVert(bevelPos, bevelNorm, bevelUv, dx, dy, bz1, ox0 * nr1, oy0 * nr1, -nz1, u0x, u0y);
                  pushVert(bevelPos, bevelNorm, bevelUv, cx2, cy2, bz1, ox1 * nr1, oy1 * nr1, -nz1, u1x, u1y);
                }
              }
            }
          }

          for (let i = 0; i < n; i++) {
            const ni = (i + 1) % n;
            const p0 = lp[i], p1 = lp[ni];
            const ex = p1.x - p0.x, ey = p1.y - p0.y;
            const elen = Math.hypot(ex, ey) || 1;
            const nx = ey / elen, ny = -ex / elen;
            const inX = basis ? -basis.smoothOutNx[i] : -nx;
            const inY = basis ? -basis.smoothOutNy[i] : -ny;
            const inX1 = basis ? -basis.smoothOutNx[ni] : -nx;
            const inY1 = basis ? -basis.smoothOutNy[ni] : -ny;
            const u0x = p0.x + inX * uvInward, u0y = p0.y + inY * uvInward;
            const u1x = p1.x + inX1 * uvInward, u1y = p1.y + inY1 * uvInward;

            pushVert(sidePos, sideNorm, sideUv, p0.x, p0.y, zFrontShoulder, nx, ny, 0, u0x, u0y);
            pushVert(sidePos, sideNorm, sideUv, p1.x, p1.y, zFrontShoulder, nx, ny, 0, u1x, u1y);
            pushVert(sidePos, sideNorm, sideUv, p1.x, p1.y, zBackShoulder, nx, ny, 0, u1x, u1y);

            pushVert(sidePos, sideNorm, sideUv, p0.x, p0.y, zFrontShoulder, nx, ny, 0, u0x, u0y);
            pushVert(sidePos, sideNorm, sideUv, p1.x, p1.y, zBackShoulder, nx, ny, 0, u1x, u1y);
            pushVert(sidePos, sideNorm, sideUv, p0.x, p0.y, zBackShoulder, nx, ny, 0, u0x, u0y);
          }
        }
      }

      const sliceStart = allPos.length / 3;
      const groups = [
        { p: frontPos, n: frontNorm, u: frontUv },
        { p: bevelPos, n: bevelNorm, u: bevelUv },
        { p: sidePos, n: sideNorm, u: sideUv },
        { p: backPos, n: backNorm, u: backUv }
      ];
      const faceOffsets = [0, 0, 0, 0];
      const faceCounts = [0, 0, 0, 0];
      for (let gi = 0; gi < 4; gi++) {
        faceOffsets[gi] = allPos.length / 3;
        const gp = groups[gi].p;
        const gn = groups[gi].n;
        const gu = groups[gi].u;
        faceCounts[gi] = gp.length / 3;
        for (let k = 0; k < gp.length; k++) {
          allPos.push(gp[k]);
          allNorm.push(gn[k]);
        }
        for (let k = 0; k < gu.length; k++) {
          allUv.push(gu[k]);
        }
      }
      copySlices.push({
        copyIndex: ck,
        offset: sliceStart,
        count: (allPos.length / 3) - sliceStart,
        faceOffsets,
        faceCounts
      });
    }

    const totalVerts = allPos.length / 3;
    if (totalVerts === 0) return null;

    const positions = new Float32Array(allPos);
    const normals = new Float32Array(allNorm);
    const uvs = new Float32Array(allUv);

    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < totalVerts; i++) {
      const vx = positions[i * 3];
      const vy = positions[i * 3 + 1];
      const vz = positions[i * 3 + 2];
      if (vx < minX) minX = vx;
      if (vx > maxX) maxX = vx;
      if (vy < minY) minY = vy;
      if (vy > maxY) maxY = vy;
      if (vz < minZ) minZ = vz;
      if (vz > maxZ) maxZ = vz;
    }
    const localBounds = (minX < maxX && minY < maxY)
      ? { minX, maxX, minY, maxY, minZ, maxZ }
      : { minX: -0.5, maxX: 0.5, minY: -0.5, maxY: 0.5, minZ: -0.5, maxZ: 0.5 };

    const singleGlyph = {
      offset: 0,
      count: totalVerts,
      unitIdx: 0,
      cx: 0, cy: 0, cz: 0,
      curCx: 0, curCy: 0, curCz: 0,
      vis: true, atRest: true, hasRot: false, alpha: 1,
      mat: new Float32Array(16),
      copySlices
    };

    const geom = {
      positions,
      normals,
      uvs,
      vertexCount: totalVerts,
      glyphs: [singleGlyph],
      rawTotalZ,
      natW: imgW,
      natH: imgH,
      invNatW: 1 / imgW,
      invNatH: 1 / imgH,
      invRawZ: 1 / rawTotalZ,
      totalUnits: 1,
      baseFontSize: 64,
      bevelCopies: bCopies,
      autoEdgeColor,
      localBounds
    };

    _layerMeshCache.set(rawLayer, {
      isImage3D: true,
      imgKey: cacheKey,
      invalGen: rawLayer._text3dInvalGen || 0,
      geom
    });

    return geom;
  }

  function getOrBuildLayerTextBundle(layer) {
    return getOrBuildStaticTextGeometry(layer);
  }

  function getOrCreateGpuMesh(gl, locations, rawLayer, geom) {
    let byGl = _layerGpuCache.get(rawLayer);
    if (!byGl) {
      byGl = new WeakMap();
      _layerGpuCache.set(rawLayer, byGl);
    }
    let gpu = byGl.get(gl);
    const reqVerts = geom.vertexCount;

    if (gpu && gpu.uploadedGeom === geom) {
      return gpu;
    }

    if (!gpu) {
      const cap = Math.max(256, reqVerts);
      const posBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, geom.positions, gl.STATIC_DRAW);

      const normBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
      gl.bufferData(gl.ARRAY_BUFFER, geom.normals, gl.STATIC_DRAW);

      const uvBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, geom.uvs, gl.STATIC_DRAW);

      let vao = null;
      if (typeof gl.createVertexArray === 'function') {
        vao = gl.createVertexArray();
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
        gl.enableVertexAttribArray(locations.position);
        gl.vertexAttribPointer(locations.position, 3, gl.FLOAT, false, 0, 0);
        if (locations.normal !== -1 && locations.normal !== undefined) {
          gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
          gl.enableVertexAttribArray(locations.normal);
          gl.vertexAttribPointer(locations.normal, 3, gl.FLOAT, false, 0, 0);
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
        gl.enableVertexAttribArray(locations.texCoord);
        gl.vertexAttribPointer(locations.texCoord, 2, gl.FLOAT, false, 0, 0);
        if (locations.color !== -1 && locations.color !== undefined) {
          gl.disableVertexAttribArray(locations.color);
        }
        gl.bindVertexArray(null);
      }

      gpu = { gl, vao, posBuf, normBuf, uvBuf, vertCap: cap, uploadedGeom: geom };
      byGl.set(gl, gpu);
      return gpu;
    }

    if (reqVerts > gpu.vertCap) {
      const newCap = Math.ceil(reqVerts * 1.35);
      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, newCap * 12, gl.DYNAMIC_DRAW);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, geom.positions);

      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.normBuf);
      gl.bufferData(gl.ARRAY_BUFFER, newCap * 12, gl.DYNAMIC_DRAW);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, geom.normals);

      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.uvBuf);
      gl.bufferData(gl.ARRAY_BUFFER, newCap * 8, gl.DYNAMIC_DRAW);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, geom.uvs);

      gpu.vertCap = newCap;
    } else {
      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.posBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, geom.positions);
      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.normBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, geom.normals);
      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.uvBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, geom.uvs);
    }

    gpu.uploadedGeom = geom;
    return gpu;
  }

  function resolveTextMaterialSlot(slots, bevelCopies, copyIndex, faceIndex) {
    if (!slots || slots.length === 0) return null;
    if (slots.length === 1) return slots[0];
    // Per-Bevel Copy slots: [Bevel 1, Bevel 2, ..., Bevel N]
    const s0Id = String((slots[0] && slots[0].id) || '');
    if (s0Id.startsWith('bevel_copy_')) {
      const matchId = `bevel_copy_${copyIndex + 1}`;
      for (let i = 0; i < slots.length; i++) {
        if (slots[i] && slots[i].id === matchId) return slots[i];
      }
      return slots[Math.min(slots.length - 1, copyIndex)] || slots[0];
    }
    // Multi-Bevel Split Faces: [b1_front, b1_bevel, b1_side, b1_back, b2_front, ...]
    if (s0Id.startsWith('b1_')) {
      const idx = copyIndex * 4 + faceIndex;
      return slots[idx] || slots[0];
    }
    // Single-Bevel Split Faces: [front, bevel, side, back]
    if (slots.length >= 4 && copyIndex === 0) {
      return slots[faceIndex] || slots[0];
    }
    const idx = copyIndex * 4 + faceIndex;
    return slots[idx] || slots[faceIndex] || slots[0];
  }

  function bindSlotOrBaseColor(gl, locations, engine, layer, slot, cBase, fallbackEl, useBaseTex) {
    if (engine && typeof engine.applyMaterialSlot === 'function') {
      engine.applyMaterialSlot(gl, layer, slot, fallbackEl || null, 1.0, cBase, Boolean(useBaseTex));
    } else {
      gl.uniform1i(locations.mode, 1);
      gl.vertexAttrib4f(locations.color, cBase.r / 255, cBase.g / 255, cBase.b / 255, 1.0);
    }
  }

  function draw3DTextMesh(gl, locations, mvp, bounds, layerOpacity, layer, el, modelMatrix, engine) {
    if (!gl || !locations || !mvp || !layer) return;

    const rawLayer = layer._rawLayer || layer;
    const isImage3D = (layer.type === 'image');
    const useImgTex = isImage3D && Boolean(el) && (rawLayer.image3DFrontTexture !== false);
    const geom = isImage3D ? getOrBuildStaticImageGeometry(layer, el) : getOrBuildStaticTextGeometry(layer);
    if (!geom || geom.vertexCount === 0 || geom.glyphs.length === 0) return;

    const pps = (typeof global.currentPixelsPerSecond === 'number' && global.currentPixelsPerSecond > 0) ? global.currentPixelsPerSecond : 80;
    const curSec = (typeof layer._currentSec === 'number')
      ? layer._currentSec
      : ((engine && typeof engine._currentRenderSec === 'number')
        ? engine._currentRenderSec
        : ((typeof global._currentRenderSec === 'number')
          ? global._currentRenderSec
          : ((typeof global.getCurrentPlayheadTime === 'function')
            ? global.getCurrentPlayheadTime()
            : ((typeof global.timelinePanX === 'number') ? Math.abs(global.timelinePanX) / pps : 0))));
    const startSec = layer.startSec !== undefined ? layer.startSec : ((layer.startPx || 0) / pps);
    const clipDur = layer.durationSec !== undefined ? layer.durationSec : ((layer.widthPx || 400) / pps);
    const localSec = Math.max(0, curSec - startSec);

    const bScale = (bounds && bounds.bufferScale) ? bounds.bufferScale : 1;
    const tz = (typeof layer.transformScaleZ === 'number' && isFinite(layer.transformScaleZ) && layer.transformScaleZ > 0)
      ? layer.transformScaleZ
      : 1.0;
    const hasExplicitScaleZ = !isImage3D && (typeof layer.scaleZ === 'number' && isFinite(layer.scaleZ) && layer.scaleZ > 0);
    const totalDepth = hasExplicitScaleZ ? Math.max(1, layer.scaleZ) : Math.max(1, geom.rawTotalZ * tz);
    const depth = Math.max(1, totalDepth * bScale);

    const tp = layer.textProps || rawLayer.textProps || {};
    const baseHex = tp.fillColor || layer.fillColor || layer.color || '#ffffff';
    const cBase = hexToRgbInto(baseHex, _scratchRgb);

    let cSide = cBase;
    let isStretchSide = false;
    if (isImage3D) {
      const sMode = rawLayer.image3DSideMode || 'stretch';
      if (sMode === 'stretch') {
        isStretchSide = Boolean(el);
      } else if (sMode === 'custom' && rawLayer.image3DSideColor) {
        cSide = hexToRgbInto(rawLayer.image3DSideColor, { r: 255, g: 255, b: 255 });
      } else {
        cSide = { r: 255, g: 255, b: 255 };
      }
    }

    const baseLayerOp = (layerOpacity !== undefined && Number.isFinite(layerOpacity))
      ? Math.max(0, Math.min(1, layerOpacity))
      : 1.0;

    const inShadow = Boolean(engine && engine._inShadowPass);
    const hasModelUniform = Boolean(!inShadow && modelMatrix && locations.modelMatrix);
    const baseNormalMat = (!inShadow && engine && engine._currentNormalMatrix && locations.normalMatrix)
      ? engine._currentNormalMatrix
      : null;

    scaleMatrixZ(_scratchMvp, mvp, depth);
    gl.uniformMatrix4fv(locations.matrix, false, _scratchMvp);
    if (hasModelUniform) {
      scaleMatrixZ(_scratchModel, modelMatrix, depth);
      gl.uniformMatrix4fv(locations.modelMatrix, false, _scratchModel);
    }

    const gpu = getOrCreateGpuMesh(gl, locations, rawLayer, geom);
    gl.disable(gl.CULL_FACE);

    if (gpu.vao && typeof gl.bindVertexArray === 'function') {
      gl.bindVertexArray(gpu.vao);
    } else {
      gl.disableVertexAttribArray(locations.color);
      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.posBuf);
      gl.enableVertexAttribArray(locations.position);
      gl.vertexAttribPointer(locations.position, 3, gl.FLOAT, false, 0, 0);
      if (locations.normal !== -1 && locations.normal !== undefined) {
        gl.bindBuffer(gl.ARRAY_BUFFER, gpu.normBuf);
        gl.enableVertexAttribArray(locations.normal);
        gl.vertexAttribPointer(locations.normal, 3, gl.FLOAT, false, 0, 0);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.uvBuf);
      gl.enableVertexAttribArray(locations.texCoord);
      gl.vertexAttribPointer(locations.texCoord, 2, gl.FLOAT, false, 0, 0);
    }

    // Evaluate per-glyph animation in O(numGlyphs) with zero allocations
    const textEngine = global.FishTextEngine;
    const rawIn = tp.animIn || tp.animation || 'none';
    const rawMid = tp.animMid || 'none';
    const rawOut = tp.animOut || 'none';
    const normIn = (rawIn === 'none') ? 'none' : ((textEngine && textEngine.normalizeAnimIn) ? textEngine.normalizeAnimIn(rawIn, tp.animEase) : rawIn);
    const normMid = (rawMid === 'none') ? 'none' : ((textEngine && textEngine.normalizeAnimMid) ? textEngine.normalizeAnimMid(rawMid) : rawMid);
    const normOut = (rawOut === 'none') ? 'none' : ((textEngine && textEngine.normalizeAnimOut) ? textEngine.normalizeAnimOut(rawOut, tp.animOutEase) : rawOut);

    const hasAnim = (normIn !== 'none' || normMid !== 'none' || normOut !== 'none');
    const inDur = hasAnim ? Math.max(0.1, Number(tp.animInDuration || tp.animDuration) || 0.8) : 0.8;
    const outDur = hasAnim ? Math.max(0.1, Number(tp.animOutDuration) || 0.6) : 0.6;
    const safeDur = Math.max(inDur, Number(clipDur) || 5);
    const outStartSec = Math.max(inDur, safeDur - outDur);
    const isContinuous = hasAnim && (normMid !== 'none');
    const isSteadyPose = !hasAnim || (!isContinuous && localSec >= inDur && (normOut === 'none' || localSec < outStartSec));

    const glyphs = geom.glyphs;
    const numGlyphs = glyphs.length;
    let activeCount = 0;
    let allAtRest = true;
    let anyPartialAlpha = false;
    let hasHiddenGlyph = false;

    if (isSteadyPose) {
      activeCount = numGlyphs;
      for (let i = 0; i < numGlyphs; i++) {
        const g = glyphs[i];
        g.vis = true;
        g.atRest = true;
        g.hasRot = false;
        g.alpha = 1;
        _scratchGlyphOrder[i] = i;
      }
    } else {
      const animCfg = (textEngine && typeof textEngine.buildAnimConfig === 'function')
        ? textEngine.buildAnimConfig(tp, normIn, normOut, inDur, outDur, outStartSec, geom.totalUnits, geom.baseFontSize, 1.0, true, safeDur, _scratchAnimCfg)
        : null;

      const natW = geom.natW, natH = geom.natH, rawTotalZ = geom.rawTotalZ;
      const invNatW = geom.invNatW, invNatH = geom.invNatH, invRawZ = geom.invRawZ;
      const deg = Math.PI / 180;
      const G = _scratchGlyphG;
      G[3] = 0; G[7] = 0; G[11] = 0; G[15] = 1;

      for (let i = 0; i < numGlyphs; i++) {
        const g = glyphs[i];
        const ci = g.charIndex;

        let offX = 0, offY = 0, offZ = 0, sX = 1, sY = 1, rotXDeg = 0, rotYDeg = 0, rotDeg = 0, alpha = 1;
        if (animCfg && textEngine && typeof textEngine.evalGlyphAnim === 'function') {
          const ga = textEngine.evalGlyphAnim(animCfg, localSec, g.unitIndex, ci, _scratchGlyphAnim);
          offX = ga.offX;
          offY = ga.offY;
          offZ = ga.offZ;
          sX = ga.scaleX;
          sY = ga.scaleY;
          rotXDeg = ga.rotX;
          rotYDeg = ga.rotY;
          rotDeg = ga.rot;
          alpha = ga.alpha;
        }

        if (alpha <= 0.005 || (Math.abs(sX) < 0.002 && Math.abs(sY) < 0.002)) {
          g.vis = false;
          hasHiddenGlyph = true;
          continue;
        }

        g.vis = true;
        g.alpha = alpha < 0 ? 0 : (alpha > 1 ? 1 : alpha);
        if (g.alpha < 0.995) anyPartialAlpha = true;

        const hasRot = (Math.abs(rotXDeg) > 1e-4 || Math.abs(rotYDeg) > 1e-4 || Math.abs(rotDeg) > 1e-4);
        const isRest = !hasRot &&
          Math.abs(offX) <= 1e-3 && Math.abs(offY) <= 1e-3 && Math.abs(offZ) <= 1e-3 &&
          Math.abs(sX - 1) <= 1e-4 && Math.abs(sY - 1) <= 1e-4;

        g.atRest = isRest;
        g.hasRot = hasRot;
        g.curCx = (g.restGx + offX) * invNatW;
        g.curCy = (g.restGy + offY) * invNatH;
        g.curCz = offZ * invRawZ;

        if (!isRest) {
          allAtRest = false;
          const sZ = 0.5 * (Math.abs(sX) + Math.abs(sY));
          let r00 = 1, r01 = 0, r02 = 0;
          let r10 = 0, r11 = 1, r12 = 0;
          let r20 = 0, r21 = 0, r22 = 1;
          if (hasRot) {
            const rxR = rotXDeg * deg, ryR = rotYDeg * deg, rzR = rotDeg * deg;
            const cxA = Math.cos(rxR), sxA = Math.sin(rxR);
            const cyA = Math.cos(ryR), syA = Math.sin(ryR);
            const czA = Math.cos(rzR), szA = Math.sin(rzR);
            r00 = czA * cyA;
            r01 = czA * syA * sxA - szA * cxA;
            r02 = czA * syA * cxA + szA * sxA;
            r10 = szA * cyA;
            r11 = szA * syA * sxA + czA * cxA;
            r12 = szA * syA * cxA - czA * sxA;
            r20 = -syA;
            r21 = cyA * sxA;
            r22 = cyA * cxA;
            if (baseNormalMat) {
              mulMat3Rot(g.normMat, baseNormalMat, r00, r10, r20, r01, r11, r21, r02, r12, r22);
            }
          }

          G[0] = r00 * sX;
          G[1] = r10 * sX * natW * invNatH;
          G[2] = r20 * sX * natW * invRawZ;

          G[4] = r01 * sY * natH * invNatW;
          G[5] = r11 * sY;
          G[6] = r21 * sY * natH * invRawZ;

          G[8]  = r02 * sZ * rawTotalZ * invNatW;
          G[9]  = r12 * sZ * rawTotalZ * invNatH;
          G[10] = r22 * sZ;

          G[12] = g.curCx - (G[0] * g.cx + G[4] * g.cy);
          G[13] = g.curCy - (G[1] * g.cx + G[5] * g.cy);
          G[14] = g.curCz - (G[2] * g.cx + G[6] * g.cy);

          mulMat4Affine(g.mvpMat, _scratchMvp, G);
          if (hasModelUniform) {
            mulMat4Affine(g.modelMat, _scratchModel, G);
          }
        }

        _scratchGlyphOrder[activeCount++] = i;
      }
    }

    if (activeCount === 0) {
      if (gpu.vao && typeof gl.bindVertexArray === 'function') gl.bindVertexArray(null);
      return;
    }

    const slots = (Array.isArray(layer.materialSlots) && layer.materialSlots.length > 0)
      ? layer.materialSlots
      : ((Array.isArray(rawLayer.materialSlots) && rawLayer.materialSlots.length > 0) ? rawLayer.materialSlots : null);
    const bCopies = geom.bevelCopies || 1;

    // Pre-resolve whether each bevel copy's 4 faces share one unified material slot
    let allCopiesShareOneSlot = true;
    let firstUnifiedSlot = null;
    if (!inShadow) {
      for (let ck = 0; ck < bCopies; ck++) {
        const s0 = resolveTextMaterialSlot(slots, bCopies, ck, 0);
        const s1 = resolveTextMaterialSlot(slots, bCopies, ck, 1);
        const s2 = resolveTextMaterialSlot(slots, bCopies, ck, 2);
        const s3 = resolveTextMaterialSlot(slots, bCopies, ck, 3);
        const uni = !useImgTex && (s0 === s1 && s1 === s2 && s2 === s3);
        _scratchCopyUnified[ck] = uni ? 1 : 0;
        _scratchCopySlots[ck] = s0;
        if (!uni) {
          allCopiesShareOneSlot = false;
        } else if (ck === 0) {
          firstUnifiedSlot = s0;
        } else if (s0 !== firstUnifiedSlot) {
          allCopiesShareOneSlot = false;
        }
      }
    }

    let curMatState = 0; // 0 = base _scratchMvp, 1 = custom glyph mvpMat
    let curNormRot = false;

    const bindGlyphTransform = (g) => {
      if (g.atRest) {
        if (curMatState !== 0) {
          gl.uniformMatrix4fv(locations.matrix, false, _scratchMvp);
          if (hasModelUniform) gl.uniformMatrix4fv(locations.modelMatrix, false, _scratchModel);
          curMatState = 0;
        }
        if (curNormRot && baseNormalMat) {
          gl.uniformMatrix3fv(locations.normalMatrix, false, baseNormalMat);
          curNormRot = false;
        }
      } else {
        gl.uniformMatrix4fv(locations.matrix, false, g.mvpMat);
        if (hasModelUniform) gl.uniformMatrix4fv(locations.modelMatrix, false, g.modelMat);
        curMatState = 1;
        if (baseNormalMat) {
          if (g.hasRot) {
            gl.uniformMatrix3fv(locations.normalMatrix, false, g.normMat);
            curNormRot = true;
          } else if (curNormRot) {
            gl.uniformMatrix3fv(locations.normalMatrix, false, baseNormalMat);
            curNormRot = false;
          }
        }
      }
    };

    if (inShadow) {
      if (baseLayerOp >= 0.25) {
        gl.uniform1i(locations.mode, 1);
        gl.vertexAttrib4f(locations.color, 1.0, 1.0, 1.0, 1.0);
        if (allAtRest && !hasHiddenGlyph && !anyPartialAlpha) {
          gl.drawArrays(gl.TRIANGLES, 0, geom.vertexCount);
        } else {
          for (let oi = 0; oi < activeCount; oi++) {
            const g = glyphs[_scratchGlyphOrder[oi]];
            if (baseLayerOp * g.alpha < 0.25) continue;
            bindGlyphTransform(g);
            gl.drawArrays(gl.TRIANGLES, g.offset, g.count);
          }
        }
      }
    } else if (anyPartialAlpha) {
      // Semi-transparent path: sort visible glyphs back-to-front by NDC Z + 1-call depth pre-pass per fading glyph
      _scratchGlyphOrder.length = activeCount;
      if (activeCount > 1) {
        for (let oi = 0; oi < activeCount; oi++) {
          const g = glyphs[_scratchGlyphOrder[oi]];
          const clipZ = _scratchMvp[2] * g.curCx + _scratchMvp[6] * g.curCy + _scratchMvp[10] * g.curCz + _scratchMvp[14];
          const clipW = Math.max(1e-4, _scratchMvp[3] * g.curCx + _scratchMvp[7] * g.curCy + _scratchMvp[11] * g.curCz + _scratchMvp[15]);
          g.ndcZ = clipZ / clipW;
        }
        _scratchGlyphOrder.sort((ia, ib) => {
          const dz = glyphs[ib].ndcZ - glyphs[ia].ndcZ;
          return Math.abs(dz) > 1e-6 ? dz : (ia - ib);
        });
      }

      for (let oi = 0; oi < activeCount; oi++) {
        const g = glyphs[_scratchGlyphOrder[oi]];
        const sliceOp = baseLayerOp * g.alpha;
        if (sliceOp <= 0.005) continue;

        bindGlyphTransform(g);

        if (sliceOp < 0.995) {
          gl.colorMask(false, false, false, false);
          gl.depthMask(true);
          gl.enable(gl.POLYGON_OFFSET_FILL);
          gl.polygonOffset(0.35, 0.35);
          gl.uniform1i(locations.mode, 1);
          gl.uniform1f(locations.opacity, 1.0);
          gl.vertexAttrib4f(locations.color, 1.0, 1.0, 1.0, 1.0);
          gl.drawArrays(gl.TRIANGLES, g.offset, g.count);
          gl.disable(gl.POLYGON_OFFSET_FILL);

          gl.colorMask(true, true, true, true);
          gl.depthMask(false);
          gl.depthFunc(gl.LEQUAL);
        } else {
          gl.depthMask(true);
        }

        gl.uniform1f(locations.opacity, sliceOp);
        if (allCopiesShareOneSlot) {
          bindSlotOrBaseColor(gl, locations, engine, layer, firstUnifiedSlot, cBase, useImgTex ? el : null, useImgTex);
          gl.drawArrays(gl.TRIANGLES, g.offset, g.count);
        } else {
          for (let cm = 0; cm < g.copySlices.length; cm++) {
            const cs = g.copySlices[cm];
            const ck = cs.copyIndex;
            if (_scratchCopyUnified[ck]) {
              bindSlotOrBaseColor(gl, locations, engine, layer, _scratchCopySlots[ck], cBase, useImgTex ? el : null, useImgTex);
              gl.drawArrays(gl.TRIANGLES, cs.offset, cs.count);
            } else {
              for (let fi = 0; fi < 4; fi++) {
                const fc = cs.faceCounts[fi];
                if (fc <= 0) continue;
                const slot = resolveTextMaterialSlot(slots, bCopies, ck, fi);
                const faceUseTex = (fi === 0 || fi === 3) ? useImgTex : isStretchSide;
                const faceColor = (isImage3D && (fi === 1 || fi === 2)) ? cSide : cBase;
                bindSlotOrBaseColor(gl, locations, engine, layer, slot, faceColor, faceUseTex ? el : null, faceUseTex);
                gl.drawArrays(gl.TRIANGLES, cs.faceOffsets[fi], fc);
              }
            }
          }
        }
      }

      gl.uniform1f(locations.opacity, baseLayerOp);
      gl.depthMask(baseLayerOp >= 0.999);
    } else {
      // Fully-opaque path (both static/steady and animated): bind each material slot ONCE across all glyphs!
      gl.uniform1f(locations.opacity, baseLayerOp);
      gl.depthMask(baseLayerOp >= 0.999);

      if (allCopiesShareOneSlot) {
        bindSlotOrBaseColor(gl, locations, engine, layer, firstUnifiedSlot, cBase, useImgTex ? el : null, useImgTex);
        if (allAtRest && !hasHiddenGlyph) {
          gl.drawArrays(gl.TRIANGLES, 0, geom.vertexCount);
        } else {
          for (let oi = 0; oi < activeCount; oi++) {
            const g = glyphs[_scratchGlyphOrder[oi]];
            bindGlyphTransform(g);
            gl.drawArrays(gl.TRIANGLES, g.offset, g.count);
          }
        }
      } else {
        for (let ck = 0; ck < bCopies; ck++) {
          if (_scratchCopyUnified[ck]) {
            bindSlotOrBaseColor(gl, locations, engine, layer, _scratchCopySlots[ck], cBase, useImgTex ? el : null, useImgTex);
            for (let oi = 0; oi < activeCount; oi++) {
              const g = glyphs[_scratchGlyphOrder[oi]];
              const slices = g.copySlices;
              for (let cm = 0; cm < slices.length; cm++) {
                if (slices[cm].copyIndex === ck) {
                  bindGlyphTransform(g);
                  gl.drawArrays(gl.TRIANGLES, slices[cm].offset, slices[cm].count);
                  break;
                }
              }
            }
          } else {
            _scratchFaceSlots[0] = resolveTextMaterialSlot(slots, bCopies, ck, 0);
            _scratchFaceSlots[1] = resolveTextMaterialSlot(slots, bCopies, ck, 1);
            _scratchFaceSlots[2] = resolveTextMaterialSlot(slots, bCopies, ck, 2);
            _scratchFaceSlots[3] = resolveTextMaterialSlot(slots, bCopies, ck, 3);
            for (let fi = 0; fi < 4; fi++) {
              const faceUseTex = (fi === 0 || fi === 3) ? useImgTex : isStretchSide;
              const faceColor = (isImage3D && (fi === 1 || fi === 2)) ? cSide : cBase;
              bindSlotOrBaseColor(gl, locations, engine, layer, _scratchFaceSlots[fi], faceColor, faceUseTex ? el : null, faceUseTex);
              for (let oi = 0; oi < activeCount; oi++) {
                const g = glyphs[_scratchGlyphOrder[oi]];
                const slices = g.copySlices;
                for (let cm = 0; cm < slices.length; cm++) {
                  if (slices[cm].copyIndex === ck) {
                    const fc = slices[cm].faceCounts[fi];
                    if (fc > 0) {
                      bindGlyphTransform(g);
                      gl.drawArrays(gl.TRIANGLES, slices[cm].faceOffsets[fi], fc);
                    }
                    break;
                  }
                }
              }
            }
          }
        }
      }
    }

    if (curNormRot && baseNormalMat) {
      gl.uniformMatrix3fv(locations.normalMatrix, false, baseNormalMat);
    }
    if (gpu.vao && typeof gl.bindVertexArray === 'function') {
      gl.bindVertexArray(null);
    }
  }

  function invalidateLayerMesh(layer) {
    if (!layer) return;
    const raw = layer._rawLayer || layer;
    raw._text3dInvalGen = (raw._text3dInvalGen || 0) + 1;
    const entry = _layerMeshCache.get(raw);
    if (entry) {
      entry.invalGen = -1;
    }
  }

  function getImage3DLocalBounds(layer) {
    if (!layer) return null;
    const raw = layer._rawLayer || layer;
    const entry = _layerMeshCache.get(raw);
    return (entry && entry.isImage3D && entry.geom && entry.geom.localBounds) ? entry.geom.localBounds : null;
  }

  global.Fish3DText = {
    MAX_BEVEL_COPIES,
    isAdvance3DActive,
    hasActiveOpacity,
    getImage3DLocalBounds,
    makeDefaultBevelCopy,
    sanitizeBevelCopy,
    ensureLayerBevelCopies,
    getText3DParams,
    getOrBuildLayerTextBundle,
    draw3DTextMesh,
    invalidateLayerMesh
  };
})(typeof window !== 'undefined' ? window : globalThis);
