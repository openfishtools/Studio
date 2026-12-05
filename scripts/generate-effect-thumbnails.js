/**
 * OpenFishTools Studio - Zero-Dependency Effect & Category Thumbnail CLI
 *
 * Companion CLI to the browser tool (tools/effect-thumb-generator.html).
 * Provides:
 *   1. Zero-dependency 8-bit RGB/RGBA PNG decoder & encoder
 *   2. Gallery thumbnail & category tile coverage audit (--audit, default)
 *   3. 128x128 2x2 / 3x3 category collage builder (--categories / --category <slug>)
 *   4. Procedural 128x128 PNG preset renderers (--effect <id>)
 *
 * Usage:
 *   node scripts/generate-effect-thumbnails.js                 # Run coverage audit (safe, read-only)
 *   node scripts/generate-effect-thumbnails.js --audit         # Run coverage audit
 *   node scripts/generate-effect-thumbnails.js --categories    # Rebuild PNG category collages
 *   node scripts/generate-effect-thumbnails.js --category warp # Rebuild one category collage
 *   node scripts/generate-effect-thumbnails.js --effect <id>   # Generate procedural PNG thumb
 */

'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const THUMBS_DIR = path.join(ROOT, 'assets', 'effects', 'thumbs');
const CATS_DIR = path.join(ROOT, 'assets', 'effects', 'categories');
const MANIFEST_PATH = path.join(ROOT, 'effects', 'manifest.json');

/* ==========================================================================
   1. Minimal Zero-Dependency PNG Decoder / Encoder (8-bit RGB / RGBA)
   ========================================================================== */

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowOff = y * (stride + 1);
    raw[rowOff] = 0; // filter None
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), rowOff + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePNG(filePath) {
  const buf = fs.readFileSync(filePath);
  let off = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 8;
  let colorType = 6;
  const idats = [];

  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idats.push(data);
    } else if (type === 'IEND') {
      break;
    }
    off += 12 + len;
  }

  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`Unsupported PNG format (${bitDepth}-bit, type ${colorType}) in ${filePath}`);
  }

  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const inflated = zlib.inflateSync(Buffer.concat(idats));
  const recon = new Uint8Array(width * height * bpp);

  for (let y = 0; y < height; y++) {
    const filter = inflated[y * (stride + 1)];
    const srcRow = y * (stride + 1) + 1;
    const dstRow = y * stride;
    for (let x = 0; x < stride; x++) {
      const raw = inflated[srcRow + x];
      const a = x >= bpp ? recon[dstRow + x - bpp] : 0;
      const b = y > 0 ? recon[dstRow - stride + x] : 0;
      const c = (x >= bpp && y > 0) ? recon[dstRow - stride + x - bpp] : 0;
      let val = raw;
      if (filter === 1) val = (raw + a) & 255;
      else if (filter === 2) val = (raw + b) & 255;
      else if (filter === 3) val = (raw + ((a + b) >> 1)) & 255;
      else if (filter === 4) val = (raw + paeth(a, b, c)) & 255;
      recon[dstRow + x] = val;
    }
  }

  const rgba = new Uint8Array(width * height * 4);
  if (bpp === 4) {
    rgba.set(recon);
  } else {
    for (let i = 0, j = 0; i < recon.length; i += 3, j += 4) {
      rgba[j] = recon[i];
      rgba[j + 1] = recon[i + 1];
      rgba[j + 2] = recon[i + 2];
      rgba[j + 3] = 255;
    }
  }
  return { width, height, rgba };
}

/* ==========================================================================
   2. Base Studio Portrait & Procedural Effect Thumbnail Renderers (128x128)
   ========================================================================== */

function loadBaseCat() {
  const invPath = path.join(THUMBS_DIR, 'invert.png');
  const img = decodePNG(invPath);
  const out = new Uint8Array(img.rgba.length);
  for (let i = 0; i < img.rgba.length; i += 4) {
    out[i] = 255 - img.rgba[i];
    out[i + 1] = 255 - img.rgba[i + 1];
    out[i + 2] = 255 - img.rgba[i + 2];
    out[i + 3] = 255;
  }
  return { width: img.width, height: img.height, rgba: out };
}

