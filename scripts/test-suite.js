#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { execFileSync } = require('child_process');

console.log('--- OpenFishTools Studio Comprehensive Test Suite ---');

function getJsFilesRecursive(dir, excludes = []) {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  let files = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === '.git') continue;
    const fullPath = path.join(dir, entry.name);
    if (excludes.some(ex => fullPath === ex || fullPath.startsWith(ex + path.sep) || fullPath.includes(path.sep + ex + path.sep) || entry.name === ex || entry.name.endsWith(ex))) continue;

    if (entry.isDirectory()) {
      files.push(...getJsFilesRecursive(fullPath, excludes));
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      files.push(fullPath);
    }
  }
  return files;
}

const vendorExcludes = ['vendor', 'node_modules', '.git', '.min.js', 'jszip.min.js'];
const targetDirs = ['js', 'Extension', 'extension-builder', 'effects', 'scripts', 'element', 'shapes', 'text', 'functions', 'tools'];
let allJsFiles = [];
targetDirs.forEach(d => {
  allJsFiles.push(...getJsFilesRecursive(d, vendorExcludes));
});
['server.js', '_worker.js'].forEach(f => {
  if (fs.existsSync(f)) allJsFiles.push(f);
});
allJsFiles = Array.from(new Set(allJsFiles)).sort();

console.log(`\n[1/5] Syntax Verification (node --check) across ${allJsFiles.length} JS files...`);
let syntaxFailures = 0;
allJsFiles.forEach(file => {
  try {
    execFileSync('node', ['--check', file], { stdio: 'pipe' });
  } catch (err) {
    console.error(`  FAIL: Syntax error in ${file}:`, err.message);
    syntaxFailures++;
  }
});
if (syntaxFailures === 0) {
  console.log(`  PASS: All ${allJsFiles.length} files passed syntax verification.`);
} else {
  console.error(`  FAIL: ${syntaxFailures} syntax errors detected.`);
  process.exit(1);
}

console.log('\n[2/5] AST Scope & Undeclared Reference Audit...');
try {
  const auditScript = path.join(__dirname, 'static-scope-audit.js');
  const tmpListPath = path.join(__dirname, '.audit-files.tmp');
  fs.writeFileSync(tmpListPath, allJsFiles.join('\n'), 'utf8');
  let output;
  try {
    output = execFileSync('node', [auditScript, `--file-list=${tmpListPath}`], { encoding: 'utf8' });
  } finally {
    if (fs.existsSync(tmpListPath)) fs.unlinkSync(tmpListPath);
  }
  const lines = output.trim().split('\n');
  const fails = lines.filter(l => l.includes('Undeclared references') || l.includes('ERROR:'));
  if (fails.length > 0) {
    console.error(output);
    console.error(`  FAIL: ${fails.length} files contain undeclared references or errors.`);
    process.exit(1);
  }
  console.log(`  PASS: All ${allJsFiles.length} application files passed scope audit with 0 undeclared references.`);
} catch (err) {
  if (err && err.stdout) console.error(String(err.stdout));
  if (err && err.stderr) console.error(String(err.stderr));
  console.error('  FAIL: Scope audit execution failed:', err.message);
  process.exit(1);
}

console.log('\n[3/5] Synchronizers, Effects Audit & System Sanity Check...');
try {
  execFileSync('node', ['scripts/sync-effects.js'], { stdio: 'pipe' });
  execFileSync('node', ['scripts/audit-effects.js'], { stdio: 'pipe' });
  execFileSync('node', ['scripts/sync-version.js'], { stdio: 'pipe' });
  execFileSync('node', ['scripts/verify-videocomp-and-cache.js'], { stdio: 'pipe' });
  console.log('  PASS: Synchronizers, Effects Audit, and VideoCompEngine/Cache deep verification tests executed cleanly.');
} catch (err) {
  console.error('  FAIL: Synchronizers or functional verification failed:', err.message);
  process.exit(1);
}

console.log('\n[4/5] HTML & Shared UI Module Integrity Check...');
const expectedHtmlFiles = [
  { file: 'index.html', minLines: 1100 },
  { file: 'editor.html', minLines: 3000 },
  { file: 'desktop.html', minLines: 3000 },
  { file: 'extension-builder.html', minLines: 120 },
  { file: 'tools/effect-thumb-generator.html', minLines: 120 }
];

let htmlFailures = 0;
for (const item of expectedHtmlFiles) {
  if (!fs.existsSync(item.file)) {
    console.error(`  FAIL: Missing required file ${item.file}`);
    htmlFailures++;
    continue;
  }
  const content = fs.readFileSync(item.file, 'utf8');
  const lines = content.split('\n').length;
  if (!content.includes('</html>')) {
    console.error(`  FAIL: ${item.file} is missing closing </html> tag!`);
    htmlFailures++;
  } else if (lines < item.minLines) {
    console.error(`  FAIL: ${item.file} line count ${lines} is below minimum threshold ${item.minLines}!`);
    htmlFailures++;
  } else {
    console.log(`  PASS: ${item.file} verified (${lines} lines, valid structure).`);
  }
}

