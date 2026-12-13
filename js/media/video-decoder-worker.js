/**
 * FishTool Studio - WebCodecs Video Decoder Worker
 * High-performance background ISOBMFF (MP4/MOV) demuxer & continuous hardware video streamer.
 *
 * Key invariants for zero-freeze 60fps real-time playback:
 * 1. Persistent output pipeline: VideoDecoder.output NEVER drops frames between batches
 *    (only drops pre-seek reference frames when ptsSec < _dropBeforePts).
 * 2. Persistent continuous cursor (_cursorIdx): forward playback feeds small 30-frame batches
 *    into the already-warm hardware decoder with ZERO decoder.reset() and ZERO decoder.flush() stalls.
 * 3. Generation counter (_streamGen): stale async createImageBitmap callbacks from a cancelled
 *    random seek are cleanly closed and never pollute the new seek window.
 * 4. Immediate hardware VideoFrame.close() inside output callback prevents Chromium DPB deadlocks.
 * 5. Auto-Proxy (>1080p desktop / >720p mobile) for preview; full-res decode when isExport === true.
 */

'use strict';

const streams = new Map();

/**
 * Minimalist Fast MP4 / MOV (ISOBMFF) Box Parser
 */
class MP4Demuxer {
  constructor(arrayBuffer) {
    this.buffer = arrayBuffer;
    this.view = new DataView(arrayBuffer);
    this.movieTimescale = 1000;
    this.tracks = [];
    this.videoTrack = null;
    this._parse();
  }

  _parse() {
    let offset = 0;
    const len = this.buffer.byteLength;

    while (offset + 8 <= len) {
      const size = this.view.getUint32(offset);
      const type = this._readString(offset + 4, 4);
      const boxSize = size === 1 ? Number(this.view.getBigUint64(offset + 8)) : (size === 0 ? len - offset : size);
      const headerSize = size === 1 ? 16 : 8;

      if (type === 'moov') {
        this._parseMoov(offset + headerSize, offset + boxSize);
        break;
      }

      if (boxSize <= 0) break;
      offset += boxSize;
    }
  }

  _parseMoov(start, end) {
    let offset = start;
    while (offset + 8 <= end) {
      const size = this.view.getUint32(offset);
      const type = this._readString(offset + 4, 4);
      const boxSize = size === 1 ? Number(this.view.getBigUint64(offset + 8)) : size;
      const headerSize = size === 1 ? 16 : 8;

      if (type === 'mvhd') {
        const p = offset + headerSize;
        if (p + 16 <= offset + boxSize) {
          const ver = this.view.getUint8(p);
          const ts = ver === 1
            ? (p + 24 <= offset + boxSize ? this.view.getUint32(p + 20) : 1000)
            : this.view.getUint32(p + 12);
          if (ts > 0) this.movieTimescale = ts;
        }
      } else if (type === 'trak') {
        const track = this._parseTrak(offset + headerSize, offset + boxSize);
        if (track && track.isVideo) {
          this.videoTrack = track;
          this.tracks.push(track);
        }
      }

      if (boxSize <= 0) break;
      offset += boxSize;
    }
  }

  _parseTrak(start, end) {
    let offset = start;
    let isVideo = false;
    let mdiaStart = 0, mdiaEnd = 0;
    let rotation = 0;
    let tkhdWidth = 0, tkhdHeight = 0;
    let elstMediaTime = null;
    let elstEmptyLeadSec = 0;

    while (offset + 8 <= end) {
      const size = this.view.getUint32(offset);
      const type = this._readString(offset + 4, 4);
      const boxSize = size === 1 ? Number(this.view.getBigUint64(offset + 8)) : size;
      const headerSize = size === 1 ? 16 : 8;
      const boxEnd = Math.min(end, offset + boxSize);

      if (type === 'tkhd') {
        const p = offset + headerSize;
        if (p + 4 <= boxEnd) {
          const ver = this.view.getUint8(p);
          const matOffset = p + (ver === 1 ? 52 : 40);
          const dimOffset = p + (ver === 1 ? 88 : 76);
          if (matOffset + 36 <= boxEnd) {
            const a = this.view.getInt32(matOffset) / 65536;
            const b = this.view.getInt32(matOffset + 4) / 65536;
            const deg = ((Math.round((Math.atan2(b, a) * 180) / Math.PI) % 360) + 360) % 360;
            const snapped = (Math.round(deg / 90) * 90) % 360;
            rotation = (snapped === 90 || snapped === 180 || snapped === 270) ? snapped : 0;
          }
          if (dimOffset + 8 <= boxEnd) {
            tkhdWidth = Math.round(this.view.getUint32(dimOffset) / 65536);
            tkhdHeight = Math.round(this.view.getUint32(dimOffset + 4) / 65536);
          }
        }
      } else if (type === 'edts') {
        const edtsBoxes = this._findSubBoxes(offset + headerSize, boxEnd);
        const elst = edtsBoxes.find(b => b.type === 'elst');
        if (elst && elst.start + 8 <= elst.end) {
          const ver = this.view.getUint8(elst.start);
          const count = this.view.getUint32(elst.start + 4);
          let ep = elst.start + 8;
          for (let i = 0; i < count && i < 4; i++) {
            const entryBytes = ver === 1 ? 20 : 12;
            if (ep + entryBytes > elst.end) break;
            const segDur = ver === 1
              ? Number(this.view.getBigUint64(ep))
              : this.view.getUint32(ep);
            const medTime = ver === 1
              ? Number(this.view.getBigInt64(ep + 8))
              : this.view.getInt32(ep + 4);
            ep += entryBytes;
            if (medTime === -1) {
              if (this.movieTimescale > 0 && segDur > 0) {
                elstEmptyLeadSec += segDur / this.movieTimescale;
              }
            } else if (medTime >= 0) {
              elstMediaTime = medTime;
              break;
            }
          }
        }
      } else if (type === 'mdia') {
        mdiaStart = offset + headerSize;
        mdiaEnd = boxEnd;
      }

      if (boxSize <= 0) break;
      offset += boxSize;
    }

    if (!mdiaStart) return null;

    offset = mdiaStart;
    let timescale = 1000;
    let stblStart = 0, stblEnd = 0;

    while (offset + 8 <= mdiaEnd) {
      const size = this.view.getUint32(offset);
      const type = this._readString(offset + 4, 4);
      const boxSize = size === 1 ? Number(this.view.getBigUint64(offset + 8)) : size;
      const headerSize = size === 1 ? 16 : 8;

      if (type === 'mdhd') {
        const version = this.view.getUint8(offset + headerSize);
        timescale = version === 1
          ? this.view.getUint32(offset + headerSize + 20)
          : this.view.getUint32(offset + headerSize + 12);
      } else if (type === 'hdlr') {
        const handlerType = this._readString(offset + headerSize + 8, 4);
        if (handlerType === 'vide') isVideo = true;
      } else if (type === 'minf') {
        const minfBoxes = this._findSubBoxes(offset + headerSize, offset + boxSize);
        const stblBox = minfBoxes.find(b => b.type === 'stbl');
        if (stblBox) {
          stblStart = stblBox.start;
          stblEnd = stblBox.end;
        }
      }

      if (boxSize <= 0) break;
      offset += boxSize;
    }

    if (!isVideo || !stblStart) return null;

    return this._parseStbl(stblStart, stblEnd, timescale, {
      rotation,
      tkhdWidth,
      tkhdHeight,
      elstMediaTime,
      elstEmptyLeadSec
    });
  }