function buildCatForegroundMask(cat) {
  const { width: W, height: H, rgba } = cat;
  const bgR = rgba[0];
  const bgG = rgba[1];
  const bgB = rgba[2];
  const mask = new Float32Array(W * H);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const idx = (y * W + x) * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
      const inWallZone = (x < 32 && y < 95) || y < 18;
      let a = inWallZone ? 0 : Math.max(0, Math.min(1, (dist - 16) / 24));
      a = a * a * (3 - 2 * a);
      const cx = (x - 78) / 36;
      const cy = (y - 82) / 48;
      if (cx * cx + cy * cy < 0.85 && y > 48) {
        a = Math.max(a, 1.0);
      }
      mask[y * W + x] = a;
    }
  }
  return mask;
}

function checkerColor(x, y, cell = 8) {
  const dark = (((x / cell) | 0) + ((y / cell) | 0)) & 1;
  return dark ? [46, 52, 58] : [82, 90, 98];
}

function blendOver(fgR, fgG, fgB, alpha, bgR, bgG, bgB) {
  return [
    Math.round(fgR * alpha + bgR * (1 - alpha)),
    Math.round(fgG * alpha + bgG * (1 - alpha)),
    Math.round(fgB * alpha + bgB * (1 - alpha))
  ];
}

const PROCEDURAL_RENDERERS = {
  'chroma-key'(cat, fgMask) {
    const { width: W, height: H, rgba } = cat;
    const out = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const p = y * W + x;
        const idx = p * 4;
        const a = fgMask[p];
        const [ckR, ckG, ckB] = checkerColor(x, y, 8);
        const splitDiag = (x + y * 0.7) < 72;
        const bgR = splitDiag ? 24 : ckR;
        const bgG = splitDiag ? 196 : ckG;
        const bgB = splitDiag ? 54 : ckB;
        const [r, g, b] = blendOver(rgba[idx], rgba[idx + 1], rgba[idx + 2], a, bgR, bgG, bgB);
        const onLine = Math.abs((x + y * 0.7) - 72) < 0.9 && a < 0.5;
        out[idx] = onLine ? 225 : r;
        out[idx + 1] = onLine ? 245 : g;
        out[idx + 2] = onLine ? 225 : b;
        out[idx + 3] = 255;
      }
    }
    return out;
  },

  'color-key'(cat, fgMask) {
    const { width: W, height: H, rgba } = cat;
    const out = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const p = y * W + x;
        const idx = p * 4;
        const a = fgMask[p];
        const [ckR, ckG, ckB] = checkerColor(x, y, 8);
        const isLeft = x < 44;
        const bgR = isLeft ? 14 : ckR;
        const bgG = isLeft ? 156 : ckG;
        const bgB = isLeft ? 235 : ckB;
        const [r, g, b] = blendOver(rgba[idx], rgba[idx + 1], rgba[idx + 2], a, bgR, bgG, bgB);
        const onLine = x === 44 && a < 0.5;
        out[idx] = onLine ? 210 : r;
        out[idx + 1] = onLine ? 240 : g;
        out[idx + 2] = onLine ? 255 : b;
        out[idx + 3] = 255;
      }
    }
    return out;
  },

  'luma-key'(cat) {
    const { width: W, height: H, rgba } = cat;
    const out = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const idx = (y * W + x) * 4;
        const r = rgba[idx];
        const g = rgba[idx + 1];
        const b = rgba[idx + 2];
        const luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        const t = 1 - Math.max(0, Math.min(1, (luma - 0.42) / 0.20));
        const matte = t * t * (3 - 2 * t);
        const [ckR, ckG, ckB] = checkerColor(x, y, 8);
        const [or, og, ob] = blendOver(r, g, b, matte, ckR, ckG, ckB);
        out[idx] = or;
        out[idx + 1] = og;
        out[idx + 2] = ob;
        out[idx + 3] = 255;
      }
    }
    return out;
  },

  'spill-suppressor'(cat, fgMask) {
    const { width: W, height: H, rgba } = cat;
    const out = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const p = y * W + x;
        const idx = p * 4;
        let r = rgba[idx];
        let g = rgba[idx + 1];
        let b = rgba[idx + 2];
        const a = fgMask[p];
        if (x < 64) {
          r = Math.round(r * 0.65);
          g = Math.min(255, Math.round(g * 1.18 + 42));
          b = Math.round(b * 0.68);
        } else {
          const lim = 0.5 * (r + b);
          if (g > lim) g = Math.round(g - (g - lim) * 0.85);
        }
        const [ckR, ckG, ckB] = checkerColor(x, y, 8);
        const [or, og, ob] = blendOver(r, g, b, Math.max(0.25, a), ckR, ckG, ckB);
        const onLine = x === 64;
        out[idx] = onLine ? 235 : or;
        out[idx + 1] = onLine ? 255 : og;
        out[idx + 2] = onLine ? 235 : ob;
        out[idx + 3] = 255;
      }
    }
    return out;
  },

  'matte-choker'(cat, fgMask) {
    const { width: W, height: H, rgba } = cat;
    const out = new Uint8Array(W * H * 4);
    const choked = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let minA = fgMask[y * W + x];
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            const nx = Math.max(0, Math.min(W - 1, x + dx));
            const ny = Math.max(0, Math.min(H - 1, y + dy));
            const v = fgMask[ny * W + nx];
            if (v < minA) minA = v;
          }
        }
        choked[y * W + x] = minA;
      }
    }
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const p = y * W + x;
        const idx = p * 4;
        const a = choked[p];
        const edgeRing = Math.max(0, fgMask[p] - a);
        const [ckR, ckG, ckB] = checkerColor(x, y, 8);
        let [or, og, ob] = blendOver(rgba[idx], rgba[idx + 1], rgba[idx + 2], a, ckR, ckG, ckB);
        if (edgeRing > 0.25) {
          or = Math.round(or * 0.35 + 160 * 0.65);
          og = Math.round(og * 0.35 + 235 * 0.65);
          ob = Math.round(ob * 0.35 + 115 * 0.65);
        }
        out[idx] = or;
        out[idx + 1] = og;
        out[idx + 2] = ob;
        out[idx + 3] = 255;
      }
    }
    return out;
  }
};

