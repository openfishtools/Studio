const assert = require('assert');
const path = require('path');
const fs = require('fs');

console.log('--- Deep Verification: VideoCompEngine, PreviewCacheManager & Composition Operations ---');

// Set up mock browser environment
global.window = global;
global.window.location = { search: '', href: '' };
global.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
global.window.addEventListener = () => {};
global.window.removeEventListener = () => {};
global.document = {
  addEventListener: () => {},
  removeEventListener: () => {},
  getElementById: (id) => null,
  createElement: (tag) => ({
    tagName: tag.toUpperCase(),
    width: 0,
    height: 0,
    getContext: () => ({
      drawImage: () => {},
      clearRect: () => {},
      fillRect: () => {}
    })
  })
};
global.performance = { now: () => Date.now() };

// 1. Load VideoCompEngine
require(path.join(__dirname, '../js/media/videocomp-enggine.js'));
const engine = global.VideoCompEngine;
assert(engine, 'VideoCompEngine should be exported on global/window');
console.log('✓ VideoCompEngine loaded successfully.');

// Test: computeLayerClipTime
const testLayer = {
  startSec: 2.0,
  speed: 1.5,
  sourceOffsetSec: 0.5,
  speedMode: 'standard'
};
const tClip = engine.computeLayerClipTime(testLayer, 4.0);
// expected: sourceOffsetSec + (currentSec - start) * speed = 0.5 + (4.0 - 2.0) * 1.5 = 3.5
assert.strictEqual(tClip, 3.5, 'computeLayerClipTime standard calculation mismatch');

// Test with precomp offset parameters: (layer, currentSec, rootStartSec, speed, sourceOffsetSec)
const tClipPrecomp = engine.computeLayerClipTime(testLayer, 5.0, 3.0, 2.0, 1.0);
// expected: 1.0 + (5.0 - 3.0) * 2.0 = 5.0
assert.strictEqual(tClipPrecomp, 5.0, 'computeLayerClipTime precomp parameter calculation mismatch');

// Adversarial Test: clip starting after 10s (rootStartSec = 15.0s, e.g. 5-arg signature)
const tClipLateStart = engine.computeLayerClipTime(testLayer, 20.0, 15.0, 2.0, 1.0);
// expected: 1.0 + (20.0 - 15.0) * 2.0 = 11.0
assert.strictEqual(tClipLateStart, 11.0, 'computeLayerClipTime must correctly handle rootStartSec > 10 in 5-arg signature');

// Adversarial Test: zoomed out timeline PPS <= 10 (3-arg signature: layer, currentSec, pps = 5)
const tClipZoomedOut = engine.computeLayerClipTime({ startPx: 10, speed: 1.0, sourceOffsetSec: 0 }, 6.0, 5);
// start = 10 / 5 = 2.0s; expected: 0 + (6.0 - 2.0) * 1.0 = 4.0s
assert.strictEqual(tClipZoomedOut, 4.0, 'computeLayerClipTime must handle pps <= 10 in 3-arg signature without confusing it with rootStartSec');

// Test with object options: (layer, currentSec, { rootStartSec, speed, sourceOffsetSec })
const tClipObj = engine.computeLayerClipTime(testLayer, 5.0, { rootStartSec: 3.0, speed: 2.0, sourceOffsetSec: 1.0 });
assert.strictEqual(tClipObj, 5.0, 'computeLayerClipTime object options calculation mismatch');

// Test time_remap
const testRemapLayer = {
  startSec: 1.0,
  speedMode: 'time_remap',
  timeRemap: 7.25
};
global.getLayerEffectivePropsAtTime = (l, t) => l;
const tClipRemap = engine.computeLayerClipTime(testRemapLayer, 3.0);
assert.strictEqual(tClipRemap, 7.25, 'computeLayerClipTime time_remap calculation mismatch');

// Test: computeLayerClipTime with reverse speed (negative speed)
const testReverseLayer = {
  startSec: 2.0,
  durationSec: 5.0,
  speed: -1.0,
  sourceOffsetSec: 0.5,
  speedMode: 'standard'
};
const tClipRevStart = engine.computeLayerClipTime(testReverseLayer, 2.0);
assert.strictEqual(tClipRevStart, 5.5, 'computeLayerClipTime reverse at start mismatch');
const tClipRevMid = engine.computeLayerClipTime(testReverseLayer, 4.5);
assert.strictEqual(tClipRevMid, 3.0, 'computeLayerClipTime reverse at midpoint mismatch');
const tClipRevEnd = engine.computeLayerClipTime(testReverseLayer, 7.0);
assert.strictEqual(tClipRevEnd, 0.5, 'computeLayerClipTime reverse at end mismatch');
console.log('✓ computeLayerClipTime verified under all parameter signatures and modes (including reverse).');

// Test: seekVideoElementCoalesced
let mockVideo = {
  tagName: 'VIDEO',
  readyState: 4,
  videoWidth: 1920,
  videoHeight: 1080,
  currentTime: 1.0,
  duration: 10.0,
  seeking: false,
  _pendingScrubTime: null
};

// Scrub seek while not seeking
engine.seekVideoElementCoalesced(mockVideo, 3.0, false);
assert.strictEqual(mockVideo.currentTime, 3.0, 'Immediate scrub seek should update currentTime');
assert.strictEqual(mockVideo._pendingScrubTime, null, 'Pending scrub should be null when not seeking');

// Scrub seek while currently seeking -> coalesced single slot
mockVideo.seeking = true;
engine.seekVideoElementCoalesced(mockVideo, 4.5, false);
assert.strictEqual(mockVideo._pendingScrubTime, 4.5, 'Coalesced seek should set _pendingScrubTime');

// Fast playback stepped seek
mockVideo.seeking = false;
mockVideo.paused = true;
engine.seekVideoElementCoalesced(mockVideo, 6.0, true, true);
assert.strictEqual(mockVideo.currentTime, 6.0, 'Stepped seek should update currentTime');
console.log('✓ seekVideoElementCoalesced verified (immediate, single-slot coalescing, and stepped).');

// Test: resolveLayerVideoElement
const mockMediaEntry = {
  el: mockVideo,
  poster: { naturalWidth: 1920, naturalHeight: 1080 },
  freezeCanvas: null,
  hasFreezeFrame: false
};

// Test normal resolution
const resolved = engine.resolveLayerVideoElement(testLayer, mockMediaEntry, { currentSec: 4.0 });
assert(resolved.el === mockVideo, 'resolveLayerVideoElement should return mockVideo element');
assert(resolved.timeInClip === 3.5, 'resolveLayerVideoElement should return accurate timeInClip');
assert.strictEqual(resolved.hasUnreadyMedia, false, 'hasUnreadyMedia should be false for ready video');

// Test idle-cache guard: must return null el and hasUnreadyMedia: true
const resolvedIdle = engine.resolveLayerVideoElement(testLayer, mockMediaEntry, { currentSec: 4.0, isIdleCache: true });
assert.strictEqual(resolvedIdle.el, null, 'idle-cache guard must return null el');
assert.strictEqual(resolvedIdle.hasUnreadyMedia, true, 'idle-cache guard must report hasUnreadyMedia: true');

// Test direct HTMLVideoElement passed as media
const resolvedDirect = engine.resolveLayerVideoElement(testLayer, mockVideo, { currentSec: 4.0 });
assert(resolvedDirect.el === mockVideo, 'resolveLayerVideoElement must handle direct HTMLVideoElement');
console.log('✓ resolveLayerVideoElement verified (standard, idle-cache guard, and direct element).');

// Test: computePlaybackRates & pitch preservation
const normalRates = engine.computePlaybackRates(mockVideo, 1.0, 1.0, testLayer);
assert.strictEqual(normalRates.wantPreservePitch, true, 'Normal 1x rate should preserve pitch');
assert.strictEqual(normalRates.tooFastForVideoEl, false, '1x rate is not too fast');

const fastRates = engine.computePlaybackRates(mockVideo, 1.5, 1.0, testLayer);
assert.strictEqual(fastRates.wantPreservePitch, false, 'Fast playback >1.35x must disable pitch preservation');

const extremeRates = engine.computePlaybackRates(mockVideo, 3.0, 1.0, testLayer);
assert.strictEqual(extremeRates.tooFastForVideoEl, true, 'Rates >2.0x must be flagged as tooFastForVideoEl');
assert.strictEqual(extremeRates.finalPlaybackRate, 1.0, 'Rates >2.0x must clamp playbackRate to 1.0 for stepped seeking');
console.log('✓ computePlaybackRates verified across 1x, 1.5x, and 3x scenarios.');

// Test: computeAdaptiveDraftScale & adjustAdaptiveDraftBudget
const layersWithEffects = [
  { type: 'adjustment', effects: [{ type: 'deep-glow', disabled: false }] },
  { type: 'shape', effects: [{ type: 'shatter', disabled: false }] }
];
const draftScaleHeavy = engine.computeAdaptiveDraftScale(layersWithEffects, { canUseAdaptiveDraft: true, isInteractiveMotion: true });
assert.strictEqual(draftScaleHeavy, 0.38, 'Heavy effects under motion should scale down to 0.38x');

const draftScaleLight = engine.computeAdaptiveDraftScale([], { canUseAdaptiveDraft: true, isInteractiveMotion: true });
assert.strictEqual(draftScaleLight, 0.50, 'Light effects under motion should scale down to 0.50x');

