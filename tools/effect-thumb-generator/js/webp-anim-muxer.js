/**
 * OpenFishTools Studio - Zero-Dependency RFC 9649 Animated WebP Muxer
 * Packs an array of single-frame WebP data URLs from HTMLCanvasElement.toDataURL('image/webp')
 * into a standards-compliant Extended WebP container (VP8X + ANIM + ANMF chunks).
 */
(function (global) {
  'use strict';

  function base64ToBytes(b64) {
    const bin = atob(b64);
    const len = bin.length;
    const out = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      out[i] = bin.charCodeAt(i) & 0xff;
    }
    return out;
  }

  function bytesToBase64(bytes) {
    const CHUNK = 0x8000;
    const parts = [];
    for (let i = 0; i < bytes.length; i += CHUNK) {
      const sub = bytes.subarray(i, Math.min(bytes.length, i + CHUNK));
      parts.push(String.fromCharCode.apply(null, sub));
    }
    return btoa(parts.join(''));
  }

  function readFourCC(bytes, off) {
    return String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
  }

  function writeFourCC(bytes, off, str) {
    bytes[off] = str.charCodeAt(0) & 0xff;
    bytes[off + 1] = str.charCodeAt(1) & 0xff;
    bytes[off + 2] = str.charCodeAt(2) & 0xff;
    bytes[off + 3] = str.charCodeAt(3) & 0xff;
  }

  function readU32LE(bytes, off) {
    return (
      bytes[off] |
      (bytes[off + 1] << 8) |
      (bytes[off + 2] << 16) |
      (bytes[off + 3] * 0x1000000)
    ) >>> 0;
  }

  function writeU32LE(bytes, off, val) {
    const v = val >>> 0;
    bytes[off] = v & 0xff;
    bytes[off + 1] = (v >>> 8) & 0xff;
    bytes[off + 2] = (v >>> 16) & 0xff;
    bytes[off + 3] = (v >>> 24) & 0xff;
  }

  function writeU24LE(bytes, off, val) {
    const v = val >>> 0;
    bytes[off] = v & 0xff;
    bytes[off + 1] = (v >>> 8) & 0xff;
    bytes[off + 2] = (v >>> 16) & 0xff;
  }

  function writeU16LE(bytes, off, val) {
    const v = val & 0xffff;
    bytes[off] = v & 0xff;
    bytes[off + 1] = (v >>> 8) & 0xff;
  }

  /**
   * Extracts the frame bitstream subchunks (optional ALPH + VP8/VP8L) from a single-frame RIFF WEBP.
   */
  function extractFramePayload(dataUrl) {
    const commaIdx = dataUrl.indexOf(',');
    const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
    const buf = base64ToBytes(b64);

    if (buf.length < 20 || readFourCC(buf, 0) !== 'RIFF' || readFourCC(buf, 8) !== 'WEBP') {
      throw new Error('Input frame is not a valid RIFF WEBP buffer');
    }

    const keptSlices = [];
    let totalLen = 0;
    let hasAlpha = false;
    let off = 12;

    while (off + 8 <= buf.length) {
      const fourcc = readFourCC(buf, off);
      const chunkSize = readU32LE(buf, off + 4);
      const paddedPayload = chunkSize + (chunkSize & 1);
      const nextOff = off + 8 + paddedPayload;

      if (fourcc === 'ALPH' || fourcc === 'VP8 ' || fourcc === 'VP8L') {
        if (fourcc === 'ALPH') {
          hasAlpha = true;
        } else if (fourcc === 'VP8L' && off + 13 <= buf.length) {
          // In VP8L header: byte 0 is signature 0x2f, bits 0..27 are width-1 & height-1, bit 28 (byte 4 bit 4) is alpha_is_used
          if ((buf[off + 12] & 0x10) !== 0) hasAlpha = true;
        }
        const sliceEnd = Math.min(buf.length, nextOff);
        const rawSlice = buf.subarray(off, sliceEnd);
        if (rawSlice.length < 8 + paddedPayload) {
          const padded = new Uint8Array(8 + paddedPayload);
          padded.set(rawSlice, 0);
          keptSlices.push(padded);
          totalLen += padded.length;
        } else {
          keptSlices.push(rawSlice);
          totalLen += rawSlice.length;
        }
      }
      off = nextOff;
    }

    if (totalLen === 0) {
      throw new Error('No VP8/VP8L bitstream found in WebP frame');
    }

    const combined = new Uint8Array(totalLen);
    let cursor = 0;
    for (let i = 0; i < keptSlices.length; i++) {
      combined.set(keptSlices[i], cursor);
      cursor += keptSlices[i].length;
    }

    return { subchunks: combined, hasAlpha: hasAlpha };
  }

  /**
   * Muxes multiple single-frame WebP data URLs into an infinite-loop Animated WebP data URL.
   */
  function encodeAnimatedWebPDataUrl(frameDataUrls, width, height, frameDelayMs) {
    if (!Array.isArray(frameDataUrls) || frameDataUrls.length === 0) {
      return '';
    }
    if (frameDataUrls.length === 1) {
      return frameDataUrls[0];
    }

    const wMinus1 = Math.max(0, Math.round(width) - 1);
    const hMinus1 = Math.max(0, Math.round(height) - 1);
    const duration = Math.max(16, Math.round(frameDelayMs || 75));

    const parsedFrames = [];
    let anyAlpha = false;
    let anmfTotalBytes = 0;

    for (let i = 0; i < frameDataUrls.length; i++) {
      const f = extractFramePayload(frameDataUrls[i]);
      if (f.hasAlpha) anyAlpha = true;
      parsedFrames.push(f);
      const anmfPayloadLen = 16 + f.subchunks.length;
      const anmfPaddedLen = anmfPayloadLen + (anmfPayloadLen & 1);
      anmfTotalBytes += 8 + anmfPaddedLen;
    }

    // Header layout:
    //   12 bytes : 'RIFF' + fileSize + 'WEBP'
    //   18 bytes : 'VP8X' (8-byte hdr + 10-byte payload)
    //   14 bytes : 'ANIM' (8-byte hdr + 6-byte payload)
    //   N chunks : 'ANMF' (8-byte hdr + 16-byte frame hdr + subchunks)
    const totalFileBytes = 12 + 18 + 14 + anmfTotalBytes;
    const out = new Uint8Array(totalFileBytes);
    let p = 0;

    // 1. RIFF WEBP Header
    writeFourCC(out, p, 'RIFF');
    writeU32LE(out, p + 4, totalFileBytes - 8);
    writeFourCC(out, p + 8, 'WEBP');
    p += 12;

    // 2. VP8X Extended Header
    // Flags byte: Animation = 0x02, Alpha = 0x10
    writeFourCC(out, p, 'VP8X');
    writeU32LE(out, p + 4, 10);
    out[p + 8] = 0x02 | (anyAlpha ? 0x10 : 0x00);
    out[p + 9] = 0;
    out[p + 10] = 0;
    out[p + 11] = 0;
    writeU24LE(out, p + 12, wMinus1);
    writeU24LE(out, p + 15, hMinus1);
    p += 18;

    // 3. ANIM Global Animation Chunk (BGRA background + loopCount = 0 infinite)
    writeFourCC(out, p, 'ANIM');
    writeU32LE(out, p + 4, 6);
    out[p + 8] = 0x18;  // Blue
    out[p + 9] = 0x12;  // Green
    out[p + 10] = 0x0d; // Red
    out[p + 11] = 0xff; // Alpha
    writeU16LE(out, p + 12, 0); // Infinite loop
    p += 14;

    // 4. ANMF Frame Chunks
    for (let i = 0; i < parsedFrames.length; i++) {
      const sub = parsedFrames[i].subchunks;
      const anmfChunkSize = 16 + sub.length;
      writeFourCC(out, p, 'ANMF');
      writeU32LE(out, p + 4, anmfChunkSize);
      writeU24LE(out, p + 8, 0);        // Frame X / 2 = 0
      writeU24LE(out, p + 11, 0);       // Frame Y / 2 = 0
      writeU24LE(out, p + 14, wMinus1); // Frame Width - 1
      writeU24LE(out, p + 17, hMinus1); // Frame Height - 1
      writeU24LE(out, p + 20, duration);// Duration in ms
      out[p + 23] = 0x02;               // Flags: Blending = 1 (overwrite, do not blend), Disposal = 0
      p += 24;

      out.set(sub, p);
      p += sub.length;
      if (anmfChunkSize & 1) {
        out[p++] = 0;
      }
    }

    return 'data:image/webp;base64,' + bytesToBase64(out);
  }

  /**
   * Quick binary header probe to detect whether a WebP buffer/URL is animated (VP8X + ANIM).
   */
  function isAnimatedWebPBytes(bytes) {
    if (!bytes || bytes.length < 30) return false;
    if (readFourCC(bytes, 0) !== 'RIFF' || readFourCC(bytes, 8) !== 'WEBP') return false;
    if (readFourCC(bytes, 12) !== 'VP8X') return false;
    return (bytes[20] & 0x02) !== 0;
  }

  global.FishWebpAnimMuxer = {
    encodeAnimatedWebPDataUrl: encodeAnimatedWebPDataUrl,
    isAnimatedWebPBytes: isAnimatedWebPBytes
  };
})(typeof window !== 'undefined' ? window : globalThis);
