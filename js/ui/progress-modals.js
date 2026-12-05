/**
 * OpenFishTools Studio - Shared Export & OFTS Progress Modals
 * Single source of truth for #editor-export-progress-overlay and #modal-ofts-progress
 * across index.html, editor.html, and desktop.html.
 */
(function (global) {
  'use strict';

  const EXPORT_PROGRESS_OVERLAY_HTML = `
  <div class="export-progress-overlay" id="editor-export-progress-overlay" role="dialog" aria-modal="true" aria-hidden="true" style="display: none;">
    <div class="export-progress-modal">
      <div class="export-progress-preview-wrap">
        <canvas class="export-progress-preview-canvas" id="export-progress-preview-canvas" aria-label="Current rendered video frame preview"></canvas>
      </div>
      <div class="export-progress-title-row">
        <h3 class="export-progress-title" id="export-progress-title">Exporting video</h3>
        <span class="export-progress-percent" id="export-progress-percent">0%</span>
      </div>
      <div class="export-progress-bar-track">
        <div class="export-progress-bar-fill" id="export-progress-fill" style="width: 0%;"></div>
      </div>
      <p class="export-progress-note" id="export-progress-note"></p>
      <div class="export-progress-footer">
        <span class="export-progress-stage" id="export-progress-stage">Preparing...</span>
        <button type="button" class="export-cancel-btn" id="btn-export-cancel">Cancel</button>
      </div>
    </div>
  </div>`;

  const OFTS_PROGRESS_MODAL_HTML = `
  <div class="modal-backdrop" id="modal-ofts-progress" role="dialog" aria-modal="true" aria-label="Export OFTS Progress">
    <div class="modal-card modal-progress-card" onclick="event.stopPropagation()">
      <h3 class="modal-title modal-progress-title" id="ofts-progress-title">Exporting .ofts</h3>
      <div class="modal-progress-track">
        <div class="modal-progress-fill" id="ofts-progress-fill" style="width: 0%;"></div>
      </div>
      <div class="modal-progress-details">
        <span class="modal-progress-percent" id="ofts-progress-percent">0%</span>
        <span class="modal-progress-status" id="ofts-progress-status">Packing project...</span>
      </div>
    </div>
  </div>`;

  function appendMarkup(html) {
    if (typeof document === 'undefined' || !document.body) return null;
    const temp = document.createElement('div');
    temp.innerHTML = html.trim();
    const el = temp.firstElementChild;
    if (el) {
      document.body.appendChild(el);
    }
    return el;
  }

  function ensureMounted(forceExportOverlay) {
    if (typeof document === 'undefined' || !document.body) return;

    const isEditorShell = Boolean(
      forceExportOverlay ||
      document.querySelector('.editor-viewport, .desktop-workstation, .desktop-viewport')
    );

    if (isEditorShell && !document.getElementById('editor-export-progress-overlay')) {
      appendMarkup(EXPORT_PROGRESS_OVERLAY_HTML);
    }

    if (!document.getElementById('modal-ofts-progress')) {
      appendMarkup(OFTS_PROGRESS_MODAL_HTML);
    }
  }

  if (typeof global !== 'undefined') {
    global.FishProgressModals = {
      ensureMounted: ensureMounted
    };
  }

  if (typeof document !== 'undefined') {
    if (document.body) {
      ensureMounted(false);
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () {
        ensureMounted(false);
      });
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