  _parseStbl(start, end, timescale, trakMeta = {}) {
    const boxes = this._findSubBoxes(start, end);
    let codec = null;
    let codedWidth = trakMeta.tkhdWidth > 0 ? trakMeta.tkhdWidth : 1920;
    let codedHeight = trakMeta.tkhdHeight > 0 ? trakMeta.tkhdHeight : 1080;
    let description = null;
    let sampleDurations = new Uint32Array(0);
    let compositionOffsets = new Int32Array(0);
    let hasCtts = false;
    let keyframeIndexes = null;
    let sampleSizes = new Uint32Array(0);
    const chunkOffsets = [];
    const sampleToChunk = [];

    for (const box of boxes) {
      const p = box.start;
      if (box.type === 'stsd') {
        const entryCount = this.view.getUint32(p + 4);
        if (entryCount > 0) {
          const entryStart = p + 8;
          const entrySize = this.view.getUint32(entryStart);
          const format = this._readString(entryStart + 4, 4);
          const parsedW = this.view.getUint16(entryStart + 32);
          const parsedH = this.view.getUint16(entryStart + 34);
          if (parsedW > 0) codedWidth = parsedW;
          if (parsedH > 0) codedHeight = parsedH;

          if (format === 'avc1' || format === 'avc3') {
            codec = 'avc1.4d401f';
          } else if (format === 'hvc1') {
            codec = 'hvc1.1.6.L93.B0';
          } else if (format === 'hev1') {
            codec = 'hev1.1.6.L93.B0';
          } else if (format === 'vp09') {
            codec = 'vp09.00.10.08';
          } else if (format === 'av01') {
            codec = 'av01.0.04M.08';
          } else {
            codec = null;
          }

          const subBoxStart = entryStart + 86;
          const subBoxEnd = Math.min(box.end, entryStart + entrySize);
          if (codec !== null && subBoxStart + 8 <= subBoxEnd) {
            const subBoxes = this._findSubBoxes(subBoxStart, subBoxEnd);
            const codecBox = subBoxes.find(b => b.type === 'avcC' || b.type === 'hvcC' || b.type === 'vpcC' || b.type === 'av1C');
            if (codecBox) {
              description = new Uint8Array(this.buffer.slice(codecBox.start, codecBox.end));
              if (codecBox.type === 'avcC' && (codecBox.end - codecBox.start) >= 4) {
                const profile = this.view.getUint8(codecBox.start + 1).toString(16).padStart(2, '0');
                const compat = this.view.getUint8(codecBox.start + 2).toString(16).padStart(2, '0');
                const level = this.view.getUint8(codecBox.start + 3).toString(16).padStart(2, '0');
                codec = `avc1.${profile}${compat}${level}`;
              } else if (codecBox.type === 'hvcC') {
                codec = format === 'hev1' ? 'hev1.1.6.L93.B0' : 'hvc1.1.6.L93.B0';
              } else if (codecBox.type === 'vpcC') {
                codec = 'vp09.00.10.08';
              } else if (codecBox.type === 'av1C') {
                codec = 'av01.0.04M.08';
              }
            }
          }
        }
      } else if (box.type === 'stts') {
        const count = this.view.getUint32(p + 4);
        let ptr = p + 8;
        let totalSamples = 0;
        for (let i = 0; i < count && ptr + 8 <= box.end; i++) {
          totalSamples += this.view.getUint32(ptr);
          ptr += 8;
        }
        sampleDurations = new Uint32Array(Math.min(totalSamples, 10000000));
        ptr = p + 8;
        let outIdx = 0;
        for (let i = 0; i < count && ptr + 8 <= box.end && outIdx < sampleDurations.length; i++) {
          const sCount = this.view.getUint32(ptr);
          const sDelta = this.view.getUint32(ptr + 4);
          ptr += 8;
          const endIdx = Math.min(sampleDurations.length, outIdx + sCount);
          sampleDurations.fill(sDelta, outIdx, endIdx);
          outIdx = endIdx;
        }
      } else if (box.type === 'ctts') {
        hasCtts = true;
        const version = this.view.getUint8(p);
        const count = this.view.getUint32(p + 4);
        let ptr = p + 8;
        let totalSamples = 0;
        for (let i = 0; i < count && ptr + 8 <= box.end; i++) {
          totalSamples += this.view.getUint32(ptr);
          ptr += 8;
        }
        compositionOffsets = new Int32Array(Math.min(totalSamples, 10000000));
        ptr = p + 8;
        let outIdx = 0;
        for (let i = 0; i < count && ptr + 8 <= box.end && outIdx < compositionOffsets.length; i++) {
          const sCount = this.view.getUint32(ptr);
          const sOffset = version === 1 ? this.view.getInt32(ptr + 4) : this.view.getUint32(ptr + 4);
          ptr += 8;
          const endIdx = Math.min(compositionOffsets.length, outIdx + sCount);
          compositionOffsets.fill(sOffset, outIdx, endIdx);
          outIdx = endIdx;
        }
      } else if (box.type === 'stss') {
        const count = this.view.getUint32(p + 4);
        keyframeIndexes = new Set();
        let ptr = p + 8;
        for (let i = 0; i < count && ptr + 4 <= box.end; i++) {
          keyframeIndexes.add(this.view.getUint32(ptr) - 1);
          ptr += 4;
        }
      } else if (box.type === 'stsz') {
        const uniformSize = this.view.getUint32(p + 4);
        const count = Math.min(this.view.getUint32(p + 8), 10000000);
        sampleSizes = new Uint32Array(count);
        if (uniformSize) {
          sampleSizes.fill(uniformSize);
        } else {
          let ptr = p + 12;
          for (let i = 0; i < count; i++) {
            sampleSizes[i] = ptr + 4 <= box.end ? this.view.getUint32(ptr) : 0;
            ptr += 4;
          }
        }
      } else if (box.type === 'stsc') {
        const count = this.view.getUint32(p + 4);
        let ptr = p + 8;
        for (let i = 0; i < count && ptr + 12 <= box.end; i++) {
          sampleToChunk.push({
            firstChunk: this.view.getUint32(ptr),
            samplesPerChunk: this.view.getUint32(ptr + 4),
            sampleDescIdx: this.view.getUint32(ptr + 8)
          });
          ptr += 12;
        }
      } else if (box.type === 'stco') {
        const count = this.view.getUint32(p + 4);
        let ptr = p + 8;
        for (let i = 0; i < count && ptr + 4 <= box.end; i++) {
          chunkOffsets.push(this.view.getUint32(ptr));
          ptr += 4;
        }
      } else if (box.type === 'co64') {
        const count = this.view.getUint32(p + 4);
        let ptr = p + 8;
        for (let i = 0; i < count && ptr + 8 <= box.end; i++) {
          chunkOffsets.push(Number(this.view.getBigUint64(ptr)));
          ptr += 8;
        }
      }
    }

    if (!codec) return null;

    const samples = [];
    let curDts = 0;
    let minCts = Infinity;
    const rawCtsList = new Float64Array(sampleSizes.length);

    for (let i = 0; i < sampleSizes.length; i++) {
      const dur = sampleDurations[i] !== undefined ? sampleDurations[i] : (sampleDurations[0] || 1);
      const ctsOffset = hasCtts && compositionOffsets[i] !== undefined ? compositionOffsets[i] : 0;
      const cts = curDts + ctsOffset;
      rawCtsList[i] = cts;
      if (cts < minCts) minCts = cts;
      curDts += dur;
    }
    if (!isFinite(minCts)) minCts = 0;
    const baseCts = (
      trakMeta.elstMediaTime !== null &&
      trakMeta.elstMediaTime !== undefined &&
      trakMeta.elstMediaTime >= minCts &&
      trakMeta.elstMediaTime < curDts
    ) ? trakMeta.elstMediaTime : minCts;
    const leadSec = (trakMeta.elstEmptyLeadSec && trakMeta.elstEmptyLeadSec > 0) ? trakMeta.elstEmptyLeadSec : 0;

    let chunkIdx = 0;
    let sampleInChunk = 0;
    let curChunkOffset = chunkOffsets[0] || 0;
    let stscIdx = 0;
    curDts = 0;

    for (let i = 0; i < sampleSizes.length; i++) {
      const isKey = keyframeIndexes ? keyframeIndexes.has(i) : (i === 0);
      const size = sampleSizes[i];
      const dur = sampleDurations[i] !== undefined ? sampleDurations[i] : (sampleDurations[0] || 1);
      const ptsSec = Math.max(0, ((rawCtsList[i] - baseCts) / timescale) + leadSec);
      const dtsSec = curDts / timescale;

      while (stscIdx + 1 < sampleToChunk.length && (chunkIdx + 1) >= sampleToChunk[stscIdx + 1].firstChunk) {
        stscIdx++;
      }
      const samplesPerChunk = sampleToChunk[stscIdx] ? sampleToChunk[stscIdx].samplesPerChunk : 1;

      samples.push({
        index: i,
        offset: curChunkOffset,
        size: size,
        pts: ptsSec,
        dts: dtsSec,
        duration: dur / timescale,
        isKey: isKey
      });

      curChunkOffset += size;
      sampleInChunk++;
      if (sampleInChunk >= samplesPerChunk) {
        chunkIdx++;
        sampleInChunk = 0;
        curChunkOffset = chunkOffsets[chunkIdx] || 0;
      }
      curDts += dur;
    }

    const totalDurationSec = timescale > 0 ? (curDts / timescale) : 0;
    const avgFrameDur = samples.length > 0 && totalDurationSec > 0 ? (totalDurationSec / samples.length) : (1 / 30);
    const fps = avgFrameDur > 0 ? Math.max(1, Math.min(240, Math.round((1 / avgFrameDur) * 100) / 100)) : 30;

    const gops = [];
    let currentGop = null;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      if (!currentGop || s.isKey) {
        currentGop = {
          index: gops.length,
          keyIdx: i,
          endIdx: i,
          startPts: s.pts,
          endPts: s.pts + s.duration
        };
        gops.push(currentGop);
      } else {
        currentGop.endIdx = i;
        if (s.pts < currentGop.startPts) currentGop.startPts = s.pts;
        const sEnd = s.pts + s.duration;
        if (sEnd > currentGop.endPts) currentGop.endPts = sEnd;
      }
    }

