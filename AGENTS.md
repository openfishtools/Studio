# OpenFishTools Studio — Agent Guidelines (v0.8.6)

You are working on **OpenFishTools Studio** — a zero-dependency vanilla JS + native WebGL2/WebGL1 + WebCodecs NLE & motion graphics studio (`editor.html`, `desktop.html`, `index.html`).

---

## 1. Hard Rules
- **File Editing**: Edit files ONLY with native tools (`edit_file` / `write_file`). Never use python/node/sed/awk/echo/heredoc to modify source code (scripts are read-only diagnostics only).
- **Git Safety**: Never run destructive git commands (`checkout`, `restore`, `reset`, `clean`, `pull`, `switch`) or overwrite uncommitted user work. Only commit/push when the user asks.
- **Flat UI Only**: No `box-shadow`, `text-shadow`, `drop-shadow`, `backdrop-filter`, `filter: blur`, gradients, outlines, or hardcoded colors (`#hex`/`rgb`/`hsl`) in component code. Always use `var(--...)` tokens from `css/tokens/theme.css`.
- **No Inline `style="display:none"`**: Toggle visibility via existing utility classes (e.g. `.is-hidden`, `.settings-precomp-hidden`) or a new class in the appropriate `css/` file.
- **Component Reuse**: Mirror existing sibling markup/patterns (`.custom-dropdown`, `.modal-form-row`, `.settings-category`, `.modal-card/.modal-backdrop`, switches, sliders, jog wheels).
- **Icons**: New SVG icons live in `assets/<name>.svg`, `viewBox="0 0 24 24"`, `currentColor`, no hardcoded colors.
- **Hot-Path Performance**: Zero per-frame allocations in render/scrub/playback loops (use pre-allocated scratch objects/arrays like `_scratchActiveLayers` and `_syncResult`). Compile shaders once at init — never recompile during scrub/playback.
- **Layer Mutation & Persistence**:
  - After mutating layer properties, call `invalidateEffectivePropsCache()` then `redrawComposition()`.
  - **ALWAYS whitelist any new layer or precomp property in `serializeLayer(l)` (`js/editor/editor-state.js`)** so it survives IndexedDB save, page reload, and `.ofts` project/preset sharing. Use `saveCurrentProjectLayers(true)` for immediate DB flush on explicit user actions (e.g. modal Save, mode switch).
  - If a new property references a media ID, register it in `exportProjectPackage()` (`js/storage/db.js`).
- **Global Exports**: Any function called from HTML inline handlers, `desktop.js`, `Extension/*.js`, or `openfishtools-controller.js` must be exported on `window`.
- **Module Size Discipline**: Keep `js/editor/*.js` lean. `editor-timeline-ops.js` is already large (~427 KB) — avoid adding substantial new logic there; propose a dedicated small module if adding a large new subsystem.
- **Versioning**: Never touch `version.json` or bump versions unless the user explicitly asks. When asked, update `version.json`, add a `CHANGELOG.md` entry, and run `npm run bump`.
- **No Guessing**: Read the target files first. If a function, DOM ID, or requirement is ambiguous or missing, ask instead of inventing names.

---

## 2. Architecture Map

### Core Rendering (`js/core/`)
- `fishtool-engine.js` (`window.FishToolEngine`): WebGL2/WebGL1 2.5D/3D compositor, **Advance 3D** lighting (up to 4 lights: point/sun/ambient), half-res depth SSAO, shadow maps, reflections, environment maps, frame blending, and **Multi-Scale Bidirectional GPU Optical Flow** (`OPTICAL_FLOW_PYR_FS`, `OPTICAL_FLOW_SMOOTH_FS`, `OPTICAL_FLOW_WARP_FS`, `interpolateFramesOpticalFlowToCanvas()`).
- `fish3d.js` / `fish3d-loader.js`: 3D mesh primitives (`box`, `cone`, `cylinder`, `torus`, `pyramid`, `sphere`, `triangle`) and imported 3D model loader.
- `motion-blur-engine.js`, `text-engine.js`, `wireframe.js`, `canvas-overlay.js`: Motion blur, text rendering, and editor-only wireframe/light gizmo overlays.

### Media, Playback & Export (`js/media/`)
- `video-stream-manager.js` (`window.VideoStreamManager`) & `video-decoder-worker.js`: Sliding-window WebCodecs GOP decoder, reverse lookahead (including swapped Time Remap), and bracketing frame pair lookup (`frame0`, `frame1`, `alpha`, `hasPair`) for Optical Flow / Frame Blend.
- `videocomp-enggine.js` (`window.VideoCompEngine`): Resolves video frames per layer (`resolveLayerVideoElement`), applies GPU Optical Flow / Frame Blend when `layer.speedInterpolation` is `'optical_flow'` or `'blend'`.
- `fish-export-engine.js` (`window.FishExportEngine`): Unified MP4 export pipeline (used by both **Video Export** and **Interface Video Export** via `interface-export-renderer.js`).
  - Consistent preset bitrates (`computeExportVideoBitrate`): `Light` 8 Mbps / `Normal` 16 Mbps / `Detail` 30 Mbps, synced across Tier 1 WebCodecs (`constant` CBR with `variable` fallback) and Tier 2 FFmpeg (`-b:v` + `-maxrate`/`-bufsize`).
- `preview-cache.js`, `fish-audio-engine.js`, `bg-removal-engine.js`: Content-addressed RAM preview cache, Web Audio playback/scheduling, and AI background removal cutouts.

### Editor & State (`js/editor/` & `js/storage/`)
- `editor-state.js`: `currentProjectState`, `currentActivePrecomp`, `window.getActiveCompState()`, `getProjectFps()` (returns active precomp FPS when inside a precomp), `serializeLayer()`, `saveCurrentProjectLayers()`, `openProjectSettingsModal()`, and `saveProjectSettingsAction()`.
  - **Main Composition**: titled **Project Settings**; shows Format & Canvas, Motion Blur, 3D Engine, and global **Engine & Performance** (`#cat-settings-advanced`).
  - **Precomposition**: titled **Precompose Settings**; Format & Canvas (`bgColor` defaults to `'transparent'`), Motion Blur, and 3D Engine are independent per-Precompose (snapshotted on creation). Engine & Performance is hidden via `.settings-precomp-hidden`.
  - **For Comp Layer (`Collapse Transformations`)**: When ON (and the precomp has no internal camera), 3D children render in Main Comp's 3D space using Main Comp's 3D Engine, Camera, Lights, and Motion Blur; those categories are hidden in Precompose Settings.
  - **Precomp-level Optical Flow**: `renderPrecompToCanvas()` interpolates the precomp's own discrete frame sequence at `precompLayer.fps` without overriding child layers' `speedInterpolation`.
- `editor-canvas.js`, `editor-inspector.js`, `editor-layers.js`, `editor-animation.js`, `editor-effects.js`, `editor-3d-materials.js`, `editor-timeline-core.js`, `editor-timeline-ops.js`, `editor-export.js`, `editor-media.js`.
- `js/storage/db.js` (`window.FishDatabase`): IndexedDB + localStorage mirror + `.ofts` package export/import.

---

## 3. Verification Workflow
- **Automated Tests**: Always run `npm test` after code changes (`node scripts/test-suite.js` checks syntax across all JS files, AST scope / undeclared references, synchronizers, and HTML integrity).
- **Live Verification**: For UI/render changes, start the local dev server (`npm run dev` → `http://localhost:3000`), verify in browser (`editor.html` / `desktop.html`), check for 0 console errors, and verify persistence across page reload.
- **Communication**: Keep responses concise and direct; write code, comments, and documentation clearly.