const adBudgetState = { scale: 0.50, emaMs: 8.0, fastStreak: 0 };
engine.adjustAdaptiveDraftBudget(35.0, 60, adBudgetState);
assert(adBudgetState.scale < 0.50, 'Budget overrun should decrease adaptive draft scale');
console.log('✓ computeAdaptiveDraftScale and adjustAdaptiveDraftBudget verified.');

// 2. Load PreviewCacheManager
require(path.join(__dirname, '../js/media/preview-cache.js'));
const pcm = window.PreviewCacheManager;
assert(pcm, 'PreviewCacheManager should be exported on global/window');
console.log('✓ PreviewCacheManager loaded successfully.');

// Test: getLayerSignature covers all R4 properties
const fullLayer = {
  id: 'layer_1',
  type: 'shape',
  startSec: 1.0,
  durationSec: 4.0,
  sourceOffsetSec: 0.0,
  posX: 960,
  posY: 540,
  posZ: 0,
  scaleW: 500,
  scaleH: 300,
  scaleZ: 100,
  rotX: 0,
  rotY: 0,
  rotZ: 45,
  rotation: 45,
  skewX: 10,
  skewY: 5,
  anchorX: 0,
  anchorY: 0,
  opacity: 0.85,
  blendMode: 'screen',
  roundness: 20,
  hidden: false,
  locked: false,
  speed: 1.0,
  speedMode: 'standard',
  fillType: 'color',
  fillColor: '#ff0000',
  shapeProps: { sizeX: 500, sizeY: 300, roundness: 20 },
  textProps: { fontSize: 48, fontFamily: 'Inter' },
  masks: [{ id: 'm1', path: 'M0,0 L10,10' }],
  effects: [{ id: 'fx1', type: 'gaussian-blur', value: 10 }],
  keyframes: { opacity: [{ time: 1.0, val: 0.5 }] }
};

const sig1 = pcm.getLayerSignature(fullLayer, 0);
assert(sig1.includes('10.00'), 'Signature must include skewX');
assert(sig1.includes('5.00'), 'Signature must include skewY');
assert(sig1.includes('20.00'), 'Signature must include roundness');
assert(sig1.includes('screen'), 'Signature must include blendMode');
assert(sig1.includes('color'), 'Signature must include fillType');
assert(sig1.includes('gaussian-blur'), 'Signature must include effects');
assert(sig1.includes('Inter'), 'Signature must include textProps');
assert(sig1.includes('m1'), 'Signature must include masks');
console.log('✓ getLayerSignature verified across all R4 properties.');

// Test: syncStateWithProject auto-invalidation
const mockProject = {
  fps: 60,
  baseW: 1920,
  baseH: 1080,
  resolution: '1080p',
  aspectRatio: '16:9',
  bgColor: '#000000',
  motionBlur: { enabled: false },
  layers: [fullLayer]
};

pcm.syncStateWithProject(mockProject, 'root');

// Simulate property edit: change skewX
fullLayer.skewX = 25;
let invalidated = pcm.syncStateWithProject(mockProject, 'root');
assert(invalidated, 'syncStateWithProject must detect skewX modification and invalidate');
assert.strictEqual(fullLayer._shapeDirty, true, 'syncStateWithProject must mark _shapeDirty = true');
assert.strictEqual(fullLayer._fillDirty, true, 'syncStateWithProject must mark _fillDirty = true');

// Simulate comp setting edit: change aspectRatio
mockProject.aspectRatio = '9:16';
let compInvalidated = pcm.syncStateWithProject(mockProject, 'root');
assert(compInvalidated, 'syncStateWithProject must detect aspectRatio change and invalidate');

// Adversarial Test: layer order change must invalidate
const secondLayer = { id: 'layer_2', type: 'text', startSec: 0, durationSec: 5, posX: 100, posY: 100 };
mockProject.layers = [fullLayer, secondLayer];
pcm.syncStateWithProject(mockProject, 'root');
mockProject.layers = [secondLayer, fullLayer]; // reordered
let orderInvalidated = pcm.syncStateWithProject(mockProject, 'root');
assert(orderInvalidated, 'syncStateWithProject must detect layer order change and invalidate');

// Adversarial Test: dataUrl media swap must invalidate
fullLayer.dataUrl = 'blob:new-video-source';
let dataUrlInvalidated = pcm.syncStateWithProject(mockProject, 'root');
assert(dataUrlInvalidated, 'syncStateWithProject must detect media dataUrl change and invalidate');

// Adversarial Test: isTimeReadyToCache must return false when video is active, true when only graphics active
const videoLayer = { id: 'v1', type: 'video', startSec: 0.0, durationSec: 10.0, hidden: false };
mockProject.layers = [videoLayer];
global.currentProjectState = mockProject;
assert.strictEqual(pcm.isTimeReadyToCache(5.0), false, 'isTimeReadyToCache must return false during active video to prevent idle seeking');
assert.strictEqual(pcm.isTimeReadyToCache(15.0), true, 'isTimeReadyToCache must return true when video is outside active bounds');

// Adversarial Test: isTimeReadyToCache must return false when video is active in nested precomp
const precompWithVideo = {
  id: 'precomp_1',
  type: 'precomp',
  startSec: 0.0,
  durationSec: 10.0,
  speed: 1.0,
  sourceOffsetSec: 0,
  layers: [{ id: 'nested_v1', type: 'video', startSec: 0.0, durationSec: 5.0 }]
};
mockProject.layers = [precompWithVideo];
assert.strictEqual(pcm.isTimeReadyToCache(2.0), false, 'isTimeReadyToCache must detect video inside nested precomp and return false');
assert.strictEqual(pcm.isTimeReadyToCache(8.0), true, 'isTimeReadyToCache must return true when outside nested precomp video bounds');

console.log('✓ syncStateWithProject auto-invalidation and buffer reset verified.');

// Test: Dynamic maxFrames based on project duration
global.getProjectTotalDuration = () => 15.0; // 15 seconds
assert(pcm.maxFrames >= 15 * 60 + 120, 'maxFrames must adapt dynamically to project total duration');

// Test: hasFrame and getFrame resolution enforcement
pcm.clearAll('all');
const mockFrameBmp = { width: 960, height: 540 };
pcm.getPool('root').set(10, { bitmap: mockFrameBmp, width: 960, height: 540, isDraft: false });
assert.strictEqual(pcm.hasFrame(10, 960, 540), true, 'hasFrame must return true for matching resolution');
assert.strictEqual(pcm.getFrame(10, 960, 540), mockFrameBmp, 'getFrame must return bitmap for matching resolution');
// When resolution mismatches (e.g. preview resized to 1280x720)
assert.strictEqual(pcm.hasFrame(10, 1280, 720), false, 'hasFrame must reject mismatched resolution');
assert.strictEqual(pcm.getPool('root').has(10), false, 'hasFrame must auto-prune mismatched resolution frame');

// Test: VideoCompEngine.resolvePrecompElement uses True After Effects live model
const livePrecompTest = {
  id: 'precomp_live_test',
  type: 'precomp',
  startSec: 0,
  durationSec: 5,
  speed: 1.0,
  sourceOffsetSec: 0,
  layers: [{ id: 'child_1', type: 'text', startSec: 0, durationSec: 5 }]
};
const resLivePrecomp = engine.resolvePrecompElement(livePrecompTest, { currentSec: 0 });
assert.strictEqual(resLivePrecomp.fromSequence, false, 'resolvePrecompElement must use dynamic live rendering');
assert.strictEqual(resLivePrecomp.hasUnreadyMedia, false, 'resolvePrecompElement must be ready immediately');
console.log('✓ Dynamic maxFrames, cache resolution matching & live precomp resolution verified.');

// 3. Test applyFitOrStretchToComposition
// Load editor-canvas.js dependencies
mockProject.layers = [fullLayer];
global.currentProjectState = mockProject;
global.selectedLayerId = fullLayer.id;
global.currentSelectedLayerId = null;
global.syncShapeControllerUI = () => {};
global.syncTransformControllerValues = () => {};
global.recordLayerPropertyChange = (l, prop) => {};
global.redrawComposition = () => {};

require(path.join(__dirname, '../js/editor/editor-canvas.js'));
assert(typeof window.applyFitOrStretchToComposition === 'function', 'applyFitOrStretchToComposition must be defined on window');

// Test: fit mode on shape layer using canonical window.selectedLayerId and resetting transformScaleX/Y
mockProject.baseW = 1920;
mockProject.baseH = 1080;
fullLayer.transformScaleX = 2.5;
fullLayer.transformScaleY = 3.0;
window.applyFitOrStretchToComposition('fit');
assert.strictEqual(fullLayer.posX, 960, 'fit mode must center posX at baseW/2');
assert.strictEqual(fullLayer.posY, 540, 'fit mode must center posY at baseH/2');
assert.strictEqual(fullLayer.scaleW, 1920, 'fit mode on shape must scale scaleW to compW');
assert.strictEqual(fullLayer.scaleH, 1080, 'fit mode on shape must scale scaleH to compH');
assert.strictEqual(fullLayer.transformScaleX, 1.0, 'fit mode must reset transformScaleX to 1.0 on shape');
assert.strictEqual(fullLayer.transformScaleY, 1.0, 'fit mode must reset transformScaleY to 1.0 on shape');
assert.strictEqual(fullLayer.shapeProps.sizeX, 1920, 'fit mode must update shapeProps.sizeX');
assert.strictEqual(fullLayer.shapeProps.sizeY, 1080, 'fit mode must update shapeProps.sizeY');
assert.strictEqual(fullLayer._shapeDirty, true, 'fit mode must set _shapeDirty = true');
assert.strictEqual(fullLayer._userResized, true, 'fit mode must set _userResized = true');