/* ==========================================================================
   3. Category Collage Builder (2x2 or 3x3 -> 128x128 PNG)
   ========================================================================== */

function loadManifestEntries() {
  if (fs.existsSync(MANIFEST_PATH)) {
    return JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  }
  try {
    const { scanEffects } = require('./sync-effects.js');
    return scanEffects();
  } catch (_) {
    return [];
  }
}

function buildCategoryCollage(categoryName, effectIds) {
  const W = 128;
  const H = 128;
  const grid = effectIds.length >= 7 ? 3 : 2;
  const cell = Math.floor(W / grid);
  const out = new Uint8Array(W * H * 4);

  const sources = [];
  for (const id of effectIds) {
    const p = path.join(THUMBS_DIR, `${id}.png`);
    if (fs.existsSync(p)) {
      sources.push(decodePNG(p));
    }
    if (sources.length >= grid * grid) break;
  }
  if (!sources.length) return null;

  for (let gy = 0; gy < grid; gy++) {
    for (let gx = 0; gx < grid; gx++) {
      const src = sources[(gy * grid + gx) % sources.length];
      const ox = gx * cell;
      const oy = gy * cell;
      const cw = gx === grid - 1 ? (W - ox) : cell;
      const ch = gy === grid - 1 ? (H - oy) : cell;
      for (let y = 0; y < ch; y++) {
        const sy = Math.min(src.height - 1, Math.floor((y / ch) * src.height));
        for (let x = 0; x < cw; x++) {
          const sx = Math.min(src.width - 1, Math.floor((x / cw) * src.width));
          const sIdx = (sy * src.width + sx) * 4;
          const dIdx = ((oy + y) * W + (ox + x)) * 4;
          out[dIdx] = src.rgba[sIdx];
          out[dIdx + 1] = src.rgba[sIdx + 1];
          out[dIdx + 2] = src.rgba[sIdx + 2];
          out[dIdx + 3] = 255;
        }
      }
    }
  }

  const slug = categoryName.toLowerCase().replace(/\s+/g, '-');
  const outPath = path.join(CATS_DIR, `${slug}.png`);
  fs.mkdirSync(CATS_DIR, { recursive: true });
  fs.writeFileSync(outPath, encodePNG(W, H, out));
  return outPath;
}

