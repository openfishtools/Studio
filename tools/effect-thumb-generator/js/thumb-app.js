/**
 * OpenFishTools Studio - Effect & Category Thumbnail Generator UI Controller (Static + Animated WebP)
 * Modes:
 *   1. Effect Thumbnail : Live 160x160 + 320x320 render (auto-animates preview for motion effects!)
 *   2. Category Collage : Live 160x160 1x1 / 2x2 / 3x3 category card builder
 *   3. Gallery Audit    : Visual overview of all 70 effects + 1-click Batch Generate (Static + Animated WebP)
 */
(function (global) {
  'use strict';

  function initThumbGeneratorApp() {
    const backdropMod = global.FishThumbBackdrop;
    const rendererMod = global.FishThumbRenderer;

    const tabBtns = Array.from(document.querySelectorAll('[data-tg-tab]'));
    const viewSingle = document.getElementById('tg-view-single');
    const viewCategory = document.getElementById('tg-view-category');
    const viewAudit = document.getElementById('tg-view-audit');

    const btnBatchAll = document.getElementById('btn-batch-generate-all');
    const selEffect = document.getElementById('sel-effect');
    const selBackdrop = document.getElementById('sel-backdrop');
    const fileCustom = document.getElementById('file-custom');
    const rngSec = document.getElementById('rng-sec');
    const lblSecVal = document.getElementById('lbl-sec-val');
    const rngQuality = document.getElementById('rng-quality');
    const lblQualityVal = document.getElementById('lbl-quality-val');
    const chkChecker = document.getElementById('chk-checker');
    const chkAnimated = document.getElementById('chk-animated');
    const paramsContainer = document.getElementById('params-container');
    const btnDownloadThumb = document.getElementById('btn-download-thumb');
    const btnSaveThumb = document.getElementById('btn-save-thumb');
    const btnResetParams = document.getElementById('btn-reset-params');
    const targetPathCode = document.getElementById('tg-target-path');
    const statusLine = document.getElementById('status-line');

    const c160 = document.getElementById('canvas-160');
    const c320 = document.getElementById('canvas-320');
    const ctx160 = c160 ? c160.getContext('2d') : null;
    const ctx320 = c320 ? c320.getContext('2d') : null;

    const selCategory = document.getElementById('sel-category');
    const btnDownloadCat = document.getElementById('btn-download-category');
    const btnSaveCat = document.getElementById('btn-save-category');
    const catTargetPath = document.getElementById('tg-cat-target-path');
    const catStatusLine = document.getElementById('cat-status-line');
    const cat160 = document.getElementById('cat-canvas-160');
    const cat320 = document.getElementById('cat-canvas-320');
    const catCtx320 = cat320 ? cat320.getContext('2d') : null;

    const auditGrid = document.getElementById('tg-audit-grid');
    const auditStats = document.getElementById('tg-audit-stats');
    const btnRefreshAudit = document.getElementById('btn-refresh-audit');

    const size = rendererMod.THUMB_SIZE;
    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = size;
    srcCanvas.height = size;

    let allEffects = [];
    let categoriesMap = new Map();
    let customImg = null;
    let currentFx = {};
    let currentAnimResult = null;
    let animTimer = null;
    let animFrameIdx = 0;

    const isLocalLoopback = (
      global.location &&
      (global.location.hostname === 'localhost' || global.location.hostname === '127.0.0.1')
    );

    if (!isLocalLoopback) {
      if (btnSaveThumb) btnSaveThumb.classList.add('is-hidden');
      if (btnSaveCat) btnSaveCat.classList.add('is-hidden');
      if (btnBatchAll) btnBatchAll.classList.add('is-hidden');
    }

    function stopPreviewLoop() {
      if (animTimer !== null) {
        clearInterval(animTimer);
        animTimer = null;
      }
    }

    function getWebpQuality() {
      return rngQuality ? Number(rngQuality.value) : rendererMod.DEFAULT_WEBP_QUALITY;
    }

    function estimateDataUrlKb(dataUrl) {
      const idx = dataUrl.indexOf(',');
      const b64Len = idx >= 0 ? (dataUrl.length - idx - 1) : dataUrl.length;
      return ((b64Len * 0.75) / 1024).toFixed(1);
    }

    function setTab(mode) {
      if (mode !== 'effect') stopPreviewLoop();
      tabBtns.forEach(function (btn) {
        const active = btn.getAttribute('data-tg-tab') === mode;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      if (viewSingle) viewSingle.classList.toggle('is-hidden', mode !== 'effect');
      if (viewCategory) viewCategory.classList.toggle('is-hidden', mode !== 'category');
      if (viewAudit) viewAudit.classList.toggle('is-hidden', mode !== 'audit');

      if (mode === 'effect') {
        renderEffectPreview();
      } else if (mode === 'category') {
        renderCategoryPreview();
      } else if (mode === 'audit') {
        rebuildAuditGrid();
      }
    }

    function getSelectedDef() {
      const reg = global.FishEffectsRegistry;
      return (reg && selEffect) ? reg.get(selEffect.value) : null;
    }

    function setStatus(msg) {
      if (statusLine) statusLine.textContent = msg;
    }

    function renderParamControls() {
      if (!paramsContainer) return;
      paramsContainer.replaceChildren();
      const def = getSelectedDef();
      const params = (def && Array.isArray(def.params))
        ? def.params.filter(function (p) { return p && p.id && p.type !== 'button' && p.type !== 'action' && p.type !== 'layer'; })
        : [];

      if (params.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'tg-subtext';
        empty.textContent = 'No adjustable numeric/color parameters for this effect.';
        paramsContainer.appendChild(empty);
        return;
      }

      params.forEach(function (p) {
        const row = document.createElement('div');
        const isBool = (p.type === 'boolean' || p.type === 'switch');
        const isColor = (p.type === 'color');
        row.className = 'tg-param-row' + ((isBool || isColor) ? ' is-inline' : '');

        const lblRow = document.createElement('div');
        lblRow.className = 'tg-label-row';
        const lbl = document.createElement('label');
        lbl.className = 'tg-label';
        lbl.textContent = p.label || p.name || p.id;
        lblRow.appendChild(lbl);

        if (isColor) {
          const input = document.createElement('input');
          input.type = 'color';
          input.className = 'tg-color-input';
          const rawColor = String(currentFx[p.id] || p.default || '#ffffff');
          input.value = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor : '#ffffff';
          input.addEventListener('input', function () {
            currentFx[p.id] = input.value;
            renderEffectPreview();
          });
          row.appendChild(lbl);
          row.appendChild(input);
        } else if (isBool) {
          const input = document.createElement('input');
          input.type = 'checkbox';
          input.className = 'tg-checkbox';
          input.checked = Boolean(currentFx[p.id]);
          input.addEventListener('change', function () {
            currentFx[p.id] = input.checked;
            renderEffectPreview();
          });
          row.appendChild(lbl);
          row.appendChild(input);
        } else if (p.type === 'select' && Array.isArray(p.options)) {
          const select = document.createElement('select');
          select.className = 'tg-select';
          p.options.forEach(function (opt) {
            const o = document.createElement('option');
            const val = (opt && typeof opt === 'object' && opt.value !== undefined) ? opt.value : opt;
            const text = (opt && typeof opt === 'object' && opt.label !== undefined) ? opt.label : String(val);
            o.value = String(val);
            o.textContent = text;
            select.appendChild(o);
          });
          select.value = String(currentFx[p.id] !== undefined ? currentFx[p.id] : p.default);
          select.addEventListener('change', function () {
            currentFx[p.id] = select.value;
            renderEffectPreview();
          });
          row.appendChild(lblRow);
          row.appendChild(select);
        } else {
          const valSpan = document.createElement('span');
          valSpan.className = 'tg-val-readout';
          const min = p.min !== undefined ? p.min : 0;
          const max = p.max !== undefined ? p.max : (p.type === 'angle' ? 360 : 100);
          const step = p.step !== undefined ? p.step : ((max - min) <= 5 ? 0.05 : 1);
          const curVal = Number(currentFx[p.id] !== undefined ? currentFx[p.id] : (p.default || 0));
          valSpan.textContent = String(curVal);
          lblRow.appendChild(valSpan);

          const range = document.createElement('input');
          range.type = 'range';
          range.className = 'tg-range';
          range.min = String(min);
          range.max = String(max);
          range.step = String(step);
          range.value = String(curVal);
          range.addEventListener('input', function () {
            const num = Number(range.value);
            currentFx[p.id] = num;
            valSpan.textContent = String(num);
            renderEffectPreview();
          });
          row.appendChild(lblRow);
          row.appendChild(range);
        }

        paramsContainer.appendChild(row);
      });
    }

    function paintPreviewFrame(frameCanvas) {
      if (!frameCanvas) return;
      if (ctx160 && c160 && frameCanvas !== c160) {
        ctx160.clearRect(0, 0, size, size);
        ctx160.drawImage(frameCanvas, 0, 0, size, size);
      }
      if (ctx320) {
        ctx320.clearRect(0, 0, 320, 320);
        ctx320.imageSmoothingEnabled = false;
        ctx320.drawImage(frameCanvas, 0, 0, 320, 320);
      }
    }

    function renderEffectPreview() {
      stopPreviewLoop();
      currentAnimResult = null;
      const def = getSelectedDef();
      if (targetPathCode && def) {
        targetPathCode.textContent = 'assets/effects/thumbs/' + def.id + '.webp';
      }
      const stockSlug = selBackdrop ? selBackdrop.value : 'lightning';
      const stockImg = customImg || backdropMod.getStockImage(stockSlug);
      backdropMod.paintSourceCanvas(srcCanvas, stockSlug, customImg, size);

      const sec = rngSec ? Number(rngSec.value) : 0.5;
      if (lblSecVal) lblSecVal.textContent = sec.toFixed(2) + 's';
      const q = getWebpQuality();
      if (lblQualityVal) lblQualityVal.textContent = Math.round(q * 100) + '%';

      const useAnim = Boolean(chkAnimated && chkAnimated.checked && def);
      if (useAnim) {
        currentAnimResult = rendererMod.renderAnimatedEffectFrames(srcCanvas, stockImg, def, currentFx, q);
        animFrameIdx = 0;
        if (currentAnimResult.frames.length > 0) {
          paintPreviewFrame(currentAnimResult.frames[0]);
          animTimer = setInterval(function () {
            if (!currentAnimResult || !currentAnimResult.frames.length) return;
            animFrameIdx = (animFrameIdx + 1) % currentAnimResult.frames.length;
            paintPreviewFrame(currentAnimResult.frames[animFrameIdx]);
          }, rendererMod.ANIM_DELAY_MS);
        }
        setStatus(
          'Animated "' + (def.name || def.id) + '" (' + rendererMod.ANIM_FRAME_COUNT +
          ' frames, ' + estimateDataUrlKb(currentAnimResult.dataUrl) + ' KB Animated WebP).'
        );
        return;
      }

      const res = rendererMod.renderEffectToCanvas(c160, srcCanvas, def, currentFx, {
        showCheckerboard: Boolean(chkChecker && chkChecker.checked),
        sec: sec,
        stockImg: stockImg
      });
      paintPreviewFrame(c160);

      if (!res.ok && res.error) {
        setStatus('Render warning: ' + res.error);
      } else if (def && c160) {
        const dataUrl = rendererMod.encodeCanvasWebP(c160, q);
        setStatus('Loaded "' + (def.name || def.id) + '" (' + (def.category || 'general') + ') - ' + estimateDataUrlKb(dataUrl) + ' KB Static WebP.');
      }
    }

    function resetSelectedEffect() {
      const def = getSelectedDef();
      currentFx = rendererMod.buildDefaultParams(def, true);
      const meta = rendererMod.getShowcaseMeta(def);
      if (def && selBackdrop && !customImg) {
        selBackdrop.value = backdropMod.normalizeCategorySlug(def.category);
      }
      if (rngSec) {
        rngSec.value = String((meta && typeof meta.sec === 'number') ? meta.sec : 0.5);
      }
      if (chkChecker) {
        chkChecker.checked = Boolean(meta && meta.checker);
      }
      if (chkAnimated) {
        chkAnimated.checked = rendererMod.isEffectAnimated(def);
      }
      renderParamControls();
      renderEffectPreview();
    }

    let currentCatDataUrl = '';
    async function renderCategoryPreview() {
      if (!selCategory || !cat160) return;
      const catKey = selCategory.value;
      const slug = String(catKey || 'lightning').toLowerCase().replace(/\s+/g, '-');
      if (catTargetPath) {
        catTargetPath.textContent = 'assets/effects/categories/' + slug + '.webp';
      }
      const defs = categoriesMap.get(catKey) || [];
      const res = await rendererMod.renderCategoryCollageToCanvas(cat160, defs, null, null, getWebpQuality());
      currentCatDataUrl = res.dataUrl || '';
      if (catCtx320) {
        catCtx320.clearRect(0, 0, 320, 320);
        catCtx320.imageSmoothingEnabled = false;
        catCtx320.drawImage(cat160, 0, 0, 320, 320);
      }
      if (catStatusLine) {
        const kb = currentCatDataUrl ? estimateDataUrlKb(currentCatDataUrl) : '0.0';
        catStatusLine.textContent = res.ok
          ? ('Built ' + res.grid + 'x' + res.grid + ' collage from ' + res.count + ' thumbnail(s) in "' + catKey + '" (' + kb + ' KB WebP).')
          : ('No saved thumbnails found yet for category "' + catKey + '".');
      }
    }

    function triggerDataUrlDownload(dataUrl, filename) {
      if (!dataUrl) return;
      const a = document.createElement('a');
      a.download = filename;
      a.href = dataUrl;
      a.click();
    }

    async function savePayloadToStudio(payload, statusSetter) {
      const res = await fetch('/api/save-effect-thumbs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(function () { return {}; });
      if (!res.ok || !data.ok) {
        throw new Error(data.error || res.statusText);
      }
      if (statusSetter) {
        statusSetter('Saved ' + (Array.isArray(data.saved) ? data.saved.length : 1) + ' file(s) to Studio.');
      }
      return data;
    }

    async function runBatchGenerateAll8Categories() {
      stopPreviewLoop();
      if (btnBatchAll) btnBatchAll.disabled = true;
      try {
        const q = getWebpQuality();
        const thumbsPayload = {};
        const catsPayload = {};
        const renderedCanvases = {};
        const renderedAnimFrames = {};
        const batchSrc = document.createElement('canvas');
        batchSrc.width = size;
        batchSrc.height = size;

        let totalThumbBytes = 0;
        let thumbCount = 0;
        let animThumbCount = 0;

        for (let i = 0; i < allEffects.length; i++) {
          const def = allEffects[i];
          const catLower = String(def.category || 'lightning').toLowerCase();
          if (catLower === 'expression' || catLower === 'keying') continue;

          const slug = backdropMod.normalizeCategorySlug(catLower);
          const stockImg = backdropMod.getStockImage(slug);
          backdropMod.paintSourceCanvas(batchSrc, slug, null, size);

          const fx = rendererMod.buildDefaultParams(def, true);
          const meta = rendererMod.getShowcaseMeta(def);
          let dataUrl = '';

          if (rendererMod.isEffectAnimated(def)) {
            const animRes = rendererMod.renderAnimatedEffectFrames(batchSrc, stockImg, def, fx, q);
            dataUrl = animRes.dataUrl;
            renderedCanvases[def.id] = animRes.frames[Math.floor(animRes.frames.length * 0.25)] || animRes.frames[0];
            renderedAnimFrames[def.id] = animRes.frames;
            animThumbCount++;
          } else {
            const outC = document.createElement('canvas');
            outC.width = size;
            outC.height = size;
            rendererMod.renderEffectToCanvas(outC, batchSrc, def, fx, {
              showCheckerboard: Boolean(meta && meta.checker),
              sec: (meta && typeof meta.sec === 'number') ? meta.sec : 0.5,
              stockImg: stockImg,
              useShowcaseMeta: true
            });
            renderedCanvases[def.id] = outC;
            dataUrl = rendererMod.encodeCanvasWebP(outC, q);
          }

          thumbsPayload[def.id] = dataUrl;
          totalThumbBytes += Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);
          thumbCount++;
          setStatus('Rendering (' + thumbCount + '/58): ' + (def.name || def.id) + (rendererMod.isEffectAnimated(def) ? ' [Animated]' : '') + '...');
          // Yield on every animated effect or every 6 static effects
          if (rendererMod.isEffectAnimated(def) || thumbCount % 6 === 0) {
            await new Promise(function (r) { setTimeout(r, 0); });
          }
        }

        // Save in two lightweight HTTP batches if needed so payload stays well below 8MB limit
        setStatus('Saving ' + thumbCount + ' effect WebPs (' + animThumbCount + ' animated)...');
        await savePayloadToStudio({ thumbs: thumbsPayload }, null);

        // Build all 8 category collages (categories with pure motion like movement & wipe animate!)
        let catCount = 0;
        let animCatCount = 0;
        let totalCatBytes = 0;
        const animatedCatAllow = new Set(['movement', 'wipe', 'background']);

        for (const [catKey, defs] of categoriesMap.entries()) {
          if (catKey === 'expression' || catKey === 'keying') continue;
          const catSlug = catKey.replace(/\s+/g, '-');
          const catC = document.createElement('canvas');
          catC.width = size;
          catC.height = size;
          const animMapForCat = animatedCatAllow.has(catSlug) ? renderedAnimFrames : null;
          const res = await rendererMod.renderCategoryCollageToCanvas(catC, defs, renderedCanvases, animMapForCat, q);
          if (res.ok && res.dataUrl) {
            catsPayload[catSlug] = res.dataUrl;
            totalCatBytes += Math.round((res.dataUrl.length - res.dataUrl.indexOf(',') - 1) * 0.75);
            catCount++;
            if (res.animated) animCatCount++;
          }
        }

        setStatus('Saving ' + catCount + ' category WebPs...');
        await savePayloadToStudio({ categories: catsPayload }, null);

        const summaryMsg =
          'Batch complete: ' + thumbCount + ' effects (' + animThumbCount + ' Animated WebP, ' +
          (thumbCount - animThumbCount) + ' Static WebP) + ' + catCount + ' categories (' + animCatCount +
          ' Animated) saved. Total size: ' + ((totalThumbBytes + totalCatBytes) / 1024).toFixed(1) + ' KB.';
        await rebuildAuditGrid();
        setStatus(summaryMsg);
      } catch (err) {
        setStatus('Batch error: ' + (err && err.message ? err.message : String(err)));
      } finally {
        if (btnBatchAll) btnBatchAll.disabled = false;
      }
    }

    function probeImageStatus(def) {
      return new Promise((resolve) => {
        const hasDedicated = Boolean(def.icon && String(def.icon).indexOf('assets/effects/thumbs/') === 0);
        const primaryUrl = hasDedicated ? def.icon : ('assets/effects/thumbs/' + def.id + '.webp');
        const detectFmt = function (u) {
          if (u.indexOf('.svg') !== -1) return 'SVG';
          if (u.indexOf('.webp') !== -1) return rendererMod.isEffectAnimated(def) ? 'ANIM WEBP' : 'WEBP';
          return 'PNG';
        };
        const img = new Image();
        img.onload = function () {
          resolve({ def: def, ok: true, format: detectFmt(primaryUrl), url: primaryUrl });
        };
        img.onerror = function () {
          if (primaryUrl.indexOf('.webp') !== -1 && !hasDedicated) {
            const pngUrl = 'assets/effects/thumbs/' + def.id + '.png';
            const img2 = new Image();
            img2.onload = function () {
              resolve({ def: def, ok: true, format: 'PNG', url: pngUrl });
            };
            img2.onerror = function () {
              resolve({ def: def, ok: false, format: 'MISSING', url: def.icon || 'assets/FXPH.svg' });
            };
            img2.src = pngUrl + '?v=' + Date.now();
            return;
          }
          resolve({ def: def, ok: false, format: 'MISSING', url: def.icon || 'assets/FXPH.svg' });
        };
        img.src = primaryUrl + '?v=' + Date.now();
      });
    }

    async function rebuildAuditGrid() {
      if (!auditGrid || !auditStats) return;
      auditGrid.replaceChildren();
      auditStats.replaceChildren();

      const loadingPill = document.createElement('span');
      loadingPill.className = 'tg-stat-pill';
      loadingPill.textContent = 'Scanning ' + allEffects.length + ' effects...';
      auditStats.appendChild(loadingPill);

      const results = await Promise.all(allEffects.map(probeImageStatus));
      let animWebpCount = 0;
      let staticWebpCount = 0;
      let pngCount = 0;
      let svgCount = 0;
      let missingCount = 0;

      results.forEach(function (r) {
        if (!r.ok) missingCount++;
        else if (r.format === 'SVG') svgCount++;
        else if (r.format === 'ANIM WEBP') animWebpCount++;
        else if (r.format === 'WEBP') staticWebpCount++;
        else pngCount++;
      });

      auditStats.replaceChildren();
      const mkPill = function (text, isWarn) {
        const s = document.createElement('span');
        s.className = 'tg-stat-pill' + (isWarn ? ' is-warn' : '');
        s.textContent = text;
        return s;
      };
      auditStats.appendChild(mkPill('Total: ' + results.length, false));
      auditStats.appendChild(mkPill('Animated WebP: ' + animWebpCount, false));
      auditStats.appendChild(mkPill('Static WebP: ' + staticWebpCount, false));
      auditStats.appendChild(mkPill('PNG: ' + pngCount, false));
      auditStats.appendChild(mkPill('SVG: ' + svgCount, false));
      auditStats.appendChild(mkPill('Missing: ' + missingCount, missingCount > 0));

      results.sort(function (a, b) {
        if (a.ok !== b.ok) return a.ok ? 1 : -1;
        // Group Animated WebPs first for easy visual verification
        const aAnim = a.format === 'ANIM WEBP' ? 0 : 1;
        const bAnim = b.format === 'ANIM WEBP' ? 0 : 1;
        if (aAnim !== bAnim) return aAnim - bAnim;
        return String(a.def.name || a.def.id).localeCompare(String(b.def.name || b.def.id));
      });

      results.forEach(function (item) {
        const card = document.createElement('div');
        card.className = 'tg-audit-item' + (!item.ok ? ' is-missing' : '');
        card.title = 'Click to open "' + (item.def.name || item.def.id) + '" in Effect Thumbnail editor';

        const wrap = document.createElement('div');
        wrap.className = 'tg-audit-thumb-wrap';
        const img = document.createElement('img');
        img.src = item.url + '?v=' + Date.now();
        img.alt = item.def.name || item.def.id;
        img.loading = 'lazy';
        wrap.appendChild(img);

        const nameEl = document.createElement('span');
        nameEl.className = 'tg-audit-name';
        nameEl.textContent = item.def.name || item.def.id;

        const metaEl = document.createElement('span');
        metaEl.className = 'tg-audit-meta';
        metaEl.textContent = item.def.id + ' . ' + item.format;

        card.appendChild(wrap);
        card.appendChild(nameEl);
        card.appendChild(metaEl);

        card.addEventListener('click', function () {
          if (selEffect) {
            selEffect.value = item.def.id;
            resetSelectedEffect();
          }
          setTab('effect');
        });

        auditGrid.appendChild(card);
      });
    }

    async function boot() {
      if (selBackdrop) {
        selBackdrop.replaceChildren();
        backdropMod.CATEGORY_STOCK_SLUGS.forEach(function (slug) {
          const opt = document.createElement('option');
          opt.value = slug;
          opt.textContent = backdropMod.CATEGORY_STOCK_LABELS[slug] || slug;
          selBackdrop.appendChild(opt);
        });
      }

      await backdropMod.loadAllCategoryStock();
      if (global.FishEffectsReady && typeof global.FishEffectsReady.then === 'function') {
        try { await global.FishEffectsReady; } catch (_) {}
      }

      const reg = global.FishEffectsRegistry;
      for (let tries = 0; tries < 40 && reg && reg.getAll().length === 0; tries++) {
        await new Promise(function (r) { setTimeout(r, 50); });
      }

      allEffects = reg ? reg.getAll().slice() : [];
      allEffects.forEach(function (d) {
        if (d && typeof d.prewarm === 'function') {
          try { d.prewarm(); } catch (_) {}
        }
      });
      allEffects.sort(function (a, b) {
        return String(a.name || a.id).localeCompare(String(b.name || b.id));
      });

      categoriesMap = new Map();
      if (selEffect) selEffect.replaceChildren();
      allEffects.forEach(function (def) {
        const cat = String(def.category || 'lightning').toLowerCase();
        if (!categoriesMap.has(cat)) categoriesMap.set(cat, []);
        categoriesMap.get(cat).push(def);

        if (selEffect) {
          const opt = document.createElement('option');
          opt.value = def.id;
          const animTag = rendererMod.isEffectAnimated(def) ? ' [Anim]' : '';
          opt.textContent = (def.name || def.id) + ' (' + cat + ')' + animTag;
          selEffect.appendChild(opt);
        }
      });

      if (selCategory) {
        selCategory.replaceChildren();
        Array.from(categoriesMap.keys()).sort().forEach(function (cat) {
          const opt = document.createElement('option');
          opt.value = cat;
          opt.textContent = cat + ' (' + categoriesMap.get(cat).length + ' effects)';
          selCategory.appendChild(opt);
        });
      }

      setStatus('Ready (' + allEffects.length + ' effects across ' + categoriesMap.size + ' categories).');
      resetSelectedEffect();
    }

    tabBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        setTab(btn.getAttribute('data-tg-tab') || 'effect');
      });
    });

    if (btnBatchAll) btnBatchAll.addEventListener('click', runBatchGenerateAll8Categories);
    if (selEffect) selEffect.addEventListener('change', resetSelectedEffect);
    if (selBackdrop) selBackdrop.addEventListener('change', renderEffectPreview);
    if (rngSec) rngSec.addEventListener('input', renderEffectPreview);
    if (rngQuality) rngQuality.addEventListener('input', renderEffectPreview);
    if (chkChecker) chkChecker.addEventListener('change', renderEffectPreview);
    if (chkAnimated) chkAnimated.addEventListener('change', renderEffectPreview);
    if (btnResetParams) btnResetParams.addEventListener('click', resetSelectedEffect);

    if (fileCustom) {
      fileCustom.addEventListener('change', function () {
        const f = fileCustom.files && fileCustom.files[0];
        if (!f) {
          customImg = null;
          renderEffectPreview();
          return;
        }
        const img = new Image();
        img.onload = function () {
          customImg = img;
          renderEffectPreview();
        };
        img.src = URL.createObjectURL(f);
      });
    }

    if (btnDownloadThumb) {
      btnDownloadThumb.addEventListener('click', function () {
        const id = (selEffect && selEffect.value) ? selEffect.value : 'effect';
        const dataUrl = (currentAnimResult && currentAnimResult.dataUrl)
          ? currentAnimResult.dataUrl
          : rendererMod.encodeCanvasWebP(c160, getWebpQuality());
        triggerDataUrlDownload(dataUrl, id + '.webp');
      });
    }

    if (btnSaveThumb) {
      btnSaveThumb.addEventListener('click', function () {
        const id = (selEffect && selEffect.value) ? selEffect.value : '';
        if (!id || !c160) return;
        const thumbs = {};
        thumbs[id] = (currentAnimResult && currentAnimResult.dataUrl)
          ? currentAnimResult.dataUrl
          : rendererMod.encodeCanvasWebP(c160, getWebpQuality());
        savePayloadToStudio({ thumbs: thumbs }, setStatus).catch(function (err) {
          setStatus('Save error: ' + err.message);
        });
      });
    }

    if (selCategory) selCategory.addEventListener('change', renderCategoryPreview);
    if (btnDownloadCat) {
      btnDownloadCat.addEventListener('click', function () {
        const slug = String((selCategory && selCategory.value) || 'category').toLowerCase().replace(/\s+/g, '-');
        const dataUrl = currentCatDataUrl || rendererMod.encodeCanvasWebP(cat160, getWebpQuality());
        triggerDataUrlDownload(dataUrl, slug + '.webp');
      });
    }
    if (btnSaveCat) {
      btnSaveCat.addEventListener('click', function () {
        const slug = String((selCategory && selCategory.value) || '').toLowerCase().replace(/\s+/g, '-');
        if (!slug || !cat160) return;
        const categories = {};
        categories[slug] = currentCatDataUrl || rendererMod.encodeCanvasWebP(cat160, getWebpQuality());
        savePayloadToStudio({ categories: categories }, function (msg) {
          if (catStatusLine) catStatusLine.textContent = msg;
        }).catch(function (err) {
          if (catStatusLine) catStatusLine.textContent = 'Save error: ' + err.message;
        });
      });
    }

    if (btnRefreshAudit) {
      btnRefreshAudit.addEventListener('click', rebuildAuditGrid);
    }

    boot();
  }

  global.FishThumbGeneratorApp = {
    init: initThumbGeneratorApp
  };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initThumbGeneratorApp);
    } else {
      initThumbGeneratorApp();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
