/**
 * OpenFishTools Studio - FishTextEngine
 * High-performance, modular canvas text rendering and animation engine.
 * Supports typography, outlines, long shadows, drop shadows, neon glow,
 * background badge pills, and deterministic character-level animations.
 */
(function(window) {
  'use strict';

  const DEFAULT_TEXT_PROPS = {
    text: 'FISH TOOL',
    fontFamily: 'Cal Sans, Inter, sans-serif',
    fontSize: 64,
    fontWeight: '700',
    fontStyle: 'normal',
    textAlign: 'center',       // 'left' | 'center' | 'right'
    textBaseline: 'middle',
    letterSpacing: 2,
    lineHeight: 1.2,
    boxWidth: 500,
    boxHeight: 180,
    fillColor: '#ffffff',
    strokeEnabled: false,
    strokeColor: '#000000',
    strokeWidth: 0,
    strokeJoin: 'round',
    shadowEnabled: false,
    shadowColor: 'rgba(0, 0, 0, 0.6)',
    shadowBlur: 8,
    shadowOffsetX: 4,
    shadowOffsetY: 4,
    longShadow: false,
    longShadowColor: 'rgba(0, 0, 0, 0.4)',
    longShadowLength: 24,
    longShadowAngle: 45,        // in degrees
    neonGlow: false,
    neonGlowColor: '#98ce7b',
    neonGlowBlur: 16,
    badgeEnabled: false,
    badgeColor: '#1a2215',
    badgePaddingX: 20,
    badgePaddingY: 10,
    badgeRadius: 12,
    animation: 'none',          // legacy alias for animIn
    animSpeed: 1.0,
    animDecay: 7.0,
    animFreq: 3,
    animAmplitude: 0.6,
    animStagger: 0.5,
    animTarget: 'character',    // 'character' | 'word' | 'line'
    animDuration: 0.8,          // legacy alias for animInDuration
    animIn: 'none',             // 'none' | 'linear' | 'ease_out' | 'ease_in_out' | 'overshoot' | 'bounce' | 'elastic' | 'glitch'
    animInDuration: 0.8,        // in seconds
    animMid: 'none',            // 'none' | 'linear' | 'smooth' | 'ping_pong' | 'loop' | 'random' | 'glitch'
    animMidDuration: 1.5,       // in seconds (cycle or sweep pacing)
    animMidStagger: 0.5,
    animMidOrder: 'ltr',        // 'rtl' | 'all' | 'ltr'
    animMidEase: 'ease_in_out',
    animOut: 'none',            // 'none' | 'linear' | 'ease_out' | 'ease_in_out' | 'overshoot' | 'bounce' | 'elastic' | 'glitch'
    animOutDuration: 0.6,       // in seconds
    animOutDecay: 7.0,
    animOutFreq: 3,
    animOutAmplitude: 0.6,
    // Text Animator IN ("Animate From", active when animIn !== 'none')
    animPosX: 0,                // px offset at start of IN
    animPosY: 0,                // px
    animPosZ: 0,                // px (active when layer.is3D)
    animRotX: 0,                // degrees (active when layer.is3D)
    animRotY: 0,                // degrees (active when layer.is3D)
    animRotation: 0,            // degrees (Z-axis)
    animScale: 100,             // percent
    animOpacity: 100,           // percent
    animEase: 'ease_out',       // 'ease_out' | 'ease_in_out' | 'back' | 'elastic' | 'linear'
    animInOrder: 'ltr',         // 'rtl' | 'all' | 'ltr'
    // Text Animator MIDDLE ("In" state -> "Out" state across full layer duration)
    animMidInPosX: 0,
    animMidInPosY: 0,
    animMidInPosZ: 0,
    animMidInRotX: 0,
    animMidInRotY: 0,
    animMidInRotation: 0,
    animMidInScale: 100,
    animMidInOpacity: 100,
    animMidOutPosX: 0,
    animMidOutPosY: 0,
    animMidOutPosZ: 0,
    animMidOutRotX: 0,
    animMidOutRotY: 0,
    animMidOutRotation: 0,
    animMidOutScale: 100,
    animMidOutOpacity: 100,
    // Text Animator OUT ("Animate To", active when animOut !== 'none')
    animOutPosX: 0,             // px offset reached at end of OUT
    animOutPosY: 0,             // px
    animOutPosZ: 0,             // px (active when layer.is3D)
    animOutRotX: 0,             // degrees (active when layer.is3D)
    animOutRotY: 0,             // degrees (active when layer.is3D)
    animOutRotation: 0,         // degrees (Z-axis)
    animOutScale: 100,          // percent
    animOutOpacity: 100,        // percent
    animOutEase: 'ease_out',
    animOutStagger: 0.5,        // 0..1 spread across units in Out
    animOutOrder: 'ltr',        // 'rtl' | 'all' | 'ltr'
    // After Effects-style Randomize (Position, Rotation, Displace) for IN, MIDDLE, OUT
    animInRandPos: 0,           // px random scatter per glyph
    animInRandRot: 0,           // degrees random rotation per glyph
    animInRandDisplace: 0,      // px organic wiggly displace per glyph
    animMidInRandPos: 0,        // px (Middle In)
    animMidInRandRot: 0,        // degrees (Middle In)
    animMidInRandDisplace: 0,   // px (Middle In)
    animMidRandPos: 0,          // px (Middle Out)
    animMidRandRot: 0,          // degrees (Middle Out)
    animMidRandDisplace: 0,     // px (Middle Out)
    animOutRandPos: 0,          // px
    animOutRandRot: 0,          // degrees
    animOutRandDisplace: 0,     // px
    // Advance 3D Extrude & Multi-Bevel (Element 3D Bevel Copies 1..5)
    bevelCopies: 1,
    bevels: null,
    extrudeDepth: 40,
    bevelSize: 4,
    bevelSegments: 3,
    bevelProfile: 'round',      // 'round' | 'step' | 'concave'
    bevelSide: 'both',          // 'both' | 'front'
    presetId: 'default'
  };

  // ─── Text Preset Registry ─────────────────────────────────────────────────
  // Presets live in text/[name].js — each file calls FishTextEngine.registerPreset({...})
  // after text-engine.js loads. No presets are hardcoded here.
  const _textPresetRegistry = [];

  // ─── Animation Type Definitions ──────────────────────────────────────────
  // Legacy ids (bounce_1..4, pop/drop variants, shrink_drop, custom) all map to the single 'bounce'.
  const LEGACY_BOUNCE_IDS = {
    bounce_1: 1, bounce_2: 1, bounce_3: 1, bounce_4: 1,
    bounce_pop: 1, bounce_drop: 1, bounce_out: 1,
    pop_in: 1, pop_out: 1, shrink_drop: 1,
    overshoot_slide: 1, elastic_wobble: 1,
    wave_drop: 1, wave_pop: 1, wave_out: 1,
    custom: 1
  };

  const VALID_IN_OUT_MODES = {
    linear: 1,
    ease_out: 1,
    ease_in_out: 1,
    overshoot: 1,
    bounce: 1,
    elastic: 1,
    glitch: 1
  };

  function normalizeAnimIn(anim, legacyEase) {
    if (!anim || anim === 'none') return 'none';
    if (VALID_IN_OUT_MODES[anim]) return anim;
    if (anim === 'back') return 'overshoot';
    if (LEGACY_BOUNCE_IDS[anim]) return 'bounce';
    if (anim === 'transform') {
      if (legacyEase === 'linear') return 'linear';
      if (legacyEase === 'ease_in_out') return 'ease_in_out';
      if (legacyEase === 'back') return 'overshoot';
      if (legacyEase === 'elastic') return 'elastic';
      return 'ease_out';
    }
    if (anim === 'fade' || anim === 'fade_up' || anim === 'fade_down' || anim === 'wave' || anim === 'slide_out' || anim === 'typewriter') {
      return 'ease_out';
    }
    return 'none';
  }

  function normalizeAnimMid(anim) {
    if (!anim || anim === 'none') return 'none';
    if (anim === 'linear' || anim === 'smooth' || anim === 'ping_pong' || anim === 'loop' || anim === 'random' || anim === 'glitch') {
      return anim;
    }
    // Map legacy ids cleanly onto pure In-to-Out interpolation modes
    if (anim === 'transform') return 'smooth';
    if (anim === 'wave' || anim === 'swing' || anim === 'pulse') return 'ping_pong';
    if (anim === 'float' || anim === 'jitter') return 'random';
    return 'none';
  }

  function normalizeAnimOut(anim, legacyEase) {
    return normalizeAnimIn(anim, legacyEase);
  }

  const ANIMATION_IN_TYPES = [
    { id: 'none',        label: 'None',       desc: 'Static crisp typography' },
    { id: 'linear',      label: 'Linear',     desc: 'Constant speed interpolation from From values' },
    { id: 'ease_out',    label: 'Ease Out',   desc: 'Smooth exponential deceleration from From values' },
    { id: 'ease_in_out', label: 'Easy Ease',  desc: 'Smooth acceleration and deceleration from From values' },
    { id: 'overshoot',   label: 'Overshoot',  desc: 'Settles past rest and eases back, driven by From values' },
    { id: 'bounce',      label: 'Bounce',     desc: 'Spring physics settle driven by From and Spring values' },
    { id: 'elastic',     label: 'Elastic',    desc: 'Elastic oscillation settle driven by From values' },
    { id: 'glitch',      label: 'Glitch',     desc: 'Stepped digital glitch interpolation from From values' }
  ];

  const ANIMATION_MID_TYPES = [
    { id: 'none',      label: 'None',      desc: 'No middle transition' },
    { id: 'linear',    label: 'Linear',    desc: 'Straight one-way transition from In to Out' },
    { id: 'smooth',    label: 'Smooth',    desc: 'Eased one-way transition from In to Out' },
    { id: 'ping_pong', label: 'Ping-Pong', desc: 'Back-and-forth oscillation between In and Out' },
    { id: 'loop',      label: 'Loop',      desc: 'Repeating one-way cycle from In to Out' },
    { id: 'random',    label: 'Random',    desc: 'Smooth random drift between In and Out' },
    { id: 'glitch',    label: 'Glitch',    desc: 'Digital stepped glitch between In and Out' }
  ];

  const ANIMATION_OUT_TYPES = [
    { id: 'none',        label: 'None',       desc: 'Static until end of clip' },
    { id: 'linear',      label: 'Linear',     desc: 'Constant speed exit driven by To values' },
    { id: 'ease_out',    label: 'Ease Out',   desc: 'Smooth exponential exit driven by To values' },
    { id: 'ease_in_out', label: 'Easy Ease',  desc: 'Smooth acceleration and deceleration driven by To values' },
    { id: 'overshoot',   label: 'Overshoot',  desc: 'Anticipation windup then exit, driven by To values' },
    { id: 'bounce',      label: 'Bounce',     desc: 'Spring physics exit driven by To and Spring values' },
    { id: 'elastic',     label: 'Elastic',    desc: 'Elastic windup exit driven by To values' },
    { id: 'glitch',      label: 'Glitch',     desc: 'Stepped digital glitch interpolation to To values' }
  ];

  const ANIMATION_TYPES = ANIMATION_IN_TYPES;

  // ─── Easing helpers (AE-style ease curves) ───────────────────────────────
  const clamp01 = (v) => (v < 0 ? 0 : (v > 1 ? 1 : v));
  const smoothstep = (a, b, v) => {
    const x = clamp01((v - a) / (b - a));
    return x * x * (3 - 2 * x);
  };
  const easeOutCubic = (x) => 1 - Math.pow(1 - x, 3);
  const easeOutQuint = (x) => 1 - Math.pow(1 - x, 5);

  const TEXT_EASES = {
    linear:      (x) => x,
    ease_out:    (x) => easeOutQuint(x),                                  // AE expo-style ease out
    ease_in_out: (x) => x * x * x * (x * (x * 6 - 15) + 10),              // smootherstep (Easy Ease)
    back:        (x) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); },
    elastic:     (x) => (x <= 0 ? 0 : (x >= 1 ? 1 : Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * (2 * Math.PI) / 3) + 1))
  };

  function evalGlitchEase(u, seed) {
    if (u <= 0) return 0;
    if (u >= 1) return 1;
    const steps = 14;
    const q = Math.floor(u * steps);
    const base = (q + 0.5) / steps;
    const h1 = Math.sin((q + 1) * 9187.13 + seed * 1597.37);
    const h2 = Math.cos((q + 1) * 4721.79 + seed * 883.19);
    const env = Math.sin(u * Math.PI);
    if (Math.abs(h1) > 0.58) {
      return h1 > 0
        ? clamp01(u + (1 - u) * (0.55 + 0.45 * Math.abs(h2)))
        : clamp01(u * 0.15 * Math.abs(h2));
    }
    return clamp01(Math.round(clamp01(base + h2 * 0.38 * env) * 6) / 6);
  }

  /**
   * Extra padding (unscaled px) so stroke / shadow / glow / long shadow never clip at buffer edge.
   */
  function computeEffectPad(p) {
    const longPad   = p.longShadow ? (Number(p.longShadowLength) || 0) + 10 : 0;
    const shadowPad = p.shadowEnabled
      ? (Number(p.shadowBlur) || 0) + Math.max(Math.abs(Number(p.shadowOffsetX) || 0), Math.abs(Number(p.shadowOffsetY) || 0)) + 6
      : 0;
    const glowPad   = p.neonGlow ? (Number(p.neonGlowBlur) || 0) * 1.5 + 4 : 0;
    const isStrokeOn = p.strokeEnabled !== undefined ? Boolean(p.strokeEnabled) : ((Number(p.strokeWidth) || 0) > 0);
    const strokePad = (isStrokeOn && (Number(p.strokeWidth) || 0) > 0) ? (Number(p.strokeWidth) / 2 + 2) : 0;
    return Math.max(longPad, shadowPad, glowPad) + strokePad;
  }

  function fillAnimTarget(out, px, py, pz, rx, ry, rz, scl, op, ez, resScale, is3D) {
    const num = (v, d) => (v !== undefined && v !== '' && v !== null && isFinite(Number(v))) ? Number(v) : d;
    const oPx = num(px, 0);
    const oPy = num(py, 0);
    const oPz = is3D ? num(pz, 0) : 0;
    const oRx = is3D ? num(rx, 0) : 0;
    const oRy = is3D ? num(ry, 0) : 0;
    const oRz = num(rz, 0);
    const oScl = num(scl, 100);
    const oOp = num(op, 100);
    const hasSpatial = oPx !== 0 || oPy !== 0 || oPz !== 0 || oRx !== 0 || oRy !== 0 || oRz !== 0 || oScl !== 100;
    const hasOpacity = oOp !== 100;
    const t = out || {};
    t.active = hasSpatial || hasOpacity;
    t.hasSpatial = hasSpatial;
    t.hasOpacity = hasOpacity;
    t.posX = oPx * resScale;
    t.posY = oPy * resScale;
    t.posZ = oPz * resScale;
    t.rotX = oRx;
    t.rotY = oRy;
    t.rot = oRz;
    t.scl = oScl / 100;
    t.op = clamp01(oOp / 100);
    t.ease = TEXT_EASES[ez] || TEXT_EASES.ease_out;
    return t;
  }

  /**
   * Build timing config shared by every glyph in one render pass.
   * AE Range Selector model: total IN duration = spread (offset sweep) + per-unit duration.
   * Large per-unit duration vs small step => many glyphs animate simultaneously (smooth overlap).
   */
  function resolveModeEaseKey(mode) {
    if (mode === 'linear') return 'linear';
    if (mode === 'ease_in_out') return 'ease_in_out';
    if (mode === 'overshoot') return 'back';
    if (mode === 'elastic') return 'elastic';
    return 'ease_out';
  }

  function buildAnimConfig(p, normIn, normOut, inDur, outDur, outStartSec, totalUnits, fontSize, resScale = 1, is3D = false, clipDur = 5, outCfg = null) {
    const inAll  = p.animInOrder === 'all';
    const midAll = p.animMidOrder === 'all';
    const outAll = p.animOutOrder === 'all';

    const animStagger = Number(p.animStagger) >= 0 ? Number(p.animStagger) : 0.5;
    const spreadRatio = Math.min(0.85, Math.max(0, animStagger));
    const inSpread = (!inAll && totalUnits > 1) ? inDur * spreadRatio : 0;
    const inUnitDur = inAll ? inDur : Math.max(inDur * 0.15, inDur - inSpread);
    const inStep = (!inAll && totalUnits > 1) ? inSpread / (totalUnits - 1) : 0;

    const rawOutStagger = (p.animOutStagger !== undefined && p.animOutStagger !== '' && p.animOutStagger !== null && Number.isFinite(Number(p.animOutStagger)))
      ? Number(p.animOutStagger)
      : 0.5;
    const outSpreadRatio = Math.min(0.85, Math.max(0, rawOutStagger));
    const outSpread = (!outAll && totalUnits > 1) ? outDur * outSpreadRatio : 0;
    const outUnitDur = outAll ? outDur : Math.max(outDur * 0.15, outDur - outSpread);
    const outStep = (!outAll && totalUnits > 1) ? outSpread / (totalUnits - 1) : 0;

    const normMid = normalizeAnimMid(p.animMid || 'none');
    const midDur = Math.max(0.15, Number(p.animMidDuration) || 1.5);
    const midStagger = midAll ? 0 : (Number.isFinite(Number(p.animMidStagger)) ? Math.max(0, Math.min(1, Number(p.animMidStagger))) : 0.5);
    const safeClipDur = Math.max(0.2, Number(clipDur) || 5);

    const cfg = outCfg || {};
    const inEaseKey = resolveModeEaseKey(normIn);
    const outEaseKey = resolveModeEaseKey(normOut);
    const aIn = fillAnimTarget(cfg.aIn, p.animPosX, p.animPosY, p.animPosZ, p.animRotX, p.animRotY, p.animRotation, p.animScale, p.animOpacity, inEaseKey, resScale, is3D);
    const aOut = fillAnimTarget(cfg.aOut, p.animOutPosX, p.animOutPosY, p.animOutPosZ, p.animOutRotX, p.animOutRotY, p.animOutRotation, p.animOutScale, p.animOutOpacity, outEaseKey, resScale, is3D);
    const aMidIn = fillAnimTarget(cfg.aMidIn, p.animMidInPosX, p.animMidInPosY, p.animMidInPosZ, p.animMidInRotX, p.animMidInRotY, p.animMidInRotation, p.animMidInScale, p.animMidInOpacity, p.animMidEase, resScale, is3D);
    const aMidOut = fillAnimTarget(cfg.aMidOut, p.animMidOutPosX, p.animMidOutPosY, p.animMidOutPosZ, p.animMidOutRotX, p.animMidOutRotY, p.animMidOutRotation, p.animMidOutScale, p.animMidOutOpacity, p.animMidEase, resScale, is3D);

    cfg.normIn = normIn;
    cfg.normMid = normMid;
    cfg.normOut = normOut;
    cfg.inDur = inDur;
    cfg.midDur = midDur;
    cfg.outDur = outDur;
    cfg.outStartSec = outStartSec;
    cfg.clipDur = safeClipDur;
    cfg.fontSize = fontSize;
    cfg.totalUnits = totalUnits;
    cfg.is3D = Boolean(is3D);
    cfg.inAll = inAll;
    cfg.midAll = midAll;
    cfg.outAll = outAll;
    cfg.inRtl = p.animInOrder === 'rtl';
    cfg.midRtl = p.animMidOrder === 'rtl';
    cfg.outRtl = p.animOutOrder === 'rtl';
    cfg.midStagger = midStagger;
    cfg.midEase = TEXT_EASES[p.animMidEase] || TEXT_EASES.ease_in_out;
    cfg.inStep = inStep;
    cfg.inUnitDur = inUnitDur;
    cfg.inFadeDur = Math.max(0.05, inUnitDur * 0.35);
    cfg.outStep = outStep;
    cfg.outUnitDur = outUnitDur;
    cfg.decay = Number(p.animDecay) > 0 ? Number(p.animDecay) : 7.0;
    cfg.freq = Number(p.animFreq) > 0 ? Number(p.animFreq) : 3;
    cfg.amp = Number(p.animAmplitude) > 0 ? Number(p.animAmplitude) : 0.6;
    cfg.outDecay = Number(p.animOutDecay) > 0 ? Number(p.animOutDecay) : cfg.decay;
    cfg.outFreq = Number(p.animOutFreq) > 0 ? Number(p.animOutFreq) : cfg.freq;
    cfg.outAmp = Number(p.animOutAmplitude) > 0 ? Number(p.animOutAmplitude) : cfg.amp;
    cfg.speed = Number(p.animSpeed) || 1.0;
    cfg.aIn = aIn;
    cfg.aMidIn = aMidIn;
    cfg.aMidOut = aMidOut;
    cfg.aOut = aOut;

    // Randomize (Position, Rotation, Displace) for IN, MID, OUT (supports +/- values)
    const inRP = (Number(p.animInRandPos) || 0) * resScale;
    const inRR = (Number(p.animInRandRot) || 0);
    const inRD = (Number(p.animInRandDisplace) || 0) * resScale;
    cfg.inRandPos = inRP; cfg.inRandRot = inRR; cfg.inRandDisp = inRD;
    if (inRP !== 0 || inRR !== 0 || inRD !== 0) aIn.active = true;

    const midInRP = (Number(p.animMidInRandPos) || 0) * resScale;
    const midInRR = (Number(p.animMidInRandRot) || 0);
    const midInRD = (Number(p.animMidInRandDisplace) || 0) * resScale;
    const midRP = (Number(p.animMidRandPos) || 0) * resScale;
    const midRR = (Number(p.animMidRandRot) || 0);
    const midRD = (Number(p.animMidRandDisplace) || 0) * resScale;
    cfg.midInRandPos = midInRP; cfg.midInRandRot = midInRR; cfg.midInRandDisp = midInRD;
    cfg.midRandPos = midRP; cfg.midRandRot = midRR; cfg.midRandDisp = midRD;
    cfg.hasMidRand = (midInRP !== 0 || midInRR !== 0 || midInRD !== 0 || midRP !== 0 || midRR !== 0 || midRD !== 0);

    const outRP = (Number(p.animOutRandPos) || 0) * resScale;
    const outRR = (Number(p.animOutRandRot) || 0);
    const outRD = (Number(p.animOutRandDisplace) || 0) * resScale;
    cfg.outRandPos = outRP; cfg.outRandRot = outRR; cfg.outRandDisp = outRD;
    if (outRP !== 0 || outRR !== 0 || outRD !== 0) aOut.active = true;

    return cfg;
  }

  function _randHashSigned(seed) {
    const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
    return (s - Math.floor(s)) * 2 - 1;
  }

  function _randDisplaceWave(t, seed) {
    const x = t * 2.2;
    const i = Math.floor(x);
    const f = x - i;
    const u = f * f * (3 - 2 * f);
    const a = _randHashSigned(i + seed * 19.37);
    const b = _randHashSigned(i + 1 + seed * 19.37);
    return a + (b - a) * u;
  }

  /**
   * Evaluate one glyph's 2D/3D transform at absolute clip time `sec`.
   * Single source for 2D canvas, Classic 3D, Advance 3D mesh, and motion blur.
   */
  function evalGlyphAnim(cfg, sec, animIndex, charIndex, out) {
    const st = out || { offX: 0, offY: 0, offZ: 0, scaleX: 1, scaleY: 1, alpha: 1, rotX: 0, rotY: 0, rot: 0 };
    if (out) {
      st.offX = 0; st.offY = 0; st.offZ = 0;
      st.scaleX = 1; st.scaleY = 1; st.alpha = 1;
      st.rotX = 0; st.rotY = 0; st.rot = 0;
    }
    const { normIn, normMid, normOut } = cfg;
    let amtIn = 0;      // Unified IN factor: 1 = full "From" state, 0 = rest (drives Pos, Rot, Scale, and Opacity)
    let amtOut = 0;     // Unified OUT factor: 0 = rest, 1 = full "To" state (drives Pos, Rot, Scale, and Opacity)
    const idxIn  = cfg.inAll  ? 0 : (cfg.inRtl  ? Math.max(0, cfg.totalUnits - 1 - animIndex) : animIndex);
    const idxMid = cfg.midAll ? 0 : (cfg.midRtl ? Math.max(0, cfg.totalUnits - 1 - animIndex) : animIndex);
    const idxOut = cfg.outAll ? 0 : (cfg.outRtl ? Math.max(0, cfg.totalUnits - 1 - animIndex) : animIndex);

    // 1. IN (strictly active ONLY when normIn !== 'none' and user From parameters are non-neutral)
    if (normIn !== 'none' && cfg.aIn.active) {
      const t = sec - cfg.inStep * idxIn;
      const d = cfg.inUnitDur;
      if (t <= 0) {
        amtIn = 1.0;
      } else if (t >= d - 1e-6) {
        amtIn = 0.0;
      } else {
        const u = clamp01(t / d);
        if (normIn === 'bounce') {
          const tail = 1 - smoothstep(0.5, 1, u);
          const spring = Math.cos(cfg.freq * t * 2 * Math.PI) / Math.exp(cfg.decay * t);
          const k = spring >= 0 ? 1 : Math.min(2, cfg.amp / 0.6);
          amtIn = spring * k * tail;
        } else if (normIn === 'glitch') {
          const seedIn = cfg.inAll ? 0 : charIndex;
          amtIn = 1.0 - evalGlitchEase(u, seedIn);
        } else {
          amtIn = 1.0 - cfg.aIn.ease(u);
        }
      }
    }

    // 2. MIDDLE (purely interpolates user's Middle In <-> Middle Out parameters across the clip)
    if (normMid !== 'none') {
      const MI = cfg.aMidIn;
      const MO = cfg.aMidOut;
      if (MI.active || MO.active || cfg.hasMidRand) {
        const unitRatio = (!cfg.midAll && cfg.totalUnits > 1) ? (idxMid / Math.max(1, cfg.totalUnits - 1)) : 0;
        const phaseShift = unitRatio * cfg.midStagger;
        const seedIdx = cfg.midAll ? 0 : charIndex;
        let wMid = 0.0;

        if (normMid === 'linear' || normMid === 'smooth') {
          const totalSpan = Math.max(0.2, cfg.clipDur);
          const spreadFrac = cfg.midAll ? 0 : Math.min(0.75, cfg.midStagger * Math.min(1.2, cfg.midDur / totalSpan));
          const unitSpan = Math.max(0.1, totalSpan * (1.0 - spreadFrac));
          const unitStart = unitRatio * (totalSpan - unitSpan);
          const uM = clamp01((sec - unitStart) / unitSpan);
          wMid = (normMid === 'linear') ? uM : cfg.midEase(uM);
        } else if (normMid === 'ping_pong') {
          // Bolak-balik: In -> Out -> In every midDur seconds
          const cyc = (sec / cfg.midDur) - phaseShift;
          const s01 = 0.5 - 0.5 * Math.cos(cyc * Math.PI * 2);
          wMid = cfg.midEase(clamp01(s01));
        } else if (normMid === 'loop') {
          // One-way repeating cycle: In -> Out, In -> Out every midDur seconds
          const rawCyc = (sec / cfg.midDur) - phaseShift;
          const s01 = rawCyc < 0 ? 0 : (rawCyc - Math.floor(rawCyc));
          wMid = cfg.midEase(clamp01(s01));
        } else if (normMid === 'random') {
          // Smooth random drift between In and Out
          const rate = 1.0 / Math.max(0.15, cfg.midDur);
          const stepT = (sec - phaseShift * cfg.midDur) * rate + seedIdx * 1.73;
          const i0 = Math.floor(stepT);
          const frac = smoothstep(0, 1, stepT - i0);
          const h0 = Math.sin(i0 * 127.1 + seedIdx * 311.7) * 0.5 + 0.5;
          const h1 = Math.sin((i0 + 1) * 127.1 + seedIdx * 311.7) * 0.5 + 0.5;
          wMid = cfg.midEase(clamp01(h0 + (h1 - h0) * frac));
        } else if (normMid === 'glitch') {
          // Digital stepped glitch snapping between In (0) and Out (1)
          const rate = Math.max(4, Math.round(16 / Math.max(0.15, cfg.midDur)));
          const quant = Math.floor((sec - phaseShift * cfg.midDur) * rate);
          const hA = Math.sin(quant * 9187 + seedIdx * 1597);
          const hB = Math.cos(quant * 4721 + seedIdx * 883);
          wMid = Math.abs(hA) > 0.42 ? clamp01(0.35 + 0.65 * Math.abs(hB)) : 0.0;
        }

        st.offX += MI.posX + (MO.posX - MI.posX) * wMid;
        st.offY += MI.posY + (MO.posY - MI.posY) * wMid;
        st.offZ += MI.posZ + (MO.posZ - MI.posZ) * wMid;
        st.rotX += MI.rotX + (MO.rotX - MI.rotX) * wMid;
        st.rotY += MI.rotY + (MO.rotY - MI.rotY) * wMid;
        st.rot  += MI.rot  + (MO.rot  - MI.rot)  * wMid;
        const scM = Math.max(0, MI.scl + (MO.scl - MI.scl) * wMid);
        st.scaleX *= scM;
        st.scaleY *= scM;
        const opM = clamp01(MI.op + (MO.op - MI.op) * wMid);
        st.alpha *= opM;

        // Apply Middle Randomize (interpolates Middle In <-> Middle Out across wMid)
        if (cfg.hasMidRand) {
          const rs = charIndex + 17;
          const rp = cfg.midInRandPos + (cfg.midRandPos - cfg.midInRandPos) * wMid;
          const rr = cfg.midInRandRot + (cfg.midRandRot - cfg.midInRandRot) * wMid;
          const rd = cfg.midInRandDisp + (cfg.midRandDisp - cfg.midInRandDisp) * wMid;
          if (rp !== 0) {
            st.offX += _randHashSigned(rs * 1.13 + 3.1) * rp;
            st.offY += _randHashSigned(rs * 2.41 + 7.7) * rp;
            if (cfg.is3D) st.offZ += _randHashSigned(rs * 3.79 + 11.3) * rp;
          }
          if (rr !== 0) {
            st.rot += _randHashSigned(rs * 4.27 + 5.9) * rr;
            if (cfg.is3D) {
              st.rotX += _randHashSigned(rs * 5.11 + 13.1) * rr * 0.5;
              st.rotY += _randHashSigned(rs * 6.37 + 19.4) * rr * 0.5;
            }
          }
          if (rd !== 0) {
            st.offX += _randDisplaceWave(sec, rs + 101) * rd;
            st.offY += _randDisplaceWave(sec, rs + 211) * rd;
            if (cfg.is3D) st.offZ += _randDisplaceWave(sec, rs + 307) * rd * 0.7;
          }
        }
      }
    }

    // 3. OUT (strictly active ONLY when normOut !== 'none' and user To parameters are non-neutral, additive on top of IN + MIDDLE)
    if (normOut !== 'none' && cfg.aOut.active && sec >= cfg.outStartSec) {
      const tOut = (sec - cfg.outStartSec) - idxOut * cfg.outStep;
      const d = cfg.outUnitDur;
      if (tOut > 0) {
        if (tOut >= d - 1e-6) {
          amtOut = 1.0;
        } else {
          const uOut = clamp01(tOut / d);
          if (normOut === 'bounce') {
            const uRem = 1.0 - uOut;
            const tRem = Math.max(0, d - tOut);
            const tail = 1 - smoothstep(0.5, 1, uRem);
            const spring = Math.cos(cfg.outFreq * tRem * 2 * Math.PI) / Math.exp(cfg.outDecay * tRem);
            const k = spring >= 0 ? 1 : Math.min(2, cfg.outAmp / 0.6);
            amtOut = spring * k * tail;
          } else if (normOut === 'glitch') {
            const seedOut = cfg.outAll ? 0 : charIndex;
            amtOut = evalGlitchEase(uOut, seedOut + 37);
          } else if (normOut === 'overshoot' || normOut === 'elastic') {
            amtOut = 1.0 - cfg.aOut.ease(1.0 - uOut);
          } else {
            amtOut = cfg.aOut.ease(uOut);
          }
        }
      }
    }

    // Apply IN ("From") and OUT ("To") offsets uniformly across Position, Rotation, Scale, and Opacity
    const A = cfg.aIn, O = cfg.aOut;
    if (normIn !== 'none' && A.active) {
      if (amtIn !== 0) {
        st.offX += A.posX * amtIn;
        st.offY += A.posY * amtIn;
        st.offZ += A.posZ * amtIn;
        st.rotX += A.rotX * amtIn;
        st.rotY += A.rotY * amtIn;
        st.rot  += A.rot  * amtIn;
        const sc = Math.max(0, 1 + (A.scl - 1) * amtIn);
        st.scaleX *= sc; st.scaleY *= sc;
        // Apply IN Randomize (Position, Rotation, Displace)
        if (cfg.inRandPos !== 0 || cfg.inRandRot !== 0 || cfg.inRandDisp !== 0) {
          const rs = charIndex + 5;
          if (cfg.inRandPos !== 0) {
            st.offX += _randHashSigned(rs * 1.31 + 2.3) * cfg.inRandPos * amtIn;
            st.offY += _randHashSigned(rs * 2.57 + 8.1) * cfg.inRandPos * amtIn;
            if (cfg.is3D) st.offZ += _randHashSigned(rs * 3.89 + 14.7) * cfg.inRandPos * amtIn;
          }
          if (cfg.inRandRot !== 0) {
            st.rot += _randHashSigned(rs * 4.63 + 6.2) * cfg.inRandRot * amtIn;
            if (cfg.is3D) {
              st.rotX += _randHashSigned(rs * 5.41 + 17.5) * cfg.inRandRot * 0.5 * amtIn;
              st.rotY += _randHashSigned(rs * 6.77 + 23.9) * cfg.inRandRot * 0.5 * amtIn;
            }
          }
          if (cfg.inRandDisp !== 0) {
            st.offX += _randDisplaceWave(sec, rs + 41) * cfg.inRandDisp * amtIn;
            st.offY += _randDisplaceWave(sec, rs + 83) * cfg.inRandDisp * amtIn;
            if (cfg.is3D) st.offZ += _randDisplaceWave(sec, rs + 127) * cfg.inRandDisp * 0.7 * amtIn;
          }
        }
      }
      if (A.hasOpacity) {
        const tIn = sec - cfg.inStep * idxIn;
        const uIn = clamp01(tIn / cfg.inUnitDur);
        const settledIn = (normIn === 'bounce' && tIn > 0 && cfg.freq * tIn >= 0.25) || (normIn === 'elastic' && uIn >= 0.225);
        const amtOpIn = settledIn ? 0.0 : clamp01(amtIn);
        st.alpha *= clamp01(1.0 + (A.op - 1.0) * amtOpIn);
      }
    }
    if (normOut !== 'none' && O.active) {
      if (amtOut !== 0) {
        st.offX += O.posX * amtOut;
        st.offY += O.posY * amtOut;
        st.offZ += O.posZ * amtOut;
        st.rotX += O.rotX * amtOut;
        st.rotY += O.rotY * amtOut;
        st.rot  += O.rot  * amtOut;
        const sc = Math.max(0, 1 + (O.scl - 1) * amtOut);
        st.scaleX *= sc; st.scaleY *= sc;
        // Apply OUT Randomize (Position, Rotation, Displace)
        if (cfg.outRandPos !== 0 || cfg.outRandRot !== 0 || cfg.outRandDisp !== 0) {
          const rs = charIndex + 29;
          if (cfg.outRandPos !== 0) {
            st.offX += _randHashSigned(rs * 1.47 + 4.9) * cfg.outRandPos * amtOut;
            st.offY += _randHashSigned(rs * 2.71 + 9.3) * cfg.outRandPos * amtOut;
            if (cfg.is3D) st.offZ += _randHashSigned(rs * 3.97 + 16.1) * cfg.outRandPos * amtOut;
          }
          if (cfg.outRandRot !== 0) {
            st.rot += _randHashSigned(rs * 4.87 + 7.4) * cfg.outRandRot * amtOut;
            if (cfg.is3D) {
              st.rotX += _randHashSigned(rs * 5.73 + 21.8) * cfg.outRandRot * 0.5 * amtOut;
              st.rotY += _randHashSigned(rs * 6.91 + 29.2) * cfg.outRandRot * 0.5 * amtOut;
            }
          }
          if (cfg.outRandDisp !== 0) {
            st.offX += _randDisplaceWave(sec, rs + 151) * cfg.outRandDisp * amtOut;
            st.offY += _randDisplaceWave(sec, rs + 193) * cfg.outRandDisp * amtOut;
            if (cfg.is3D) st.offZ += _randDisplaceWave(sec, rs + 239) * cfg.outRandDisp * 0.7 * amtOut;
          }
        }
      }
      if (O.hasOpacity) {
        const tOut = (sec - cfg.outStartSec) - idxOut * cfg.outStep;
        const tRem = cfg.outUnitDur - tOut;
        const uRem = clamp01(tRem / cfg.outUnitDur);
        const settledOut = (normOut === 'bounce' && tRem > 0 && cfg.outFreq * tRem >= 0.25) || (normOut === 'elastic' && uRem >= 0.225);
        const amtOpOut = settledOut ? 0.0 : clamp01(amtOut);
        st.alpha *= clamp01(1.0 + (O.op - 1.0) * amtOpOut);
      }
    }

    return st;
  }


  const _scratchGlyphAnim2D = { offX: 0, offY: 0, offZ: 0, scaleX: 1, scaleY: 1, alpha: 1, rotX: 0, rotY: 0, rot: 0 };

  class FishTextEngine {
    // Registry access — consumed by editor.js renderTextPresetsGrid / addTextLayer
    static get PRESETS() { return _textPresetRegistry; }
    static get ANIMATIONS() { return ANIMATION_IN_TYPES; }
    static get ANIMATION_IN_TYPES() { return ANIMATION_IN_TYPES; }
    static get ANIMATION_MID_TYPES() { return ANIMATION_MID_TYPES; }
    static get ANIMATION_OUT_TYPES() { return ANIMATION_OUT_TYPES; }
    static get DEFAULT_PROPS() { return DEFAULT_TEXT_PROPS; }

    /**
     * Register a text preset from an external text/[name].js plugin file.
     * @param {{ id:string, name:string, desc:string, props:object }} preset
     */
    static registerPreset(preset) {
      if (!preset || !preset.id) return;
      // Prevent duplicate registration
      const existing = _textPresetRegistry.findIndex(p => p.id === preset.id);
      if (existing >= 0) {
        _textPresetRegistry[existing] = preset;
      } else {
        _textPresetRegistry.push(preset);
      }
    }

    static unregisterPreset(presetId) {
      if (!presetId) return false;
      const idx = _textPresetRegistry.findIndex(p => p.id === presetId && p.isUserSaved);
      if (idx >= 0) {
        _textPresetRegistry.splice(idx, 1);
        return true;
      }
      return false;
    }

    static setUserPresets(list) {
      for (let i = _textPresetRegistry.length - 1; i >= 0; i--) {
        if (_textPresetRegistry[i] && _textPresetRegistry[i].isUserSaved) {
          _textPresetRegistry.splice(i, 1);
        }
      }
      if (Array.isArray(list)) {
        list.forEach(item => {
          if (item && item.id) {
            _textPresetRegistry.push(Object.assign({}, item, { isUserSaved: true }));
          }
        });
      }
    }

    static getDefaultProps() {
      return Object.assign({}, DEFAULT_TEXT_PROPS);
    }

    static getPresets() {
      return _textPresetRegistry;
    }

    static getPreset(presetId) {
      return _textPresetRegistry.find(p => p.id === presetId) || _textPresetRegistry[0] || null;
    }

    /**
     * Measure text dimensions accurately across multiple lines.
     */
    static measureText(ctx, text, font, letterSpacing = 0, lineHeightMultiplier = 1.2) {
      ctx.save();
      ctx.font = font;
      const lines = String(text || '').split('\n');
      let maxWidth = 0;
      const match = String(font || '').match(/(\d+(?:\.\d+)?)\s*px/i);
      const fontSize = match ? parseFloat(match[1]) : (parseFloat(font) || 64);
      const mult = (Number.isFinite(lineHeightMultiplier) && lineHeightMultiplier > 0) ? lineHeightMultiplier : 1.2;
      const lineH = fontSize * mult;

      lines.forEach(line => {
        let w = 0;
        if (letterSpacing > 0) {
          for (let i = 0; i < line.length; i++) {
            w += ctx.measureText(line[i]).width + letterSpacing;
          }
        } else {
          w = ctx.measureText(line).width;
        }
        if (w > maxWidth) maxWidth = w;
      });

      ctx.restore();
      return {
        width: Math.ceil(maxWidth),
        height: Math.ceil(lines.length * lineH),
        lineHeight: lineH,
        lines
      };
    }

    /**
     * Calculate dynamic tight bounding dimensions for text layer (no fixed box locking).
     */
    static getNaturalSize(layer) {
      if (!layer) return { width: 320, height: 100 };
      const rawTp = layer.textProps || {};
      if (!layer._textDirty && layer._cachedNaturalSize && layer._cachedNatTpRef === rawTp && layer._cachedNatText === rawTp.text && layer._cachedNatFontSize === rawTp.fontSize) {
        return layer._cachedNaturalSize;
      }
      const p = Object.assign({}, DEFAULT_TEXT_PROPS, rawTp);
      const font = (p.fontStyle || 'normal') + ' ' + (p.fontWeight || 'bold') + ' ' + (p.fontSize || 64) + 'px ' + (p.fontFamily || 'Cal Sans');
      
      if (!this._measureCanvas) {
        this._measureCanvas = document.createElement('canvas');
        this._measureCtx = this._measureCanvas.getContext('2d');
      }
      const ctx = this._measureCtx;
      const measure = this.measureText(ctx, p.text || 'Text', font, p.letterSpacing || 0, p.lineHeight || 1.15);

      const padX = p.badgeEnabled ? (p.badgePaddingX * 2 + 16) : 24;
      const padY = p.badgeEnabled ? (p.badgePaddingY * 2 + 16) : 16;
      const shadowPad = computeEffectPad(p);

      const w = Math.max(40, Math.ceil(measure.width + padX + shadowPad * 2));
      const h = Math.max(30, Math.ceil(measure.height + padY + shadowPad * 2));

      const res = {
        width: w,
        height: h,
        textWidth: measure.width,
        textHeight: measure.height,
        lines: measure.lines,
        lineHeight: measure.lineHeight
      };
      layer._cachedNaturalSize = res;
      layer._cachedNatTpRef = rawTp;
      layer._cachedNatText = rawTp.text;
      layer._cachedNatFontSize = rawTp.fontSize;
      return res;
    }

    /**
     * Authentic After Effects inertia decay bounce & spring expressions.
     * Evaluates live scale, squash & stretch, translation offset, and alpha at localSec.
     */
    static getAnimTransform(layer, localSec = 0, clipDur = 5) {
      // Staggered character-level animations are evaluated per-glyph inside renderTextToCanvas,
      // preserving layer layout and typography without whole-box distortion.
      return { scaleX: 1.0, scaleY: 1.0, offX: 0, offY: 0, alpha: 1.0 };
    }

    /**
     * Render Text to an offscreen buffer canvas with dynamic resolution.
     */
    static renderTextToCanvas(layer, canvas, targetW, targetH, localSec = 0, clipDur = 5, isSubSample = false) {
      if (!canvas || typeof canvas.getContext !== 'function' || !layer) return canvas;
      const ctx = canvas.getContext('2d');
      if (!ctx) return canvas;

      const rawTp = layer.textProps || {};
      if (layer._textDirty || !layer._cachedTextProps || layer._cachedTextPropsRef !== rawTp || layer._cachedTextContent !== layer.text) {
        layer._cachedTextProps = Object.assign({}, DEFAULT_TEXT_PROPS, rawTp);
        layer._cachedTextPKey = JSON.stringify(layer._cachedTextProps);
        layer._cachedTextPropsRef = rawTp;
        layer._cachedTextContent = layer.text;
      }
      const p = layer._cachedTextProps;
      const isAdv3D = Boolean(typeof window !== 'undefined' && window.Fish3DText && typeof window.Fish3DText.isAdvance3DActive === 'function' && window.Fish3DText.isAdvance3DActive(layer));
      if (layer._lastRenderedAdv3D !== isAdv3D) {
        layer._textDirty = true;
        layer._lastRenderedAdv3D = isAdv3D;
      }

      // Advance 3D Mesh Fast-Path: geometry renders directly via WebGL VBOs/VAOs in Fish3DText.
      // Keep _textPadX/_textPadY = 0 so wireframe and 3D mesh share identical 1:1 unpadded bounds,
      // and draw a tiny 1-shot preview only when text changes so timeline micro-thumbnails stay sharp.
      if (isAdv3D) {
        if (layer._textDirty && typeof window.Fish3DText.invalidateLayerMesh === 'function') {
          window.Fish3DText.invalidateLayerMesh(layer);
        }
        layer._textPadX = 0;
        layer._textPadY = 0;
        layer._textNaturalW = Math.max(1, Math.round(targetW || 320));
        layer._textNaturalH = Math.max(1, Math.round(targetH || 100));
        layer._textResScaleApplied = 1.0;
        const fast3dKey = '3d_' + layer._cachedTextPKey;
        if (!layer._textDirty && canvas._lastRenderKey === fast3dKey && canvas.width > 0 && canvas.height > 0) {
          return canvas;
        }
        const tw = 128;
        const th = 64;
        if (canvas.width !== tw || canvas.height !== th) {
          canvas.width = tw;
          canvas.height = th;
        }
        ctx.clearRect(0, 0, tw, th);
        ctx.save();
        ctx.font = (p.fontStyle || 'normal') + ' ' + (p.fontWeight || '700') + ' 22px ' + (p.fontFamily || 'Cal Sans');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = p.fillColor || '#ffffff';
        const firstLine = String(p.text || 'Text').split('\n')[0].slice(0, 16);
        ctx.fillText(firstLine, tw * 0.5, th * 0.5);
        ctx.restore();
        canvas._lastRenderKey = fast3dKey;
        canvas._contentVersion = (canvas._contentVersion || 0) + 1;
        layer._textDirty = false;
        return canvas;
      }

      const MAX_BUFFER_DIM = 4096;
      const baseFontSize = Number(p.fontSize) || 64;
      let resScale = Math.min(2.5, Math.max(1.0, Number(layer && layer._textResScale) || 1.0));

      // Guard: clamp effective font size to 240px to prevent buffer texture explosion
      if (baseFontSize * resScale > 240) {
        resScale = Math.max(1.0, 240 / baseFontSize);
      }

      const effectiveAnimIn = p.animIn || (p.animation && p.animation !== 'none' ? p.animation : 'none');
      const normIn = normalizeAnimIn(effectiveAnimIn, p.animEase);
      const inDur = Math.max(0.1, Number(p.animInDuration || p.animDuration) || 0.8);

      const normMid = normalizeAnimMid(p.animMid || 'none');

      const effectiveAnimOut = p.animOut || 'none';
      const normOut = normalizeAnimOut(effectiveAnimOut, p.animOutEase);
      const outDur = Math.max(0.1, Number(p.animOutDuration) || 0.6);
      const outStartSec = Math.max(inDur, clipDur - outDur);

      const isContinuous = (normMid !== 'none');
      const projFps = (typeof window.getProjectFps === 'function') ? window.getProjectFps() : 60;
      const quant = Math.max(30, Math.round(projFps * 2));
      const timeKey = isSubSample
        ? ('sub_' + Math.round(localSec * 24000))
        : (isContinuous
            ? Math.round(localSec * quant)
            : ((normIn === 'none' && normOut === 'none')
                ? 'static'
                : ((localSec >= inDur && (normOut === 'none' || localSec < outStartSec))
                    ? 'steady'
                    : Math.round(localSec * quant))));

      const pKey = layer._cachedTextPKey + (layer.is3D ? '_3d1' : '_3d0');
      const _mbE = (typeof window !== 'undefined') ? window.FishMotionBlurEngine : null;
      let mbSig = '0';
      if (_mbE && layer && typeof _mbE.isLayerActive === 'function' && _mbE.isLayerActive(layer)) {
        const c = _mbE.getConfig();
        mbSig = `${c.shutterAngle}_${c.shutterPhase}`;
      }
      const renderKey = `${pKey}_${resScale}_${targetW}_${targetH}_${timeKey}_mb${mbSig}`;
      const isStaticKey = (timeKey === 'static');

      const w = (typeof window !== 'undefined') ? window : {};
      const isExport = !!(w._isExportingVideo === true || w._isExportingSequence === true || w.isExporting === true);
      const isInteracting = !!(w.isTransformInteracting && !isExport);
      const mbEng = _mbE;
      const mbOn = !isInteracting && !isSubSample && !isStaticKey && mbEng && (typeof mbEng.isEffectBlurActive === 'function' ? mbEng.isEffectBlurActive(layer) : (typeof mbEng.isLayerActive === 'function' && mbEng.isLayerActive(layer)));

      const expectedRenderKey = renderKey + (mbOn ? '_mb' : '_crisp');
      if (!layer._textDirty && canvas._lastRenderKey === expectedRenderKey && canvas.width > 0 && canvas.height > 0) {
        return canvas;
      }

      let fontSize = baseFontSize * resScale;
      let letterSpacing = (p.letterSpacing || 0) * resScale;

      let font = (p.fontStyle || 'normal') + ' ' + (p.fontWeight || 'bold') + ' ' + fontSize + 'px ' + (p.fontFamily || 'Cal Sans');
      let measure = this.measureText(ctx, p.text || 'Text', font, letterSpacing, p.lineHeight);

      let padX = (p.badgeEnabled ? (p.badgePaddingX * 2 + 16) : 24) * resScale;
      let padY = (p.badgeEnabled ? (p.badgePaddingY * 2 + 16) : 16) * resScale;
      let shadowPad = computeEffectPad(p) * resScale;

      let contentW = Math.max(Math.ceil((targetW || 0) * resScale), Math.ceil(measure.width  + padX + shadowPad * 2));
      let contentH = Math.max(Math.ceil((targetH || 0) * resScale), Math.ceil(measure.height + padY + shadowPad * 2));

      // Extra canvas padding so characters can animate/bounce freely outside the text box without clipping (AE style)
      // Clamped to safe range to avoid GPU texture overflow
      const maxAnimOffsetY = Math.max(
        Math.abs(Number(p.animPosY) || 0),
        Math.abs(Number(p.animOutPosY) || 0),
        Math.abs(Number(p.animMidInPosY) || 0),
        Math.abs(Number(p.animMidOutPosY) || 0)
      );
      const maxAnimOffsetX = Math.max(
        Math.abs(Number(p.animPosX) || 0),
        Math.abs(Number(p.animOutPosX) || 0),
        Math.abs(Number(p.animMidInPosX) || 0),
        Math.abs(Number(p.animMidOutPosX) || 0),
        layer.is3D ? Math.max(Math.abs(Number(p.animPosZ) || 0), Math.abs(Number(p.animOutPosZ) || 0), Math.abs(Number(p.animMidInPosZ) || 0), Math.abs(Number(p.animMidOutPosZ) || 0)) * 0.45 : 0
      );
      const maxScale = Math.max(
        1,
        (Number(p.animScale) || 100) / 100,
        (Number(p.animOutScale) || 100) / 100,
        (Number(p.animMidInScale) || 100) / 100,
        (Number(p.animMidOutScale) || 100) / 100
      );

      const baseAnimPadX = Math.ceil(Math.max(fontSize * maxScale * 0.75, 40 * resScale));
      const baseAnimPadY = Math.ceil(Math.max(fontSize * maxScale * 1.0, 60 * resScale));

      let animPadX = Math.ceil(baseAnimPadX + maxAnimOffsetX * resScale * 1.8);
      let animPadY = Math.ceil(baseAnimPadY + maxAnimOffsetY * resScale * 1.8);

      let reqW = contentW + animPadX * 2;
      let reqH = contentH + animPadY * 2;

      // Safe hardware texture clamp: automatically downscale resScale if buffer dimensions exceed MAX_BUFFER_DIM
      // For animated text during preview, enforce MAX_PIXELS <= 2.2 Megapixels to prevent 60fps drops
      const isAnim = (normIn !== 'none' || normOut !== 'none' || isContinuous || maxAnimOffsetY > 0 || maxAnimOffsetX > 0);
      const MAX_PIXELS = (isAnim && !isExport) ? (1920 * 1152) : (MAX_BUFFER_DIM * MAX_BUFFER_DIM);
      if (reqW > MAX_BUFFER_DIM || reqH > MAX_BUFFER_DIM || (reqW * reqH > MAX_PIXELS)) {
        let factor = Math.min(MAX_BUFFER_DIM / reqW, MAX_BUFFER_DIM / reqH);
        if (reqW * reqH > MAX_PIXELS) {
          factor = Math.min(factor, Math.sqrt(MAX_PIXELS / (reqW * reqH)));
        }
        resScale = Math.max(0.5, resScale * factor);
        fontSize = baseFontSize * resScale;
        letterSpacing = (p.letterSpacing || 0) * resScale;
        font = (p.fontStyle || 'normal') + ' ' + (p.fontWeight || 'bold') + ' ' + fontSize + 'px ' + (p.fontFamily || 'Cal Sans');
        measure = this.measureText(ctx, p.text || 'Text', font, letterSpacing, p.lineHeight);
        padX *= factor;
        padY *= factor;
        shadowPad *= factor;
        contentW = Math.max(Math.ceil((targetW || 0) * resScale), Math.ceil(measure.width + padX + shadowPad * 2));
        contentH = Math.max(Math.ceil((targetH || 0) * resScale), Math.ceil(measure.height + padY + shadowPad * 2));
        const bPadX = Math.ceil(Math.max(fontSize * maxScale * 0.75, 40 * resScale));
        const bPadY = Math.ceil(Math.max(fontSize * maxScale * 1.0, 60 * resScale));
        animPadX = Math.ceil(bPadX + maxAnimOffsetX * resScale * 1.8);
        animPadY = Math.ceil(bPadY + maxAnimOffsetY * resScale * 1.8);
        reqW = Math.min(MAX_BUFFER_DIM, contentW + animPadX * 2);
        reqH = Math.min(MAX_BUFFER_DIM, contentH + animPadY * 2);
      }

      if (layer) {
        layer._textPadX = animPadX;
        layer._textPadY = animPadY;
        layer._textNaturalW = contentW;
        layer._textNaturalH = contentH;
        layer._textResScaleApplied = resScale;
      }

      reqW = Math.max(1, Math.min(MAX_BUFFER_DIM, reqW));
      reqH = Math.max(1, Math.min(MAX_BUFFER_DIM, reqH));

      if (canvas.width !== reqW || canvas.height !== reqH) {
        canvas.width  = reqW;
        canvas.height = reqH;
      }

      ctx.clearRect(0, 0, reqW, reqH);
      ctx.save();

      const cx = reqW / 2;
      const cy = reqH / 2;

      const lines = measure.lines;
      const lineH = measure.lineHeight;
      const totalH = lines.length * lineH;
      const startY = cy - (totalH / 2) + (lineH / 2);

      let globalCharIndex = 0;
      const fullText = lines.join('');
      const totalChars = fullText.length || 1;

      // ── animTarget: precompute stagger unit index per glyph (character / word / line) ──
      const animTarget = p.animTarget || 'character';
      const unitIndexByChar = [];
      let totalUnits = totalChars;
      if (animTarget === 'line') {
        lines.forEach((line, li) => { for (let i = 0; i < line.length; i++) unitIndexByChar.push(li); });
        totalUnits = lines.length;
      } else if (animTarget === 'word') {
        let wCount = 0;
        let prevWs = false;
        lines.forEach((line, li) => {
          if (li > 0 && !prevWs) { wCount++; prevWs = true; } // line break acts as separator
          for (let i = 0; i < line.length; i++) {
            const ws = /\s/.test(line[i]);
            if (ws && !prevWs) wCount++;
            prevWs = ws;
            unitIndexByChar.push(wCount);
          }
        });
        totalUnits = (unitIndexByChar.length ? unitIndexByChar[unitIndexByChar.length - 1] : 0) + 1;
      } else {
        for (let i = 0; i < fullText.length; i++) unitIndexByChar.push(i);
      }

      const animCfg = buildAnimConfig(p, normIn, normOut, inDur, outDur, outStartSec, totalUnits, fontSize, resScale, Boolean(layer && layer.is3D), clipDur);

      // Full styled glyph (long shadow, glow, drop shadow, stroke, fill) at origin = glyph center.
      const paintGlyph = (g, ch, chW) => {
        g.font = font;
        g.textBaseline = 'middle';
        g.lineJoin = p.strokeJoin || 'round';
        if (p.longShadow && p.longShadowLength > 0) {
          g.save();
          g.fillStyle = p.longShadowColor || 'rgba(0, 0, 0, 0.4)';
          const rad = ((p.longShadowAngle !== undefined ? p.longShadowAngle : 45) * Math.PI) / 180;
          const cosA = Math.cos(rad);
          const sinA = Math.sin(rad);
          const steps = Math.min(80, Math.round(p.longShadowLength * resScale));
          for (let s = 1; s <= steps; s++) g.fillText(ch, -(chW / 2) + s * cosA, s * sinA);
          g.restore();
        }
        if (p.neonGlow) {
          g.save();
          g.shadowColor = p.neonGlowColor || '#98ce7b';
          g.shadowBlur = (p.neonGlowBlur || 16) * resScale;
          g.shadowOffsetX = 0;
          g.shadowOffsetY = 0;
          g.fillStyle = p.fillColor || '#ffffff';
          g.fillText(ch, -(chW / 2), 0);
          g.fillText(ch, -(chW / 2), 0); // Double pass for intense neon
          g.restore();
        }
        if (p.shadowEnabled) {
          g.save();
          g.shadowColor = p.shadowColor || 'rgba(0,0,0,0.6)';
          g.shadowBlur = (p.shadowBlur || 8) * resScale;
          g.shadowOffsetX = (p.shadowOffsetX || 4) * resScale;
          g.shadowOffsetY = (p.shadowOffsetY || 4) * resScale;
          g.fillStyle = p.fillColor || '#ffffff';
          g.fillText(ch, -(chW / 2), 0);
          g.restore();
        }
        const isStrokeOn = p.strokeEnabled !== undefined ? Boolean(p.strokeEnabled) : ((Number(p.strokeWidth) || 0) > 0);
        if (isStrokeOn && Number(p.strokeWidth) > 0) {
          g.save();
          g.strokeStyle = p.strokeColor || '#000000';
          g.lineWidth = p.strokeWidth * resScale;
          g.strokeText(ch, -(chW / 2), 0);
          g.restore();
        }
        g.fillStyle = p.fillColor || '#ffffff';
        g.fillText(ch, -(chW / 2), 0);
      };

      // Pre-rasterized glyph sprites (per layer, invalidated when style changes). Motion-blur
      // sub-samples just blit these → N samples cost ≈ N cheap drawImage, not N text rasterizations.
      const isStrokeOn = p.strokeEnabled !== undefined ? Boolean(p.strokeEnabled) : ((Number(p.strokeWidth) || 0) > 0);
      const spriteKey = `${font}|${resScale}|${p.fillColor}|${isStrokeOn}|${p.strokeColor}|${p.strokeWidth}|${p.strokeJoin}|${p.shadowEnabled}|${p.shadowColor}|${p.shadowBlur}|${p.shadowOffsetX}|${p.shadowOffsetY}|${p.neonGlow}|${p.neonGlowColor}|${p.neonGlowBlur}|${p.longShadow}|${p.longShadowColor}|${p.longShadowLength}|${p.longShadowAngle}`;
      if (!layer._glyphSprites || layer._glyphSprites.key !== spriteKey) {
        layer._glyphSprites = { key: spriteKey, map: new Map() };
      }
      const spriteMap = layer._glyphSprites.map;
      const strokePad = (isStrokeOn && (Number(p.strokeWidth) || 0) > 0) ? (Number(p.strokeWidth) || 0) : 0;
      const spritePad = Math.ceil((computeEffectPad(p) + strokePad + (p.longShadow ? (Number(p.longShadowLength) || 0) : 0)) * resScale + 4);
      const getGlyphSprite = (ch, chW) => {
        const safeChW = (Number.isFinite(chW) && chW > 0) ? chW : 10;
        const k = ch + '|' + safeChW.toFixed(2);
        let sp = spriteMap.get(k);
        if (sp && sp.c && sp.c.width > 0 && sp.c.height > 0) return sp;
        const c = document.createElement('canvas');
        const sw = Math.max(1, Math.min(4096, Math.ceil(safeChW + fontSize * 0.5 + spritePad * 2) || 1));
        const sh = Math.max(1, Math.min(4096, Math.ceil(fontSize * 1.5 + spritePad * 2) || 1));
        c.width = sw;
        c.height = sh;
        const g = c.getContext('2d');
        if (g) {
          g.translate(sw / 2, sh / 2);
          paintGlyph(g, ch, safeChW);
        }
        sp = { c, ox: sw / 2, oy: sh / 2 };
        spriteMap.set(k, sp);
        return sp;
      };

      // Per-line character advances are time-independent → measure once, reuse every sample.
      const lineAdvanceCache = [];

      // One full frame of glyphs at time `localSec` into `ctx` (shadowed params so the
      // same body serves the single pass and every motion-blur sub-sample).
      const drawFrame = (ctx, localSec, useSprites = false) => {
      globalCharIndex = 0;

      // 1. Draw Badge Background Pill / Box if enabled
      if (p.badgeEnabled) {
        ctx.save();
        const boxW = measure.width + p.badgePaddingX * 2 * resScale;
        const boxH = measure.height + p.badgePaddingY * 2 * resScale;
        const bx = cx - boxW / 2;
        const by = cy - boxH / 2;
        const rad = Math.min((p.badgeRadius !== undefined ? p.badgeRadius : 12) * resScale, boxH / 2);

        let badgeAlpha = 1.0;
        if (normIn !== 'none' && animCfg.aIn.hasOpacity && localSec < inDur) {
          const uB = clamp01(localSec / inDur);
          const wBIn = (normIn === 'glitch')
            ? (1.0 - evalGlitchEase(uB, 0))
            : (1.0 - animCfg.aIn.ease(uB));
          badgeAlpha *= clamp01(1.0 + (animCfg.aIn.op - 1.0) * wBIn);
        }
        if (normOut !== 'none' && animCfg.aOut.hasOpacity && localSec >= outStartSec) {
          const uBOut = clamp01((localSec - outStartSec) / outDur);
          const wBOut = (normOut === 'glitch')
            ? evalGlitchEase(uBOut, 37)
            : ((normOut === 'overshoot' || normOut === 'elastic')
                ? clamp01(1.0 - animCfg.aOut.ease(1.0 - uBOut))
                : clamp01(animCfg.aOut.ease(uBOut)));
          badgeAlpha *= clamp01(1.0 + (animCfg.aOut.op - 1.0) * wBOut);
        }
        ctx.globalAlpha = badgeAlpha;

        ctx.fillStyle = p.badgeColor || '#1a2215';
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(bx, by, boxW, boxH, rad);
        } else {
          ctx.rect(bx, by, boxW, boxH);
        }
        ctx.fill();
        ctx.restore();
      }

      // 2. Prepare text lines and layout
      ctx.font = font;
      ctx.textBaseline = 'middle';
      ctx.lineJoin = p.strokeJoin || 'round';

      lines.forEach((line, lineIdx) => {
        const curY = startY + lineIdx * lineH;

        // Calculate line width for alignment
        let adv = lineAdvanceCache[lineIdx];
        if (!adv) {
          ctx.font = font;
          const ws = [];
          let tw = 0;
          for (let i = 0; i < line.length; i++) {
            const cw = ctx.measureText(line[i]).width + letterSpacing;
            ws.push(cw);
            tw += cw;
          }
          adv = lineAdvanceCache[lineIdx] = { ws, tw };
        }
        const charWidths = adv.ws;
        const lineWidth = adv.tw;

        let curX = cx - (lineWidth / 2);
        if (p.textAlign === 'left') curX = cx - (measure.width / 2);
        else if (p.textAlign === 'right') curX = cx + (measure.width / 2) - lineWidth;

        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          const chW = charWidths[i];
          const charIndex = globalCharIndex++;

          // Unified glyph animation (IN + MIDDLE + OUT) with Classic 3D perspective support
          const animIndex = unitIndexByChar[charIndex] !== undefined ? unitIndexByChar[charIndex] : charIndex;
          const anim = evalGlyphAnim(animCfg, localSec, animIndex, charIndex, _scratchGlyphAnim2D);
          const offX = anim.offX;
          const offY = anim.offY;
          const offZ = anim.offZ || 0;
          const scaleX = anim.scaleX;
          const scaleY = anim.scaleY;
          const charAlpha = anim.alpha;
          const charRotX = anim.rotX || 0;
          const charRotY = anim.rotY || 0;
          const charRotation = anim.rot;

          if (charAlpha <= 0.001) {
            curX += chW;
            continue;
          }

          const focal = 1000 * resScale;
          if (animCfg.is3D && offZ >= focal - 40 * resScale) {
            curX += chW;
            continue;
          }

          ctx.save();
          ctx.globalAlpha = charAlpha;

          const baseX = curX + (chW / 2) + offX;
          const baseY = curY + offY;

          if (animCfg.is3D && (offZ !== 0 || charRotX !== 0 || charRotY !== 0)) {
            const pScale = focal / Math.max(40 * resScale, focal - offZ);
            const projX = cx + (baseX - cx) * pScale;
            const projY = cy + (baseY - cy) * pScale;
            const deg = Math.PI / 180;
            const cxA = Math.cos(charRotX * deg), sxA = Math.sin(charRotX * deg);
            const cyA = Math.cos(charRotY * deg), syA = Math.sin(charRotY * deg);
            const czA = Math.cos(charRotation * deg), szA = Math.sin(charRotation * deg);
            const r00 = czA * cyA;
            const r10 = szA * cyA;
            const r01 = czA * syA * sxA - szA * cxA;
            const r11 = szA * syA * sxA + czA * cxA;
            ctx.transform(
              pScale * r00 * scaleX,
              pScale * r10 * scaleX,
              pScale * r01 * scaleY,
              pScale * r11 * scaleY,
              projX,
              projY
            );
          } else {
            ctx.translate(baseX, baseY);
            if (charRotation !== 0) ctx.rotate(charRotation * Math.PI / 180);
            if (scaleX !== 1.0 || scaleY !== 1.0) {
              ctx.scale(scaleX, scaleY);
            }
          }

          if (useSprites || (charAlpha < 0.999 && (isStrokeOn || p.shadowEnabled || p.longShadow || p.neonGlow))) {
            const sp = getGlyphSprite(ch, chW);
            if (sp && sp.c && sp.c.width > 0 && sp.c.height > 0) {
              ctx.drawImage(sp.c, -sp.ox, -sp.oy);
            } else {
              paintGlyph(ctx, ch, chW);
            }
          } else {
            paintGlyph(ctx, ch, chW);
          }

          ctx.restore();

          curX += chW;
        }
      });
      }; // end drawFrame

      // ── AE-style per-glyph motion blur ─────────────────────────────────────────
      // Every glyph is sampled across the shutter interval and averaged via running
      // mean (two-step: 'destination-in' scales old mean by i/(i+1), 'lighter' adds
      // new sample at 1/(i+1)). Transparent pixels dilute the mean, so trails stay
      // symmetric; buffer stays near full brightness, so no 8-bit hue shift.
      let drewBlur = false;
      if (mbOn) {
        try {
          const shutter = (typeof mbEng.getShutter === 'function')
            ? mbEng.getShutter(null, localSec)
            : { exposureTime: 0, tStart: localSec };
          const exposure = shutter.exposureTime;
          const t0 = shutter.tStart;
          const t1 = t0 + exposure;
          if (Number.isFinite(exposure) && exposure > 0.0001) {
            // Measure max glyph travel inside shutter window
            let maxTravel = 0;
            const probeN = Math.min(totalChars, 64);
            for (let ci = 0; ci < probeN; ci++) {
              const gi = Math.floor(ci * totalChars / probeN);
              const ui = unitIndexByChar[gi] !== undefined ? unitIndexByChar[gi] : gi;
              const a = evalGlyphAnim(animCfg, t0, ui, gi);
              const b = evalGlyphAnim(animCfg, (t0 + t1) / 2, ui, gi);
              const c = evalGlyphAnim(animCfg, t1, ui, gi);
              const seg = (g1, g2) => {
                const dx = Number.isFinite(g2.offX - g1.offX) ? (g2.offX - g1.offX) : 0;
                const dy = Number.isFinite(g2.offY - g1.offY) ? (g2.offY - g1.offY) : 0;
                const dz = Number.isFinite((g2.offZ || 0) - (g1.offZ || 0)) ? ((g2.offZ || 0) - (g1.offZ || 0)) * 0.65 : 0;
                const dr = (Math.abs((g2.rot || 0) - (g1.rot || 0)) + Math.abs((g2.rotX || 0) - (g1.rotX || 0)) + Math.abs((g2.rotY || 0) - (g1.rotY || 0)));
                const ds = Math.max(
                  Number.isFinite(g2.scaleX - g1.scaleX) ? Math.abs(g2.scaleX - g1.scaleX) : 0,
                  Number.isFinite(g2.scaleY - g1.scaleY) ? Math.abs(g2.scaleY - g1.scaleY) : 0
                );
                return Math.hypot(dx, dy, dz) + dr * Math.PI / 180 * fontSize * 0.5 + ds * fontSize * 0.5;
              };
              const travel = seg(a, b) + seg(b, c);
              if (Number.isFinite(travel) && travel > maxTravel) maxTravel = travel;
            }
            if (Number.isFinite(maxTravel) && maxTravel > 0.75) {
              const q = (mbEng && typeof mbEng.getQuality === 'function') ? mbEng.getQuality() : null;
              const isMobileDev = (typeof window !== 'undefined' && window.innerWidth <= 600);
              const previewCap = isExport ? (q ? (q.isExport ? 64 : q.maxSamples) : 16) : (isMobileDev ? 6 : 8);
              const spacing = q ? (q.isExport ? 1.0 : q.spacing) : 2.0;
              const safeSpacing = Number.isFinite(spacing) && spacing > 0 ? spacing : 2.0;
              const safeCap = Number.isFinite(previewCap) && previewCap >= 2 ? previewCap : 8;
              const n = Math.max(3, Math.min(safeCap, Math.ceil(maxTravel / safeSpacing) || 3));

              if (!FishTextEngine._mbScratch || typeof FishTextEngine._mbScratch.getContext !== 'function') {
                FishTextEngine._mbScratch = document.createElement('canvas');
                FishTextEngine._mbScratchCtx = null;
              }
              const sc = FishTextEngine._mbScratch;
              const safeReqW = Math.max(1, Math.min(MAX_BUFFER_DIM, Math.round(reqW) || 1));
              const safeReqH = Math.max(1, Math.min(MAX_BUFFER_DIM, Math.round(reqH) || 1));
              if (sc.width !== safeReqW || sc.height !== safeReqH) {
                sc.width = safeReqW;
                sc.height = safeReqH;
                FishTextEngine._mbScratchCtx = sc.getContext('2d');
              }
              if (!FishTextEngine._mbScratchCtx) {
                FishTextEngine._mbScratchCtx = sc.getContext('2d');
              }
              const sctx = FishTextEngine._mbScratchCtx;
              if (sctx && sc.width > 0 && sc.height > 0) {
                ctx.save();
                ctx.globalCompositeOperation = 'source-over';
                ctx.globalAlpha = 1;
                for (let si = 0; si < n; si++) {
                  const ts = t0 + ((si + 0.5) / n) * exposure;
                  sctx.setTransform(1, 0, 0, 1, 0, 0);
                  sctx.clearRect(0, 0, safeReqW, safeReqH);
                  sctx.save();
                  drawFrame(sctx, ts, true);
                  sctx.restore();
                  if (si === 0) {
                    ctx.globalCompositeOperation = 'source-over';
                    ctx.globalAlpha = 1;
                    ctx.drawImage(sc, 0, 0);
                  } else {
                    const wgt = 1 / (si + 1);
                    ctx.globalCompositeOperation = 'destination-in';
                    ctx.globalAlpha = 1 - wgt;
                    ctx.fillStyle = '#000';
                    ctx.fillRect(0, 0, safeReqW, safeReqH);
                    ctx.globalCompositeOperation = 'lighter';
                    ctx.globalAlpha = wgt;
                    ctx.drawImage(sc, 0, 0);
                    ctx.globalAlpha = 1;
                  }
                }
                ctx.restore();
                drewBlur = true;
              }
            }
          }
        } catch (mbErr) {
          console.warn('[FishTextEngine] Motion blur sampling fallback:', mbErr);
          drewBlur = false;
        }
      }
      if (!drewBlur) drawFrame(ctx, localSec);

      ctx.restore();
      canvas._lastRenderKey = expectedRenderKey;
      canvas._contentVersion = (canvas._contentVersion || 0) + 1;
      if (layer && !isSubSample) layer._textDirty = false;
      return canvas;
    }
  }

  FishTextEngine.normalizeAnimIn = normalizeAnimIn;
  const _probeCfg = { aIn: {}, aMidIn: {}, aMidOut: {}, aOut: {} };
  const _probeA = { offX: 0, offY: 0, offZ: 0, scaleX: 1, scaleY: 1, alpha: 1, rotX: 0, rotY: 0, rot: 0 };
  const _probeB = { offX: 0, offY: 0, offZ: 0, scaleX: 1, scaleY: 1, alpha: 1, rotX: 0, rotY: 0, rot: 0 };
  const _probeC = { offX: 0, offY: 0, offZ: 0, scaleX: 1, scaleY: 1, alpha: 1, rotX: 0, rotY: 0, rot: 0 };

  FishTextEngine.normalizeAnimMid = normalizeAnimMid;
  FishTextEngine.normalizeAnimOut = normalizeAnimOut;
  FishTextEngine.buildAnimConfig = buildAnimConfig;
  FishTextEngine.evalGlyphAnim = evalGlyphAnim;
  FishTextEngine.evalGlyphAtTime = function (p, normIn, normOut, inDur, outDur, outStartSec, totalUnits, baseFontSize, localSec, unitIdx, charIdx, is3D = false, clipDur = 5) {
    const cfg = buildAnimConfig(p, normIn, normOut, inDur, outDur, outStartSec, totalUnits, baseFontSize, 1.0, is3D, clipDur);
    return evalGlyphAnim(cfg, localSec, unitIdx, charIdx);
  };
  FishTextEngine.estimateGlyphShutterTravel = function (layer, localT0, localT1, clipDur = 5) {
    if (!layer || !layer.textProps) return 0;
    const p = layer.textProps;
    const normIn = normalizeAnimIn(p.animIn || p.animation || 'none', p.animEase);
    const normMid = normalizeAnimMid(p.animMid || 'none');
    const normOut = normalizeAnimOut(p.animOut || 'none', p.animOutEase);
    if (normIn === 'none' && normMid === 'none' && normOut === 'none') return 0;
    const baseFontSize = Math.max(8, Number(p.fontSize) || 64);
    const inDur = Math.max(0.1, Number(p.animInDuration || p.animDuration) || 0.8);
    const outDur = Math.max(0.1, Number(p.animOutDuration) || 0.6);
    const safeDur = Math.max(inDur, Number(clipDur) || 5);
    const outStartSec = Math.max(inDur, safeDur - outDur);
    const rawText = (p.text !== undefined && p.text !== null && String(p.text).length > 0) ? String(p.text) : 'Text';
    let totalChars = 0;
    let lineCount = 1;
    for (let i = 0; i < rawText.length; i++) {
      if (rawText.charCodeAt(i) === 10) lineCount++;
      else totalChars++;
    }
    if (totalChars < 1) totalChars = 1;
    const animTarget = p.animTarget || 'character';
    let totalUnits = totalChars;
    if (animTarget === 'line') totalUnits = lineCount;
    else if (animTarget === 'word') totalUnits = Math.max(1, rawText.trim().split(/\s+/).length);
    const cfg = buildAnimConfig(p, normIn, normOut, inDur, outDur, outStartSec, totalUnits, baseFontSize, 1.0, Boolean(layer.is3D), safeDur, _probeCfg);
    const probeN = Math.min(totalChars, 24);
    const tMid = (localT0 + localT1) * 0.5;
    let maxTravel = 0;
    const radScale = (Math.PI / 180) * baseFontSize * 0.55;
    const sclScale = baseFontSize * 0.5;
    const segTravel = (g1, g2) => {
      const dx = g2.offX - g1.offX;
      const dy = g2.offY - g1.offY;
      const dz = (g2.offZ - g1.offZ) * 0.85;
      const dr = Math.abs(g2.rot - g1.rot) + Math.abs(g2.rotX - g1.rotX) + Math.abs(g2.rotY - g1.rotY);
      const ds = Math.max(Math.abs(g2.scaleX - g1.scaleX), Math.abs(g2.scaleY - g1.scaleY));
      const da = Math.abs(g2.alpha - g1.alpha);
      return Math.hypot(dx, dy, dz) + dr * radScale + ds * sclScale + da * 24;
    };
    for (let i = 0; i < probeN; i++) {
      const ci = Math.floor((i * totalChars) / probeN);
      const ui = totalUnits < totalChars ? Math.min(totalUnits - 1, Math.floor((ci * totalUnits) / totalChars)) : ci;
      const a = evalGlyphAnim(cfg, localT0, ui, ci, _probeA);
      const b = evalGlyphAnim(cfg, tMid, ui, ci, _probeB);
      const c = evalGlyphAnim(cfg, localT1, ui, ci, _probeC);
      const tr = segTravel(a, b) + segTravel(b, c);
      if (tr > maxTravel) maxTravel = tr;
    }
    return maxTravel;
  };

  // Export to global window
  window.FishTextEngine = FishTextEngine;
})(typeof window !== 'undefined' ? window : this);