// Test: stretch mode
window.applyFitOrStretchToComposition('stretch');
assert.strictEqual(fullLayer.scaleW, 1920, 'stretch mode must stretch scaleW to compW');
assert.strictEqual(fullLayer.scaleH, 1080, 'stretch mode must stretch scaleH to compH');
assert.strictEqual(fullLayer.aspectLocked, false, 'stretch mode must set aspectLocked = false');

// Adversarial Test: fit mode on image layer using canonical selectedLayerId and media.el.naturalWidth / naturalHeight
const mockImgLayer = {
  id: 'img_layer',
  type: 'image',
  scaleW: 100,
  scaleH: 100
};
mockProject.layers.push(mockImgLayer);
global.selectedLayerId = 'img_layer';
global.currentSelectedLayerId = null;
global.getOrLoadLayerMedia = (l) => {
  if (l.id === 'img_layer') {
    return {
      type: 'image',
      el: {
        tagName: 'IMG',
        naturalWidth: 800,
        naturalHeight: 600
      }
    };
  }
  return null;
};

// Fit 800x600 image into 1920x1080 composition
// Proportional fit (contain): scaleFactor = min(1920/800, 1080/600) = min(2.4, 1.8) = 1.8
// scaleW = 800 * 1.8 = 1440; scaleH = 600 * 1.8 = 1080
window.applyFitOrStretchToComposition('fit');
assert.strictEqual(mockImgLayer.scaleW, 1440, 'fit mode on image must proportionally scale scaleW to fit inside comp');
assert.strictEqual(mockImgLayer.scaleH, 1080, 'fit mode on image must proportionally scale scaleH to fit inside comp');
assert.strictEqual(mockImgLayer.posX, 960, 'fit mode on image must center posX');
assert.strictEqual(mockImgLayer.posY, 540, 'fit mode on image must center posY');
assert.strictEqual(mockImgLayer.mediaWidth, 800, 'fit mode must cache resolved mediaWidth');
assert.strictEqual(mockImgLayer.mediaHeight, 600, 'fit mode must cache resolved mediaHeight');

// 4. Test handleVideoSeeked coalescing
let redrawCalls = 0;
let snapshotCalls = 0;
global.redrawComposition = () => { redrawCalls++; };
const coalescedVideo = {
  currentTime: 2.0,
  duration: 10.0,
  readyState: 4,
  _pendingScrubTime: 5.0
};
const mockEntry = {
  hasFreezeFrame: false,
  snapshotFreezeCanvas: () => { snapshotCalls++; }
};
engine.handleVideoSeeked(coalescedVideo, mockEntry);
assert.strictEqual(coalescedVideo.currentTime, 5.0, 'handleVideoSeeked must dispatch pending scrub seek');
assert.strictEqual(snapshotCalls, 0, 'handleVideoSeeked must NOT snapshot freeze canvas while new seek was dispatched');
assert.strictEqual(redrawCalls, 0, 'handleVideoSeeked must NOT redraw composition while new seek was dispatched');

// Final seek completion
coalescedVideo._pendingScrubTime = null;
engine.handleVideoSeeked(coalescedVideo, mockEntry);
assert.strictEqual(snapshotCalls, 1, 'handleVideoSeeked must snapshot freeze canvas on final seek completion');
assert.strictEqual(redrawCalls, 1, 'handleVideoSeeked must redraw composition on final seek completion');

console.log('✓ applyFitOrStretchToComposition verified (canonical selectedLayerId, transformScale reset, and media cache).');
console.log('✓ handleVideoSeeked coalesced seeking and freeze synchronization verified.');

// 5. Test VideoStreamManager (Phase 1 WebCodecs Sliding-Window GOP Engine & LRU Disposal)
{
  const origNav = global.navigator;
  const origVD = global.VideoDecoder;
  const origWorker = global.Worker;
  const origRaf = global.requestAnimationFrame;
  let postedMsgs = [];
  let workerInst = null;
  global.navigator = { userAgent: 'Mozilla/5.0 Chrome/125.0.0.0' };
  global.VideoDecoder = function() {};
  global.Worker = function(url) {
    this.url = url;
    this.postMessage = (msg) => postedMsgs.push(msg);
    workerInst = this;
  };
  global.requestAnimationFrame = (fn) => fn();

  delete require.cache[require.resolve(path.join(__dirname, '../js/media/video-stream-manager.js'))];
  require(path.join(__dirname, '../js/media/video-stream-manager.js'));
  const vsm = window.VideoStreamManager;
  assert(vsm && vsm.isSupported === true, 'VideoStreamManager must initialize when WebCodecs is available');

  // Inject stream directly
  const streamInfo = {
    mediaId: 'vsm_unit_1', ready: true, failed: false, error: null,
    width: 3840, height: 2160, duration: 3.0, fps: 30, sampleCount: 90,
    gops: [
      { index: 0, startPts: 0.0, endPts: 1.0, frameCount: 30 },
      { index: 1, startPts: 1.0, endPts: 2.0, frameCount: 30 }
    ],
    isProxy: true, frames: new Map(), sortedFrames: [], sortedDirty: false,
    isDecoding: false, pendingRequest: null,
    isSeekingWorker: false, pendingSeekTime: null,
    pendingSeekOpts: null, pendingResolves: null,
    lastRequestedSec: 0, lastSpeed: 1.0
  };
  vsm.streams.set('vsm_unit_1', streamInfo);

  // Miss triggers stream_ahead
  let r = vsm.getFrameSync('vsm_unit_1', 0.2);
  assert.strictEqual(r.exact, false, 'Cache miss must return exact=false');
  assert(postedMsgs.some(m => m.type === 'stream_ahead'), 'Cache miss must dispatch stream_ahead');

  // Deliver progressive frames_batch (proxy for 4K, 0.0s .. 1.0s)
  let closedCount = 0;
  const batchFrames = [];
  for (let i = 0; i < 30; i++) {
    batchFrames.push({ pts: i / 30, bitmap: { width: 1920, height: 1080, close() { closedCount++; } } });
  }
  workerInst.onmessage({
    data: { type: 'frames_batch', id: 1, mediaId: 'vsm_unit_1', isProxy: true, done: true, frames: batchFrames }
  });

  // Exact hit + _streamKey tagging + proactive continuous lookahead during playback (aheadSec = 0.77s < 0.95s)
  postedMsgs = [];
  global.window.isTimelinePlaying = true;
  r = vsm.getFrameSync('vsm_unit_1', 0.2, { speed: 1.0 });
  global.window.isTimelinePlaying = false;
  assert.strictEqual(r.exact, true, 'Decoded frame must return exact=true');
  assert.strictEqual(r.frame._streamKey, 'vsm_vsm_unit_1', 'Decoded frame must carry _streamKey for FishToolEngine.dynamicTexturePool');
  assert(postedMsgs.some(m => m.type === 'stream_ahead' && m.timeSec > 0.95), 'Continuous lookahead must prefetch ahead before buffer runs low');

  // Export bypasses proxy frames
  r = vsm.getFrameSync('vsm_unit_1', 0.2, { isExport: true });
  assert.strictEqual(r.exact, false, 'Export must not accept downscaled proxy frame as exact');

  // VideoCompEngine Priority 1 resolution
  const vsmLayer = { id: 'vsm_l1', mediaId: 'vsm_unit_1', dataUrl: 'blob:test', name: 'clip.mp4', type: 'video', startSec: 0, speed: 1.0, sourceOffsetSec: 0 };
  const resolvedVsm = engine.resolveLayerVideoElement(vsmLayer, null, { currentSec: 0.2 });
  assert(resolvedVsm.el && resolvedVsm.el._streamKey === 'vsm_vsm_unit_1', 'VideoCompEngine must serve WebCodecs frame directly');
  assert.strictEqual(resolvedVsm.hasUnreadyMedia, false, 'Exact WebCodecs frame must report hasUnreadyMedia=false');

  // Strict bounded directional LRU eviction calls .close()
  const origCap = vsm.maxCacheFrames;
  vsm.maxCacheFrames = 10;
  vsm._evictIfNeeded('vsm_unit_1');
  assert.strictEqual(vsm.getStats().cachedFrames, 10, 'LRU eviction must cap cachedFrames');
  assert.strictEqual(closedCount, 20, 'Evicted bitmaps must call .close() immediately');
  vsm.maxCacheFrames = origCap;

  // Release closes all remaining frames
  vsm.releaseMedia('vsm_unit_1');
  assert.strictEqual(vsm.getStats().cachedFrames, 0, 'releaseMedia must clear all cached frames');
  assert.strictEqual(closedCount, 30, 'releaseMedia must close all remaining bitmaps');

  global.navigator = origNav;
  global.VideoDecoder = origVD;
  global.Worker = origWorker;
  global.requestAnimationFrame = origRaf;
  delete global.window.VideoStreamManager;
}

// Test Reverse Split Continuity Math:
// Original layer: startSec = 0, durationSec = 10, speed = -1, sourceOffsetSec = 0
const origRevLayer = { startSec: 0, durationSec: 10, speed: -1, sourceOffsetSec: 0 };
const cutTime = 4.0;
const origFrameAtCut = engine.computeLayerClipTime(origRevLayer, cutTime);
const leftPiece = { startSec: 0, durationSec: 4, speed: -1, sourceOffsetSec: 6 };
const rightPiece = { startSec: 4, durationSec: 6, speed: -1, sourceOffsetSec: 0 };
const leftFrameAtCut = engine.computeLayerClipTime(leftPiece, cutTime);
const rightFrameAtCut = engine.computeLayerClipTime(rightPiece, cutTime);
assert.strictEqual(origFrameAtCut, 6.0, 'Original reverse frame at cut point must be 6.0s');
assert.strictEqual(leftFrameAtCut, 6.0, 'Left split piece must evaluate to exactly 6.0s at cut point');
assert.strictEqual(rightFrameAtCut, 6.0, 'Right split piece must evaluate to exactly 6.0s at cut point');
assert.strictEqual(leftFrameAtCut, rightFrameAtCut, 'Reverse split must be 100% seamless across boundary');