/* ==========================================================================
   4. Gallery Coverage Audit & CLI Entrypoint
   ========================================================================== */

function auditEffectThumbnails() {
  const manifest = loadManifestEntries();
  const thumbFiles = fs.existsSync(THUMBS_DIR) ? new Set(fs.readdirSync(THUMBS_DIR)) : new Set();
  const catFiles = fs.existsSync(CATS_DIR) ? new Set(fs.readdirSync(CATS_DIR)) : new Set();

  const missing = [];
  const webpThumbs = [];
  const pngThumbs = [];
  const svgThumbs = [];
  const referencedFiles = new Set();
  const categories = new Map();

  for (const entry of manifest) {
    const id = String(entry.id);
    const catSlug = String(entry.category || 'lightning').toLowerCase().replace(/\s+/g, '-');
    if (!categories.has(catSlug)) categories.set(catSlug, []);
    categories.get(catSlug).push(id);

    const webpName = `${id}.webp`;
    const pngName = `${id}.png`;
    const svgName = `${id}.svg`;
    referencedFiles.add(webpName);
    referencedFiles.add(pngName);
    referencedFiles.add(svgName);
    if (entry.icon && String(entry.icon).startsWith('assets/effects/thumbs/')) {
      referencedFiles.add(path.basename(entry.icon));
    }

    const dedicatedIconName = (entry.icon && String(entry.icon).startsWith('assets/effects/thumbs/'))
      ? path.basename(entry.icon)
      : null;

    if (dedicatedIconName && thumbFiles.has(dedicatedIconName)) {
      if (dedicatedIconName.endsWith('.svg')) svgThumbs.push(id);
      else if (dedicatedIconName.endsWith('.webp')) webpThumbs.push(id);
      else pngThumbs.push(id);
    } else if (thumbFiles.has(webpName)) {
      webpThumbs.push(id);
    } else if (thumbFiles.has(pngName)) {
      pngThumbs.push(id);
    } else if (thumbFiles.has(svgName)) {
      svgThumbs.push(id);
    } else {
      missing.push({ id, name: entry.name || id, category: catSlug, fallbackIcon: entry.icon || 'assets/FXPH.svg' });
    }
  }

  const orphans = [];
  for (const f of thumbFiles) {
    if (!f.startsWith('.') && !referencedFiles.has(f)) {
      orphans.push(f);
    }
  }

  const missingCategories = [];
  for (const slug of categories.keys()) {
    if (!catFiles.has(`${slug}.webp`) && !catFiles.has(`${slug}.png`) && !catFiles.has(`${slug}.svg`)) {
      missingCategories.push(slug);
    }
  }

  return {
    totalEffects: manifest.length,
    webpCount: webpThumbs.length,
    pngCount: pngThumbs.length,
    svgCount: svgThumbs.length,
    missing,
    orphans,
    totalCategories: categories.size,
    missingCategories,
    categories
  };
}

