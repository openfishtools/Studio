/**
 * FishTool Studio - FishAudioEngine
 * Web Audio API audio pipeline for synchronized video and audio playback.
 * Features automated click-free muting during scrubbing and gesture unlock.
 */

(function(window) {
  'use strict';

  class FishAudioEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.sources = new Map(); // HTMLMediaElement -> { sourceNode, gainNode, fxInputNode, fxOutputNode, activeFxChains, currentStructureKey }
      this.knownMediaElements = new Set();
      this.pendingMediaElements = new Set();
      this.isScrubbing = false;
      this.isUnlocked = false;
      this._gestureHandler = null;
      this._impulseCache = new Map();
      this._keepAliveSource = null;
      this._keepAliveGain = null;
      this._keepAliveBuffer = null;
      this._keepAliveIdleTimer = null;
      this._keepAliveLifecycleBound = false;
      this._stateChangeBound = false;
      this._needsLatencyReset = false;
      this._latencyResetReason = '';
      this._lastLatencyResetWallMs = 0;
      this._baselineLatencySec = null;
      this._baselineQueueDelaySec = null;
      this._healthTimer = null;
      this._healthLastWallMs = 0;
      this._healthLastCtxTime = 0;
      this._lagSpikeCount = 0;
      this._lastLagSpikeWallMs = 0;

      this.suppressMediaSession = FishAudioEngine.suppressMediaSession;
      this._bindGestureUnlock();
      this._bindKeepAliveLifecycle();
      FishAudioEngine.suppressMediaSession();
    }

    static suppressMediaSession() {
      if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
      try {
        navigator.mediaSession.playbackState = 'none';
        navigator.mediaSession.metadata = null;
        const actions = [
          'play', 'pause', 'stop', 'seekbackward', 'seekforward',
          'seekto', 'previoustrack', 'nexttrack', 'skipad'
        ];
        actions.forEach(act => {
          try {
            navigator.mediaSession.setActionHandler(act, null);
          } catch (_) {}
        });
      } catch (_) {}
    }

    _hasUserActivation(e) {
      if (e && e.isTrusted) return true;
      if (typeof navigator !== 'undefined' && navigator.userActivation) {
        return !!(navigator.userActivation.hasBeenActive || navigator.userActivation.isActive);
      }
      return false;
    }

    _needsWebKitKeepAlive() {
      if (typeof window !== 'undefined' && window.__OFT_NATIVE_APP__) return true;
      if (typeof navigator !== 'undefined') {
        const ua = navigator.userAgent || '';
        return /^((?!chrome|android|crios|fxios).)*safari/i.test(ua);
      }
      return false;
    }

    _perfNow() {
      return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    }

    _resetHealthTracking() {
      this._baselineLatencySec = null;
      this._baselineQueueDelaySec = null;
      this._healthLastWallMs = 0;
      this._healthLastCtxTime = 0;
      this._lagSpikeCount = 0;
      this._lastLagSpikeWallMs = 0;
    }

    _measureContextLatency(ctx) {
      if (!ctx) return { totalLatencySec: 0, queueDelaySec: null };
      const totalLatencySec = Math.max(0, (Number(ctx.outputLatency) || 0) + (Number(ctx.baseLatency) || 0));
      let queueDelaySec = null;
      if (typeof ctx.getOutputTimestamp === 'function') {
        try {
          const ts = ctx.getOutputTimestamp();
          if (ts && Number.isFinite(ts.contextTime) && ts.contextTime > 0 && Number.isFinite(ctx.currentTime)) {
            queueDelaySec = Math.max(0, ctx.currentTime - ts.contextTime);
          }
        } catch (_) {}
      }
      return { totalLatencySec, queueDelaySec };
    }

    markLatencyResetNeeded(reason = 'lag-detected') {
      if (!this._needsWebKitKeepAlive()) return false;
      if (!this.ctx || this.ctx.state === 'closed') return false;
      if (this.sources && this.sources.size > 0) return false;
      this._needsLatencyReset = true;
      this._latencyResetReason = String(reason || 'lag-detected');
      return true;
    }

    reportLagSpike(hitchMs, reason = 'playback-lag') {
      if (!this._needsWebKitKeepAlive()) return false;
      if (!this.ctx || this.ctx.state !== 'running') return false;
      const ms = Number(hitchMs) || 0;
      if (ms < 140) return false;
      const now = this._perfNow();
      if (ms >= 300) {
        return this.markLatencyResetNeeded(reason || 'severe-hitch');
      }
      if (now - this._lastLagSpikeWallMs > 3000) {
        this._lagSpikeCount = 0;
      }
      this._lagSpikeCount++;
      this._lastLagSpikeWallMs = now;
      if (this._lagSpikeCount >= 3) {
        return this.markLatencyResetNeeded(reason || 'sustained-lag');
      }
      return false;
    }

    checkContextHealth() {
      if (!this._needsWebKitKeepAlive() || !this.ctx || this.ctx.state !== 'running') {
        this._healthLastWallMs = 0;
        this._healthLastCtxTime = 0;
        return false;
      }
      if (typeof document !== 'undefined' && document.hidden) {
        this._healthLastWallMs = 0;
        this._healthLastCtxTime = 0;
        return false;
      }

      const ctx = this.ctx;
      const nowWall = this._perfNow();
      const curCtx = Number(ctx.currentTime) || 0;
      const { totalLatencySec, queueDelaySec } = this._measureContextLatency(ctx);

      if (curCtx > 0.05 || totalLatencySec > 0) {
        if (this._baselineLatencySec === null) {
          this._baselineLatencySec = totalLatencySec;
        } else if (totalLatencySec < this._baselineLatencySec) {
          this._baselineLatencySec = totalLatencySec;
        } else if ((totalLatencySec - this._baselineLatencySec) >= 0.06) {
          this.markLatencyResetNeeded('output-latency-bloat');
        }
      }

      if (queueDelaySec !== null) {
        if (this._baselineQueueDelaySec === null) {
          this._baselineQueueDelaySec = queueDelaySec;
        } else if (queueDelaySec < this._baselineQueueDelaySec) {
          this._baselineQueueDelaySec = queueDelaySec;
        } else if ((queueDelaySec - this._baselineQueueDelaySec) >= 0.06) {
          this.markLatencyResetNeeded('output-queue-bloat');
        }
        if (queueDelaySec >= 0.35) {
          this.markLatencyResetNeeded('output-queue-high');
        }
      }

      if (this._healthLastWallMs > 0) {
        const dtWall = (nowWall - this._healthLastWallMs) / 1000;
        const dtCtx = curCtx - this._healthLastCtxTime;
        if (dtWall >= 1.35) {
          this.markLatencyResetNeeded('main-thread-stall');
        } else if (dtWall >= 0.25 && dtWall <= 5.0 && (dtWall - dtCtx) >= 0.08) {
          this.markLatencyResetNeeded('audio-clock-slip');
        }
      }

      this._healthLastWallMs = nowWall;
      this._healthLastCtxTime = curCtx;
      return this._needsLatencyReset;
    }

    consumeLatencyResetIfNeeded(trigger = 'play') {
      if (!this._needsWebKitKeepAlive() || !this.ctx || this.ctx.state === 'closed') {
        this._needsLatencyReset = false;
        return false;
      }
      this.checkContextHealth();
      if (!this._needsLatencyReset) return false;
      if (this.sources && this.sources.size > 0) {
        this._needsLatencyReset = false;
        return false;
      }
      const now = this._perfNow();
      if (this._lastLatencyResetWallMs && (now - this._lastLatencyResetWallMs) < 2000) {
        this._needsLatencyReset = false;
        return false;
      }
      const reason = this._latencyResetReason || trigger || 'lag-detected';
      this._needsLatencyReset = false;
      this._latencyResetReason = '';
      this._lastLatencyResetWallMs = now;
      this.recoverContext('latency-reset-' + reason);
      return true;
    }

    _startHealthMonitor() {
      if (!this._needsWebKitKeepAlive()) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      if (!this.ctx || this.ctx.state !== 'running') return;
      if (this._healthTimer) return;
      this._healthLastWallMs = this._perfNow();
      this._healthLastCtxTime = Number(this.ctx.currentTime) || 0;
      this._healthTimer = setInterval(() => {
        this.checkContextHealth();
      }, 1000);
      if (this._healthTimer && typeof this._healthTimer.unref === 'function') {
        try { this._healthTimer.unref(); } catch (_) {}
      }
    }

    _stopHealthMonitor() {
      if (this._healthTimer) {
        clearInterval(this._healthTimer);
        this._healthTimer = null;
      }
      this._healthLastWallMs = 0;
      this._healthLastCtxTime = 0;
    }

    _ensureContext(e) {
      if (this.ctx && this.ctx.state !== 'closed') return true;
      if (this.ctx && this.ctx.state === 'closed') {
        this._stopKeepAlive();
        this.ctx = null;
        this.masterGain = null;
        this._keepAliveBuffer = null;
        this._impulseCache.clear();
        this._stateChangeBound = false;
        this.sources.clear();
        this.isUnlocked = false;
      }

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;

      try {
        try {
          this.ctx = new AudioCtx({ latencyHint: 'interactive' });
        } catch (_) {
          this.ctx = new AudioCtx();
        }
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(1, this.ctx.currentTime || 0);
        this.masterGain.connect(this.ctx.destination);
        this._resetHealthTracking();
        this._bindContextStateChange();
        return true;
      } catch (err) {
        return false;
      }
    }

    _bindContextStateChange() {
      if (!this.ctx || this._stateChangeBound) return;
      if (typeof this.ctx.addEventListener !== 'function') return;
      const boundCtx = this.ctx;
      this._stateChangeBound = true;
      boundCtx.addEventListener('statechange', () => {
        if (this.ctx !== boundCtx) return;
        if (boundCtx.state === 'running') {
          this.isUnlocked = true;
          if (!this.isScrubbing) {
            this.ensureAudible();
          }
          this._flushPendingElements();
          this._startKeepAlive();
          this._bumpKeepAliveIdle();
        } else if (boundCtx.state === 'suspended' || boundCtx.state === 'interrupted' || boundCtx.state === 'closed') {
          this.isUnlocked = false;
          this._stopKeepAlive();
          this._bindGestureUnlock();
        }
      });
    }

    ensureAudible() {
      this.isScrubbing = false;
      if (this.ctx && this.masterGain && this.masterGain.gain) {
        try {
          const now = this.ctx.currentTime || 0;
          if (typeof this.masterGain.gain.cancelScheduledValues === 'function') {
            this.masterGain.gain.cancelScheduledValues(0);
          }
          if (typeof this.masterGain.gain.setValueAtTime === 'function') {
            this.masterGain.gain.setValueAtTime(1, now);
          }
          this.masterGain.gain.value = 1;
        } catch (_) {}
      }
    }

    recoverContext(reason = 'stalled') {
      if (this._recovering) return this.ctx;
      this._recovering = true;
      try {
        const oldCtx = this.ctx;
        this._stopKeepAlive();
        this._resetHealthTracking();
        this._needsLatencyReset = false;
        this._latencyResetReason = '';
        this.ctx = null;
        this.masterGain = null;
        this._keepAliveBuffer = null;
        this._impulseCache.clear();
        this._stateChangeBound = false;
        this.sources.clear();
        this.isUnlocked = false;

        if (oldCtx && oldCtx.state !== 'closed' && typeof oldCtx.close === 'function') {
          try {
            const cp = oldCtx.close();
            if (cp && typeof cp.catch === 'function') cp.catch(() => {});
          } catch (_) {}
        }

        if (!this._ensureContext()) return null;
        this.ensureAudible();
        if (this.ctx) {
          if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
            try {
              const rp = this.ctx.resume();
              if (rp && typeof rp.then === 'function') {
                rp.then(() => {
                  if (this.ctx && this.ctx.state === 'running') {
                    this.isUnlocked = true;
                    this.ensureAudible();
                    this._startKeepAlive();
                    this._bumpKeepAliveIdle();
                  }
                }).catch(() => {});
              }
            } catch (_) {}
          } else if (this.ctx.state === 'running') {
            this.isUnlocked = true;
            this._startKeepAlive();
            this._bumpKeepAliveIdle();
          }
        }
        try {
          console.warn('[FishAudioEngine] Recovered AudioContext (' + reason + ')');
        } catch (_) {}
        return this.ctx;
      } finally {
        this._recovering = false;
      }
    }

    _startKeepAlive() {
      if (!this._needsWebKitKeepAlive()) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      if (!this.ctx || this.ctx.state !== 'running') return;
      if (this._keepAliveSource) return;
      if (typeof this.ctx.createBuffer !== 'function' || typeof this.ctx.createBufferSource !== 'function' || typeof this.ctx.createGain !== 'function') return;

      try {
        const sr = this.ctx.sampleRate || 48000;
        if (!this._keepAliveBuffer || this._keepAliveBuffer.sampleRate !== sr) {
          // 1-second zero-DC sub-quantization buffer (+/-1e-7 ≈ -140 dBFS, physically inaudible below 24-bit DAC noise floor)
          // Prevents WebKit GPUProcess / RemoteAudioDestinationProxy from tearing down CoreAudio output between plays.
          const len = Math.max(1024, Math.min(sr, 48000));
          const buf = this.ctx.createBuffer(1, len, sr);
          const ch = buf.getChannelData(0);
          for (let i = 0; i < len; i++) {
            ch[i] = (i & 1) ? 1e-7 : -1e-7;
          }
          this._keepAliveBuffer = buf;
        }
        const src = this.ctx.createBufferSource();
        src.buffer = this._keepAliveBuffer;
        src.loop = true;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(1, this.ctx.currentTime);
        src.connect(g);
        g.connect(this.ctx.destination);
        src.start(0);
        this._keepAliveSource = src;
        this._keepAliveGain = g;
        this._startHealthMonitor();
      } catch (_) {
        this._stopKeepAlive();
      }
    }

    _stopKeepAlive() {
      this._stopHealthMonitor();
      if (this._keepAliveIdleTimer) {
        clearTimeout(this._keepAliveIdleTimer);
        this._keepAliveIdleTimer = null;
      }
      if (this._keepAliveSource) {
        try { this._keepAliveSource.stop(); } catch (_) {}
        try { this._keepAliveSource.disconnect(); } catch (_) {}
        this._keepAliveSource = null;
      }
      if (this._keepAliveGain) {
        try { this._keepAliveGain.disconnect(); } catch (_) {}
        this._keepAliveGain = null;
      }
    }

    _bumpKeepAliveIdle() {
      if (!this._needsWebKitKeepAlive()) return;
      if (this._keepAliveIdleTimer) clearTimeout(this._keepAliveIdleTimer);
      this._keepAliveIdleTimer = setTimeout(() => {
        this._keepAliveIdleTimer = null;
        const isPlaying = (typeof window !== 'undefined' && (window.isTimelinePlaying || (window.FishAudioScheduler && window.FishAudioScheduler.playing)));
        if (!isPlaying) {
          this._stopKeepAlive();
        }
      }, 180000);
    }

    _bindKeepAliveLifecycle() {
      if (this._keepAliveLifecycleBound || typeof window === 'undefined') return;
      this._keepAliveLifecycleBound = true;
      if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        document.addEventListener('visibilitychange', () => {
          if (document.hidden) {
            this._stopKeepAlive();
          } else if (this.ctx && this._needsWebKitKeepAlive()) {
            if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
              try { this.ctx.resume().catch(() => {}); } catch (_) {}
            } else if (this.ctx.state === 'running') {
              this._startKeepAlive();
              this._bumpKeepAliveIdle();
            }
          }
        }, { passive: true });
      }
      if (typeof window.addEventListener === 'function') {
        window.addEventListener('focus', () => {
          if (!this.ctx || !this._needsWebKitKeepAlive()) return;
          if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
            try { this.ctx.resume().catch(() => {}); } catch (_) {}
          } else if (this.ctx.state === 'running') {
            this._startKeepAlive();
            this._bumpKeepAliveIdle();
          }
        }, { passive: true });
        window.addEventListener('pagehide', () => this._stopKeepAlive(), { passive: true });
      }
    }

    wakeForPlayback(e) {
      this.ensureAudible();
      if (this.ctx && this.ctx.state === 'closed') {
        this.recoverContext('closed-at-wake');
      } else if (typeof window === 'undefined' || !window.isTimelinePlaying) {
        this.consumeLatencyResetIfNeeded('wake');
      }
      this.unlock(e);
      if (this.ctx) {
        if (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted') {
          try {
            const rp = this.ctx.resume();
            if (rp && typeof rp.catch === 'function') rp.catch(() => {});
          } catch (_) {}
        } else if (this.ctx.state === 'running') {
          this._startKeepAlive();
          this._bumpKeepAliveIdle();
        }
      }
    }

    unlock(e) {
      if (this.isUnlocked && this.ctx && this.ctx.state === 'running') {
        this._startKeepAlive();
        this._bumpKeepAliveIdle();
        return;
      }
      if (!this._ensureContext(e)) return;

      if (this.ctx && (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted')) {
        const targetCtx = this.ctx;
        try {
          const rp = targetCtx.resume();
          if (rp && typeof rp.then === 'function') {
            rp.then(() => {
              if (this.ctx === targetCtx && targetCtx.state === 'running') {
                this.isUnlocked = true;
                if (!this.isScrubbing) this.ensureAudible();
                this._flushPendingElements();
                this._startKeepAlive();
                this._bumpKeepAliveIdle();
                this._removeGestureListeners();
              }
            }).catch(() => {});
          }
        } catch (_) {}
      } else if (this.ctx && this.ctx.state === 'running') {
        this.isUnlocked = true;
        if (!this.isScrubbing) this.ensureAudible();
        this._flushPendingElements();
        this._startKeepAlive();
        this._bumpKeepAliveIdle();
        this._removeGestureListeners();
      }
    }

    _bindGestureUnlock() {
      if (this._gestureHandler) return;
      this._gestureHandler = (e) => {
        if (!e || !e.isTrusted) return;
        if (e.type === 'keydown' && ['Shift', 'Control', 'Alt', 'Meta', 'Tab', 'CapsLock'].includes(e.key)) return;
        this.unlock(e);
      };

      const opts = { passive: true, capture: true };
      ['click', 'mouseup', 'touchend', 'keydown', 'pointerdown', 'mousedown'].forEach(evt => {
        window.addEventListener(evt, this._gestureHandler, opts);
      });
    }

    _removeGestureListeners() {
      if (!this._gestureHandler) return;
      const opts = { passive: true, capture: true };
      ['click', 'mouseup', 'touchend', 'keydown', 'pointerdown', 'mousedown'].forEach(evt => {
        window.removeEventListener(evt, this._gestureHandler, opts);
      });
      this._gestureHandler = null;
    }

    _flushPendingElements() {
      if (!this.pendingMediaElements || this.pendingMediaElements.size === 0) return;
      this.pendingMediaElements.forEach(el => this.attachMediaElement(el));
      this.pendingMediaElements.clear();
    }

    _createImpulseResponse(decay = 1.5, factor = 2.0, targetCtx = null) {
      const ctx = targetCtx || this.ctx;
      if (!ctx) return null;
      const decayClamped = Math.max(0.2, Math.min(4.0, Number(decay) || 1.5));
      const expDecay = Math.max(0.5, Math.min(6.0, Number(factor) || 2.0));
      const sampleRate = ctx.sampleRate || 44100;
      const key = `${decayClamped.toFixed(1)}_${expDecay.toFixed(1)}_${sampleRate}`;
      if (this._impulseCache.has(key)) {
        return this._impulseCache.get(key);
      }
      const length = Math.max(1, Math.floor(sampleRate * decayClamped));
      const impulse = ctx.createBuffer(2, length, sampleRate);
      const left = impulse.getChannelData(0);
      const right = impulse.getChannelData(1);

      for (let i = 0; i < length; i++) {
        const f = Math.pow(1 - i / length, expDecay);
        left[i] = (Math.random() * 2 - 1) * f;
        right[i] = (Math.random() * 2 - 1) * f;
      }

      this._impulseCache.set(key, impulse);
      return impulse;
    }

    _createReverbNodeGroup(fx, targetCtx = null) {
      const ctx = targetCtx || this.ctx;
      if (!ctx) return null;
      const input = ctx.createGain();
      const output = ctx.createGain();
      const dryGain = ctx.createGain();
      const wetGain = ctx.createGain();
      const convolver = ctx.createConvolver();

      input.connect(dryGain);
      input.connect(convolver);
      convolver.connect(wetGain);
      dryGain.connect(output);
      wetGain.connect(output);

      let currentDecay = -1;

      const updateParams = (params) => {
        const decay = Math.max(0.2, Math.min(4.0, Number(params.decay) || 1.5));
        const mix = Math.max(0, Math.min(1, typeof params.mix === 'number' ? params.mix : 0.4));

        if (currentDecay !== decay) {
          currentDecay = decay;
          convolver.buffer = this._createImpulseResponse(decay, 2.0, ctx);
        }

        const now = ctx.currentTime || 0;
        dryGain.gain.cancelScheduledValues(now);
        dryGain.gain.setValueAtTime(1 - mix, now);

        wetGain.gain.cancelScheduledValues(now);
        wetGain.gain.setValueAtTime(mix, now);
      };

      updateParams(fx);

      return {
        input,
        output,
        updateParams,
        disconnect: () => {
          try { input.disconnect(); } catch (_) {}
          try { dryGain.disconnect(); } catch (_) {}
          try { wetGain.disconnect(); } catch (_) {}
          try { convolver.disconnect(); } catch (_) {}
          try { output.disconnect(); } catch (_) {}
        }
      };
    }

    _createDelayNodeGroup(fx, targetCtx = null) {
      const ctx = targetCtx || this.ctx;
      if (!ctx) return null;
      const input = ctx.createGain();
      const output = ctx.createGain();
      const dryGain = ctx.createGain();
      const wetGain = ctx.createGain();
      const delayNode = ctx.createDelay(2.0);
      const feedbackNode = ctx.createGain();

      input.connect(dryGain);
      input.connect(delayNode);
      delayNode.connect(wetGain);
      delayNode.connect(feedbackNode);
      feedbackNode.connect(delayNode);
      dryGain.connect(output);
      wetGain.connect(output);

      const updateParams = (params) => {
        const time = Math.max(0.01, Math.min(1.5, Number(params.time) || 0.3));
        const feedback = Math.max(0, Math.min(0.85, Number(params.feedback) || 0.3));
        const mix = Math.max(0, Math.min(1, typeof params.mix === 'number' ? params.mix : 0.35));

        const now = ctx.currentTime || 0;
        delayNode.delayTime.cancelScheduledValues(now);
        delayNode.delayTime.setValueAtTime(time, now);

        feedbackNode.gain.cancelScheduledValues(now);
        feedbackNode.gain.setValueAtTime(feedback, now);

        dryGain.gain.cancelScheduledValues(now);
        dryGain.gain.setValueAtTime(1 - mix * 0.5, now);

        wetGain.gain.cancelScheduledValues(now);
        wetGain.gain.setValueAtTime(mix, now);
      };

      updateParams(fx);

      return {
        input,
        output,
        updateParams,
        disconnect: () => {
          try { input.disconnect(); } catch (_) {}
          try { dryGain.disconnect(); } catch (_) {}
          try { wetGain.disconnect(); } catch (_) {}
          try { delayNode.disconnect(); } catch (_) {}
          try { feedbackNode.disconnect(); } catch (_) {}
          try { output.disconnect(); } catch (_) {}
        }
      };
    }

    createEffectsChain(targetCtx, audioEffects) {
      const ctx = targetCtx || this.ctx;
      if (!ctx) return null;
      const effects = Array.isArray(audioEffects) ? audioEffects.filter(fx => !fx.disabled) : [];
      if (effects.length === 0) return null;

      const input = ctx.createGain();
      const output = ctx.createGain();
      input.gain.setValueAtTime(1, ctx.currentTime || 0);
      output.gain.setValueAtTime(1, ctx.currentTime || 0);

      const activeFxChains = [];
      let lastNode = input;

      effects.forEach(fx => {
        if (fx.type === 'reverb') {
          const fxGroup = this._createReverbNodeGroup(fx, ctx);
          if (fxGroup) {
            lastNode.connect(fxGroup.input);
            lastNode = fxGroup.output;
            activeFxChains.push(fxGroup);
          }
        } else if (fx.type === 'delay') {
          const fxGroup = this._createDelayNodeGroup(fx, ctx);
          if (fxGroup) {
            lastNode.connect(fxGroup.input);
            lastNode = fxGroup.output;
            activeFxChains.push(fxGroup);
          }
        }
      });

      lastNode.connect(output);

      return {
        input,
        output,
        activeFxChains,
        disconnect: () => {
          try { input.disconnect(); } catch (_) {}
          activeFxChains.forEach(g => { try { g.disconnect(); } catch (_) {} });
          try { output.disconnect(); } catch (_) {}
        }
      };
    }

    attachMediaElement(mediaEl) {
      if (!mediaEl) return;
      this.knownMediaElements.add(mediaEl);
      if ('disableRemotePlayback' in mediaEl) {
        try { mediaEl.disableRemotePlayback = true; } catch (_) {}
      }
      try { mediaEl.setAttribute('disableremoteplayback', 'true'); } catch (_) {}
      try { mediaEl.setAttribute('playsinline', 'true'); } catch (_) {}
      try { mediaEl.playsInline = true; } catch (_) {}

      if (!mediaEl._hasMediaSessionSuppression) {
        mediaEl._hasMediaSessionSuppression = true;
        const suppress = () => {
          FishAudioEngine.suppressMediaSession();
        };
        mediaEl.addEventListener('play', suppress, { passive: true });
        mediaEl.addEventListener('playing', suppress, { passive: true });
      }

      if (!this.isUnlocked) {
        this.pendingMediaElements.add(mediaEl);
        return;
      }
      if (!this._ensureContext() || !this.masterGain) return;
      if (this.sources.has(mediaEl)) return;

      try {
        // Unmute mediaEl so audio reaches Web Audio API graph
        mediaEl.muted = false;

        const sourceNode = this.ctx.createMediaElementSource(mediaEl);
        const gainNode = this.ctx.createGain();
        gainNode.gain.setValueAtTime(1, this.ctx.currentTime);

        const fxInputNode = this.ctx.createGain();
        const fxOutputNode = this.ctx.createGain();
        fxInputNode.gain.setValueAtTime(1, this.ctx.currentTime);
        fxOutputNode.gain.setValueAtTime(1, this.ctx.currentTime);

        sourceNode.connect(gainNode);
        gainNode.connect(fxInputNode);
        fxInputNode.connect(fxOutputNode);
        fxOutputNode.connect(this.masterGain);

        this.sources.set(mediaEl, {
          sourceNode,
          gainNode,
          fxInputNode,
          fxOutputNode,
          activeFxChains: [],
          currentStructureKey: ''
        });
      } catch (err) {
        // In case of CORS or already connected media element
        mediaEl.muted = false;
      }
    }

    detachMediaElement(mediaEl) {
      this.knownMediaElements.delete(mediaEl);
      const entry = this.sources.get(mediaEl);
      if (entry) {
        try {
          entry.sourceNode.disconnect();
          entry.gainNode.disconnect();
          if (entry.fxInputNode) entry.fxInputNode.disconnect();
          if (entry.fxOutputNode) entry.fxOutputNode.disconnect();
          (entry.activeFxChains || []).forEach(g => {
            try { g.disconnect(); } catch (_) {}
          });
        } catch (_) {}
        this.sources.delete(mediaEl);
      }
    }

    applyAudioEffects(mediaEl, audioEffects) {
      const effects = Array.isArray(audioEffects) ? audioEffects : [];
      const enabledEffects = effects.filter(fx => !fx.disabled);
      if (enabledEffects.length === 0 && !this.sources.has(mediaEl)) {
        return;
      }
      if (!this.sources.has(mediaEl)) {
        this.attachMediaElement(mediaEl);
      }

      const entry = this.sources.get(mediaEl);
      if (!entry || !this.ctx || !entry.fxInputNode || !entry.fxOutputNode) return;

      const structureKey = enabledEffects.map(fx => `${fx.id}:${fx.type}`).join('|');

      if (entry.currentStructureKey !== structureKey) {
        try {
          entry.fxInputNode.disconnect();
        } catch (_) {}

        (entry.activeFxChains || []).forEach(nodeGroup => {
          try { nodeGroup.disconnect(); } catch (_) {}
        });
        entry.activeFxChains = [];

        if (enabledEffects.length === 0) {
          entry.fxInputNode.connect(entry.fxOutputNode);
          entry.currentStructureKey = structureKey;
          return;
        }

        let lastNode = entry.fxInputNode;
        enabledEffects.forEach(fx => {
          if (fx.type === 'reverb') {
            const fxGroup = this._createReverbNodeGroup(fx);
            lastNode.connect(fxGroup.input);
            lastNode = fxGroup.output;
            entry.activeFxChains.push(fxGroup);
          } else if (fx.type === 'delay') {
            const fxGroup = this._createDelayNodeGroup(fx);
            lastNode.connect(fxGroup.input);
            lastNode = fxGroup.output;
            entry.activeFxChains.push(fxGroup);
          }
        });

        lastNode.connect(entry.fxOutputNode);
        entry.currentStructureKey = structureKey;
      }

      let activeIdx = 0;
      enabledEffects.forEach(fx => {
        const fxGroup = entry.activeFxChains[activeIdx++];
        if (fxGroup && typeof fxGroup.updateParams === 'function') {
          fxGroup.updateParams(fx);
        }
      });
    }

    setElementGain(mediaEl, gain) {
      if (!mediaEl) return;
      if (mediaEl._suppressAudioUntil && Date.now() < mediaEl._suppressAudioUntil) {
        gain = 0;
      }
      const targetGain = Math.max(0, Math.min(2, typeof gain === 'number' ? gain : 1));
      const entry = this.sources.get(mediaEl);
      if (entry && entry.gainNode && this.ctx) {
        try {
          const curVal = entry.gainNode.gain.value;
          if (Math.abs(curVal - targetGain) > 0.002) {
            const now = this.ctx.currentTime;
            entry.gainNode.gain.cancelScheduledValues(now);
            if (targetGain === 0) {
              entry.gainNode.gain.setValueAtTime(0, now);
            } else {
              entry.gainNode.gain.setTargetAtTime(targetGain, now, 0.015);
            }
          }
        } catch (_) {}
      } else {
        try {
          if (Math.abs((mediaEl.volume || 0) - targetGain) > 0.01) {
            mediaEl.volume = Math.max(0, Math.min(1, targetGain));
          }
        } catch (_) {}
      }
    }

    startScrub() {
      this.isScrubbing = true;
      // Only ramp masterGain down when the AudioContext clock is actively running.
      // Scheduling a linearRampToValueAtTime(0, now + 0.015) on a suspended/interrupted
      // WebKit AudioContext leaves a deferred mute ramp at t=0.015s that silences playback
      // immediately after the context resumes!
      if (this.ctx && this.ctx.state === 'running' && this.masterGain && this.masterGain.gain) {
        try {
          const now = this.ctx.currentTime || 0;
          const cur = isFinite(this.masterGain.gain.value) ? Math.max(0, Math.min(1, this.masterGain.gain.value)) : 1;
          this.masterGain.gain.cancelScheduledValues(0);
          this.masterGain.gain.setValueAtTime(cur, now);
          this.masterGain.gain.linearRampToValueAtTime(0, now + 0.015);
        } catch (_) {}
      }
    }

    stopScrub() {
      this.isScrubbing = false;
      if (this.ctx && this.masterGain && this.masterGain.gain) {
        try {
          const now = this.ctx.currentTime || 0;
          this.masterGain.gain.cancelScheduledValues(0);
          if (this.ctx.state === 'running') {
            const cur = isFinite(this.masterGain.gain.value) ? Math.max(0, Math.min(1, this.masterGain.gain.value)) : 0;
            this.masterGain.gain.setValueAtTime(cur, now);
            this.masterGain.gain.linearRampToValueAtTime(1, now + 0.025);
          } else {
            this.masterGain.gain.setValueAtTime(1, now);
            this.masterGain.gain.value = 1;
          }
        } catch (_) {}
      }
    }

    _flattenPlayableLayers(layers, parentOffsetSec = 0, parentSpeed = 1.0, parentMuted = false, parentGain = 1.0, pixelsPerSecond = 80, parentLayer = null, parentWinStart = -Infinity, parentWinEnd = Infinity) {
      const isRoot = parentOffsetSec === 0 && parentSpeed === 1.0 && !parentMuted && parentGain === 1.0 && !parentLayer;
      const propsVer = (typeof window !== 'undefined' ? (window._layerPropsVersion | 0) : 0);
      const layersLen = Array.isArray(layers) ? layers.length : 0;
      if (isRoot && this._cachedFlatPlayableLayers && this._cachedLayersRef === layers && this._cachedLayersLen === layersLen && this._cachedPropsVersion === propsVer && this._cachedPps === pixelsPerSecond) {
        return this._cachedFlatPlayableLayers;
      }
      const result = [];
      (layers || []).forEach(layer => {
        if (layer.hidden) return;
        const isExplicitlyMuted = parentMuted || !!layer.isMuted || !!layer.muted;
        const rawSpeed = (layer.speed !== undefined && layer.speed !== 0) ? Number(layer.speed) : 1.0;
        const isReverse = (rawSpeed < 0) || !!(parentLayer && parentLayer.speed !== undefined && Number(parentLayer.speed) < 0);
        const isMuted = isExplicitlyMuted || isReverse;
        const layerSpeed = Math.abs(rawSpeed) || 1.0;
        const effectiveSpeed = parentSpeed * layerSpeed;
        const layerVol = (layer.volume !== undefined ? layer.volume : 1.0);
        const effectiveGain = parentGain * layerVol;

        const lStart = layer.startSec !== undefined ? layer.startSec : ((layer.startPx || 0) / pixelsPerSecond);
        const lDur = layer.durationSec !== undefined ? layer.durationSec : ((layer.widthPx || 400) / pixelsPerSecond);

        if (layer.type === 'video' || layer.type === 'audio') {
          const isParentRemap = !!(parentLayer && parentLayer.speedMode === 'time_remap');
          const rawRootStartSec = isParentRemap ? parentWinStart : (parentOffsetSec + (lStart / parentSpeed));
          const rawRootDurSec = isParentRemap ? (parentWinEnd - parentWinStart) : (lDur / parentSpeed);
          const rawRootEndSec = rawRootStartSec + rawRootDurSec;
          const rootStartSec = Math.max(parentWinStart, rawRootStartSec);
          const rootEndSec = Math.min(parentWinEnd, rawRootEndSec);
          if (rootEndSec <= rootStartSec) return;
          const rawSourceOffsetSec = layer.sourceOffsetSec || 0;
          const trimLeadSec = Math.max(0, rootStartSec - rawRootStartSec);
          const sourceOffsetSec = (isReverse || isParentRemap)
            ? rawSourceOffsetSec
            : (rawSourceOffsetSec + trimLeadSec * effectiveSpeed);
          result.push({
            layer,
            parentLayer,
            rootStartSec,
            rootDurSec: rootEndSec - rootStartSec,
            rootEndSec,
            rawRootStartSec,
            rawRootDurSec,
            rawRootEndSec,
            rawSourceOffsetSec,
            sourceOffsetSec,
            parentOffsetSec,
            parentSpeed,
            effectiveSpeed,
            signedSpeed: isReverse ? -effectiveSpeed : effectiveSpeed,
            isReverse,
            isExplicitlyMuted,
            isMuted,
            effectiveGain
          });
        } else if (layer.type === 'precomp' && Array.isArray(layer.layers)) {
          const precompVisStart = Math.max(parentWinStart, parentOffsetSec + (lStart / parentSpeed));
          const precompVisEnd = Math.min(parentWinEnd, parentOffsetSec + ((lStart + lDur) / parentSpeed));
          if (precompVisEnd <= precompVisStart) return;
          const precompRootStart = parentOffsetSec + (lStart / parentSpeed) - ((layer.sourceOffsetSec || 0) / effectiveSpeed);
          const nested = this._flattenPlayableLayers(layer.layers, precompRootStart, effectiveSpeed, isExplicitlyMuted, effectiveGain, pixelsPerSecond, layer, precompVisStart, precompVisEnd);
          nested.forEach(item => result.push(item));
        }
      });
      if (isRoot) {
        this._cachedLayersRef = layers;
        this._cachedLayersLen = layersLen;
        this._cachedPropsVersion = propsVer;
        this._cachedPps = pixelsPerSecond;
        this._cachedFlatPlayableLayers = result;
      }
      return result;
    }

    invalidateLayerCache() {
      this._cachedLayersRef = null;
      this._cachedLayersLen = -1;
      this._cachedPropsVersion = -1;
      this._cachedFlatPlayableLayers = null;
    }

    getMasterAudioTime(layers, currentSec, pixelsPerSecond = 80) {
      if (!layers || !layers.length) {
        this._masterAudioElement = null;
        return null;
      }
      const flatItems = this._flattenPlayableLayers(layers, 0, 1.0, false, 1.0, pixelsPerSecond);

      // Pass 1: Dedicated Audio Tracks (layer.type === 'audio')
      // Pure audio streams run on the soundcard hardware buffer with sub-ms jitter and zero video decode overhead.
      // They ALWAYS take precedence over video layers as the master clock.
      let masterItem = null;
      for (let i = 0; i < flatItems.length; i++) {
        const item = flatItems[i];
        const layer = item.layer;
        if (layer.type !== 'audio') continue;
        if (item.isMuted) continue;
        if (window.FishAudioScheduler && window.FishAudioScheduler.playing && window.FishAudioScheduler.handles(layer, item.parentLayer)) continue;
        if (layer.speedMode === 'time_remap' || (item.parentLayer && item.parentLayer.speedMode === 'time_remap')) continue;
        if (layer.keyframes && layer.keyframes.speed && layer.keyframes.speed.length > 0) continue;
        if (item.effectiveSpeed !== 1.0) continue;

        const media = window.getOrLoadLayerMedia ? window.getOrLoadLayerMedia(layer) : null;
        if (!media || !media.el) continue;
        const el = media.el;
        if (el.paused || el.seeking || el.readyState < 2) continue;
        if (el._suppressAudioUntil && Date.now() < el._suppressAudioUntil + 30) continue;

        masterItem = item;
        break;
      }

      // Pass 2: Fall back to Video Tracks (layer.type === 'video') only if NO dedicated audio layer is active
      if (!masterItem) {
        for (let i = 0; i < flatItems.length; i++) {
          const item = flatItems[i];
          const layer = item.layer;
          if (layer.type !== 'video') continue;
          if (item.isMuted || layer.muted || layer.volume === 0) continue;
          if (window.FishAudioScheduler && window.FishAudioScheduler.playing && window.FishAudioScheduler.handles(layer, item.parentLayer)) continue;
          if (layer.speedMode === 'time_remap' || (item.parentLayer && item.parentLayer.speedMode === 'time_remap')) continue;
          if (layer.keyframes && layer.keyframes.speed && layer.keyframes.speed.length > 0) continue;
          if (item.effectiveSpeed !== 1.0) continue;

          const media = window.getOrLoadLayerMedia ? window.getOrLoadLayerMedia(layer) : null;
          if (!media || !media.el) continue;
          const el = media.el;
          if (el.mozHasAudio === false) continue;
          if (el.paused || el.seeking || el.readyState < 2) continue;
          if (el._suppressAudioUntil && Date.now() < el._suppressAudioUntil + 30) continue;

          masterItem = item;
          break;
        }
      }

      if (!masterItem) {
        this._masterAudioElement = null;
        return null;
      }

      const item = masterItem;
      const layer = item.layer;
      const media = window.getOrLoadLayerMedia ? window.getOrLoadLayerMedia(layer) : null;
      const el = media.el;

      // Detect if audio element currentTime is stalled using wall-clock time (> 500ms)
      const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      if (el._lastReportedTime === undefined || Math.abs(el.currentTime - el._lastReportedTime) >= 0.0005) {
        el._lastReportedTime = el.currentTime;
        el._lastAdvanceWallTime = now;
      } else if (now - (el._lastAdvanceWallTime || now) > 500) {
        // Audio decoder is truly stalled for > 500ms — do not sync timeline to frozen clock
        this._masterAudioElement = null;
        return null;
      }

      // Interpolate smooth continuous time between discrete browser currentTime ticks
      // Capped at 40ms to prevent runaway phantom advance during any decoder lag
      const wallElapsedSec = Math.min(0.040, Math.max(0, (now - (el._lastAdvanceWallTime || now)) / 1000));
      const interpolatedTime = el._lastReportedTime + (wallElapsedSec * (el.playbackRate || 1.0));

      const startSec = item.rootStartSec;
      const endSec = item.rootEndSec;
      const timeInClip = interpolatedTime - (item.sourceOffsetSec || 0);

      // Guard against reporting time before audio element actually begins advancing
      if ((currentSec - startSec) > 0.03 && timeInClip <= 0.001) {
        this._masterAudioElement = null;
        return null;
      }

      let timelineSec = startSec + timeInClip;

      // Reject master audio sync only on massive jump across timeline (> 1.0s)
      if (Math.abs(timelineSec - currentSec) > 1.0) {
        el._lastMasterSec = null;
        this._masterAudioElement = null;
        return null;
      }

      // Master clock invariant: strictly monotonic forward advance during playback
      if (el._lastMasterSec !== undefined && el._lastMasterSec !== null) {
        if (timelineSec < el._lastMasterSec) {
          timelineSec = el._lastMasterSec;
        }
      }
      el._lastMasterSec = timelineSec;
      this._masterAudioElement = el;

      if (timelineSec >= startSec - 0.2 && timelineSec <= endSec + 0.3) {
        return timelineSec;
      }
      this._masterAudioElement = null;
      return null;
    }

    handleLoopReset(layers, targetSec, pixelsPerSecond = 80, actualSpeedRatio = 1.0) {
      this._masterAudioElement = null;
      const allKnownElements = new Set([...this.knownMediaElements, ...this.sources.keys()]);
      allKnownElements.forEach(el => {
        el._lastMasterSec = null;
        el._lastReportedTime = null;
        el._lastAdvanceWallTime = null;
        el._lastHardSeekTime = null;
        el._suppressAudioUntil = 0;
      });

      const flatItems = this._flattenPlayableLayers(layers, 0, 1.0, false, 1.0, pixelsPerSecond);
      flatItems.forEach(item => {
        const { layer, rootStartSec, rootEndSec, sourceOffsetSec, parentOffsetSec, parentSpeed } = item;
        if (window.FishAudioScheduler && window.FishAudioScheduler.playing && window.FishAudioScheduler.handles(layer, item.parentLayer)) return;
        const media = window.getOrLoadLayerMedia ? window.getOrLoadLayerMedia(layer) : null;
        if (!media || !media.el) return;
        const el = media.el;
        if (targetSec >= rootStartSec && targetSec < rootEndSec) {
          const clipTime = (targetSec - rootStartSec) * (parentSpeed || 1.0) + (sourceOffsetSec || 0) + (parentOffsetSec || 0);
          const targetElementSec = Math.max(0, clipTime);
          try {
            el.currentTime = targetElementSec;
          } catch (_) {}
        }
      });

      this.syncPlayback(layers, targetSec, pixelsPerSecond, actualSpeedRatio);
    }

    syncPlayback(layers, currentSec, pixelsPerSecond = 80, actualSpeedRatio = 1.0) {
      const nowWall = Date.now();
      if (!this._lastMediaSessionSuppressMs || (nowWall - this._lastMediaSessionSuppressMs > 1000)) {
        this._lastMediaSessionSuppressMs = nowWall;
        FishAudioEngine.suppressMediaSession();
      }
      if (this.ctx && this.ctx.state === 'closed') {
        this.recoverContext('closed-in-sync');
      }
      if (!this.isUnlocked) {
        if (this._hasUserActivation()) {
          this.unlock();
        }
      } else if (this.ctx && (this.ctx.state === 'suspended' || this.ctx.state === 'interrupted')) {
        if (this._hasUserActivation()) {
          try {
            const rp = this.ctx.resume();
            if (rp && typeof rp.catch === 'function') rp.catch(() => {});
          } catch (_) {}
        }
      }
      if (window.isTimelinePlaying && !window.isTimelineScrubbing && this.masterGain && this.masterGain.gain) {
        if (this.isScrubbing || this.masterGain.gain.value < 0.99) {
          this.ensureAudible();
        }
      }

      // Group active layers by their media element
      const activeElementTargets = new Map();
      const flatItems = this._flattenPlayableLayers(layers, 0, 1.0, false, 1.0, pixelsPerSecond);
      const compFps = (window.PreviewCacheManager && window.PreviewCacheManager.fps) || 60;
      const curCompFrame = Math.round(currentSec * compFps);
      const isCompCachedAhead = !!(
        window.PreviewCacheManager &&
        window.isPreviewCacheEnabled !== false &&
        window.PreviewCacheManager.hasFrame(curCompFrame) &&
        window.PreviewCacheManager.hasFrame(curCompFrame + 4)
      );

      flatItems.forEach(item => {
        const { layer, parentLayer, rootStartSec, rootEndSec, sourceOffsetSec, parentOffsetSec, parentSpeed, effectiveSpeed, isMuted, effectiveGain } = item;
        const sched = window.FishAudioScheduler;
        if (sched && sched.playing && sched.handles(layer, parentLayer)) {
          return; // Played sample-accurately by the Web Audio scheduler
        }
        const media = window.getOrLoadLayerMedia ? window.getOrLoadLayerMedia(layer) : null;
        if (!media || !media.el) return;

        const el = media.el;
        this.knownMediaElements.add(el);
        if (isMuted) {
          el.muted = true;
          if (this.sources.has(el)) {
            // Never disconnect an already-attached MediaElementAudioSourceNode on mute:
            // once createMediaElementSource() has been called, disconnecting it permanently
            // silences the element (it does not revert to native output and cannot be re-attached).
            this.applyAudioEffects(el, []);
            this.setElementGain(el, 0);
          }
          if (this.pendingMediaElements && this.pendingMediaElements.has(el)) {
            this.pendingMediaElements.delete(el);
          }
          return;
        } else {
          // Only attach to Web Audio API graph if layer has enabled audio effects.
          // Clean layers play natively to bypass WebKit AudioSourceProviderAVFObjC ring buffer underruns.
          // If already attached earlier, keep the source connected and bypass the FX chain cleanly.
          const hasFx = Array.isArray(layer.audioEffects) && layer.audioEffects.some(fx => !fx.disabled);
          if (hasFx) {
            this.attachMediaElement(el);
            this.applyAudioEffects(el, layer.audioEffects);
          } else if (this.sources.has(el)) {
            this.applyAudioEffects(el, []);
          }
        }

        if (currentSec >= rootStartSec && currentSec < rootEndSec) {
          const layerEvalTime = (parentOffsetSec === 0 && (parentSpeed || 1.0) === 1.0)
            ? currentSec
            : ((currentSec - parentOffsetSec) * (parentSpeed || 1.0));

          let effProps = null;
          let targetTime = 0;
          let currentSpeed = effectiveSpeed;
          let isFreezeOrReverse = false;

          if (layer.speedMode === 'time_remap') {
            effProps = (typeof window.getLayerEffectivePropsAtTime === 'function')
              ? window.getLayerEffectivePropsAtTime(layer, layerEvalTime)
              : null;
            const r0 = (effProps && effProps.timeRemap !== undefined) ? effProps.timeRemap : (layer.timeRemap || 0);
            targetTime = Math.max(0, r0);

            // Compute smooth central derivative dR/dt for true slow motion / fast motion speed
            const dt = 0.02;
            const t0 = Math.max(0, layerEvalTime - dt);
            const t1 = layerEvalTime + dt;
            const p0 = (typeof window.getLayerEffectivePropsAtTime === 'function')
              ? window.getLayerEffectivePropsAtTime(layer, t0) : null;
            const p1 = (typeof window.getLayerEffectivePropsAtTime === 'function')
              ? window.getLayerEffectivePropsAtTime(layer, t1) : null;
            const rPrev = (p0 && p0.timeRemap !== undefined) ? p0.timeRemap : r0;
            const rNext = (p1 && p1.timeRemap !== undefined) ? p1.timeRemap : r0;
            const slope = (t1 > t0) ? ((rNext - rPrev) / (t1 - t0)) : 1.0;

            if (slope <= 0.005) {
              isFreezeOrReverse = true;
              currentSpeed = 0.0625;
            } else {
              currentSpeed = Math.max(0.0625, Math.min(8.0, slope * (parentSpeed || 1.0)));
            }
          } else if (parentLayer && parentLayer.speedMode === 'time_remap') {
            // Nested inside a time-remapped precomposition
            const pEff = (typeof window.getLayerEffectivePropsAtTime === 'function')
              ? window.getLayerEffectivePropsAtTime(parentLayer, currentSec)
              : null;
            const pRemap0 = (pEff && pEff.timeRemap !== undefined) ? pEff.timeRemap : 0;
            
            const dt = 0.02;
            const t0 = Math.max(0, currentSec - dt);
            const t1 = currentSec + dt;
            const pEff0 = (typeof window.getLayerEffectivePropsAtTime === 'function')
              ? window.getLayerEffectivePropsAtTime(parentLayer, t0) : null;
            const pEff1 = (typeof window.getLayerEffectivePropsAtTime === 'function')
              ? window.getLayerEffectivePropsAtTime(parentLayer, t1) : null;
            const pRemapPrev = (pEff0 && pEff0.timeRemap !== undefined) ? pEff0.timeRemap : pRemap0;
            const pRemapNext = (pEff1 && pEff1.timeRemap !== undefined) ? pEff1.timeRemap : pRemap0;
            const parentSlope = (t1 > t0) ? ((pRemapNext - pRemapPrev) / (t1 - t0)) : 1.0;

            const childInnerSec = pRemap0;
            const childStart = layer.startSec !== undefined ? layer.startSec : ((layer.startPx || 0) / pixelsPerSecond);
            effProps = (typeof window.getLayerEffectivePropsAtTime === 'function')
              ? window.getLayerEffectivePropsAtTime(layer, childInnerSec)
              : null;
            const childSpeed = (effProps && effProps.speed !== undefined) ? effProps.speed : (layer.speed || 1.0);
            targetTime = Math.max(0, (sourceOffsetSec || 0) + (childInnerSec - childStart) * childSpeed);

            if (parentSlope <= 0.005) {
              isFreezeOrReverse = true;
              currentSpeed = 0.0625;
            } else {
              currentSpeed = Math.max(0.0625, Math.min(8.0, parentSlope * childSpeed));
            }
          } else {
            effProps = (typeof window.getLayerEffectivePropsAtTime === 'function')
              ? window.getLayerEffectivePropsAtTime(layer, layerEvalTime)
              : null;
            currentSpeed = (effProps && effProps.speed !== undefined)
              ? (effProps.speed * (parentSpeed || 1.0))
              : effectiveSpeed;
            if (currentSpeed < 0 || (layer.speed !== undefined && layer.speed < 0)) {
              isFreezeOrReverse = true;
              currentSpeed = 0.0625;
            }
            targetTime = (typeof window.getLayerIntegratedSpeedTime === 'function')
              ? window.getLayerIntegratedSpeedTime(layer, currentSec)
              : Math.max(0, (sourceOffsetSec || 0) + (currentSec - rootStartSec) * currentSpeed);
          }

          let currentVol = ((effProps && effProps.volume !== undefined)
            ? effProps.volume
            : (layer.volume !== undefined ? layer.volume : 1.0)) * (effectiveGain || 1.0);

          if (isFreezeOrReverse || isMuted) {
            currentVol = 0; // Mute audio on freeze frame, reverse, or muted video layer
          }

          this.setElementGain(el, currentVol);
          if (Array.isArray(layer.audioEffects) && layer.audioEffects.some(fx => !fx.disabled)) {
            this.applyAudioEffects(el, layer.audioEffects);
          }

          // Factor in timeline playback speed multiplier (e.g. 0.5x, 1.5x, 2.0x from timeline settings)
          const timelineSpeedMult = (typeof actualSpeedRatio === 'number' && actualSpeedRatio > 0)
            ? actualSpeedRatio
            : ((typeof window.timelinePlaybackSpeed === 'number' && window.timelinePlaybackSpeed > 0)
              ? window.timelinePlaybackSpeed
              : 1.0);

          const rates = window.VideoCompEngine.computePlaybackRates(el, currentSpeed, timelineSpeedMult, layer, isFreezeOrReverse);
          const { rawRate, tooFastForVideoEl, finalPlaybackRate, wantPreservePitch } = rates;
          const isVideoEl = el && el.tagName === 'VIDEO';

          if (isVideoEl && currentVol <= 0.0005 && !activeElementTargets.has(el)) {
            try { el.muted = true; } catch (_) {}
            return;
          }

          if (!activeElementTargets.has(el)) {
            activeElementTargets.set(el, {
              targetTime,
              currentSpeed: finalPlaybackRate,
              currentVol: tooFastForVideoEl ? 0 : currentVol,
              isFreezeOrReverse: isFreezeOrReverse || tooFastForVideoEl || (isVideoEl && currentVol <= 0.0005 && rawRate > 1.5),
              preservePitch: wantPreservePitch,
              isMuted: !!isMuted || tooFastForVideoEl
            });
          }
        }
      });

      // Play and synchronize active elements with rock-solid rate stability
      const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();

      activeElementTargets.forEach((info, el) => {
        const { targetTime, currentSpeed, currentVol, isFreezeOrReverse, preservePitch, isMuted } = info;
        window.VideoCompEngine.applyPitchPreserve(el, preservePitch);

        if (isFreezeOrReverse) {
          window.VideoCompEngine.stepOrPauseVideoElement(el, targetTime);
          return;
        }

        if (el.paused) {
          try {
            if (el._unmuteTimer) {
              clearTimeout(el._unmuteTimer);
              el._unmuteTimer = null;
            }
            el._unmute = null;
            el._suppressAudioUntil = 0;
            el._lastMasterSec = null;
            el._lastReportedTime = undefined;
            el._lastAdvanceWallTime = undefined;

            const maxSeek = (el.duration && !isNaN(el.duration) && el.duration > 0)
              ? Math.max(0, el.duration - 0.01)
              : Infinity;
            const clampedTarget = Math.min(Math.max(0, targetTime), maxSeek);
            if (Math.abs((el.currentTime || 0) - clampedTarget) > 0.08) {
              try {
                el.currentTime = clampedTarget;
              } catch (_) {}
            }
            try {
              el.muted = !!isMuted;
            } catch (_) {}
            this.setElementGain(el, isMuted ? 0 : currentVol);
            const targetRate = Math.max(0.0625, Math.min(8.0, currentSpeed));
            if (Math.abs((el.playbackRate || 1.0) - targetRate) > 0.002) {
              el.playbackRate = targetRate;
            }
            el._playStartPerfMs = nowMs;
            el._lastHardSeekTime = nowMs;
            el._lastRateSteerTime = nowMs;
            el._lastSteeredRate = targetRate;
            el._baseSpeed = targetRate;
            el._playStartTime = Date.now();
            el._lastPlaybackStopTime = clampedTarget;
            el.play().catch(() => {});
          } catch (_) {}
          return;
        }

        if (el._suppressAudioUntil && el._unmute) {
          el._unmute();
          el._unmute = null;
        }

        if (!el.seeking) {
          try {
            if (el.muted !== !!isMuted) {
              el.muted = !!isMuted;
            }
          } catch (_) {}
          const isMaster = (this._masterAudioElement === el);
          if (isMaster) {
            // Master clock element: runs freely on hardware soundcard clock.
            // Do NOT hard seek or steer rate during continuous playback, as the timeline is slaved to it!
            const safeSpeed = Math.max(0.0625, Math.min(8.0, currentSpeed || 1.0));
            if (Math.abs((el.playbackRate || safeSpeed) - safeSpeed) > 0.002) {
              try { el.playbackRate = safeSpeed; } catch (_) {}
            }
          } else {
            window.VideoCompEngine.correctPlaybackDrift(el, targetTime, currentSpeed, nowMs);
          }
        }
      });

      // Pause elements that have no active layer at currentSec
      const allKnownElements = new Set([...this.knownMediaElements, ...this.sources.keys()]);
      allKnownElements.forEach(el => {
        if (!activeElementTargets.has(el) && !el.paused) {
          try {
            el.preservesPitch = true;
            el.playbackRate = 1.0;
            el._lastPlaybackStopTime = el.currentTime;
            el._lastMasterSec = null;
            el._lastReportedTime = undefined;
            el._lastAdvanceWallTime = undefined;
            el.pause();
          } catch (_) {}
        }
      });
    }

    parkPlayback(layers, currentSec, pixelsPerSecond = 80) {
      if (!layers || !layers.length) return;
      if (window.isTimelinePlaying || (window.FishTemplateEditor && window.FishTemplateEditor.isPlaying)) {
        return;
      }
      const flatItems = this._flattenPlayableLayers(layers, 0, 1.0, false, 1.0, pixelsPerSecond);

      flatItems.forEach(item => {
        const { layer, rootStartSec, rootEndSec, sourceOffsetSec, effectiveSpeed, isMuted } = item;
        if (isMuted) return;
        const media = window.getOrLoadLayerMedia ? window.getOrLoadLayerMedia(layer) : null;
        if (!media || !media.el) return;

        const el = media.el;
        this.knownMediaElements.add(el);
        el._lastMasterSec = null;
        el._lastReportedTime = undefined;
        el._lastAdvanceWallTime = undefined;

        if (currentSec >= rootStartSec && currentSec < rootEndSec) {
          const speed = (effectiveSpeed > 0 ? effectiveSpeed : 1.0);
          const targetSeek = window.VideoCompEngine.computeLayerClipTime(layer, currentSec, rootStartSec, speed, sourceOffsetSec);
          window.VideoCompEngine.seekVideoElementCoalesced(el, targetSeek, false);
        }
      });
    }

    pauseAll() {
      if (window.FishAudioScheduler && typeof window.FishAudioScheduler.stop === 'function') {
        try { window.FishAudioScheduler.stop(); } catch (_) {}
      }
      const allElements = new Set([...this.knownMediaElements, ...this.sources.keys()]);
      allElements.forEach(el => {
        if (el) {
          try {
            el.preservesPitch = true;
            el.playbackRate = 1.0;
            el._lastRateSteerTime = 0;
            el._lastSteeredRate = 1.0;
            el._baseSpeed = 1.0;
            el._lastPlaybackStopTime = el.currentTime;
            el._lastMasterSec = null;
            el._lastReportedTime = undefined;
            el._lastAdvanceWallTime = undefined;
            if (!el.paused) el.pause();
          } catch (_) {}
        }
      });
      this.invalidateLayerCache();
      this._masterAudioElement = null;
      if (!window.isTimelineScrubbing) {
        this.ensureAudible();
      }
      if (this._needsLatencyReset && this._needsWebKitKeepAlive()) {
        // Release the bloated CoreAudio keep-alive stream on pause so the next Play starts on a fresh context
        this._stopKeepAlive();
      }
      FishAudioEngine.suppressMediaSession();
    }
  }

  window.FishAudioEngine = new FishAudioEngine();
})(window);
