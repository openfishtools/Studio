/**
 * OpenFishTools Studio - Shared Project Settings Modal UI
 * Shared UI module mounted once for both editor.html and desktop.html.
 * Edit this file to update the UI across mobile and desktop editors simultaneously.
 */
(function (global) {
  'use strict';

  const BLOCKS = [
    { id: "modal-project-settings", html: `<div class="modal-backdrop" id="modal-project-settings" role="dialog" aria-modal="true" aria-label="Project Settings Dialog">
    <div class="modal-card" onclick="event.stopPropagation()">
      <!-- Static Header Title -->
      <header class="modal-header">
        <h3 class="modal-title" id="modal-project-settings-title">Project Settings</h3>
      </header>

      <div class="modal-body">
        <!-- CATEGORY 1: FORMAT & CANVAS (Expanded by default) -->
        <section class="settings-category" id="cat-settings-canvas" aria-label="Format and Canvas Settings">
          <button type="button" class="settings-category-header" aria-expanded="true" aria-controls="body-settings-canvas">
            <div class="settings-category-title-wrap">
              <span class="settings-category-title">Format &amp; Canvas</span>
            </div>
            <div class="settings-category-meta">
              <span class="settings-category-summary" id="summary-settings-canvas">16:9 • 1080p • 60 FPS</span>
              <i class='fticon fticon-format-and-canvas-settings settings-category-chevron' aria-hidden='true'></i>
            </div>
          </button>

          <div class="settings-category-body" id="body-settings-canvas">
            <!-- 1. Aspect Ratio (Visual Frames) -->
            <div class="modal-form-group">
              <label class="modal-label">ASPECT RATIO</label>
              <div class="modal-aspect-grid" id="options-aspect-ratio">
                <button type="button" class="aspect-ratio-frame is-selected" data-val="16:9" title="16:9 Landscape">
                  <div class="aspect-frame-box ratio-16-9">
                    <span class="aspect-ratio-text">16:9</span>
                  </div>
                </button>
                <button type="button" class="aspect-ratio-frame" data-val="9:16" title="9:16 Portrait">
                  <div class="aspect-frame-box ratio-9-16">
                    <span class="aspect-ratio-text">9:16</span>
                  </div>
                </button>
                <button type="button" class="aspect-ratio-frame" data-val="1:1" title="1:1 Square">
                  <div class="aspect-frame-box ratio-1-1">
                    <span class="aspect-ratio-text">1:1</span>
                  </div>
                </button>
                <button type="button" class="aspect-ratio-frame" data-val="4:3" title="4:3 Standard">
                  <div class="aspect-frame-box ratio-4-3">
                    <span class="aspect-ratio-text">4:3</span>
                  </div>
                </button>
                <button type="button" class="aspect-ratio-frame" data-val="21:9" title="21:9 Ultrawide">
                  <div class="aspect-frame-box ratio-21-9">
                    <span class="aspect-ratio-text">21:9</span>
                  </div>
                </button>
                <button type="button" class="aspect-ratio-frame" data-val="Custom" title="Custom Resolution">
                  <div class="aspect-frame-box ratio-1-1">
                    <i class='fticon fticon-custom-resolution aspect-ratio-icon' style='width:1rem;height:1rem;font-size:1rem;line-height:1;' aria-hidden='true'></i>
                  </div>
                </button>
              </div>
            </div>

            <!-- 2. Resolution Dropdown Row -->
            <div class="modal-form-row" id="row-settings-resolution">
              <label class="modal-label">Resolution</label>
              <div class="resolution-ctrl-wrap" id="container-resolution">
                <div class="custom-dropdown" id="dropdown-resolution" data-value="1080p">
                  <button type="button" class="custom-dropdown-trigger" aria-haspopup="listbox" aria-expanded="false" aria-label="Select Resolution">
                    <span class="custom-dropdown-label">1080p</span>
                    <i class='fticon fticon-select-animation-target custom-dropdown-arrow' style='width:0.875rem;height:0.875rem;font-size:0.875rem;line-height:1;' aria-hidden='true'></i>
                  </button>
                  <div class="custom-dropdown-menu" role="listbox">
                    <div class="custom-dropdown-item" role="option" data-val="4K">4K</div>
                    <div class="custom-dropdown-item" role="option" data-val="2K">2K</div>
                    <div class="custom-dropdown-item is-selected" role="option" data-val="1080p">1080p</div>
                    <div class="custom-dropdown-item" role="option" data-val="720p">720p</div>
                    <div class="custom-dropdown-item" role="option" data-val="480p">480p</div>
                  </div>
                </div>
                <div class="custom-res-liquid-wrap custom-resolution-inputs is-locked" id="custom-resolution-inputs" style="display: none;">
                  <svg class="liquid-res-svg" viewBox="0 0 166 38" aria-hidden="true">
                    <rect class="liquid-box-left" x="0" y="0" width="62" height="38" rx="10"/>
                    <rect class="liquid-box-right" x="104" y="0" width="62" height="38" rx="10"/>
                    <circle class="liquid-center-circle" cx="83" cy="19" r="14"/>
                    <path class="liquid-waist" d="M 52,0 C 66,0 72,5 83,5 C 94,5 100,0 114,0 L 114,38 C 100,38 94,33 83,33 C 72,33 66,38 52,38 Z"/>
                  </svg>
                  <input type="number" id="custom-res-w" class="custom-res-box" placeholder="W" value="1920" aria-label="Width">
                  <button type="button" id="btn-link-res" class="custom-res-link-btn is-locked" title="Lock Aspect Ratio" aria-label="Lock aspect ratio">
                    <i class='fticon fticon-custom-resolution res-link-icon res-link-icon-linked' aria-hidden='true'></i>
                    <i class='fticon fticon-lock-aspect-ratio res-link-icon res-link-icon-unlinked' aria-hidden='true'></i>
                  </button>
                  <input type="number" id="custom-res-h" class="custom-res-box" placeholder="H" value="1080" aria-label="Height">
                </div>
              </div>
            </div>

            <!-- 3. FPS Dropdown Row -->
            <div class="modal-form-row" id="row-settings-fps">
              <label class="modal-label">FPS</label>
              <div class="modal-fps-ctrl">
                <input type="number" id="input-fps" class="modal-fps-input" min="1" max="240" value="60" aria-label="Frame Rate">
                <span class="modal-fps-unit">FPS</span>
              </div>
            </div>

            <!-- 4. Default Layer Duration Dropdown Row -->
            <div class="modal-form-row" id="row-settings-duration">
              <label class="modal-label">Default Layer Duration</label>
              <div class="custom-dropdown" id="dropdown-duration" data-value="5">
                <button type="button" class="custom-dropdown-trigger" aria-haspopup="listbox" aria-expanded="false" aria-label="Select Default Layer Duration">
                  <span class="custom-dropdown-label">5s</span>
                  <i class='fticon fticon-select-animation-target custom-dropdown-arrow' style='width:0.875rem;height:0.875rem;font-size:0.875rem;line-height:1;' aria-hidden='true'></i>
                </button>
                <div class="custom-dropdown-menu" role="listbox">
                  <div class="custom-dropdown-item" role="option" data-val="1">1s</div>
                  <div class="custom-dropdown-item" role="option" data-val="2">2s</div>
                  <div class="custom-dropdown-item" role="option" data-val="3">3s</div>
                  <div class="custom-dropdown-item is-selected" role="option" data-val="5">5s</div>
                  <div class="custom-dropdown-item" role="option" data-val="7">7s</div>
                  <div class="custom-dropdown-item" role="option" data-val="10">10s</div>
                  <div class="custom-dropdown-item" role="option" data-val="15">15s</div>
                  <div class="custom-dropdown-item" role="option" data-val="30">30s</div>
                </div>
              </div>
            </div>

            <!-- 5. Background Color Swatches -->
            <div class="modal-form-group">
              <label class="modal-label">BACKGROUND COLOR</label>
              <div class="modal-color-swatches" id="options-bgcolor">
                <button type="button" class="modal-color-swatch swatch-transparent is-selected" data-val="transparent" title="Transparan"></button>
                <button type="button" class="modal-color-swatch" style="background-color: #ffffff;" data-val="#ffffff" title="Putih"></button>
                <button type="button" class="modal-color-swatch" style="background-color: #000000;" data-val="#000000" title="Hitam"></button>
                <button type="button" class="modal-color-swatch" style="background-color: #00ff00;" data-val="#00ff00" title="Hijau"></button>
                <button type="button" class="modal-color-swatch" style="background-color: #0047bb;" data-val="#0047bb" title="Biru"></button>
                <button type="button" class="modal-color-swatch swatch-custom" data-val="#ffffff" title="Custom">
                  <span aria-hidden="true">+</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- CATEGORY 2: MOTION BLUR (Unexpanded / Collapsed by default) -->
        <section class="settings-category is-collapsed" id="cat-settings-motion-blur" aria-label="Motion Blur Settings">
          <button type="button" class="settings-category-header" aria-expanded="false" aria-controls="body-settings-mb">
            <div class="settings-category-title-wrap">
              <span class="settings-category-title">Motion Blur</span>
            </div>
            <div class="settings-category-meta">
              <span class="settings-category-summary" id="summary-settings-mb">180° • 16 Samples</span>
              <i class='fticon fticon-format-and-canvas-settings settings-category-chevron' aria-hidden='true'></i>
            </div>
          </button>

          <div class="settings-category-body" id="body-settings-mb">
            <!-- Shutter Angle Row -->
            <div class="modal-form-row" id="row-settings-mb-shutter-angle">
              <label class="modal-label">Shutter Angle</label>
              <div class="custom-dropdown" id="dropdown-mb-shutter-angle" data-value="180">
                <button type="button" class="custom-dropdown-trigger" aria-haspopup="listbox" aria-expanded="false" aria-label="Select Shutter Angle">
                  <span class="custom-dropdown-label">180° (Default)</span>
                  <i class='fticon fticon-select-animation-target custom-dropdown-arrow' style='width:0.875rem;height:0.875rem;font-size:0.875rem;line-height:1;' aria-hidden='true'></i>
                </button>
                <div class="custom-dropdown-menu" role="listbox">
                  <div class="custom-dropdown-item" role="option" data-val="0">0° (No Blur)</div>
                  <div class="custom-dropdown-item" role="option" data-val="90">90° (Subtle)</div>
                  <div class="custom-dropdown-item is-selected" role="option" data-val="180">180° (Default)</div>
                  <div class="custom-dropdown-item" role="option" data-val="270">270° (Heavy)</div>
                  <div class="custom-dropdown-item" role="option" data-val="360">360° (Maximum)</div>
                  <div class="custom-dropdown-item" role="option" data-val="720">720° (Extreme)</div>
                </div>
              </div>
            </div>

            <!-- Shutter Phase Row -->
            <div class="modal-form-row" id="row-settings-mb-shutter-phase">
              <label class="modal-label">Shutter Phase</label>
              <div class="custom-dropdown" id="dropdown-mb-shutter-phase" data-value="0">
                <button type="button" class="custom-dropdown-trigger" aria-haspopup="listbox" aria-expanded="false" aria-label="Select Shutter Phase">
                  <span class="custom-dropdown-label">0° (AE Default)</span>
                  <i class='fticon fticon-select-animation-target custom-dropdown-arrow' style='width:0.875rem;height:0.875rem;font-size:0.875rem;line-height:1;' aria-hidden='true'></i>
                </button>
                <div class="custom-dropdown-menu" role="listbox">
                  <div class="custom-dropdown-item" role="option" data-val="-180">-180°</div>
                  <div class="custom-dropdown-item" role="option" data-val="-90">-90° (Centered)</div>
                  <div class="custom-dropdown-item is-selected" role="option" data-val="0">0° (AE Default)</div>
                  <div class="custom-dropdown-item" role="option" data-val="90">90°</div>
                </div>
              </div>
            </div>

            <!-- Motion Blur Samples Row -->
            <div class="modal-form-row" id="row-settings-mb-samples">
              <label class="modal-label">Samples</label>
              <div class="custom-dropdown" id="dropdown-mb-samples" data-value="16">
                <button type="button" class="custom-dropdown-trigger" aria-haspopup="listbox" aria-expanded="false" aria-label="Select Motion Blur Samples">
                  <span class="custom-dropdown-label">16 (AE Standard)</span>
                  <i class='fticon fticon-select-animation-target custom-dropdown-arrow' style='width:0.875rem;height:0.875rem;font-size:0.875rem;line-height:1;' aria-hidden='true'></i>
                </button>
                <div class="custom-dropdown-menu" role="listbox">
                  <div class="custom-dropdown-item" role="option" data-val="4">4 (Draft)</div>
                  <div class="custom-dropdown-item" role="option" data-val="8">8 (Fast)</div>
                  <div class="custom-dropdown-item is-selected" role="option" data-val="16">16 (AE Standard)</div>
                  <div class="custom-dropdown-item" role="option" data-val="24">24 (High Quality)</div>
                  <div class="custom-dropdown-item" role="option" data-val="32">32 (Ultra Smooth)</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- CATEGORY: 3D ENGINE (Unexpanded / Collapsed by default) -->
        <section class="settings-category is-collapsed" id="cat-settings-3d-engine" aria-label="3D Engine Settings">
          <button type="button" class="settings-category-header" aria-expanded="false" aria-controls="body-settings-3d-engine">
            <div class="settings-category-title-wrap">
              <span class="settings-category-title">3D Engine</span>
            </div>
            <div class="settings-category-meta">
              <span class="settings-category-summary" id="summary-settings-3d-engine">Classic 3D</span>
              <i class='fticon fticon-format-and-canvas-settings settings-category-chevron' aria-hidden='true'></i>
            </div>
          </button>

          <div class="settings-category-body" id="body-settings-3d-engine">
            <!-- Renderer Dropdown Row -->
            <div class="modal-form-row" id="row-settings-3d-engine">
              <label class="modal-label">Renderer</label>
              <div class="custom-dropdown" id="dropdown-3d-engine" data-value="classic">
                <button type="button" class="custom-dropdown-trigger" aria-haspopup="listbox" aria-expanded="false" aria-label="Select 3D Renderer">
                  <span class="custom-dropdown-label">Classic 3D</span>
                  <i class='fticon fticon-select-animation-target custom-dropdown-arrow' style='width:0.875rem;height:0.875rem;font-size:0.875rem;line-height:1;' aria-hidden='true'></i>
                </button>
                <div class="custom-dropdown-menu" role="listbox">
                  <div class="custom-dropdown-item is-selected" role="option" data-val="classic">Classic 3D</div>
                  <div class="custom-dropdown-item" role="option" data-val="advance">Advance 3D</div>
                </div>
              </div>
            </div>

            <!-- Advance 3D Options Container -->
            <div class="settings-advance-3d-options is-hidden" id="settings-advance-3d-options">
              <!-- Ambient Occlusion Row -->
              <div class="modal-form-row" id="row-settings-ambient-occlusion">
                <label class="modal-label">Ambient Occlusion</label>
                <div class="custom-dropdown" id="dropdown-ambient-occlusion" data-value="disabled">
                  <button type="button" class="custom-dropdown-trigger" aria-haspopup="listbox" aria-expanded="false" aria-label="Select Ambient Occlusion">
                    <span class="custom-dropdown-label">Disabled</span>
                    <i class='fticon fticon-select-animation-target custom-dropdown-arrow' style='width:0.875rem;height:0.875rem;font-size:0.875rem;line-height:1;' aria-hidden='true'></i>
                  </button>
                  <div class="custom-dropdown-menu" role="listbox">
                    <div class="custom-dropdown-item is-selected" role="option" data-val="disabled">Disabled</div>
                    <div class="custom-dropdown-item" role="option" data-val="low">Low</div>
                    <div class="custom-dropdown-item" role="option" data-val="medium">Medium</div>
                    <div class="custom-dropdown-item" role="option" data-val="high">High</div>
                  </div>
                </div>
              </div>

              <!-- Shadow Quality Row -->
              <div class="modal-form-row" id="row-settings-shadow-quality">
                <label class="modal-label">Shadow Quality</label>
                <div class="custom-dropdown" id="dropdown-shadow-quality" data-value="disabled">
                  <button type="button" class="custom-dropdown-trigger" aria-haspopup="listbox" aria-expanded="false" aria-label="Select Shadow Quality">
                    <span class="custom-dropdown-label">Disabled</span>
                    <i class='fticon fticon-select-animation-target custom-dropdown-arrow' style='width:0.875rem;height:0.875rem;font-size:0.875rem;line-height:1;' aria-hidden='true'></i>
                  </button>
                  <div class="custom-dropdown-menu" role="listbox">
                    <div class="custom-dropdown-item is-selected" role="option" data-val="disabled">Disabled</div>
                    <div class="custom-dropdown-item" role="option" data-val="512">Fast (512px)</div>
                    <div class="custom-dropdown-item" role="option" data-val="1024">High (1024px)</div>
                    <div class="custom-dropdown-item" role="option" data-val="2048">Ultra (2048px)</div>
                  </div>
                </div>
              </div>

              <!-- Environment Map Row (Media Pool Mirror Popover) -->
              <div class="modal-form-row" id="row-settings-environment">
                <label class="modal-label">Environment</label>
                <button type="button" class="env-picker-trigger" id="btn-settings-environment-picker" data-media-id="" data-media-name="" aria-haspopup="dialog" aria-expanded="false" aria-label="Select Environment Image">
                  <span class="env-picker-thumb" id="env-picker-trigger-thumb" aria-hidden="true"></span>
                  <span class="env-picker-label" id="env-picker-trigger-label">None</span>
                  <i class='fticon fticon-select-animation-target custom-dropdown-arrow' aria-hidden='true'></i>
                </button>
              </div>

              <!-- Enable Reflection Row -->
              <div class="modal-form-row" id="row-settings-enable-reflection">
                <label class="modal-label" for="toggle-enable-reflection">Enable Reflection</label>
                <button type="button" class="speed-switch" id="toggle-enable-reflection" role="switch" aria-checked="false" aria-label="Enable Reflection">
                  <span class="speed-switch-thumb"></span>
                </button>
              </div>
            </div>
          </div>
        </section>

        <!-- CATEGORY 3: ENGINE & PERFORMANCE (Unexpanded / Collapsed by default) -->
        <section class="settings-category is-collapsed" id="cat-settings-advanced" aria-label="Engine and Performance Settings">
          <button type="button" class="settings-category-header" aria-expanded="false" aria-controls="body-settings-advanced">
            <div class="settings-category-title-wrap">
              <span class="settings-category-title">Engine &amp; Performance</span>
            </div>
            <div class="settings-category-meta">
              <span class="settings-category-summary" id="summary-settings-advanced">30 Undo Steps</span>
              <i class='fticon fticon-format-and-canvas-settings settings-category-chevron' aria-hidden='true'></i>
            </div>
          </button>

          <div class="settings-category-body" id="body-settings-advanced">
            <!-- Max Undo Steps Dropdown Row -->
            <div class="modal-form-row" id="row-settings-max-undo">
              <label class="modal-label">Max Undo Steps</label>
              <div class="custom-dropdown" id="dropdown-max-undo" data-value="30">
                <button type="button" class="custom-dropdown-trigger" aria-haspopup="listbox" aria-expanded="false" aria-label="Select Max Undo Steps">
                  <span class="custom-dropdown-label">30 Steps</span>
                  <i class='fticon fticon-select-animation-target custom-dropdown-arrow' style='width:0.875rem;height:0.875rem;font-size:0.875rem;line-height:1;' aria-hidden='true'></i>
                </button>
                <div class="custom-dropdown-menu" role="listbox">
                  <div class="custom-dropdown-item" role="option" data-val="10">10 Steps</div>
                  <div class="custom-dropdown-item" role="option" data-val="20">20 Steps</div>
                  <div class="custom-dropdown-item is-selected" role="option" data-val="30">30 Steps</div>
                  <div class="custom-dropdown-item" role="option" data-val="40">40 Steps</div>
                  <div class="custom-dropdown-item" role="option" data-val="50">50 Steps</div>
                </div>
              </div>
            </div>

            <!-- Background Idle Caching Dropdown Row -->
            <div class="modal-form-row" id="row-settings-idle-caching">
              <label class="modal-label">Background Idle Caching</label>
              <div class="custom-dropdown" id="dropdown-idle-caching" data-value="false">
                <button type="button" class="custom-dropdown-trigger" aria-haspopup="listbox" aria-expanded="false" aria-label="Select Idle Caching Mode">
                  <span class="custom-dropdown-label">Disabled</span>
                  <i class='fticon fticon-select-animation-target custom-dropdown-arrow' style='width:0.875rem;height:0.875rem;font-size:0.875rem;line-height:1;' aria-hidden='true'></i>
                </button>
                <div class="custom-dropdown-menu" role="listbox">
                  <div class="custom-dropdown-item is-selected" role="option" data-val="false">Disabled</div>
                  <div class="custom-dropdown-item" role="option" data-val="true">Enabled</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- CATEGORY 4: THEME PALETTE (Global UI Theme, hidden inside Precompose) -->
        <section class="settings-category is-collapsed" id="cat-settings-theme" aria-label="Theme Settings">
          <button type="button" class="settings-category-header" aria-expanded="false" aria-controls="body-settings-theme">
            <div class="settings-category-title-wrap">
              <span class="settings-category-title">Theme</span>
            </div>
            <div class="settings-category-meta">
              <span class="settings-category-summary" id="summary-settings-theme">Studio Sage</span>
              <i class='fticon fticon-format-and-canvas-settings settings-category-chevron' aria-hidden='true'></i>
            </div>
          </button>

          <div class="settings-category-body" id="body-settings-theme">
            <div class="settings-theme-grid" id="editor-settings-theme-grid" role="listbox" aria-label="Color Palette Themes">
              <!-- Populated dynamically by renderEditorThemePicker() -->
            </div>
          </div>
        </section>

        <!-- APP & STANDALONE VERSION INFO -->
        <div class="settings-group settings-group-info editor-settings-app-info" id="editor-settings-app-info">
          <div class="settings-info-row">
            <span class="settings-info-label">Studio Version</span>
            <span class="settings-info-val" id="editor-settings-studio-version">v0.9.8</span>
          </div>
          <div class="settings-info-row is-hidden" id="editor-settings-standalone-row">
            <span class="settings-info-label">Standalone App</span>
            <span class="settings-info-val-group">
              <span class="settings-info-val" id="editor-settings-standalone-version">--</span>
              <span class="standalone-version-badge is-hidden" id="editor-settings-standalone-badge"></span>
            </span>
          </div>
          <div class="settings-info-row settings-standalone-actions is-hidden" id="editor-settings-standalone-actions">
            <button type="button" class="settings-action-btn" id="btn-editor-standalone-update">Check App Update</button>
            <button type="button" class="settings-action-btn" id="btn-editor-standalone-cache">Runtime &amp; Cache</button>
          </div>
        </div>
      </div>

      <!-- 5. Save & Export Buttons (Compact Square Icon for OFTS + Save Settings) -->
      <footer class="modal-footer modal-footer-row">
        <button type="button" class="modal-btn-square" id="btn-settings-save-ofts" onclick="exportCurrentProjectOFTSAction()" title="Save as .ofts" aria-label="Save as .ofts">
          <i class='fticon fticon-save-preset' aria-hidden='true'></i>
        </button>
        <button type="button" class="modal-btn-create" onclick="saveProjectSettingsAction()">
          <span>Save Settings</span>
        </button>
      </footer>
    </div>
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
    if (global.FishStandaloneDetector && typeof global.FishStandaloneDetector.syncSettingsUI === 'function') {
      global.FishStandaloneDetector.syncSettingsUI();
    }
  }

  if (typeof global !== 'undefined') {
    global.FishProjectSettingsUI = {
      ensureMounted: ensureMounted,
      ids: BLOCKS.map(function (b) { return b.id; })
    };
    global.FishSharedUI = global.FishSharedUI || { modules: {} };
    global.FishSharedUI.modules["FishProjectSettingsUI"] = global.FishProjectSettingsUI;
  }

  if (typeof document !== 'undefined') {
    if (document.body) {
      ensureMounted();
    } else if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', ensureMounted);
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