// Test: True After Effects Model for Precompositions
const livePrecomp = {
  id: 'precomp_live_ae_test',
  type: 'precomp',
  startSec: 0,
  durationSec: 5,
  speed: 1.0,
  sourceOffsetSec: 0,
  layers: [{ id: 'child_txt', type: 'text', startSec: 0, durationSec: 5 }]
};
const resLive = engine.resolvePrecompElement(livePrecomp, { currentSec: 1.0 });
assert.strictEqual(resLive.fromSequence, false, 'resolvePrecompElement must not use sequence for live precomps');
assert.strictEqual(resLive.hasUnreadyMedia, false, 'live precomps must be marked ready immediately without waiting for baking');

// Test: Modifying precomp container transform preserves _precompBufferCanvas._lastRenderKey
livePrecomp._precompBufferCanvas = { width: 960, height: 540, _lastRenderKey: 'frame_60_960_540' };
mockProject.layers = [livePrecomp];
pcm.syncStateWithProject(mockProject, 'root');
livePrecomp.posX = 500;
livePrecomp.scaleW = 120;
livePrecomp.rotation = 45;
pcm.syncStateWithProject(mockProject, 'root');
assert.strictEqual(livePrecomp._precompBufferCanvas._lastRenderKey, 'frame_60_960_540', 'Outer precomp container transform changes must preserve inner buffer _lastRenderKey');

// Test: getProjectDimensions toast notification on invalid resolution
require(path.join(__dirname, '../js/editor/editor-state.js'));
let toastCalledWith = null;
global.window.showToast = (msg, type) => { toastCalledWith = { msg, type }; };
const invalidDims = window.getProjectDimensions('INVALID_RES', 'INVALID_ASPECT');
assert(toastCalledWith && toastCalledWith.type === 'error', 'getProjectDimensions must trigger error toast on invalid resolution');
assert(Array.isArray(invalidDims) && invalidDims[0] > 0, 'getProjectDimensions must return safe fallback tuple');
console.log('✓ True After Effects Model & precomp transform isolation verified.');

// Test: Algoritma 5 (Temporal Occupancy Partitioning & Void Realtime Bypass)
global.window.getProjectTotalDuration = () => 60;
const mixedProject = {
  fps: 60,
  resolution: '1080p',
  aspectRatio: '16:9',
  duration: 60,
  bgColor: '#0a0d07',
  layers: [
    { id: 'anim_layer', type: 'text', startSec: 0, durationSec: 6 },
    { id: 'bg_audio', type: 'audio', startSec: 0, durationSec: 60 }
  ]
};

pcm.syncStateWithProject(mixedProject, 'root');
assert.strictEqual(pcm.hasActiveVisualContentAt(3.0), true, 'hasActiveVisualContentAt must be true during visual layer interval');
assert.strictEqual(pcm.hasActiveVisualContentAt(6.0), false, 'hasActiveVisualContentAt must be false once visual layer ends');
assert.strictEqual(pcm.hasActiveVisualContentAt(10.0), false, 'hasActiveVisualContentAt must be false during audio-only span');
assert.strictEqual(pcm.isTimeInVoidSpan(10.0), true, 'isTimeInVoidSpan must be true during audio-only span');

const vIntervals = pcm._compVisualIntervals.get('root');
const voidIntervals = pcm._compVoidIntervals.get('root');
assert(Array.isArray(vIntervals) && vIntervals.length === 1, 'There must be exactly 1 merged visual interval');
assert.strictEqual(vIntervals[0][0], 0);
assert.strictEqual(vIntervals[0][1], 6);
assert(Array.isArray(voidIntervals) && voidIntervals.length === 1, 'There must be exactly 1 void interval');
assert.strictEqual(voidIntervals[0][0], 6);
assert.strictEqual(voidIntervals[0][1], 60);

// Verify Void Span Caching: genuine audio-only void span is cached directly in O(1) without allocating per-frame bitmaps in pool
const pool = pcm.getPool('root');
assert.strictEqual(pool.has(600), false, 'Void span frames must NOT be allocated in frames pool');
assert.strictEqual(pcm.hasFrame(600), true, 'hasFrame must return true in O(1) for genuine audio-only void span');
const voidCanvas = pcm.getFrame(600, 1920, 1080);
assert(voidCanvas !== null, 'getFrame must return shared background canvas in O(1) for genuine audio-only void span');
assert.strictEqual(pcm.isContiguousPlaybackFrame(600), true, 'Genuine audio-only void span must be treated as contiguous playback frame');

// Regression test: Audio-only project with ensureAudioOnlyFullCache() followed by adding a photo (image) layer
const audioThenPhotoProject = {
  activeCompId: 'root',
  duration: 20,
  layers: [
    { id: 'music_track', type: 'audio', startSec: 0, durationSec: 20 }
  ],
  compositions: {}
};
global.window.currentProjectState = audioThenPhotoProject;
pcm.clearAll();
pcm.ensureAudioOnlyFullCache(audioThenPhotoProject, 'root');
assert.strictEqual(pcm.isAudioOnlyComposition(audioThenPhotoProject, 'root'), true, 'Pure audio project is detected as audio-only');
assert.strictEqual(pcm.hasFrame(1100, 1920, 1080, 'root'), true, 'Pure audio project auto-caches tail frame 1100');

// Add a photo layer in the middle [2s..7s] with default width (no explicit widthPx/durationSec) and opacity keyframes starting at 0
audioThenPhotoProject.layers.push({
  id: 'mid_photo',
  type: 'image',
  visible: true,
  opacity: 0,
  keyframes: {
    opacity: [{ time: 0, value: 0 }, { time: 1, value: 100 }]
  },
  startPx: 160
});
pcm.rebuildOccupancyIntervals(audioThenPhotoProject, 'root');
assert.strictEqual(pcm.isAudioOnlyComposition(audioThenPhotoProject, 'root'), false, 'Adding photo layer makes composition non-audio-only even when base opacity is 0 with keyframes');
assert.strictEqual(pcm.hasFrame(120, 1920, 1080, 'root'), false, 'Photo start boundary (2.0s / frame 120) is NEVER treated as audio-only void');
assert.strictEqual(pcm.hasFrame(180, 1920, 1080, 'root'), false, 'Photo interior frame (3.0s / frame 180) is purged of audio-only entry and not marked cached');
assert.strictEqual(pcm.hasFrame(420, 1920, 1080, 'root'), false, 'Photo end boundary (7.0s / frame 420) is NEVER treated as audio-only void');
assert.strictEqual(pcm.hasFrame(1100, 1920, 1080, 'root'), true, 'Genuine audio-only tail after photo ends (frame 1100 / 18.33s) remains directly cached in O(1)');
assert.strictEqual(pcm.hasActiveVisualContentAt(3.0, 'root'), true, 'Photo layer with default width (400px = 5s @ 80pps) and opacity keyframes is recognized as active visual content at 3.0s');

global.window.currentProjectState = mixedProject;
pcm.clearAll();
pcm.syncStateWithProject(mixedProject, 'root');

// Verify dynamic mutation: adding a layer at 15s splits void intervals seamlessly
mixedProject.layers.push({ id: 'mid_text', type: 'text', startSec: 15, durationSec: 5 });
pcm.syncStateWithProject(mixedProject, 'root');
assert.strictEqual(pcm.hasActiveVisualContentAt(16.0), true, 'Added layer at 15s must be detected as active visual');
assert.strictEqual(pcm.hasActiveVisualContentAt(10.0), false, '10s must still be in void interval');
assert.strictEqual(pcm.hasActiveVisualContentAt(25.0), false, '25s must be in void interval');

const voidIntervalsUpdated = pcm._compVoidIntervals.get('root');
assert.strictEqual(voidIntervalsUpdated.length, 2, 'Void intervals must be split into 2 spans [6..15] and [20..60]');
assert.strictEqual(voidIntervalsUpdated[0][0], 6);
assert.strictEqual(voidIntervalsUpdated[0][1], 15);
assert.strictEqual(voidIntervalsUpdated[1][0], 20);
assert.strictEqual(voidIntervalsUpdated[1][1], 60);

// Test: Synchronous provisional staging in setFrameFromCanvas (zero async gap before createImageBitmap resolves)
let resolveDeferredBitmap = null;
const origCreateImageBitmap = global.createImageBitmap;
try {
  global.createImageBitmap = () => new Promise(res => { resolveDeferredBitmap = res; });
  const mockSrcCanvas = {
    id: 'offscreen-test-canvas',
    width: 1920,
    height: 1080,
    getContext: () => ({ clearRect: () => {}, drawImage: () => {} })
  };
  pcm.setFrameFromCanvas(12, mockSrcCanvas, false, 'root');
  assert.strictEqual(pcm.hasFrame(12, 1920, 1080, 'root'), true, 'setFrameFromCanvas must register frame synchronously before createImageBitmap resolves');
  assert.strictEqual(pcm.getFrame(12, 1920, 1080, 'root'), mockSrcCanvas, 'getFrame must return provisional staging canvas while createImageBitmap is pending');
  if (resolveDeferredBitmap) {
    resolveDeferredBitmap({ width: 1920, height: 1080, close() {} });
  }
} finally {
  global.createImageBitmap = origCreateImageBitmap;
}