    const rotation = trakMeta.rotation || 0;
    const swapAxes = (rotation === 90 || rotation === 270);
    const displayWidth = swapAxes ? codedHeight : codedWidth;
    const displayHeight = swapAxes ? codedWidth : codedHeight;

    return {
      isVideo: true,
      codec: codec,
      codedWidth: codedWidth,
      codedHeight: codedHeight,
      width: displayWidth,
      height: displayHeight,
      rotation: rotation,
      description: description,
      timescale: timescale,
      duration: totalDurationSec + leadSec,
      fps: fps,
      avgFrameDur: avgFrameDur,
      samples: samples,
      gops: gops
    };
  }

  _findSubBoxes(start, end) {
    const boxes = [];
    let offset = start;
    while (offset + 8 <= end) {
      const size = this.view.getUint32(offset);
      const type = this._readString(offset + 4, 4);
      const boxSize = size === 1 ? Number(this.view.getBigUint64(offset + 8)) : size;
      const headerSize = size === 1 ? 16 : 8;

      if (boxSize <= 0) break;
      boxes.push({ type, start: offset + headerSize, end: offset + boxSize });
      offset += boxSize;
    }
    return boxes;
  }

  _readString(offset, length) {
    let str = '';
    for (let i = 0; i < length; i++) {
      str += String.fromCharCode(this.view.getUint8(offset + i));
    }
    return str;
  }
}

function _isFatalDecoderError(err) {
  if (!err) return false;
  const name = err.name || '';
  const msg = String(err);
  return (
    name === 'NotSupportedError' ||
    name === 'EncodingError' ||
    name === 'DataError' ||
    msg.includes('NotSupportedError') ||
    msg.includes('EncodingError') ||
    msg.includes('DataError')
  );
}

function _computeProxyDims(srcW, srcH, maxW, maxH) {
  if (!srcW || !srcH || !maxW || !maxH) return null;
  if (srcW <= maxW && srcH <= maxH) return null;
  const scale = Math.min(maxW / srcW, maxH / srcH);
  const w = Math.max(2, Math.round((srcW * scale) / 2) * 2);
  const h = Math.max(2, Math.round((srcH * scale) / 2) * 2);
  return { width: w, height: h };
}

/**
 * Locate and read ONLY the MP4 `moov` box from a Blob/File using 16-byte header slices.
 * Keeps worker RAM < 1-2 MB even for 500 MB+ 4K videos (never holds the full `mdat` payload in RAM).
 */
