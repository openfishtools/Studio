/**
 * OpenFishTools Extension - Format Card (.js)
 * 100% Self-Contained Extension (UI + Aspect Ratio & FPS Switcher Logic)
 *
 * Cara Edit:
 * - Tambah preset rasio baru di `ASPECT_PRESETS` atau frame rate baru di `FPS_PRESETS`.
 */
(function() {
  'use strict';

  const ASPECT_PRESETS = [
    { label: '1:1',   icon: 'crop_square',    title: '1:1 Square' },
    { label: '16:9',  icon: 'crop_16_9',      title: '16:9 Landscape' },
    { label: '9:16',  icon: 'crop_portrait',  title: '9:16 Portrait / Shorts / Reels' },
    { label: '3:4',   icon: 'aspect_ratio',   title: '3:4 Instagram' },
    { label: '4:3',   icon: 'crop_landscape', title: '4:3 Retro' }
  ];

  const CANONICAL_RATIOS = new Set(['1:1', '16:9', '9:16', '3:4', '4:3', '21:9']);

  const FPS_PRESETS = [15, 30, 50, 60, 120];

  function setCompositionFormat(ctx, ratioOrWidth, height) {
    const host = ctx.getHost();
    const state = (host && host.currentActivePrecomp) || ctx.getProjectState() || {};
    const resMap = (host && (host.RES_MAP || host.resMap)) || null;

    if (typeof ratioOrWidth === 'string' && CANONICAL_RATIOS.has(ratioOrWidth.trim()) && height === undefined) {
      const ratioStr = ratioOrWidth.trim();
      const resTier = (state.resolution && (!resMap || resMap[state.resolution])) ? state.resolution : '1080p';
      const dims = (host && typeof host.getProjectDimensions === 'function')
        ? host.getProjectDimensions(resTier, ratioStr)
        : [1920, 1080];
      if (host && typeof host.changeCompositionRatio === 'function') {
        const res = host.changeCompositionRatio(dims[0], dims[1]);
        ctx.showToast(`Format Komposisi: ${ratioStr} (${dims[0]}x${dims[1]})`);
        return res;
      }
      if (host && typeof host.updatePreviewCanvas === 'function') {
        host.updatePreviewCanvas(ratioStr, resTier, state.fps || 60, state.bgColor || 'transparent');
        ctx.showToast(`Format Komposisi: ${ratioStr} (${dims[0]}x${dims[1]})`);
      }
      return true;
    }

    const w = parseInt(ratioOrWidth, 10);
    const h = parseInt(height, 10);
    if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
      ctx.showToast('Ukuran komposisi tidak valid.', true);
      return { error: true, message: 'Invalid dimensions' };
    }

    let aspectRatio = 'Custom';
    let resolution = `${w}x${h}`;
    if (resMap) {
      const curTier = state.resolution;
      if (curTier && resMap[curTier]) {
        for (const [ar, dims] of Object.entries(resMap[curTier])) {
          if (dims[0] === w && dims[1] === h) {
            aspectRatio = ar;
            resolution = curTier;
            break;
          }
        }
      }
      if (aspectRatio === 'Custom') {
        for (const [tier, ratios] of Object.entries(resMap)) {
          for (const [ar, dims] of Object.entries(ratios)) {
            if (dims[0] === w && dims[1] === h) {
              aspectRatio = ar;
              resolution = tier;
              break;
            }
          }
          if (aspectRatio !== 'Custom') break;
        }
      }
    }

    if (host && typeof host.changeCompositionRatio === 'function') {
      const res = host.changeCompositionRatio(w, h);
      ctx.showToast(`Format Komposisi: ${aspectRatio} (${w}x${h})`);
      return res;
    }
    if (host && typeof host.updatePreviewCanvas === 'function') {
      host.updatePreviewCanvas(aspectRatio, resolution, state.fps || 60, state.bgColor || 'transparent');
      ctx.showToast(`Format Komposisi: ${aspectRatio} (${w}x${h})`);
    }
    return true;
  }

  function setCompositionFPS(ctx, fpsVal) {
    const host = ctx.getHost();
    const state = (host && host.currentActivePrecomp) || ctx.getProjectState() || {};
    const fps = parseInt(fpsVal, 10) || 60;

    if (host && typeof host.changeCompositionFPS === 'function') {
      const res = host.changeCompositionFPS(fps);
      ctx.showToast(`Frame Rate: ${fps} FPS`);
      return res;
    }
    if (host && typeof host.updatePreviewCanvas === 'function') {
      host.updatePreviewCanvas(state.aspectRatio || '16:9', state.resolution || '1080p', fps, state.bgColor || 'transparent');
      ctx.showToast(`Frame Rate: ${fps} FPS`);
    }
    return true;
  }

  Card({
    id: 'format',
    name: 'Format',
    icon: 'aspect_ratio',
    description: 'Aspect Ratio (1:1, 16:9, 9:16, 3:4, 4:3) & FPS presets (15, 30, 50, 60, 120).',
    category: 'Tools',
    defaultEnabled: true,

    tools: {
      setCompositionFormat,
      changeCompRatio: setCompositionFormat,
      setCompositionFPS,
      changeCompFPS: setCompositionFPS
    },

    build(ui, ctx) {
      ui.section('Aspect Ratio');
      ui.grid({ cols: 5 }, ASPECT_PRESETS.map(p =>
        ui.button({
          label: p.label,
          icon: p.icon,
          title: p.title,
          onClick() { setCompositionFormat(ctx, p.label); }
        })
      ));

      ui.section('Frame Rate');
      ui.grid({ cols: 5 }, FPS_PRESETS.map(fps =>
        ui.button({
          label: `${fps} FPS`,
          icon: 'av_timer',
          title: `Set composition to ${fps} FPS`,
          onClick() { setCompositionFPS(ctx, fps); }
        })
      ));
    }
  });
})();
