/**
 * OpenFishTools Studio - Shared Editor Modals UI (Effects, Presets, Elements, Welcome, Donate)
 * Shared UI module mounted once for both editor.html and desktop.html.
 * Edit this file to update the UI across mobile and desktop editors simultaneously.
 */
(function (global) {
  'use strict';

  const BLOCKS = [
    { id: "modal-quick-effects", html: `<div class="modal-backdrop" id="modal-quick-effects" role="dialog" aria-modal="true" aria-label="Quick Effects Palette">
    <div class="modal-card quick-effects-card" onclick="event.stopPropagation()">
      <div class="quick-effects-header">
        <div class="quick-effects-search-wrap">
          <i class='fticon fticon-quick-effects-palette quick-effects-search-icon' aria-hidden='true'></i>
          <input type="text" class="quick-effects-input" id="quick-effects-input" placeholder="Search effects to add..." autocomplete="off" spellcheck="false" />
        </div>
        <span class="quick-effects-target-badge" id="quick-effects-target-badge">1 Layer</span>
      </div>
      <div class="quick-effects-list" id="quick-effects-list" role="listbox">
        <!-- Rendered dynamically -->
      </div>
      <div class="quick-effects-footer">
        <div class="quick-effects-hint"><kbd class="quick-effects-kbd">↑↓</kbd> navigate</div>
        <div class="quick-effects-hint"><kbd class="quick-effects-kbd">↵</kbd> add effect</div>
        <div class="quick-effects-hint"><kbd class="quick-effects-kbd">esc</kbd> dismiss</div>
      </div>
    </div>
  </div>` },
    { id: "modal-effect-presets", html: `<div class="modal-backdrop" id="modal-effect-presets" role="dialog" aria-modal="true" aria-label="Effect Preset Gallery">
    <div class="modal-card preset-gallery-modal-card" onclick="event.stopPropagation()">
      <header class="modal-header">
        <h3 class="modal-title">Preset Gallery</h3>
        <div class="preset-gallery-header-right">
          <button type="button" class="preset-header-btn" id="btn-export-all-presets" title="Export Presets JSON">
            <i class='fticon fticon-export-presets-json' style='width:0.875rem;height:0.875rem;font-size:0.875rem;line-height:1;' aria-hidden='true'></i>
            <span>Export</span>
          </button>
          <label class="preset-header-btn" style="cursor: pointer;" title="Import Presets JSON">
            <i class='fticon fticon-import-presets-json' style='width:0.875rem;height:0.875rem;font-size:0.875rem;line-height:1;' aria-hidden='true'></i>
            <span>Import</span>
            <input type="file" id="input-import-presets" accept=".json,.fishpreset" style="display: none;" />
          </label>
          <button type="button" class="modal-btn-close" aria-label="Close" onclick="Modal.close('modal-effect-presets')">
            <i class='fticon fticon-close-3' style='width:1.125rem;height:1.125rem;font-size:1.125rem;line-height:1;' aria-hidden='true'></i>
          </button>
        </div>
      </header>

      <div class="preset-gallery-filter-bar">
        <div class="preset-gallery-search-wrap">
          <i class='fticon fticon-quick-effects-palette preset-search-icon' aria-hidden='true'></i>
          <input type="text" class="preset-search-input" id="preset-search-input" placeholder="Search presets..." autocomplete="off" />
        </div>
      </div>

      <div class="preset-gallery-list" id="preset-gallery-list">
        <!-- Rendered dynamically -->
      </div>
    </div>
  </div>` },
    { id: "modal-save-effect-preset", html: `<div class="modal-backdrop" id="modal-save-effect-preset" role="dialog" aria-modal="true" aria-label="Save Effect Preset Dialog">
    <div class="modal-card form-modal-card" onclick="event.stopPropagation()">
      <header class="modal-header">
        <h3 class="modal-title">Save Effect Preset</h3>
        <button type="button" class="modal-btn-close" aria-label="Close" onclick="Modal.close('modal-save-effect-preset')">
          <i class='fticon fticon-close-3' style='width:1.125rem;height:1.125rem;font-size:1.125rem;line-height:1;' aria-hidden='true'></i>
        </button>
      </header>
      <div class="modal-form-body">
        <div class="modal-form-group">
          <label class="modal-form-label" for="input-preset-name">Preset Name</label>
          <input type="text" id="input-preset-name" class="modal-form-input" placeholder="Enter preset name..." autocomplete="off" />
        </div>
      </div>
      <footer class="modal-footer modal-footer-row">
        <button type="button" class="modal-btn modal-btn-secondary" onclick="Modal.close('modal-save-effect-preset')">Cancel</button>
        <button type="button" class="modal-btn modal-btn-create" id="btn-confirm-save-preset">Save Preset</button>
      </footer>
    </div>
  </div>` },
    { id: "modal-save-element", html: `<div class="modal-backdrop" id="modal-save-element" role="dialog" aria-modal="true" aria-label="Save Element Dialog">
    <div class="modal-card form-modal-card" onclick="event.stopPropagation()">
      <header class="modal-header">
        <h3 class="modal-title">Save as Element</h3>
        <button type="button" class="modal-btn-close" aria-label="Close" onclick="Modal.close('modal-save-element')">
          <i class='fticon fticon-close-3' style='width:1.125rem;height:1.125rem;font-size:1.125rem;line-height:1;' aria-hidden='true'></i>
        </button>
      </header>
      <div class="modal-form-body">
        <div class="modal-form-group">
          <label class="modal-form-label" for="input-element-name">Element Name</label>
          <input type="text" id="input-element-name" class="modal-form-input" placeholder="Enter element name..." autocomplete="off" />
        </div>
      </div>
      <footer class="modal-footer modal-footer-row">
        <button type="button" class="modal-btn modal-btn-secondary" onclick="Modal.close('modal-save-element')">Cancel</button>
        <button type="button" class="modal-btn modal-btn-create" id="btn-confirm-save-element">Save Element</button>
      </footer>
    </div>
  </div>` },
    { id: "modal-welcome", html: `<div class="modal-backdrop" id="modal-welcome" role="dialog" aria-modal="true" aria-label="Welcome Notice Dialog"></div>` },
    { id: "modal-donate", html: `<div class="modal-backdrop" id="modal-donate" role="dialog" aria-modal="true" aria-label="Donate Dialog">
    <div class="modal-card donate-modal-card" onclick="event.stopPropagation()">
      <header class="donate-modal-header">
        <div class="donate-header-title-box">
          <i class='fticon fticon-heart' style='width:1.25rem;height:1.25rem;font-size:1.25rem;line-height:1;' aria-hidden='true'></i>
          <h3 class="modal-title">Support OpenFishTools</h3>
        </div>
        <button type="button" class="modal-btn-close" aria-label="Close" onclick="Modal.close()">
          <i class='fticon fticon-close-3' style='width:1.125rem;height:1.125rem;font-size:1.125rem;line-height:1;' aria-hidden='true'></i>
        </button>
      </header>

      <div class="donate-modal-body">
        <p class="donate-lead-text">Your donation directly supports server costs, active feature development, and keeps OpenFishTools free &amp; open-source for everyone.</p>

        <div class="donate-cards-grid">
          <!-- Saweria -->
          <a href="https://saweria.co/cutefishaep" target="_blank" rel="noopener noreferrer" class="donate-card-btn">
            <div class="donate-card-left">
              <div class="donate-icon-badge">
                <i class='fticon fticon-heart' style='width:1.25rem;height:1.25rem;font-size:1.25rem;line-height:1;' aria-hidden='true'></i>
              </div>
              <div class="donate-card-meta">
                <span class="donate-card-name">Saweria</span>
                <span class="donate-card-desc">Gopay, OVO, DANA, LinkAja, QRIS</span>
              </div>
            </div>
            <div class="donate-card-arrow">
              <i class='fticon fticon-open-changelog-md' style='width:1.125rem;height:1.125rem;font-size:1.125rem;line-height:1;' aria-hidden='true'></i>
            </div>
          </a>

          <!-- PayPal -->
          <a href="https://www.paypal.com/paypalme/cutefishae" target="_blank" rel="noopener noreferrer" class="donate-card-btn">
            <div class="donate-card-left">
              <div class="donate-icon-badge">
                <i class='fticon fticon-icon-4' style='width:1.25rem;height:1.25rem;font-size:1.25rem;line-height:1;' aria-hidden='true'></i>
              </div>
              <div class="donate-card-meta">
                <span class="donate-card-name">PayPal</span>
                <span class="donate-card-desc">International Donations (USD, EUR, etc.)</span>
              </div>
            </div>
            <div class="donate-card-arrow">
              <i class='fticon fticon-open-changelog-md' style='width:1.125rem;height:1.125rem;font-size:1.125rem;line-height:1;' aria-hidden='true'></i>
            </div>
          </a>

          <!-- QRIS (Interactive Accordion) -->
          <div class="donate-qris-container">
            <button type="button" class="donate-card-btn" id="donate-qris-toggle" onclick="toggleQrisDisplay()">
              <div class="donate-card-left">
                <div class="donate-icon-badge">
                  <i class='fticon fticon-donate-qris-toggle' style='width:1.25rem;height:1.25rem;font-size:1.25rem;line-height:1;' aria-hidden='true'></i>
                </div>
                <div class="donate-card-meta">
                  <span class="donate-card-name">QRIS</span>
                  <span class="donate-card-desc">Scan via GoPay, OVO, DANA, BCA, QRIS, etc.</span>
                </div>
              </div>
              <div class="donate-card-arrow qris-arrow" id="qris-arrow-icon">
                <i class='fticon fticon-qris-arrow-icon' style='width:1.125rem;height:1.125rem;font-size:1.125rem;line-height:1;' aria-hidden='true'></i>
              </div>
            </button>
            <div class="donate-qris-expanded is-hidden" id="donate-qris-content">
              <div class="qris-image-wrapper">
                <img src="assets/qris.png" alt="QRIS Code OpenFishTools" class="qris-image" loading="lazy">
              </div>
              <div class="qris-action-row">
                <a href="https://raw.githubusercontent.com/cutefishaep/OpenFishTools/refs/heads/main/client/assets/qris.png" target="_blank" rel="noopener noreferrer" class="qris-open-btn">
                  <i class='fticon fticon-open-changelog-md' style='width:0.875rem;height:0.875rem;font-size:0.875rem;line-height:1;' aria-hidden='true'></i>
                  <span>Open Full Image</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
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
    global.FishEditorModalsUI = {
      ensureMounted: ensureMounted,
      ids: BLOCKS.map(function (b) { return b.id; })
    };
    global.FishSharedUI = global.FishSharedUI || { modules: {} };
    global.FishSharedUI.modules["FishEditorModalsUI"] = global.FishEditorModalsUI;
  }

  if (typeof document !== 'undefined') {
    if (document.body) {
      ensureMounted();
    } else if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', ensureMounted);
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