// Test: Cold frames must NOT be reported as hot by hasFrame(..., false), must trigger prehydration,
// and opaque compositions must prefer fast image/jpeg cold encoding (avoiding WebKit PNG fallback).
{
  const rootPool = pcm.getPool('root');
  rootPool.set(42, { bitmap: null, cold: true, coldBlob: { size: 1234 }, width: 1920, height: 1080, isDraft: false });
  assert.strictEqual(pcm.hasFrame(42, 1920, 1080, 'root'), false, 'hasFrame default must return false for cold (non-VRAM) frames');
  assert.strictEqual(pcm.hasFrame(42, 1920, 1080, 'root', true), true, 'hasFrame(..., allowCold=true) must return true for cold frames');
  assert.strictEqual(pcm.getFrame(42, 1920, 1080, 'root'), null, 'getFrame must return null for cold frames while async hydration runs');
  rootPool.delete(42);

  const prevPs = global.window.currentProjectState;
  global.window.currentProjectState = Object.assign({}, prevPs, { bgColor: '#000000' });
  assert.strictEqual(pcm._resolveColdEncodeMime(), 'image/jpeg', 'Opaque composition must use fast hardware-accelerated image/jpeg for cold cache');
  global.window.currentProjectState = Object.assign({}, prevPs, { bgColor: 'transparent' });
  pcm._webpEncodeSupported = false;
  assert.strictEqual(pcm._resolveColdEncodeMime(), null, 'Transparent comp without WebP encode support must return null to avoid slow WebKit PNG fallback');
  pcm._webpEncodeSupported = true;
  assert.strictEqual(pcm._resolveColdEncodeMime(), 'image/webp', 'Transparent comp with WebP encode support must use image/webp');
  pcm._webpEncodeSupported = null;
  global.window.currentProjectState = prevPs;
}

// Test: vectorPoints keyframe dynamic bounds do not trigger false cache invalidation on Play
const vecKfLayer = {
  id: 'vec_kf_1',
  type: 'shape',
  startSec: 0,
  durationSec: 5,
  posX: 500,
  posY: 400,
  scaleW: 200,
  scaleH: 150,
  shapeProps: {
    points: [{ x: 0, y: 0 }, { x: 100, y: 100 }],
    sizeX: 200,
    sizeY: 150,
    fillColor: '#00ff00'
  },
  keyframes: {
    vectorPoints: [{ time: 0, value: [{ x: 0, y: 0 }] }, { time: 2, value: [{ x: 50, y: 80 }] }]
  }
};
const sigVecBefore = pcm.getLayerSignature(vecKfLayer, 0);
// Simulate syncVectorLayerBounds mutating posX, posY, scaleW, scaleH, sizeX, sizeY during scrub
vecKfLayer.posX = 620;
vecKfLayer.posY = 480;
vecKfLayer.scaleW = 310;
vecKfLayer.scaleH = 240;
vecKfLayer.shapeProps.sizeX = 310;
vecKfLayer.shapeProps.sizeY = 240;
vecKfLayer.shapeProps.points = [{ x: 25, y: 40 }, { x: 120, y: 160 }];
const sigVecAfter = pcm.getLayerSignature(vecKfLayer, 0);
assert.strictEqual(sigVecBefore, sigVecAfter, 'getLayerSignature must remain stable when vectorPoints keyframes mutate bounds during scrub');

// Test: Cut Mid (Potong Tengah) on cached layer must NOT turn right split half into a false void span
const cutLayerLeft = mixedProject.layers[0]; // anim_layer [0..6s]
// Populate mock cached frame at 4.0s (frame 240)
pcm.getPool('root').set(240, { bitmap: { width: 1920, height: 1080 }, width: 1920, height: 1080, isDraft: false });
assert.strictEqual(pcm.hasFrame(240, 1920, 1080, 'root'), true, 'Pre-cut frame 240 should be cached');
// Simulate split at 3.0s: shorten left half to [0..3s], invalidate range, and splice right half [3..6s]
cutLayerLeft.durationSec = 3;
pcm.invalidateRange(0, 6, 60, 'root');
const cutLayerRight = { id: 'anim_layer_right', type: 'text', startSec: 3, durationSec: 3 };
mixedProject.layers.splice(0, 0, cutLayerRight);
assert.strictEqual(pcm.hasActiveVisualContentAt(4.0, 'root'), true, 'Right split piece [3..6s] must be recognized as active visual content even if spliced after invalidateRange');
assert.strictEqual(pcm.isTimeInVoidSpan(4.0, 'root'), false, 'Right split piece [3..6s] must NOT be classified as a void span');
assert.strictEqual(pcm.hasFrame(240, 1920, 1080, 'root'), false, 'Invalidated split piece frame 240 must report cache miss (not virtual void cache hit)');
assert.strictEqual(pcm.getFrame(240, 1920, 1080, 'root'), null, 'getFrame on invalidated split piece must return null so live layer renders instead of blank _audioOnlyCanvas');

// Test: Photo [0..5s] + Audio [0..15s] -> Photo boundary frames ("di ujung-ujung") are NEVER void, while right-hand audio tail [5.05..15s] is cached directly in O(1)
const photoAudioProject = {
  fps: 60,
  duration: 15,
  bgColor: '#0a0d07',
  layers: [
    { id: 'photo_1', type: 'image', startSec: 0, durationSec: 2.5, opacity: 0 }, // opacity 0 at fade-in edge must still be visual!
    { id: 'photo_2', type: 'image', startSec: 2.5, durationSec: 2.5, opacity: 0 }, // adjacent split photo up to 5.0s
    { id: 'bgm_1', type: 'audio', startSec: 0, durationSec: 15 }
  ]
};
window.currentProjectState = photoAudioProject;
window.getProjectTotalDuration = () => 15;
pcm.clearAll('all');
pcm.rebuildOccupancyIntervals(photoAudioProject, 'root');

// 1. Photo boundary frames ("di ujung-ujung": 0.0s, 2.5s seam, 5.0s end) must NEVER be classified as audio-only void
assert.strictEqual(pcm.isTimeInVoidSpan(0.0, 'root'), false, 'Photo start boundary (0.0s) must never be audio-only void');
assert.strictEqual(pcm.isTimeInVoidSpan(2.5, 'root'), false, 'Photo cut seam (2.5s) must never be audio-only void');
assert.strictEqual(pcm.isTimeInVoidSpan(5.0, 'root'), false, 'Photo end boundary (5.0s) must never be audio-only void');
assert.strictEqual(pcm.hasFrame(0, 1920, 1080, 'root'), false, 'Unrendered photo start frame 0 must not report false audio-only cache hit');
assert.strictEqual(pcm.hasFrame(150, 1920, 1080, 'root'), false, 'Unrendered photo seam frame 150 must not report false audio-only cache hit');
assert.strictEqual(pcm.hasFrame(300, 1920, 1080, 'root'), false, 'Unrendered photo end frame 300 must not report false audio-only cache hit');

// 2. Right-hand audio-only area ([5.05s..15.0s], e.g. frame 360 at 6.0s and frame 900 at 15.0s) must be cached directly in O(1)
assert.strictEqual(pcm.isTimeInVoidSpan(6.0, 'root'), true, 'Right-hand audio-only tail (6.0s) must be classified as void span');
assert.strictEqual(pcm.isTimeInVoidSpan(15.0, 'root'), true, 'Right-hand audio-only tail end (15.0s) must be classified as void span');
assert.strictEqual(pcm.hasFrame(360, 1920, 1080, 'root'), true, 'Right-hand audio-only tail frame 360 must be cached directly in O(1)');
assert.strictEqual(pcm.hasFrame(900, 1920, 1080, 'root'), true, 'Right-hand audio-only tail frame 900 must be cached directly in O(1)');
assert.strictEqual(pcm.isContiguousPlaybackFrame(360), true, 'Right-hand audio-only tail must be contiguous for playback');

// 3. Deleting right-hand split photo [2.5..5.0s] purges any old visual cache in [2.55..5.0s] and expands direct O(1) audio cache to [2.55..15.0s]
pcm.getPool('root').set(240, { bitmap: { width: 1920, height: 1080 }, width: 1920, height: 1080, isDraft: false });
photoAudioProject.layers.splice(1, 1); // remove photo_2 [2.5..5.0s]
pcm.rebuildOccupancyIntervals(photoAudioProject, 'root');
assert.strictEqual(pcm.getPool('root').has(240), false, 'Stale visual frame in newly exposed audio-only region must be purged from pool');
assert.strictEqual(pcm.isTimeInVoidSpan(4.0, 'root'), true, 'Newly exposed audio-only region at 4.0s must be cached directly as void span');
assert.strictEqual(pcm.hasFrame(240, 1920, 1080, 'root'), true, 'Newly exposed audio-only region frame 240 must be cached directly in O(1)');

console.log('✓ Algoritma 5: Temporal Occupancy Partitioning, Virtual Void Cache, Dynamic Mutation & Cut Mid Split Sync verified cleanly.');