async function extractMoovFromBlob(blob) {
  if (!blob || typeof blob.slice !== 'function' || typeof blob.size !== 'number' || blob.size < 16) {
    return null;
  }
  // Small files (<= 4 MB) are faster to read in a single pass
  if (blob.size <= 4 * 1024 * 1024) {
    return { buffer: await blob.arrayBuffer(), isFullBuffer: true };
  }
  let offset = 0;
  const totalSize = blob.size;
  let guard = 0;
  while (offset + 8 <= totalSize && guard < 256) {
    guard++;
    const hdrEnd = Math.min(totalSize, offset + 16);
    const hdrBuf = await blob.slice(offset, hdrEnd).arrayBuffer();
    if (hdrBuf.byteLength < 8) break;
    const view = new DataView(hdrBuf);
    const size = view.getUint32(0);
    const type = String.fromCharCode(
      view.getUint8(4), view.getUint8(5), view.getUint8(6), view.getUint8(7)
    );
    let boxSize;
    if (size === 1) {
      if (hdrBuf.byteLength < 16) break;
      boxSize = Number(view.getBigUint64(8));
    } else if (size === 0) {
      boxSize = totalSize - offset;
    } else {
      boxSize = size;
    }
    if (!isFinite(boxSize) || boxSize < 8) break;
    if (type === 'moov') {
      const moovEnd = Math.min(totalSize, offset + boxSize);
      const moovBuf = await blob.slice(offset, moovEnd).arrayBuffer();
      return { buffer: moovBuf, isFullBuffer: false };
    }
    offset += boxSize;
  }
  return null;
}

/**
 * Worker Video Stream Controller (Persistent Output Pipeline + Continuous Cursor)
 */
class VideoStream {
  constructor(mediaId, sourceBufferOrOpts) {
    this.mediaId = mediaId;
    if (sourceBufferOrOpts instanceof ArrayBuffer) {
      this.buffer = sourceBufferOrOpts;
      this.blob = null;
      this.demuxer = new MP4Demuxer(sourceBufferOrOpts);
    } else {
      this.buffer = sourceBufferOrOpts.buffer || null;
      this.blob = sourceBufferOrOpts.blob || null;
      this.demuxer = new MP4Demuxer(sourceBufferOrOpts.moovBuffer || sourceBufferOrOpts.buffer);
    }
    this.track = this.demuxer.videoTrack;
    this.decoder = null;
    this.config = null;
    this._destroyed = false;
    this._unsupported = false;

    // Persistent continuous streaming state (never drops frames between batches!)
    this._cursorIdx = -1;
    this._streamGen = 0;
    this._proxyDims = null;
    this._proxyKey = 'full';
    this._dropBeforePts = -1;
    this._outQueue = [];
    this._outFlushTimer = null;
    this._pendingBitmaps = 0;

    // Dedicated random-access decoder for seek() (export + AI background removal).
    // Fully independent from the playback streaming decoder, so sequential extraction never
    // resets / pollutes the playback pipeline, and sequential access is O(n) (no per-frame GOP re-decode).
    this._seekDecoder = null;
    this._seekConfig = null;
    this._seekCursorIdx = -1;
    this._seekGen = 0;
    this._seekProxyDims = null;
    this._seekProxyKey = 'full';
    this._seekStash = new Map();
    this._seekPending = new Set();
    this._rotCanvas = null;
    this._rotCtx = null;

    // Serialized command chain
    this._jobChain = Promise.resolve();
  }

  _frameToBitmap(videoFrame, targetDims) {
    const rot = (this.track && this.track.rotation) ? this.track.rotation : 0;
    if (rot !== 0 && typeof OffscreenCanvas !== 'undefined') {
      try {
        const outW = Math.max(2, (targetDims && targetDims.width) ? targetDims.width : this.track.width);
        const outH = Math.max(2, (targetDims && targetDims.height) ? targetDims.height : this.track.height);
        if (!this._rotCanvas) {
          this._rotCanvas = new OffscreenCanvas(outW, outH);
          this._rotCtx = this._rotCanvas.getContext('2d', { alpha: false });
        } else if (this._rotCanvas.width !== outW || this._rotCanvas.height !== outH) {
          this._rotCanvas.width = outW;
          this._rotCanvas.height = outH;
        }
        const ctx = this._rotCtx;
        if (ctx) {
          ctx.save();
          if (rot === 90) {
            ctx.translate(outW, 0);
            ctx.rotate(Math.PI * 0.5);
            ctx.drawImage(videoFrame, 0, 0, outH, outW);
          } else if (rot === 180) {
            ctx.translate(outW, outH);
            ctx.rotate(Math.PI);
            ctx.drawImage(videoFrame, 0, 0, outW, outH);
          } else if (rot === 270) {
            ctx.translate(0, outH);
            ctx.rotate(Math.PI * 1.5);
            ctx.drawImage(videoFrame, 0, 0, outH, outW);
          } else {
            ctx.drawImage(videoFrame, 0, 0, outW, outH);
          }
          ctx.restore();
          const bmp = this._rotCanvas.transferToImageBitmap();
          return Promise.resolve(bmp);
        }
      } catch (_) {}
    }
    const resizeOpts = targetDims
      ? { resizeWidth: targetDims.width, resizeHeight: targetDims.height, resizeQuality: 'low' }
      : undefined;
    return resizeOpts ? createImageBitmap(videoFrame, resizeOpts) : createImageBitmap(videoFrame);
  }

  async verifyAndInit() {
    if (typeof VideoDecoder === 'undefined' || !this.track || !this.track.samples || this.track.samples.length === 0) {
      this._unsupported = true;
      return false;
    }

    const cw = this.track.codedWidth || this.track.width;
    const ch = this.track.codedHeight || this.track.height;
    const baseDesc = this.track.description ? { description: this.track.description } : {};
    const candidates = [
      Object.assign({ codec: this.track.codec, codedWidth: cw, codedHeight: ch, optimizeForLatency: true }, baseDesc),
      Object.assign({ codec: this.track.codec, codedWidth: cw, codedHeight: ch }, baseDesc),
      Object.assign({ codec: this.track.codec }, baseDesc),
      Object.assign({ codec: this.track.codec, codedWidth: cw, codedHeight: ch, hardwareAcceleration: 'prefer-software' }, baseDesc)
    ];

    let chosen = null;
    if (typeof VideoDecoder.isConfigSupported === 'function') {
      for (let i = 0; i < candidates.length; i++) {
        try {
          const res = await VideoDecoder.isConfigSupported(candidates[i]);
          if (res && res.supported) {
            chosen = candidates[i];
            break;
          }
        } catch (_) {}
      }
      if (!chosen) {
        this._unsupported = true;
        return false;
      }
    } else {
      chosen = candidates[0];
    }

    this.config = chosen;
    this._initDecoder();
    return !!this.decoder && this.decoder.state === 'configured' && !this._unsupported;
  }

  _handleFatalUnsupported(err) {
    if (this._unsupported) return;
    this._unsupported = true;
    this._cursorIdx = -1;
    this._seekCursorIdx = -1;
    try { if (this.decoder && this.decoder.state !== 'closed') this.decoder.close(); } catch (_) {}
    try { if (this._seekDecoder && this._seekDecoder.state !== 'closed') this._seekDecoder.close(); } catch (_) {}
    this.decoder = null;
    this._seekDecoder = null;
    self.postMessage({ type: 'decoder_fatal', mediaId: this.mediaId, error: String(err) });
  }

