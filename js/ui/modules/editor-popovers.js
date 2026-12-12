/**
 * OpenFishTools Studio - Shared Editor Popovers & Context Menus UI
 * Shared UI module mounted once for both editor.html and desktop.html.
 * Edit this file to update the UI across mobile and desktop editors simultaneously.
 */
(function (global) {
  'use strict';

  const BLOCKS = [
    { id: "popover-extensions", html: `<div class="popover-card is-extensions-popover" id="popover-extensions" role="dialog" aria-hidden="true" data-popover-placement="top" aria-label="Extensions">
    <div class="popover-tail" aria-hidden="true"></div>
    <div class="popover-header">
      <div class="popover-header-title-box">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
          <path d="M20.5 11H19V7c0-1.1-.9-2-2-2h-4V3.5C13 2.12 11.88 1 10.5 1S8 2.12 8 3.5V5H4c-1.1 0-1.99.9-1.99 2v3.8H3.5c1.49 0 2.7 1.21 2.7 2.7s-1.21 2.7-2.7 2.7H2V20c0 1.1.9 2 2 2h3.8v-1.5c0-1.49 1.21-2.7 2.7-2.7s2.7 1.21 2.7 2.7V22H17c1.1 0 2-.9 2-2v-4h1.5c1.38 0 2.5-1.12 2.5-2.5s-1.12-2.5-2.5-2.5z"/>
        </svg>
        <span class="popover-title">Extensions</span>
      </div>
    </div>
    <div class="popover-body extension-popover-body" id="popover-extension-body">
      <div class="extension-empty-state" id="mobile-extension-empty">
        <div class="extension-empty-icon-box">
          <svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor" opacity="0.4">
            <path d="M20.5 11H19V7c0-1.1-.9-2-2-2h-4V3.5C13 2.12 11.88 1 10.5 1S8 2.12 8 3.5V5H4c-1.1 0-1.99.9-1.99 2v3.8H3.5c1.49 0 2.7 1.21 2.7 2.7s-1.21 2.7-2.7 2.7H2V20c0 1.1.9 2 2 2h3.8v-1.5c0-1.49 1.21-2.7 2.7-2.7s2.7 1.21 2.7 2.7V22H17c1.1 0 2-.9 2-2v-4h1.5c1.38 0 2.5-1.12 2.5-2.5s-1.12-2.5-2.5-2.5z"/>
          </svg>
        </div>
        <span class="extension-empty-title">Extensions</span>
        <span class="extension-empty-desc">No extensions loaded yet. Installed cards and tools will appear here.</span>
      </div>
      <div class="extension-card-list" id="mobile-extension-card-list">
        <!-- Dynamically populated cards -->
      </div>
    </div>
  </div>` },
    { id: "popover-layer-attributes", html: `<div class="popover-card is-attributes-popover" id="popover-layer-attributes" role="dialog" aria-hidden="true">
    <div class="popover-tail" aria-hidden="true"></div>
    <div class="attributes-speed-audio-row" id="attr-speed-audio-row"></div>
    <div class="attributes-toggle-grid" id="attr-toggle-grid">
      <!-- Dynamically populated toggle buttons -->
    </div>
    <div class="attributes-popover-footer">
      <button type="button" class="attr-action-btn" id="attr-btn-action">Copy</button>
    </div>
  </div>` },
    { id: "popover-environment-media-pool", html: `<div class="popover-card is-env-media-popover" id="popover-environment-media-pool" role="dialog" aria-hidden="true" aria-label="Environment Media Pool">
    <div class="popover-tail" aria-hidden="true"></div>
    <div class="env-popover-header">
      <span class="env-popover-title" id="env-popover-title">Environment Map</span>
    </div>
    <div class="segmented-switch is-pill env-popover-tabs" id="env-popover-tabs" role="tablist" aria-label="Environment Source">
      <button type="button" class="segmented-switch-item is-active" data-env-tab="presets" role="tab" aria-selected="true">
        <span class="category-label">Default</span>
      </button>
      <button type="button" class="segmented-switch-item" data-env-tab="media" role="tab" aria-selected="false">
        <span class="category-label">Media Pool</span>
      </button>
    </div>
    <div class="fill-media-pool-grid env-media-pool-grid" id="env-media-pool-grid">
      <!-- Populated dynamically by renderEnvironmentMediaPool() -->
    </div>
    <input type="file" id="env-media-file-input" class="is-sr-file-input" accept="image/*,.png,.jpg,.jpeg,.webp">
  </div>` },
    { id: "popover-slot-gradient", html: `<div class="popover-card is-slot-gradient-popover" id="popover-slot-gradient" role="dialog" aria-hidden="true" aria-label="Slot Gradient Fill">
    <div class="popover-tail" aria-hidden="true"></div>
    <div class="env-popover-header">
      <span class="env-popover-title">Slot Gradient</span>
    </div>
    <div class="fill-grad-card is-popover-grad-card">
      <div class="fill-grad-types-bar" id="slot-grad-types-bar" role="tablist">
        <button type="button" class="fill-grad-type-btn is-active" data-grad-type="linear" title="Linear Gradient" aria-label="Linear">
          <svg viewBox="0 0 32 22">
            <defs>
              <linearGradient id="svg-slot-grad-lin-btn" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stop-color="#000000"/>
                <stop offset="100%" stop-color="#ffffff"/>
              </linearGradient>
            </defs>
            <rect x="1" y="1" width="30" height="20" rx="3" fill="url(#svg-slot-grad-lin-btn)" stroke="currentColor" stroke-width="1"/>
          </svg>
        </button>
        <button type="button" class="fill-grad-type-btn" data-grad-type="radial" title="Radial Gradient" aria-label="Radial">
          <svg viewBox="0 0 32 22">
            <defs>
              <radialGradient id="svg-slot-grad-rad-btn" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stop-color="#000000"/>
                <stop offset="100%" stop-color="#ffffff"/>
              </radialGradient>
            </defs>
            <rect x="1" y="1" width="30" height="20" rx="3" fill="url(#svg-slot-grad-rad-btn)" stroke="currentColor" stroke-width="1"/>
          </svg>
        </button>
        <button type="button" class="fill-grad-type-btn" data-grad-type="sweep" title="Sweep Gradient" aria-label="Sweep">
          <svg viewBox="0 0 32 22">
            <defs>
              <linearGradient id="svg-slot-grad-swp-btn" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stop-color="#000000"/>
                <stop offset="50%" stop-color="#888888"/>
                <stop offset="100%" stop-color="#ffffff"/>
              </linearGradient>
            </defs>
            <rect x="1" y="1" width="30" height="20" rx="3" fill="url(#svg-slot-grad-swp-btn)" stroke="currentColor" stroke-width="1"/>
          </svg>
        </button>
      </div>
      <div class="fill-grad-slider-row">
        <div class="fill-grad-track-container" id="slot-grad-track-container">
          <div class="fill-grad-track-bar" id="slot-grad-track-bar" title="Click anywhere on track to add color stop"></div>
          <div class="fill-grad-handles-container" id="slot-grad-handles-container"></div>
        </div>
      </div>
      <div class="effects-control-row" id="row-slot-grad-angle">
        <div class="effects-param-label-col">
          <span class="effects-param-label">Angle</span>
        </div>
        <div class="effects-param-val-col">
          <div class="effects-param-pill jog-wheel-container is-horizontal effects-ruler-scrubber" id="jog-slot-grad-angle" title="Drag to adjust Angle" role="slider" aria-label="Gradient Angle" aria-valuemin="0" aria-valuemax="360" aria-valuenow="90" tabindex="0">
            <div class="jog-wheel-track-viewport">
              <div class="jog-wheel-ticks is-bounded-tape" style="--tape-width: 480px; --tape-offset: 0px;" data-tape-width="480"></div>
            </div>
            <div class="jog-wheel-needle"></div>
            <span class="effects-param-pill-val" id="val-slot-grad-angle" title="Click to edit Angle">90°</span>
          </div>
        </div>
      </div>
      <p class="fill-grad-hint">Click track to add &bull; Click stop for color &bull; Long-press to delete</p>
    </div>
  </div>` },
    { id: "popover-layer-actions", html: `<div class="popover-card is-menu-popover" id="popover-layer-actions" role="dialog" aria-hidden="true">
    <div class="popover-tail" aria-hidden="true"></div>
    <div class="popover-menu-list">
      <!-- 1. Copy (Text Only, No Icon) -->
      <button type="button" class="popover-menu-item" id="popover-btn-copy" title="Copy Layer (Ctrl+C)">
        <span id="popover-label-copy">Copy</span>
        <span class="context-menu-shortcut">Ctrl+C</span>
      </button>

      <!-- 2. Paste (Text Only, No Icon) -->
      <button type="button" class="popover-menu-item" id="popover-btn-paste" title="Paste Layer (Ctrl+V)">
        <span id="popover-label-paste">Paste</span>
        <span class="context-menu-shortcut">Ctrl+V</span>
      </button>

      <!-- 3. Duplicate (Text Only, No Icon) -->
      <button type="button" class="popover-menu-item" id="popover-btn-duplicate" title="Duplicate Layer (Ctrl+D)">
        <span id="popover-label-duplicate">Duplicate</span>
        <span class="context-menu-shortcut">Ctrl+D</span>
      </button>

      <!-- 4. Precompose / Group (Text Only, No Icon) -->
      <button type="button" class="popover-menu-item" id="popover-btn-precompose" title="Group Layer(s)">
        <span id="popover-label-precompose">Group</span>
        <span class="context-menu-shortcut">Ctrl+G</span>
      </button>

      <!-- 4b. Un Group (Precompose only) -->
      <button type="button" class="popover-menu-item" id="popover-btn-ungroup" title="Un Group Layer(s)" style="display: none;">
        <span id="popover-label-ungroup">Un Group</span>
        <span class="context-menu-shortcut">Ctrl+Shift+G</span>
      </button>

      <!-- 4c. Select All (Text Only, No Icon) -->
      <button type="button" class="popover-menu-item" id="popover-btn-select-all" title="Select All Layers (Ctrl+A)">
        <span id="popover-label-select-all">Select All</span>
        <span class="context-menu-shortcut">Ctrl+A</span>
      </button>

      <!-- 5. Save as Element -->
      <button type="button" class="popover-menu-item" id="popover-btn-save-element" title="Save Layer as Element Template">
        <span id="popover-label-save-element">Save as Element</span>
      </button>

      <!-- Transform Divider -->
      <div class="popover-menu-divider" id="popover-layer-transform-divider"></div>

      <!-- 5b. Fit to Composition -->
      <button type="button" class="popover-menu-item" id="popover-btn-fit-comp" title="Fit Layer to Composition">
        <span>Fit to Composition</span>
      </button>

      <!-- 5c. Stretch to Composition -->
      <button type="button" class="popover-menu-item" id="popover-btn-stretch-comp" title="Stretch Layer to Fill Composition">
        <span>Stretch to Composition</span>
      </button>

      <!-- Audio Divider -->
      <div class="popover-menu-divider" id="popover-layer-audio-divider"></div>

      <!-- 6. Extract Audio (Only for Single Video Layer) -->
      <button type="button" class="popover-menu-item" id="popover-btn-extract-audio" title="Extract Audio to Timeline & Media Pool">
        <span>Extract Audio</span>
      </button>

      <!-- 7. Freeze Frame (Only for Single Video / Visual Layer) -->
      <button type="button" class="popover-menu-item" id="popover-btn-freeze-frame" title="Freeze Current Frame (Cut & Time Remap)">
        <span id="popover-label-freeze-frame">Freeze Frame</span>
      </button>
    </div>
  </div>` },
    { id: "popover-layer-link", html: `<div class="popover-card is-menu-popover is-layer-link-popover" id="popover-layer-link" role="dialog" aria-hidden="true" data-popover-placement="bottom">
    <div class="popover-tail" aria-hidden="true"></div>
    <div class="popover-header">
      <h3 class="popover-title">Link / Parent</h3>
    </div>
    <div class="layer-link-list" id="layer-link-popover-list">
      <!-- Dynamically generated layer items -->
    </div>
  </div>` },
    { id: "popover-audio-fx-menu", html: `<div class="popover-card is-menu-popover" id="popover-audio-fx-menu" role="dialog" aria-hidden="true" style="min-width: 9.375rem;">
    <div class="popover-tail" aria-hidden="true"></div>
    <div class="popover-menu-list">
      <button type="button" class="popover-menu-item" id="popover-btn-add-reverb" title="Add Reverb Effect">
        <i class='fticon fticon-add-reverb-effect' style='width:1rem;height:1rem;font-size:1rem;line-height:1;' aria-hidden='true'></i>
        <span>Reverb</span>
      </button>
      <button type="button" class="popover-menu-item" id="popover-btn-add-delay" title="Add Delay Effect">
        <i class='fticon fticon-add-delay-effect' style='width:1rem;height:1rem;font-size:1rem;line-height:1;' aria-hidden='true'></i>
        <span>Delay</span>
      </button>
    </div>
  </div>` },
    { id: "popover-media-item-menu", html: `<div class="popover-card is-menu-popover" id="popover-media-item-menu" role="dialog" aria-hidden="true" style="min-width: 10.9375rem;">
    <div class="popover-tail" aria-hidden="true"></div>
    <div class="popover-menu-list">
      <button type="button" class="popover-menu-item" id="btn-media-replace">
        <span>Replace Media</span>
      </button>
      <div class="popover-menu-divider" id="divider-media-replace"></div>
      <button type="button" class="popover-menu-item is-hidden-item" id="btn-media-replace-3d">
        <span>Replace Selected 3D</span>
      </button>
      <div class="popover-menu-divider is-hidden-item" id="divider-media-replace-3d"></div>
      <button type="button" class="popover-menu-item" id="btn-media-convert-audio">
        <span>Convert to Audio</span>
      </button>
      <div class="popover-menu-divider" id="divider-media-convert-audio"></div>
      <button type="button" class="popover-menu-item is-danger" id="btn-media-delete">
        <span>Delete Media</span>
      </button>
    </div>
  </div>` },
    { id: "popover-text-preset-menu", html: `<div class="popover-card is-menu-popover" id="popover-text-preset-menu" role="dialog" aria-hidden="true">
    <div class="popover-tail" aria-hidden="true"></div>
    <div class="popover-menu-list">
      <button type="button" class="popover-menu-item is-danger" id="btn-text-preset-delete">
        <span>Delete Preset</span>
      </button>
    </div>
  </div>` },
    { id: "popover-transform-expression", html: `<div class="popover-card is-expression-popover" id="popover-transform-expression" role="dialog" aria-hidden="true" style="min-width: 16.25rem; max-width: 20rem;">
    <div class="popover-tail" aria-hidden="true"></div>
    <div class="expression-popover-header">
      <span class="expression-popover-title" id="expression-popover-title">Expression</span>
      <button type="button" class="expression-clear-btn" id="btn-expression-clear" title="Clear Expression">Clear</button>
    </div>
    <div class="expression-popover-body">
      <textarea class="expression-textarea" id="expression-editor-textarea" placeholder="e.g. [value[0] + effect(&quot;Slider Control&quot;)(&quot;Slider&quot;), value[1]]" spellcheck="false" autocomplete="off" rows="3"></textarea>
      <div class="expression-error-msg" id="expression-error-msg" style="display: none;"></div>
    </div>
  </div>` },
    { id: "popover-effects-more", html: `<div class="popover-card is-menu-popover" id="popover-effects-more" role="dialog" aria-hidden="true" style="min-width: 10rem;">
    <div class="popover-tail" aria-hidden="true"></div>
    <div class="popover-menu-list">
      <button type="button" class="popover-menu-item" id="btn-effects-copy-all" title="Copy Effects">
        <span class="fticon fticon-copy" aria-hidden="true"></span>
        <span>Copy Effects</span>
      </button>
      <button type="button" class="popover-menu-item" id="btn-effects-paste-all" title="Paste Effect">
        <span class="fticon fticon-paste" aria-hidden="true"></span>
        <span>Paste Effect</span>
      </button>
    </div>
  </div>` },
    { id: "popover-graph-mode", html: `<div class="popover-card is-menu-popover" id="popover-graph-mode" role="dialog" aria-hidden="true" style="min-width: 11.5rem;">
    <div class="popover-tail" aria-hidden="true"></div>
    <div class="popover-menu-list">
      <button type="button" class="popover-menu-item graph-mode-menu-item is-active" data-graph-mode="value" id="btn-mode-opt-value">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M 4 19 C 10 19, 14 5, 20 5"/><circle cx="4" cy="19" r="1.8" fill="currentColor" stroke="none"/><circle cx="20" cy="5" r="1.8" fill="currentColor" stroke="none"/></svg>
        <span>Value Graph</span>
      </button>
      <button type="button" class="popover-menu-item graph-mode-menu-item" data-graph-mode="speed" id="btn-mode-opt-speed">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M 3 19 C 8 19, 10 5, 12 5 C 14 5, 16 19, 21 19"/><line x1="3" y1="19" x2="21" y2="19" stroke-opacity="0.4" stroke-width="1.4"/></svg>
        <span>Speed Graph</span>
      </button>
      <button type="button" class="popover-menu-item graph-mode-menu-item" data-graph-mode="elastic" id="btn-mode-opt-elastic">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M 3 18 C 5 18, 6 4, 8.5 4 C 11 4, 11.5 14, 13.5 14 C 15.5 14, 16 9, 18 11 C 19.5 11.5, 20 11, 21 11"/></svg>
        <span>Elastic Graph</span>
      </button>
      <button type="button" class="popover-menu-item graph-mode-menu-item" data-graph-mode="bounce" id="btn-mode-opt-bounce">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M 3 18 Q 6.5 5 10 5 Q 10 15 12.5 15 Q 15 15 15 5 Q 16.5 12 18 12 Q 19.5 12 19.5 5 L 21 5"/></svg>
        <span>Bounce Graph</span>
      </button>
      <button type="button" class="popover-menu-item graph-mode-menu-item" data-graph-mode="cyclic" id="btn-mode-opt-cyclic">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M 3 12 Q 6 4 9 12 T 15 12 T 21 12"/></svg>
        <span>Cyclic Graph</span>
      </button>
    </div>
  </div>` },
    { id: "popover-graph-more", html: `<div class="popover-card is-menu-popover" id="popover-graph-more" role="dialog" aria-hidden="true" style="min-width: 10.625rem;">
    <div class="popover-tail" aria-hidden="true"></div>
    <div class="popover-menu-list">
      <button type="button" class="popover-menu-item" id="btn-toggle-overshoot">
        <span class="popover-checkbox" id="chk-graph-overshoot">
          <i class='fticon fticon-chk-graph-overshoot' style='display: none;font-size:1rem;line-height:1;' aria-hidden='true'></i>
        </span>
        <span>Enable Overshoot</span>
      </button>
      <div class="popover-menu-divider"></div>
      <button type="button" class="popover-menu-item" id="btn-graph-copy" title="Copy graph curve">
        <span>Copy</span>
      </button>
      <button type="button" class="popover-menu-item" id="btn-graph-paste" title="Paste graph curve">
        <span>Paste</span>
      </button>
      <button type="button" class="popover-menu-item" id="btn-graph-copy-to-all" title="Paste curve to all keyframes of this property">
        <span>Paste to all</span>
      </button>
    </div>
  </div>` },
    { id: "popover-graph-delete-confirm", html: `<div class="popover-card is-confirm-popover" id="popover-graph-delete-confirm" role="dialog" aria-hidden="true" style="min-width: 12.5rem; padding: 0.75rem 0.875rem;">
    <div class="popover-tail" aria-hidden="true"></div>
    <div class="popover-confirm-title" id="popover-graph-delete-title" style="font-size: 0.75rem; font-weight: 700; color: var(--text-primary); margin-bottom: 0.25rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">Delete Preset?</div>
    <div class="popover-confirm-desc" style="font-size: 0.6875rem; color: var(--text-muted); margin-bottom: 0.75rem;">This curve preset will be permanently deleted.</div>
    <div class="popover-confirm-actions" style="display: flex; gap: 0.5rem; justify-content: flex-end;">
      <button type="button" class="popover-confirm-btn is-cancel" id="btn-graph-delete-cancel">Cancel</button>
      <button type="button" class="popover-confirm-btn is-danger" id="btn-graph-delete-confirm">Delete</button>
    </div>
  </div>` },
    { id: "popover-play-settings", html: `<div class="popover-card is-play-settings-popover" id="popover-play-settings" role="dialog" aria-hidden="true" style="min-width: 12.1875rem; padding: 0.625rem 0.75rem;">
    <div class="popover-tail" aria-hidden="true"></div>
    <div class="play-settings-row">
      <span class="play-settings-label">Loop</span>
      <div class="effects-segmented-group play-settings-segmented" id="play-settings-loop-group">
        <button type="button" class="effects-segmented-btn is-active" data-val="on" title="Loop On">On</button>
        <button type="button" class="effects-segmented-btn" data-val="off" title="Loop Off">Off</button>
      </div>
    </div>
    <div class="play-settings-row">
      <span class="play-settings-label">Speed</span>
      <div class="effects-segmented-group play-settings-segmented" id="play-settings-speed-group">
        <button type="button" class="effects-segmented-btn" data-speed="0.5" title="0.5x Speed">0.5x</button>
        <button type="button" class="effects-segmented-btn is-active" data-speed="1" title="1x Speed">1x</button>
        <button type="button" class="effects-segmented-btn" data-speed="1.5" title="1.5x Speed">1.5x</button>
        <button type="button" class="effects-segmented-btn" data-speed="2" title="2x Speed">2x</button>
      </div>
    </div>
    <div class="play-settings-row">
      <span class="play-settings-label">Cache</span>
      <div class="effects-segmented-group play-settings-segmented" id="play-settings-cache-group">
        <button type="button" class="effects-segmented-btn is-active" data-val="on" title="RAM Cache On">On</button>
        <button type="button" class="effects-segmented-btn" data-val="off" title="RAM Cache Off (Realtime render)">Off</button>
      </div>
    </div>
    <div class="play-settings-row">
      <span class="play-settings-label">Play From</span>
      <div class="effects-segmented-group play-settings-segmented" id="play-settings-playfrom-group">
        <button type="button" class="effects-segmented-btn is-active" data-val="current" title="Pause keeps current playhead position">Current Time</button>
        <button type="button" class="effects-segmented-btn" data-val="last_pause" title="Pause returns playhead to where playback started">Last Pause</button>
      </div>
    </div>
  </div>` },
    { id: "popover-camera-view", html: `<div class="popover-card is-camera-view-popover" id="popover-camera-view" role="dialog" aria-hidden="true">
    <div class="popover-tail" aria-hidden="true"></div>
    <div class="camview-top-bar">
      <div class="custom-dropdown camview-preset-dropdown" id="dropdown-camview-preset" data-value="active">
        <button type="button" class="custom-dropdown-trigger" aria-haspopup="listbox" aria-expanded="false" aria-label="Select Camera View Preset">
          <span class="custom-dropdown-label">Active Camera</span>
          <i class='fticon fticon-select-animation-target custom-dropdown-arrow' style='width:0.75rem;height:0.75rem;font-size:0.75rem;line-height:1;' aria-hidden='true'></i>
        </button>
        <div class="custom-dropdown-menu" role="listbox">
          <div class="custom-dropdown-item is-selected" role="option" data-val="active">Active Camera</div>
          <div class="custom-dropdown-item" role="option" data-val="front">Front</div>
          <div class="custom-dropdown-item" role="option" data-val="back">Back</div>
          <div class="custom-dropdown-item" role="option" data-val="left">Left</div>
          <div class="custom-dropdown-item" role="option" data-val="right">Right</div>
          <div class="custom-dropdown-item" role="option" data-val="top">Top</div>
          <div class="custom-dropdown-item" role="option" data-val="bottom">Bottom</div>
          <div class="custom-dropdown-item" role="option" data-val="custom">Custom</div>
        </div>
      </div>
      <button type="button" class="camview-reset-btn" id="btn-camview-reset" title="Reset to Active Camera">Reset</button>
    </div>

    <div class="camview-spatial-grid">
      <!-- Left Vertical Scrubber: Orbit X (Pitch Up/Down) -->
      <div class="rotate-jogwheel jog-wheel-container is-vertical" id="jog-camview-orbit-x" role="slider" aria-label="Orbit X (Pitch)" title="Drag vertically to orbit X (Pitch)">
        <span class="rotate-axis-pill rotate-axis-pill-x">X</span>
        <div class="jog-wheel-track-viewport">
          <div class="jog-wheel-ticks is-vertical"></div>
        </div>
        <div class="jog-wheel-needle is-vertical"></div>
        <div class="rotate-readout" id="readout-camview-orbit-x" title="Click to edit Orbit X">
          <span class="rotate-deg-val" id="val-camview-orbit-x">0°</span>
        </div>
      </div>

      <!-- Center 2D Pan Pad (Drag X & Y) -->
      <div class="camview-pan-pad" id="pad-camview-pan" role="slider" aria-label="Pan X and Y" title="Drag to pan X/Y · Double-click to center">
        <div class="camview-pan-axis-h" aria-hidden="true"></div>
        <div class="camview-pan-axis-v" aria-hidden="true"></div>
        <div class="camview-pan-dot" id="dot-camview-pan" aria-hidden="true"></div>
        <div class="camview-pan-readout">
          <span class="camview-pan-val" id="val-camview-pan-x" title="Click to edit Pan X">0</span>
          <span class="camview-pan-sep">,</span>
          <span class="camview-pan-val" id="val-camview-pan-y" title="Click to edit Pan Y">0</span>
        </div>
      </div>

      <!-- Right Vertical Scrubber: Zoom (Distance Up/Down) -->
      <div class="rotate-jogwheel jog-wheel-container is-vertical" id="jog-camview-zoom" role="slider" aria-label="Distance Zoom" title="Drag vertically to zoom distance">
        <span class="rotate-axis-pill rotate-axis-pill-x">Z</span>
        <div class="jog-wheel-track-viewport">
          <div class="jog-wheel-ticks is-vertical"></div>
        </div>
        <div class="jog-wheel-needle is-vertical"></div>
        <div class="rotate-readout" id="readout-camview-zoom" title="Click to edit Zoom">
          <span class="rotate-deg-val" id="val-camview-zoom">100%</span>
        </div>
      </div>
    </div>

    <!-- Bottom Horizontal Scrubber: Orbit Y (Yaw Left/Right) -->
    <div class="rotate-jogwheel jog-wheel-container is-horizontal" id="jog-camview-orbit-y" role="slider" aria-label="Orbit Y (Yaw)" title="Drag horizontally to orbit Y (Yaw)">
      <span class="rotate-axis-pill rotate-axis-pill-y">Y</span>
      <div class="jog-wheel-track-viewport">
        <div class="jog-wheel-ticks"></div>
      </div>
      <div class="jog-wheel-needle"></div>
      <div class="rotate-readout" id="readout-camview-orbit-y" title="Click to edit Orbit Y">
        <span class="rotate-deg-val" id="val-camview-orbit-y">0°</span>
      </div>
    </div>
  </div>` },
    { id: "popover-color-picker", html: `<div class="popover-card color-picker-popover-card" id="popover-color-picker" role="dialog" aria-hidden="true" style="padding: 0; width: 20.375rem;">
    <div class="popover-tail" aria-hidden="true"></div>
    <div class="color-picker-inner">
      <div class="color-picker-main">
        <!-- Header Bar: Dynamic Contrast Bound -->
        <div class="color-picker-header">
          <span class="color-picker-header-label">#3E8257 (100%)</span>
          <button type="button" class="color-picker-add-btn" title="Save color to palette" aria-label="Save color">+</button>
        </div>

        <!-- Body Views -->
        <div class="color-picker-body">
          <!-- 1. Palette Grid View -->
          <div class="color-picker-view-palette" style="display: none;">
            <div class="color-picker-swatch-grid">
              <button type="button" class="color-picker-swatch-item" data-hex="#FF3B30" style="background-color: #FF3B30;" title="#FF3B30"></button>
              <button type="button" class="color-picker-swatch-item" data-hex="#FF9500" style="background-color: #FF9500;" title="#FF9500"></button>
              <button type="button" class="color-picker-swatch-item" data-hex="#FFCC00" style="background-color: #FFCC00;" title="#FFCC00"></button>
              <button type="button" class="color-picker-swatch-item" data-hex="#34C759" style="background-color: #34C759;" title="#34C759"></button>
              <button type="button" class="color-picker-swatch-item" data-hex="#00C7BE" style="background-color: #00C7BE;" title="#00C7BE"></button>
              <button type="button" class="color-picker-swatch-item" data-hex="#3051FF" style="background-color: #3051FF;" title="#3051FF"></button>
              <button type="button" class="color-picker-swatch-item" data-hex="#AF52DE" style="background-color: #AF52DE;" title="#AF52DE"></button>
              <button type="button" class="color-picker-swatch-item" data-hex="#FFFFFF" style="background-color: #FFFFFF;" title="#FFFFFF"></button>
              <button type="button" class="color-picker-swatch-item" data-hex="#C7C7CC" style="background-color: #C7C7CC;" title="#C7C7CC"></button>
              <button type="button" class="color-picker-swatch-item" data-hex="#8E8E93" style="background-color: #8E8E93;" title="#8E8E93"></button>
              <button type="button" class="color-picker-swatch-item" data-hex="#48484A" style="background-color: #48484A;" title="#48484A"></button>
              <button type="button" class="color-picker-swatch-item" data-hex="#000000" style="background-color: #000000;" title="#000000"></button>
              <button type="button" class="color-picker-swatch-item" data-hex="#5AC8FA" style="background-color: #5AC8FA;" title="#5AC8FA"></button>
              <button type="button" class="color-picker-swatch-item" data-hex="#98CE7B" style="background-color: #98CE7B;" title="#98CE7B"></button>
            </div>
            <div class="color-picker-saved-section" style="display: none;">
              <span class="color-picker-saved-title">Custom</span>
              <div class="color-picker-saved-grid"></div>
            </div>
          </div>

          <!-- 2. Spectrum Wheel View -->
          <div class="color-picker-view-spectrum" style="display: none;">
            <div class="color-picker-sv-box" title="Saturation / Value">
              <div class="color-picker-sv-white"></div>
              <div class="color-picker-sv-black"></div>
              <div class="color-picker-sv-cursor"></div>
            </div>

            <div class="color-picker-wheel-box">
              <div class="color-picker-wheel-ring">
                <div class="color-picker-wheel-ring-mask"></div>
                <div class="color-picker-wheel-cursor"></div>
              </div>
              <div class="color-picker-wheel-center">
                <span class="color-picker-wheel-center-hex">#3E8257</span>
                <span class="color-picker-wheel-center-pct">(100%)</span>
              </div>
              <div class="color-picker-wheel-arrow"></div>
            </div>

            <div class="color-picker-alpha-box" title="Opacity">
              <div class="color-picker-alpha-fill"></div>
              <div class="color-picker-alpha-cursor"></div>
            </div>
          </div>
        </div>
      </div>

      <!-- Right Tool Sidebar -->
      <nav class="color-picker-sidebar">
        <button type="button" class="color-picker-tab-btn" data-tab="eyedropper" title="Eyedropper" aria-label="Eyedropper">
          <span class="color-picker-tab-icon-wrap">
            <i class='fticon fticon-eyedropper color-picker-tab-icon' aria-hidden='true'></i>
          </span>
        </button>
        <button type="button" class="color-picker-tab-btn" data-tab="spectrum" title="Color Wheel & Sliders" aria-label="Color Wheel">
          <span class="color-picker-tab-icon-wrap">
            <i class='fticon fticon-color-wheel color-picker-tab-icon' aria-hidden='true'></i>
          </span>
        </button>
        <button type="button" class="color-picker-tab-btn" data-tab="palette" title="Color Palette" aria-label="Color Palette">
          <span class="color-picker-tab-icon-wrap">
            <i class='fticon fticon-palette color-picker-tab-icon' aria-hidden='true'></i>
          </span>
        </button>
      </nav>
    </div>
  </div>` },
    { id: "popover-value-input", html: `<div class="popover-card is-value-input-popover" id="popover-value-input" role="dialog" aria-hidden="true">
    <div class="popover-tail" aria-hidden="true"></div>
    <form class="popover-value-form" id="popover-value-input-form" onsubmit="return false;">
      <input type="number" step="any" class="popover-value-field" id="popover-value-input-field" autocomplete="off" spellcheck="false">
    </form>
  </div>` },
    { id: "popover-beatmark-details", html: `<div class="popover-card is-beatmark-popover" id="popover-beatmark-details" role="dialog" aria-hidden="true" data-popover-placement="bottom">
    <div class="popover-tail" aria-hidden="true"></div>
    <form class="beatmark-popover-form" id="beatmark-popover-form" onsubmit="return false;">
      <input type="text" class="beatmark-popover-input" id="beatmark-popover-name" placeholder="Marker Name" autocomplete="off" spellcheck="false" maxlength="40">
      <button type="button" class="beatmark-popover-delete-btn" id="beatmark-popover-delete" title="Delete Marker" aria-label="Delete Marker">
        <i class='fticon fticon-delete-selected-layer' style='width:0.875rem;height:0.875rem;font-size:0.875rem;line-height:1;' aria-hidden='true'></i>
      </button>
    </form>
  </div>` },
  ];

  function mountBlock(id, html) {
    if (typeof document === 'undefined' || !document.body) return null;
    const existing = document.getElementById(id);
    if (existing) return existing;
    const temp = document.createElement('div');
    temp.innerHTML = html.trim();
    const el = temp.firstElementChild;
    if (el) document.body.appendChild(el);
    return el;
  }

  function ensureMounted() {
    if (typeof document === 'undefined' || !document.body) return;
    for (let i = 0; i < BLOCKS.length; i++) {
      mountBlock(BLOCKS[i].id, BLOCKS[i].html);
    }
    // Desktop workspace omits inline preset buttons in the effects toolbar, so expose them inside #popover-effects-more
    if (!document.getElementById('btn-effects-save-preset')) {
      const fxMenu = document.querySelector('#popover-effects-more .popover-menu-list');
      if (fxMenu) {
        fxMenu.insertAdjacentHTML('beforeend', `
          <div class="popover-menu-divider"></div>
          <button type="button" class="popover-menu-item" id="btn-effects-save-preset" title="Save Preset">
            <i class='fticon fticon-save-preset-2' style='width:1rem;height:1rem;font-size:1rem;line-height:1;' aria-hidden='true'></i>
            <span>Save Preset</span>
          </button>
          <button type="button" class="popover-menu-item" id="btn-effects-presets" title="Preset Gallery">
            <i class='fticon fticon-preset-gallery-2' style='width:1rem;height:1rem;font-size:1rem;line-height:1;' aria-hidden='true'></i>
            <span>Preset Gallery</span>
          </button>
        `);
      }
    }
  }

  if (typeof global !== 'undefined') {
    global.FishEditorPopoversUI = {
      ensureMounted: ensureMounted,
      ids: BLOCKS.map(function (b) { return b.id; })
    };
    global.FishSharedUI = global.FishSharedUI || { modules: {} };
    global.FishSharedUI.modules["FishEditorPopoversUI"] = global.FishEditorPopoversUI;
  }

  if (typeof document !== 'undefined') {
    if (document.body) {
      ensureMounted();
    } else if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', ensureMounted);
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
