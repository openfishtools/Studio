/**
 * OpenFishTools Studio - Shared Export & Share Overlay / Modal UI
 * Shared UI module mounted once for both editor.html and desktop.html.
 * Edit this file to update the UI across mobile and desktop editors simultaneously.
 */
(function (global) {
  'use strict';

  const BLOCKS = [
    { id: "export-drawer-backdrop", html: `<div class="export-drawer-backdrop" id="export-drawer-backdrop" aria-hidden="true"></div>` },
    { id: "export-fs-overlay", html: `<div class="export-fs-overlay" id="export-fs-overlay" role="dialog" aria-modal="true" aria-label="Export">

    <div class="export-fs-inner">
    <!-- Header -->
    <div class="export-fs-header">
      <button type="button" class="export-fs-back-btn" id="export-fs-close-btn" title="Close" aria-label="Close Export">
        <i class='fticon fticon-close-export' style='width:1.25rem;height:1.25rem;font-size:1.25rem;line-height:1;' aria-hidden='true'></i>
      </button>
      <span class="export-fs-title">Export</span>
      <span class="export-fs-subtitle" id="export-fs-subtitle">Select format</span>
    </div>

    <!-- Options list -->
    <div class="export-fs-body" id="export-fs-body">

      <!-- 1. Export Video -->
      <div class="export-option-card" data-export-type="video" role="radio" aria-checked="false" tabindex="0">
        <div class="export-option-radio">
          <div class="export-option-radio-dot"></div>
        </div>
        <div class="export-option-info">
          <span class="export-option-label">Export Video</span>
          <span class="export-option-desc" id="export-card-desc-video">MP4 · 1080p · 60 FPS</span>
        </div>
        <button type="button" class="export-option-chevron" data-settings-panel="export-settings-video" title="Video settings" aria-label="Video settings">
          <i class='fticon fticon-video-settings' style='width:1.125rem;height:1.125rem;font-size:1.125rem;line-height:1;' aria-hidden='true'></i>
        </button>
      </div>

      <!-- 1b. Interface Video (Preview + Auto-Scrolling Timeline) -->
      <div class="export-option-card" data-export-type="interface" role="radio" aria-checked="false" tabindex="0">
        <div class="export-option-radio">
          <div class="export-option-radio-dot"></div>
        </div>
        <div class="export-option-info">
          <span class="export-option-label">Interface Video</span>
          <span class="export-option-desc" id="export-card-desc-interface">MP4 · 9:16 Mobile · 1080p · 60 FPS</span>
        </div>
        <button type="button" class="export-option-chevron" data-settings-panel="export-settings-interface" title="Interface video settings" aria-label="Interface video settings">
          <i class='fticon fticon-video-settings' style='width:1.125rem;height:1.125rem;font-size:1.125rem;line-height:1;' aria-hidden='true'></i>
        </button>
      </div>

      <!-- 2. Current Frame -->
      <div class="export-option-card" data-export-type="frame" role="radio" aria-checked="false" tabindex="0">
        <div class="export-option-radio">
          <div class="export-option-radio-dot"></div>
        </div>
        <div class="export-option-info">
          <span class="export-option-label">Current Frame</span>
          <span class="export-option-desc" id="export-card-desc-frame">PNG image</span>
        </div>
        <button type="button" class="export-option-chevron" data-settings-panel="" title="" aria-label="" style="opacity:0;pointer-events:none;">
          <i class='fticon fticon-video-settings' style='width:1.125rem;height:1.125rem;font-size:1.125rem;line-height:1;' aria-hidden='true'></i>
        </button>
      </div>

      <!-- 3. Image Sequence -->
      <div class="export-option-card" data-export-type="sequence" role="radio" aria-checked="false" tabindex="0">
        <div class="export-option-radio">
          <div class="export-option-radio-dot"></div>
        </div>
        <div class="export-option-info">
          <span class="export-option-label">Image Sequence</span>
          <span class="export-option-desc" id="export-card-desc-sequence">ZIP (PNG)</span>
        </div>
        <button type="button" class="export-option-chevron" data-settings-panel="export-settings-sequence" title="Sequence settings" aria-label="Sequence settings">
          <i class='fticon fticon-video-settings' style='width:1.125rem;height:1.125rem;font-size:1.125rem;line-height:1;' aria-hidden='true'></i>
        </button>
      </div>

      <!-- 4. Project File -->
      <div class="export-option-card" data-export-type="project" role="radio" aria-checked="false" tabindex="0">
        <div class="export-option-radio">
          <div class="export-option-radio-dot"></div>
        </div>
        <div class="export-option-info">
          <span class="export-option-label">Project File</span>
          <span class="export-option-desc">.ofts project file</span>
        </div>
        <button type="button" class="export-option-chevron" data-settings-panel="" title="" aria-label="" style="opacity:0;pointer-events:none;">
          <i class='fticon fticon-video-settings' style='width:1.125rem;height:1.125rem;font-size:1.125rem;line-height:1;' aria-hidden='true'></i>
        </button>
      </div>

      <!-- 5. Project Link -->
      <div class="export-option-card" data-export-type="link" role="radio" aria-checked="false" tabindex="0">
        <div class="export-option-radio">
          <div class="export-option-radio-dot"></div>
        </div>
        <div class="export-option-info">
          <span class="export-option-label">Project Link</span>
          <span class="export-option-desc">Link + QR code (max 15MB)</span>
        </div>
        <button type="button" class="export-option-chevron" data-settings-panel="" title="" aria-label="" style="opacity:0;pointer-events:none;">
          <i class='fticon fticon-video-settings' style='width:1.125rem;height:1.125rem;font-size:1.125rem;line-height:1;' aria-hidden='true'></i>
        </button>
      </div>

    </div><!-- /export-fs-body -->

    <!-- Footer: Next -->
    <div class="export-fs-footer">
      <button type="button" class="export-fs-next-btn" id="export-fs-next-btn" disabled>
        <i class='fticon fticon-export-fs-next-btn' style='width:1.125rem;height:1.125rem;font-size:1.125rem;line-height:1;' aria-hidden='true'></i>
        <span id="export-fs-next-label">Render</span>
      </button>
    </div>

    </div><!-- /export-fs-inner -->
  </div>` },
    { id: "export-settings-video", html: `<div class="export-settings-panel" id="export-settings-video" role="dialog" aria-modal="true" aria-label="Video Export Settings">
    <div class="export-fs-inner">
    <div class="export-settings-header">
      <button type="button" class="export-fs-back-btn" data-close-settings="export-settings-video" title="Back" aria-label="Back">
        <i class='fticon fticon-close-export' style='width:1.25rem;height:1.25rem;font-size:1.25rem;line-height:1;' aria-hidden='true'></i>
      </button>
      <span class="export-settings-title">Video Settings</span>
    </div>
    <div class="export-settings-body">
      <!-- Filename -->
      <div class="export-setting-group">
        <span class="export-setting-label">File Name</span>
        <input type="text" class="export-setting-select" id="export-video-filename" placeholder="New_Project" spellcheck="false" autocomplete="off" style="font-family:var(--font-brand);font-size:0.875rem;font-weight:600;background-image:none;padding-right:0.875rem;">
      </div>
      <!-- 1. Resolution Dropdown Row -->
      <div class="modal-form-row" id="row-export-video-resolution">
        <label class="modal-label">Resolution</label>
        <div class="resolution-ctrl-wrap" id="container-export-video-resolution">
          <div class="custom-dropdown" id="dropdown-export-video-resolution" data-value="1080p">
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
          <div class="custom-res-liquid-wrap custom-resolution-inputs is-locked" id="export-video-custom-res-wrap" style="display: none;">
            <svg class="liquid-res-svg" viewBox="0 0 166 38" aria-hidden="true">
              <rect class="liquid-box-left" x="0" y="0" width="62" height="38" rx="10"/>
              <rect class="liquid-box-right" x="104" y="0" width="62" height="38" rx="10"/>
              <circle class="liquid-center-circle" cx="83" cy="19" r="14"/>
              <path class="liquid-waist" d="M 52,0 C 66,0 72,5 83,5 C 94,5 100,0 114,0 L 114,38 C 100,38 94,33 83,33 C 72,33 66,38 52,38 Z"/>
            </svg>
            <input type="number" id="export-video-custom-res-w" class="custom-res-box" placeholder="W" value="1920" aria-label="Width">
            <button type="button" id="export-video-btn-link-res" class="custom-res-link-btn is-locked" title="Lock Aspect Ratio" aria-label="Lock aspect ratio">
              <i class='fticon fticon-custom-resolution res-link-icon res-link-icon-linked' aria-hidden='true'></i>
              <i class='fticon fticon-lock-aspect-ratio res-link-icon res-link-icon-unlinked' aria-hidden='true'></i>
            </button>
            <input type="number" id="export-video-custom-res-h" class="custom-res-box" placeholder="H" value="1080" aria-label="Height">
          </div>
        </div>
      </div>

      <!-- 2. FPS Dropdown Row -->
      <div class="modal-form-row" id="row-export-video-fps">
        <label class="modal-label">FPS</label>
        <div class="modal-fps-ctrl">
          <input type="number" id="export-video-fps" class="modal-fps-input" min="1" max="240" value="60" aria-label="Frame Rate">
          <span class="modal-fps-unit">FPS</span>
        </div>
      </div>
      <!-- Codec -->
      <div class="export-setting-group">
        <span class="export-setting-label">Video Codec</span>
        <div class="export-format-pill-row" id="export-video-codec-grid">
          <button type="button" class="export-format-pill is-active" data-video-codec="h264">H.264 (AVC)</button>
          <button type="button" class="export-format-pill" data-video-codec="h265" id="btn-export-codec-h265">H.265 (HEVC)</button>
          <button type="button" class="export-format-pill" data-video-codec="prores" id="btn-export-codec-prores">ProRes</button>
        </div>
      </div>
      <!-- Transparency -->
      <div class="export-setting-group is-hidden" id="group-export-video-transparency">
        <span class="export-setting-label">Transparency</span>
        <div class="export-setting-toggle-row">
          <span class="export-setting-toggle-label-text">Export Transparency (RGBA)</span>
          <label class="export-setting-toggle">
            <input type="checkbox" id="export-video-transparent">
            <span class="export-toggle-track"></span>
          </label>
        </div>
      </div>
      <!-- Bitrate / Quality -->
      <div class="export-setting-group" id="group-export-video-quality">
        <span class="export-setting-label">Quality Preset</span>
        <div class="export-format-pill-row">
          <button type="button" class="export-format-pill" data-video-bitrate="light">Light</button>
          <button type="button" class="export-format-pill is-active" data-video-bitrate="normal">Normal</button>
          <button type="button" class="export-format-pill" data-video-bitrate="detail">Detail</button>
        </div>
      </div>
      <!-- Audio -->
      <div class="export-setting-group">
        <span class="export-setting-label">Audio</span>
        <div class="export-setting-toggle-row">
          <span class="export-setting-toggle-label-text">Include Audio Track</span>
          <label class="export-setting-toggle">
            <input type="checkbox" id="export-video-audio" checked>
            <span class="export-toggle-track"></span>
          </label>
        </div>
      </div>
    </div>
    <div class="export-fs-footer">
      <button type="button" class="export-fs-next-btn" data-settings-render="video">
        <i class='fticon fticon-export-fs-next-btn' style='width:1.125rem;height:1.125rem;font-size:1.125rem;line-height:1;' aria-hidden='true'></i>
        <span>Render</span>
      </button>
    </div>
    </div><!-- /export-fs-inner -->
  </div>` },
    { id: "export-settings-interface", html: `<div class="export-settings-panel" id="export-settings-interface" role="dialog" aria-modal="true" aria-label="Interface Video Export Settings">
    <div class="export-fs-inner">
    <div class="export-settings-header">
      <button type="button" class="export-fs-back-btn" data-close-settings="export-settings-interface" title="Back" aria-label="Back">
        <i class='fticon fticon-close-export' style='width:1.25rem;height:1.25rem;font-size:1.25rem;line-height:1;' aria-hidden='true'></i>
      </button>
      <span class="export-settings-title">Interface Video Settings</span>
    </div>
    <div class="export-settings-body">
      <!-- Filename -->
      <div class="export-setting-group">
        <span class="export-setting-label">File Name</span>
        <input type="text" class="export-setting-select" id="export-interface-filename" placeholder="New_Project_Interface" spellcheck="false" autocomplete="off" style="font-family:var(--font-brand);font-size:0.875rem;font-weight:600;background-image:none;padding-right:0.875rem;">
      </div>
      <!-- Layout Preset -->
      <div class="export-setting-group">
        <span class="export-setting-label">Layout</span>
        <div class="export-format-pill-row">
          <button type="button" class="export-format-pill is-active" data-interface-layout="mobile">Portrait (9:16)</button>
          <button type="button" class="export-format-pill" data-interface-layout="desktop">Landscape (16:9)</button>
        </div>
      </div>
      <!-- Resolution Dropdown Row -->
      <div class="modal-form-row" id="row-export-interface-resolution">
        <label class="modal-label">Resolution</label>
        <div class="resolution-ctrl-wrap" id="container-export-interface-resolution">
          <div class="custom-dropdown" id="dropdown-export-interface-resolution" data-value="1080p">
            <button type="button" class="custom-dropdown-trigger" aria-haspopup="listbox" aria-expanded="false" aria-label="Select Interface Resolution">
              <span class="custom-dropdown-label">1080p</span>
              <i class='fticon fticon-select-animation-target custom-dropdown-arrow' style='width:0.875rem;height:0.875rem;font-size:0.875rem;line-height:1;' aria-hidden='true'></i>
            </button>
            <div class="custom-dropdown-menu" role="listbox">
              <div class="custom-dropdown-item" role="option" data-val="4K">4K</div>
              <div class="custom-dropdown-item" role="option" data-val="2K">2K</div>
              <div class="custom-dropdown-item is-selected" role="option" data-val="1080p">1080p</div>
              <div class="custom-dropdown-item" role="option" data-val="720p">720p</div>
              <div class="custom-dropdown-item" role="option" data-val="480p">480p</div>
              <div class="custom-dropdown-item" role="option" data-val="360p">360p</div>
            </div>
          </div>
        </div>
      </div>
      <!-- FPS Row -->
      <div class="modal-form-row" id="row-export-interface-fps">
        <label class="modal-label">FPS</label>
        <div class="modal-fps-ctrl">
          <input type="number" id="export-interface-fps" class="modal-fps-input" min="1" max="240" value="60" aria-label="Interface Video Frame Rate">
          <span class="modal-fps-unit">FPS</span>
        </div>
      </div>
      <!-- Timeline Auto-Scroll Mode -->
      <div class="export-setting-group">
        <span class="export-setting-label">Timeline Auto-Scroll</span>
        <div class="export-format-pill-row">
          <button type="button" class="export-format-pill is-active" data-interface-scroll="follow-top">Follow Top</button>
          <button type="button" class="export-format-pill" data-interface-scroll="auto-center">Auto-Center</button>
          <button type="button" class="export-format-pill" data-interface-scroll="static">Static</button>
        </div>
      </div>
      <!-- Timeline Display Toggles -->
      <div class="export-setting-group">
        <span class="export-setting-label">Timeline Display</span>
        <div class="export-setting-toggle-row">
          <span class="export-setting-toggle-label-text">Select All Layers</span>
          <label class="export-setting-toggle">
            <input type="checkbox" id="export-interface-highlight" checked>
            <span class="export-toggle-track"></span>
          </label>
        </div>
        <div class="export-setting-toggle-row">
          <span class="export-setting-toggle-label-text">Show Keyframes</span>
          <label class="export-setting-toggle">
            <input type="checkbox" id="export-interface-keyframes" checked>
            <span class="export-toggle-track"></span>
          </label>
        </div>
        <div class="export-setting-toggle-row">
          <span class="export-setting-toggle-label-text">Show Active Wireframe</span>
          <label class="export-setting-toggle">
            <input type="checkbox" id="export-interface-wireframe" checked>
            <span class="export-toggle-track"></span>
          </label>
        </div>
        <div class="export-setting-toggle-row">
          <span class="export-setting-toggle-label-text">In/Out Zoom</span>
          <label class="export-setting-toggle">
            <input type="checkbox" id="export-interface-inout-zoom" checked>
            <span class="export-toggle-track"></span>
          </label>
        </div>
        <div class="export-setting-toggle-row">
          <span class="export-setting-toggle-label-text">Interface Motion Blur</span>
          <label class="export-setting-toggle">
            <input type="checkbox" id="export-interface-motion-blur">
            <span class="export-toggle-track"></span>
          </label>
        </div>
      </div>
      <!-- Codec -->
      <div class="export-setting-group">
        <span class="export-setting-label">Video Codec</span>
        <div class="export-format-pill-row" id="export-interface-codec-grid">
          <button type="button" class="export-format-pill is-active" data-interface-codec="h264">H.264 (AVC)</button>
          <button type="button" class="export-format-pill" data-interface-codec="h265" id="btn-export-interface-codec-h265">H.265 (HEVC)</button>
        </div>
      </div>
      <!-- Bitrate / Quality -->
      <div class="export-setting-group" id="group-export-interface-quality">
        <span class="export-setting-label">Quality Preset</span>
        <div class="export-format-pill-row">
          <button type="button" class="export-format-pill" data-interface-bitrate="light">Light</button>
          <button type="button" class="export-format-pill is-active" data-interface-bitrate="normal">Normal</button>
          <button type="button" class="export-format-pill" data-interface-bitrate="detail">Detail</button>
        </div>
      </div>
      <!-- Audio -->
      <div class="export-setting-group">
        <span class="export-setting-label">Audio</span>
        <div class="export-setting-toggle-row">
          <span class="export-setting-toggle-label-text">Include Audio Track</span>
          <label class="export-setting-toggle">
            <input type="checkbox" id="export-interface-audio" checked>
            <span class="export-toggle-track"></span>
          </label>
        </div>
      </div>
    </div>
    <div class="export-fs-footer">
      <button type="button" class="export-fs-next-btn" data-settings-render="interface">
        <i class='fticon fticon-export-fs-next-btn' style='width:1.125rem;height:1.125rem;font-size:1.125rem;line-height:1;' aria-hidden='true'></i>
        <span>Render</span>
      </button>
    </div>
    </div><!-- /export-fs-inner -->
  </div>` },
    { id: "export-settings-sequence", html: `<div class="export-settings-panel" id="export-settings-sequence" role="dialog" aria-modal="true" aria-label="Image Sequence Export Settings">
    <div class="export-fs-inner">
    <div class="export-settings-header">
      <button type="button" class="export-fs-back-btn" data-close-settings="export-settings-sequence" title="Back" aria-label="Back">
        <i class='fticon fticon-close-export' style='width:1.25rem;height:1.25rem;font-size:1.25rem;line-height:1;' aria-hidden='true'></i>
      </button>
      <span class="export-settings-title">Image Sequence Settings</span>
    </div>
    <div class="export-settings-body">
      <!-- 1. Aspect Ratio (Visual Frames) -->
      <div class="modal-form-group">
        <label class="modal-label">ASPECT RATIO</label>
        <div class="modal-aspect-grid" id="export-seq-aspect-grid">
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
      <div class="modal-form-row" id="row-export-seq-resolution">
        <label class="modal-label">Resolution</label>
        <div class="resolution-ctrl-wrap" id="container-export-seq-resolution">
          <div class="custom-dropdown" id="dropdown-export-seq-resolution" data-value="1080p">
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
          <div class="custom-res-liquid-wrap custom-resolution-inputs is-locked" id="export-seq-custom-res-wrap" style="display: none;">
            <svg class="liquid-res-svg" viewBox="0 0 166 38" aria-hidden="true">
              <rect class="liquid-box-left" x="0" y="0" width="62" height="38" rx="10"/>
              <rect class="liquid-box-right" x="104" y="0" width="62" height="38" rx="10"/>
              <circle class="liquid-center-circle" cx="83" cy="19" r="14"/>
              <path class="liquid-waist" d="M 52,0 C 66,0 72,5 83,5 C 94,5 100,0 114,0 L 114,38 C 100,38 94,33 83,33 C 72,33 66,38 52,38 Z"/>
            </svg>
            <input type="number" id="export-seq-custom-res-w" class="custom-res-box" placeholder="W" value="1920" aria-label="Width">
            <button type="button" id="export-seq-btn-link-res" class="custom-res-link-btn is-locked" title="Lock Aspect Ratio" aria-label="Lock aspect ratio">
              <i class='fticon fticon-custom-resolution res-link-icon res-link-icon-linked' aria-hidden='true'></i>
              <i class='fticon fticon-lock-aspect-ratio res-link-icon res-link-icon-unlinked' aria-hidden='true'></i>
            </button>
            <input type="number" id="export-seq-custom-res-h" class="custom-res-box" placeholder="H" value="1080" aria-label="Height">
          </div>
        </div>
      </div>

      <!-- 3. FPS Dropdown Row -->
      <div class="modal-form-row" id="row-export-seq-fps">
        <label class="modal-label">FPS</label>
        <div class="modal-fps-ctrl">
          <input type="number" id="export-seq-fps" class="modal-fps-input" min="1" max="240" value="60" aria-label="Frame Rate">
          <span class="modal-fps-unit">FPS</span>
        </div>
      </div>
      <!-- Format -->
      <div class="export-setting-group">
        <span class="export-setting-label">Export Format</span>
        <div class="export-format-pill-row">
          <button type="button" class="export-format-pill is-active" data-seq-format="zip">.zip (PNG)</button>
        </div>
      </div>
    </div>
    <div class="export-fs-footer">
      <button type="button" class="export-fs-next-btn" data-settings-render="sequence">
        <i class='fticon fticon-export-fs-next-btn' style='width:1.125rem;height:1.125rem;font-size:1.125rem;line-height:1;' aria-hidden='true'></i>
        <span>Render</span>
      </button>
    </div>
    </div><!-- /export-fs-inner -->
  </div>` },
    { id: "qr-share-backdrop", html: `<div class="qr-share-backdrop" id="qr-share-backdrop" role="dialog" aria-modal="true" aria-label="Share Project QR Code">
    <div class="qr-share-wrapper">
      <div class="qr-share-card" id="qr-share-card">
        <!-- Rendered Card Preview Image (100% WYSIWYG match with Download) -->
        <img class="qr-share-rendered-img" id="qr-share-rendered-img" src="" alt="Project Share Card" draggable="false">
        <!-- Hidden scratch container for QRCode.js raw generation -->
        <div id="qr-share-qr-wrap" style="position: absolute; left: -624.9375rem; top: -624.9375rem; visibility: hidden; width: 31.25rem; height: 31.25rem;" aria-hidden="true"></div>
      </div><!-- /qr-share-card -->
      <!-- Buttons below card -->
      <div class="qr-share-actions">
        <!-- Copy link -->
        <button type="button" class="qr-share-action-btn" id="qr-btn-copy" title="Copy Link">
          <i class='fticon fticon-copy-link' style='width:1.25rem;height:1.25rem;font-size:1.25rem;line-height:1;' aria-hidden='true'></i>
        </button>
        <!-- Download as PNG -->
        <button type="button" class="qr-share-action-btn" id="qr-btn-download" title="Download as PNG">
          <i class='fticon fticon-download-as-png' style='width:1.25rem;height:1.25rem;font-size:1.25rem;line-height:1;' aria-hidden='true'></i>
        </button>
        <!-- Close -->
        <button type="button" class="qr-share-action-btn" id="qr-btn-close" title="Close">
          <i class='fticon fticon-close-2' style='width:1.25rem;height:1.25rem;font-size:1.25rem;line-height:1;' aria-hidden='true'></i>
        </button>
      </div>
    </div>
  </div>` },
    { id: "modal-export-video", html: `<div class="modal-backdrop" id="modal-export-video" role="dialog" aria-modal="true" aria-label="Export Video Dialog">
    <div class="modal-card" onclick="event.stopPropagation()">
      <header class="modal-header">
        <h3 class="modal-title">Export Video</h3>
      </header>

      <div class="modal-body">
        <!-- 1. File Name Field -->
        <div class="modal-form-group">
          <label class="modal-label" for="export-video-modal-filename">FILE NAME</label>
          <input type="text" class="modal-input" id="export-video-modal-filename" placeholder="New_Project" spellcheck="false" autocomplete="off">
        </div>


        <!-- 3. Bitrate Quality Field -->
        <div class="modal-form-group">
          <label class="modal-label">BITRATE QUALITY</label>
          <div class="segmented-switch is-pill export-bitrate-switch" id="export-bitrate-switch" role="tablist">
            <button type="button" class="segmented-switch-item" data-value="light" role="tab" aria-selected="false">Light</button>
            <button type="button" class="segmented-switch-item is-active is-selected" data-value="normal" role="tab" aria-selected="true">Normal</button>
            <button type="button" class="segmented-switch-item" data-value="detail" role="tab" aria-selected="false">Detail</button>
          </div>
        </div>
      </div>

      <footer class="modal-footer">
        <button type="button" class="modal-btn-create" id="btn-modal-start-export" title="Render and Export Video">
          <i class='fticon fticon-icon' style='width:1.125rem;height:1.125rem;font-size:1.125rem;line-height:1;' aria-hidden='true'></i>
          <span>Export Video</span>
        </button>
      </footer>
    </div>
  </div>` },
    { id: "modal-export-project-link", html: `<div class="modal-backdrop" id="modal-export-project-link" role="dialog" aria-modal="true" aria-label="Share Project Link Dialog">
    <div class="modal-card" onclick="event.stopPropagation()">
      <header class="modal-header">
        <h3 class="modal-title">Share Project Link</h3>
      </header>

      <div class="modal-body">
        <div class="project-link-preview-card" id="export-link-preview-card">
          <div class="project-link-thumb-box" id="export-link-thumb-box">
            <div class="project-thumb-placeholder">
              <i class='fticon fticon-share-project-link-dialog' style='width:1.5rem;height:1.5rem;font-size:1.5rem;line-height:1;' aria-hidden='true'></i>
            </div>
          </div>
          <div class="project-link-details">
            <span class="project-link-title" id="export-link-project-name">Project</span>
            <div class="project-link-meta">
              <span class="project-link-badge" id="export-link-project-size">--</span>
              <span class="project-link-specs" id="export-link-project-specs">1080p • 60 fps</span>
            </div>
          </div>
        </div>

        <div class="modal-form-group">
          <label class="modal-label" for="export-project-link-input">PROJECT LINK</label>
          <div style="display: flex; gap: 0.5rem;">
            <input type="text" class="modal-input" id="export-project-link-input" readonly spellcheck="false" autocomplete="off" style="flex: 1;" placeholder="Generating unique link...">
            <button type="button" id="btn-copy-project-link" title="Copy Link" style="flex-shrink: 0; padding: 0 1rem; border-radius: 0.5rem; background-color: var(--color-primary); color: var(--bg-canvas); font-family: var(--font-brand); font-size: 0.8125rem; font-weight: 700; border: none; cursor: pointer; transition: opacity 0.15s ease;">
              Copy
            </button>
          </div>
        </div>

        <div class="modal-link-status" id="export-link-status-text" style="font-size: 0.75rem; color: var(--text-muted); font-family: var(--font-brand); min-height: 1.125rem; margin-top: 0.25rem;">
        </div>
      </div>

      <footer class="modal-footer" style="display: flex; gap: 0.5rem; justify-content: flex-end;">
        <button type="button" class="modal-btn-cancel" onclick="window.Modal && window.Modal.close()" style="background-color: var(--bg-panel-inner); color: var(--text-primary); border: none; border-radius: 0.5rem; padding: 0.5rem 1rem; font-family: var(--font-brand); font-size: 0.8125rem; font-weight: 700; cursor: pointer;">
          Close
        </button>
        <button type="button" class="modal-btn-create" id="btn-generate-project-link" style="margin: 0;">
          <i class='fticon fticon-btn-generate-project-link' style='width:1.125rem;height:1.125rem;font-size:1.125rem;line-height:1;' aria-hidden='true'></i>
          <span>Share as Link</span>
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
  }

  if (typeof global !== 'undefined') {
    global.FishExportUI = {
      ensureMounted: ensureMounted,
      ids: BLOCKS.map(function (b) { return b.id; })
    };
    global.FishSharedUI = global.FishSharedUI || { modules: {} };
    global.FishSharedUI.modules["FishExportUI"] = global.FishExportUI;
  }

  if (typeof document !== 'undefined') {
    if (document.body) {
      ensureMounted();
    } else if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', ensureMounted);
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