function printHelp() {
  console.log([
    'OpenFishTools Studio - Effect Thumbnail Generator CLI',
    '',
    'Commands:',
    '  node scripts/generate-effect-thumbnails.js --audit         Check effect & category thumbnail coverage (default)',
    '  node scripts/generate-effect-thumbnails.js --categories    Rebuild all PNG category collages (skips SVG categories)',
    '  node scripts/generate-effect-thumbnails.js --category <c>  Rebuild collage for one category slug',
    '  node scripts/generate-effect-thumbnails.js --effect <id>   Generate procedural PNG for a supported effect id',
    '  node scripts/generate-effect-thumbnails.js --help          Show this usage guide',
    '',
    'Interactive Web Studio Tool (live WebGL2/Canvas2D + all 70 effects):',
    '  http://localhost:3000/tools/effect-thumb-generator.html'
  ].join('\n'));
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    printHelp();
    return;
  }

  const effectFlagIdx = args.indexOf('--effect');
  const catFlagIdx = args.indexOf('--category');
  const rebuildAllCats = args.includes('--categories');

  if (effectFlagIdx >= 0) {
    const effectId = args[effectFlagIdx + 1];
    if (!effectId || !PROCEDURAL_RENDERERS[effectId]) {
      console.error(
        `Unsupported procedural effect "${effectId || ''}". Supported procedural IDs: ${Object.keys(PROCEDURAL_RENDERERS).join(', ')}.\n` +
        'For any WebGL2/Canvas2D Studio effect, open http://localhost:3000/tools/effect-thumb-generator.html'
      );
      process.exit(1);
    }
    const cat = loadBaseCat();
    const fgMask = buildCatForegroundMask(cat);
    const rgba = PROCEDURAL_RENDERERS[effectId](cat, fgMask);
    fs.mkdirSync(THUMBS_DIR, { recursive: true });
    const target = path.join(THUMBS_DIR, `${effectId}.png`);
    fs.writeFileSync(target, encodePNG(cat.width, cat.height, rgba));
    console.log(`[Thumbs] Generated ${path.relative(ROOT, target)} (${cat.width}x${cat.height})`);
    return;
  }

  if (catFlagIdx >= 0) {
    const onlyCat = String(args[catFlagIdx + 1] || '').toLowerCase().replace(/\s+/g, '-');
    if (!onlyCat) {
      console.error('Missing category slug after --category');
      process.exit(1);
    }
    const report = auditEffectThumbnails();
    const ids = report.categories.get(onlyCat) || [];
    if (!ids.length) {
      console.warn(`[Thumbs] No effects registered under category "${onlyCat}"`);
      return;
    }
    const outPath = buildCategoryCollage(onlyCat, ids);
    if (outPath) {
      console.log(`[Thumbs] Generated ${path.relative(ROOT, outPath)} from ${ids.length} effect(s)`);
    } else {
      console.warn(`[Thumbs] Skipped "${onlyCat}" (no PNG source thumbnails found in assets/effects/thumbs/)`);
    }
    return;
  }

  if (rebuildAllCats) {
    const report = auditEffectThumbnails();
    let built = 0;
    for (const [slug, ids] of report.categories.entries()) {
      // Preserve dedicated vector category tiles (e.g. keying.svg)
      if (fs.existsSync(path.join(CATS_DIR, `${slug}.svg`))) continue;
      const outPath = buildCategoryCollage(slug, ids);
      if (outPath) {
        built++;
        console.log(`[Thumbs] Rebuilt ${path.relative(ROOT, outPath)}`);
      }
    }
    console.log(`[Thumbs] Rebuilt ${built} PNG category collage tile(s).`);
    return;
  }

  // Default: safe, non-destructive audit report
  const report = auditEffectThumbnails();
  console.log(
    `[Thumbs Audit] Effects: ${report.totalEffects} total (${report.webpCount} WebP, ${report.pngCount} PNG, ${report.svgCount} SVG, ${report.missing.length} missing fallback)`
  );
  console.log(
    `[Thumbs Audit] Categories: ${report.totalCategories} total (${report.missingCategories.length} missing)`
  );
  if (report.missing.length > 0) {
    for (const m of report.missing) {
      console.log(`  MISSING THUMB : ${m.id} (${m.category}) -> falls back to ${m.fallbackIcon}`);
    }
  }
  if (report.orphans.length > 0) {
    for (const o of report.orphans) {
      console.log(`  UNREFERENCED  : assets/effects/thumbs/${o}`);
    }
  }
  if (report.missingCategories.length > 0) {
    for (const c of report.missingCategories) {
      console.log(`  MISSING CAT   : assets/effects/categories/${c}.png`);
    }
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  encodePNG,
  decodePNG,
  buildCategoryCollage,
  auditEffectThumbnails
};