  _initDecoder() {
    if (this._unsupported || typeof VideoDecoder === 'undefined' || !this.track) {
      return;
    }

    if (!this.config) {
      this.config = {
        codec: this.track.codec,
        codedWidth: this.track.codedWidth || this.track.width,
        codedHeight: this.track.codedHeight || this.track.height,
        optimizeForLatency: true
      };
      if (this.track.description) {
        this.config.description = this.track.description;
      }
    }

    this.decoder = new VideoDecoder({
      output: (videoFrame) => this._onVideoFrame(videoFrame),
      error: (err) => {
        console.warn(`[WebCodecs] Decoder error on media ${this.mediaId}:`, err);
        this._cursorIdx = -1;
        if (_isFatalDecoderError(err)) {
          this._handleFatalUnsupported(err);
        }
      }
    });

    try {
      this.decoder.configure(this.config);
    } catch (err) {
      if (_isFatalDecoderError(err)) {
        this._handleFatalUnsupported(err);
        return;
      }
      delete this.config.description;
      try { this.decoder.configure(this.config); } catch (e2) {
        this._handleFatalUnsupported(e2);
      }
    }
    this._cursorIdx = -1;
  }

  _resetDecoder() {
    if (this._unsupported) return false;
    this._streamGen++;
    this._clearOutQueue();
    if (!this.decoder || this.decoder.state === 'closed') {
      this._initDecoder();
      return !!this.decoder && !this._unsupported;
    }
    try {
      if (this.decoder.state === 'configured') {
        this.decoder.reset();
      }
      this.decoder.configure(this.config);
    } catch (_) {
      try { this.decoder.close(); } catch (__) {}
      this.decoder = null;
      this._initDecoder();
    }
    this._cursorIdx = -1;
    return !!this.decoder && this.decoder.state === 'configured' && !this._unsupported;
  }

  _clearOutQueue() {
    if (this._outFlushTimer) {
      clearTimeout(this._outFlushTimer);
      this._outFlushTimer = null;
    }
    for (let i = 0; i < this._outQueue.length; i++) {
      try { this._outQueue[i].bitmap.close(); } catch (_) {}
    }
    this._outQueue.length = 0;
  }

  _flushOutQueue(done, requestId) {
    if (this._outFlushTimer) {
      clearTimeout(this._outFlushTimer);
      this._outFlushTimer = null;
    }
    const batch = this._outQueue.splice(0, this._outQueue.length);
    if (batch.length === 0 && !done) return;

    const transferList = [];
    for (let i = 0; i < batch.length; i++) {
      if (batch[i] && batch[i].bitmap) transferList.push(batch[i].bitmap);
    }

    const samples = this.track ? this.track.samples : null;
    const cursorPts = (this._cursorIdx >= 0 && samples && samples[this._cursorIdx])
      ? samples[this._cursorIdx].pts
      : -1;

    self.postMessage({
      type: 'frames_batch',
      id: requestId || 0,
      mediaId: this.mediaId,
      isProxy: !!this._proxyDims,
      done: !!done,
      cursorPts: cursorPts,
      frames: batch
    }, transferList);
  }

  _scheduleOutFlush() {
    if (this._outFlushTimer || this._destroyed) return;
    this._outFlushTimer = setTimeout(() => {
      this._outFlushTimer = null;
      if (!this._destroyed && this._outQueue.length > 0) {
        this._flushOutQueue(false, 0);
      }
    }, 4);
  }

  _onVideoFrame(videoFrame) {
    if (this._destroyed) {
      try { videoFrame.close(); } catch (_) {}
      return;
    }

    const ptsSec = (videoFrame.timestamp || 0) / 1000000;

    // Persistent continuous stream output (NEVER drops frames between batches!)
    if (this._dropBeforePts >= 0 && ptsSec < this._dropBeforePts) {
      try { videoFrame.close(); } catch (_) {}
      return;
    }

    const gen = this._streamGen;
    this._pendingBitmaps++;
    this._frameToBitmap(videoFrame, this._proxyDims)
      .then((bitmap) => {
        if (this._destroyed || gen !== this._streamGen) {
          try { bitmap.close(); } catch (_) {}
          return;
        }
        this._outQueue.push({ pts: ptsSec, bitmap: bitmap });
        if (this._outQueue.length >= 4) {
          this._flushOutQueue(false, 0);
        } else {
          this._scheduleOutFlush();
        }
      })
      .catch(() => {})
      .finally(() => {
        this._pendingBitmaps = Math.max(0, this._pendingBitmaps - 1);
        try { videoFrame.close(); } catch (_) {}
      });
  }

  findGopIndex(targetSec) {
    const gops = this.track ? this.track.gops : null;
    if (!gops || gops.length === 0) return -1;
    if (targetSec <= gops[0].startPts) return 0;
    const last = gops.length - 1;
    if (targetSec >= gops[last].startPts) return last;

    let lo = 0;
    let hi = last;
    let best = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (gops[mid].startPts <= targetSec) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return best;
  }