const requiredSharedModules = [
  { file: 'js/ui/welcome-modal.js', minLines: 3200, label: 'shared changelog module' },
  { file: 'js/ui/progress-modals.js', minLines: 50, label: 'shared progress modals module' },
  { file: 'js/ui/modules/editor-modals.js', minLines: 150, label: 'shared editor modals module' },
  { file: 'js/ui/modules/editor-popovers.js', minLines: 400, label: 'shared editor popovers module' },
  { file: 'js/ui/modules/export-ui.js', minLines: 400, label: 'shared export UI module' },
  { file: 'js/ui/modules/project-settings-modal.js', minLines: 300, label: 'shared project settings module' },
  { file: 'js/core/vendor-loader.js', minLines: 80, label: 'on-demand vendor loader' },
  { file: 'js/core/expression-sandbox.js', minLines: 400, label: 'safe expression sandbox' }
];

for (const mod of requiredSharedModules) {
  if (!fs.existsSync(mod.file)) {
    console.error(`  FAIL: Missing required module ${mod.file}`);
    htmlFailures++;
  } else {
    const modLines = fs.readFileSync(mod.file, 'utf8').split('\n').length;
    if (modLines < mod.minLines) {
      console.error(`  FAIL: ${mod.file} line count ${modLines} is below minimum threshold ${mod.minLines}!`);
      htmlFailures++;
    } else {
      console.log(`  PASS: ${mod.file} verified (${modLines} lines, ${mod.label}).`);
    }
  }
}

if (htmlFailures > 0) {
  console.error(`  FAIL: ${htmlFailures} HTML/module integrity check(s) failed.`);
  process.exit(1);
}