// Test: FishAudioScheduler (Web Audio clip scheduler + sample-accurate timeline clock + precomp + reverse + time-remap + fx)
{
  const savedEngine = global.window.FishAudioEngine;
  const savedLS = global.localStorage;
  const savedPS = global.window.currentProjectState;
  const started = [];
  const mockParam = () => {
    const p = {
      value: 1,
      ramps: [],
      setValueAtTime(v) { p.value = v; },
      linearRampToValueAtTime(v, t) { p.value = v; p.ramps.push({ v, t }); },
      setTargetAtTime(v) { p.value = v; },
      cancelScheduledValues() {}
    };
    return p;
  };
  const mockCtx = {
    currentTime: 10,
    state: 'running',
    outputLatency: 0,
    baseLatency: 0,
    destination: {},
    createBuffer(ch, len, sr) {
      const channels = Array.from({ length: ch }, () => new Float32Array(len));
      return {
        numberOfChannels: ch,
        length: len,
        sampleRate: sr,
        duration: len / sr,
        getChannelData(i) { return channels[i]; }
      };
    },
    createBufferSource() {
      const n = {
        buffer: null,
        playbackRate: mockParam(),
        onended: null,
        connect() {}, disconnect() {}, stop() {},
        start(when, offset, dur) { started.push({ when, offset, dur, node: n }); }
      };
      return n;
    },
    createGain() { return { gain: mockParam(), connect() {}, disconnect() {} }; }
  };
  let lsMode = null;
  global.localStorage = { getItem: (k) => (k === 'oft_audio_engine' ? lsMode : null), setItem() {}, removeItem() {} };
  const audLayer = { id: 'aud_1', type: 'audio', mediaId: 'med_a', startSec: 2, durationSec: 6, sourceOffsetSec: 1, volume: 0.5 };
  global.window.currentProjectState = { layers: [audLayer] };
  require(path.join(__dirname, '../js/media/fish-audio-engine.js'));
  const realEngine = global.window.FishAudioEngine;
  realEngine.ctx = mockCtx;
  realEngine.masterGain = { connect() {} };
  realEngine._ensureContext = () => true;

  require(path.join(__dirname, '../js/media/fish-audio-scheduler.js'));
  const sched = global.window.FishAudioScheduler;
  assert(sched, 'FishAudioScheduler must be exported on window');
  const near = (a, b, msg) => assert(Math.abs(a - b) < 1e-4, `${msg} (got ${a}, expected ${b})`);

  // 1. Default enabled unless 'legacy'
  assert.strictEqual(sched.isEnabled(), true, 'FishAudioScheduler must be enabled by default');
  lsMode = 'legacy';
  assert.strictEqual(sched.isEnabled(), false, 'FishAudioScheduler must disable when oft_audio_engine is legacy');
  lsMode = null;

  // 2. Handles root, precomp child, time-remap, reverse, and audioEffects once buffer is decoded
  assert.strictEqual(sched.handles(audLayer), false, 'Clip must stay on legacy engine until its buffer is decoded');
  const fwdBuf = mockCtx.createBuffer(2, 30 * 100, 100);
  fwdBuf.getChannelData(0)[0] = 0.25;
  fwdBuf.getChannelData(0)[30 * 100 - 1] = 0.75;
  sched.buffers.set('med_a', { buffer: fwdBuf, reversedBuffer: null, bytes: 1, lastUsed: 0 });
  assert.strictEqual(sched.handles(audLayer), true, 'Decoded root audio clip must be handled by the scheduler');
  assert.strictEqual(sched.handles(Object.assign({}, audLayer, { speedMode: 'time_remap' })), true, 'Decoded time-remapped clip must be handled by the scheduler');
  assert.strictEqual(sched.handles(audLayer, { id: 'precomp_parent' }), true, 'Decoded nested precomp child must be handled by the scheduler');
  assert.strictEqual(sched.handles(Object.assign({}, audLayer, { audioEffects: [{ type: 'reverb' }] })), true, 'Decoded clip with audio effects must be handled by the scheduler');
  assert.strictEqual(sched.handles(Object.assign({}, audLayer, { speed: -1 })), true, 'Decoded reverse clip must be handled by the scheduler');
  assert.strictEqual(sched.handles(Object.assign({}, audLayer, { isMuted: true })), false, 'Explicitly muted clip must not be scheduled');

  // 3. Play root clip from 3.0s: voice offset = sourceOffset 1 + (3.0 - 2.0) = 2.0, duration = clip end 8.0 - 3.0 = 5.0
  assert.strictEqual(sched.start([audLayer], 3.0, 80, 1), true, 'start() must succeed when enabled');
  assert.strictEqual(started.length, 1, 'Exactly one voice must be scheduled for the active clip');
  near(started[0].offset, 2.0, 'Voice buffer offset must match timeline position');
  near(started[0].dur, 5.0, 'Voice duration must end at the clip out-point');
  near(started[0].when, 10.02, 'Voice must start on the anchored AudioContext time');

  // Clock follows AudioContext time
  mockCtx.currentTime = 11.02;
  near(sched.getTimelineSec(), 4.0, 'Timeline clock must advance with AudioContext time');

  // Rate change keeps the clock continuous
  sched.setRate(0.5);
  near(sched.getTimelineSec(), 4.0, 'Clock must stay continuous across a rate change');
  mockCtx.currentTime = 12.02;
  near(sched.getTimelineSec(), 4.5, 'Clock must advance at the new rate after re-anchoring');
  sched.setRate(1);

  // Seek (loop restart) reschedules from the new position
  sched.seek(7.0);
  const last = started[started.length - 1];
  near(last.offset, 6.0, 'Seek must reschedule the voice at the new buffer offset');
  near(last.dur, 1.0, 'Seek must keep the clip out-point');

  // 4. Reverse clip scheduling: uses sample-reversed AudioBuffer and reversed buffer offset
  started.length = 0;
  const revLayer = { id: 'aud_rev', type: 'audio', mediaId: 'med_a', startSec: 2, durationSec: 5, sourceOffsetSec: 0.5, speed: -1, volume: 0.8 };
  global.window.currentProjectState = { layers: [revLayer] };
  realEngine.invalidateLayerCache();
  sched.seek(4.5); // midpoint: forward clipTime = 0.5 + (5.0 - 2.5) * 1.0 = 3.0s -> reversed offset = 30.0 - 3.0 = 27.0s
  assert.strictEqual(started.length, 1, 'Reverse clip must schedule a voice');
  assert.strictEqual(started[0].node.buffer._isReversed, true, 'Reverse voice must use cached sample-reversed AudioBuffer');
  near(started[0].node.buffer.getChannelData(0)[0], 0.75, 'First sample of reversed buffer must equal last sample of forward buffer');
  near(started[0].offset, 27.0, 'Reverse voice buffer offset must equal (buffer.duration - forwardClipTime)');
  near(started[0].dur, 2.5, 'Reverse voice duration must match remaining clip duration');

  // 5. Precomp child scheduling with trimmed precomp window + speed scaling + audio effects
  started.length = 0;
  const precompLayer = {
    id: 'precomp_1',
    type: 'precomp',
    startSec: 4.0,
    durationSec: 3.0, // active on root timeline [4.0..7.0]
    sourceOffsetSec: 1.0,
    speed: 2.0,
    volume: 0.5,
    audioEffects: [{ id: 'fx_dly', type: 'delay', time: 0.25, feedback: 0.3, mix: 0.4 }],
    layers: [
      {
        id: 'child_aud',
        type: 'audio',
        mediaId: 'med_a',
        startSec: 0,
        durationSec: 10.0,
        sourceOffsetSec: 0.5,
        speed: 1.0,
        volume: 0.8,
        audioEffects: [{ id: 'fx_rev', type: 'reverb', decay: 1.2, mix: 0.3 }]
      }
    ]
  };
  global.window.currentProjectState = { layers: [precompLayer] };
  realEngine.invalidateLayerCache();
  sched.seek(5.0);
  // Precomp starts at 4.0s with sourceOffsetSec=1.0 and speed=2.0:
  // At root t=4.0s, child is 1.0s into its timeline -> sourceOffset = 0.5 + 1.0 = 1.5s.
  // At root t=5.0s (1.0s after precomp start at 2x speed), child is at 1.5 + 1.0 * 2.0 = 3.5s, remaining root dur = 7.0 - 5.0 = 2.0s (4.0s of buffer at 2x).
  assert.strictEqual(started.length, 1, 'Precomp child clip must be scheduled inside active precomp window');
  near(started[0].offset, 3.5, 'Precomp child buffer offset must account for parent sourceOffsetSec and parent speed');
  near(started[0].dur, 4.0, 'Precomp child buffer duration must be clamped to parent precomp end boundary * effectiveSpeed');
  near(started[0].node.playbackRate.value, 2.0, 'Precomp child playbackRate must reflect parent * child effectiveSpeed');
  const activeVoice = Array.from(sched.voices.values())[0];
  assert(activeVoice && activeVoice.fxChain && activeVoice.fxChain.activeFxChains.length === 2, 'Voice must build combined child + parent audioEffects chain');

  // 6. Time-remap clip scheduling & rate automation
  started.length = 0;
  const savedGetEff = global.window.getLayerEffectivePropsAtTime;
  global.window.getLayerEffectivePropsAtTime = (l, t) => {
    if (l.id === 'aud_remap') {
      // 1.5x constant slope starting at 2.0s: timeRemap(t) = 1.0 + (t - 2.0) * 1.5
      return { timeRemap: 1.0 + (t - 2.0) * 1.5, volume: 0.9 };
    }
    return l;
  };
  const remapLayer = {
    id: 'aud_remap',
    type: 'audio',
    mediaId: 'med_a',
    startSec: 2.0,
    durationSec: 4.0,
    speedMode: 'time_remap',
    keyframes: { timeRemap: [{ time: 2.0, value: 1.0 }, { time: 6.0, value: 7.0 }] }
  };
  global.window.currentProjectState = { layers: [remapLayer] };
  realEngine.invalidateLayerCache();
  sched.seek(3.0);
  assert.strictEqual(started.length, 1, 'Time-remapped clip must be scheduled by FishAudioScheduler');
  near(started[0].offset, 2.5, 'Time-remapped voice offset must match evaluated timeRemap at t=3.0s');
  near(started[0].node.playbackRate.value, 1.5, 'Time-remapped voice playbackRate must match derivative d(timeRemap)/dt');
  assert(started[0].node.playbackRate.ramps.length > 0, 'Time-remapped voice must schedule lookahead playbackRate automation ramps');
  global.window.getLayerEffectivePropsAtTime = savedGetEff;

  sched.stop();
  assert.strictEqual(sched.playing, false, 'stop() must end playback');
  assert.strictEqual(sched.voices.size, 0, 'stop() must release all voices');
  assert.strictEqual(sched.getTimelineSec(), null, 'Clock must report null when stopped');

  // 7. seedBuffer() populates cache immediately and clears prior failed state
  sched.failed.set('med_seeded', Date.now());
  const seededBuf = mockCtx.createBuffer(1, 1000, 100);
  const seedLayer = { id: 'aud_seed', type: 'audio', mediaId: 'med_seeded', startSec: 0, durationSec: 5 };
  assert.strictEqual(sched.handles(seedLayer), false, 'Unseeded clip must not be handled yet');
  assert.strictEqual(sched.seedBuffer(seedLayer, seededBuf), true, 'seedBuffer must accept valid AudioBuffer');
  assert.strictEqual(sched.handles(seedLayer), true, 'Seeded clip must immediately be handled by scheduler');
  assert.strictEqual(sched.failed.has('med_seeded'), false, 'seedBuffer must clear stale failed status');

  // 8. WebKit/Standalone silent keep-alive lifecycle (starts when running on native app, stops cleanly)
  const prevNativeFlag = global.window.__OFT_NATIVE_APP__;
  global.window.__OFT_NATIVE_APP__ = true;
  mockCtx.sampleRate = 48000;
  realEngine._startKeepAlive();
  assert(realEngine._keepAliveSource, 'WebKit/Standalone keep-alive source must start when AudioContext is running');
  assert.strictEqual(realEngine._keepAliveSource.loop, true, 'Keep-alive buffer source must loop seamlessly');
  realEngine._stopKeepAlive();
  assert.strictEqual(realEngine._keepAliveSource, null, 'Keep-alive source must stop and release cleanly');
  global.window.__OFT_NATIVE_APP__ = prevNativeFlag;

  // 9. Stuck scrub-mute recovery: starting playback without stopScrub() must restore masterGain to 1
  realEngine.masterGain = { gain: mockParam(), connect() {}, disconnect() {} };
  realEngine.startScrub();
  assert.strictEqual(realEngine.isScrubbing, true, 'startScrub must mark isScrubbing');
  assert.strictEqual(realEngine.masterGain.gain.value, 0, 'startScrub on running context must ramp masterGain to 0');
  global.window.currentProjectState = { layers: [audLayer] };
  realEngine.invalidateLayerCache();
  assert.strictEqual(sched.start([audLayer], 3.0, 80, 1), true, 'start() must succeed even after unclosed startScrub()');
  assert.strictEqual(realEngine.isScrubbing, false, 'start() must clear stale isScrubbing flag');
  assert.strictEqual(realEngine.masterGain.gain.value, 1, 'start() must unconditionally restore masterGain to 1');
  sched.stop();

  // 10. startScrub() while AudioContext is suspended must NOT schedule a deferred fade-to-0 ramp
  mockCtx.state = 'suspended';
  realEngine.masterGain.gain.value = 1;
  realEngine.masterGain.gain.ramps = [];
  realEngine.startScrub();
  assert.strictEqual(realEngine.masterGain.gain.ramps.length, 0, 'startScrub on suspended context must not schedule deferred mute ramp');
  assert.strictEqual(realEngine.masterGain.gain.value, 1, 'masterGain must stay at 1 while suspended');
  realEngine.stopScrub();
  assert.strictEqual(realEngine.isScrubbing, false, 'stopScrub must clear isScrubbing');
  assert.strictEqual(realEngine.masterGain.gain.value, 1, 'stopScrub on suspended context must leave masterGain at 1');
  mockCtx.state = 'running';

  // 11. macOS WKWebView zombie frozen-clock watchdog: auto-recovers AudioContext & reschedules active voice
  {
    const savedAudioCtxCtor = global.window.AudioContext;
    const savedActiveSec = global.window.activePlaybackSec;
    const savedEnsureCtx = realEngine._ensureContext;
    const freshStarted = [];
    let closedOldCtx = false;
    mockCtx.close = () => { closedOldCtx = true; mockCtx.state = 'closed'; return Promise.resolve(); };
    const freshCtx = {
      currentTime: 0.1,
      state: 'running',
      sampleRate: 48000,
      outputLatency: 0,
      baseLatency: 0,
      destination: {},
      addEventListener() {},
      resume() { return Promise.resolve(); },
      close() { freshCtx.state = 'closed'; return Promise.resolve(); },
      createBuffer: mockCtx.createBuffer,
      createGain() { return { gain: mockParam(), connect() {}, disconnect() {} }; },
      createBufferSource() {
        const n = {
          buffer: null,
          playbackRate: mockParam(),
          onended: null,
          connect() {}, disconnect() {}, stop() {},
          start(when, offset, dur) { freshStarted.push({ when, offset, dur, node: n }); }
        };
        return n;
      }
    };
    global.window.AudioContext = function MockFreshAudioContext() { return freshCtx; };
    delete realEngine._ensureContext; // use real prototype _ensureContext
    global.window.currentProjectState = { layers: [audLayer] };
    realEngine.invalidateLayerCache();
    sched.start([audLayer], 3.0, 80, 1);
    assert.strictEqual(realEngine.ctx, mockCtx, 'Playback starts on existing AudioContext');
    // Simulate frozen CoreAudio clock: 600ms wall time elapsed while mockCtx.currentTime did not move
    global.window.activePlaybackSec = 4.25;
    sched._clockWatchWallMs -= 600;
    sched._tick();
    assert.strictEqual(closedOldCtx, true, 'Watchdog must close the zombie frozen AudioContext');
    assert.strictEqual(realEngine.ctx, freshCtx, 'Watchdog must swap in a freshly created AudioContext');
    assert.strictEqual(realEngine.masterGain.gain.value, 1, 'Recovered AudioContext must have masterGain = 1');
    assert.strictEqual(freshStarted.length, 1, 'Watchdog recovery must reschedule active voice on the new AudioContext');
    near(freshStarted[0].offset, 3.25, 'Recovered voice must re-anchor at current window.activePlaybackSec (1 + (4.25 - 2))');
    sched.stop();
    realEngine._ensureContext = savedEnsureCtx;
    realEngine.ctx = mockCtx;
    mockCtx.state = 'running';
    global.window.AudioContext = savedAudioCtxCtor;
    global.window.activePlaybackSec = savedActiveSec;
  }

  // 12. syncPlayback() must NOT permanently detach an attached MediaElementAudioSourceNode on FX-off or mute
  {
    const savedGetMedia = global.window.getOrLoadLayerMedia;
    let sourceDisconnectCalls = 0;
    mockCtx.createMediaElementSource = () => ({
      connect() {},
      disconnect() { sourceDisconnectCalls++; }
    });
    realEngine.isUnlocked = true;
    realEngine.masterGain = { gain: mockParam(), connect() {}, disconnect() {} };
    const mockEl = {
      tagName: 'AUDIO',
      muted: false,
      paused: true,
      volume: 1,
      currentTime: 0,
      duration: 20,
      playbackRate: 1,
      addEventListener() {},
      setAttribute() {},
      play() { mockEl.paused = false; return Promise.resolve(); },
      pause() { mockEl.paused = true; }
    };
    const legacyAudLayer = { id: 'aud_legacy_fx', type: 'audio', mediaId: 'med_unbuffered', startSec: 0, durationSec: 10, volume: 1, audioEffects: [] };
    global.window.getOrLoadLayerMedia = () => ({ el: mockEl });
    realEngine.attachMediaElement(mockEl);
    assert.strictEqual(realEngine.sources.has(mockEl), true, 'Element must be attached to Web Audio graph');
    // Disable FX: source must stay connected (not permanently detached!)
    realEngine.syncPlayback([legacyAudLayer], 1.0, 80, 1.0);
    assert.strictEqual(realEngine.sources.has(mockEl), true, 'Removing audio effects must NOT detach MediaElementAudioSourceNode');
    assert.strictEqual(sourceDisconnectCalls, 0, 'MediaElementAudioSourceNode must not be disconnected when FX are disabled');
    // Mute layer: source must stay connected with gain 0 (not permanently detached!)
    const mutedLegacyLayer = Object.assign({}, legacyAudLayer, { isMuted: true });
    realEngine.invalidateLayerCache();
    realEngine.syncPlayback([mutedLegacyLayer], 1.5, 80, 1.0);
    assert.strictEqual(realEngine.sources.has(mockEl), true, 'Muting layer must NOT permanently detach MediaElementAudioSourceNode');
    assert.strictEqual(realEngine.sources.get(mockEl).gainNode.gain.value, 0, 'Muted attached element must be silenced via GainNode');
    assert.strictEqual(sourceDisconnectCalls, 0, 'MediaElementAudioSourceNode must not be disconnected on mute');
    realEngine.detachMediaElement(mockEl);
    global.window.getOrLoadLayerMedia = savedGetMedia;
  }

  // 13. macOS WKWebView post-lag latency bloat detection & clean AudioContext reset on next Play
  {
    const prevNativeFlag13 = global.window.__OFT_NATIVE_APP__;
    global.window.__OFT_NATIVE_APP__ = true;
    const savedAudioCtxCtor = global.window.AudioContext;
    const savedEnsureCtx = realEngine._ensureContext;
    let bloatedClosed = false;
    let freshCreatedCount = 0;
    const makeFreshCtx = () => {
      freshCreatedCount++;
      const c = {
        state: 'running',
        currentTime: 0.1,
        sampleRate: 48000,
        baseLatency: 0.01,
        outputLatency: 0.015,
        destination: {},
        getOutputTimestamp() { return { contextTime: Math.max(0, c.currentTime - 0.02), performanceTime: 1000 }; },
        addEventListener() {},
        resume() { c.state = 'running'; return Promise.resolve(); },
        close() { c.state = 'closed'; return Promise.resolve(); },
        createGain() { return { gain: mockParam(), connect() {}, disconnect() {} }; },
        createBuffer(ch, len, sr) {
          const data = Array.from({ length: ch }, () => new Float32Array(len));
          return { numberOfChannels: ch, length: len, sampleRate: sr, duration: len / sr, getChannelData: (i) => data[i] };
        },
        createBufferSource() {
          return {
            buffer: null,
            loop: false,
            playbackRate: mockParam(),
            connect() {},
            disconnect() {},
            start() {},
            stop() {}
          };
        }
      };
      return c;
    };

    const bloatedCtx = makeFreshCtx();
    bloatedCtx.close = () => { bloatedClosed = true; bloatedCtx.state = 'closed'; return Promise.resolve(); };
    freshCreatedCount = 0;

    let latestFresh = null;
    global.window.AudioContext = function () {
      latestFresh = makeFreshCtx();
      return latestFresh;
    };
    delete realEngine._ensureContext;
    realEngine.ctx = bloatedCtx;
    realEngine.masterGain = { gain: mockParam(), connect() {}, disconnect() {} };
    realEngine._lastLatencyResetWallMs = 0;
    realEngine._needsLatencyReset = false;
    realEngine._resetHealthTracking();
    realEngine._startKeepAlive();
    assert(realEngine._keepAliveSource, 'Keep-alive must be active before lag spike');

    // Simulate severe lag spike (>= 300ms hitch)
    const flagged = realEngine.reportLagSpike(420, 'heavy-stall');
    assert.strictEqual(flagged, true, 'Severe lag spike (>=300ms) must mark AudioContext for latency reset');
    // Pause releases bloated keep-alive
    realEngine.pauseAll();
    assert.strictEqual(realEngine._keepAliveSource, null, 'pauseAll() must stop bloated keep-alive when latency reset is pending');

    // Next Play (sched.start) must swap in a fresh low-latency AudioContext cleanly
    global.window.currentProjectState = { layers: [audLayer] };
    realEngine.invalidateLayerCache();
    sched.start([audLayer], 3.0, 80, 1);
    assert.strictEqual(bloatedClosed, true, 'Next Play after severe lag must close the bloated AudioContext');
    assert.strictEqual(freshCreatedCount, 1, 'Next Play must create exactly one fresh AudioContext');
    assert.strictEqual(realEngine.ctx, latestFresh, 'Engine must now run on the fresh AudioContext');
    assert.strictEqual(realEngine._needsLatencyReset, false, 'Pending latency reset flag must be cleared after recovery');
    sched.stop();

    // Baseline-relative outputLatency check: constant Bluetooth latency (0.18s) must NOT false-trigger,
    // while +0.09s jump above baseline MUST trigger.
    const btCtx = makeFreshCtx();
    btCtx.outputLatency = 0.18;
    btCtx.currentTime = 1.0;
    realEngine.ctx = btCtx;
    realEngine._resetHealthTracking();
    realEngine._needsLatencyReset = false;
    realEngine.checkContextHealth();
    assert.strictEqual(realEngine._needsLatencyReset, false, 'Steady Bluetooth baseline latency must not false-trigger reset');
    btCtx.outputLatency = 0.27; // +90ms bloat
    realEngine.checkContextHealth();
    assert.strictEqual(realEngine._needsLatencyReset, true, 'Relative +90ms outputLatency bloat must trigger reset');

    realEngine._stopKeepAlive();
    realEngine._ensureContext = savedEnsureCtx;
    realEngine.ctx = mockCtx;
    mockCtx.state = 'running';
    realEngine._needsLatencyReset = false;
    global.window.AudioContext = savedAudioCtxCtor;
    global.window.__OFT_NATIVE_APP__ = prevNativeFlag13;
  }

  global.window.FishAudioEngine = savedEngine;
  global.localStorage = savedLS;
  global.window.currentProjectState = savedPS;
  console.log('✓ FishAudioScheduler verified (default-enabled, root/precomp/reverse/time-remap/audio-fx scheduling, seedBuffer, WebKit keep-alive, scrub-mute safety, zombie-clock auto-recovery, post-lag latency-bloat auto-reset, MediaElementSource preservation, AudioContext clock, rate continuity, seek, stop).');
}