  _findSampleIndexNear(targetSec) {
    const samples = this.track.samples;
    if (!samples.length) return 0;
    const gopIdx = this.findGopIndex(targetSec);
    const gop = this.track.gops[Math.max(0, gopIdx)];
    let bestIdx = gop.keyIdx;
    let bestDiff = Math.abs(samples[gop.keyIdx].pts - targetSec);
    for (let i = gop.keyIdx; i <= gop.endIdx; i++) {
      const diff = Math.abs(samples[i].pts - targetSec);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  /**
   * Read compressed sample bytes for [startIdx..endIdx] via either zero-copy ArrayBuffer view
   * or a single coalesced Blob.slice() byte-range read (avoids keeping the entire MP4 in RAM).
   */
  async _readSampleBytes(startIdx, endIdx) {
    const samples = this.track.samples;
    const count = endIdx - startIdx + 1;
    if (count <= 0) return [];
    if (this.buffer) {
      const out = new Array(count);
      for (let i = 0; i < count; i++) {
        const s = samples[startIdx + i];
        out[i] = new Uint8Array(this.buffer, s.offset, s.size);
      }
      return out;
    }
    if (!this.blob) return null;

    let minOff = Infinity;
    let maxEnd = 0;
    for (let i = startIdx; i <= endIdx; i++) {
      const s = samples[i];
      if (s.offset < minOff) minOff = s.offset;
      const end = s.offset + s.size;
      if (end > maxEnd) maxEnd = end;
    }

    const spanBytes = maxEnd - minOff;
    if (spanBytes > 0 && spanBytes <= 24 * 1024 * 1024) {
      const spanBuf = await this.blob.slice(minOff, maxEnd).arrayBuffer();
      const out = new Array(count);
      for (let i = 0; i < count; i++) {
        const s = samples[startIdx + i];
        out[i] = new Uint8Array(spanBuf, s.offset - minOff, s.size);
      }
      return out;
    }

    // Non-contiguous or unusually large span: read per-sample slices
    const out = new Array(count);
    for (let i = 0; i < count; i++) {
      const s = samples[startIdx + i];
      const ab = await this.blob.slice(s.offset, s.offset + s.size).arrayBuffer();
      out[i] = new Uint8Array(ab);
    }
    return out;
  }

  /**
   * Sleep idle hardware decoder to free VideoToolbox/VRAM sessions while keeping
   * lightweight demuxed track metadata & Blob reference for instant wake-up.
   */
  sleep() {
    this._streamGen++;
    this._seekGen++;
    this._cursorIdx = -1;
    this._seekCursorIdx = -1;
    this._clearOutQueue();
    this._clearSeekStash();
    if (this.decoder) {
      try { if (this.decoder.state !== 'closed') this.decoder.close(); } catch (_) {}
      this.decoder = null;
    }
    if (this._seekDecoder) {
      try { if (this._seekDecoder.state !== 'closed') this._seekDecoder.close(); } catch (_) {}
      this._seekDecoder = null;
    }
  }

  /**
   * Continuous progressive stream decode.
   * When `continue` is possible (decoder already warm and ahead/near target), feeds the next
   * `count` chunks directly with ZERO reset and ZERO flush stall!
   */
  streamAhead(requestId, options = {}) {
    const run = async () => {
      if (this._destroyed || !this.track || !this.track.samples.length) {
        self.postMessage({ type: 'frames_batch', id: requestId, mediaId: this.mediaId, isProxy: false, done: true, cursorPts: 0, frames: [] });
        return;
      }

      const samples = this.track.samples;
      const targetSec = Math.max(0, Number(options.targetSec) || 0);
      const count = Math.max(12, Math.min(64, Number(options.count) || 30));
      const isExport = !!options.isExport;
      const maxW = options.maxW || 1920;
      const maxH = options.maxH || 1080;
      const proxyDims = isExport ? null : _computeProxyDims(this.track.width, this.track.height, maxW, maxH);
      const proxyKey = proxyDims ? `${proxyDims.width}x${proxyDims.height}` : 'full';

      const targetIdx = this._findSampleIndexNear(targetSec);
      const gopIdx = this.findGopIndex(targetSec);
      const gop = this.track.gops[Math.max(0, gopIdx)];

      // Continue warm decoder whenever:
      // - Decoder is configured and proxy dimensions match
      // - Either caller explicitly asked to continue forward, OR targetIdx is within [-24 .. +120]
      //   of the current warm cursor AND doesn't skip past a newer keyframe.
      const canContinue = (
        this.decoder &&
        this.decoder.state === 'configured' &&
        this._cursorIdx >= 0 &&
        this._proxyKey === proxyKey &&
        (
          options.mode === 'continue' ||
          (targetIdx >= this._cursorIdx - 24 && targetIdx <= this._cursorIdx + 120 && !(gop.keyIdx > this._cursorIdx + 16))
        )
      );

      let feedStartIdx;
      let feedEndIdx;
      let needFlush = false;

      if (canContinue) {
        this._dropBeforePts = -1;
        feedStartIdx = this._cursorIdx + 1;
        feedEndIdx = Math.min(samples.length - 1, Math.max(targetIdx + count, feedStartIdx + count - 1));
        needFlush = (feedEndIdx >= samples.length - 1);
      } else {
        if (!this._resetDecoder()) {
          self.postMessage({ type: 'frames_batch', id: requestId, mediaId: this.mediaId, isProxy: !!proxyDims, done: true, cursorPts: 0, frames: [] });
          return;
        }
        this._proxyDims = proxyDims;
        this._proxyKey = proxyKey;
        feedStartIdx = gop.keyIdx;
        feedEndIdx = Math.min(samples.length - 1, targetIdx + count);
        // Drop pre-seek reference frames in hardware (0.02ms) if keyframe is far before target
        this._dropBeforePts = (targetIdx - gop.keyIdx > 12) ? Math.max(0, targetSec - 0.12) : -1;
        needFlush = (feedEndIdx >= samples.length - 1);
      }

      if (feedStartIdx > feedEndIdx) {
        this._flushOutQueue(true, requestId);
        return;
      }

      try {
        const sampleBytes = await this._readSampleBytes(feedStartIdx, feedEndIdx);
        if (!sampleBytes || this._destroyed || this._unsupported) {
          this._flushOutQueue(true, requestId);
          return;
        }
        const genAtStart = this._streamGen;
        for (let i = feedStartIdx; i <= feedEndIdx; i++) {
          if (this._destroyed || this._unsupported || genAtStart !== this._streamGen || !this.decoder || this.decoder.state !== 'configured') break;
          // Backpressure for Android MediaCodec / small hardware DPB surface pools:
          // never flood decode() while 4+ frames are queued or 3+ VideoFrames are awaiting bitmap conversion.
          let bpSpins = 0;
          while (
            !this._destroyed &&
            !this._unsupported &&
            genAtStart === this._streamGen &&
            this.decoder &&
            this.decoder.state === 'configured' &&
            (this.decoder.decodeQueueSize >= 4 || this._pendingBitmaps >= 3) &&
            bpSpins < 120
          ) {
            await new Promise(r => setTimeout(r, 3));
            bpSpins++;
          }
          if (this._destroyed || this._unsupported || genAtStart !== this._streamGen || !this.decoder || this.decoder.state !== 'configured') break;
          const s = samples[i];
          const chunkData = sampleBytes[i - feedStartIdx];
          const chunk = new EncodedVideoChunk({
            type: s.isKey ? 'key' : 'delta',
            timestamp: Math.round(s.pts * 1000000),
            duration: Math.round(s.duration * 1000000),
            data: chunkData
          });
          this.decoder.decode(chunk);
          this._cursorIdx = i;
        }

        if (needFlush) {
          await this.decoder.flush();
          this._cursorIdx = -1;
        } else {
          // Yield briefly so hardware decoder + pending createImageBitmap conversions drain
          // without forcing a flush stall (prevents empty batches & Android MediaCodec freezes)
          let spins = 0;
          while (
            !this._destroyed &&
            genAtStart === this._streamGen &&
            this.decoder &&
            this.decoder.state === 'configured' &&
            (this.decoder.decodeQueueSize > 2 || this._pendingBitmaps > 0) &&
            spins < 80
          ) {
            await new Promise(r => setTimeout(r, 3));
            spins++;
          }
        }
      } catch (_) {
        this._cursorIdx = -1;
      }

      // Send any queued frames + done signal with updated cursorPts
      this._flushOutQueue(true, requestId);
    };

    this._jobChain = this._jobChain.then(run, run);
    return this._jobChain;
  }

  _initSeekDecoder() {
    if (this._unsupported || typeof VideoDecoder === 'undefined' || !this.track) return false;

    const cfg = this.config ? Object.assign({}, this.config) : Object.assign(
      {
        codec: this.track.codec,
        codedWidth: this.track.codedWidth || this.track.width,
        codedHeight: this.track.codedHeight || this.track.height,
        optimizeForLatency: true
      },
      this.track.description ? { description: this.track.description } : {}
    );
    this._seekConfig = cfg;

    this._seekDecoder = new VideoDecoder({
      output: (videoFrame) => this._onSeekFrame(videoFrame),
      error: (err) => {
        this._seekCursorIdx = -1;
        if (_isFatalDecoderError(err)) {
          this._handleFatalUnsupported(err);
        }
      }
    });

    try {
      this._seekDecoder.configure(cfg);
    } catch (err) {
      if (_isFatalDecoderError(err)) {
        this._handleFatalUnsupported(err);
        return false;
      }
      delete cfg.description;
      try { this._seekDecoder.configure(cfg); } catch (e2) {
        this._handleFatalUnsupported(e2);
        return false;
      }
    }
    this._seekCursorIdx = -1;
    return this._seekDecoder.state === 'configured' && !this._unsupported;
  }

  _clearSeekStash() {
    for (const bmp of this._seekStash.values()) {
      try { bmp.close(); } catch (_) {}
    }
    this._seekStash.clear();
  }

  _resetSeekDecoder() {
    if (this._unsupported) return false;
    this._seekGen++;
    this._clearSeekStash();
    if (!this._seekDecoder || this._seekDecoder.state === 'closed') {
      return this._initSeekDecoder();
    }
    try {
      if (this._seekDecoder.state === 'configured') this._seekDecoder.reset();
      this._seekDecoder.configure(this._seekConfig);
    } catch (_) {
      try { this._seekDecoder.close(); } catch (__) {}
      this._seekDecoder = null;
      return this._initSeekDecoder();
    }
    this._seekCursorIdx = -1;
    return this._seekDecoder.state === 'configured' && !this._unsupported;
  }

  _onSeekFrame(videoFrame) {
    if (this._destroyed) {
      try { videoFrame.close(); } catch (_) {}
      return;
    }
    const key = videoFrame.timestamp;
    const gen = this._seekGen;
    const dims = this._seekProxyDims;

    const p = this._frameToBitmap(videoFrame, dims)
      .then((bmp) => {
        if (this._destroyed || gen !== this._seekGen) {
          try { bmp.close(); } catch (_) {}
          return;
        }
        const prev = this._seekStash.get(key);
        if (prev) { try { prev.close(); } catch (_) {} }
        this._seekStash.set(key, bmp);
        // Bounded stash: evict oldest decoded-ahead frames (never grows unbounded)
        while (this._seekStash.size > 32) {
          const oldestKey = this._seekStash.keys().next().value;
          const old = this._seekStash.get(oldestKey);
          this._seekStash.delete(oldestKey);
          if (old) { try { old.close(); } catch (_) {} }
        }
      })
      .catch(() => {})
      .finally(() => {
        try { videoFrame.close(); } catch (_) {}
        this._seekPending.delete(p);
      });
    this._seekPending.add(p);
  }

  async _feedSeekSample(i, preloadedBytes = null) {
    const s = this.track.samples[i];
    let data = preloadedBytes;
    if (!data) {
      if (this.buffer) {
        data = new Uint8Array(this.buffer, s.offset, s.size);
      } else if (this.blob) {
        const ab = await this.blob.slice(s.offset, s.offset + s.size).arrayBuffer();
        data = new Uint8Array(ab);
      } else {
        return;
      }
    }
    if (this._destroyed || this._unsupported || !this._seekDecoder || this._seekDecoder.state !== 'configured') return;
    this._seekDecoder.decode(new EncodedVideoChunk({
      type: s.isKey ? 'key' : 'delta',
      timestamp: Math.round(s.pts * 1000000),
      duration: Math.round(s.duration * 1000000),
      data: data
    }));
    this._seekCursorIdx = i;
  }

  /**
   * Random-access exact frame (used by export and AI background removal).
   * Runs on a dedicated decoder with a warm cursor: sequential requests (t, t+1, t+2 ...) only
   * decode ONE new chunk each (O(n) overall) instead of re-decoding the whole GOP per frame.
   * Never touches the playback streaming decoder.
   */
  seek(targetSec, options = {}) {
    const run = async () => {
      if (this._destroyed || this._unsupported || !this.track || !this.track.samples.length) return null;

      const samples = this.track.samples;
      const targetIdx = this._findSampleIndexNear(targetSec);
      const samplePts = samples[targetIdx].pts;
      const gop = this.track.gops[Math.max(0, this.findGopIndex(targetSec))];
      const key = Math.round(samplePts * 1000000);

      const isExport = !!options.isExport;
      const proxyDims = isExport ? null : _computeProxyDims(this.track.width, this.track.height, options.maxW || 1920, options.maxH || 1080);
      const proxyKey = proxyDims ? `${proxyDims.width}x${proxyDims.height}` : 'full';

      const findStashKey = () => {
        if (this._seekStash.has(key)) return key;
        let bestK = null;
        let bestDiff = 10000; // 10ms tolerance for hardware decoder timestamp rounding
        for (const k of this._seekStash.keys()) {
          const d = Math.abs(k - key);
          if (d < bestDiff) {
            bestDiff = d;
            bestK = k;
          }
        }
        return bestK;
      };

      const take = () => {
        const k = findStashKey();
        if (k === null) return null;
        const bmp = this._seekStash.get(k);
        this._seekStash.delete(k);
        return bmp ? { bitmap: bmp, samplePts: samplePts } : null;
      };

      if (this._seekProxyKey === proxyKey && findStashKey() !== null) return take();

      const dec = this._seekDecoder;
      const cursor = this._seekCursorIdx;
      // Warm continuation: target is just ahead of the cursor, or still inside the hardware
      // reorder buffer right behind it (its output simply has not been emitted yet).
      const canContinue = !!(
        dec && dec.state === 'configured' &&
        cursor >= 0 &&
        this._seekProxyKey === proxyKey &&
        targetIdx > cursor - 12 &&
        (targetIdx - cursor) <= 300
      );

      let feedStart;
      if (canContinue) {
        // A later keyframe lets us skip straight to it without any reset
        feedStart = (gop.keyIdx > cursor) ? gop.keyIdx : cursor + 1;
      } else {
        if (!this._resetSeekDecoder()) return null;
        feedStart = gop.keyIdx;
      }
      this._seekProxyDims = proxyDims;
      this._seekProxyKey = proxyKey;

      try {
        // Feed a little past the target: the hardware reorder buffer holds ~4-6 frames, and the
        // extra outputs are stashed so the following sequential seeks are served instantly.
        const feedEnd = Math.min(samples.length - 1, targetIdx + 8);
        const seekBytes = await this._readSampleBytes(feedStart, feedEnd);
        for (let i = feedStart; i <= feedEnd; i++) {
          if (this._unsupported || this._destroyed) break;
          await this._feedSeekSample(i, seekBytes ? seekBytes[i - feedStart] : null);
        }

        // Wait for the target to leave the hardware reorder buffer; nudge with extra chunks if needed.
        const deadline = Date.now() + 400;
        let lastNudge = Date.now();
        let nudges = 0;
        while (!this._unsupported && findStashKey() === null && Date.now() < deadline) {
          // createImageBitmap resolves on microtasks: awaiting it avoids a timer round-trip (1-15ms) per frame
          if (this._seekPending.size > 0) {
            await Promise.all(Array.from(this._seekPending));
            if (findStashKey() !== null || this._unsupported) break;
          }
          await new Promise(r => setTimeout(r, 2));
          const now = Date.now();
          if (!this._unsupported && findStashKey() === null && now - lastNudge > 30 && nudges < 8 && this._seekCursorIdx + 1 < samples.length) {
            await this._feedSeekSample(this._seekCursorIdx + 1);
            nudges++;
            lastNudge = now;
          }
        }

        if (!this._unsupported && findStashKey() === null && this._seekPending.size > 0) {
          await Promise.all(Array.from(this._seekPending));
        }
        if (!this._unsupported && findStashKey() === null && this._seekDecoder && this._seekDecoder.state === 'configured') {
          // Last resort: flush forces out every buffered frame (next seek will reset to a keyframe)
          await this._seekDecoder.flush();
          await Promise.all(Array.from(this._seekPending));
          this._seekCursorIdx = -1;
        }
      } catch (_) {
        this._seekCursorIdx = -1;
      }

      return take();
    };

    this._jobChain = this._jobChain.then(run, run);
    return this._jobChain;
  }

  destroy() {
    this._destroyed = true;
    this._streamGen++;
    this._seekGen++;
    this._clearOutQueue();
    this._clearSeekStash();
    if (this._seekDecoder) {
      try { this._seekDecoder.close(); } catch (_) {}
      this._seekDecoder = null;
    }
    if (this.decoder) {
      try { this.decoder.close(); } catch (_) {}
      this.decoder = null;
    }
    if (this._rotCanvas) {
      this._rotCanvas.width = 1;
      this._rotCanvas.height = 1;
      this._rotCanvas = null;
      this._rotCtx = null;
    }
    this.buffer = null;
    this.blob = null;
  }
}

if (typeof self !== 'undefined') {
  self.MP4Demuxer = MP4Demuxer;
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { MP4Demuxer, extractMoovFromBlob };
}

// Worker Message Dispatcher
if (typeof self !== 'undefined') self.onmessage = async (e) => {
  const data = e.data;
  if (!data) return;

  const { type, id, mediaId } = data;

  if (type === 'init') {
    try {
      const existing = streams.get(mediaId);
      if (existing) {
        existing.destroy();
        streams.delete(mediaId);
      }
      let stream = null;
      if (data.buffer && data.buffer.byteLength >= 16) {
        stream = new VideoStream(mediaId, data.buffer);
      } else if (data.blob && typeof data.blob.slice === 'function') {
        const moovRes = await extractMoovFromBlob(data.blob);
        if (moovRes && moovRes.buffer && moovRes.buffer.byteLength >= 16) {
          stream = moovRes.isFullBuffer
            ? new VideoStream(mediaId, moovRes.buffer)
            : new VideoStream(mediaId, { moovBuffer: moovRes.buffer, blob: data.blob });
        } else if (typeof data.blob.arrayBuffer === 'function') {
          const fallbackBuf = await data.blob.arrayBuffer();
          if (fallbackBuf && fallbackBuf.byteLength >= 16) {
            stream = new VideoStream(mediaId, fallbackBuf);
          }
        }
      }
      if (!stream) {
        self.postMessage({
          type: 'init_error',
          id: id,
          mediaId: mediaId,
          error: 'Empty or invalid video buffer'
        });
        return;
      }
      if (stream.track && stream.track.samples && stream.track.samples.length > 0) {
        const supported = await stream.verifyAndInit();
        if (!supported) {
          const unsupportedCodec = stream.track.codec || 'unknown';
          stream.destroy();
          self.postMessage({
            type: 'init_error',
            id: id,
            mediaId: mediaId,
            error: `Codec not supported by WebCodecs VideoDecoder (${unsupportedCodec})`
          });
          return;
        }
        streams.set(mediaId, stream);
        const gopSummary = stream.track.gops.map(g => ({
          index: g.index,
          startPts: g.startPts,
          endPts: g.endPts,
          frameCount: g.endIdx - g.keyIdx + 1
        }));
        self.postMessage({
          type: 'init_ok',
          id: id,
          mediaId: mediaId,
          duration: stream.track.duration || 0,
          width: stream.track.width || 1920,
          height: stream.track.height || 1080,
          rotation: stream.track.rotation || 0,
          fps: stream.track.fps || 30,
          sampleCount: stream.track.samples.length,
          gops: gopSummary
        });
      } else {
        self.postMessage({ type: 'init_error', id: id, mediaId: mediaId, error: 'No video samples demuxed' });
      }
    } catch (err) {
      self.postMessage({ type: 'init_error', id: id, mediaId: mediaId, error: String(err) });
    }
  } else if (type === 'stream_ahead' || type === 'decode_gop') {
    const stream = streams.get(mediaId);
    if (!stream) {
      self.postMessage({ type: 'frames_batch', id: id, mediaId: mediaId, isProxy: false, done: true, cursorPts: 0, frames: [] });
      return;
    }
    await stream.streamAhead(id, {
      targetSec: data.timeSec || 0,
      count: data.count || 30,
      mode: data.mode || 'auto',
      isExport: !!data.isExport,
      maxW: data.maxW || 1920,
      maxH: data.maxH || 1080
    });
  } else if (type === 'seek') {
    const stream = streams.get(mediaId);
    if (!stream) {
      self.postMessage({ type: 'seek_result', id: id, mediaId: mediaId, bitmap: null });
      return;
    }

    try {
      const seekRes = await stream.seek(data.timeSec, {
        isExport: !!data.isExport,
        maxW: data.maxW || 1920,
        maxH: data.maxH || 1080
      });
      const bitmap = seekRes ? seekRes.bitmap : null;
      const samplePts = (seekRes && typeof seekRes.samplePts === 'number') ? seekRes.samplePts : undefined;
      if (bitmap) {
        self.postMessage(
          { type: 'seek_result', id: id, mediaId: mediaId, timeSec: data.timeSec, samplePts: samplePts, bitmap: bitmap },
          [bitmap]
        );
      } else {
        self.postMessage({ type: 'seek_result', id: id, mediaId: mediaId, timeSec: data.timeSec, samplePts: samplePts, bitmap: null });
      }
    } catch (_) {
      self.postMessage({ type: 'seek_result', id: id, mediaId: mediaId, timeSec: data.timeSec, bitmap: null });
    }
  } else if (type === 'sleep') {
    const stream = streams.get(mediaId);
    if (stream) {
      stream.sleep();
    }
  } else if (type === 'release') {
    const stream = streams.get(mediaId);
    if (stream) {
      stream.destroy();
      streams.delete(mediaId);
    }
    self.postMessage({ type: 'released', id: id, mediaId: mediaId });
  }
};