console.log('\n[5/5] Security, MP4 Rotation, RES_MAP & Expression Sandbox Unit Tests...');
try {
  // 5a. Safe Expression Sandbox: AE compatibility + XSS/RCE rejection
  const sandbox = require('../js/core/expression-sandbox.js');
  const baseEnv = {
    time: 2.0,
    value: 100,
    effect: () => ({ param: () => 42 }),
    thisLayer: Object.freeze({ index: 1, inPoint: 0, outPoint: 5, width: 1920, height: 1080 }),
    thisComp: Object.freeze({ width: 1920, height: 1080, duration: 10, frameDuration: 1 / 60, fps: 60 }),
    inPoint: 0,
    outPoint: 5,
    index: 1,
    isColor: false
  };

  // Valid AE expressions (implicit local vars, wiggle, linear, posterizeTime, vector addition)
  assert.strictEqual(sandbox.validate('freq = 3; amp = 20; wiggle(freq, amp)').ok, true, 'AE implicit variable assignment should validate');
  const aeImplicitFn = sandbox.compile('freq = 3; amp = 20; wiggle(freq, amp)');
  const wigVal = sandbox.execute(aeImplicitFn, baseEnv);
  assert(typeof wigVal === 'number' && Math.abs(wigVal - 100) <= 25, 'wiggle(freq, amp) must return bounded numeric result');

  const aeLinearFn = sandbox.compile('linear(time, 0, 4, 10, 50)');
  assert.strictEqual(sandbox.execute(aeLinearFn, baseEnv), 30, 'linear(2, 0, 4, 10, 50) must equal 30');

  const aePosterizeFn = sandbox.compile('t = posterizeTime(2); wiggle(4, 20)');
  const postA = sandbox.execute(aePosterizeFn, Object.assign({}, baseEnv, { time: 1.1 }));
  const postB = sandbox.execute(aePosterizeFn, Object.assign({}, baseEnv, { time: 1.4 }));
  assert.strictEqual(postA, postB, 'posterizeTime(2) must hold wiggle output constant within the same 0.5s frame step');

  const aeVecFn = sandbox.compile('addVec(value, [15, -25])');
  assert.deepStrictEqual(sandbox.execute(aeVecFn, Object.assign({}, baseEnv, { value: [100, 200] })), [115, 175], 'addVec([100,200], [15,-25]) mismatch');

  // Malicious / RCE escape vectors MUST be blocked at validation/compile time
  const blockedPayloads = [
    'window.location',
    'document.cookie',
    'globalThis.fetch("https://evil.example")',
    'eval("1+1")',
    'Function("return process")()',
    '(0).constructor.constructor("return 1")()',
    'thisLayer.__proto__',
    'Object.prototype',
    '\\u0065val("1")'
  ];
  for (const payload of blockedPayloads) {
    const vRes = sandbox.validate(payload);
    assert.strictEqual(vRes.ok, false, `Malicious expression must fail validation: ${payload}`);
    const cFn = sandbox.compile(payload);
    assert.strictEqual(sandbox.execute(cFn, baseEnv), undefined, `Blocked payload must compile to safe no-op: ${payload}`);
  }

  // Dynamic computed property escape `(0)['con' + 'structor']` must throw inside __idx guard
  const dynSubFn = sandbox.compile("(0)['con' + 'structor']");
  assert.throws(
    () => sandbox.execute(dynSubFn, baseEnv),
    /Blocked unsafe property key/,
    'Dynamic ["constructor"] lookup must be blocked by __idx runtime guard'
  );
  console.log('  PASS: FishExpressionSandbox AE parity and sandbox escape prevention verified.');

  // 5b. MP4Demuxer synthetic moov/tkhd rotation matrix (0, 90, 180, 270 deg) & elst edit list tests
  const { MP4Demuxer } = require('../js/media/video-decoder-worker.js');

  function mp4Box(type, payload) {
    const buf = Buffer.alloc(8 + payload.length);
    buf.writeUInt32BE(buf.length, 0);
    buf.write(type, 4, 4, 'ascii');
    payload.copy(buf, 8);
    return buf;
  }

  function buildSyntheticMp4(opts) {
    const rot = opts.rotation || 0;
    const codedW = opts.codedW || 1920;
    const codedH = opts.codedH || 1080;

    // mvhd v0 (timescale = 1000)
    const mvhdPayload = Buffer.alloc(100);
    mvhdPayload.writeUInt32BE(1000, 12);
    mvhdPayload.writeUInt32BE(2000, 16);

    // tkhd v0: matrix at offset 40 (36 bytes), width/height 16.16 fixed-point at offset 76
    const tkhdPayload = Buffer.alloc(84);
    let a = 0x00010000, b = 0, c = 0, d = 0x00010000;
    if (rot === 90)       { a = 0;           b = 0x00010000;  c = -0x00010000; d = 0; }
    else if (rot === 180) { a = -0x00010000; b = 0;           c = 0;           d = -0x00010000; }
    else if (rot === 270) { a = 0;           b = -0x00010000; c = 0x00010000;  d = 0; }
    tkhdPayload.writeInt32BE(a, 40);
    tkhdPayload.writeInt32BE(b, 44);
    tkhdPayload.writeInt32BE(0, 48);
    tkhdPayload.writeInt32BE(c, 52);
    tkhdPayload.writeInt32BE(d, 56);
    tkhdPayload.writeInt32BE(0, 60);
    tkhdPayload.writeInt32BE(0, 64);
    tkhdPayload.writeInt32BE(0, 68);
    tkhdPayload.writeInt32BE(0x40000000, 72);
    tkhdPayload.writeUInt32BE(codedW * 65536, 76);
    tkhdPayload.writeUInt32BE(codedH * 65536, 80);

    // Optional edts/elst box
    let edtsBox = Buffer.alloc(0);
    if (Array.isArray(opts.elstEntries) && opts.elstEntries.length > 0) {
      const elstPayload = Buffer.alloc(8 + opts.elstEntries.length * 12);
      elstPayload.writeUInt32BE(opts.elstEntries.length, 4);
      opts.elstEntries.forEach((ent, idx) => {
        const off = 8 + idx * 12;
        elstPayload.writeUInt32BE(ent.segDur >>> 0, off);
        elstPayload.writeInt32BE(ent.mediaTime | 0, off + 4);
        elstPayload.writeInt16BE(1, off + 8);
      });
      edtsBox = mp4Box('edts', mp4Box('elst', elstPayload));
    }

    // mdhd v0 (timescale = 1000) + hdlr ('vide')
    const mdhdPayload = Buffer.alloc(24);
    mdhdPayload.writeUInt32BE(1000, 12);
    mdhdPayload.writeUInt32BE(1000, 16);
    const hdlrPayload = Buffer.alloc(24);
    hdlrPayload.write('vide', 8, 4, 'ascii');

    // stsd ('avc1' sample entry with codedW / codedH)
    const avc1Payload = Buffer.alloc(78);
    avc1Payload.writeUInt16BE(codedW, 24);
    avc1Payload.writeUInt16BE(codedH, 26);
    const avc1Box = mp4Box('avc1', avc1Payload);
    const stsdHeader = Buffer.alloc(8);
    stsdHeader.writeUInt32BE(1, 4);
    const stsdBox = mp4Box('stsd', Buffer.concat([stsdHeader, avc1Box]));

    // stts: 4 samples * 500 ticks (curDts = 2000)
    const sttsPayload = Buffer.alloc(16);
    sttsPayload.writeUInt32BE(1, 4);
    sttsPayload.writeUInt32BE(4, 8);
    sttsPayload.writeUInt32BE(500, 12);

    // Optional ctts
    let cttsBox = Buffer.alloc(0);
    if (opts.cttsOffset !== undefined) {
      const cttsPayload = Buffer.alloc(16);
      cttsPayload.writeUInt32BE(1, 4);
      cttsPayload.writeUInt32BE(4, 8);
      cttsPayload.writeInt32BE(opts.cttsOffset, 12);
      cttsBox = mp4Box('ctts', cttsPayload);
    }

    // stsc: 1 chunk of 4 samples
    const stscPayload = Buffer.alloc(20);
    stscPayload.writeUInt32BE(1, 4);
    stscPayload.writeUInt32BE(1, 8);
    stscPayload.writeUInt32BE(4, 12);
    stscPayload.writeUInt32BE(1, 16);

    // stsz: 4 samples of 16 bytes each
    const stszPayload = Buffer.alloc(12);
    stszPayload.writeUInt32BE(16, 4);
    stszPayload.writeUInt32BE(4, 8);

    // stco: 1 chunk at offset 0 (mdat placed after moov; we append 64 trailing mdat bytes)
    const stcoPayload = Buffer.alloc(12);
    stcoPayload.writeUInt32BE(1, 4);
    stcoPayload.writeUInt32BE(8, 8);

    const stblBox = mp4Box('stbl', Buffer.concat([
      stsdBox,
      mp4Box('stts', sttsPayload),
      cttsBox,
      mp4Box('stsc', stscPayload),
      mp4Box('stsz', stszPayload),
      mp4Box('stco', stcoPayload)
    ]));
    const minfBox = mp4Box('minf', stblBox);
    const mdiaBox = mp4Box('mdia', Buffer.concat([mp4Box('mdhd', mdhdPayload), mp4Box('hdlr', hdlrPayload), minfBox]));
    const trakBox = mp4Box('trak', Buffer.concat([mp4Box('tkhd', tkhdPayload), edtsBox, mdiaBox]));
    const moovBox = mp4Box('moov', Buffer.concat([mp4Box('mvhd', mvhdPayload), trakBox]));
    const mdatBox = mp4Box('mdat', Buffer.alloc(64));
    const full = Buffer.concat([mdatBox, moovBox]);
    return full.buffer.slice(full.byteOffset, full.byteOffset + full.byteLength);
  }

  for (const deg of [0, 90, 180, 270]) {
    const demux = new MP4Demuxer(buildSyntheticMp4({ rotation: deg, codedW: 1920, codedH: 1080 }));
    assert(demux.videoTrack, `MP4Demuxer must parse videoTrack for rotation=${deg}`);
    assert.strictEqual(demux.videoTrack.rotation, deg, `Parsed rotation mismatch for ${deg}`);
    assert.strictEqual(demux.videoTrack.codedWidth, 1920, 'codedWidth must remain unswapped 1920');
    assert.strictEqual(demux.videoTrack.codedHeight, 1080, 'codedHeight must remain unswapped 1080');
    if (deg === 90 || deg === 270) {
      assert.strictEqual(demux.videoTrack.width, 1080, `Display width must swap to 1080 for ${deg} deg`);
      assert.strictEqual(demux.videoTrack.height, 1920, `Display height must swap to 1920 for ${deg} deg`);
    } else {
      assert.strictEqual(demux.videoTrack.width, 1920, `Display width must remain 1920 for ${deg} deg`);
      assert.strictEqual(demux.videoTrack.height, 1080, `Display height must remain 1080 for ${deg} deg`);
    }
  }

  const demuxElst = new MP4Demuxer(buildSyntheticMp4({
    rotation: 0,
    codedW: 1920,
    codedH: 1080,
    cttsOffset: 500,
    elstEntries: [
      { segDur: 250, mediaTime: -1 },
      { segDur: 1000, mediaTime: 1000 }
    ]
  }));
  // Sample 0 has rawCts=500 (< baseCts=1000 -> clamped to 0); Sample 1 has rawCts=1000 -> (1000 - 1000)/1000 + 0.25 = 0.25s
  assert(Math.abs(demuxElst.videoTrack.samples[1].pts - 0.25) < 1e-6, 'elst mediaTime + empty dwell lead must normalize sample[1].pts to 0.25s');
  assert(Math.abs(demuxElst.videoTrack.samples[2].pts - 0.75) < 1e-6, 'elst mediaTime + empty dwell lead must normalize sample[2].pts to 0.75s');
  console.log('  PASS: MP4Demuxer tkhd rotation matrices (0/90/180/270) and elst edit lists verified.');

  // 5c. Canonical RES_MAP parity & even H.264 dimensions check
  const stateSrc = fs.readFileSync(path.join(__dirname, '../js/editor/editor-state.js'), 'utf8');
  const exportSrc = fs.readFileSync(path.join(__dirname, '../js/media/fish-export-engine.js'), 'utf8');
  const extractResBlock = (src, marker) => {
    const idx = src.indexOf(marker);
    assert(idx !== -1, `Could not locate ${marker}`);
    const openBrace = src.indexOf('{', idx);
    let depth = 0;
    for (let i = openBrace; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') {
        depth--;
        if (depth === 0) return src.slice(openBrace, i + 1);
      }
    }
    throw new Error(`Unclosed brace for ${marker}`);
  };
  const stateMap = JSON.parse(extractResBlock(stateSrc, 'let _resMap =').replace(/'/g, '"'));
  const exportMap = JSON.parse(extractResBlock(exportSrc, 'const FALLBACK_RES_MAP =').replace(/'/g, '"'));
  assert.deepStrictEqual(stateMap, exportMap, 'editor-state.js RES_MAP and fish-export-engine.js FALLBACK_RES_MAP must match 1:1');
  assert.deepStrictEqual(stateMap['4K']['1:1'], [2160, 2160], '4K 1:1 must be [2160, 2160]');
  assert.deepStrictEqual(stateMap['2K']['1:1'], [1440, 1440], '2K 1:1 must be [1440, 1440]');
  for (const [tier, ratios] of Object.entries(stateMap)) {
    for (const [ar, dims] of Object.entries(ratios)) {
      assert.strictEqual(dims[0] % 2, 0, `${tier} ${ar} width ${dims[0]} must be even`);
      assert.strictEqual(dims[1] % 2, 0, `${tier} ${ar} height ${dims[1]} must be even`);
    }
  }
  console.log('  PASS: Canonical RES_MAP 1:1 parity and even H.264 dimensions verified.');

  // 5d. Server security helpers (XSS escaping & dev-only loopback gate)
  const serverApp = require('../server.js');
  assert.strictEqual(
    serverApp.escapeHtml('<img src=x onerror="alert(1)">'),
    '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;',
    'server.escapeHtml must neutralize HTML/XSS payloads'
  );
  assert.strictEqual(
    serverApp.isDirectLocalDevRequest({ headers: {}, socket: { remoteAddress: '127.0.0.1' } }),
    true,
    'Loopback request without proxy headers must be allowed in local dev'
  );
  assert.strictEqual(
    serverApp.isDirectLocalDevRequest({ headers: { 'cf-connecting-ip': '203.0.113.5' }, socket: { remoteAddress: '127.0.0.1' } }),
    false,
    'Tunneled Cloudflare request must be blocked from dev-only endpoints'
  );
  assert.strictEqual(
    serverApp.isDirectLocalDevRequest({ headers: { 'x-forwarded-for': '198.51.100.9' }, socket: { remoteAddress: '::1' } }),
    false,
    'Proxied X-Forwarded-For request must be blocked from dev-only endpoints'
  );
  assert.strictEqual(
    serverApp.isDirectLocalDevRequest({ headers: {}, socket: { remoteAddress: '192.168.1.42' } }),
    false,
    'Non-loopback LAN socket must be blocked from dev-only endpoints'
  );
  console.log('  PASS: Server XSS escaping and loopback dev-endpoint access controls verified.');

  // 5e. MCP Executor beatmarks, named markers, get_project_state, get_layer & manifest schema
  const vm = require('vm');
  const mcpExecSrc = fs.readFileSync(path.join(__dirname, '../js/core/mcp-executor.js'), 'utf8');
  const mcpManifest = JSON.parse(fs.readFileSync(path.join(__dirname, '../mcp/manifest.json'), 'utf8'));
  const bmTool = (mcpManifest.tools || []).find(t => t && t.name === 'manage_beatmarks');
  assert(bmTool && bmTool.inputSchema && bmTool.inputSchema.properties, 'manifest manage_beatmarks must exist');
  assert(bmTool.inputSchema.properties.scope, 'manifest manage_beatmarks must expose scope property');
  assert(
    Array.isArray(bmTool.inputSchema.properties.markers.items.oneOf) && bmTool.inputSchema.properties.markers.items.oneOf.length >= 2,
    'manifest manage_beatmarks markers items must support number and object via oneOf'
  );
  assert(
    mcpManifest.tools.some(t => t.name === 'list_media'),
    'manifest must expose list_media tool'
  );
  assert(
    mcpManifest.tools.some(t => t.name === 'get_media'),
    'manifest must expose get_media tool'
  );
  assert(
    Array.isArray(mcpManifest.resources) && mcpManifest.resources.some(r => r.uri === 'studio://project/media'),
    'manifest must expose studio://project/media resource'
  );

  let uiSyncCalls = 0;
  let saveCalls = 0;
  const mockAudioLayer = { id: 'lyr_audio_1', name: 'Song.mp3', type: 'audio', mediaId: 'med_audio_1', startSec: 0, durationSec: 12, markers: [] };
  const mockImgLayer = {
    id: 'lyr_img_1',
    name: 'Hero.png',
    type: 'image',
    mediaId: 'med_photo_1',
    startSec: 0,
    durationSec: 12,
    markers: [{ time: 2.0, name: 'Vocal', color: '#ff00aa' }]
  };
  const mockDbMedia = [
    {
      id: 'med_audio_1',
      projectId: 'prj_mcp_markers_test',
      name: 'Song.mp3',
      type: 'audio',
      mimeType: 'audio/mpeg',
      size: 183110,
      duration: 12.0,
      dataUrl: '/local-media/med_audio_1',
      thumbUrl: '',
      _storedOnDisk: true,
      createdAt: '2026-12-12T03:00:00.000Z'
    },
    {
      id: 'med_photo_1',
      projectId: 'prj_mcp_markers_test',
      name: 'Portrait_Hero.png',
      type: 'image',
      mimeType: 'image/png',
      size: 2476627,
      width: 1152,
      height: 2048,
      duration: 5,
      dataUrl: '/local-media/med_photo_1',
      thumbUrl: 'blob:ofts://ofts.localhost/dead-blob-url',
      _storedOnDisk: true,
      createdAt: '2026-12-12T03:21:00.000Z'
    },
    {
      id: 'med_photo_2',
      projectId: 'prj_mcp_markers_test',
      name: 'Portrait_Intro.png',
      type: 'image',
      mimeType: 'image/png',
      size: 2100000,
      width: 1152,
      height: 1920,
      dataUrl: '/local-media/med_photo_2',
      thumbUrl: 'blob:ofts://ofts.localhost/dead-blob-url-2',
      _storedOnDisk: true,
      createdAt: '2026-12-12T03:22:00.000Z'
    }
  ];
  const mockGlobal = {
    console,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Set,
    Map,
    Date,
    JSON,
    Promise,
    Error,
    parseFloat,
    parseInt,
    isNaN,
    isFinite,
    encodeURIComponent,
    FishMCPBridge: {
      getEndpointUrl: () => 'http://127.0.0.1:3000/mcp'
    },
    OFTSNative: {
      storage: {
        getConfig: async () => ({ storage_dir: '/Users/test/Documents/OpenFishTools Studio' }),
        listMedia: async () => mockDbMedia
      }
    },
    FishDatabase: {
      getProjectMedia: async (pid) => mockDbMedia.filter(m => m.projectId === pid),
      getMedia: async (id) => mockDbMedia.find(m => m.id === id) || null
    },
    _activeMediaMap: new Map(),
    currentProjectState: {
      id: 'prj_mcp_markers_test',
      name: 'JJ Marker Test',
      aspectRatio: '9:16',
      resolution: '1080p',
      fps: 60,
      duration: 12,
      bgColor: '#000000',
      beatmarks: [0, 1.5, 4.0, 8.2],
      markerNames: { '0': 'Intro', '4': 'Main Drop', '8.2': 'Outro' },
      layers: [mockImgLayer, mockAudioLayer]
    },
    getProjectFps: () => 60,
    getProjectTotalDuration: () => 12,
    getActiveCompDimensions: () => [1080, 1920],
    renderTimelineBeatmarks: () => { uiSyncCalls++; },
    syncTimelineMarkerLabels: () => { uiSyncCalls++; },
    saveCurrentProjectBeatmarks: () => { saveCalls++; },
    renderTimelineLayers: () => {},
    redrawComposition: () => {},
    saveCurrentProjectLayers: () => {}
  };
  mockGlobal.window = mockGlobal;
  mockGlobal.globalThis = mockGlobal;
  vm.runInNewContext(mcpExecSrc, mockGlobal);
  assert(mockGlobal.FishMCPExecutor && typeof mockGlobal.FishMCPExecutor.execute === 'function', 'FishMCPExecutor must register on global');

  Promise.resolve().then(async () => {
    const exec = (cmd, params) => mockGlobal.FishMCPExecutor.execute(cmd, params);

    // Repro case: UI timeline beatmarks & named markers exist while audioLayer.markers is empty!
    const stateRes = await exec('get_project_state', {});
    assert.strictEqual(stateRes.beatmarksCount, 4, 'get_project_state must expose 4 timeline beatmarks');
    assert.strictEqual(stateRes.namedMarkers.length, 3, 'get_project_state must expose 3 namedMarkers');
    assert.strictEqual(stateRes.namedMarkers[1].name, 'Main Drop', 'get_project_state namedMarkers must preserve Main Drop');
    assert.strictEqual(stateRes.markers[0].label, 'Intro', 'get_project_state markers must expose label alias');
    assert.strictEqual(stateRes.layerMarkersCount, 1, 'get_project_state must report layerMarkersCount=1');

    const getAll = await exec('manage_beatmarks', { action: 'get' });
    assert.strictEqual(getAll.scope, 'all', 'manage_beatmarks get must default to scope="all"');
    assert.strictEqual(getAll.count, 5, 'manage_beatmarks get must return merged timeline (4) + layer (1) markers');
    assert.strictEqual(getAll.namedCount, 4, 'manage_beatmarks get must include all 4 named markers');
    assert(getAll.markers.some(m => m.time === 4 && m.name === 'Main Drop' && m.source === 'timeline'), 'Main Drop timeline marker missing');
    assert(getAll.markers.some(m => m.time === 2 && m.name === 'Vocal' && m.color === '#ff00aa' && m.source === 'layer' && m.layerId === 'lyr_img_1'), 'Vocal layer marker missing');

    // Legacy call passing audio layerId without scope must still surface timeline markers (never count: 0!)
    const getWithAudioId = await exec('manage_beatmarks', { action: 'get', layerId: 'lyr_audio_1' });
    assert.strictEqual(getWithAudioId.count, 4, 'manage_beatmarks get with empty audio layerId must still return 4 timeline markers');

    // Explicit scope="timeline" and scope="layer"
    const getTimelineOnly = await exec('manage_beatmarks', { action: 'get', scope: 'timeline' });
    assert.strictEqual(getTimelineOnly.count, 4);
    assert.strictEqual(getTimelineOnly.namedCount, 3);
    const getLayerOnly = await exec('manage_beatmarks', { action: 'get', scope: 'layer' });
    assert.strictEqual(getLayerOnly.count, 1);
    assert.strictEqual(getLayerOnly.markers[0].name, 'Vocal');

    // get_layer must expose layer markers, timelineMarkers, and effectiveMarkers
    const audioDetail = await exec('get_layer', { layerId: 'lyr_audio_1' });
    assert.strictEqual(audioDetail.markersCount, 0);
    assert.strictEqual(audioDetail.timelineMarkers.length, 4);
    assert.strictEqual(audioDetail.effectiveMarkers.length, 4);
    assert.strictEqual(audioDetail.namedTimelineMarkers.length, 3);

    // Mutate timeline: add/rename existing marker + add new colored marker
    const afterAdd = await exec('manage_beatmarks', {
      action: 'add',
      scope: 'timeline',
      markers: [{ time: 1.5, name: 'Build' }, { time: 5.5, name: 'Loop', color: '#00ffcc' }]
    });
    assert.strictEqual(afterAdd.timelineCount, 5);
    assert(afterAdd.markers.some(m => m.time === 1.5 && m.name === 'Build'), 'add must rename existing marker at 1.5s');
    assert(afterAdd.markers.some(m => m.time === 5.5 && m.name === 'Loop' && m.color === '#00ffcc'), 'add must store name & color');
    assert(uiSyncCalls > 0 && saveCalls > 0, 'timeline marker mutations must sync UI and persist beatmarks');

    // Backward-compatible mixed number + object set
    const afterSet = await exec('manage_beatmarks', {
      action: 'set',
      scope: 'timeline',
      markers: [1.0, { time: 2.5, name: 'Drop' }]
    });
    assert.strictEqual(afterSet.timelineCount, 2);
    assert.deepStrictEqual(Array.from(afterSet.timestamps), [1, 2.5]);
    assert.strictEqual(afterSet.namedMarkers[0].name, 'Drop');

    // Remove by range with default scope="all" removes from BOTH timeline & layers
    const afterRemove = await exec('manage_beatmarks', { action: 'remove', minSec: 0, maxSec: 2.1 });
    assert.strictEqual(afterRemove.timelineCount, 1);
    assert.strictEqual(afterRemove.layerCount, 0);
    assert.strictEqual(afterRemove.count, 1);
    assert.strictEqual(afterRemove.markers[0].time, 2.5);

    // Media Pool exposure in get_project_state, list_media, get_media, and create_layer
    assert.strictEqual(stateRes.mediaPoolCount, 3, 'get_project_state must expose mediaPoolCount=3');
    assert.strictEqual(stateRes.mediaPool.length, 3, 'get_project_state must expose mediaPool array');
    const statePhoto1 = stateRes.mediaPool.find(m => m.id === 'med_photo_1');
    assert(statePhoto1, 'med_photo_1 must appear in get_project_state.mediaPool');
    assert.strictEqual(statePhoto1.width, 1152);
    assert.strictEqual(statePhoto1.height, 2048);
    assert.strictEqual(statePhoto1.duration, null, 'Image mediaPool entry must not report bogus duration');
    assert.strictEqual(statePhoto1.httpUrl, 'http://127.0.0.1:3000/local-media/med_photo_1');
    assert.strictEqual(statePhoto1.thumbUrl, 'http://127.0.0.1:3000/local-media/med_photo_1', 'Dead blob:ofts:// thumbUrl must be replaced with loopback HTTP URL');
    assert.strictEqual(statePhoto1.filePath, '/Users/test/Documents/OpenFishTools Studio/media/med_photo_1.bin');
    assert.deepStrictEqual(Array.from(statePhoto1.usedByLayerIds), ['lyr_img_1']);

    const listAllMedia = await exec('list_media', {});
    assert.strictEqual(listAllMedia.count, 3, 'list_media must return all 3 Media Pool assets');
    assert.strictEqual(listAllMedia.countsByType.image, 2);
    assert.strictEqual(listAllMedia.countsByType.audio, 1);

    const listOnlyImages = await exec('list_media', { type: 'image', search: 'intro' });
    assert.strictEqual(listOnlyImages.count, 1, 'list_media type + search filter must match Portrait_Intro.png');
    assert.strictEqual(listOnlyImages.media[0].id, 'med_photo_2');
    assert.deepStrictEqual(Array.from(listOnlyImages.media[0].usedByLayerIds), []);

    const mediaDetail = await exec('get_media', { mediaId: 'med_photo_2', includePreview: false });
    assert.strictEqual(mediaDetail.id, 'med_photo_2');
    assert.strictEqual(mediaDetail.name, 'Portrait_Intro.png');
    assert.strictEqual(mediaDetail.httpUrl, 'http://127.0.0.1:3000/local-media/med_photo_2');
    assert.strictEqual(mediaDetail.filePath, '/Users/test/Documents/OpenFishTools Studio/media/med_photo_2.bin');

    const createdFromPool = await exec('create_layer', { type: 'image', mediaId: 'med_photo_2', startSec: 0, durationSec: 1.65 });
    assert(createdFromPool && createdFromPool.layerId, 'create_layer must succeed directly from existing Media Pool mediaId');
    assert.strictEqual(createdFromPool.layer.mediaId, 'med_photo_2');

    console.log('  PASS: MCP Executor beatmarks, named markers, mediaPool (list_media/get_media), get_project_state, get_layer, and manifest schema verified.');

    // 5f. Standalone Version Detector & Mismatch Compatibility Guard
    const svSrc = fs.readFileSync(path.join(__dirname, '../js/core/standalone-version.js'), 'utf8');
    const verJson = JSON.parse(fs.readFileSync(path.join(__dirname, '../version.json'), 'utf8'));
    assert(verJson.minStandaloneVersion && /^\d+\.\d+\.\d+/.test(verJson.minStandaloneVersion), 'version.json must specify minStandaloneVersion');

    const runSvCase = async (appInfoObj) => {
      const svGlobal = {
        console,
        Math,
        Number,
        String,
        Boolean,
        Array,
        Object,
        Promise,
        Error,
        parseInt,
        isNaN,
        setTimeout,
        clearTimeout,
        __OFT_NATIVE_APP__: Boolean(appInfoObj),
        OFTSNative: appInfoObj ? { isNative: true, platform: appInfoObj.platform || 'macos', getInfo: async () => appInfoObj } : undefined
      };
      svGlobal.window = svGlobal;
      svGlobal.globalThis = svGlobal;
      vm.runInNewContext(svSrc, svGlobal);
      assert(svGlobal.FishStandaloneDetector, 'FishStandaloneDetector must register on global');
      return {
        det: svGlobal.FishStandaloneDetector,
        res: await svGlobal.FishStandaloneDetector.detect(true)
      };
    };

    const webCase = await runSvCase(null);
    assert.strictEqual(webCase.det.MIN_STANDALONE_VERSION, verJson.minStandaloneVersion, 'standalone-version.js MIN_STANDALONE_VERSION must match version.json');
    assert.strictEqual(webCase.det.compareSemver('0.9.6', '1.0.0'), -1);
    assert.strictEqual(webCase.det.compareSemver('1.0', '1.0.0'), 0);
    assert.strictEqual(webCase.det.compareSemver('1.1.0', '1.0.0'), 1);
    assert.strictEqual(webCase.res.isStandalone, false);
    assert.strictEqual(webCase.res.isMismatch, false);
    assert.strictEqual(webCase.res.status, 'web');

    const outdatedCase = await runSvCase({ version: '0.9.6', platform: 'macos', arch: 'aarch64' });
    assert.strictEqual(outdatedCase.res.isStandalone, true);
    assert.strictEqual(outdatedCase.res.installedVersion, '0.9.6');
    assert.strictEqual(outdatedCase.res.isMismatch, true, 'Standalone 0.9.6 must be flagged as mismatch when minStandaloneVersion is 1.0.0');
    assert.strictEqual(outdatedCase.res.status, 'outdated');
    assert.strictEqual(outdatedCase.res.platformLabel, 'macOS');

    const compatCase = await runSvCase({ version: '1.0.0', platform: 'macos', arch: 'aarch64' });
    assert.strictEqual(compatCase.res.isStandalone, true);
    assert.strictEqual(compatCase.res.installedVersion, '1.0.0');
    assert.strictEqual(compatCase.res.isMismatch, false, 'Standalone 1.0.0 must be compatible');
    assert.strictEqual(compatCase.res.status, 'compatible');

    console.log('  PASS: Standalone Version Detector, semver mismatch guard, and version.json parity verified.');
    console.log('\n========================================');
    console.log('ALL TESTS PASSED SUCCESSFULLY! (100%)');
    console.log('========================================\n');
    process.exit(0);
  }).catch(asyncErr => {
    console.error('  FAIL: Async MCP unit test failure:', asyncErr && (asyncErr.stack || asyncErr.message || asyncErr));
    process.exit(1);
  });
} catch (unitErr) {
  console.error('  FAIL: Unit test failure:', unitErr && (unitErr.stack || unitErr.message || unitErr));
  process.exit(1);
}
