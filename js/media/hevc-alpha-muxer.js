/**
 * OpenFishTools Studio - HEVC with Alpha (RGBA) WebCodecs Combiner & ISOBMFF Patcher
 * Packs Base RGB (nuh_layer_id = 0) + Auxiliary Alpha (nuh_layer_id = 1) into a single
 * Apple/ISO-compliant hvc1 track (Annex F multi-layer VPS, straight-alpha SEI, depth=32, almo, muxa).
 * Zero external dependencies; pre-allocates RGBA scratch buffers once per export session.
 */
(function () {
  'use strict';

  // Straight (unpremultiplied) 8-bit alpha_channel_info prefix SEI NALU (nal_unit_type = 39)
  var ALPHA_SEI_NAL = new Uint8Array([0x4e, 0x01, 0xa5, 0x04, 0x00, 0x00, 0x7f, 0x90, 0x80]);

  // 12-byte QuickTime 'almo' box signaling straight alpha mode inside hvc1 sample entry
  var ALMO_BOX = new Uint8Array([0x00, 0x00, 0x00, 0x0c, 0x61, 0x6c, 0x6d, 0x6f, 0x00, 0x00, 0x01, 0x00]);

  function addEmulationPreventionBytes(rbsp) {
    var out = [];
    var zeroCount = 0;
    for (var i = 0; i < rbsp.length; i++) {
      var b = rbsp[i];
      if (zeroCount === 2 && b <= 3) {
        out.push(0x03);
        zeroCount = 0;
      }
      out.push(b);
      if (b === 0) zeroCount++;
      else zeroCount = 0;
    }
    return new Uint8Array(out);
  }

  function removeEmulationPreventionBytes(ebsp) {
    var out = [];
    for (var i = 0; i < ebsp.length; i++) {
      if (i + 2 < ebsp.length && ebsp[i] === 0 && ebsp[i + 1] === 0 && ebsp[i + 2] === 3) {
        out.push(0, 0);
        i += 2;
      } else {
        out.push(ebsp[i]);
      }
    }
    return new Uint8Array(out);
  }

  /**
   * Build an ITU-T H.265 Annex F multi-layer VPS (vps_max_layers_minus1 = 1, AuxId[1] = 1 AUX_ALPHA)
   * preserving the exact 12-byte profile_tier_level from the hardware encoder's base hvcC record.
   */
  function buildAlphaMultiLayerVps(ptl12) {
    var rbsp = new Uint8Array(32);
    // vps_id=0, base_internal=1, base_avail=1, max_layers_minus1=1, max_sub_layers_minus1=0, temporal_id_nesting=1, 0xffff
    rbsp[0] = 0x0c;
    rbsp[1] = 0x11;
    rbsp[2] = 0xff;
    rbsp[3] = 0xff;
    for (var i = 0; i < 12; i++) {
      rbsp[4 + i] = ptl12[i] || 0;
    }
    var levelIdc = ptl12[11] || 0x78;
    // Sub-layer ordering info + Annex F vps_extension (AuxId=1 independent alpha layer, both layers output)
    var tail = [
      0x11, 0xc0, 0xbf, levelIdc,
      0x08, 0x00, 0x08, 0x30, 0x28, 0x52, 0x00, 0x00, 0x00, 0x00, 0x65, 0x20
    ];
    for (var t = 0; t < tail.length; t++) {
      rbsp[16 + t] = tail[t];
    }
    var ebsp = addEmulationPreventionBytes(rbsp);
    var nal = new Uint8Array(2 + ebsp.length);
    nal[0] = 0x40; // NAL_VPS_NUT (32 << 1)
    nal[1] = 0x01; // layerId = 0, tid = 1
    nal.set(ebsp, 2);
    return nal;
  }

  function parseHvccArrays(descBytes) {
    var u8 = descBytes instanceof Uint8Array ? descBytes : new Uint8Array(descBytes);
    if (u8.byteLength < 23) return null;
    var header22 = u8.slice(0, 22);
    var ptl12 = u8.slice(1, 13);
    var nalLenSize = (u8[21] & 0x03) + 1;
    var numArrays = u8[22];
    var pos = 23;
    var vps = [];
    var sps = [];
    var pps = [];
    for (var i = 0; i < numArrays && pos + 3 <= u8.byteLength; i++) {
      var nalType = u8[pos] & 0x3f;
      var count = (u8[pos + 1] << 8) | u8[pos + 2];
      pos += 3;
      for (var j = 0; j < count && pos + 2 <= u8.byteLength; j++) {
        var len = (u8[pos] << 8) | u8[pos + 1];
        pos += 2;
        if (pos + len > u8.byteLength) break;
        var nal = u8.slice(pos, pos + len);
        pos += len;
        if (nalType === 32) vps.push(nal);
        else if (nalType === 33) sps.push(nal);
        else if (nalType === 34) pps.push(nal);
      }
    }
    // Extract exact 12-byte profile_tier_level from base VPS RBSP if present
    if (vps.length > 0 && vps[0].byteLength >= 18) {
      var vpsRbsp = removeEmulationPreventionBytes(vps[0].subarray(2));
      if (vpsRbsp.byteLength >= 16) {
        ptl12 = vpsRbsp.slice(4, 16);
      }
    }
    return {
      header22: header22,
      ptl12: ptl12,
      nalLenSize: nalLenSize,
      vps: vps,
      sps: sps,
      pps: pps
    };
  }

  function cloneNalWithLayerId1(nal) {
    var copy = new Uint8Array(nal.byteLength);
    copy.set(nal);
    if (copy.byteLength >= 2) {
      copy[0] = copy[0] & 0xfe;
      copy[1] = (copy[1] & 0x07) | 0x08;
    }
    return copy;
  }

  /**
   * Combine base & alpha HEVCDecoderConfigurationRecord buffers into a single Annex-F multi-layer hvcC payload.
   */
  function buildCombinedAlphaHvcc(baseDesc, alphaDesc) {
    var baseParsed = parseHvccArrays(baseDesc);
    if (!baseParsed || baseParsed.sps.length === 0 || baseParsed.pps.length === 0) {
      return null;
    }
    var alphaParsed = alphaDesc ? parseHvccArrays(alphaDesc) : null;
    var alphaSpsSource = (alphaParsed && alphaParsed.sps.length > 0) ? alphaParsed.sps[0] : baseParsed.sps[0];
    var alphaPpsSource = (alphaParsed && alphaParsed.pps.length > 0) ? alphaParsed.pps[0] : baseParsed.pps[0];

    var multiVps = buildAlphaMultiLayerVps(baseParsed.ptl12);
    var sps0 = baseParsed.sps[0];
    var sps1 = cloneNalWithLayerId1(alphaSpsSource);
    var pps0 = baseParsed.pps[0];
    var pps1 = cloneNalWithLayerId1(alphaPpsSource);

    var arrays = [
      { typeByte: 0xa0, nals: [multiVps] },       // array_completeness=1, NAL_VPS_NUT (32)
      { typeByte: 0xa1, nals: [sps0, sps1] },     // array_completeness=1, NAL_SPS_NUT (33)
      { typeByte: 0xa2, nals: [pps0, pps1] },     // array_completeness=1, NAL_PPS_NUT (34)
      { typeByte: 0x27, nals: [ALPHA_SEI_NAL] }   // array_completeness=0, NAL_PREFIX_SEI_NUT (39)
    ];

    var totalBytes = 23;
    for (var ai = 0; ai < arrays.length; ai++) {
      totalBytes += 3;
      for (var ni = 0; ni < arrays[ai].nals.length; ni++) {
        totalBytes += 2 + arrays[ai].nals[ni].byteLength;
      }
    }

    var out = new Uint8Array(totalBytes);
    out.set(baseParsed.header22, 0);
    // Force 4-byte lengthSizeMinusOne = 3 (0x03) so merged chunks are always 4-byte length-prefixed
    out[21] = (out[21] & 0xfc) | 0x03;
    out[22] = arrays.length;

    var p = 23;
    for (var idx = 0; idx < arrays.length; idx++) {
      var arr = arrays[idx];
      out[p++] = arr.typeByte;
      out[p++] = (arr.nals.length >> 8) & 0xff;
      out[p++] = arr.nals.length & 0xff;
      for (var k = 0; k < arr.nals.length; k++) {
        var n = arr.nals[k];
        out[p++] = (n.byteLength >> 8) & 0xff;
        out[p++] = n.byteLength & 0xff;
        out.set(n, p);
        p += n.byteLength;
      }
    }
    return {
      description: out,
      baseNalLenSize: baseParsed.nalLenSize,
      alphaNalLenSize: alphaParsed ? alphaParsed.nalLenSize : baseParsed.nalLenSize
    };
  }

  function readNalLength(buf, offset, lenSize) {
    if (lenSize === 4) {
      return ((buf[offset] << 24) >>> 0) + ((buf[offset + 1] << 16) | (buf[offset + 2] << 8) | buf[offset + 3]);
    }
    if (lenSize === 2) {
      return (buf[offset] << 8) | buf[offset + 1];
    }
    if (lenSize === 1) {
      return buf[offset];
    }
    return ((buf[offset] << 16) | (buf[offset + 1] << 8) | buf[offset + 2]) >>> 0;
  }

  function writeU32BE(buf, offset, val) {
    buf[offset] = (val >>> 24) & 0xff;
    buf[offset + 1] = (val >>> 16) & 0xff;
    buf[offset + 2] = (val >>> 8) & 0xff;
    buf[offset + 3] = val & 0xff;
  }

  function readU32BE(buf, offset) {
    return (((buf[offset] << 24) >>> 0) + ((buf[offset + 1] << 16) | (buf[offset + 2] << 8) | buf[offset + 3])) >>> 0;
  }

  /**
   * Interleave base (layerId = 0) and alpha (layerId = 1) encoded access units into one 4-byte-prefixed sample.
   * Strips redundant in-band VPS/SPS/PPS/AUD NALUs from the alpha stream and rewrites VCL headers to layerId = 1.
   */
  function mergeAccessUnits(baseBytes, alphaBytes, baseLenSize, alphaLenSize) {
    var bLenSz = baseLenSize || 4;
    var aLenSz = alphaLenSize || 4;
    var keptBase = [];
    var keptAlpha = [];
    var totalOut = 0;

    var bp = 0;
    while (bp + bLenSz <= baseBytes.byteLength) {
      var nLen = readNalLength(baseBytes, bp, bLenSz);
      bp += bLenSz;
      if (nLen <= 0 || bp + nLen > baseBytes.byteLength) break;
      var nalType = (baseBytes[bp] >> 1) & 0x3f;
      // Keep VCL slices and SEI, skip AUD (35) and in-band VPS/SPS/PPS (already stored in hvcC)
      if (nalType !== 32 && nalType !== 33 && nalType !== 34 && nalType !== 35) {
        keptBase.push(baseBytes.subarray(bp, bp + nLen));
        totalOut += 4 + nLen;
      }
      bp += nLen;
    }

    var ap = 0;
    while (ap + aLenSz <= alphaBytes.byteLength) {
      var aLen = readNalLength(alphaBytes, ap, aLenSz);
      ap += aLenSz;
      if (aLen < 2 || ap + aLen > alphaBytes.byteLength) break;
      var aType = (alphaBytes[ap] >> 1) & 0x3f;
      if (aType <= 31) {
        keptAlpha.push(alphaBytes.subarray(ap, ap + aLen));
        totalOut += 4 + aLen;
      }
      ap += aLen;
    }

    var merged = new Uint8Array(totalOut);
    var wp = 0;
    for (var i = 0; i < keptBase.length; i++) {
      var bn = keptBase[i];
      writeU32BE(merged, wp, bn.byteLength);
      wp += 4;
      merged.set(bn, wp);
      wp += bn.byteLength;
    }
    for (var j = 0; j < keptAlpha.length; j++) {
      var an = keptAlpha[j];
      writeU32BE(merged, wp, an.byteLength);
      wp += 4;
      merged.set(an, wp);
      // Rewrite 2-byte HEVC NALU header to nuh_layer_id = 1
      merged[wp] = merged[wp] & 0xfe;
      merged[wp + 1] = (merged[wp + 1] & 0x07) | 0x08;
      wp += an.byteLength;
    }
    return merged;
  }

  /**
   * Split straight RGBA pixels from sourceRgba into:
   * - dstBaseRgba: unpremultiplied straight RGB with opaque alpha=255 (black where source alpha=0)
   * - dstAlphaRgba: grayscale [A, A, A, 255] for the auxiliary alpha encoder
   */
  function splitRgbaBuffers(sourceRgba, dstBaseRgba, dstAlphaRgba) {
    var len = sourceRgba.length;
    for (var i = 0; i < len; i += 4) {
      var a = sourceRgba[i + 3];
      if (a === 0) {
        dstBaseRgba[i] = 0;
        dstBaseRgba[i + 1] = 0;
        dstBaseRgba[i + 2] = 0;
        dstBaseRgba[i + 3] = 255;
      } else {
        dstBaseRgba[i] = sourceRgba[i];
        dstBaseRgba[i + 1] = sourceRgba[i + 1];
        dstBaseRgba[i + 2] = sourceRgba[i + 2];
        dstBaseRgba[i + 3] = 255;
      }
      dstAlphaRgba[i] = a;
      dstAlphaRgba[i + 1] = a;
      dstAlphaRgba[i + 2] = a;
      dstAlphaRgba[i + 3] = 255;
    }
  }

  function boxType(buf, offset) {
    return String.fromCharCode(buf[offset], buf[offset + 1], buf[offset + 2], buf[offset + 3]);
  }

  function shiftMoovChunkOffsets(buf, start, end, delta) {
    var off = start;
    while (off + 8 <= end) {
      var sz = readU32BE(buf, off);
      if (sz < 8 || off + sz > end) break;
      var t = boxType(buf, off + 4);
      if (t === 'trak' || t === 'mdia' || t === 'minf' || t === 'stbl') {
        shiftMoovChunkOffsets(buf, off + 8, off + sz, delta);
      } else if (t === 'stco') {
        var count = readU32BE(buf, off + 12);
        var p = off + 16;
        for (var i = 0; i < count && p + 4 <= off + sz; i++, p += 4) {
          writeU32BE(buf, p, readU32BE(buf, p) + delta);
        }
      } else if (t === 'co64') {
        var count64 = readU32BE(buf, off + 12);
        var p64 = off + 16;
        for (var j = 0; j < count64 && p64 + 8 <= off + sz; j++, p64 += 8) {
          var hi = readU32BE(buf, p64);
          var lo = readU32BE(buf, p64 + 4);
          var sumLo = lo + delta;
          if (sumLo > 0xffffffff) {
            hi += Math.floor(sumLo / 0x100000000);
            sumLo = sumLo >>> 0;
          }
          writeU32BE(buf, p64, hi);
          writeU32BE(buf, p64 + 4, sumLo);
        }
      }
      off += sz;
    }
  }

  function findHvc1InsertChain(buf, start, end, chain) {
    var off = start;
    while (off + 8 <= end) {
      var sz = readU32BE(buf, off);
      if (sz < 8 || off + sz > end) break;
      var t = boxType(buf, off + 4);
      if (t === 'trak' || t === 'mdia' || t === 'minf' || t === 'stbl') {
        var res = findHvc1InsertChain(buf, off + 8, off + sz, chain.concat([off]));
        if (res) return res;
      } else if (t === 'stsd') {
        var resStsd = findHvc1InsertChain(buf, off + 16, off + sz, chain.concat([off]));
        if (resStsd) return resStsd;
      } else if (t === 'hvc1' || t === 'hev1') {
        return {
          hvc1Offset: off,
          hvc1End: off + sz,
          ancestors: chain.concat([off])
        };
      }
      off += sz;
    }
    return null;
  }

  /**
   * Patch a finalized fast-start Mp4Muxer ArrayBuffer so QuickTime / AVFoundation / Safari / NLEs
   * recognize the embedded alpha channel:
   * 1. Appends 'muxa' compatible brand to ftyp (+4 bytes)
   * 2. Sets hvc1 sample entry color depth to 32 (RGBA)
   * 3. Appends QuickTime 'almo' straight-alpha box inside hvc1 (+12 bytes)
   * 4. Updates parent box lengths and shifts stco/co64 chunk offsets when moov precedes mdat
   */
  function patchContainerForHevcAlpha(arrayBuffer) {
    var src = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
    var topOff = 0;
    var ftypOff = -1, ftypEnd = -1;
    var moovOff = -1, moovEnd = -1;
    var mdatOff = -1;

    while (topOff + 8 <= src.byteLength) {
      var sz = readU32BE(src, topOff);
      var t = boxType(src, topOff + 4);
      if (sz === 1 && topOff + 16 <= src.byteLength) {
        // 64-bit box size (unlikely for in-memory mdat < 4GB, handled safely)
        if (t === 'mdat') mdatOff = topOff;
        break;
      }
      if (sz < 8 || topOff + sz > src.byteLength) break;
      if (t === 'ftyp') { ftypOff = topOff; ftypEnd = topOff + sz; }
      else if (t === 'moov') { moovOff = topOff; moovEnd = topOff + sz; }
      else if (t === 'mdat' && mdatOff === -1) { mdatOff = topOff; }
      topOff += sz;
    }

    if (moovOff < 0) return src.buffer;
    var hvc1Info = findHvc1InsertChain(src, moovOff + 8, moovEnd, [moovOff]);
    if (!hvc1Info) return src.buffer;

    // Check if 'muxa' is already in ftyp
    var addMuxa = false;
    if (ftypOff >= 0 && ftypEnd > ftypOff + 16) {
      addMuxa = true;
      for (var fp = ftypOff + 16; fp + 4 <= ftypEnd; fp += 4) {
        if (boxType(src, fp) === 'muxa') { addMuxa = false; break; }
      }
    }

    var deltaFtyp = addMuxa ? 4 : 0;
    var deltaMoov = ALMO_BOX.byteLength; // 12 bytes
    var out = new Uint8Array(src.byteLength + deltaFtyp + deltaMoov);

    // Copy & patch on a mutable clone of src: shift stco/co64 FIRST using original box sizes,
    // then update hvc1 depth and ancestor box lengths.
    var work = new Uint8Array(src);
    var mdatShift = 0;
    if (addMuxa && (mdatOff < 0 || ftypOff < mdatOff)) mdatShift += 4;
    if (mdatOff < 0 || moovOff < mdatOff) mdatShift += deltaMoov;
    if (mdatShift > 0) {
      shiftMoovChunkOffsets(work, moovOff + 8, moovEnd, mdatShift);
    }

    // Set hvc1 visual sample entry depth = 32 at offset +8 (header) + 74 = +82
    if (hvc1Info.hvc1Offset + 84 <= work.byteLength) {
      work[hvc1Info.hvc1Offset + 82] = 0x00;
      work[hvc1Info.hvc1Offset + 83] = 0x20;
    }
    for (var ai = 0; ai < hvc1Info.ancestors.length; ai++) {
      var ancOff = hvc1Info.ancestors[ai];
      writeU32BE(work, ancOff, readU32BE(work, ancOff) + deltaMoov);
    }
    if (addMuxa) {
      writeU32BE(work, ftypOff, readU32BE(work, ftypOff) + 4);
    }

    var wp = 0;
    var rp = 0;
    if (addMuxa && ftypEnd <= hvc1Info.hvc1End) {
      out.set(work.subarray(0, ftypEnd), 0);
      wp = ftypEnd;
      out[wp++] = 0x6d; // 'm'
      out[wp++] = 0x75; // 'u'
      out[wp++] = 0x78; // 'x'
      out[wp++] = 0x61; // 'a'
      rp = ftypEnd;
    }
    out.set(work.subarray(rp, hvc1Info.hvc1End), wp);
    wp += (hvc1Info.hvc1End - rp);
    out.set(ALMO_BOX, wp);
    wp += ALMO_BOX.byteLength;
    out.set(work.subarray(hvc1Info.hvc1End), wp);

    return out.buffer;
  }

  /**
   * Encode straight RGBA bytes (width * height * 4) into a lossless 32-bit BGRA RLE Targa (.tga)
   * inside pre-allocated scratchOut (recommended capacity: 18 + width * height * 5).
   * ~60-80x faster than canvas.toBlob('image/png') because it avoids zlib deflate/inflate.
   * Returns a Uint8Array subarray view of the written bytes.
   */
  function encodeRgbaToRleTga(rgbaBytes, width, height, scratchOut) {
    var maxBytes = 18 + width * height * 5;
    var out = (scratchOut && scratchOut.byteLength >= maxBytes) ? scratchOut : new Uint8Array(maxBytes);
    for (var h = 0; h < 18; h++) out[h] = 0;
    out[2] = 10; // Unmapped RLE True-Color
    out[12] = width & 0xff;
    out[13] = (width >>> 8) & 0xff;
    out[14] = height & 0xff;
    out[15] = (height >>> 8) & 0xff;
    out[16] = 32;   // 32 bits per pixel (BGRA)
    out[17] = 0x28; // Top-left origin (bit 5) + 8-bit alpha channel (0x08)

    var wp = 18;
    var rowStride = width * 4;
    for (var y = 0; y < height; y++) {
      var rowBase = y * rowStride;
      var x = 0;
      while (x < width) {
        var i0 = rowBase + x * 4;
        var r0 = rgbaBytes[i0];
        var g0 = rgbaBytes[i0 + 1];
        var b0 = rgbaBytes[i0 + 2];
        var a0 = rgbaBytes[i0 + 3];

        var maxRun = width - x;
        if (maxRun > 128) maxRun = 128;
        var run = 1;
        while (run < maxRun) {
          var ir = i0 + run * 4;
          if (
            rgbaBytes[ir] !== r0 ||
            rgbaBytes[ir + 1] !== g0 ||
            rgbaBytes[ir + 2] !== b0 ||
            rgbaBytes[ir + 3] !== a0
          ) {
            break;
          }
          run++;
        }

        if (run >= 2) {
          out[wp++] = 0x80 | (run - 1);
          out[wp++] = b0;
          out[wp++] = g0;
          out[wp++] = r0;
          out[wp++] = a0;
          x += run;
        } else {
          var lit = 1;
          while (lit < maxRun) {
            var il = i0 + lit * 4;
            if (lit + 1 < maxRun) {
              var inx = il + 4;
              if (
                rgbaBytes[il] === rgbaBytes[inx] &&
                rgbaBytes[il + 1] === rgbaBytes[inx + 1] &&
                rgbaBytes[il + 2] === rgbaBytes[inx + 2] &&
                rgbaBytes[il + 3] === rgbaBytes[inx + 3]
              ) {
                break;
              }
            }
            lit++;
          }
          out[wp++] = lit - 1;
          for (var k = 0; k < lit; k++) {
            var ik = i0 + k * 4;
            out[wp++] = rgbaBytes[ik + 2]; // B
            out[wp++] = rgbaBytes[ik + 1]; // G
            out[wp++] = rgbaBytes[ik];     // R
            out[wp++] = rgbaBytes[ik + 3]; // A
          }
          x += lit;
        }
      }
    }
    return out.subarray(0, wp);
  }

  window.FishHevcAlphaMuxer = {
    buildCombinedAlphaHvcc: buildCombinedAlphaHvcc,
    mergeAccessUnits: mergeAccessUnits,
    splitRgbaBuffers: splitRgbaBuffers,
    patchContainerForHevcAlpha: patchContainerForHevcAlpha,
    encodeRgbaToRleTga: encodeRgbaToRleTga
  };
})();