// Test: Legacy pre-v0.8.6 precomp 3D/AO/Environment/MotionBlur auto-migration (FishDatabase.migrateLegacyPrecompSettings)
{
  require(path.join(__dirname, '../js/storage/db.js'));
  assert(
    window.FishDatabase && typeof window.FishDatabase.migrateLegacyPrecompSettings === 'function',
    'FishDatabase.migrateLegacyPrecompSettings must be exported'
  );
  const legacyProject = {
    id: 'prj_legacy_3d',
    threeDEngine: 'advance',
    ambientOcclusion: 'high',
    shadowQuality: 'disabled',
    enableReflection: false,
    environmentMediaId: 'builtin_env_01',
    environmentName: 'Basic 01',
    motionBlur: { enabled: true, shutterAngle: 180, shutterPhase: 0, samples: 16 },
    layers: [
      {
        id: 'pc_outer_legacy',
        type: 'precomp',
        collapseTransformations: true,
        motionBlur: false,
        layers: [
          {
            id: 'pc_inner_legacy',
            type: 'precomp',
            collapseTransformations: false,
            motionBlur: false,
            layers: [{ id: 'mdl_1', type: 'shape', shapeType: '3d_model', is3D: true }]
          },
          {
            // Modern v0.8.6+ precomp that explicitly opted out of Advance 3D / AO / Env
            id: 'pc_modern_explicit',
            type: 'precomp',
            threeDEngine: 'classic',
            ambientOcclusion: 'disabled',
            shadowQuality: 'disabled',
            enableReflection: false,
            environmentMediaId: null,
            motionBlur: { enabled: false, shutterAngle: 180, shutterPhase: 0, samples: 16 },
            layers: []
          }
        ]
      }
    ]
  };
  const migrated = window.FishDatabase.migrateLegacyPrecompSettings(legacyProject);
  assert.strictEqual(migrated, 2, 'Exactly 2 legacy precomps should be migrated (modern explicit precomp untouched)');
  const outer = legacyProject.layers[0];
  const inner = outer.layers[0];
  const modern = outer.layers[1];
  assert.strictEqual(outer.threeDEngine, 'advance', 'Outer legacy precomp must inherit threeDEngine');
  assert.strictEqual(outer.ambientOcclusion, 'high', 'Outer legacy precomp must inherit ambientOcclusion');
  assert.strictEqual(outer.environmentMediaId, 'builtin_env_01', 'Outer legacy precomp must inherit environmentMediaId');
  assert.strictEqual(outer.motionBlur.enabled, true, 'Outer legacy precomp must inherit motionBlur object');
  assert.strictEqual(inner.threeDEngine, 'advance', 'Nested legacy precomp must inherit threeDEngine');
  assert.strictEqual(inner.ambientOcclusion, 'high', 'Nested legacy precomp must inherit ambientOcclusion');
  assert.strictEqual(inner.environmentMediaId, 'builtin_env_01', 'Nested legacy precomp must inherit environmentMediaId');
  assert.strictEqual(inner.motionBlur.enabled, true, 'Nested legacy precomp must inherit motionBlur object');
  assert.strictEqual(modern.threeDEngine, 'classic', 'Modern precomp explicit classic engine must NEVER be overwritten');
  assert.strictEqual(modern.ambientOcclusion, 'disabled', 'Modern precomp explicit disabled AO must NEVER be overwritten');
  assert.strictEqual(modern.environmentMediaId, null, 'Modern precomp explicit null env must NEVER be overwritten');
  assert.strictEqual(modern.motionBlur.enabled, false, 'Modern precomp explicit motionBlur must NEVER be overwritten');
  // Idempotent on second run
  assert.strictEqual(window.FishDatabase.migrateLegacyPrecompSettings(legacyProject), 0, 'Migration must be idempotent');
  console.log('✓ Legacy pre-v0.8.6 precomp 3D/AO/Environment/MotionBlur auto-migration verified.');
}

console.log('✓ VideoStreamManager verified (WebCodecs sliding-window GOP decode, zero-copy _streamKey tagging, 65% lookahead prefetch, export proxy bypass, bounded LRU .close() disposal, and releaseMedia cleanup).');

console.log('\n========================================');
console.log('ALL DEEP VERIFICATION TESTS PASSED! (100%)');
console.log('========================================\n');
process.exit(0);
