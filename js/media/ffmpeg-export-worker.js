/**
 * OpenFishTools Studio - Dedicated FFmpeg WebAssembly Export Worker
 * Runs vendor/ffmpeg/ffmpeg-core.js off the main UI thread so ProRes 4444 / 422 and H.264 CPU
 * encoding never blocks UI responsiveness, emits live per-frame progress, and supports instant
 * 0ms cancellation via worker.terminate().
 */
'use strict';

var coreInstance = null;
var activeTotalFrames = 1;

function handleFfmpegLog(msg) {
  if (!msg || typeof msg !== 'string') return;
  var m = msg.match(/frame=\s*(\d+)/);
  if (m) {
    var f = parseInt(m[1], 10);
    if (f >= 0) {
      var ratio = activeTotalFrames > 0 ? Math.min(1, f / activeTotalFrames) : 0;
      self.postMessage({ type: 'progress', frame: f, ratio: ratio });
    }
  }
}

self.onmessage = async function (ev) {
  var data = ev.data || {};
  var id = data.id;
  var cmd = data.cmd;

  try {
    if (cmd === 'init') {
      if (!coreInstance) {
        self.importScripts(data.coreUrl);
        if (typeof self.createFFmpegCore !== 'function') {
          throw new Error('createFFmpegCore not found in worker scope');
        }
        var wasmUrl = data.wasmUrl;
        coreInstance = await self.createFFmpegCore({
          mainScriptUrlOrBlob: data.coreUrl,
          locateFile: function (path) {
            if (path.endsWith('.wasm')) return wasmUrl;
            return path;
          },
          print: handleFfmpegLog,
          printErr: handleFfmpegLog
        });
      }
      self.postMessage({ type: 'ack', id: id });
      return;
    }

    if (!coreInstance) {
      throw new Error('FFmpeg worker core is not initialized');
    }

    if (cmd === 'write') {
      var u8 = data.buffer instanceof ArrayBuffer ? new Uint8Array(data.buffer) : new Uint8Array(data.buffer || []);
      coreInstance.FS.writeFile(data.name, u8);
      self.postMessage({ type: 'ack', id: id });
      return;
    }

    if (cmd === 'unlink') {
      try { coreInstance.FS.unlink(data.name); } catch (_) {}
      self.postMessage({ type: 'ack', id: id });
      return;
    }

    if (cmd === 'run') {
      activeTotalFrames = Math.max(1, Number(data.totalFrames) || 1);
      var cliArgs = ['ffmpeg', '-nostdin'].concat(data.args || []);
      var ptrs = [];
      var argv = 0;
      try {
        for (var i = 0; i < cliArgs.length; i++) {
          var s = String(cliArgs[i]);
          var byteLen = coreInstance.lengthBytesUTF8(s) + 1;
          var ptr = coreInstance._malloc(byteLen);
          coreInstance.stringToUTF8(s, ptr, byteLen);
          ptrs.push(ptr);
        }
        argv = coreInstance._malloc(ptrs.length * 4);
        for (var j = 0; j < ptrs.length; j++) {
          coreInstance.setValue(argv + j * 4, ptrs[j], 'i32');
        }
        try {
          coreInstance._main(ptrs.length, argv);
        } catch (exitErr) {
          var isOkExit = exitErr && (exitErr.status === 0 || String(exitErr).indexOf('exit(0)') !== -1);
          if (!isOkExit) {
            var checkExists = false;
            try {
              var probeOut = coreInstance.FS.readFile(data.outName);
              if (probeOut && probeOut.byteLength > 0) checkExists = true;
            } catch (_) {}
            if (!checkExists) throw exitErr;
          }
        }
      } finally {
        for (var k = 0; k < ptrs.length; k++) {
          try { coreInstance._free(ptrs[k]); } catch (_) {}
        }
        if (argv) {
          try { coreInstance._free(argv); } catch (_) {}
        }
      }

      var rawOut = coreInstance.FS.readFile(data.outName);
      var outCopy = rawOut.slice();
      try { coreInstance.FS.unlink(data.outName); } catch (_) {}
      self.postMessage({ type: 'done', id: id, buffer: outCopy.buffer }, [outCopy.buffer]);
      return;
    }
  } catch (err) {
    self.postMessage({
      type: 'error',
      id: id,
      message: err ? (err.message || String(err)) : 'Unknown FFmpeg worker error'
    });
  }
};
