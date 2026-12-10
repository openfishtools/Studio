/**
 * OpenFishTools Studio — Standalone-Exclusive MCP Bridge & Status Pill
 * Dormant in regular web browsers (zero UI, zero network requests).
 * Activates exclusively when OpenFishTools Studio Standalone registers a native
 * Tauri transport via `window.FishMCPBridge.registerTransport(transport)`.
 */
(function (global) {
  'use strict';

  const SESSION_STORAGE_KEY = 'oft_mcp_tab_session_id';
  const PAUSED_STORAGE_KEY = 'oft_mcp_paused';
  const MAX_LOG_ITEMS = 8;

  function detectPageKind() {
    const p = (typeof location !== 'undefined' && location.pathname) ? location.pathname.toLowerCase() : '';
    if (p.includes('desktop')) return 'desktop';
    if (p.includes('editor')) return 'editor';
    return 'index';
  }

  function getOrCreateSessionId() {
    try {
      let sid = sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (!sid) {
        sid = 'standalone_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
        sessionStorage.setItem(SESSION_STORAGE_KEY, sid);
      }
      return sid;
    } catch (_) {
      return 'standalone_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
    }
  }

  function getSavedPaused() {
    try { return sessionStorage.getItem(PAUSED_STORAGE_KEY) === '1'; } catch (_) { return false; }
  }

  function setSavedPaused(val) {
    try { sessionStorage.setItem(PAUSED_STORAGE_KEY, val ? '1' : '0'); } catch (_) {}
  }

  const StudioMCPBridge = {
    sessionId: getOrCreateSessionId(),
    state: 'disconnected', // 'disconnected' | 'connected' | 'busy'
    paused: getSavedPaused(),
    transport: null,
    activityLog: [],
    _uiMounted: false,
    _listenersBound: false,

    getSessionMeta(focused = false) {
      const ps = global.currentProjectState || null;
      return {
        sessionId: this.sessionId,
        page: detectPageKind(),
        projectId: ps ? (ps.id || '') : '',
        projectName: ps ? (ps.name || '') : '',
        url: typeof location !== 'undefined' ? location.href : '',
        paused: this.paused,
        focused: Boolean(focused)
      };
    },

    getEndpointUrl() {
      if (this.transport && typeof this.transport.endpointUrl === 'string' && this.transport.endpointUrl) {
        return this.transport.endpointUrl;
      }
      return 'http://127.0.0.1:3000/mcp';
    },

    registerTransport(transport) {
      if (this.transport && typeof this.transport.disconnect === 'function') {
        this.transport.disconnect();
      }
      this.transport = transport;
      if (!transport) return;

      this._ensureLifecycleListeners();
      if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', () => {
            this._mountStatusUI();
            this._syncUI();
          }, { once: true });
        } else {
          this._mountStatusUI();
        }
      }

      transport.onStateChange = (nextState) => {
        this.state = nextState;
        this._syncUI();
      };
      transport.onCommand = (req) => this._handleIncomingRequest(req);
      transport.connect(this.getSessionMeta(true));
      this._syncUI();
    },

    async _handleIncomingRequest(req) {
      if (!req || !req.reqId || !req.command) return;
      if (this.paused) {
        if (this.transport) {
          this.transport.sendResult({
            reqId: req.reqId,
            ok: false,
            error: 'MCP bridge is paused by user in Studio.'
          });
        }
        return;
      }

      const prevState = this.state;
      this.state = 'busy';
      this._syncUI();

      try {
        if (!global.FishMCPExecutor || typeof global.FishMCPExecutor.execute !== 'function') {
          throw new Error('FishMCPExecutor is not loaded on this page.');
        }
        const data = await global.FishMCPExecutor.execute(req.command, req.params || {});
        this._pushLog(req.command, true);
        if (this.transport) {
          await this.transport.sendResult({ reqId: req.reqId, ok: true, data });
        }
      } catch (err) {
        const msg = err && err.message ? err.message : String(err);
        this._pushLog(req.command, false, msg);
        if (this.transport) {
          await this.transport.sendResult({ reqId: req.reqId, ok: false, error: msg });
        }
      } finally {
        this.state = prevState === 'disconnected' ? 'connected' : prevState;
        this._syncUI();
      }
    },

    _pushLog(command, ok, errMsg = '') {
      const now = new Date();
      const t = now.toTimeString().slice(0, 8);
      this.activityLog.unshift({ command, ok, errMsg, time: t });
      if (this.activityLog.length > MAX_LOG_ITEMS) this.activityLog.pop();
      this._renderLogList();
    },

    setPaused(nextPaused) {
      this.paused = Boolean(nextPaused);
      setSavedPaused(this.paused);
      if (this.transport && typeof this.transport.sendHello === 'function') {
        this.transport.sendHello(this.getSessionMeta(true));
      }
      this._syncUI();
    },

    _mountStatusUI() {
      if (this._uiMounted || typeof document === 'undefined') return;
      const host =
        document.querySelector('.editor-header-right-actions') ||
        document.querySelector('.desktop-topbar-right') ||
        document.querySelector('.topbar-actions') ||
        null;
      if (!host) return;
      this._uiMounted = true;

      const pill = document.createElement('button');
      pill.type = 'button';
      pill.id = 'btn-mcp-status';
      pill.className = 'mcp-status-pill';
      pill.title = 'OpenFishTools Studio Standalone MCP';
      pill.setAttribute('aria-haspopup', 'dialog');
      pill.setAttribute('aria-expanded', 'false');
      pill.innerHTML = '<span class="mcp-status-dot" aria-hidden="true"></span><span>MCP</span>';
      host.insertBefore(pill, host.firstChild);

      const pop = document.createElement('div');
      pop.id = 'popover-mcp-status';
      pop.className = 'mcp-status-popover';
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-hidden', 'true');
      pop.innerHTML = `
        <div class="mcp-pop-head">
          <span class="mcp-pop-title"><span class="mcp-status-dot" id="mcp-pop-dot"></span> Studio MCP</span>
          <span class="mcp-pop-state" id="mcp-pop-state">Connecting...</span>
        </div>
        <div class="mcp-pop-meta" id="mcp-pop-meta">Endpoint: http://127.0.0.1:3000/mcp</div>
        <div class="mcp-pop-actions">
          <button type="button" class="mcp-pop-btn is-accent" id="btn-mcp-toggle-pause">Pause AI</button>
          <button type="button" class="mcp-pop-btn" id="btn-mcp-copy-url">Copy URL</button>
        </div>
        <div class="mcp-pop-log-title">Recent AI Activity</div>
        <div class="mcp-pop-log-list" id="mcp-pop-log-list">
          <div class="mcp-pop-log-item"><span>Waiting for AI commands...</span></div>
        </div>
      `;
      document.body.appendChild(pop);

      pill.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = !pop.classList.contains('is-open');
        pop.classList.toggle('is-open', willOpen);
        pop.setAttribute('aria-hidden', willOpen ? 'false' : 'true');
        pill.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      });

      document.addEventListener('click', (e) => {
        if (pop.classList.contains('is-open') && !pop.contains(e.target) && !pill.contains(e.target)) {
          pop.classList.remove('is-open');
          pop.setAttribute('aria-hidden', 'true');
          pill.setAttribute('aria-expanded', 'false');
        }
      });

      const pauseBtn = pop.querySelector('#btn-mcp-toggle-pause');
      if (pauseBtn) {
        pauseBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.setPaused(!this.paused);
        });
      }

      const copyBtn = pop.querySelector('#btn-mcp-copy-url');
      if (copyBtn) {
        copyBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          const url = this.getEndpointUrl();
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(url).catch(() => {});
          }
          if (typeof global.showToast === 'function') {
            global.showToast('MCP URL copied: ' + url, 'info', 2000);
          }
        });
      }

      this._syncUI();
    },

    _syncUI() {
      const pill = document.getElementById('btn-mcp-status');
      const stateEl = document.getElementById('mcp-pop-state');
      const pauseBtn = document.getElementById('btn-mcp-toggle-pause');
      const metaEl = document.getElementById('mcp-pop-meta');

      const effective = this.paused ? 'paused' : this.state;
      if (pill) {
        pill.classList.toggle('is-connected', effective === 'connected');
        pill.classList.toggle('is-busy', effective === 'busy');
        pill.classList.toggle('is-paused', effective === 'paused');
        pill.title = `Studio MCP (${effective}) — ${this.getEndpointUrl()}`;
      }
      if (stateEl) {
        stateEl.textContent = effective === 'connected' ? 'Connected'
          : (effective === 'busy' ? 'Running AI...'
            : (effective === 'paused' ? 'Paused' : 'Offline'));
      }
      if (pauseBtn) {
        pauseBtn.textContent = this.paused ? 'Resume AI' : 'Pause AI';
      }
      if (metaEl) {
        metaEl.textContent = `HTTP: ${this.getEndpointUrl()}`;
      }
    },

    _renderLogList() {
      const list = document.getElementById('mcp-pop-log-list');
      if (!list) return;
      if (this.activityLog.length === 0) {
        list.innerHTML = '<div class="mcp-pop-log-item"><span>Waiting for AI commands...</span></div>';
        return;
      }
      list.innerHTML = this.activityLog.map(item => `
        <div class="mcp-pop-log-item" title="${item.errMsg || item.command}">
          <span class="${item.ok ? '' : 'is-err'}">${item.ok ? '✓' : '✕'} ${item.command}</span>
          <span class="mcp-pop-log-time">${item.time}</span>
        </div>
      `).join('');
    },

    _ensureLifecycleListeners() {
      if (this._listenersBound) return;
      this._listenersBound = true;
      const syncMeta = (focused) => {
        if (this.transport && typeof this.transport.sendHello === 'function') {
          this.transport.sendHello(this.getSessionMeta(focused));
        }
      };
      window.addEventListener('focus', () => syncMeta(true));
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) syncMeta(true);
      });
      setTimeout(() => syncMeta(true), 1200);
      setTimeout(() => syncMeta(false), 3500);
    }
  };

  global.FishMCPBridge = StudioMCPBridge;
})(typeof window !== 'undefined' ? window : globalThis);
