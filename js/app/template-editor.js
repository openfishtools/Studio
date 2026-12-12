/**
 * FishTool Studio - Modular Template & Preset Editor Engine
 * Pure Flat & High Performance: 100% Theme Token Binding, No Blur, No Shadows
 */
(function() {
  'use strict';

  function formatTimeCS(sec) {
    const s = Math.max(0, parseFloat(sec) || 0);
    const mins = String(Math.floor(s / 60)).padStart(2, '0');
    const secs = String(Math.floor(s % 60)).padStart(2, '0');
    const cs = String(Math.floor((s % 1) * 100)).padStart(2, '0');
    return `${mins}:${secs}:${cs}`;
  }

  const TemplateEditor = {
    isOpen: false,
    isPlaying: false,
    currentTime: 0,
    duration: 5,
    activeSlotIndex: 0,
    slots: [],
    _rafId: null,
    _lastTime: 0,
    _isDraggingScrubber: false,
    _initialized: false,
    _elements: {},

    init() {
      if (this._initialized) return;
      this._buildDOM();
      this._bindEvents();
      this._initialized = true;
    },

    _buildDOM() {
      if (document.getElementById('template-editor-overlay')) return;

      const overlay = document.createElement('div');
      overlay.id = 'template-editor-overlay';
      overlay.className = 'template-editor-overlay';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-label', 'Template editor');

      overlay.innerHTML = `
        <div class="template-shell">
          <header class="template-topbar">
            <div class="template-topbar-inner">
              <button type="button" class="template-nav-btn" id="template-btn-back" title="Back to Projects" aria-label="Back to Projects">
                <i class='fticon fticon-back-to-projects-2' aria-hidden='true'></i>
              </button>
              <span class="template-topbar-title">Template editor</span>
              <button type="button" class="template-btn-next" id="template-btn-next">Next</button>
            </div>
          </header>

          <main class="template-body">
            <!-- Left / Player Section -->
            <section class="template-player-col">
              <!-- Video / Canvas Preview Area -->
              <div class="template-preview-box" id="template-preview-box">
                <canvas class="template-preview-canvas" id="template-preview-canvas" width="1280" height="720"></canvas>
                <div class="template-play-overlay" id="template-play-overlay">
                  <div class="template-play-icon">
                    <i class='fticon fticon-play' aria-hidden='true'></i>
                  </div>
                </div>

                <!-- Floating Background Removal Progress Widget (Single Morphing Element) -->
                <div class="preview-matting-widget hidden" id="template-matting-widget" role="button" tabindex="0" title="Background Removal Progress" aria-label="Background Removal Progress">
                  <div class="matting-widget-circle">
                    <svg class="preview-matting-ring-svg" viewBox="0 0 34 34">
                      <circle class="preview-matting-ring-track" cx="17" cy="17" r="13.5"/>
                      <circle class="preview-matting-ring-fill" id="template-matting-ring-fill" cx="17" cy="17" r="13.5"/>
                    </svg>
                    <span class="preview-matting-percent-text" id="template-matting-percent">0%</span>
                  </div>
                  <div class="matting-widget-expanded">
                    <div class="matting-widget-header">
                      <span class="matting-widget-title" id="template-matting-widget-title">Background Processing</span>
                      <button type="button" class="matting-widget-close" id="template-matting-widget-close" aria-label="Close">
                        <i class='fticon fticon-close' style='width:14px;height:14px;font-size:14px;line-height:1;' aria-hidden='true'></i>
                      </button>
                    </div>
                    <div class="matting-widget-list" id="template-matting-widget-list"></div>
                  </div>
                </div>
              </div>

              <!-- Scrubber & Timeline Section -->
              <div class="template-scrubber-section">
                <div class="template-scrubber-wrap" id="template-scrubber-wrap">
                  <div class="template-time-bubble" id="template-time-bubble">00:00:00</div>
                  <div class="template-scrubber-track" id="template-scrubber-track">
                    <div class="template-scrubber-media-range" id="template-scrubber-media-range"></div>
                    <div class="template-scrubber-fill" id="template-scrubber-fill"></div>
                    <div class="template-scrubber-thumb" id="template-scrubber-thumb">
                      <div class="template-thumb-groove"></div>
                      <div class="template-thumb-groove"></div>
                      <div class="template-thumb-groove"></div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <!-- Right / Replace Media Section -->
            <section class="template-replace-col">
              <div class="template-replace-header">
                <h2 class="template-replace-title">Replace media</h2>
                <span class="template-replace-count" id="template-replace-count">0 items</span>
              </div>
              <div class="template-media-grid" id="template-media-grid"></div>
              <div class="template-text-editor-panel" id="template-text-editor-panel" aria-hidden="true">
                <label class="template-text-editor-label" for="template-text-editor-input">Edit text</label>
                <textarea class="template-text-editor-input" id="template-text-editor-input" rows="2" placeholder="Enter text..."></textarea>
              </div>
            </section>
          </main>
        </div>

        <!-- Hidden file input for media / 3D replacement -->
        <input type="file" id="template-media-file-input" class="template-hidden-file-input" accept="image/*,video/*,.mp4,.png,.jpg,.jpeg,.webp,.mov" aria-hidden="true">

      `;

      document.body.appendChild(overlay);

      // Modular Popover for Next button (using universal js/popover.js)
      if (!document.getElementById('popover-template-next')) {
        const popoverEl = document.createElement('div');
        popoverEl.className = 'popover-card is-menu-popover export-popover-card';
        popoverEl.id = 'popover-template-next';
        popoverEl.setAttribute('role', 'dialog');
        popoverEl.setAttribute('aria-hidden', 'true');
        popoverEl.innerHTML = `
          <div class="popover-tail" aria-hidden="true"></div>
          <div class="popover-menu-list">
            <!-- 1. Open Timeline (at top per user requirement) -->
            <button type="button" class="popover-menu-item" id="btn-template-open-timeline" title="Open Timeline">
              <i class='fticon fticon-open-timeline' aria-hidden='true'></i>
              <span>Open Timeline</span>
            </button>
            <div class="popover-menu-divider"></div>
            <!-- 2. Export (triggers export popup drawer) -->
            <button type="button" class="popover-menu-item" id="btn-template-export" title="Export">
              <i class='fticon fticon-export' aria-hidden='true'></i>
              <span>Export</span>
            </button>
          </div>
        `;
        document.body.appendChild(popoverEl);
      }

      this._elements = {
        overlay,
        canvas: overlay.querySelector('#template-preview-canvas'),
        previewBox: overlay.querySelector('#template-preview-box'),
        playOverlay: overlay.querySelector('#template-play-overlay'),
        mattingWidget: overlay.querySelector('#template-matting-widget'),
        mattingPercent: overlay.querySelector('#template-matting-percent'),
        mattingRingFill: overlay.querySelector('#template-matting-ring-fill'),
        mattingList: overlay.querySelector('#template-matting-widget-list'),
        mattingClose: overlay.querySelector('#template-matting-widget-close'),
        scrubberWrap: overlay.querySelector('#template-scrubber-wrap'),
        scrubberTrack: overlay.querySelector('#template-scrubber-track'),
        mediaRange: overlay.querySelector('#template-scrubber-media-range'),
        scrubberFill: overlay.querySelector('#template-scrubber-fill'),
        scrubberThumb: overlay.querySelector('#template-scrubber-thumb'),
        timeBubble: overlay.querySelector('#template-time-bubble'),
        replaceCount: overlay.querySelector('#template-replace-count'),
        mediaGrid: overlay.querySelector('#template-media-grid'),
        textEditorPanel: overlay.querySelector('#template-text-editor-panel'),
        textEditorInput: overlay.querySelector('#template-text-editor-input'),
        fileInput: overlay.querySelector('#template-media-file-input'),
        btnBack: overlay.querySelector('#template-btn-back'),
        btnNext: overlay.querySelector('#template-btn-next')
      };
    },

    _hasUnfinishedLayers() {
      if (!window.FishBgRemovalEngine) return false;
      if (typeof window.FishBgRemovalEngine.hasPendingTasks === 'function' && window.FishBgRemovalEngine.hasPendingTasks()) {
        return true;
      }
      const activeTasks = window.FishBgRemovalEngine.getActiveTasks ? window.FishBgRemovalEngine.getActiveTasks() : [];
      if (activeTasks.some(t => !t.cancelled && t.status !== 'done')) {
        return true;
      }

      const state = window.currentProjectState;
      if (state && Array.isArray(state.layers)) {
        const checkLayers = (layers) => {
          for (let l of layers) {
            if (window.FishBgRemovalEngine.isLayerMattingActive(l)) {
              if (l.type === 'video') {
                if (activeTasks.some(t => t.layerId === l.id && !t.cancelled && t.status !== 'done')) return true;
              } else {
                const cutout = window.FishBgRemovalEngine.getPhotoCutout(l);
                if (!cutout) {
                  window.FishBgRemovalEngine.processLayer(l);
                  return true;
                }
              }
            }
            if (Array.isArray(l.layers) && checkLayers(l.layers)) return true;
          }
          return false;
        };
        if (checkLayers(state.layers)) return true;
      }
      return false;
    },

    _initMattingWidget() {
      const widget = this._elements.mattingWidget;
      const percentEl = this._elements.mattingPercent;
      const ringFill = this._elements.mattingRingFill;
      const list = this._elements.mattingList;
      const closeBtn = this._elements.mattingClose;

      if (!widget || !window.FishBgRemovalEngine) return;

      let isExpanded = false;

      const expandWidget = () => {
        if (isExpanded) return;
        isExpanded = true;
        widget.classList.add('is-expanded');
      };

      const collapseWidget = () => {
        isExpanded = false;
        widget.classList.remove('is-expanded');
      };

      widget.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!isExpanded) {
          expandWidget();
        }
      });

      if (closeBtn) {
        closeBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          if (hideTimeout) {
            clearTimeout(hideTimeout);
            hideTimeout = null;
          }
          collapseWidget();
          widget.classList.add('hidden');
        });
      }

      document.addEventListener('click', (e) => {
        if (isExpanded && !widget.contains(e.target)) {
          collapseWidget();
        }
      });

      let hideTimeout = null;

      const getAllActiveTasks = () => {
        const bgTasks = (window.FishBgRemovalEngine && typeof window.FishBgRemovalEngine.getActiveTasks === 'function')
          ? window.FishBgRemovalEngine.getActiveTasks().filter(t => !t.cancelled)
          : [];
        return bgTasks;
      };

      const updateUI = () => {
        const activeTasks = getAllActiveTasks();
        const inProgressTasks = activeTasks.filter(t => {
          return !t.cancelled && t.percent < 100 && t.status !== 'done' && t.status !== 'Ready' && !String(t.status).includes('100% Ready');
        });

        if (activeTasks.length === 0) {
          widget.classList.add('hidden');
          if (isExpanded) collapseWidget();
          return;
        }

        // If no tasks in progress and widget is already hidden, keep it hidden
        if (inProgressTasks.length === 0 && widget.classList.contains('hidden')) {
          return;
        }

        if (inProgressTasks.length === 0) {
          if (!hideTimeout) {
            hideTimeout = setTimeout(() => {
              collapseWidget();
              widget.classList.add('hidden');
              hideTimeout = null;
            }, 3000);
          }
        } else {
          if (hideTimeout) {
            clearTimeout(hideTimeout);
            hideTimeout = null;
          }
          widget.classList.remove('hidden');
        }

        const displayPct = inProgressTasks.length > 0
          ? Math.round(inProgressTasks.reduce((sum, t) => sum + (t.percent || 0), 0) / inProgressTasks.length)
          : 100;

        if (percentEl) {
          percentEl.textContent = `${displayPct}%`;
        }

        if (ringFill) {
          const circumference = 84.823;
          const offset = circumference * (1 - Math.max(0, Math.min(100, displayPct)) / 100);
          ringFill.style.strokeDashoffset = offset;
        }

        widget.title = `${activeTasks.length} task(s) (${displayPct}%) - Click to expand`;

        if (!list) return;
        list.innerHTML = '';

        activeTasks.forEach(task => {
          const row = document.createElement('div');
          row.className = 'matting-task-row';

          const isDone = (task.percent >= 100 || task.status === 'done' || task.status === 'Ready' || String(task.status).includes('100% Ready'));
          let statusText = '';

          if (task.status && task.status.startsWith('Downloading model')) {
            statusText = task.status;
          } else if (task.status === 'downloading_model') {
            statusText = 'Downloading model...';
          } else if (task.type === 'video') {
            statusText = task.status && task.status.includes('Waiting')
              ? task.status
              : (isDone ? 'Background Removed (100% Ready)' : `Removing BG: Frame ${task.currentFrame || 0}/${task.totalFrames || 0} (${task.percent || 0}%)`);
          } else {
            statusText = isDone ? 'Background Removed (100% Ready)' : `Processing (${task.percent || 0}%)`;
          }

          const actionHtml = isDone
            ? `<span class="matting-task-done-badge" style="color:var(--color-primary);font-size:12px;display:flex;align-items:center;" title="Complete">
                 <i class='fticon fticon-check' aria-hidden='true'></i>
               </span>`
            : `<button type="button" class="matting-task-cancel" title="Cancel" data-task-id="${task.id}">
                 <i class='fticon fticon-close' style='width:12px;height:12px;font-size:12px;line-height:1;' aria-hidden='true'></i>
               </button>`;

          row.innerHTML = `
            <div class="matting-task-meta">
              <span class="matting-task-name">${task.layerName || 'Media'}</span>
              ${actionHtml}
            </div>
            <div class="matting-task-status">${statusText}</div>
            <div class="matting-task-bar">
              <div class="matting-task-fill" style="width: ${isDone ? 100 : (task.percent || 0)}%;"></div>
            </div>
          `;

          const cancelBtn = row.querySelector('.matting-task-cancel');
          if (cancelBtn) {
            cancelBtn.addEventListener('click', (e) => {
              e.stopPropagation();
              if (window.FishBgRemovalEngine) {
                window.FishBgRemovalEngine.cancelTask(task.id);
              }
            });
          }

          list.appendChild(row);
        });

        // Trigger template preview render update
        if (this.isOpen) {
          this.renderFrame();
        }
      };

      if (window.FishBgRemovalEngine && typeof window.FishBgRemovalEngine.addProgressListener === 'function') {
        window.FishBgRemovalEngine.addProgressListener(updateUI);
      }
      updateUI();
    },

    _bindEvents() {
      const el = this._elements;
      if (!el.overlay) return;

      this._initMattingWidget();

      // Back button -> Navigate back to index.html (Projects hub)
      el.btnBack.addEventListener('click', () => {
        this.pause();
        window.location.href = 'index.html';
      });

      // Next button -> toggles popover-template-next anchored via js/popover.js
      el.btnNext.setAttribute('data-popover-placement', 'bottom');
      el.btnNext.addEventListener('click', (e) => {
        e.stopPropagation();
        this.pause();
        if (window.Popover) {
          window.Popover.toggle(el.btnNext, 'popover-template-next');
        }
      });

      // Popover menu items
      const btnOpenTimeline = document.getElementById('btn-template-open-timeline');
      if (btnOpenTimeline) {
        btnOpenTimeline.addEventListener('click', (e) => {
          e.preventDefault();
          if (window.Popover) window.Popover.close();
          this.close();
        });
      }

      const btnExport = document.getElementById('btn-template-export');
      if (btnExport) {
        btnExport.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (window.Popover) window.Popover.close(false);

          if (this._hasUnfinishedLayers()) {
            if (typeof window.showEditorToast === 'function') {
              window.showEditorToast('Please wait until all layers are processed');
            } else if (typeof window.showEffectsRackToast === 'function') {
              window.showEffectsRackToast('Please wait until all layers are processed');
            }
            return;
          }

          const exportBtn = document.getElementById('btn-editor-export');
          if (exportBtn) {
            exportBtn.click();
          } else if (typeof window.openExportOverlay === 'function') {
            window.openExportOverlay();
          }
        });
      }

      // Preview box click -> toggle play/pause
      el.previewBox.addEventListener('click', () => {
        if (window.isExporting) return;
        this.togglePlay();
      });

      // Space key to toggle play/pause while template editor is open
      window.addEventListener('keydown', (e) => {
        if (!this.isOpen) return;
        if (window.isExporting) return;
        if (e.target.closest('input, textarea, [contenteditable="true"]')) return;
        if (e.code === 'Space' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          this.togglePlay();
        }
      }, true);

      // Scrubber pointer events (fluid & constrained drag)
      const track = el.scrubberTrack;
      const wrap = el.scrubberWrap;

      const updateScrubFromPointer = (clientX) => {
        const rect = track.getBoundingClientRect();
        if (rect.width <= 0) return;
        const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
        this.seek(pct * this.duration);
      };

      wrap.addEventListener('pointerdown', (e) => {
        if (window.isExporting) return;
        e.preventDefault();
        this.pause();
        this._isDraggingScrubber = true;
        wrap.setPointerCapture(e.pointerId);
        updateScrubFromPointer(e.clientX);
      });

      wrap.addEventListener('pointermove', (e) => {
        if (!this._isDraggingScrubber) return;
        e.preventDefault();
        updateScrubFromPointer(e.clientX);
      });

      const stopScrub = (e) => {
        if (this._isDraggingScrubber) {
          this._isDraggingScrubber = false;
          try { wrap.releasePointerCapture(e.pointerId); } catch (_) {}
        }
      };

      wrap.addEventListener('pointerup', stopScrub);
      wrap.addEventListener('pointercancel', stopScrub);

      // File input change handler for media & 3D model replacement
      el.fileInput.addEventListener('change', async (e) => {
        const files = e.target.files;
        if (!files || files.length === 0) return;
        const slot = this.slots[this.activeSlotIndex];
        if (slot && slot.type === '3d_model') {
          await this._handle3DModelReplacement(files);
        } else {
          await this._handleFileReplacement(files[0]);
        }
        el.fileInput.value = '';
      });

      // Live inline text editor for replaceable text slots
      if (el.textEditorInput) {
        el.textEditorInput.addEventListener('input', () => {
          this._handleTextReplacement(el.textEditorInput.value, false);
        });
        el.textEditorInput.addEventListener('change', () => {
          this._handleTextReplacement(el.textEditorInput.value, true);
        });
      }

      // Keep scrubber bubble & thumb cleanly clamped when viewport resizes
      window.addEventListener('resize', () => {
        if (this.isOpen) this._updateScrubberUI();
      });
    },

    async open() {
      if (this.isOpen) return;
      this.init();
      const el = this._elements;
      if (!el.overlay) return;

      await this._collectReplaceableSlots();
      this._syncDuration();
      if (typeof window.pausePlayback === 'function') {
        try { window.pausePlayback(); } catch (_) {}
      }
      this._enterLightPlayback();
      this.currentTime = 0;
      this.isPlaying = false;
      window.isTimelinePlaying = false;
      if (this._rafId) {
        cancelAnimationFrame(this._rafId);
        this._rafId = null;
      }
      if (el.playOverlay) {
        el.playOverlay.classList.remove('is-hidden');
      }

      this._updatePreviewBoxAspect();
      this._renderMediaGrid();

      document.body.classList.add('is-template-editor-open');
      el.overlay.classList.add('is-open');
      this.isOpen = true;

      if (this.slots.length > 0) {
        this.selectSlot(0, false, true);
      } else {
        this._syncTextEditorPanel(null, false);
        this._updateScrubberUI();
        this.renderFrame();
      }
      requestAnimationFrame(() => this._updateScrubberUI());
    },

    close(fromPopstate = false) {
      if (!this.isOpen) return;
      this.pause();
      window.isTimelinePlaying = false;
      this._leaveLightPlayback();
      if (window.Popover && window.Popover.activePopover && window.Popover.activePopover.id === 'popover-template-next') {
        window.Popover.close(false);
      }
      const el = this._elements;
      el.overlay.classList.remove('is-open');
      document.body.classList.remove('is-template-editor-open');
      this.isOpen = false;

      // Sync back to editor timeline
      if (typeof window.seekTimelineToTime === 'function') {
        window.seekTimelineToTime(this.currentTime, true);
      }
      if (typeof window.redrawComposition === 'function') {
        window.redrawComposition('template-editor-close');
      }
    },

    _updatePreviewBoxAspect() {
      const el = this._elements;
      const state = window.currentProjectState || {};
      const aspect = state.aspectRatio || '16:9';
      let baseW = state._baseW || state.canvasWidth || 0;
      let baseH = state._baseH || state.canvasHeight || 0;
      if ((!baseW || !baseH) && typeof window.getProjectDimensions === 'function') {
        const dims = window.getProjectDimensions(state.resolution || '1080p', aspect);
        if (dims && dims[0] > 0 && dims[1] > 0) {
          baseW = dims[0];
          baseH = dims[1];
        }
      }
      if (!baseW || !baseH) {
        if (aspect === '9:16') { baseW = 720; baseH = 1280; }
        else if (aspect === '1:1') { baseW = 1080; baseH = 1080; }
        else if (aspect === '4:5') { baseW = 864; baseH = 1080; }
        else if (aspect === '4:3') { baseW = 1280; baseH = 960; }
        else { baseW = 1280; baseH = 720; }
      }
      const maxDim = 1280;
      const scale = Math.min(1, maxDim / Math.max(baseW, baseH));
      el.canvas.width = Math.max(64, Math.round(baseW * scale));
      el.canvas.height = Math.max(64, Math.round(baseH * scale));
    },

    _syncDuration() {
      let dur = 0;
      if (typeof window.getProjectTotalDuration === 'function') {
        dur = window.getProjectTotalDuration();
      } else if (window.currentProjectState && window.currentProjectState.duration) {
        dur = window.currentProjectState.duration;
      }
      if (!dur || dur <= 0) {
        (this.slots || []).forEach(s => {
          if (Array.isArray(s.occurrences) && s.occurrences.length > 0) {
            s.occurrences.forEach(occ => {
              const end = (occ.startSec || 0) + (occ.durationSec || 0);
              if (end > dur) dur = end;
            });
          } else {
            const end = (s.startSec || 0) + (s.durationSec || 0);
            if (end > dur) dur = end;
          }
        });
      }
      this.duration = Math.max(0.5, dur || 5);
      if (this._elements.timeTotal) {
        this._elements.timeTotal.textContent = formatTimeCS(this.duration);
      }
    },

    async _collectReplaceableSlots() {
      this.slots = [];
      const state = window.currentProjectState;
      if (!state) return;

      const pps = window.currentPixelsPerSecond || 80;

      // 1. Fetch Media Pool items from IndexedDB and in-memory cache
      let projectMedias = [];
      const projectId = state.id;
      if (projectId && window.FishDatabase && typeof window.FishDatabase.getProjectMedia === 'function') {
        try {
          projectMedias = (await window.FishDatabase.getProjectMedia(projectId)) || [];
        } catch (_) {
          projectMedias = [];
        }
      }
      if (window.FishDatabase && typeof window.FishDatabase.getAllMedia === 'function' && projectMedias.length === 0) {
        try {
          const allMedias = (await window.FishDatabase.getAllMedia()) || [];
          allMedias.forEach(m => {
            if (m && !projectMedias.some(x => x.id === m.id)) {
              projectMedias.push(m);
            }
          });
        } catch (_) {}
      }
      if (window._activeMediaMap && window._activeMediaMap instanceof Map) {
        window._activeMediaMap.forEach(item => {
          if (item && !projectMedias.some(m => m.id === item.id)) {
            projectMedias.push(item);
          }
        });
      }

      // Helper to clean names and remove copy/cut suffixes
      const cleanName = (str) => (str || '').replace(/\s*\((Copy|\d+)\)$/i, '').trim().toLowerCase();

      // Helper to match a layer to a Media Pool item
      const findMediaPoolItem = (layer) => {
        const lMediaId = layer.mediaId || layer.fillMediaId;
        if (lMediaId && window._activeMediaMap && window._activeMediaMap.has(lMediaId)) {
          return window._activeMediaMap.get(lMediaId);
        }
        if (!projectMedias || projectMedias.length === 0) return null;

        if (lMediaId) {
          const byId = projectMedias.find(m => m.id === lMediaId);
          if (byId) return byId;
        }

        const lDataUrl = layer.dataUrl || layer.fillMediaUrl;
        if (lDataUrl && typeof lDataUrl === 'string' && lDataUrl.length > 20) {
          const byUrl = projectMedias.find(m => m.dataUrl === lDataUrl || m.thumbUrl === lDataUrl);
          if (byUrl) return byUrl;
        }

        const lThumbUrl = layer.thumbUrl;
        if (lThumbUrl && typeof lThumbUrl === 'string' && lThumbUrl.length > 20) {
          const byThumb = projectMedias.find(m => m.thumbUrl === lThumbUrl || m.dataUrl === lThumbUrl);
          if (byThumb) return byThumb;
        }

        // Match by layer.sourceLayerId if sibling layer resolved to a media pool item (only if layer has no mediaId of its own)
        if (layer.sourceLayerId && !layer.mediaId && !layer.fillMediaId) {
          const sibling = (state.layers || []).find(l => l && l.id !== layer.id && (l.sourceLayerId === layer.sourceLayerId || l.id === layer.sourceLayerId));
          if (sibling && (sibling.mediaId || sibling.fillMediaId)) {
            const bySibId = projectMedias.find(m => m.id === (sibling.mediaId || sibling.fillMediaId));
            if (bySibId) return bySibId;
          }
        }

        // Clean filename match (e.g. photo.jpg)
        if (layer.name && typeof layer.name === 'string') {
          const cName = cleanName(layer.name);
          if (cName && cName !== 'image' && cName !== 'video' && cName !== 'media' && cName !== 'layer') {
            const byName = projectMedias.find(m => m && m.name && cleanName(m.name) === cName);
            if (byName) return byName;
          }
        }

        // Single media item fallback for that type
        const targetType = (layer.type === 'video' || (layer.dataUrl && /\.(mp4|webm|mov)(\?.*)?$/i.test(layer.dataUrl))) ? 'video' : 'image';
        const sameTypeMedias = projectMedias.filter(m => m.type === targetType);
        if (sameTypeMedias.length === 1) {
          return sameTypeMedias[0];
        }

        return null;
      };

      const traverse = (layers) => {
        if (!Array.isArray(layers)) return;
        layers.forEach((layer) => {
          // Audio and fixed template videos are strictly excluded from Replace Media
          if (layer.type === 'audio') return;
          if (layer.dataUrl && (layer.dataUrl.startsWith('data:audio') || /\.(mp3|wav|ogg|m4a|aac|flac)(\?.*)?$/i.test(layer.dataUrl))) return;
          if (layer.type === 'video' && !layer.isReplaceableSlot && !layer.mediaId) return;

          // 3D Model replaceable slot
          if (layer.shapeType === '3d_model' && layer.modelMediaId) {
            const startSec = layer.startSec !== undefined ? layer.startSec : ((layer.startPx || 0) / pps);
            const durSec = layer.durationSec !== undefined ? layer.durationSec : ((layer.widthPx || 320) / pps);
            const modelId = layer.modelMediaId;
            const poolItem = (window._activeMediaMap && window._activeMediaMap.get(modelId)) ||
              projectMedias.find(m => m && m.id === modelId) || null;
            const existing3DSlot = this.slots.find(s => s.type === '3d_model' && s.modelMediaId === modelId);
            if (existing3DSlot) {
              existing3DSlot.layerIds.push(layer.id);
              existing3DSlot.occurrences.push({ layerId: layer.id, startSec, durationSec: durSec });
              existing3DSlot.occurrences.sort((a, b) => a.startSec - b.startSec);
              existing3DSlot.startSec = existing3DSlot.occurrences[0].startSec;
              existing3DSlot.durationSec = existing3DSlot.occurrences.reduce((sum, o) => sum + o.durationSec, 0);
            } else {
              this.slots.push({
                layerId: layer.id,
                layerIds: [layer.id],
                sourceLayerId: layer.sourceLayerId || layer.id,
                sourceLayerIds: new Set([layer.sourceLayerId || layer.id, layer.id]),
                occurrences: [{ layerId: layer.id, startSec, durationSec: durSec }],
                mediaPoolId: modelId,
                mediaIds: new Set([modelId]),
                mediaUrls: new Set(),
                mediaId: modelId,
                modelMediaId: modelId,
                name: (poolItem && poolItem.name) || layer.name || '3D Model',
                type: '3d_model',
                thumbUrl: (poolItem && poolItem.thumbUrl) || '',
                dataUrl: '',
                startSec,
                durationSec: durSec
              });
            }
            if (Array.isArray(layer.layers)) traverse(layer.layers);
            return;
          }

          // Text replaceable slot
          if (layer.type === 'text') {
            const startSec = layer.startSec !== undefined ? layer.startSec : ((layer.startPx || 0) / pps);
            const durSec = layer.durationSec !== undefined ? layer.durationSec : ((layer.widthPx || 320) / pps);
            const txtVal = (layer.textProps && typeof layer.textProps.text === 'string')
              ? layer.textProps.text
              : (typeof layer.text === 'string' ? layer.text : (layer.name || 'Text'));
            const srcId = layer.sourceLayerId || layer.id;
            const existingTextSlot = this.slots.find(s =>
              s.type === 'text' && (s.sourceLayerId === srcId || (s.sourceLayerIds && s.sourceLayerIds.has(srcId)))
            );
            if (existingTextSlot) {
              existingTextSlot.layerIds.push(layer.id);
              existingTextSlot.sourceLayerIds.add(layer.id);
              existingTextSlot.occurrences.push({ layerId: layer.id, startSec, durationSec: durSec });
              existingTextSlot.occurrences.sort((a, b) => a.startSec - b.startSec);
              existingTextSlot.startSec = existingTextSlot.occurrences[0].startSec;
              existingTextSlot.durationSec = existingTextSlot.occurrences.reduce((sum, o) => sum + o.durationSec, 0);
            } else {
              this.slots.push({
                layerId: layer.id,
                layerIds: [layer.id],
                sourceLayerId: srcId,
                sourceLayerIds: new Set([srcId, layer.id]),
                occurrences: [{ layerId: layer.id, startSec, durationSec: durSec }],
                mediaPoolId: null,
                mediaIds: new Set(),
                mediaUrls: new Set(),
                mediaId: null,
                name: txtVal.trim() || layer.name || 'Text',
                textContent: txtVal,
                type: 'text',
                thumbUrl: '',
                dataUrl: '',
                startSec,
                durationSec: durSec
              });
            }
            if (Array.isArray(layer.layers)) traverse(layer.layers);
            return;
          }

          const isMedia = layer.type === 'image' || layer.fillType === 'media' || layer.isReplaceableSlot || (layer.type === 'video' && layer.mediaId);
          if (isMedia) {
            const startSec = layer.startSec !== undefined ? layer.startSec : ((layer.startPx || 0) / pps);
            const durSec = layer.durationSec !== undefined ? layer.durationSec : ((layer.widthPx || 320) / pps);
            let slotType = 'image';
            if (layer.type === 'video' || (layer.dataUrl && (layer.dataUrl.startsWith('data:video') || /\.(mp4|webm|mov)(\?.*)?$/i.test(layer.dataUrl)))) {
              slotType = 'video';
            }
            const defaultName = slotType === 'video' ? 'Video' : 'Image';

            // Resolve to Media Pool item if possible
            const poolItem = findMediaPoolItem(layer);
            if (poolItem) {
              if (!layer.mediaId) layer.mediaId = poolItem.id;
              if (!layer.dataUrl && poolItem.dataUrl) layer.dataUrl = poolItem.dataUrl;
              if (!layer.thumbUrl && poolItem.thumbUrl) layer.thumbUrl = poolItem.thumbUrl;
              if (!layer.name || layer.name === 'Image' || layer.name === 'Video') layer.name = poolItem.name;
            }

            const layerMediaId = layer.mediaId || layer.fillMediaId || (poolItem ? poolItem.id : null);
            const layerDataUrl = layer.dataUrl || layer.fillMediaUrl || (poolItem ? poolItem.dataUrl : '');
            const layerThumbUrl = layer.thumbUrl || (poolItem ? (poolItem.thumbUrl || poolItem.dataUrl) : '');
            const cLayerName = cleanName(layer.name);
            const isGenericName = !cLayerName || ['image', 'video', 'media', 'layer'].includes(cLayerName);

            // Check if this layer shares media with an already collected slot
            let matchedSlot = null;

            if (poolItem) {
              matchedSlot = this.slots.find(s => s.mediaPoolId === poolItem.id || (s.mediaIds && s.mediaIds.has(poolItem.id)));
            }

            // Match by sourceLayerId (cut / split pieces of the same clip)
            // STRICT: Only match if both cuts actually share the same media!
            if (!matchedSlot) {
              const srcId = layer.sourceLayerId || layer.id;
              matchedSlot = this.slots.find(s => {
                // If both slot and incoming layer have defined media identifiers and they differ, DO NOT MERGE!
                if (layerMediaId && s.mediaId && s.mediaId !== layerMediaId && (!s.mediaIds || !s.mediaIds.has(layerMediaId))) {
                  return false;
                }
                if (poolItem && s.mediaPoolId && s.mediaPoolId !== poolItem.id) {
                  return false;
                }
                if (layerDataUrl && s.dataUrl && layerDataUrl.length > 30 && s.dataUrl.length > 30 && s.dataUrl !== layerDataUrl) {
                  return false;
                }

                if (s.sourceLayerId && (s.sourceLayerId === srcId || s.sourceLayerId === layer.id || (layer.sourceLayerId && s.sourceLayerId === layer.sourceLayerId))) return true;
                if (s.sourceLayerIds && (s.sourceLayerIds.has(srcId) || (layer.sourceLayerId && s.sourceLayerIds.has(layer.sourceLayerId)) || s.sourceLayerIds.has(layer.id))) return true;
                if (s.layerIds && (s.layerIds.includes(srcId) || (layer.sourceLayerId && s.layerIds.includes(layer.sourceLayerId)) || s.layerIds.includes(layer.id))) return true;
                return false;
              });
            }

            if (!matchedSlot) {
              const hasMediaIdentifier = !!(layerMediaId || (layerDataUrl && layerDataUrl.length > 20) || (layerThumbUrl && layerThumbUrl.length > 20));
              if (hasMediaIdentifier) {
                matchedSlot = this.slots.find((s) => {
                  if (layerMediaId && s.mediaIds && s.mediaIds.has(layerMediaId)) return true;
                  if (layerDataUrl && s.mediaUrls && s.mediaUrls.has(layerDataUrl)) return true;
                  if (layerThumbUrl && s.mediaUrls && s.mediaUrls.has(layerThumbUrl)) return true;
                  if (layerMediaId && s.mediaId && s.mediaId === layerMediaId) return true;
                  if (layerDataUrl && s.dataUrl && s.dataUrl === layerDataUrl) return true;
                  if (layerThumbUrl && s.thumbUrl && s.thumbUrl === layerThumbUrl) return true;
                  return false;
                });
              }
            }

            // Fallback match by exact clean name & type if non-generic
            if (!matchedSlot && !isGenericName) {
              matchedSlot = this.slots.find(s => {
                if (!s.name) return false;
                return cleanName(s.name) === cLayerName && s.type === slotType;
              });
            }

            const srcId = layer.sourceLayerId || layer.id;

            if (matchedSlot) {
              // Group duplicate cut/layer into the existing slot
              matchedSlot.layerIds.push(layer.id);
              matchedSlot.sourceLayerIds = matchedSlot.sourceLayerIds || new Set();
              matchedSlot.sourceLayerIds.add(srcId);
              if (layer.sourceLayerId) matchedSlot.sourceLayerIds.add(layer.sourceLayerId);
              matchedSlot.sourceLayerIds.add(layer.id);

              matchedSlot.occurrences.push({
                layerId: layer.id,
                startSec: startSec,
                durationSec: durSec
              });
              matchedSlot.occurrences.sort((a, b) => a.startSec - b.startSec);
              matchedSlot.startSec = matchedSlot.occurrences[0].startSec;
              matchedSlot.durationSec = matchedSlot.occurrences.reduce((sum, o) => sum + o.durationSec, 0);

              if (poolItem && !matchedSlot.mediaPoolId) matchedSlot.mediaPoolId = poolItem.id;
              if (layerMediaId && matchedSlot.mediaIds) matchedSlot.mediaIds.add(layerMediaId);
              if (layerDataUrl && matchedSlot.mediaUrls) matchedSlot.mediaUrls.add(layerDataUrl);
              if (layerThumbUrl && matchedSlot.mediaUrls) matchedSlot.mediaUrls.add(layerThumbUrl);

              if (!matchedSlot.mediaId && layerMediaId) matchedSlot.mediaId = layerMediaId;
              if (!matchedSlot.dataUrl && layerDataUrl) matchedSlot.dataUrl = layerDataUrl;
              if (!matchedSlot.thumbUrl && layerThumbUrl) matchedSlot.thumbUrl = layerThumbUrl;
              if ((!matchedSlot.name || matchedSlot.name === 'Image' || matchedSlot.name === 'Video') && layer.name) {
                matchedSlot.name = layer.name;
              }
            } else {
              // Create new slot
              const mediaIds = new Set();
              if (layerMediaId) mediaIds.add(layerMediaId);
              if (poolItem) mediaIds.add(poolItem.id);

              const mediaUrls = new Set();
              if (layerDataUrl) mediaUrls.add(layerDataUrl);
              if (layerThumbUrl) mediaUrls.add(layerThumbUrl);
              if (poolItem && poolItem.dataUrl) mediaUrls.add(poolItem.dataUrl);
              if (poolItem && poolItem.thumbUrl) mediaUrls.add(poolItem.thumbUrl);

              const sourceLayerIds = new Set([srcId, layer.id]);
              if (layer.sourceLayerId) sourceLayerIds.add(layer.sourceLayerId);

              this.slots.push({
                layerId: layer.id,
                layerIds: [layer.id],
                sourceLayerId: srcId,
                sourceLayerIds: sourceLayerIds,
                occurrences: [{
                  layerId: layer.id,
                  startSec: startSec,
                  durationSec: durSec
                }],
                mediaPoolId: poolItem ? poolItem.id : null,
                mediaIds: mediaIds,
                mediaUrls: mediaUrls,
                mediaId: layerMediaId,
                name: (poolItem && poolItem.name) || layer.name || defaultName,
                type: (poolItem && poolItem.type) || slotType,
                thumbUrl: layerThumbUrl || layerDataUrl || (poolItem && (poolItem.thumbUrl || poolItem.dataUrl)) || '',
                dataUrl: layerDataUrl || (poolItem && poolItem.dataUrl) || '',
                startSec: startSec,
                durationSec: durSec,
                fillType: layer.fillType
              });
            }
          }
          if (Array.isArray(layer.layers)) {
            traverse(layer.layers);
          }
        });
      };

      traverse(state.layers || []);
    },

    _renderMediaGrid() {
      const grid = this._elements.mediaGrid;
      grid.innerHTML = '';

      if (this._elements.replaceCount) {
        this._elements.replaceCount.textContent = `${this.slots.length} ${this.slots.length === 1 ? 'item' : 'items'}`;
      }

      if (this.slots.length === 0) {
        grid.innerHTML = '<div class="template-media-empty">No replaceable media, 3D, or text layers found in this project.</div>';
        this._syncTextEditorPanel(null, false);
        return;
      }

      const escapeHtml = (str) => String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');

      this.slots.forEach((slot, idx) => {
        const isVideo = slot.type === 'video';
        const is3D = slot.type === '3d_model';
        const isText = slot.type === 'text';

        const card = document.createElement('div');
        card.className = 'template-media-card'
          + (idx === this.activeSlotIndex ? ' is-active' : '')
          + (isText ? ' is-text-card' : '');
        card.dataset.slotIndex = String(idx);
        card.setAttribute('role', 'button');
        card.setAttribute('tabindex', '0');
        card.setAttribute('aria-label', (isText ? 'Edit ' : 'Replace ') + slot.name);

        const typeIcon = is3D
          ? '<span class="template-card-badge-label">3D</span>'
          : (isText
            ? '<span class="template-card-badge-label">T</span>'
            : (isVideo
              ? '<i class="fticon fticon-icon-5" aria-hidden="true"></i>'
              : '<i class="fticon fticon-icon-6" aria-hidden="true"></i>'));

        const replaceSvg = '<i class="fticon fticon-icon-7" aria-hidden="true"></i>';

        let thumbHtml = '';
        if (isText) {
          thumbHtml = '<div class="template-card-text-preview"><span>' + escapeHtml(slot.textContent || slot.name || 'Text') + '</span></div>';
        } else if (slot.thumbUrl) {
          thumbHtml = '<img class="template-card-thumb" src="' + escapeHtml(slot.thumbUrl) + '" alt="' + escapeHtml(slot.name) + '" />';
        } else if (is3D) {
          thumbHtml = '<div class="template-card-fallback">3D</div>';
        } else {
          thumbHtml = '<div class="template-card-fallback">' + escapeHtml(slot.type.toUpperCase()) + '</div>';
        }

        const countBadge = (slot.occurrences && slot.occurrences.length > 1)
          ? ('<div class="template-card-badge-count" title="Used in ' + slot.occurrences.length + ' clips">' + slot.occurrences.length + 'x</div>')
          : '';

        const actionTitle = isText ? ('Edit ' + escapeHtml(slot.name)) : ('Replace ' + escapeHtml(slot.name));
        card.innerHTML = thumbHtml +
          '<div class="template-card-badge-type">' + typeIcon + '</div>' +
          countBadge +
          (isText ? '' : '<div class="template-card-replace-icon" role="button" tabindex="0" title="' + actionTitle + '" aria-label="' + actionTitle + '">' + replaceSvg + '</div>') +
          '<div class="template-card-duration">' + formatTimeCS(slot.durationSec) + '</div>';

        const replaceBtn = card.querySelector('.template-card-replace-icon');
        if (replaceBtn) {
          replaceBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.openMediaPicker(idx);
          });
          replaceBtn.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              this.openMediaPicker(idx);
            }
          });
        }

        card.addEventListener('click', () => {
          if (this.activeSlotIndex === idx) {
            if (isText) {
              this._syncTextEditorPanel(slot, true);
            } else {
              this.openMediaPicker(idx);
            }
          } else {
            this.selectSlot(idx, false, true);
          }
        });

        card.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (this.activeSlotIndex === idx) {
              if (isText) this._syncTextEditorPanel(slot, true);
              else this.openMediaPicker(idx);
            } else {
              this.selectSlot(idx, false, true);
            }
          }
        });

        grid.appendChild(card);
      });
    },

    openMediaPicker(idx) {
      if (idx !== undefined && idx !== null && idx >= 0 && idx < this.slots.length) {
        if (this.activeSlotIndex !== idx) {
          this.selectSlot(idx, false);
        }
      }
      const slot = this.slots[this.activeSlotIndex];
      if (slot && slot.type === 'text') {
        this._syncTextEditorPanel(slot, true);
        return;
      }
      if (this._elements.fileInput) {
        if (slot && slot.type === '3d_model') {
          this._elements.fileInput.accept = '.obj,.mtl,.fbx,.glb,.zip,image/*';
          this._elements.fileInput.multiple = true;
        } else {
          this._elements.fileInput.accept = 'image/*,video/*,.mp4,.png,.jpg,.jpeg,.webp,.mov';
          this._elements.fileInput.multiple = false;
        }
        this._elements.fileInput.value = '';
        this._elements.fileInput.click();
      }
    },

    _syncTextEditorPanel(slot, focusInput = false) {
      const panel = this._elements.textEditorPanel;
      const input = this._elements.textEditorInput;
      if (!panel || !input) return;
      if (slot && slot.type === 'text') {
        panel.classList.add('is-visible');
        panel.setAttribute('aria-hidden', 'false');
        const curVal = typeof slot.textContent === 'string' ? slot.textContent : (slot.name || '');
        if (input.value !== curVal) input.value = curVal;
        if (focusInput) {
          input.focus();
          input.select();
        }
      } else {
        panel.classList.remove('is-visible');
        panel.setAttribute('aria-hidden', 'true');
      }
    },

    _seekToSlotPreviewTime(slot, forceSeek = false) {
      if (!slot) return;
      const occurrences = (Array.isArray(slot.occurrences) && slot.occurrences.length > 0)
        ? slot.occurrences
        : [{ startSec: slot.startSec || 0, durationSec: slot.durationSec || 1 }];
      const cur = this.currentTime;
      const isInside = occurrences.some(o => {
        const st = Math.max(0, o.startSec || 0);
        const en = st + Math.max(0.05, o.durationSec || 0.5);
        return cur >= st + 0.01 && cur <= en - 0.01;
      });
      if (!forceSeek && isInside) return;
      const first = occurrences[0];
      const st = Math.max(0, first.startSec || 0);
      const dur = Math.max(0.05, first.durationSec || 0.5);
      const target = Math.min(this.duration, st + Math.min(dur * 0.35, 0.35));
      this.seek(target);
    },

    selectSlot(idx, triggerPicker = false, autoSeek = true) {
      if (idx < 0 || idx >= this.slots.length) return;
      this.activeSlotIndex = idx;

      const cards = this._elements.mediaGrid.querySelectorAll('.template-media-card');
      cards.forEach((c) => {
        c.classList.toggle('is-active', Number(c.dataset.slotIndex) === idx);
      });

      const slot = this.slots[idx];
      if (slot && this._elements.scrubberTrack && this.duration > 0) {
        const track = this._elements.scrubberTrack;
        track.querySelectorAll('.template-scrubber-media-range-extra').forEach(el => el.remove());

        const occurrences = (Array.isArray(slot.occurrences) && slot.occurrences.length > 0)
          ? slot.occurrences
          : [{ startSec: slot.startSec || 0, durationSec: slot.durationSec || 1 }];

        occurrences.forEach((occ, occIdx) => {
          const startSec = Math.max(0, occ.startSec !== undefined ? occ.startSec : 0);
          const durSec = Math.max(0.05, occ.durationSec !== undefined ? occ.durationSec : 1);
          const startPct = Math.max(0, Math.min(100, (startSec / this.duration) * 100));
          const widthPct = Math.max(0.5, Math.min(100 - startPct, (durSec / this.duration) * 100));

          if (occIdx === 0 && this._elements.mediaRange) {
            this._elements.mediaRange.style.left = startPct + '%';
            this._elements.mediaRange.style.width = widthPct + '%';
            this._elements.mediaRange.style.display = 'block';
          } else {
            const extraRange = document.createElement('div');
            extraRange.className = 'template-scrubber-media-range template-scrubber-media-range-extra';
            extraRange.style.left = startPct + '%';
            extraRange.style.width = widthPct + '%';
            extraRange.style.display = 'block';
            track.insertBefore(extraRange, this._elements.scrubberFill);
          }
        });
      }

      this._syncTextEditorPanel(slot, false);

      if (autoSeek && !this.isPlaying && slot) {
        this._seekToSlotPreviewTime(slot, false);
      } else {
        this.renderFrame();
      }

      if (triggerPicker) {
        this.openMediaPicker(idx);
      }
    },

    async _handle3DModelReplacement(files) {
      const slot = this.slots[this.activeSlotIndex];
      if (!slot || slot.type !== '3d_model' || !files || files.length === 0) return;
      if (typeof window.replace3DModelMediaItem !== 'function') {
        if (typeof window.showEditorToast === 'function') {
          window.showEditorToast('3D replacement is not available', 2400, 'error');
        }
        return;
      }

      const oldId = slot.modelMediaId || slot.mediaPoolId || slot.mediaId;
      const oldItem = (window._activeMediaMap && window._activeMediaMap.get(oldId)) || {
        id: oldId,
        projectId: window.currentProjectState ? window.currentProjectState.id : '',
        name: slot.name || '3D Model',
        type: '3d_model'
      };

      const newRecord = await window.replace3DModelMediaItem(oldItem, files);
      if (!newRecord) return;

      slot.modelMediaId = newRecord.id;
      slot.mediaPoolId = newRecord.id;
      slot.mediaId = newRecord.id;
      slot.name = newRecord.name || '3D Model';
      slot.thumbUrl = newRecord.thumbUrl || '';
      if (slot.mediaIds) {
        slot.mediaIds.clear();
        slot.mediaIds.add(newRecord.id);
      }

      const updateCardThumb = () => {
        const activeCard = this._elements.mediaGrid && this._elements.mediaGrid.children[this.activeSlotIndex];
        if (!activeCard) return;
        let imgEl = activeCard.querySelector('.template-card-thumb');
        let fb = activeCard.querySelector('.template-card-fallback');
        if (newRecord.thumbUrl) {
          if (fb) fb.remove();
          if (!imgEl) {
            imgEl = document.createElement('img');
            imgEl.className = 'template-card-thumb';
            activeCard.insertBefore(imgEl, activeCard.firstChild);
          }
          imgEl.src = newRecord.thumbUrl;
          imgEl.alt = slot.name;
        }
      };
      updateCardThumb();
      // Thumbnail capture in replace3DModelMediaItem finishes asynchronously; sync once ready
      setTimeout(() => {
        if (newRecord.thumbUrl && slot.thumbUrl !== newRecord.thumbUrl) {
          slot.thumbUrl = newRecord.thumbUrl;
          updateCardThumb();
        }
      }, 600);

      this.renderFrame();
    },

    _handleTextReplacement(newText, commitSave = false) {
      const slot = this.slots[this.activeSlotIndex];
      if (!slot || slot.type !== 'text') return;
      const state = window.currentProjectState;
      if (!state || !Array.isArray(state.layers)) return;

      const textVal = String(newText === undefined || newText === null ? '' : newText);
      const oldText = typeof slot.textContent === 'string' ? slot.textContent : '';
      const targetIds = new Set([
        ...(Array.isArray(slot.layerIds) ? slot.layerIds : []),
        ...(Array.isArray(slot.occurrences) ? slot.occurrences.map(o => o.layerId).filter(Boolean) : []),
        ...(slot.layerId ? [slot.layerId] : [])
      ]);

      const baseW = (state && state.canvasWidth > 0) ? state.canvasWidth : (this._elements.canvas ? this._elements.canvas.width : 0);
      const baseH = (state && state.canvasHeight > 0) ? state.canvasHeight : (this._elements.canvas ? this._elements.canvas.height : 0);

      const walkAndUpdateText = (layersArr) => {
        if (!Array.isArray(layersArr)) return;
        for (let i = 0; i < layersArr.length; i++) {
          const l = layersArr[i];
          if (!l) continue;
          if (l.type === 'text' && targetIds.has(l.id)) {
            if (!l.textProps) {
              l.textProps = (window.FishTextEngine && typeof window.FishTextEngine.getDefaultProps === 'function')
                ? window.FishTextEngine.getDefaultProps()
                : {};
            }
            l.textProps.text = textVal;
            if (!l.name || l.name === oldText || l.name === slot.name) {
              l.name = textVal.trim() || 'Text';
            }
            l._textDirty = true;
            l._text3dInvalGen = (l._text3dInvalGen || 0) + 1;
            if (l._textBufferCanvas) {
              l._textBufferCanvas._lastRenderKey = null;
            }
            l._textMbCanvas = null;
            if (window.Fish3DText && typeof window.Fish3DText.invalidateLayerMesh === 'function') {
              window.Fish3DText.invalidateLayerMesh(l);
            }
            if (window.FishTextEngine && typeof window.FishTextEngine.getNaturalSize === 'function') {
              const nat = window.FishTextEngine.getNaturalSize(l);
              const tx = (typeof l.transformScaleX === 'number' && !isNaN(l.transformScaleX) && l.transformScaleX > 0) ? l.transformScaleX : 1.0;
              const ty = (typeof l.transformScaleY === 'number' && !isNaN(l.transformScaleY) && l.transformScaleY > 0) ? l.transformScaleY : 1.0;
              l.scaleW = Math.round(nat.width * tx);
              l.scaleH = Math.round(nat.height * ty);
              l.mediaWidth = nat.width;
              l.mediaHeight = nat.height;
              if (baseW > 0 && baseH > 0) {
                l.normW = Math.abs(l.scaleW) / baseW;
                l.normH = Math.abs(l.scaleH) / baseH;
              }
            }
            if (typeof window.invalidateEffectivePropsCache === 'function') {
              window.invalidateEffectivePropsCache(l.id);
            }
            if (typeof window.invalidatePreviewCacheForLayer === 'function') {
              window.invalidatePreviewCacheForLayer(l);
            }
          }
          if (Array.isArray(l.layers)) walkAndUpdateText(l.layers);
        }
      };

      walkAndUpdateText(state.layers);

      slot.textContent = textVal;
      slot.name = textVal.trim() || 'Text';

      const activeCard = this._elements.mediaGrid && this._elements.mediaGrid.querySelector(`.template-media-card[data-slot-index="${this.activeSlotIndex}"]`);
      if (activeCard) {
        const previewSpan = activeCard.querySelector('.template-card-text-preview span');
        if (previewSpan) previewSpan.textContent = textVal || 'Text';
      }

      if (window.PreviewCacheManager) {
        if (typeof window.PreviewCacheManager.clearAll === 'function') window.PreviewCacheManager.clearAll('all');
        if (typeof window.PreviewCacheManager.clear === 'function') window.PreviewCacheManager.clear();
      }
      if (typeof window.invalidateEffectivePropsCache === 'function') {
        window.invalidateEffectivePropsCache();
      }
      this.renderFrame();

      if (commitSave) {
        if (typeof window.renderTimelineLayers === 'function') window.renderTimelineLayers();
        if (typeof window.redrawComposition === 'function') window.redrawComposition('template-text-replaced');
        if (typeof window.saveCurrentProjectLayers === 'function') window.saveCurrentProjectLayers();
      } else {
        clearTimeout(this._textSaveTimer);
        this._textSaveTimer = setTimeout(() => {
          if (typeof window.renderTimelineLayers === 'function') window.renderTimelineLayers();
          if (typeof window.saveCurrentProjectLayers === 'function') window.saveCurrentProjectLayers();
        }, 350);
      }
    },

    async _handleFileReplacement(file) {
      const slot = this.slots[this.activeSlotIndex];
      if (!slot) return;

      const state = window.currentProjectState;
      if (!state || !Array.isArray(state.layers)) return;

      const findLayerRecursive = (layers, id) => {
        if (!Array.isArray(layers)) return null;
        for (let l of layers) {
          if (l.id === id) return l;
          if (Array.isArray(l.layers)) {
            const found = findLayerRecursive(l.layers, id);
            if (found) return found;
          }
        }
        return null;
      };

      const occLayerIds = (Array.isArray(slot.occurrences) && slot.occurrences.length > 0)
        ? slot.occurrences.map(o => o.layerId).filter(Boolean)
        : [];
      const slotLayerIds = Array.isArray(slot.layerIds) ? slot.layerIds : [];
      const singleLayerId = slot.layerId ? [slot.layerId] : [];
      const allTargetIds = Array.from(new Set([...occLayerIds, ...slotLayerIds, ...singleLayerId]));

      const targetLayers = [];
      allTargetIds.forEach((id) => {
        const found = findLayerRecursive(state.layers, id);
        if (found && !targetLayers.includes(found)) targetLayers.push(found);
      });

      // Extra check: also grab any layers that share slot mediaId or dataUrl
      if (slot.mediaId || slot.dataUrl) {
        const checkExtraMatches = (layers) => {
          if (!Array.isArray(layers)) return;
          layers.forEach(l => {
            if (!targetLayers.includes(l)) {
              if (slot.mediaId && (l.mediaId === slot.mediaId || l.fillMediaId === slot.mediaId)) {
                targetLayers.push(l);
              } else if (slot.dataUrl && (l.dataUrl === slot.dataUrl || l.fillMediaUrl === slot.dataUrl)) {
                targetLayers.push(l);
              }
            }
            if (Array.isArray(l.layers)) checkExtraMatches(l.layers);
          });
        };
        checkExtraMatches(state.layers);
      }

      if (targetLayers.length === 0) return;

      const isVideoFile = file.type.startsWith('video/') || /\.(mp4|webm|mov|mkv)$/i.test(file.name);
      const isAudioFile = file.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac|flac)$/i.test(file.name);
      const isImageFile = file.type.startsWith('image/') || /\.(png|jpg|jpeg|webp|gif|svg)$/i.test(file.name);

      const dataUrl = await new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result || '');
        reader.onerror = () => resolve('');
        reader.readAsDataURL(file);
      });

      if (!dataUrl) return;

      const sharedNewMediaId = slot.mediaPoolId || slot.mediaId || ('med_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7));

      let mediaWidth = 1280;
      let mediaHeight = 720;
      let mediaDuration = null;
      let thumbUrl = '';
      let freshImg = null;

      if (isVideoFile) {
        await new Promise((resolve) => {
          const vid = document.createElement('video');
          vid.preload = 'auto';
          vid.muted = true;
          vid.onloadeddata = () => {
            mediaWidth = vid.videoWidth || 1280;
            mediaHeight = vid.videoHeight || 720;
            if (vid.duration) {
              mediaDuration = vid.duration;
            }
            // Capture thumbnail
            const c = document.createElement('canvas');
            c.width = 160;
            c.height = Math.round(160 * ((vid.videoHeight || 720) / (vid.videoWidth || 1280)));
            const ctx = c.getContext('2d');
            if (ctx) {
              ctx.drawImage(vid, 0, 0, c.width, c.height);
              thumbUrl = c.toDataURL('image/jpeg', 0.85);
            }
            resolve();
          };
          vid.onerror = () => resolve();
          vid.src = dataUrl;
        });
      } else if (isAudioFile) {
        await new Promise((resolve) => {
          const aud = new Audio();
          aud.preload = 'metadata';
          aud.onloadedmetadata = () => {
            if (isFinite(aud.duration) && aud.duration > 0) {
              mediaDuration = aud.duration;
            }
            resolve();
          };
          aud.onerror = () => resolve();
          aud.src = dataUrl;
        });
      } else {
        thumbUrl = dataUrl;
        freshImg = new Image();
        freshImg.crossOrigin = 'anonymous';
        await new Promise((resolve) => {
          freshImg.onload = () => {
            mediaWidth = freshImg.naturalWidth || 1280;
            mediaHeight = freshImg.naturalHeight || 720;
            resolve();
          };
          freshImg.onerror = () => resolve();
          freshImg.src = dataUrl;
        });
      }

      // Update all linked layers simultaneously
      targetLayers.forEach((layer) => {
        const oldKeys = [
          layer.id,
          layer.mediaId,
          layer.fillMediaId,
          layer.dataUrl,
          layer.thumbUrl,
          layer.fillMediaUrl,
          slot.mediaId,
          slot.mediaPoolId,
          slot.dataUrl,
          slot.thumbUrl
        ].filter(Boolean);

        // Detach old audio/media element if attached
        if (window.FishAudioEngine) {
          try {
            const oldEntry = window.layerMediaCache && (window.layerMediaCache.get(layer.id) || (layer.mediaId && window.layerMediaCache.get(layer.mediaId)));
            if (oldEntry && oldEntry.el) {
              window.FishAudioEngine.detachMediaElement(oldEntry.el);
              if (!oldEntry.el.paused) oldEntry.el.pause();
            }
          } catch (_) {}
        }

        // Clear all cached cutouts and video frame caches for old and current keys
        if (window.FishBgRemovalEngine) {
          window.FishBgRemovalEngine.clearLayerCutouts(layer);
          oldKeys.forEach(k => {
            window.FishBgRemovalEngine._photoCutoutCache.delete(k);
            window.FishBgRemovalEngine._videoFrameCache.delete(k);
          });
        }

        // Clear layerMediaCache
        if (window.layerMediaCache) {
          oldKeys.forEach(k => window.layerMediaCache.delete(k));
          window.layerMediaCache.delete(sharedNewMediaId);
        }

        // Reset layer cutout and cache properties
        delete layer._bgCutoutBitmap;
        delete layer._bgMaskCanvas;
        delete layer._bgSrcElement;
        delete layer._lastRenderedFrame;
        delete layer._lastFillRenderKey;
        if (layer._shapeBufferCanvas) {
          layer._shapeBufferCanvas._lastShapeKey = null;
        }

        layer.name = file.name || layer.name;
        layer.dataUrl = dataUrl;
        layer.mediaId = sharedNewMediaId;

        if (isVideoFile) {
          layer.type = 'video';
          layer.mediaWidth = mediaWidth;
          layer.mediaHeight = mediaHeight;
          if (mediaDuration && !layer.isDurationExplicit) {
            layer.mediaDuration = mediaDuration;
          }
          layer.thumbUrl = thumbUrl;
        } else if (isAudioFile) {
          layer.type = 'audio';
          layer.thumbUrl = '';
          delete layer.layers;
          delete layer._precompBufferCanvas;
          if (mediaDuration) {
            layer.mediaDuration = mediaDuration;
            if (!layer.isDurationExplicit) {
              layer.durationSec = mediaDuration;
              const pps = window.currentPixelsPerSecond || 80;
              layer.widthPx = Math.round(mediaDuration * pps);
            }
          }
          if (typeof window.getOrLoadLayerMedia === 'function') {
            const mediaEntry = window.getOrLoadLayerMedia(layer);
            if (mediaEntry && mediaEntry.el) {
              mediaEntry.el.src = dataUrl;
              mediaEntry.el.load();
            }
          }
        } else {
          layer.type = 'image';
          layer.thumbUrl = thumbUrl || dataUrl;
          layer.mediaWidth = mediaWidth;
          layer.mediaHeight = mediaHeight;
        }

        if (layer.fillType === 'media' || layer.type === 'shape') {
          layer.fillMediaUrl = dataUrl;
          layer.fillMediaName = file.name;
          layer.fillMediaId = sharedNewMediaId;
          layer._fillDirty = true;
          layer._fillMediaImg = freshImg;
        }

        // Seed layerMediaCache immediately so rendering has the new Image synchronously
        if (window.layerMediaCache && freshImg && !isVideoFile && !isAudioFile) {
          const freshEntry = {
            type: 'image',
            el: freshImg,
            poster: null,
            isReady: true,
            freezeCanvas: null,
            hasFreezeFrame: false
          };
          window.layerMediaCache.set(layer.id, freshEntry);
          window.layerMediaCache.set(sharedNewMediaId, freshEntry);
        }

        if (typeof window.invalidatePreviewCacheForLayer === 'function') {
          window.invalidatePreviewCacheForLayer(layer);
        }
        layer._text3dInvalGen = (layer._text3dInvalGen || 0) + 1;
        if (window.Fish3DText && typeof window.Fish3DText.invalidateLayerMesh === 'function') {
          window.Fish3DText.invalidateLayerMesh(layer);
        }

      });

      // Auto background removal for preset / template media replacement (deduplicated by footage)
      const queuedKeys = new Set();
      targetLayers.forEach((layer) => {
        if (window.FishBgRemovalEngine && window.FishBgRemovalEngine.isLayerMattingActive(layer)) {
          const sk = layer.mediaId || layer.dataUrl || layer.id;
          if (!queuedKeys.has(sk)) {
            queuedKeys.add(sk);
            window.FishBgRemovalEngine.processLayer(layer, true);
          }
        }
      });

      // Invalidate and clear global preview cache
      if (window.PreviewCacheManager) {
        if (typeof window.PreviewCacheManager.clearAll === 'function') window.PreviewCacheManager.clearAll('all');
        if (typeof window.PreviewCacheManager.clear === 'function') window.PreviewCacheManager.clear();
      }

      // Sync slot properties in memory
      slot.type = isVideoFile ? 'video' : (isAudioFile ? 'audio' : 'image');
      slot.thumbUrl = thumbUrl || (isAudioFile ? '' : dataUrl);
      slot.dataUrl = dataUrl;
      slot.mediaPoolId = sharedNewMediaId;
      slot.mediaId = sharedNewMediaId;
      slot.name = file.name;
      if (mediaDuration && (!slot.occurrences || slot.occurrences.length <= 1)) {
        slot.durationSec = mediaDuration;
      }

      if (slot.mediaIds) slot.mediaIds.add(sharedNewMediaId);
      if (slot.mediaUrls) {
        slot.mediaUrls.add(dataUrl);
        if (thumbUrl) slot.mediaUrls.add(thumbUrl);
      }

      const activeCard = this._elements.mediaGrid && this._elements.mediaGrid.querySelector(`.template-media-card[data-slot-index="${this.activeSlotIndex}"]`);
      if (activeCard) {
        const isAudio = slot.type === 'audio';
        const isVideo = slot.type === 'video';
        const typeBadge = activeCard.querySelector('.template-card-badge-type');
        if (typeBadge) {
          typeBadge.innerHTML = isAudio
            ? '<i class="fticon fticon-add-reverb-effect" aria-hidden="true"></i>'
            : (isVideo
              ? '<i class="fticon fticon-icon-5" aria-hidden="true"></i>'
              : '<i class="fticon fticon-icon-6" aria-hidden="true"></i>');
        }
        const durEl = activeCard.querySelector('.template-card-duration');
        if (durEl) {
          durEl.textContent = formatTimeCS(slot.durationSec);
        }
        let imgEl = activeCard.querySelector('.template-card-thumb');
        let fb = activeCard.querySelector('.template-card-fallback');
        if (isAudio) {
          if (imgEl) imgEl.remove();
          if (!fb) {
            fb = document.createElement('div');
            activeCard.insertBefore(fb, activeCard.firstChild);
          }
          fb.className = 'template-card-fallback template-card-audio-fallback';
          fb.title = slot.name;
          fb.innerHTML = `
            <i class="fticon fticon-track-audio" style="margin-bottom: 2px;width:22px;height:22px;font-size:22px;line-height:1;" aria-hidden="true"></i>
            <span style="max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 0.65rem;">${slot.name || 'AUDIO'}</span>
          `;
        } else {
          if (fb) fb.remove();
          if (!imgEl) {
            imgEl = document.createElement('img');
            imgEl.className = 'template-card-thumb';
            activeCard.insertBefore(imgEl, activeCard.firstChild);
          }
          imgEl.src = slot.thumbUrl;
        }
      }

      // Persist to Media Pool in IndexedDB and in-memory cache
      let arrayBuffer = null;
      try {
        if (file && typeof file.arrayBuffer === 'function') {
          arrayBuffer = await file.arrayBuffer();
        }
      } catch (_) {}

      const mediaItemToSave = {
        id: sharedNewMediaId,
        projectId: state.id,
        name: file.name,
        type: slot.type,
        mimeType: file.type || (slot.type === 'video' ? 'video/mp4' : (slot.type === 'audio' ? 'audio/mpeg' : 'image/jpeg')),
        size: file.size,
        dataUrl: dataUrl,
        blob: file,
        buffer: arrayBuffer,
        thumbUrl: thumbUrl || (slot.type === 'audio' ? '' : dataUrl),
        duration: mediaDuration || slot.durationSec || 5,
        width: mediaWidth || null,
        height: mediaHeight || null,
        updatedAt: new Date().toISOString()
      };

      if (window.FishDatabase && typeof window.FishDatabase.saveMedia === 'function') {
        try {
          await window.FishDatabase.saveMedia(mediaItemToSave);
        } catch (saveErr) {
          console.warn('[TemplateEditor] FishDatabase.saveMedia error:', saveErr);
        }
      }
      window._activeMediaMap = window._activeMediaMap || new Map();
      window._activeMediaMap.set(mediaItemToSave.id, mediaItemToSave);

      if (typeof window.refreshProjectMediaGrid === 'function') {
        try {
          window.refreshProjectMediaGrid();
        } catch (_) {}
      }

      // Persist to IndexedDB
      if (typeof window.saveCurrentProjectLayers === 'function') {
        await window.saveCurrentProjectLayers(true);
      }
      if (window.FishDatabase && state.id) {
        try {
          await window.FishDatabase.saveProject(state);
        } catch (_) {}
      }

      // Sync to editor timeline UI
      if (typeof window.renderTimelineLayers === 'function') {
        window.renderTimelineLayers();
      }

      // Redraw canvas
      if (typeof window.redrawComposition === 'function') {
        window.redrawComposition('template-media-replaced');
      }
      this.renderFrame();
    },

    seek(timeSec) {
      this.currentTime = Math.max(0, Math.min(this.duration, timeSec));
      this._updateScrubberUI();
      if (typeof window.seekTimelineToTime === 'function') {
        window.seekTimelineToTime(this.currentTime, true);
      }
      if (window.FishAudioEngine && !this.isPlaying) {
        const pps = window.currentPixelsPerSecond || 80;
        const layers = window.currentProjectState ? (window.currentProjectState.layers || []) : [];
        if (typeof window.FishAudioEngine.parkPlayback === 'function') {
          window.FishAudioEngine.parkPlayback(layers, this.currentTime, pps);
        }
      }
      this.renderFrame();
    },

    _updateScrubberUI() {
      const el = this._elements;
      const pct = this.duration > 0 ? Math.max(0, Math.min(100, (this.currentTime / this.duration) * 100)) : 0;
      const timeStr = formatTimeCS(this.currentTime);
      el.timeBubble.textContent = timeStr;
      el.scrubberFill.style.width = pct + '%';

      const trackW = el.scrubberTrack ? el.scrubberTrack.clientWidth : 0;
      if (trackW > 20) {
        const rawPx = (pct / 100) * trackW;
        const halfThumb = Math.max(8, (el.scrubberThumb ? el.scrubberThumb.offsetWidth : 16) / 2);
        const thumbPx = Math.max(halfThumb, Math.min(trackW - halfThumb, rawPx));
        el.scrubberThumb.style.left = thumbPx + 'px';

        const halfBubble = Math.max(36, (el.timeBubble ? el.timeBubble.offsetWidth : 74) / 2);
        const bubblePx = Math.max(halfBubble, Math.min(trackW - halfBubble, rawPx));
        el.timeBubble.style.left = bubblePx + 'px';
      } else {
        el.scrubberThumb.style.left = pct + '%';
        const clampedPct = Math.max(12, Math.min(88, pct));
        el.timeBubble.style.left = clampedPct + '%';
      }
    },

    togglePlay() {
      if (window.isExporting) return;
      if (this.isPlaying) {
        this.pause();
      } else {
        this.play();
      }
    },

    /**
     * Uncached "light" playback mode (same engine as the main timeline with Cache = Off):
     *  - no RAM preview cache reads/writes and no idle/lookahead baking workers while the template editor is open,
     *  - the Web Audio scheduler clock drives the playhead (picture and sound share one clock, no stutter after loop/seek).
     */
    _enterLightPlayback() {
      if (this._lightMode) return;
      this._lightMode = true;
      this._savedCacheEnabled = window.isPreviewCacheEnabled;
      window.isPreviewCacheEnabled = false;
      const pcm = window.PreviewCacheManager;
      if (pcm) {
        try { if (typeof pcm.setIdleCacheEnabled === 'function') pcm.setIdleCacheEnabled(false); } catch (_) {}
        try { if (typeof pcm.stopIdleWorker === 'function') pcm.stopIdleWorker(); } catch (_) {}
        try { if (typeof pcm.stopLookaheadWorker === 'function') pcm.stopLookaheadWorker(); } catch (_) {}
      }
    },

    _leaveLightPlayback() {
      if (!this._lightMode) return;
      this._lightMode = false;
      const prev = this._savedCacheEnabled;
      window.isPreviewCacheEnabled = prev;   // restores the user's own Cache setting (on/off/default)
      const pcm = window.PreviewCacheManager;
      if (pcm && prev !== false) {
        try { if (typeof pcm.setIdleCacheEnabled === 'function') pcm.setIdleCacheEnabled(true); } catch (_) {}
        try { if (typeof pcm.scheduleIdleCheck === 'function') pcm.scheduleIdleCheck(true); } catch (_) {}
      }
    },

    play() {
      if (window.isExporting) return;
      if (this.isPlaying) return;
      this._enterLightPlayback();
      this.isPlaying = true;
      window.isTimelinePlaying = true;
      if (this._elements.playOverlay) {
        this._elements.playOverlay.classList.add('is-hidden');
      }
      this._lastTime = performance.now();
      this._playTickCount = 0;
      this._lastTimelineSyncMs = 0;

      if (window.FishAudioEngine) {
        if (typeof window.FishAudioEngine.wakeForPlayback === 'function') {
          window.FishAudioEngine.wakeForPlayback();
        } else if (!window.FishAudioEngine.isUnlocked) {
          window.FishAudioEngine.unlock();
        }
      }

      if (this.currentTime >= this.duration - 0.05) {
        this.currentTime = 0;
      }

      const state = window.currentProjectState || {};
      const layers = state.layers || [];
      const pps = window.currentPixelsPerSecond || 80;
      const fps = Math.max(1, parseInt(state.fps, 10) || 60);
      const frameDuration = 1 / fps;

      // Prime Web Audio scheduler inside the user gesture (same call the main timeline makes)
      const sched = window.FishAudioScheduler;
      if (sched && typeof sched.start === 'function') {
        sched.start(layers, this.currentTime, pps, 1.0);
      }
      if (window.FishAudioEngine) {
        window.FishAudioEngine.syncPlayback(layers, this.currentTime, pps, 1.0);
      }

      const loop = (now) => {
        if (!this.isPlaying) return;
        try {
          if (document.hidden) {
            this._lastTime = now;
            this._rafId = requestAnimationFrame(loop);
            return;
          }

          const rawDeltaSec = (now - this._lastTime) / 1000;

          // Light on CPU/GPU: do not re-render faster than the project's frame rate (e.g. 30 fps content on a 60/120 Hz display)
          if (this._playTickCount > 0 && fps < 50 && rawDeltaSec < frameDuration * 0.72) {
            this._rafId = requestAnimationFrame(loop);
            return;
          }
          this._lastTime = now;

          if (rawDeltaSec > 1.0) {
            this._rafId = requestAnimationFrame(loop);
            return;
          }

          const effectiveDeltaSec = Math.min(0.25, rawDeltaSec);
          let nextSec = this.currentTime + effectiveDeltaSec;

          const curPps = window.currentPixelsPerSecond || 80;
          const curLayers = window.currentProjectState ? (window.currentProjectState.layers || []) : [];
          const audioSched = window.FishAudioScheduler;
          const schedRunning = !!(audioSched && audioSched.isClockRunning && audioSched.isClockRunning());
          let slaved = false;

          if (schedRunning) {
            // Web Audio clock (AudioContext time, output-latency compensated) drives the playhead
            const schedSec = audioSched.getTimelineSec();
            if (schedSec !== null && isFinite(schedSec)) {
              if (Math.abs(schedSec - nextSec) < 0.25) {
                nextSec = Math.max(this.currentTime, schedSec);
                slaved = true;
                audioSched.setRate(1.0);
              } else if (Math.abs(schedSec - nextSec) > 0.3 && (!this._lastReseekMs || now - this._lastReseekMs > 600)) {
                this._lastReseekMs = now;   // clock diverged (tab stall etc.): pull the audio back to the picture
                audioSched.seek(nextSec);
              }
            }
          } else if (window.FishAudioEngine && this._playTickCount > 3) {
            // Fallback (scheduler disabled / not decoded yet): legacy master-audio soft slewing
            const masterSec = window.FishAudioEngine.getMasterAudioTime(curLayers, this.currentTime, curPps);
            if (masterSec !== null && !isNaN(masterSec) && Number.isFinite(masterSec) && masterSec >= 0) {
              const drift = masterSec - nextSec;
              if (drift >= 0.060) {
                nextSec += Math.min(effectiveDeltaSec * 0.35, drift * 0.25);
              } else if (drift < -0.060 && drift > -0.80) {
                nextSec = this.currentTime + (effectiveDeltaSec * 0.85);
              }
            }
          }
          if (!slaved && window.FishAudioEngine) {
            window.FishAudioEngine._masterAudioElement = null;   // not slaved to audio: let drift correction own the sync
          }
          // Strict monotonic forward motion
          nextSec = Math.max(this.currentTime + (effectiveDeltaSec * 0.5), nextSec);

          if (nextSec >= this.duration) {
            nextSec = 0;
            this._lastTime = now;
            this._playTickCount = 0;
            if (audioSched && audioSched.playing) audioSched.seek(0);
            if (window.FishAudioEngine && typeof window.FishAudioEngine.handleLoopReset === 'function') {
              window.FishAudioEngine.handleLoopReset(curLayers, 0, curPps, 1.0);
            } else if (window.FishAudioEngine) {
              window.FishAudioEngine.syncPlayback(curLayers, 0, curPps, 1.0);
            }
          }

          this.currentTime = nextSec;
          this._updateScrubberUI();

          // Playhead globals are enough while playing (the frame is rendered with an explicit time below);
          // the heavy timeline DOM refresh only runs a few times per second instead of on every frame.
          window.currentPlaybackSec = nextSec;
          window.currentSec = nextSec;
          if (typeof window.seekTimelineToTime === 'function' && (now - this._lastTimelineSyncMs) > 250) {
            this._lastTimelineSyncMs = now;
            window.seekTimelineToTime(this.currentTime, false);
          }

          this._playTickCount++;
          if (window.FishAudioEngine) {
            window.FishAudioEngine.syncPlayback(curLayers, this.currentTime, curPps, 1.0);
          }

          this.renderFrame();
        } catch (err) {
          console.warn('Template playback loop error:', err);
        }

        this._rafId = requestAnimationFrame(loop);
      };

      this._rafId = requestAnimationFrame(loop);
    },

    pause() {
      if (!this.isPlaying) return;
      this.isPlaying = false;
      window.isTimelinePlaying = false;
      if (this._elements.playOverlay) {
        this._elements.playOverlay.classList.remove('is-hidden');
      }
      if (this._rafId) {
        cancelAnimationFrame(this._rafId);
        this._rafId = null;
      }

      if (window.FishAudioEngine) {
        window.FishAudioEngine.pauseAll();
        const pps = window.currentPixelsPerSecond || 80;
        const layers = window.currentProjectState ? (window.currentProjectState.layers || []) : [];
        if (typeof window.FishAudioEngine.parkPlayback === 'function') {
          window.FishAudioEngine.parkPlayback(layers, this.currentTime, pps);
        }
      }

      const layers = window.currentProjectState ? (window.currentProjectState.layers || []) : [];
      layers.forEach(layer => {
        if (layer.type === 'video' || layer.type === 'audio') {
          const media = window.getOrLoadLayerMedia ? window.getOrLoadLayerMedia(layer) : (window.layerMediaCache ? window.layerMediaCache.get(layer.mediaId || layer.id) : null);
          if (media && media.el && !media.el.paused) {
            try { media.el.pause(); } catch (_) {}
          }
        }
      });
    },

    renderFrame() {
      const canvas = this._elements.canvas;
      if (!canvas) return;
      const state = window.currentProjectState || {};

      if (typeof window.renderCanvasFrame === 'function') {
        window.renderCanvasFrame(
          canvas,
          state.bgColor || '#000000',
          canvas.width,
          canvas.height,
          'template-frame',
          this.currentTime
        );
      } else {
        // Fallback: draw from editor canvas
        const srcCanvas = document.getElementById('editor-active-canvas');
        if (srcCanvas) {
          const ctx = canvas.getContext('2d');
          if (ctx) ctx.drawImage(srcCanvas, 0, 0, canvas.width, canvas.height);
        }
      }
    }
  };

  window.FishTemplateEditor = TemplateEditor;

  // Auto-initialize when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => TemplateEditor.init());
  } else {
    TemplateEditor.init();
  }
})();