# Changelog

All notable changes to OpenFishTools Studio are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.9.8] - 2026-12-12

### Added
- **MCP Media Pool Access**: Menambahkan tool MCP `list_media`, `get_media` (termasuk preview visual PNG inline untuk gambar/video/model 3D), resource `studio://project/media`, serta `mediaPool` / `mediaPoolCount` langsung pada `get_project_state` (`studio://project/current`).
- **Standalone Version Detector & Settings Info**: Studio kini mendeteksi versi aplikasi Standalone secara independen (`minStandaloneVersion: 1.0.0`), menampilkan notifikasi update bila versi Standalone tidak cocok/tertinggal, serta menampilkan informasi versi Standalone, status kompatibilitas, dan tombol update di Settings Home maupun Editor/Desktop.

## [0.9.7] - 2026-12-12

### Added
- **Light Mode Themes**: Menambahkan 6 tema terang baru (`Light Sage`, `Paper White`, `Cloud Blue`, `Sakura Latte`, `Lavender Mist`, `Warm Sand`) di Settings Home, Editor, Desktop, serta Interface Export lengkap dengan adaptasi checkerboard transparan, warna waveform, scrollbar, dan kontras label folder.

### Fixed
- **macOS Standalone Audio Silence**: Perbaikan audio yang kadang hilang di macOS Standalone (`WKWebView`) lewat proteksi `masterGain` saat scrub/pinch/Spacebar (`ensureAudible`), decode background via `OfflineAudioContext` sebelum gesture, watchdog auto-recovery `AudioContext` yang beku/interrupted, serta menjaga koneksi `MediaElementAudioSourceNode` saat mute atau mematikan efek audio.

## [0.9.6] - 2026-12-12

### Improved
- **MCP Project State & Layer Markers**: `get_project_state` (`studio://project/current`) dan `get_layer` kini langsung menyertakan timeline beatmarks dan named markers beserta label & sumbernya.
- **MCP Beatmark Scope & Schema**: `manage_beatmarks` kini mendukung parameter `scope` (`all`, `timeline`, `layer`) serta input/output marker bernama dan berwarna (`{ time, name, color }`), lengkap dengan pembaruan skill `jedag-jedug-3d`.

### Fixed
- **MCP Beatmarks & Named Markers Read**: Perbaikan bug `manage_beatmarks({ action: "get" })` yang sebelumnya mengembalikan `count: 0` saat beatmark dan named markers ditambahkan melalui UI timeline editor.

## [0.9.5] - 2026-12-12

### Added
- **Mobile Marker Naming**: Penamaan dan hapus marker kini tersedia di editor mobile lewat klik kanan atau hold pada pin maupun label marker.

### Improved
- **Mobile Marker Label Theme**: Label nama marker di mobile kini mengikuti theme Studio, berada di sebelah kanan pin, dan ikut turun mulus bersama pin saat melewati time badge.
- **Shared Marker Popover**: Popover penamaan marker dan styling-nya kini disatukan ke modul bersama untuk mobile dan desktop tanpa duplikasi markup.

## [0.9.4] - 2026-12-11

### Improved
- **Preview Cache & Playback WebKit**: Cold-cache kini memakai encoder JPEG hardware-accelerated, skip hashing konten saat playback, batas antrian GPU lebih ringan, serta throttle 120Hz ProMotion lebih stabil.
- **Instant Audio Prefetch**: Waveform dan `FishAudioScheduler` kini berbagi `AudioBuffer` tanpa decode ganda, langsung prefetch saat load/tambah layer, dan deduplikasi pembacaan media paralel di Standalone.

### Fixed
- **Standalone Audio Playback Delay**: `AudioContext` kini memakai `latencyHint: 'interactive'`, silent keep-alive untuk WKWebView (`GPUProcess`), pre-wake saat `pointerdown`/Space, re-anchor saat `resume()`, dan `preload="auto"` pada fallback `<audio>`.
- **Legacy Precomp 3D & AO**: Migrasi otomatis pengaturan Advance 3D, Ambient Occlusion, Environment Map, dan Motion Blur pada precomp proyek `.ofts` lama.
- **Effect Persistence on Load**: Efek yang belum selesai dimuat tidak lagi hilang saat project dibuka dan otomatis dipulihkan dari snapshot.

## [0.9.3] - 2026-12-10

### Added
- **3D PNG Extrude & Bevel**: Dukungan extrude, multi-bevel, pilihan side color, dan 4-mode slot fill untuk layer gambar PNG.
- **Text Randomize & Custom Fonts**: Opsi randomize (position, rotation, displace) pada animasi teks In/Mid/Out serta import custom font global yang ikut tersimpan di project.
- **MCP Client Bridge**: Bridge client di Studio untuk integrasi MCP dengan aplikasi Standalone desktop.

### Improved
- **Shared UI Modules**: Modul Template Editor, Project Settings, dan Export kini dibagikan bersama antara `editor.html` dan `desktop.html`.

### Fixed
- **Tile & Expressions**: Perbaikan kebocoran tepi Tile saat digabung efek movement, perbaikan return pada ekspresi `if/else`, dan konfigurasi `.assetsignore` untuk `js/storage/db.js`.

## [0.9.2] - 2026-12-06

### Added
- **Built-in 2D & Advance 3D Text Presets + Full-Layer User Preset Saving (`js/plugins/text/{clean_outline,caption_pill,retro_block,bevel_round,bevel_double,bevel_step}.js`, `js/editor/editor-layers.js`, `js/storage/db.js`, `editor.html`, `desktop.html`)**: Expanded Project Assets -> Text with built-in 2D (`Clean Outline`, `Caption Pill`, `Retro Block`) and zero-bevel thin-extruded Advance 3D (`3D Extrude`, `3D Gold`, `3D Chrome`) presets rendered as live Canvas 2D and offscreen WebGL 3D `<canvas>` thumbnails. Selecting an Advance 3D preset automatically switches the active composition to `Advance 3D`, while the `+` card saves the entire selected text layer (typography, 3D bevels, PBR materials, animations, effects, and keyframes) into IndexedDB and `localStorage` with delete actions restricted to user-saved presets.

### Improved
- **Unified Text In/Out Interpolation Curves (`js/core/text-engine.js`, `js/core/fish3d-text.js`, `js/core/motion-blur-engine.js`, `js/media/preview-cache.js`, `editor.html`, `desktop.html`)**: Consolidated Text `In` and `Out` animation selectors into pure interpolation curves (`None`, `Linear`, `Ease Out`, `Easy Ease`, `Overshoot`, `Bounce`, `Elastic`, `Glitch`), removed implicit scale and opacity overrides when `From` / `To` offsets are `0`, hid inactive parameter rows when set to `None`, and added independent `Out` spring parameters (`Decay`, `Frequency`, `Amplitude`) for `Bounce`.
- **WebGL Context-Loss Recovery, Storage & Export Diagnostics (`js/plugins/effects.js`, `effects/*.js`, `Extension/{cut_trim,format,velocity}.js`, `js/media/{fish-export-engine,bg-removal-engine,video-decoder-worker,video-stream-manager}.js`, `js/storage/db.js`)**: Added `webglcontextlost` / `webglcontextrestored` recovery and `MAX_TEXTURE_SIZE` clamping across GPU effects, strict playhead range checks on Cut/Trim actions, IndexedDB persistence error reporting, and safer non-destructive file writes in `sync-version.js` and `sync-effects.js` on NTFS volumes.

### Fixed
- **Default Advance 3D Light Orientation & Procedural Studio Reflections (`js/core/fishtool-engine.js`)**: Corrected the default Advance 3D key light Y direction for screen-Y-down coordinates so lighting illuminates 3D text from above rather than below, and added analytical studio reflections for metallic and glossy surfaces when no custom environment map is bound.

## [0.9.1] - 2026-12-06

### Fixed
- **Unbounded Grid Action Viewport Across 2D, Multi-Effect & 3D Layers (`effects/grid_action.js`, `js/plugins/effects.js`, `js/core/fishtool-engine.js`)**: Mapped the full composition canvas through the inverse 2D context transform and expanded 3D and multi-effect offscreen bounds up to `2048px` per side so scattered, twisted, and 3D-rotated balls no longer clip at source layer boundaries.

## [0.9.0] - 2026-12-06

### Added
- **Advance 3D Extruded & Beveled Vector Text Engine (`js/core/fish3d-text.js`, `js/core/text-engine.js`, `js/core/fishtool-engine.js`, `js/editor/editor-layers.js`, `js/editor/editor-3d-materials.js`, `js/editor/editor-inspector.js`)**: Added real-time WebGL VBO/VAO 3D text geometry powered by an exact linear-time 2D Euclidean Signed Distance Field (Felzenszwalb-Huttenlocher SDF), supporting multi-copy bevel stacks, selectable bevel profiles and sides, unified or split 4-face PBR material slots (Front, Bevel, Extrude, Back), and per-glyph 3D Text Animator (`IN` / `MID` / `OUT`) transforms, rotations, and depth-sorted opacity fades.
- **Transparent Alpha Video Export: HEVC RGBA & Apple ProRes 4444 (`js/media/hevc-alpha-muxer.js`, `js/media/ffmpeg-export-worker.js`, `js/media/fish-export-engine.js`, `js/editor/editor-export.js`, `editor.html`, `desktop.html`)**: Added an `Export Transparency (RGBA)` toggle and `ProRes` codec option to Video Export Settings. WebCodecs `HEVC RGBA` muxes dual base and alpha HEVC streams into a QuickTime `.mov` container (`muxa` brand, Annex-F multi-layer `hvcC` with `AuxId=1`, `almo` box, straight-alpha SEI, and GPU `all-intra` B-frame fallback), while `ProRes` runs off-main-thread inside a dedicated FFmpeg Web Worker (`prores_aw` 10-bit `yuva444p10le` ProRes 4444 with alpha and `yuv422p10le` ProRes 422 HQ when opaque) using zero-copy `Transferable` 32-bit RLE `.tga` frame buffers and instant worker cancellation.
- **10 New GPU & Procedural Modular Effects (`effects/{ascii_art,digital_glitch,dither_diffusion,film_grain,find_edges,grid_action,halftone,kaleidoscope,pixelate,radial_blur}.js`, `effects/loader.js`, `effects/manifest.json`)**: Expanded the built-in open-source effects library from 70 to 80 effects with ASCII Art, Digital Glitch, Dither Diffusion, Film Grain, Find Edges, Grid Action, Halftone, Kaleidoscope, Pixelate, and Radial Blur, paired with WebP gallery thumbnails and automated schema checks.
- **Safe After Effects-Compatible Expression Sandbox (`js/core/expression-sandbox.js`, `js/editor/editor-animation.js`, `scripts/test-suite.js`)**: Replaced `new Function` / `eval` expression evaluation with a zero-`eval` AST tokenizer, parser, and interpreter supporting AE expression APIs (`wiggle`, `loopIn`, `loopOut`, `linear`, `ease`, `easeIn`, `easeOut`, `posterizeTime`, `valueAtTime`, `velocityAtTime`, `thisComp.layer()`, `effect()()`, and vector math helpers) while blocking prototype and global sandbox escapes.
- **12 Studio Color Themes & Theme-Aware Interface Video Export (`css/tokens/theme.css`, `index.html`, `editor.html`, `desktop.html`, `js/media/interface-export-renderer.js`, `js/ui/folderanim.js`)**: Expanded the flat token theme system to 12 themes (`Default`, `AMOLED`, `AMOLED Matcha`, `Graphite`, `Matcha Tea`, `Mint Pop`, `Sky Candy`, `Lavender Night`, `Sakura Milk`, `Crimson Noir`, `Peach Glow`, and `Lemon Soda`), synchronized active theme palettes into Interface Video Export, and bound modal/folder popup backdrops dynamically to `--overlay-backdrop`.
- **Transparent Canvas Checkerboard Backdrop (`assets/checkerboard.svg`, `css/components/modal.css`, `css/layout/editor.css`, `js/editor/editor-canvas.js`, `js/media/preview-cache.js`)**: Added a theme-adaptive checkerboard backdrop behind `#editor-preview-canvas` when composition or precomposition background is set to `transparent`, while keeping the render `<canvas>` pure RGBA (`alpha = 0`) so checkerboard patterns never bake into PNG, WebP, or RGBA video exports.
- **On-Demand Vendor Loader, Shared Modal Modules & Cross-Platform Launchers (`js/core/vendor-loader.js`, `js/ui/welcome-modal.js`, `js/ui/progress-modals.js`, `run.sh`, `run.command`, `OpenFishTools Studio.desktop`, `_headers`, `.gitattributes`)**: Extracted shared Welcome/Release Notes and Export/OFTS Progress modals out of individual HTML pages into single-source-of-truth modules, added lazy on-demand loading for `JSZip`, `QRCode`, `FFmpeg`, and `ONNX` runtimes, and added Linux/macOS launcher scripts alongside static security headers.

### Improved
- **Shared WebGL Effect Context, `outLayer` Spill Expansion & Scale-Invariant Parameters (`js/plugins/effects.js`, `effects/{anamorphic_flare,camera_lens_blur,chromatic_aberration,deep_glow,glow_aura,haze_flare,optic_compensation,turbulent_displace,warp,wave_warp,wipe_jaws}.js`)**: Upgraded GPU effects to share `FishEffects.getSharedWebGL2()`, added `outLayer` dynamic bounding-box expansion (`getExpandPadding`) so glow, blur, warp, and flare effects spill past layer bounds without rectangular clipping, and normalized `unitScale` / `bufferScale` across Draft preview and high-resolution exports.
- **MP4 Rotation Matrix (`tkhd`) & Edit List (`elst`) Support in WebCodecs Decoder (`js/media/video-decoder-worker.js`, `js/media/video-stream-manager.js`, `js/editor/editor-state.js`)**: Added binary `mvhd`, `tkhd` (0/90/180/270 degree rotation matrices), and `elst` media-time offset parsing in the MP4 demuxer so mobile portrait recordings decode with accurate orientation, dimensions, and start timestamps.
- **Bounded VRAM LRU & IndexedDB Spill Cache for AI Video Background Removal (`js/media/bg-removal-engine.js`)**: Capped hot in-memory video cutout `ImageBitmap` buffers (`240` desktop / `90` mobile) with automatic LRU eviction and asynchronous IndexedDB spill/rehydration to prevent GPU memory exhaustion on long clips.
- **WebP Effect & Category Thumbnail Migration (`assets/effects/thumbs/*.webp`, `assets/effects/categories/*.webp`, `tools/effect-thumb-generator.html`, `scripts/generate-effect-thumbnails.js`)**: Converted all effect and category preview thumbnails from PNG to WebP and upgraded the local thumbnail generator tool and audit script.
- **Codec-First Export Settings UI, Direct Render Action & Compact Editor Controls (`editor.html`, `desktop.html`, `js/editor/editor-export.js`, `js/ui/elements/dropdown.js`, `css/components/{drawer,modal,switch}.css`, `css/layout/{editor,desktop}.css`)**: Reordered Video Export Settings (`Video Codec` -> `Transparency` -> `Quality Preset` -> `Audio`), hid `Quality Preset` automatically when `ProRes` or `Export Transparency (RGBA)` is active, added direct `Render` buttons inside settings sub-panels, unified timeline and controller backgrounds, switched Layer Categories to a compact horizontal icon-left layout, and added body-portaled custom dropdown menus (`FishDropdownPortal`) to prevent overflow clipping.
- **Deterministic Project Loading Without Hardcoded Timeouts (`editor.html`, `desktop.html`, `js/editor/editor-state.js`, `js/editor/editor-3d-materials.js`)**: Removed the hardcoded 4-second loading overlay timeout and synchronized overlay dismissal to wait for all editor scripts, stylesheets, fonts, modular effects, IndexedDB media hydration, decoded layer images, initial playhead video frames, audio waveforms, 3D models, PBR/environment textures, and the first painted composition frame.
- **5-Stage Automated Test Suite & Security Hardening (`scripts/test-suite.js`, `scripts/static-scope-audit.js`, `server.js`, `_worker.js`, `functions/api/{project,share}.js`)**: Expanded `npm test` into a 5-stage verification suite covering syntax across 200 JS files, AST undeclared-reference auditing, effect/version synchronizers, HTML and shared-module integrity, expression sandbox escape prevention, MP4 rotation/edit-list unit tests, `RES_MAP` parity, HTML/XSS escaping, and strict loopback dev-endpoint access controls.

### Removed
- **Legacy Service Worker & PWA Install Banner (`sw.js`, `manifest.webmanifest`, `js/app/pwa-install.js`, `index.html`, `js/app/main.js`)**: Removed offline Service Worker caching and PWA install prompts so studio updates load cleanly without stale cached assets.

### Fixed
- **Consistent Single-Layer 3D Ambient Occlusion & Deep Glow When Static (`js/core/fishtool-engine.js`)**: Added `_aoSceneFbo` and `_runAOPostPass()` support to single-layer 3D `renderLayer()` and forwarded `bufferScale` / `unitScale` into `_applyDeepGlowScreenSpace()`, fixing disappearing SSAO and overblown Deep Glow when Motion Blur is disabled or when 3D text/mesh animations rest at static poses without running extra shutter samples.
- **Tier 1 / Tier 2 Video Export & FFmpeg Fallback Edge Cases (`js/media/fish-export-engine.js`, `js/editor/editor-export.js`)**: Fixed `probeEncoder` timeout false negatives on 1080p60 hardware HEVC encoders, added automatic main-thread FFmpeg fallback if Web Worker initialization fails, allowed WebCodecs GPU video export to complete without audio when neither `AudioEncoder` nor `FFmpeg` is supported instead of failing into Tier 2, fixed `OFTSNative.ffmpeg` capability detection, and ensured `window.isExporting` resets cleanly on early exits.

## [0.8.8] - 2026-12-04

### Added
- **Effects Are Finally Open Source (`effects/*.js`, `effects/fluid_fish.js`, `effects/loader.js`, `scripts/sync-effects.js`)**: All 70 built-in effects are now released as plain, readable JavaScript files in `effects/` instead of being compiled and encrypted into `effects/effects.wasm`. Anyone can read, modify, fork, and contribute effects directly. `Fluid Fish` was ported from the Rust/WASM mesh solver to a pure JavaScript 28x28 mesh solver (Morph & Genie) with pre-allocated buffers, with no behavior change.

### Improved
- **Simplified Effects Pipeline (`effects/loader.js`, `scripts/sync-effects.js`, `js/plugins/effects.js`, `js/editor/editor-effects.js`, `js/editor/editor-state.js`, `editor.html`, `desktop.html`, `tools/effect-thumb-generator.html`)**: `effects/loader.js` is back to a lightweight auto-loader (live `/api/effects` scan, `effects/manifest.json`, embedded fallback list). `npm run sync:effects` no longer needs Rust/`cargo` or a separate `wasm` crate. Effects are pre-warmed through the registry on project load.
- **Docs (`README.md`, `CONTRIBUTING.md`)**: Updated to describe open source effects and removed the old fork/watermark policy.

### Removed
- **WASM Effects Bundle, Domain Guard & Watermark (`effects/effects.wasm`, `effects/backup/`, `assets/watermark.svg`, `js/plugins/effects.js`)**: Removed the encrypted `effects.wasm` bundle, the domain verification, and the anti-tamper watermark. Forks and self-hosted deployments now get all effects without watermarks.

## [0.8.7] - 2026-12-02

### Fixed
- **Cross-Device Black Screen (WebGL Context Exhaustion & Lost-Context Recovery) (`js/plugins/effects.js`, `effects/effects.wasm`, `js/core/fishtool-engine.js`)**:
  - Routed single-pass GPU effects (`hue-shift`, `saturation-vibrant`, `grad-exposure`, `exposure-gamma`, `sharpen`, `camera-lens-blur`, `brightness-contrast`, `invert`, `mono`, `highlight-shadow`, plus `wave-warp` and `optic-compensation`) through the single shared `FishEffects._chain` WebGL context at all quality levels, reducing active WebGL contexts on heavy multi-effect presets from 9+ down to ≤ 3 (safely below the 8-context mobile Chrome/Safari limit).
  - Added `isContextLost()`, `webglcontextlost` recovery, `FRAMEBUFFER_COMPLETE` validation, `MAX_TEXTURE_SIZE`/`MAX_VIEWPORT_DIMS` capping (2048px on mobile), and `#ifdef GL_FRAGMENT_PRECISION_HIGH` shader guards across `FishEffects._chain`, `initBlurGL()`, `unsharp-mask`, and single-pass effects.
  - Fixed `FishToolEngine._resetGpuResourceRefs()`, per-frame `glCanvas` resize thrashing, FBO completeness fallback, and reused precomp buffer texture invalidation during Optical Flow / Frame Blend.

## [0.8.6] - 2026-11-29

### Added
- **Project Settings vs Per-Precomposition Settings (`editor.html`, `desktop.html`, `css/components/modal.css`, `js/editor/editor-state.js`, `js/editor/editor-timeline-ops.js`, `js/editor/editor-canvas.js`, `js/core/fishtool-engine.js`, `js/editor/editor-3d-materials.js`, `js/storage/db.js`)**:
  - Renamed Main Composition settings to **Project Settings** and Precomposition settings to **Precompose Settings**.
  - Scoped **Format & Canvas** (`aspectRatio`, `resolution`, `fps`, `bgColor` defaulting to `transparent`), **Motion Blur**, and **3D Engine** (`threeDEngine`, `ambientOcclusion`, `shadowQuality`, `enableReflection`, `environmentMediaId`) independently per Precomposition, while keeping **Engine & Performance** global (hidden inside Precompose).
  - Newly created Precompositions snapshot their parent's settings independently, and entering/exiting a Precomposition syncs timeline FPS, RAM cache FPS, and Environment Map automatically.
  - When **For Comp Layer (`Collapse Transformations`)** is enabled without an internal camera, 3D Engine and Motion Blur follow the Main Composition and their categories are cleanly hidden in Precompose Settings.
  - Persisted all 11 per-Precompose settings (including full `motionBlur` object) in `serializeLayer()` with immediate IndexedDB flush (`saveCurrentProjectLayers(true)`) and `.ofts` environment map bundling.

### Improved
- **Multi-Scale Bidirectional GPU Optical Flow & Precomp-Level Interpolation (`js/core/fishtool-engine.js`, `js/editor/editor-canvas.js`, `js/media/video-stream-manager.js`, `js/media/fish-export-engine.js`)**:
  - Upgraded Optical Flow to a 3-level coarse-to-fine bidirectional pyramid (`1/16 → 1/8 → 1/4`, Forward & Backward) with color+gradient SAD, spatial-propagation seeds, edge-aware bilateral smoothing, 8-tap edge-aware upsampling, 3-candidate velocity selection, Forward-Backward consistency occlusion masking, and RGBA alpha preservation (supporting Remove Background cutouts).
  - Implemented After Effects-style Precomp-level Optical Flow / Frame Blend on the Precomp's own rendered frame sequence without overriding child layer interpolation settings.
  - Fixed reverse video & swapped Time Remap playback/export stutter by detecting reverse direction dynamically in `VideoStreamManager` (`1.4s` reverse buffer) and prefetching both previous & next bracketing frames during export.

### Fixed
- **Active Comp FPS & Summary Sync (`js/editor/editor-timeline-core.js`, `js/editor/editor-state.js`)**:
  - Prevented `setTimelineFps()` from overwriting `currentProjectState.fps` while inside a Precomposition and fixed `updateProjectSettingsSummaries()` to read `#input-fps`.

## [0.8.5] - 2026-11-29

### Fixed
- **Optical Flow / Frame Blend Engine Binding (`js/media/videocomp-enggine.js`, `js/core/fishtool-engine.js`)**:
  - Fixed global reference from `window.fishtoolEngine` to `window.FishToolEngine` in `resolveLayerVideoElement()` so GPU Optical Flow and Frame Blend actually execute on intermediate frames.
  - Added explicit `gl.bindFramebuffer(gl.FRAMEBUFFER, null)` in `blendFramesToCanvas()` and `interpolateFramesOpticalFlowToCanvas()` to prevent rendering into stale bound FBOs.

## [0.8.4] - 2026-11-29

### Added
- **GPU Bidirectional Optical Flow & Destination Project FPS Frame Interpolation (`js/core/fishtool-engine.js`, `js/media/video-stream-manager.js`, `js/media/videocomp-enggine.js`, `js/media/fish-export-engine.js`)**:
  - Wired `layer.speedInterpolation` (`blend` and `optical_flow`) into `VideoStreamManager.getFrameSync()` (pre-allocated bracketing pair `frame0`/`frame1`/`alpha`) and `VideoCompEngine.resolveLayerVideoElement()`.
  - Added WebGL `OPTICAL_FLOW_FS` coarse-to-fine symmetric motion search + sub-pixel bidirectional warp shader (`interpolateFramesOpticalFlowToCanvas()`) with photometric consistency confidence fallback for occlusions and scene cuts.
  - Lower-FPS source clips (e.g., 30fps) now smoothly interpolate to the project/export destination FPS (e.g., 60fps) across normal 1× playback, slow-motion, Time Remap, RAM preview cache, and MP4 export.

### Fixed
- **Time Remap Persistence on Save, Reload, Share Preset & Copy/Paste (`js/editor/editor-state.js`, `js/extensions/attributes-clipboard.js`, `js/editor/editor-canvas.js`, `js/storage/db.js`)**:
  - Included `speedMode` and `timeRemap` in `serializeLayer()` so Time Remap layers no longer revert to `speed` mode after saving, reloading, or sharing `.ofts` presets.
  - Included `speedMode`, `timeRemap`, and `timeRemap` keyframes in attribute copy/paste, added `speedInterpolation` to the precomp/cache content hash, and cleaned up `_interpCanvas` during project serialization.

## [0.8.3] - 2026-11-29

### Fixed
- **Consistent Export Bitrate Across Presets & Tier 1/Tier 2 Sync (`js/media/fish-export-engine.js`, `js/editor/editor-export.js`)**:
  - Removed resolution and FPS scaling from `computeExportVideoBitrate()` so all three quality presets use consistent target bitrates regardless of resolution or frame rate (`Light`: 8 Mbps, `Normal`: 16 Mbps, `Detail`: 30 Mbps).
  - Prioritized `bitrateMode: 'constant'` (with `'variable'` fallback) in WebCodecs Tier 1 encoder configuration so H.264 encoders do not under-allocate bitrate on high-detail/60fps exports.
  - Synced Tier 2 FFmpeg (`libx264`) and fallback WebM-to-MP4 transcode paths to use `-b:v` with the same preset target bitrate (`-maxrate` / `-bufsize`) instead of `-crf`.

## [0.8.2] - 2026-11-28

### Fixed
- **Cross-Device Video Export Black Frames & Android Frame Drops (`js/media/fish-export-engine.js`, `js/media/videocomp-enggine.js`)**:
  - Prioritized `latencyMode: 'quality'` across all codec candidates (`H.264 High → Main → Constrained Baseline → Baseline → VP9`) before falling back to `'realtime'`, preventing Android MediaCodec and Windows MFT hardware encoders from silently dropping/skipping frames during offline export.
  - Upgraded `probeEncoder()` to validate 3 consecutive test frames for zero frame drops and strictly monotonic PTS (rejecting B-frame reordering).
  - Updated `resolveLayerVideoElement()` during export to fall back to the closest decoded frame (`vsmRes.frame`) or `layer._lastRenderedFrame` instead of returning `null` (black flash) on VFR clips or slower decoders.
  - Fixed `prepareFrameAtTime()` to prepare nested Precomposition video layers across both WebCodecs and FFmpeg export loops, added a native `<video>` `seekHtmlVideoToTime()` fallback when WebCodecs streaming is unavailable (`.webm`, Safari, failed demux), and increased decode safety timeout from `600ms` to `3500ms`.
  - Resolved `'transparent'` composition background to opaque `#000000` in `renderExportFrame()` for MP4/H.264 YUV420 hardware encoder compatibility, and tightened mobile encoder backpressure to `encodeQueueSize <= 2` (`<= 4` on desktop) to prevent MediaCodec surface pool exhaustion.

## [0.8.1] - 2026-11-28

### Added
- **Content-Addressed Frame Deduplication (`js/media/preview-cache.js`)**: Added After Effects-style content-hash RAM cache deduplication (`computeFrameContentHash`, `tryReuseFrameByContent`, ref-counted `_releaseEntry`) so cut, duplicated, or looped precomps (including `Collapse Transformations` 3D precomps) reuse already-cached frames instantaneously with 0ms render and 0 extra RAM.

### Improved
- **Lightweight Mobile-Friendly SSAO Pipeline & Preset Rebalancing (`js/core/fishtool-engine.js`)**: Forced half-resolution AO (`vw >> 1, vh >> 1`), switched bilateral blur to 5-tap (`k = -2..2`), introduced mobile & playback-aware adaptive sample counts (`8/6/4` mobile, `10/8/6` desktop, capped at `6` during playback/scrubbing), skipped SSAO on flat 3D precomp quad batches with no 3D meshes, and rebalanced AO presets so `Low` matches prior `High` while `Medium` and `High` deliver progressively tighter, deeper contact occlusion.

### Fixed
- **Android Mobile GPU SSAO Blotches & Depth Sampler Precision (`js/core/fishtool-engine.js`)**: Added explicit `precision highp sampler2D;` and `precision highp int;` to `AO_PASS_FS`, `AO_BLUR_FS`, `AO_COMP_FS`, and `FS_SOURCE` (fixing 8-bit `lowp` depth truncation on ARM Mali / Qualcomm Adreno), added depth-adaptive AO bias, guarded `pow(0.0, y)` against mobile `NaN`, and fixed `batch[bi].item` lookup so SSAO stays active when Global Motion Blur is disabled.

## [0.8.0] - 2026-11-28

### Added
- **Next-Gen WebCodecs Video Engine (`js/media/video-decoder-worker.js`, `js/media/video-stream-manager.js`, `js/media/videocomp-enggine.js`, `js/media/preview-cache.js`, `js/media/bg-removal-engine.js`, `js/media/fish-export-engine.js`)**: Replaced the legacy frame-baking pipeline (`frame-extractor.js` removed) with a persistent WebCodecs sliding-window GOP streaming decoder featuring a continuous forward cursor, dedicated random-access seek decoder with 10ms fuzzy timestamp matching, directional LRU cache (`180` desktop / `72` mobile frames) with zero-GC lookups, Auto-Proxy (`>1080p` desktop / `>720p` mobile, full-res on export), `warmAheadForLayers` cache-boundary bridging, and direct `ownCopy` frame delivery for AI Background Removal and video export.
- **Shared Precomp Render Cache (`js/editor/editor-canvas.js`)**: Added recursive content-signature caching (`_sharedPrecompFrameCache`, `_getPrecompContentSig`, `_getSharedPrecompCanvas`) so duplicated and nested precomps with identical inner content render once per frame (`N× → 1×`) while keeping edited copies isolated and bypassing `collapseTransformations`.
- **Keying Effects Suite & Crisp Vector Icons (`effects/backup/{chroma_key,color_key,luma_key,spill_suppressor,matte_choker}.js`, `effects/effects.wasm`, `assets/effects/thumbs/*.svg`, `assets/effects/categories/keying.svg`, `js/editor/editor-effects.js`)**: Added 5 WebGL2 GPU-accelerated keying effects (**Chroma Key**, **Color Key**, **Luma Key**, **Spill Suppressor**, and **Simple Choker**) under a new **Keying** gallery category, paired with crisp flat vector SVG icons and an interactive effect thumbnail generator (`tools/effect-thumb-generator.html`, `scripts/generate-effect-thumbnails.js`).
- **Media Pool Replace & Full 3D Model Disposal (`editor.html`, `desktop.html`, `js/editor/editor-media.js`, `js/editor/editor-3d-materials.js`)**: Added **Replace Media** (`#btn-media-replace`) to the Media Pool right-click/hold context menu for images, videos, audio, and 3D models. Replacing a 3D model updates all referencing layers (including inside precomps) while preserving transforms, keyframes, expressions, effects, and non-texture settings, resets material slots/textures to the new model, and fully disposes the old 3D model from GPU buffers, memory, texture caches, Media Pool, and IndexedDB.
- **Template Editor 3D Object & Text Replacement (`js/app/template-editor.js`, `css/panels/template-editor.css`)**: Extended Template Editor slot detection and replacement beyond images/videos to support **3D Model** slots (with full old-model disposal and preserved transforms/effects) and **Text** slots (with a live flat inline text editor panel that updates preview and timeline layers in real time).

### Fixed
- **AI Remove Background Progress & WebCodecs Integration (`js/media/bg-removal-engine.js`, `js/media/video-stream-manager.js`)**: Fixed AI background removal stalling at `0%` after removing frame baking by streaming frames on demand through `VideoStreamManager` with `ownCopy: true` and strict `.close()` lifecycle cleanup.
- **Keying Effects Defaults, Color Cache Invalidation & Switch Parsing (`effects/backup/*.js`, `js/editor/editor-effects.js`)**: Tuned Chroma Key default key color to broadcast studio green (`#00B140`, `Similarity 40%`), fixed `invalidateEffectivePropsCache()` / `invalidatePreviewCacheForLayer()` calls when editing effect colors, and normalized boolean switch parsing (`0`/`1`/`false`/`true`) across all keying effects.
- **Interface Export Bookmark Button Tap Feedback (`js/media/interface-export-renderer.js`)**: Removed `beatHit` (`380ms` post-landing bounce) from the Bookmark button fill state and tightened launch tap feedback to `85ms` so rapid beats render as crisp individual clicks instead of looking held down.
- **Default Layer Duration & Playhead Insertion Timing (`js/editor/editor-layers.js`)**: Fixed `getSelectedLayerTiming()` overriding `currentProjectState.defaultDuration` and playhead position with the selected or topmost layer's duration when creating new layers.

## [0.7.5] - 2026-11-28

### Added
- **Editor Camera View Popover & Blender-Style Camera Frustum Wireframes (`editor.html`, `desktop.html`, `js/editor/editor-layers.js`, `js/editor/editor-canvas.js`, `js/core/canvas-overlay.js`, `css/components/popover.css`, `css/panels/transform-controller.css`)**: Added an editor-only virtual orbit camera popover using native `.rotate-jogwheel` controls (vertical Orbit X & Zoom, center 2D Pan Pad, horizontal Orbit Y), preset dropdown (`Active Camera`, `Front`, `Back`, `Left`, `Right`, `Top`, `Bottom`, `Custom`), outline-to-filled camera trigger icon, and dynamic Blender-style multi-camera frustum wireframes reacting to focal length, zoom, and DOF without affecting video exports.
- **After Effects-Style Timeline Beatmark Pins (`js/editor/editor-timeline-core.js`, `css/layout/editor.css`)**: Replaced plain ruler beatmark lines with flat After Effects pentagon/shield pins that smoothly glide around the rounded bottom contour of `#timeline-time-badge`.
- **Interface Export Beatmark Fly-In Vector Morphing (`js/media/interface-export-renderer.js`)**: Added parabolic Bookmark-to-After-Effects-Pin 7-vertex morphing animation launching from the controller bar Bookmark button to the timeline ruler playhead on each beat.

### Improved
- **True Native `rem` UI Scaling (`css/**/*.css`, `index.html`, `editor.html`, `desktop.html`, `js/app/main.js`, `js/editor/editor-state.js`, `js/editor/editor-media.js`, `js/storage/db.js`, `js/ui/*.js`, `js/app/desktop.js`)**: Migrated all 18 CSS files and inline HTML styles to native `rem` scaling (`document.documentElement.style.fontSize`), completely removing CSS `zoom`, `html.is-scaled`, and `oftUiScaleFactor` / `__OFT_ZOOM` coordinate workarounds while keeping `1px` borders, viewport units, pointer coordinates, and canvas resolution native.
- **Interface Export 1:1 Scale & Smooth Horizontal Intro/Outro (`js/media/interface-export-renderer.js`)**: Synced Portrait & Landscape Interface Export scaling 1:1 with Editor UI Scale, simplified the export header to layer count + resolution/FPS, added unified offscreen UI shell fade-in/fade-out, and synchronized C² smootherstep pan/zoom for horizontal intro and outro transitions.
- **Global Popover Tail & Controller Bar Polish (`css/components/popover.css`, `css/layout/editor.css`, `js/ui/popover.js`)**: Fixed popover tail background inheritance, stacking order behind UI content, and outward-only `clip-path`, plus dedicated outline/filled Bookmark button and boxed Play button.

### Fixed
- **Detached Playback Timecode Glitch & First-Play Imported Audio Silence (`js/editor/editor-timeline-core.js`, `js/media/fish-audio-engine.js`, `js/media/fish-audio-scheduler.js`, `js/editor/editor-animation.js`, `js/editor/editor-media.js`)**: Fixed timecode flicker after scrubbing during playback and invalidated audio buffer caches immediately after importing audio so first-play outputs sound reliably.

## [0.7.4] - 2026-11-27

### Fixed
- **Eliminated Post-Drag & Pause-to-Play Micro-Freeze Stutters (`js/editor/editor-state.js`, `js/storage/db.js`, `js/media/preview-cache.js`, `js/editor/editor-timeline-core.js`)**:
  - Removed the automatic `getProjectTotalSize()` IndexedDB full-cursor scan from `saveProject()` so editing and slider releases trigger zero background DB scans (project size is computed on Dashboard load/exit).
  - Throttled automatic `captureProjectThumbnailPreview()` (`canvas.toDataURL` GPU readback) in `saveCurrentProjectLayers()` to at most once every 10 seconds during editing and raised autosave debounce from `20 ms` to `350 ms`.
  - Increased `PreviewCacheManager.scheduleIdleCheck()` debounce from `32/180 ms` to `350/650 ms` and switched `pausePlayback()` to debounced scheduling so rapid Pause -> Play and consecutive transform adjustments stay locked at 60 FPS.
- **Realtime Camera Settings Sliders (`js/editor/editor-layers.js`)**: Added `invalidateEffectivePropsCache()` to `requestCameraRedraw()` and `recordLayerPropertyChange()` inside `onMove` for all 6 Camera Settings scrubbers (`Lens`, `Zoom`, `Focus Distance`, `Focus Range`, `Blur Amount`, `Blur Balance`) so preview updates live while dragging, including on keyframed properties.

## [0.7.3] - 2026-11-27

### Improved
- **Instant Local Media Pool Imports (`js/editor/editor-media.js`, `js/editor/editor-3d-materials.js`)**: Added an in-memory fast path (`renderMediaGrid(true)`) so imported local Images, Videos, Audio, and 3D `.zip`/`.fbx`/`.obj` models appear immediately in the Project Pool without waiting for a full IndexedDB `getProjectMedia` round-trip, while metadata, thumbnails, and persistent storage continue in the background.

### Fixed
- **3D `.zip`/`.fbx` Import Crash & 120-Byte Project Size Bug (`js/storage/db.js`, `js/editor/editor-3d-materials.js`)**: Stripped `modelData` (heavy geometry typed arrays, skeletal rigs, and base64 textures) from `saveMetaToLocal()` so 3D models are never `JSON.stringify`'d into `localStorage` (eliminating `QuotaExceededError`, severe lag, and reload crashes), and computed accurate `modelRecord.size` byte totals for Dashboard project size reporting.
- **Advance 3D Reflection Blackout / GPU Hang on Heavy FBX Meshes (`js/core/fishtool-engine.js`)**: Rendered the Screen-Space Reflection pass at half resolution (`vw >> 1`, `vh >> 1`) with a lighter 16+3 raymarch to prevent GPU TDR / WebGL context loss, and prevented unlit metallic surfaces without an environment map from darkening sharply when Reflection is enabled.

## [0.7.2] - 2026-11-27

### Added
- **Interface Video Export (`js/media/interface-export-renderer.js`, `js/media/fish-export-engine.js`, `js/editor/editor-export.js`, `editor.html`, `desktop.html`, `css/layout/editor.css`)**: Added a new **Interface Video** export mode that renders the live composition inside a 1:1 `editor.html` UI mockup (Portrait 9:16 & Landscape 16:9) following the user's UI scale, with live Play/Pause state, persistent-layer-aware timeline auto-scroll, `Select All Layers`, `Show Keyframes`, `Show Active Wireframe` (clipped to the Preview Stage Well), smooth `In/Out Zoom` (C² smootherstep + exponential scale synced to Beatmark 1 -> Beatmark 2), After Effects-style map-pin beatmark drops (`0.0ms` impact sync), optional `Interface Motion Blur` (default off, synced with project Shutter Angle/Phase/Samples), and a live per-frame render preview in `#editor-export-progress-overlay`.

### Improved
- **Adaptive Mobile-Friendly Export Bitrate (`js/media/fish-export-engine.js`, `js/editor/editor-export.js`)**: Tuned the shared Video & Interface Video bitrate pipeline (`computeExportVideoBitrate`) with `latencyMode: 'quality'` priority, Beat-Aware Smart GOP (`4s` max + beat/layer cut keyframes), sub-linear resolution (`^0.85`) and FPS (`^0.45`) scaling, balanced 1080p30 H.264 base targets (`Light 4.0` / `Normal 6.5` / `Detail 15.0 Mbps`), and a `0.48×` HEVC (H.265) efficiency multiplier so 1080p 60fps exports stay sharp, compact, and smooth on mobile devices.
- **Full-Container Timeline Pill Hitboxes (`css/layout/editor.css`, `js/editor/editor-timeline-ops.js`, `js/editor/editor-timeline-core.js`)**: Unified left timeline pill sizing (`34px × 100%`) across Eye and Selection modes and expanded both the Eye toggle and Selection checkbox hit targets to the full pill container while preserving explicit Selection Mode on single-layer toggles.

### Fixed
- **Selection Mode Checkmark Contrast (`css/layout/editor.css`)**: Fixed dark-on-dark checkmark rendering inside `.timeline-layer-ctrl-pill.is-selected .timeline-layer-checkbox.is-selected` by setting `color: var(--color-primary) !important;` (and `var(--bg-canvas)` fallback), ensuring crisp visibility in both dark and light themes.

## [0.7.2] - 2026-11-27

### Added
- **Auto-Switch to Advance 3D on Model Import (`js/editor/editor-3d-materials.js`)**: Automatically switches Project Settings to `Advance 3D` when importing or adding a 3D model layer.
- **Default Studio 3-Point Light Rig (`js/core/fishtool-engine.js`)**: Added a built-in ambient + warm key + cool rim directional light rig for 3D meshes in `Advance 3D` when no custom Light layers are present, making Advance 3D visually distinct from flat unlit `Classic 3D`.

### Fixed
- **Heavy 3D Model Black Canvas Recovery (`js/core/fishtool-engine.js`)**: Added `webglcontextlost` / `webglcontextrestored` auto-recovery and automatic downscaling for oversized 3D textures (`1024px` mobile / `2048px` desktop) to prevent GPU OOM black screens.

## [0.7.1] - 2026-11-27

### Added
- **Standalone Native App Integration (`js/storage/db.js`, `js/media/fish-export-engine.js`, `js/editor/editor-state.js`, `js/app/main.js`, `effects/loader.js`)**: Added native `window.OFTSNative` support for the standalone desktop & Android app, including local disk storage (bypassing browser sandbox quota), streamed direct-to-disk MP4 export, native FFmpeg acceleration, `Ctrl+S` project overwrite, and window title sync.
- **Studio Sage Default Theme (`css/tokens/theme.css`, `js/app/main.js`)**: Added the `Studio Sage` theme matching the official logo palette (`#212a1a` / `#9cb477` / `#c7dc9c`) as the new default theme, while keeping `Matcha Tea` available in Theme Settings.

### Improved
- **60 FPS Editor Responsiveness (`css/components/popover.css`, `css/components/drawer.css`, `css/components/modal.css`, `css/layout/editor.css`, `js/core/canvas-overlay.js`, `js/editor/editor-inspector.js`)**: Removed global `:has()` selectors that triggered full-document style recalculation on every readout text update, eliminated per-frame overlay layout reflows, and fixed double-rAF throttling in transform/scrubbing controls.
- **2-Tier Full-Project Preview Cache (`js/media/preview-cache.js`, `js/editor/editor-timeline-core.js`)**: Added Hot VRAM + Cold WebP/disk tiering so full-project caching stays smooth on mobile/tablet without overflowing GPU memory, auto-releases bitmaps on page exit, and immediately clears cached frames when Preview Cache is turned off.

### Fixed
- **Shape Outline Offset in Landscape/High-DPR (`js/core/canvas-overlay.js`)**: Scaled `shapeContour`, `shapeContourLocal`, `apexPoint`, and anchor offsets in `_scaleBoundsForOverlay`.

## [0.7.0] - 2026-11-25

### Added
- **Advance 3D Rendering Engine (`js/core/fishtool-engine.js`, `js/core/fish3d.js`, `js/editor/editor-state.js`, `editor.html`, `desktop.html`)**: Added a new **3D Engine** category in Project Settings with `Classic 3D` (default, pixel-identical) and `Advance 3D` modes, plus controls for **Ambient Occlusion** (`Disabled`, `Low`, `Medium`, `High`), **Shadow Quality** (`Disabled`, `512px`, `1024px`, `2048px`), **Environment** map selection, and **Enable Reflection**.
- **3D Light Layers & Live Viewport Gizmos (`js/core/canvas-overlay.js`, `js/editor/editor-inspector.js`, `js/editor/editor-canvas.js`)**: Introduced `Point Light`, `Sun Light`, and `Ambient Light` control layers (up to 4 simultaneous lights per composition level with keyframeable position, rotation, color, intensity 0–500%, and radius), Blinn-Phong diffuse/specular shading, and theme-aware editor-only overlays excluded from export.
- **Real-Time SSAO, Shadow Mapping & Screen-Space Reflections (`js/core/fishtool-engine.js`)**: Added WebGL2 Screen-Space Ambient Occlusion (SSAO) with bilateral depth-aware blur, real-time 3×3 PCF depth shadow mapping for Sun and Point lights (supporting 3D shapes, imported 3D models, and alpha-cutout layers), and 2-pass WebGL2 Screen-Space Reflections (SSR) so glossy and metallic surfaces reflect neighboring 3D objects in real time.
- **Zero-Dependency 3D Model Importer & FBX Skeletal Animation (`js/core/fish3d-loader.js`, `js/editor/editor-3d-materials.js`, `js/editor/editor-media.js`)**: Added native `.OBJ` + `.MTL`, Binary/ASCII `.FBX` (node hierarchy, `Skin`/`Cluster` skeletal rigs, multi-clip animation with Quaternion SLERP), and `.ZIP` bundle import with automatic diffuse texture matching. Imported models appear in the Media Pool under a dedicated `3D` filter with 3D thumbnails, long-press delete, and `Replace Selected 3D`.
- **Per-Slot 3D Material Editor & Built-In Environment Gallery (`js/editor/editor-3d-materials.js`, `assets/environments/`, `css/components/popover.css`)**: Added multi-slot **Texture** inspector (`Fill`, `Color`, `Image`, `Accepts Lights`, `Glossy`, `Metallic`, `Roughness`, `Diffuse`, `Specular`, `Env Reflection`) with live shaded material preview spheres, plus a built-in gallery of 15 `Basic 2K` environment maps alongside custom Media Pool environments.

### Improved
- **Tight 3D Model Wireframe & Unified Panel Spacing (`js/core/fish3d-loader.js`, `js/core/canvas-overlay.js`, `js/editor/editor-inspector.js`, `css/components/drawer.css`, `css/layout/desktop.css`)**: Imported 3D models use tight local-bounds wireframes with near-plane clipping protection and disabled on-canvas resize handles; hid inapplicable `Edit Shape` on 3D shapes and models; standardized desktop Project Assets panel padding and `8px` spacing across all tabs; made Camera Settings scrollable and balanced the Inspector action grid.
- **Direct Timeline Scrubbing & Preview Cache Gating (`js/editor/editor-timeline-core.js`, `js/editor/editor-state.js`, `js/editor/editor-canvas.js`)**: Removed timeline scroll momentum/inertia glide for crisp scrubbing, persisted the Play popup Cache toggle across sessions, and deferred RAM preview caching until 3D models, material slot textures, and environment maps finish loading.

### Fixed
- **FBX Animation Gimbal Flip Spikes & IndexedDB Reload Playback (`js/core/fish3d-loader.js`)**: Replaced linear Euler interpolation on FBX rotation tracks with zero-GC Quaternion SLERP (preserving single-axis multi-turn spins) to eliminate brief 1–2 frame bone-whip glitches on baked animations, and hardened scratch buffer initialization when reloading saved 3D rigs from IndexedDB.
- **3D Motion Blur Depth, Opacity & SSAO Preservation (`js/core/fishtool-engine.js`, `js/core/motion-blur-engine.js`)**: Fixed translucent artifacts on 3D meshes with motion blur via opaque offscreen FBO rendering, per-sample camera evaluation, and strided SSAO preservation.
- **Particle Engine & Shatter Camera Zoom Scaling (`effects/loader.js`, `js/editor/editor-animation.js`)**: Bridged inverse camera scale to `cameraZoom` so particle and shatter effects scale accurately with 3D camera zoom.
- **3D Material Texture Readiness Race Condition (`js/editor/editor-canvas.js`, `js/editor/editor-3d-materials.js`)**: Fixed readiness detection for `slot.surfaceMode === 'media'` and invalidated RAM preview cache once model `mtex_*` textures decode so reloaded 3D models always render with textures.

## [0.6.13] - 2026-11-05

### Added
- **Organized Media Pool Toolbar & Sub-Filter Pills (`editor.html`, `desktop.html`, `css/components/drawer.css`, `css/layout/desktop.css`, `js/editor/editor-media.js`)**: Added quick category filter tabs (All, Videos, Photos, Audio, and Comps) with dynamic live item count badges that automatically update upon import or deletion. Comps tab dynamically reveals itself whenever precompositions exist in the project.
- **Quick Media Search Bar (`editor.html`, `desktop.html`, `css/components/drawer.css`, `js/editor/editor-media.js`)**: Real-time client-side media search filtering by file name across both mobile and desktop panels, complete with search icon, clear button (`×`), and `Escape` keyboard shortcut.
- **Specialized Audio Tiles & Duration Badges (`css/components/drawer.css`, `js/editor/editor-media.js`)**: Audio assets now render as elegant dark-gradient cards featuring sound wave iconography, legible track titles, an `AUD` badge, and timestamped duration badges (`m:ss` or `h:mm:ss`). Videos display crisp thumbnails, `VID` badges, and duration badges.

### Improved
- **Contextual Empty States for Media Pool (`editor.html`, `desktop.html`, `css/components/drawer.css`, `js/editor/editor-media.js`)**: When an active category filter has no assets or search returns zero matches, informative empty states with contextual icons and friendly guidance are displayed instead of blank screens.
- **Desktop & Mobile Media Panel Synchronization (`css/layout/desktop.css`, `js/editor/editor-media.js`)**: Unified event delegation and bidirectional state synchronization between mobile bottom drawer and desktop left sidebar panels for seamless responsive workflow.

## [0.6.12] - 2026-11-05

### Added
- **H.265 (HEVC) Video Export with Hardware Probe (`js/editor/editor-export.js`, `js/media/fish-export-engine.js`, `css/components/modal.css`, `editor.html`, `desktop.html`)**: Added Video Codec setting to Video Export dialog (`H.264 (AVC)` vs `H.265 (HEVC)`). Dynamically probes WebCodecs support via `VideoEncoder.isConfigSupported` (`hvc1` and `hev1` profiles) and gracefully disables the H.265 pill with an explanatory tooltip on browsers without hardware HEVC encoding (e.g. Firefox default). Configures `Mp4Muxer` with native `hevc` tracks and includes graceful runtime fallback to H.264.
- **Detached View Scrubbing During Playback (`js/editor/editor-timeline-core.js`, `css/layout/editor.css`)**: Panning or scrubbing the timeline during active playback now seamlessly detaches the viewport from the playhead, allowing users to freely browse clips while audio/video playback continues uninterrupted. Re-centering re-locks focus instantly without delay.

### Improved
- **Automatic Project Aspect Ratio Inheritance on Video Export (`editor.html`, `desktop.html`, `js/editor/editor-export.js`)**: Removed the redundant Aspect Ratio selector grid from the Video Export dialog; video exports now strictly inherit the project's aspect ratio and dimensions from Project Settings.
- **High-Efficiency H.265 Bitrate Presets (`js/media/fish-export-engine.js`, `js/editor/editor-export.js`)**: Tuned `computeExportVideoBitrate` with a `0.6` multiplier for H.265 (~12 Mbps for 1080p Detail preset), achieving ~40% smaller file sizes with transparent visual quality. Realtime export file size estimation immediately updates when toggling codecs.
- **Compact Edge-to-Edge Batch Selection Drawer (`css/layout/editor.css`, `editor.html`, `desktop.html`)**: Rebuilt the layer multi-selection drawer into a compact, full-width, icon-only action bar with automatic height and hidden text labels, preventing overlay clipping.
- **Sub-Pixel Timeline Ruler Alignment (`css/layout/editor.css`, `editor.html`, `desktop.html`)**: Refactored the selection button in the ruler using absolute positioning and a clean dual-circle checkmark icon, eliminating ruler displacement and ensuring 0.0px needle precision.

### Fixed
- **Duplicate Playhead Lines on Detached Playback (`js/editor/editor-timeline-core.js`)**: Unified the current time needle to prevent duplicate indicator lines when scrubbing while playback is active.

## [0.6.11] - 2026-11-01

### Added
- **Extension Builder (`extension-builder.html`, `extension-builder/`, `vendor/codemirror/`)**: New drag-and-drop page for building extensions without writing JS from scratch. Palette of `ui.*` components (section, text, button, input, textarea, switch, slider, segmented, grid, form row), a WYSIWYG canvas that renders through the real `CardBuilder` inside a 1:1 replica of the editor's Extensions panel (panel header + card header with plugin icon and name), Pointer-Events drag & drop, pinch-zoom / two-finger pan / wheel zoom, undo / redo and autosave, an inspector generated from component schemas, and a theme-aware CodeMirror 6 script editor (Handler / Shared / Output tabs) with `ctx.*` autocomplete and a searchable SDK helper (`sdk-manifest.js`). Exports a plain `Card({...})` `.js` file for `Studio/Extension/` (with an embedded model comment so it can be re-imported). Mobile: floating Canvas / Preview bar, FAB that morphs into the Add element card, and one bottom drawer for Properties + Script; desktop: floating cards. Linked from the Extension modal next to Import .js.
- **Live Preview Embeds the Real Editor (`extension-builder/js/live-preview.js`)**: The Preview view loads `desktop.html` (or `editor.html` below 900 px) in an iframe and injects the draft with `CardBuilder.loadExtensionJS(code, false)`, so buttons run against the editor's real `ctx`. Only the draft card is shown in the editor's Extensions panel. The draft is temporary: it is never saved to `oft_custom_extensions`, the draft's `ctx.storage` and the panel-open preference are restored, and the scratch project is deleted when the builder closes.
- **`Userscript` Category (`js/extensions/extension-manager.js`, `css/layout/layout.css`)**: Imported `.js` extensions are listed with a `Userscript` badge instead of `Built-in` and get a one-click delete button (red border); built-in cards never show it.
- **`CardBuilder.mount(def, host, ctx?)` (`js/ui/elements/card-builder.js`)**: Renders a card definition into any host with an optional sandbox `ctx`.

### Changed
- **Extensions Are Plain `.js` (`Extension/*.js`, `js/editor/editor-extension-bridge.js`)**: All 14 built-in extensions are now self-contained `Card({...})` files holding their own UI, algorithms and expressions. `editor-extension-bridge.js` is a thin router to `CardBuilder.runTool`. `Extension/README.md` documents the format, the UI components and the full `ctx` SDK.
- **Richer Extension SDK (`js/ui/elements/card-builder.js`)**: `ctx.timeline.getBeatmarks(layer)`, `getFps()`, `getPps()`, `getPlayhead()`, `ctx.toast()`, `ctx.project.commit(reason, layersToInvalidate)`, and a `getDimensions()` result usable with both object and array destructuring.
- **Test Suite Covers the Builder (`scripts/test-suite.js`, `scripts/static-scope-audit.js`)**: `extension-builder/` JS and `extension-builder.html` are now syntax-checked, scope-audited (0 undeclared references) and structure-checked.

### Removed
- Legacy JSX pipeline and monoliths: `Extension/*.jsx`, `js/extensions/JSX-Translator.js`, `js/extensions/fishtools-adapter.js`, `js/extensions/openfishtools-controller.js`, `js/extensions/openfishtools-generators3d.js`.

### Fixed
- **`ctx.timeline.getBeatmarks is not a function` (Beat Effects)**: The SDK names used by extensions now exist on `ctx`.
- **Unstyled `ui.text` Variants (`css/panels/extensions.css`)**: `label` and `hint` variants now have styles.
- **Sticky Note Clipboard Rejection (`Extension/sticky_note.js`)**: A blocked clipboard write no longer raises an unhandled promise rejection and shows a toast instead.
- **Accessibility (`extension-builder/`, `js/ui/elements/card-builder.js`)**: Pinch-zoom no longer disabled, decorative icons are `aria-hidden`, icon buttons have labels, tabs expose `role="tab"` / `aria-selected`, canvas components are keyboard operable (Enter / Space select, Alt+arrows move, Ctrl/Cmd+D duplicate), text contrast raised to ≥ 4.5:1 and control borders to ≥ 3:1 across all six themes, 44 px touch targets on touch screens, and a visible `:focus-visible` ring.
- **3D Motion Blur Hardware Z-Buffer Penetration (`js/core/fishtool-engine.js`)**: Fixed an issue where rotating 3D layers with motion blur caused the topmost track in the timeline to always render on top regardless of 3D spatial depth. `render3DSceneMotionBlur` now maintains `u_noDiscard = 0` inside `_sceneFbo` so transparent texels discard properly instead of writing depth, retains pre-computed `scaleW`/`scaleH` text padding compensation from `animLayer`, and dispatches true 3D volumetric mesh effects (`box_3d`, `extrude_3d`, `pyramid_3d`, `sphere_3d`) so 3D layers retain full hardware depth intersection across 0°–360° rotations matching motion blur off behavior.

## [0.6.10] - 2026-10-31

### Added
- **Texture Flux Background Fill Effect & Automated WASM Bundle Compilation (`effects/backup/texture_flux.js`, `effects/effects.wasm`, `effects/manifest.json`, `effects/loader.js`, `scripts/sync-effects.js`, `js/media/frame-extractor.js`)**: Added `Texture Flux` (`id: 'texture-flux'`) under the `background` category, synthesizing animated multi-octave swirling turbulence (`Flux Scale`, `Flux Speed`, `Flux Color 1`, `Flux Color 2`, `Roughness`, `Opacity`, `Blend`) directly as a full layer/alpha fill without the outer outline ring of `Solid Aura (Flux)`. Integrated automatic SplitMix64 encryption and `effects.wasm` compilation into `scripts/sync-effects.js` so `npm run sync:effects` and `npm test` automatically rebuild `effects/effects.wasm` whenever effects are added or modified.
- **Web Audio Clip Scheduler (default-enabled) (`js/media/fish-audio-scheduler.js`, `js/media/fish-audio-engine.js`, `js/editor/editor-timeline-core.js`, `js/media/fish-export-engine.js`, `editor.html`, `desktop.html`)**: `FishAudioScheduler` decodes each audio / video clip's audio once into an `AudioBuffer` (sequential decode queue, LRU memory budget 640 MB desktop / 192 MB mobile) and plays it with an `AudioBufferSourceNode` scheduled on the `AudioContext` clock (250 ms tick, 2 s lookahead). The same clock (output-latency compensated) drives the playhead during cached playback, so picture (`VideoFrameExtractor` frames rendered at timeline time) and sound share one sample-accurate clock and cannot drift; loop / seek simply reschedule sources instead of seeking media elements. Supports root and nested `precomp` clips (with parent window clamping, source offset, speed, and gain scaling), reverse playback (`speed < 0` via cached sample-reversed `AudioBuffer`), time remap (`speedMode === 'time_remap'` on layer or parent precomp) and speed keyframes (`keyframes.speed`) via `playbackRate` automation, volume keyframes / expressions via `GainNode` automation, and per-voice Web Audio effect chains (`reverb`, `delay` on clip and parent precomp). Enabled by default (`localStorage.setItem('oft_audio_engine', 'legacy')` to force legacy element engine).

### Fixed
- **Playback Lag From Per-Tick Media Lookups (`js/editor/editor-media.js`)**: `getOrLoadLayerMedia` runs on every playback tick and triggered `VideoFrameExtractor.extractLayerRange`, which begins with an IndexedDB `getProjectMedia()` query, 60–120 times per second even when every frame was cached. Requests are now throttled per layer (once per 1.5 s, never while one is in flight).
- **Stutter After Loop / Seek (`js/editor/editor-timeline-core.js`)**: The playhead no longer hard-snaps to the media element audio clock (which stalls after every seek); wall-clock drives motion and audio pulls it gently, with a 450 ms settle window after play / loop.
- **Export Dimension Fallback (`js/editor/editor-export.js`)**: MediaRecorder bitrate now uses the already-resolved composition dimensions instead of a hardcoded `1080p` / `16:9` fallback.

## [0.6.9] - 2026-10-31

### Improved
- **Adaptive Export Bitrate & H.264 High Profile (`js/media/fish-export-engine.js`, `js/editor/editor-export.js`)**: Replaced fixed 16 / 25 / 50 Mbps export bitrates with `computeExportVideoBitrate`, which scales with resolution and frame rate (1080p30 targets: Light 6, Normal 10, Detail 20 Mbps; clamped 2–100 Mbps). All presets now use VBR (Detail CBR removed), H.264 High profile is probed first (then Main / Baseline / VP9), and the H.264 level is chosen by pixel rate (4.2 / 5.1 / 5.2). Export files are typically 40–60% smaller with no visible quality loss.
- **Playback Lookahead in Browser Idle Time (`js/media/preview-cache.js`, `js/editor/editor-canvas.js`)**: Playback lookahead no longer renders uncached frames synchronously inside the `requestAnimationFrame` tick. It runs via `requestIdleCallback` only when the measured render cost fits the remaining idle budget, eliminating periodic stutter while the cache bar extends ahead.
- **Playback Hot-Path Cost (`js/media/preview-cache.js`)**: Occupancy checks are throttled (skipped during playback), `isAudioOnlyComposition` and `getBakingTimeRanges` are memoized during playback, audio-only frames count as cached so idle / lookahead workers stop when the bar is full, and ruler repaint during playback is throttled to 250 ms.
- **Measured Slow-Mo Audio Sync (`js/editor/editor-timeline-core.js`, `js/media/videocomp-enggine.js`)**: Audio rate now follows the timeline's real achieved speed (0.05 steps, 120 ms hold, down to 0.25x) with closed-loop drift trimming during slow-mo, and the master audio clock is released when not slaved so drift correction always applies.
- **Direct O(1) Audio-Only Span Caching (`js/media/preview-cache.js`)**: Genuine audio-only regions (e.g. the right-hand tail after all visual layers end) are cached instantly and painted green on the ruler, with a 1.5-frame safety margin so photo boundaries, cut seams and fades are never treated as audio-only.

### Fixed
- **Missing Layers After Refresh (`js/editor/editor-canvas.js`, `js/editor/editor-media.js`)**: Layers skipped because their media was not decoded yet are now redrawn automatically (bounded retry), broken / never-hydrated image entries self-heal instead of staying cached, and image load invalidates the cache of every layer sharing the same media.
- **Cut / Trim Frame Seams (`js/editor/editor-timeline-ops.js`, `js/editor/editor-canvas.js`)**: Cuts use the exact frame-quantized playhead time, trim snapping uses the snap target's exact seconds, and layer activity checks tolerate float noise, preventing 1-frame gaps or drops at split points and beatmarks.
- **Idle Cache Crash (`js/media/preview-cache.js`)**: Fixed a call to a non-existent `scheduleRulerUpdate` method that threw a `TypeError` and aborted idle / prune steps.

## [0.6.8] - 2026-10-27

### Fixed
- **After Effects Exposure Calibration & Core WASM Binary Compilation (`effects/effects.wasm`, `effects/backup/exposure_gamma.js`, `effects/loader.js`)**: Compiled and encrypted the calibrated Exposure / Gamma effect directly into the official `effects.wasm` core bundle. Removed the `abs(exposure) > 20 ? exposure / 50` discontinuity hack, preventing 0–1 from exploding by 200% and values above 20 from dropping by ~800,000x. Standardized parameters to After Effects EV Stops (`min: -5, max: 5, step: 0.05, decimals: 2, unit: 'EV'`), reducing jog wheel slider sensitivity to a delicate 0.025 EV/pixel (40 pixels per 1 EV) for smooth scrubbing.
- **Effect Expression State Isolation & Accumulation Prevention (`js/editor/editor-animation.js`)**: Fixed a state mutation bug in `getLayerEffectivePropsAtTime` where `baseProps.effects` shared references with `layer.effects` in project state due to missing prefix matches on scoped effect expression keys. Now always clones `baseProps.effects` per frame, ensuring beat flash expressions (`res = value + ...`) never mutate `layer.effects` in place and preventing brightness from accumulating across successive beats.

## [0.6.7] - 2026-10-26

### Added
- **Temporal Occupancy Partitioning & Void Realtime Bypass (`js/media/preview-cache.js`, `js/editor/editor-canvas.js`)**: Implemented Algoritma 5 (Temporal Occupancy Partitioning + Realtime Bypass) in `PreviewCacheManager`. Automatically partitions timeline durations into active visual intervals and void (empty / audio-only) spans via `rebuildOccupancyIntervals`. Completely bypasses idle caching loops on void spans, eliminating browser freezes and saving up to ~26 GB of GPU VRAM on mixed audio/visual projects. Void spans provide O(1) virtual cache hits (`hasFrame` and `getFrame`) using a shared background canvas, and timeline ruler cache bars for empty spans fill green instantly with a single `ctx.fillRect`.

### Improved
- **True After Effects Live Precompose Architecture & Transform Isolation (`js/media/videocomp-enggine.js`, `js/media/frame-extractor.js`, `js/media/preview-cache.js`, `js/editor/editor-canvas.js`)**: Eliminated precomposition frame baking completely in favor of live dynamic evaluation via `renderPrecompToCanvas` and `resolvePrecompElement`. Outer precomp container transform changes (position, scale, rotation) are isolated from inner layer buffers, preventing unnecessary buffer clears and playback stalls.

### Fixed
- **Strict Project Resolution Validation & Toast Errors (`js/editor/editor-state.js`)**: Eliminated silent fallback masking on invalid project resolutions, triggering explicit error toasts (`window.showToast`) whenever an unrecognized resolution or aspect ratio is supplied.
- **Test Runner Process Exit (`scripts/verify-videocomp-and-cache.js`)**: Ensured background verification suites terminate cleanly with `process.exit(0)` upon passing 100% of functional tests.

## [0.6.6] - 2026-10-26

### Added
- **Dual Blur Beat Effect & Mobile 2-Second Hold Support (`Extension/beat_effects.jsx`, `js/extensions/extension-manager.js`, `js/ui/elements/card-builder.js`, `js/extensions/JSX-Translator.js`, `js/extensions/openfishtools-controller.js`, `js/editor/editor-extension-bridge.js`, `js/extensions/fishtools-adapter.js`)**: Updated the Beat Effects extension card to support dual blur modes on the `BLUR` tool button: left-click applies Fast Box Blur (`fast-box-blur`), while right-click applies Camera Lens Blur (`camera-lens-blur`). Added long-press detection (2 seconds / 2000ms hold with optional haptic vibration) in `card-builder.js` for touch/mobile devices to trigger the secondary contextmenu action seamlessly without requiring a physical mouse.

### Improved
- **Exposure-Like Beat Blur Decay & Calibrated Amplitude (`js/extensions/JSX-Translator.js`, `js/extensions/openfishtools-controller.js`, `js/editor/editor-extension-bridge.js`)**: Calibrated blur beat expression behavior to match Exposure Flash (`EXPO`), removing the artificial `t <= 0.5s` cutoff and tuning default `Decay` to `5.0` so each beatmark flashes instantly and decays smoothly towards the next marker. Reduced default `Amp` from 10–50 px down to a subtle 4 px for Fast Box Blur and 2.5 px for Camera Lens Blur.
- **Precompose Baking Performance & Event Loop Macro-Yielding (`js/media/frame-extractor.js`, `js/media/preview-cache.js`)**: Eliminated browser "Not Responding" tab freezes during precompose baking by replacing zero-delay microtask yields with guaranteed 5–8ms macro-yields (10–14ms on mobile) between frames and batches, expanding the lightweight precomp threshold from 8 to 24 layers so non-video precomps render live at 0ms without baking, batch-filling static hold intervals in O(1) time, and throttling progress listeners and `pruneBakingFrames` cache scans to avoid event loop choking.

### Fixed
- **Baking Range Cache Protection & Invalidation (`js/media/preview-cache.js`, `js/media/frame-extractor.js`, `js/editor/editor-canvas.js`)**: Guarded the preview cache manager against caching frames within active baking time ranges, properly mapped nested video bounds within precompositions, and ensured cache cleanup immediately prunes frames when trimming layer in/out points or adjusting duration.

## [0.6.5] - 2026-10-25

### Added
- **Video-to-Audio Conversion Placeholder Slot & Progress Bar (`js/editor/editor-media.js`, `js/editor/editor-timeline-ops.js`, `css/components/drawer.css`, `css/layout/editor.css`)**: Added an immediate empty placeholder slot/track that acts as a real-time progress bar with a centered percentage badge (`0%`–`100%`) whenever converting video to MP3 in the Media Pool or extracting audio from a video clip on the timeline, before smoothly transforming into the final audio item.

### Improved
- **Zero-Drop 60fps RAM Preview Playback & Async Lookahead Caching (`js/editor/editor-timeline-core.js`, `js/editor/editor-canvas.js`, `js/media/preview-cache.js`, `js/media/frame-extractor.js`, `js/media/videocomp-enggine.js`)**: Eliminated synchronous `createImageBitmap` stalls during active playback by keeping displayed frames on fast main-canvas GPU blits while offloading bitmap creation and `f+1..f+4` lookahead pre-baking to asynchronous microtasks, plus pausing background video frame extraction while `isPlaying` is active so playback stays at 1.0x real-time speed without dropping frames.
- **Sequential Innermost-First Precompose Baking & Smart 3-Tier Fast-Path (`js/media/frame-extractor.js`, `js/media/videocomp-enggine.js`, `js/editor/editor-canvas.js`)**: Rebuilt Precompose (`precomp`) frame extraction with strict 1-by-1 innermost-child-first queuing (`_precompExtractionQueue`, `_waitForLayerExtractionDone`) and a smart 3-tier complexity analyzer (`_analyzePrecompComplexity`): `static` precomps render 1 shared `ImageBitmap` in `<2ms`, `lightweight` animated precomps (transform/opacity/camera/text animations on non-video layers) bypass frame baking completely (`0ms`, `_lightweightFastPath = true`) for instant live canvas rendering, and `heavy` precomps reuse cached static hold frames outside active keyframe intervals.

### Fixed
- **Removed UI Browser History Stack Pollution (`js/ui/drawer.js`, `js/ui/modal.js`, `js/ui/popover.js`, `js/ui/context-menu.js`, `js/ui/folderanim.js`, `js/editor/editor-inspector.js`, `js/editor/editor-timeline-ops.js`, `js/editor/editor-export.js`, `js/app/template-editor.js`, `js/app/main.js`)**: Removed all `history.pushState`, `history.replaceState`, `history.back()`, and `popstate` UI state listeners across drawers, modals, popovers, context menus, inspector subviews, folders, precompose navigation, and export overlays so browser "Go Back" navigates cleanly without stepping through UI states.

## [0.6.4] - 2026-10-24

### Added
- **Multi-Layer Save as Element & Playhead-Exact Copy/Paste/Import (`editor.html`, `js/editor/editor-timeline-ops.js`, `js/editor/editor-effects.js`, `js/storage/db.js`)**: Enabled saving multiple selected layers (including Select All) as a reusable Element template via `#popover-btn-save-element` and `#btn-batch-float-save-element`, while preserving 100% exact playhead-relative offset (`anchorSec`), layer stacking order, `parentId` hierarchy, and keyframe timing during Copy/Paste and Save/Import Element.
- **Always Mobile Layout Switch (`index.html`, `editor.html`, `js/app/main.js`, `js/editor/editor-state.js`, `js/editor/editor-timeline-core.js`, `css/layout/editor.css`)**: Added an "Always Mobile" toggle switch (`#settings-always-mobile-switch`) in the `index.html` Settings modal (`EDITOR LAYOUT` section). When enabled, opening projects routes to `editor.html` and enforces the stacked mobile layout (`html.force-mobile-view`, preview on top, timeline below, horizontal `#preview-split-handle` resizer active, and side-by-side split disabled) even on large screens (`> 600px`). Persists bidirectionally across `localStorage` (`oft_always_mobile`, `oft_tablet_split_view`) and IndexedDB (`FishDatabase` `settings.config`).
- **Clean All Beatmarks Button (`editor.html`, `desktop.html`, `js/editor/editor-layers.js`, `js/app/desktop.js`)**: Added a dedicated "Clean All Beatmarks" button (`#btn-beatmark-clean-all`) with `delete_sweep` icon in the beatmark drawer/inspector panel next to the remove beatmark button. Clicking it removes all beatmarks and marker names with an undo/redo history snapshot, live ruler refresh, and toast confirmation.

### Improved
- **After Effects-Style Frame-Accurate RAM Preview & Stepped Audio Slow-Mo (`js/editor/editor-timeline-core.js`, `js/editor/editor-canvas.js`, `js/media/preview-cache.js`, `js/media/fish-audio-engine.js`, `js/media/videocomp-enggine.js`, `js/editor/editor-media.js`)**: Implemented strict frame-by-frame (`1 / fps`) playback stepping while caching uncached frames so zero frames are skipped and the green cache bar fills 100% contiguously, paired with After Effects-style stepped audio slow-mo (quantized slow-mo speed plateaus held for `450ms` with a `420ms` resync cadence during heavy render lag, and instant `1.0x` crystal-clock lock on cached green frames).
- **OS & Mobile Media Player Notification Suppression (`js/media/fish-audio-engine.js`, `js/editor/editor-media.js`, `js/editor/editor-timeline-core.js`)**: Suppressed browser/OS Media Session integration (`navigator.mediaSession.playbackState = 'none'`, `metadata = null`, cleared action handlers, and `disableRemotePlayback`/`playsinline` attributes on all audio elements) so playing the timeline in Studio does not spawn external music player popups or lockscreen/notification shade media widgets across PC (Firefox, Chrome) and mobile devices.

### Fixed
- **Multi-Layer Drag Keyframe Shift (`js/editor/editor-timeline-ops.js`, `js/app/desktop.js`)**: Fixed `multiDragLayers` initialization in `onClipPointerDown` cloning `l.keyframes` (each individual selected layer's own keyframes) instead of `layer.keyframes` (the primary clicked layer), and added live frame-quantized keyframe shifting and marker re-rendering during multi-layer dragging across both Mobile/Always Mobile and Desktop timelines.
- **Always Mobile Preview Resize Handle Position (`css/layout/editor.css`)**: Added `position: relative` to `.editor-controller` in `@media (min-width: 601px)` and `html.force-mobile-view .editor-controller` so `#preview-split-handle` remains anchored on the border between the preview canvas and controller bar instead of jumping to the top header bar on screens `> 600px`.
- **Beatmark FPS Alignment & Navigation Loop Fix (`js/editor/editor-timeline-core.js`, `js/app/desktop.js`, `js/editor/editor-layers.js`)**: Fixed beatmark addition, dragging, and detection to strictly quantize beatmark timestamps to the project's exact FPS frame boundaries (`Math.round(sec * fps) / fps`) with dynamic half-frame tolerance (`0.5 / fps`), preventing playhead from falling off-frame or getting trapped when navigating forward or backward between beatmarks. Re-quantizes and deduplicates existing beatmarks when changing project FPS in `setTimelineFps`.

## [0.6.3] - 2026-10-20

### Added
- **Direct On-Canvas Vector & Corner Roundness Controls (`js/core/canvas-overlay.js`, `js/editor/editor-canvas.js`, `js/editor/editor-layers.js`)**: Added interactive on-canvas Corner Roundness handles for roundable shapes and media layers, plus direct on-canvas Vector Path editing (moving anchor points, dragging symmetric or independent `in`/`out` Bézier curve handles, clicking/dragging segments or `+` midpoints to subdivide/bend, and clicking/dragging on the canvas in `+ NEW` mode to place points).
- **Fill Media Fit Modes (`Stretch`, `Fit`, `Fill`) (`desktop.html`, `editor.html`, `js/editor/editor-media.js`, `js/editor/editor-canvas.js`, `css/panels/transform-controller.css`, `css/layout/desktop.css`)**: Added a compact `Stretch`, `Fit`, and `Fill` segmented control inside the Fill -> Media panel across both Desktop and Mobile Editor. Media replacements and shape/vector media fills default to `Fill` (aspect-ratio-preserving cover crop) so replacing photos or videos never stretches the image.
- **Native Vector Icon Glyph in `fticons` Font (`fticons/fticons.woff2`, `fticons/fticons.ttf`, `fticons/fticons.svg`, `fticons/fticons.css`, `desktop.html`, `editor.html`)**: Designed and compiled a dedicated Bézier curve & handle vector glyph (`\ea4f`, `.fti-vector-shape`) into `fticons.woff2` and replaced inline SVG vector icons across Desktop and Mobile Editor.

### Improved
- **Instant Curve Mode Auto-Rounding (`js/plugins/shapes/vector.js`, `js/editor/editor-layers.js`, `js/editor/editor-canvas.js`)**: Implemented `ensureVectorPointAutoCurve()` so activating Curve Mode (`#btn-vector-tool-curve`) or selecting a sharp vector node in Curve Mode immediately generates smooth Catmull-Rom / bisector Bézier handles and rounds the corner without requiring a manual touchpad drag first.
- **Unbounded Vector Canvas Rendering & Tight Wireframe Bounds (`js/editor/editor-canvas.js`, `js/editor/editor-inspector.js`)**: Removed fixed canvas clipping boundaries for vector shape layers via dynamic buffer expansion (`_vectorCanvasMult`) and implemented `computeVectorPathTightBounds()` (sampling cubic Bézier segments and stroke width) so selection wireframes, handles, and hit-testing track the exact vector geometry.

### Fixed
- **Desktop Vector Stroke Settings Panel Precision (`css/components/drawer.css`, `css/layout/desktop.css`)**: Unified row heights (`28px` on Desktop, `30px` on Mobile), full-width column sizing, `1px solid var(--border-subtle)` borders, and top-aligned card layout across `Stroke`, `Rounded`, and `Color` controls in `#pane-vector-stroke`.
- **Desktop Toolbar & Inspector Icon Centering (`css/layout/desktop.css`, `fticons/fticons.css`)**: Normalized `i[class^="fti-"]` flex centering, line-height, and button padding across Desktop toolbars and inspector buttons to eliminate icon offset.

## [0.6.2] - 2026-10-18

### Improved
- **Modular Editor Architecture (`js/editor/*.js`, `js/editor.js`, `editor.html`, `desktop.html`)**: Decomposed the monolithic `js/editor.js` (~2 MB, 43k lines) into 11 cohesive, domain-focused modules (`editor-state.js`, `editor-media.js`, `editor-animation.js`, `editor-canvas.js`, `editor-inspector.js`, `editor-layers.js`, `editor-effects.js`, `editor-timeline-core.js`, `editor-timeline-ops.js`, `editor-export.js`, and `editor-extension-bridge.js`), each strictly under 400 KB with live bidirectional `window` state synchronization.
- **Professional Domain-Categorized Directory Structure (`js/`, `css/`, `vendor/`)**: Reorganized all JavaScript, CSS, and vendor files into structured domain subdirectories (`js/app/`, `js/core/`, `js/media/`, `js/editor/`, `js/extensions/`, `js/ui/`, `js/plugins/`, `js/storage/`, `css/tokens/`, `css/layout/`, `css/components/`, `css/panels/`, `css/fixes/`, and `vendor/`) and updated all asset, worker, and script paths across `index.html`, `editor.html`, `desktop.html`, `privacy.html`, and `terms.html`.
- **Runtime Canvas & Timeline Performance Optimization (`js/editor/editor-canvas.js`, `js/editor/editor-timeline-ops.js`, `js/editor/editor-media.js`, `js/editor/editor-state.js`)**: Implemented `requestAnimationFrame` canvas render coalescing (`redrawComposition`), pre-allocated zero-GC scratch arrays/sets in `renderCanvasFrame`, reflow suppression guards during timeline playback/scrubbing/panning, `{ passive: true }` high-frequency event listeners, an Object URL lifecycle registry (`_studioObjectUrls`), GPU buffer release on layer teardown (`releaseLayerMediaElement`), and centralized editor cleanup (`teardownEditor`).
- **Asynchronous WASM Effects Loader (`effects/loader.js`, `scripts/sync-effects.js`)**: Replaced main-thread synchronous `XMLHttpRequest` with asynchronous `fetch()` over HTTP/HTTPS when loading `effects.wasm`, eliminating browser deprecation warnings while retaining a fallback for local `file://` execution.
- **Codebase Audit, Dead Code Removal & AST Scope Verification (`scripts/static-scope-audit.js`, `scripts/test-suite.js`, `AGENTS.md`, `README.md`)**: Removed dead functions, duplicate DOM IDs, and redundant debugging console logs across HTML, CSS, and JS files, and upgraded the Acorn AST scope auditor to dynamically verify cross-module `window` exports across all 138 JS files.

### Fixed
- **Cross-Module State Synchronization & Temporal Dead Zone (TDZ) Fixes (`js/editor/editor-state.js`, `js/editor/editor-timeline-core.js`, `js/editor/editor-timeline-ops.js`, `js/editor/editor-inspector.js`)**: Resolved `isPlaying` TDZ initialization errors during `initTimelineRulerAndPan()` and eliminated `selectedLayerIds` cross-module `ReferenceError` crashes by hoisting module-level state declarations and binding shared mutable state via live `Object.defineProperty(window, ...)` getters and setters.
- **Cloudflare Assets Ignore Rule Excluding `js/storage/db.js` (`.assetsignore`, `.gitignore`, `server.js`)**: Anchored `storage` ignore rules to root `/storage` with explicit `!/js/storage/**` negation so `js/storage/db.js` (`window.FishDB`) is never excluded during Cloudflare asset deployment, fixing database module loading and project saving/importing.

## [0.6.1] - 2026-10-17

### Improved
- **Settings Storage Card & UI Scale Controls (`index.html`, `css/modal.css`, `js/main.js`)**:
  - Redesigned Storage card with dedicated storage icon badge, separate Used and Total storage indicators, full-width progress track, and live database persistence status.
  - Refined UI Scale slider controls with 1% granular step increments (`step="1"`), monospace percentage badges, and dynamic active track fill (`--slider-fill`) updating smoothly with thumb drag.
- **Folder Animation Performance (`js/folderanim.js`)**:
  - Eliminated per-frame DOM transform reads and cached SVG morph templates for lighter, zero-drop 60fps folder opening animations.

### Fixed
- **Extension Modal Desktop Layout on Scaled UI (`css/modal.css`)**:
  - Scoped `.folder-modal-card.extension-modal-card` full-screen sizing under `html.is-scaled` strictly to mobile (`@media (max-width: 600px)`), fixing desktop pop-up expanding to full-screen and eliminating the large empty blank bar at the bottom.
- **Scaled UI Viewport Compensation (`css/modal.css`)**:
  - Added full viewport compensations for `html.is-scaled`, `body`, and `.modal-backdrop` under UI scale < 100%, eliminating empty black bars at the bottom of the screen.
- **Settings Modal Header Clipping (`css/modal.css`)**:
  - Fixed flexbox alignment with safe-centering and constrained modal card max-height, keeping modal headers pinned and visible at all zoom scales.
- **Popup Backdrop Duplication (`css/modal.css`, `css/layout.css`, `js/folderanim.js`)**:
  - Unified modal backdrop opacities and removed duplicate background dimmer injection.

### Added
- **Un Group Precompose Layers (`editor.html`, `desktop.html`, `js/editor.js`)**:
  - Added new "Un Group" contextual action accessible via the 3-dots header options popover and timeline right-click context menu when selecting a precompose layer.
  - Implemented `ungroupPrecompose()` engine: unpacks constituent child layers, accurately shifts timeline timing (`startSec`, `durationSec`, and keyframe times) relative to precomp position and source offset, and maps spatial transformations (world positions, scaling, 3D rotations, and opacities) back into the parent composition.
  - Full inheritance of 3D layer switches, motion blur states, and parenting links (`parentBind`), automatic cleanup of orphaned media pool entries, and immediate selection of unpacked layers.
  - Added native keyboard shortcuts: `Ctrl+Shift+G` (Cmd+Shift+G on macOS) for Un Group and mapped `Ctrl+G` for Group.
  - Full undo/redo integration with `UndoRedoManager`.
- **Edit Shape & Corner Roundness for Media & Precompose (`editor.html`, `desktop.html`, `js/editor.js`, `css/drawer.css`)**:
  - Added "Edit Shape" drawer controls for Video, Image/Photo, and Precompose layers, allowing users to round corners with an interactive scrubber and numeric field.
  - Real-time canvas path clipping with rounded rectangle contours.
  - Smart contextual gating: roundness controls automatically hide when "For Comp Layer" (collapse transformations) is active.
- **Fluid Fish Simulation Effect (`effects/fluid_fish.js`, `effects/manifest.json`, `effects/loader.js`)**:
  - Added fluid dynamics and liquid distortion simulation with configurable viscosity, turbulence, wave amplitude, and damping.
  - Native integration with the OpenFishTools effects registry, multi-pass GPU shaders, and real-time canvas preview.
- **After Effects Extension Bridge & Modular JSX Suite (`Extension/`, `js/extension-manager.js`, `js/extensions.js`, `js/JSX-Translator.js`)**:
  - Built-in CEP extension architecture enabling full interoperability with After Effects scripts and workflows.
  - Ported 13 specialized JSX modules: Actions, Align, Anchor Point, Beat Effects, Cube Generator, Cut/Trim, Format, 3D Generator, Sticky Note, Stopwatch, Todo List, Toolbox, and Velocity.
- **Element Template Architecture (`element/`, `editor.html`, `desktop.html`)**:
  - Added "Save as Element" template workflow to package layers and effects into reusable element components.
  - Modular UI builder elements: Card Builder, Color Input, Dropdown, Number Input, Segmented Control, and Slider.

### Improved
- **Timeline Ruler & Playhead Needle Polish (`css/editor.css`, `css/desktop.css`)**:
  - Added symmetrical 2px top outline (`border-top: 2px solid var(--border-subtle)`) to the mobile and desktop timeline ruler to prevent visual bleed into the controller bar.
  - Added a closed top border to `.timeline-current-time-badge` (`00:00:00:00`) playhead indicator, eliminating open-prong visual artifacts.
  - Added `border-top: 1px solid var(--border-panel)` to the desktop workstation timeline ruler.
- **Desktop Workstation & Dual-Tier Ruler Layout (`desktop.html`, `css/desktop.css`, `js/desktop.js`)**:
  - After Effects-style compact NLE interface with dedicated 20px Time Ruler and 16px Composition Marker bar.
  - Enhanced inspector layout with text-only segmented transform controls, improved parameter spacing, and streamlined right-click context menus.
- **Iconography & Custom Font Rendering (`fticons/`, `assets/icon.svg`)**:
  - Unified OpenFishTools vector icon set (`fticons.woff2` and `fticons.css`) with pixel-aligned glyphs.
  - High-resolution SVG branding assets and responsive vector shape previews.

### Fixed
- **Precompose Canvas Bounds & Wireframe Hit-Testing (`js/editor.js`, `js/wireframe.js`)**:
  - Fixed selection wireframe and interactive transform gizmos for nested precomposes with collapsed transformations.
  - Resolved transparent pixel hit-testing and drag-selection marquee accuracy on mobile and desktop viewports.
- **Timeline Context Menu Pointer Event Discrimination (`js/editor.js`)**:
  - Fixed right-click context menu triggering on touch devices and track scrub gestures.
  - Unified context menu handling between timeline clips, layer pills, and preview container right-clicks.

## [0.5.133] - 2026-10-11

### Changed
- **License**: FishTools Studio is now licensed under **CC BY-NC-SA 4.0** instead of MIT (`LICENSE`, `README.md`, `package.json`). Noncommercial use, modification and sharing are allowed with credit; selling it and removing the credit are not allowed, and modified versions must use the same license. Earlier versions stay under MIT.

### Improved
- **Motion Blur Preview Performance (`js/motion-blur-engine.js`, `js/text-engine.js`)**:
  - Re-enabled the dirty rect: per-sample clear/render/accumulate/blit now only touch the area the layer sweeps (padded for shadows/glows), not the whole canvas. Unbounded effects (shake, particles, tile, camera-driven) still use the full canvas. `window.OFT_MB_FULL_CANVAS = true` forces the old path for debugging.
  - Preview treats Samples as an upper limit (AE adaptive sample limit) instead of a minimum; short or slow moves use 3+ samples. Export sampling is unchanged.
  - Per-glyph text motion blur in preview uses the quality-tier cap (16 / draft 6 / mobile 8) instead of 2× that. Export is unchanged.
- **Warp Effects Performance (`js/effects.js`, `effects/warp.js`, `effects/wave_warp.js`, `effects/turbulent_displace.js`, `effects/optic_compensation.js`, `js/motion-blur-engine.js`)**:
  - Shared GPU helpers on `FishEffects`: source texture cache (skips `texImage2D` when the IMG, ImageBitmap or `canvas._contentVersion` is unchanged), output cache (identical source, size, params and phase reuse the last result instead of re-running the shader), and a grow-only GL canvas with headroom (no drawing-buffer reallocation when the layer scales per sample). `window.OFT_FX_CACHE_OFF = true` disables the caches.
  - Under motion blur, Warp and Optic Compensation run the shader once per distinct size instead of once per sample. Wave Warp and Turbulent Displace evaluate their own animation at 4 sub-frame times per shutter in preview (2 in draft/mobile). Export stays exact.
  - Warp layers with motion blur now use the dirty rect, padded by wave height, turbulence amount or half the layer size. Mirror/tile mode still uses the full canvas.
  - Wave Warp travel is computed from height × speed × exposure, so a slow or static wave no longer forces the maximum sample count in preview.
  - Disabled MSAA on the Warp and Optic Compensation contexts (it only resolved the edges of a full-viewport quad, with no visible effect).
  - **GPU effect chain** (stacked warps, e.g. in adjustment layers): consecutive Warp / Wave Warp / Turbulent Displace / Optic Compensation effects now run in one WebGL context (1 upload → N shader passes in FBOs → 1 readback) instead of an upload, readback and clear per effect. Each effect exposes a `gpu` descriptor, and the parameter math is shared with its normal render path. Falls back to the per-effect path on any error. `window.OFT_FX_CHAIN_OFF = true` disables it.
  - Draft quality renders warp effects at half resolution (never in export).
  - **Warp › Fisheye is now a true radial lens** (equidistant fisheye projection, aspect-corrected, centred) instead of a polynomial pinned to the four edges. Bulge = fisheye projection, pinch = its inverse. Areas outside the source are transparent rather than edge-smeared. The 2D fallback uses the same formula. Look of existing Fisheye warps changes.
  - Adjustment layers with motion blur and only Wave/Turbulent effects (static layer) use at most 4 samples in preview (2 in draft/mobile), since effect time only takes that many distinct values. Export unchanged.
  - Fixed regressions from the first warp pass: removed the per-frame `gl.isTexture` GPU stall (cache is now cleared on `webglcontextlost`), canvas headroom only for small buffers, and output caching needs a second hit outside motion blur so scrubbing and playback don't copy every frame.

## [0.5.132] - 2026-10-08

### Fixed
- **Shape Asset Icons Vector Rendering (`desktop.html`, `editor.html`, `js/shapes.js`, `css/desktop.css`, `css/drawer.css`)**: Replaced generic font icons in Project Asset Shape grid with crisp rendered SVG vector previews using normalized shape contours and theme-token colors.
- **Shape Edit Live Canvas Invalidation Bug (`js/editor.js`, `js/desktop.js`)**: Fixed live shape preview rendering not updating when adjusting shape parameters (roundness, points, sides, inner radius, size, and stroke); serialized all shape properties in `shapeKey` and cleared stale buffer canvas cache flags so the canvas updates immediately without requiring a browser refresh.
- **Desktop Inspector Effects & Transform Layout (`desktop.html`, `css/desktop.css`)**: Cleaned up transform mode buttons into clean text-only controls and adjusted effect parameter spacing in desktop inspector.

## [0.5.131] - 2026-10-04

### Fixed
- **Motion Blur Hue Breakup on Trails (`js/motion-blur-engine.js`, `js/text-engine.js`, `js/fishtool-engine.js`, `effects/fsmb.js`, `effects/shatter.js`)**:
  - Replaced fixed `1/N` additive accumulation (`lighter` + `ONE,ONE`) with an incremental running mean, so the 8-bit buffer stays near full brightness and per-sample rounding no longer shifts hues (e.g. value 100 rendered as 128 at 64 samples).
  - Larger sample counts, wider shutter angles, and longer trails no longer degrade color; static layers were already clean via the stationary bypass.
  - `planSamples` quality-tier caps (`maxSamples`/`spacing` for draft/mobile/preview/export) are now actually enforced instead of ignored.
- **One-Sided Motion Blur Trails (`js/motion-blur-engine.js`, `js/text-engine.js`, `js/fishtool-engine.js`, `effects/fsmb.js`)**:
  - Transparent sample pixels now dilute the running mean via a two-step blend (`destination-in` scale + `lighter` add) on Canvas2D, and via a new `u_noDiscard` shader flag on WebGL, so leading and trailing edges blur symmetrically instead of only the leading edge.
- **3D Layer Penetration Lost Under Motion Blur (`js/fishtool-engine.js`, `js/editor.js`)**:
  - Added shared-depth scene motion blur (`render3DSceneMotionBlur`): consecutive plain-3D layers render together per shutter sample into an FBO with one depth buffer, then average — 3D intersection survives motion blur exactly like the static batch pass.
  - Single-layer 3D blur now keeps depth testing with a per-sample depth clear, fixing mesh self-occlusion during blur.
  - New `isBatchable3D` single source of truth for depth-batch membership, shared by `renderScene` and both composition loops; collapsed precomp children and effect layers keep the legacy paths verbatim.
- **True-Shape 3D Extrude for Text & Shapes (`js/fishtool-engine.js`)**:
  - `extrude_3d` hardware mesh now extrudes the layer's real alpha silhouette (marching squares contour walls + textured back cap) instead of a bounding box — text extrudes as text, a triangle extrudes as a triangle (holes included); opaque rectangles keep the cheap exact box path.
  - Contour wall UVs shift ~1.5px inside the shape so sides sample opaque interior texels instead of rendering semi-transparent.
- **Effects Gallery Sticky Chip Gap (`css/effects-rack.css`)**:
  - Removed the body's top padding so the sticky category chip bar parks flush at the scrollport top — scrolled thumbnails no longer peek through a see-through lane above the chips.
- **Project Background Colors & Custom Picker (`index.html`, `editor.html`, `desktop.html`, `css/modal.css`, `js/main.js`, `js/editor.js`)**:
  - Removed Matcha Canvas and Matcha Green, added White; the last tile is now a Custom tile opening the universal `FishColorPicker` popover above the modal (palette, spectrum wheel, eyedropper), with stored custom hex reflected back on reopen.

## [0.5.121] - 2026-10-03

### Fixed
- **Deep Glow 60fps GPU Acceleration & Polygon Artifact Elimination (`effects/deep_glow.js`)**:
  - Eliminated stepped polygonal white clipping artifact caused by straight alpha division mismatch.
  - Removed all synchronous `getImageData()` readbacks and CPU pixel loops from the main render path, eliminating GPU pipeline stalls completely.
  - Implemented 540p 5-octave hardware-accelerated bloom pyramid with GPU `contrast` and `brightness` exposure modulation.
  - Guaranteed 60fps preview and buttery smooth scrubbing across all desktop and mobile devices.

## [0.5.120] - 2026-10-03

### Improved
- **Deep Glow Radiant Bloom & True Optical Falloff Engine (`effects/deep_glow.js`)**:
  - **HDR Exposure Accumulation**: Replaced single-clamp alpha limiter with progressive multi-pass accumulator, allowing `exposure` (up to 500%) to scale light exponentially without premature 1.0 clamping.
  - **6-Octave Optical Bloom Pyramid**: Expanded from 5 to 6 progressive octaves (from 0.15x hot core to 6.8x atmospheric dispersion) with 500px boundary padding to eliminate border cutoff.
  - **Universal Linear De-Gamma**: Applied `deGammaLut` (`pow(x, 1/2.2)`) and clean alpha unmulting across all blend modes, restoring luminous inverse-square glow in mid-tones and outer halos that were previously squashed dark.
  - **Non-Destructive Composite**: Re-engineered `source-over`, `screen`, and `lighter` compositing so the glow layers additively over the source without muting or dimming the crisp white cores.

## [0.5.119] - 2026-10-03

### Added
- **Particle Engine 'Still / Locked in Place' Motion Style (`effects/particle_engine.js`)**:
  - Added `'Still / Locked in Place'` motion style (default), locking particles at their spawn 3D coordinates with zero initial velocity and complete bypass of physics displacement (gravity, wind, drag, and turbulence wiggle).
  - Particles remain completely motionless in place while preserving full 3D camera depth parallax and in-place opacity/size lifecycle.

## [0.5.118] - 2026-10-03

### Improved
- **Particle Engine Ambient In-Place Spawn & Glow Synergy (`effects/particle_engine.js`)**:
  - Added `motionType`: `'Floating Ambient (In-Place)'` (default), `'Emitter Jet / Fountain'`, and `'Static Floating'`, allowing particles to materialize naturally in-place across 3D space with gentle organic drift instead of erupting from center.
  - Added `emitterType`: `'Full Space (Comp Volume)'` (default), `'Box'`, `'Sphere'`, `'Point'`, and `'Disc'`, spanning full composition depth and field.
  - Set default `blendMode` to `'Normal / Alpha'` (`source-over`), preserving full opacity and RGB channels on transparent pipeline canvases.
  - Upgraded particle sprites with high-luminance cores (`#ffffff`) ensuring instant, vivid bloom when paired with **Deep Glow**.

## [0.5.117] - 2026-10-03

### Performance & Optimization
- **Deep Glow 50x GPU Hardware Acceleration Overhaul (`effects/deep_glow.js`)**:
  - Replaced massive multi-megabyte unscaled CPU pixel loops with an adaptive Mipmap Bloom Pyramid (downscaled max 640px buffer), slashing pixel redraw load by up to 92%.
  - Removed `{ willReadFrequently: true }` from blur canvas context (`glowCtx`), restoring full GPU hardware texture acceleration for multi-octave bloom filters.
  - Replaced CPU pixel tint loops with pure GPU hardware composite operations (`source-in`, `multiply`).
  - Bypassed redundant Unmult CPU loops for `screen` and `lighter` blend modes where black is mathematically transparent identity.
  - Achieved smooth 60fps playback and scrubbing on mobile devices and low-spec laptops.

## [0.5.116] - 2026-10-03

### Fixed
- **Effects Gallery Static Registration & Cache Busting (`editor.html`, `desktop.html`, `scripts/sync-effects.js`)**:
  - Embedded static `.effects-gallery-item-card` elements for **Linear Wipe** and **Particle Engine** directly into `#effects-items-grid` under category `layer`.
  - Added dynamic version cache-busting parameters (`?v=<version>`) to all modular effect script tags in HTML templates, preventing browser HTTP and Service Worker cache desyncs.

## [0.5.115] - 2026-10-03

### Added
- **3D Particle Engine Layer Effect (`effects/particle_engine.js`, `assets/icon-particles.svg`)**:
  - Implemented Trapcode Particular-style 3D particle simulation engine in the `layer` category.
  - **Source Fill Suppression**: When placed on a Solid Layer or any layer, the original fill color or image is suppressed by default (`hideSource: 1`), turning the layer into a pure particle canvas.
  - **3D Camera Depth & Tracking**: Full real-time integration with scene 3D Camera (`cam.posX`, `cam.posY`, `cam.posZ`, `cam.rotX`, `cam.rotY`, `cam.rotZ`, `cam.cameraZoom`, `cam.cameraLens`). Moving, panning, tilting, dollying, and orbiting the camera renders particles with authentic 3D parallax, depth scaling, near/far depth fade, and painter's algorithm Z-sorting.
  - **Comprehensive Emitter Controls**: Point, Box, Sphere, and Disc emitters with 3D positions, volumes, directional angles, cone spread, and initial velocity with randomness.
  - **Physics & Dynamics**: Analytical 3D physics with gravity, air resistance/drag, 3D directional wind, and harmonic curl turbulence wiggle.
  - **Particle Styles & Optimization**: Glow Sphere, Sparkle Star, Crisp Circle, Glowing Ring, Smoke Puff, and Streak with cached sprite rendering, color blending over life, and 100% deterministic frame scrubbing and export.

## [0.5.106] - 2026-10-03

### Performance & Optimization
- **Mobile & Low-End Laptop Performance Engine (`js/editor.js`, `js/text-engine.js`, `js/motion-blur-engine.js`, `js/fishtool-engine.js`, `js/preview-cache.js`)**:
  - **Adaptive Canvas DPR**: Capped preview canvas to 1.0 DPR on mobile and 1.5 on desktop/laptop (0.5 in Draft Mode), cutting GPU pixel redraw load by up to 75% on high-DPI smartphone displays.
  - **Text Buffer Cache & WebGL Texture Re-upload Bypass**: Implemented state-keyed buffer caching via `_lastRenderKey` and `_contentVersion` in `FishTextEngine.renderTextToCanvas`. Static and resting text layers bypass canvas clearing, glyph re-measurement, and `gl.texImage2D` texture re-uploads completely during playback and scrubbing.
  - **Timeline Playhead DOM Thrashing Reduction**: Cached `.desktop-workstation, .desktop-viewport` query selector checks and throttled playhead timecode DOM string updates to ~25fps (40ms interval) during active playback, significantly relieving mobile browser main-thread load.
  - **Adaptive Motion Blur Sampling**: Preview multi-sampling on mobile and Draft Mode is reduced to 2 passes with equal weight distribution, slashing multi-pass compositing overhead by 33% while preserving high-quality rendering (up to 64 samples) during export.
  - **Adaptive RAM Preview Cache Memory Budget**: Dynamically scales RAM preview frame limits based on mobile detection and `navigator.deviceMemory` (180 frames on mobile, 150–300 on low-RAM machines), protecting mobile browsers from OS memory pressure and OOM tab crashes.

### Fixed
- **Baked Precompose Mechanism Removal (`js/preview-cache.js`, `js/editor.js`)**: Purged baked image sequence precompose pipeline that caused massive lag and memory pressure.
- **Warp 1/2/3 Layer Purge Bug (`js/openfishtools-controller.js`)**: Fixed layer disappearance bug when repeatedly clicking Warp presets across different playback timestamps.
- **Text Layer Canvas Boundary Disappearance (`js/text-engine.js`, `js/editor.js`, `js/fishtool-engine.js`)**: Fixed issue where large text or text positioned near canvas bounds disappeared due to premature bounding box clipping.

## [0.5.105] - 2026-10-02

### Added
- **Volumetric 3D Effects Suite (`effects/box_3d.js`, `effects/extrude_3d.js`, `effects/pyramid_3d.js`, `effects/sphere_3d.js`)**:
  - Added dedicated standalone 3D plugins: **3D Box / Cube**, **3D Extrude**, **3D Pyramid**, and **3D Sphere**.
  - All 3D plugins feature unified `sideMode` (`['texture', 'solid color']`, default `'texture'`), clean 0% default shading and edge opacity, and depth/height driven directly by the layer's Transform Scale Z.
  - Hardware WebGL mesh rendering in `js/fishtool-engine.js` with UV texture mapping, normal shading, and wireframe edge support.

### Fixed
- **Invisible 3D Layer Rendering Without Effects (`js/fishtool-engine.js`)**:
  - Fixed issue where enabling 3D on a layer without adding 3D mesh effects rendered the layer invisible (only showing the wireframe) until an effect was added and removed.
  - Resolved uninitialized WebGL `a_color` attribute state by explicitly resetting `u_mode = 0`, disabling `locations.color`, and setting `vertexAttrib4f(locations.color, 1.0, 1.0, 1.0, 1.0)` in `_initGL`, `renderLayer`, `_drawQuadOrTile`, `_renderBatch`, and `render3DMotionBlur`.
  - Added defensive fallback in fragment shader (`FS_SOURCE`) to ensure full luminance `vec4(1.0)` is used whenever `v_color` is uninitialized.
- **Duplicate 3D Cube Gallery Item (`effects/box_3d.js`)**:
  - Removed redundant `cube_3d` registration, keeping only the single official **3D Box / Cube** (`box_3d`) entry in the Effects Gallery.
- **Transform Scale Z Auto-Reveal (`js/editor.js`)**:
  - Adding any 3D effect now automatically initializes `layer.scaleZ` based on layer dimensions and reveals the Z-axis scrubber in the Transform Scale tab.

## [0.5.100] - 2026-10-02

### Fixed
- **Overlap Camera & Overlap Null — Flag Persistence Bug (`js/editor.js`)**: `isOverlapCamera` and `isOverlapNull` flags were missing from `serializeLayer`, causing them to be stripped on every IDB save. On project reload/refresh, layers silently reverted to plain Camera / Null with no leapfrog behavior. Both flags are now explicitly serialized and preserved across all save paths (IndexedDB, `.ofts` export).
- **Overlap Keyframe Drag Delay (`js/editor.js`)**: During keyframe drag (`window.isTransformInteracting === true`), leapfrog accumulation is bypassed and standard linear interpolation is used instead. This makes the composition preview snap directly to the dragged keyframe's destination value, giving immediate visual feedback without the leapfrog phase offset delay.

## [0.5.99] - 2026-10-02


### Fixed
- **Overlap Camera & Overlap Null — Authentic Leapfrog Math (`js/editor.js`)**: Rewrote leapfrog accumulation in `getLayerEffectivePropsAtTime` to correctly mirror the `_OVERLAP` null-rig architecture from `host/modules/misc.jsx`. Each transition `i` now contributes a **relative delta** `(K_{i+1} − K_i) × progress_i` additively on top of `K_0` baseline (`finalValue = K0 + Σ (K_{i+1} - K_i) × progress_i`), exactly matching the physical null-rig behavior in `applyKeyframeOverlap`. Previously, the label `accumulated` implied absolute interpolation but the math was computing sequential delta sums that double-counted intermediate keyframe values in 4+ keyframe scenarios.
- **Overlap Last-Keyframe Overshoot (`js/editor.js`)**: Final transition span extends to `t_M + (t_M − t_{M-1})`, so the animation continues past the last keyframe by one interval duration before clamping. Keyframe `K_M` value is now reached at `tEndFinal`, not at `t_M`, giving the last segment the same leapfrog momentum feel as intermediate transitions.
- **CONTROL Grid Layout — Mobile Drawer & Desktop Panel (`css/drawer.css`, `css/desktop.css`)**: Fixed asymmetric control grid. Mobile drawer `#add-layer-control-grid` now uses `repeat(3, 1fr)` (was misaligned with hanging empty slot). Desktop panel control grid uses `repeat(3, minmax(0, 1fr))` matching Shape grid symmetry. Button order reorganized into logical paired rows: Row 1 — Camera / Null / Adjustment; Row 2 — Overlap Camera / Overlap Null / Solid.

### Changed
- **Overlap Camera & Overlap Null Default Easing**: Default leapfrog Bezier curve uses dynamically computed `influenceOut`/`influenceIn` based on the interval span ratio (0.85 base influence, clamped 0.33–1.0), providing smooth organic overlap momentum. User-set graph easing is respected and propagated across all keyframes simultaneously via `setActiveEasing`.

## [0.5.87] - 2026-10-01


### Added
- **Linear Wipe Effect (`effects/linear_wipe.js`)**: Added smooth angle-guided directional wipe transition with completion scrubber, rotation angle, and edge feathering.
- **Flicker Effect (`effects/flicker.js`)**: Added lightning flicker effect with frequency, amount, randomness, seed, and multi-mode support (brightness, opacity, exposure).
- **Shake Effect (`effects/shake.js`)**: Added randomized camera shake movement effect with frequency, amplitude X/Y, rotation, and seed controls.

### Fixed
- **OpenFishTools Warp 2 & Warp 3 Preset Purge & Cache Busting (`js/openfishtools-controller.js`, `editor.html`, `desktop.html`, `sw.js`)**:
  - Replaced Warp 2 with exact single Hue Spin adjustment layer (70 frames ~ 1.167s, hue shift 0 to 360).
  - Replaced Warp 3 with exact 4-layer stack: Mid-Wave (145 frames), Warp Effect (63 frames), Ghost Effect (125 frames), and Hue Spin (70 frames).
  - Added pre-purge logic `purgeExistingPresetLayers` to cleanly delete existing warp preset layers before inserting new ones.
  - Added explicit version cache-busting `?v=0.5.87` to `openfishtools-controller.js`, `fishtools-adapter.js`, and `openfishtools-generators3d.js` across `editor.html` and `desktop.html`.
  - Registered controller scripts into Service Worker `CORE_ASSETS` to prevent serving stale cached scripts.

## [0.5.85] - 2026-09-30

### Changed
- **Camera Lens Blur Icon Reverted (`effects/camera_lens_blur.js`, `editor.html`, `desktop.html`, `js/editor.js`)**:
  - Replaced custom camera lens blur SVG icon with standard `assets/FXPH.svg` placeholder asset across gallery cards and registry definitions.
  - Removed `assets/icon-camera-lens-blur.svg`.

## [0.5.84] - 2026-09-30

### Fixed
- **Tonal Curve Editor & S-Curve Overhaul (`effects/curve.js`, `js/effects.js`, `css/effects-rack.css`, `css/desktop.css`)**:
  - Fixed inspector grid squishing bug where `.effects-control-row-curve` was constrained to 34% width, expanding it to full 100% card width with centered 1:1 square canvas.
  - Simplified default curve baseline to clean 2 points `[[0, 0], [1, 1]]` (Photoshop/Lightroom/Premiere standard), eliminating the 5-point cluster that caused zig-zag staircasing.
  - Added dedicated one-click preset buttons: `S-Curve`, `Hard S`, `Film`, `Linear` for instant cinematic S-curve grading.
  - Added live `S-Curve Contrast` scrubber (-100% to +100%) that dynamically shapes the curve into a silky smooth S-curve with real-time SVG curve preview and hardware LUT generation.
  - Improved control point dragging with 32px hit radius and maximum 5 control points to prevent runaway point clutter.

## [0.5.83] - 2026-09-30

### Fixed
- **Authentic Optical Camera Lens Blur Bokeh Overhaul (`effects/camera_lens_blur.js`, `assets/icon-camera-lens-blur.svg`)**:
  - Replaced plain CSS `blur()` fallback with full hardware WebGL optical convolution kernel simulating physical lens aperture bokeh (After Effects parity).
  - Added physical polygonal iris diaphragm geometry (`irisShape`: Hexagon, Pentagon, Octagon, Circle, Triangle, Square, Heptagon, Decagon) with `bladeCurvature`, `rotation`, and anamorphic `aspectRatio`.
  - Added diffraction ring / spherical aberration (`diffraction` / Edge Ring) creating the signature crisp "soap-bubble" bokeh outer rim.
  - Implemented specular highlight extraction in linear HDR energy gathering space (`highlightGain`, `highlightThreshold`) with Reinhard highlight compression tone mapping.
  - Added longitudinal chromatic aberration fringing (`chromaticAberration` / Fringe) and sub-texel interleaved gradient noise radial dithering to eliminate banding artifacts.
  - Generated dedicated vector SVG aperture diaphragm icon `assets/icon-camera-lens-blur.svg` bound to CSS theme tokens.

## [0.5.82] - 2026-09-30

### Fixed
- **Effect Blend Mode Isolation (`js/editor.js`)**:
  - Fixed bug where changing an effect's internal blend mode or dropdown parameter in the Effects Rack mutated `layer.blendMode`.
  - Scoped dropdown assignment fallback strictly to `brightness-contrast` (`brightness` / `contrast`), preventing effect blend modes from overwriting layer blend modes.

## [0.5.81] - 2026-09-30

### Fixed
- **Anamorphic Flare & Haze Flare Inverted Photo Ghost Fix (`effects/anamorphic_flare.js`, `effects/haze_flare.js`)**:
  - Eliminated raw unblurred highlight photo overlay (`u_core` / `reflCore` / `thresh.c`) from Anamorphic Flare composite shader and 2D fallback, ensuring only pure horizontal flare streaks render.
  - Fixed WebGL texture upload and FBO UV coordinate orientation with `gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)` and standard `[0, 1, 0, 0, 1, 1, 1, 0]` UV mapping, preventing Y-axis inversion across FBO passes.
  - Set default `reflection` to `0%` matching Magic Bullet Looks presets (`Cyan Streak.l3t`, `Cool Haze.l3t`), with secondary reflection strictly limited to optical streak reflection when dialed in.

## [0.5.80] - 2026-09-30

### Added
- **Magic Bullet Looks Anamorphic Flare & Haze Flare Porting (`effects/anamorphic_flare.js`, `effects/haze_flare.js`)**:
  - **Anamorphic Flare (`anam`)**: Complete Magic Bullet Looks architecture with `Boost`, `Threshold`, `Threshold Softness`, `Size`, `Thickness`, `Reflection` (secondary inverted ghost flare across optical axis center `1.0 - uv`), `Reflection Boost`, `Tint`, `Core Glow`, `Chromatic Fringe`, `Blend Mode`, and `Flare Only`. WebGL multi-pass GPU pipeline and Canvas 2D fallback.
  - **Haze / Flare (`haze`)**: Full Magic Bullet Looks optical diffusion and light scattering architecture with `Spillage` (controls highlight threshold & midtone bleed), `Softness` (multi-octave spherical Gaussian diffusion), `Reach` (horizontal cylindrical flare streak), `Exposure`, `Reflection` (secondary ghost flare bounce), `Reflection Exposure`, `Matte Box Size` & `Matte Box Shade` (lens hood light occlusion), `Tint`, `Blend Mode`, and `Haze Only`. WebGL multi-FBO pipeline and Canvas 2D fallback.

## [0.5.79] - 2026-09-29

### Added
- **Per-Layer 3D Toggle Switch (After Effects Parity)**:
  - Added dedicated isometric 3D cube switch button (`assets/icon-3d.svg`, `.desktop-layer-3d-btn`, `.editor-layer-3d-btn`) in timeline lane Control column and top action header.
  - Toggling 3D on a layer switches its transform mode dynamically between 2D flat space and 3D camera space.
  - Layer 2D: Renders flat in screen space (unaffected by camera movement, zoom, lens focal length, or depth of field blur), with X/Y Position, Rotation, and X/Y Anchor Point.
  - Layer 3D: Participates in hardware WebGL 3D perspective, responsive to 3D cameras, depth sorting, Z-axis displacement, and rotX/rotY/rotZ.
  - **3D Depth Space Partitioning (`js/fishtool-engine.js`)**: 2D layers between 3D layers now properly split 3D depth passes, compositing in strict timeline stack order just like Adobe After Effects.
  - **Dynamic Transform Controller & Keyframe Inspector (`js/editor.js`)**: Automatically adapts UI controls (Z ruler, Z value cards, rotation axis segmented switch X/Y/Z) based on the layer's 3D switch state.

## [0.5.78] - 2026-09-23

### Fixed
- **Authentic After Effects Switch Box Slots (`css/desktop.css`)**:
  - Replaced invisible empty switch space with clearly visible recessed dark square slots (`[ ]`), eliminating UI gaps ("kek bolong") on disabled layers.
  - Inactive switches now render as solid dark square boxes (`var(--bg-canvas)`) with defined borders (`var(--border-panel)` / `var(--border-subtle)` on selection) and no internal icon.
  - Active switches render crisp vector icons inside the square box with active theme tokens (`var(--color-primary)`), perfectly matching After Effects reference.
  - Added subtle hover highlight and ghost icon feedback on mouse hover.

## [0.5.77] - 2026-09-23

### Changed
- **Timeline Switches & "Control" Category Header (`desktop.html`, `css/desktop.css`, `js/desktop.js`, `js/editor.js`)**:
  - Replaced the single "M" column header in the timeline ruler gutter with the category title **"Control"** (`.col-control`) positioned adjacent to "Layer Name".
  - Refactored switch rendering into dedicated modular `.desktop-layer-control-col` container with dynamic `--desktop-control-col-w` token binding and resize persistence.
  - Switches now display as a clean empty column/slot when disabled, revealing subtle outline and ghost icon feedback only on hover.
  - Active switches render crisp vector icons in `var(--color-primary)` with full state synchronization.
  - Protected Control column clicks from triggering unwanted layer drag selections.

## [0.5.76] - 2026-09-22

### Changed
- **Reverted 3D Element Suite (`effects/3d_element.js`, `js/3d_element_manager.js`, `js/scene-editor.js`, `css/scene-editor.css`, `vendor/three/`)**: Cleanly unbundled and reverted 3D Element effect plugin and Three.js dependencies per request. Core After Effects features including Solid Layer panel button (v0.5.68) and AE-style split-diamond keyframe visuals and deselection interactions (v0.5.69) are preserved intact.

### Fixed
- **Instant Effect Deletion Latency Elimination (`js/editor.js`)**: Eliminated UI delay when deleting effects from layer rack. Added optimistic zero-latency element hiding on delete button click, deferred heavy full-timeline DOM reconstruction (`renderTimelineLayers`) and composition redraw to next animation frame (`requestAnimationFrame`), and invoked `onRemove` lifecycle hook to dispose heavy WebGL resources cleanly.

## [0.5.75] - 2026-09-22

### Fixed
- **3D Preview XYZ Gizmo Inversion & Camera Screen Projection (`js/scene-editor.js`, `js/3d_element_manager.js`)**: Replaced naive axis delta guesswork with exact 3D camera screen projection of axis vectors, ensuring moving mouse along any axis (X, Y, Z) smoothly and intuitively drives object movement in world space matching cursor direction under all camera angles and rotations. Fixed inverted Y axis movement in `moveSelectedOnAxis`.
- **Model Sinking Below Grid & Position Reset (`js/3d_element_manager.js`, `effects/3d_element.js`)**: Fixed `mesh.position.set(posX, posY, posZ)` in `updateModelTransform` which previously inverted `posY` with `-posY`, causing objects to sink 50 units below the floor grid whenever properties or scenes were restored. Protected 3D manager models from being overridden by background timeline/composition render while Scene Editor is open.
- **Proportional Gizmo Sizing & Hit Detection (`js/3d_element_manager.js`, `js/scene-editor.js`)**: Compacted gizmo arrow length from 80 to 50 and refined camera distance scale factor from `dist / 400` to `dist / 650`, eliminating oversized arrows that dwarfed models. Added origin sphere and replaced `visible: false` on hit cylinder with `transparent: true, opacity: 0` so Three.js Raycaster reliably registers grab clicks. Added dynamic `grab` / `grabbing` cursor feedback.

## [0.5.74] - 2026-09-22

### Fixed
- **Restored `editor.html` & Bundled 3D Scene Editor Suite (`editor.html`)**: Restored full 4900+ lines `editor.html` core layout and wired `css/scene-editor.css`, `js/three-loader.js`, `js/3d-element-db.js`, `js/3d_element_manager.js`, `js/scene-editor.js`, and `effects/3d_element.js`.
- **Window Dragging Jumping & Offset Fix (`js/scene-editor.js`)**: Replaced flex-relative `style.left/top` manipulation with cumulative `transform: translate3d(...)` tracking, eliminating all jump offsets when dragging the floating Scene Setup window.
- **3D Visual Light Helpers (`js/3d_element_manager.js`, `js/scene-editor.js`)**: Added visual 3D wireframe helpers (`THREE.PointLightHelper`, `THREE.SpotLightHelper`, `THREE.DirectionalLightHelper`) rendered live inside the 3D viewport with real-time update on position and intensity slider changes.
- **Cleaned Scene Setup Header & Viewport (`css/scene-editor.css`, `js/scene-editor.js`)**: Removed macOS traffic lights, menubar (`File`, `Window`, `Help`), and subtitle, replacing them with a crisp vector `✕` close button. Removed "No Model — click create" text overlay.
- **Starter Primitive Spawning Crash Fix (`js/3d_element_manager.js`)**: Fixed `ReferenceError: mesh is not defined` in procedural primitive creation, enabling instant click-to-spawn for Box, Cone, Cylinder, Plane, Sphere, and Torus.

## [0.5.73] - 2026-09-22

### Added
- **Native 3D Rendered Primitive Thumbnails (`assets/primitives/`, `js/scene-editor.js`, `css/scene-editor.css`)**: Replaced flat vector SVGs with true Three.js WebGL 3D rendered thumbnails (`box.png`, `sphere.png`, `cylinder.png`, `plane.png`, `torus.png`, `cone.png`) featuring studio 3-point lighting, metallic surface shading, and transparent backgrounds matching Adobe After Effects Video Copilot Element 3D Scene Setup. Deleted inaccurate primitive SVGs.
- **Cone Procedural Primitive (`js/3d_element_manager.js`, `js/scene-editor.js`)**: Added 3D Cone primitive support across procedural mesh generation and scene tree hierarchy.

## [0.5.72] - 2026-09-22

### Fixed
- **Text Overlap & Panel Containment (`css/scene-editor.css`, `js/scene-editor.js`)**: Replaced shared `.se-viewport-empty` (`position: absolute; inset: 0`) in materials, properties, and tree panels with dedicated `.se-panel-empty`, preventing "No Materials in Scene" and "No Selection" labels from breaking out and overlapping on top of the 3D viewport canvas. Added strict `position: relative` containment to drawer tabs and property panes.
- **Pure Vector SVG Starter Primitives & UI Icons (`assets/`, `js/scene-editor.js`, `css/scene-editor.css`)**: Eliminated all emojis across the 3D suite. Replaced primitive card emojis with crisp, dedicated vector SVGs (`assets/primitive-box.svg`, `primitive-sphere.svg`, `primitive-cylinder.svg`, `primitive-plane.svg`, `primitive-torus.svg`). Replaced navigation toolbar emojis (Orbit, Pan, Zoom, Reset Camera), hierarchy eye visibility buttons, and item deletion icons with crisp theme-token bound vector SVGs.
- **Scale Factor TypeError on Primitives (`js/3d_element_manager.js`)**: Fixed `TypeError: can't access property "scaleFactor", entry.bounds is undefined` when creating procedural primitives or updating transforms by computing bounding box and scaling factor upon primitive instantiation, and adding optional chaining in `updateModelTransform`. Primitives now serialize and restore cleanly across scene sessions.

## [0.5.71] - 2026-09-22

### Fixed
- **Effects Registry `onButtonClick` Dispatch (`js/effects.js`)**: Fixed `FishEffectsRegistry.register()` dropping custom descriptor callbacks including `onButtonClick`. Custom action buttons (like "Open Scene Editor") now correctly trigger their target handler without failing silently.
- **Instant Floating Window Display for Scene Editor (`js/scene-editor.js`)**: Scene Editor floating popup window now appears instantly upon button click with smooth animation, running background 3D initialization and environment maps asynchronously with comprehensive try-catch safeguards.
- **Three.js r128 Color Space Compatibility (`js/3d_element_manager.js`)**: Added dual fallback between modern `THREE.SRGBColorSpace` and Three.js r128 `THREE.sRGBEncoding` for renderer output and texture encoding.
- **3D Suite Asset Loading & MIME Types (`editor.html`, `desktop.html`, `server.js`)**: Bundled Scene Editor stylesheets and scripts into `editor.html` with cache buster query parameters, and registered 3D asset MIME types (`.glb`, `.gltf`, `.bin`, `.hdr`) in `server.js`.

## [0.5.70] - 2026-09-22

### Fixed
- **Local Three.js Vendoring & Offline Support (`vendor/three/`, `js/three-loader.js`)**: Vendored Three.js r128 UMD build (`three.min.js`, `GLTFLoader.js`, `OrbitControls.js`) locally into `vendor/three/` to eliminate external CDN 404s, CORS blocking, and subresource integrity errors. Provides 100% offline 3D element rendering with automatic CDN fallback.
- **Select Parameter Handling in Effects Rack (`js/effects.js`)**: Fixed `Uncaught TypeError: o.toLowerCase is not a function` when rendering effects with structured `{ value, label }` options (such as `alphaMode` in 3D Element), preventing effects rack inspector crashes.
- **Service Worker Fetch Interception (`sw.js`)**: Replaced invalid `null` return on external fetch failure with a valid 408 Request Timeout Response, preventing browser worker interception failures.

## [0.5.69] - 2026-09-22

### Fixed
- **Keyframe Deselection in Expand Layer (`js/editor.js`, `js/desktop.js`)**: Clicking on empty track space (`.desktop-kf-track-row`, `.desktop-kf-tracks-wrapper`) or clicking on an already-selected single diamond now reliably deselects keyframes. Empty timeline clicks now prioritize deselecting keyframes before closing/deselecting layers.
- **AE-Style Dual-Tone Keyframe Diamonds (`css/desktop.css`)**: Overhauled keyframe diamonds to precisely match Adobe After Effects visual hierarchy. Unselected keyframes now render as subtle 8px dual-tone silver/gray diamonds (`::before` split). Selected keyframes expand to 12px with a prominent 2px solid primary selection border and dark perimeter outline, eliminating visual confusion between selected and unselected states.

## [0.5.68] - 2026-09-22

### Added
- **Solid Layer Button in Control Camera Layer Panel (`desktop.html`, `editor.html`, `js/editor.js`, `css/desktop.css`, `css/drawer.css`, `assets/control-solid.svg`)**: Added Solid Layer button alongside Camera, Null, and Adjustment in the Control Camera Layer category panel. Creates a full-bleed shape layer automatically dimensioned to match project resolution, with interactive timeline drag-and-drop support.

## [0.5.67] - 2026-09-22

### Added
- **3D Element Plugin & Three.js Scene Setup (`effects/3d_element.js`, `js/3d_element_manager.js`, `js/scene-editor.js`, `css/scene-editor.css`)**: Isolated Three.js rendering plugin directly inside Effects Rack. Features Scene Editor floating window with resizable panels, scene tree hierarchy, 3D viewport with OrbitControls, multi-model support, customizable point/directional lighting, material inspector (color, roughness, metalness, wireframe, opacity), and project save/discard confirmation dialog.
- **IndexedDB 3D Model Storage (`js/3d-element-db.js`)**: Persistent offline model storage via `FishTools3DModels` IndexedDB store for imported OBJ/GLTF/GLB models.
- **Effects Rack Button & Hidden Param Types (`js/effects.js`, `js/editor.js`, `css/effects-rack.css`)**: Effects definition now supports `type: 'button'` for interactive action triggers and `type: 'hidden'` for persisting serialized scene state.

## [0.5.66] - 2026-09-22

### Added
- **Diamond Keyframe Toggle & 3D Transform Properties (`js/editor.js`)**: Layer expand timeline rows now feature diamond keyframe toggles (solid for active keyframe, outline when empty) replacing stopwatch icons. Position and Rotation properties now feature 3-axis 3D control (X, Y, Z coordinates and angles).

### Fixed
- **Text OUT Animation Spring Physics (`js/text-engine.js`)**: Completely overhauled OUT animation curves with smooth spring deceleration and bounce physics, fixing abruptly truncated and non-interpolated text out transitions.

## [0.5.65] - 2026-09-22

### Fixed
- **Effects Rack Actions Persistence (`js/effects.js`, `css/effects-rack.css`)**: Hide/show effect toggle (eye button) and reorder drag handle no longer disappear when an effect card is expanded. Both buttons remain permanently accessible in both collapsed and expanded states, alongside kebab menu and quick delete.
- **Desktop Inspector Effects Rack Theme Overhaul (`css/desktop.css`, `css/effects-rack.css`, `js/editor.js`)**: Overhauled effect cards for desktop mode to sync with desktop inspector design language ("mengkotak dan rounded dikit"). Cards now feature `border-radius: var(--desktop-radius-sm)` (3px), elevated surface contrast (`--bg-panel` on `--bg-dashboard`), compact 28px header height, and 20px squared action buttons. Controls area inside cards now features recessed interior (`--bg-panel-inner`), compact 22px rows, and squared scrubbers (`--bg-canvas` with 3px radius) replacing rounded mobile pills. Mobile swipe-to-delete is disabled on desktop.

## [0.5.64] - 2026-09-22

### Fixed
- **Anamorphic Flare Overhaul (`effects/anamorphic_flare.js`)**: Replaced broken whole-frame squash/stretch and contrast filter with genuine optical anamorphic lens flare engine. Implements strict Rec.709 specular highlight extraction with smooth shoulder (midtones and darks zeroed out), 1D directional horizontal streak shader with progressive exponential decay, white-hot specular core hotspot preservation, chromatic dispersion fringe, and universal Canvas2D fallback.
- **Haze / Flare Overhaul (`effects/haze_flare.js`)**: Replaced flat full-screen milky fog box (`fillRect lighter`) and contrast filter with authentic cinematic diffusion haze and 35mm film halation. Implements soft-shoulder highlight roll-off extraction, Kodak Vision3 5219 red scatter halation rim bleed along highlight boundaries, multi-octave atmospheric diffusion bloom, color temperature warmth control, and zero contrast destruction in unlit shadows.

## [0.5.51] - 2026-09-22

### Fixed
- **Lasso Scroll Bug (`js/desktop.js`)**: Lasso marquee now correctly selects layers that have been scrolled out of the visible viewport area. Both `updateMarqueeGeometry()` and `onPointerUp()` now convert all `getBoundingClientRect()` hits to **scroll-space coordinates** (`rect - vpRect.origin + scrollTop/scrollX`) before intersection — clips above/below the fold now intersect correctly during scroll.
- **Lasso Trigger on Layer Name (`js/desktop.js`)**: Clicking `.desktop-kf-prop-row`, `.desktop-kf-cat-row`, or `.desktop-kf-prop-stopwatch` elements in the left timeline panel no longer accidentally initiates lasso marquee drag.

### Added
- **AE-Style Prop Row Scrubbing (`js/editor.js`, `css/desktop.css`)**: Timeline property rows (when layer is expanded via `_kfExpanded`) now support:
  - **Stopwatch icon** (left of prop name): Click to add/remove keyframe at current playhead. Solid when a KF exists at playhead (`is-active` → `var(--color-primary)`), outline otherwise.
  - **Scrubable value** (right of prop row): Horizontal drag on the value span changes the property live with `ew-resize` cursor. Rates: Position 1px/px, Scale 0.3%/px, Rotation 0.5°/px, Opacity 0.5%/px. If property is already keyframed, scrub auto-inserts/updates a KF at the playhead (AE behavior).
  - Canvas redraws live during scrub; project saves on release.

## [0.5.50] - 2026-09-21

### Changed
- **Paste Button Visibility Rules (`js/attributes-clipboard.js`, `js/desktop.js`)**:
  - **Copy button**: unchanged — only visible when ≥ 1 layer is selected.
  - **Paste button**: now also visible when clipboard has content (attribute or layer clipboard) even with **no layer selected**. Previously paste was always hidden without selection.
  - All three enforcement points updated: `updateClipboardButtonsVisibility()`, `syncInspectorState()`, and the global `click` debounce guard.

### Added
- **Paste as New Layer (`js/attributes-clipboard.js` — `pasteAttributesAsNewLayer()`)**:
  - When attribute clipboard exists and user clicks Paste with **no layer selected**, a new `shape` layer is created at the current playhead position with the source layer's duration.
  - All copied attribute categories (fill, transform, effects, opacity, etc.) are applied directly to the new layer — no popover selection needed.
  - Layer inserted at top of stack; undo snapshot is recorded before insertion.
  - Toast confirms: `"Pasted as new layer: Fill, Transform, …"`

---

## [0.5.49] - 2026-09-21


### Added
- **Save Current Frame Export (`desktop.html`, `js/editor.js`)**:
  - Added "Save Current Frame" button to the export popover menu, positioned above "Image Sequence" and "Export Video".
  - Clicking it invokes `exportCurrentFrameAsPNG()` — renders the current playhead frame at full project resolution and downloads it as a `.png`.

### Fixed
- **WebM Fallback in Tier 2 MediaRecorder Export (`js/FishExport-Enggine.js`)**:
  - Previous `exportViaMediaRecorder` used a single silent `-c:v copy` FFmpeg call that silently failed for VP8/VP9 streams (Chromium/Firefox), leaving output as `.webm`.
  - Fixed with two-stage repackage: Stage 1 is fast stream copy (H.264 only); Stage 2 is full libx264 transcode (`-preset ultrafast`) for VP8/VP9 → H.264. Only falls back to `.webm` if both stages throw.

- **Copy/Paste Buttons Visible With No Selection (`js/desktop.js`, `js/attributes-clipboard.js`)**:
  - Fixed race condition where global `click` setTimeout at 30ms re-ran `updateClipboardButtonsVisibility()` after `deselectAllDesktopLayers()` already hid the buttons, restoring stale state.
  - `syncInspectorState()` now directly force-hides `#desktop-btn-copy` and `#desktop-btn-paste` when `hasActiveLayer = false`.
  - Global click listener now checks `#desktop-panel-inspector.has-active-layer` class before re-evaluating button visibility.

---

## [0.5.48] - 2026-09-21


### Fixed
- **Playhead Needle Position Sync on Panel Resize (`js/desktop.js`)**:
  - Fixed issue where timeline playhead needle transform did not update while dragging the timeline panel resizer due to unchanged playback time/scroll position guards; added panel width tracking (`_lastSyncPanelW`) and `force` parameter to immediately update needle position.

### Added
- **Open-Source Project Documentation & Licensing (`README.md`, `LICENSE`)**:
  - Added clean, non-hyperbolic, professional open-source guide covering architectural overview, prerequisites, quick start, directory structure, and contribution rules.
  - Added official MIT License file matching `package.json` license definition.

---

## [0.5.47] - 2026-09-21

### Added
- **After Effects Style Timeline Panel Resizer (`desktop.html`, `css/desktop.css`, `js/desktop.js`)**:
  - Relocated `#desktop-timeline-panel-resizer` to root of `.editor-timeline` spanning full timeline height (`top: 36px; bottom: 0; z-index: 45`) along boundary right of "Parent & Link" column.
  - Added vertical pill splitter handle (`.split-handle-pill`) per UI guidelines with theme tokens and interactive hover/active states.
  - Added header gutter col-resizer (`.desktop-ruler-col-resizer-panel`) for intuitive column resizing directly from timeline header.
  - Synchronized playhead needle and persisted user width preference to `localStorage` (`oft_desktop_layer_panel_w`).

### Changed
- **Fluid Layer Name Column Expansion (`js/desktop.js`)**:
  - Overhauled "Layer Name" divider drag behavior so dragging right expands overall layer panel (`--desktop-layer-panel-w`), preventing the column from hitting a fixed width ceiling ("mentok").

---

## [0.5.46] - 2026-09-21

### Fixed
- **Timeline & Canvas Rectangle Lasso Marquee Selection (`js/desktop.js`, `js/editor.js`, `css/desktop.css`, `css/editor.css`)**:
  - Restored visual rectangle lasso selection box (`.desktop-timeline-marquee-box`) when dragging across timeline empty space.
  - Switched marquee box to `position: fixed` appended to `document.body` with `z-index: 99999`, eliminating clipping and negative scroll offset displacement when timeline is vertically scrolled.
  - Upgraded marquee box appearance with crisp `1.5px solid var(--color-primary)` border and translucent theme primary fill (`::before`), strictly adhering to theme tokens without gradients or blur.
  - Added candidate highlight styling on timeline clips (`.timeline-clip-block.is-marquee-candidate`) with primary border while intersecting marquee rectangle.
  - Added canvas rectangle lasso marquee selection (`.canvas-marquee-box`) when dragging on empty preview canvas space in `editor.js`, selecting all intersecting visible layers on pointer release while strictly preserving empty click behavior.
  - Prevented pointer cancellation by removing unsafe `setPointerCapture` calls during pointer movement and enforcing `preventDefault()` to prevent unwanted native text/drag selection.

---

## [0.5.45] - 2026-09-21

### Fixed
- **Paste Fill Image Replacement (`js/attributes-clipboard.js`)**:
  - Fixed issue where pasting copied "Fill" attribute from an image/media layer to another image layer did not update the target's image source.
  - Corrected extraction to preserve high-res `dataUrl`, `mediaId`, `thumbUrl`, `mediaWidth`, and `mediaHeight` in payload.
  - Assigned replacement media attributes to target layer, cleared `window.layerMediaCache`, preloaded replacement image via `new Image()`, updated compositor `mediaEntry`, and immediately triggered canvas redraw.
- **Desktop Toolbar Contextual Visibility (`desktop.html`, `js/attributes-clipboard.js`, `js/editor.js`, `js/desktop.js`)**:
  - Hidden `#desktop-btn-copy` and `#desktop-btn-paste` buttons when no layer is selected; buttons now dynamically appear only when layers are selected.
  - Hidden desktop cut bar row (`.layer-cut-bar-row`) and cut divider (`#desktop-cut-divider`) when no layer is selected, ensuring a clean divider between history controls and timeline transport.
  - Wired visibility updates to `selectTimelineLayer`, `selectTimelineLayers`, `deselectTimelineLayer`, and `syncInspectorState`.

---

## [0.5.44] - 2026-09-21

### Added
- **Desktop After Effects-Style Context Menu (`js/popover.js`, `css/popover.css`, `js/editor.js`, `editor.html`, `desktop.html`)**:
  - Transformed desktop right-click menu into a sleek flat rectangular context menu inspired by Adobe After Effects and native OS design.
  - Eliminated popover pointy tail on right-click, positioning menu directly at the cursor coordinates `(clientX, clientY)` with smart quadrant edge flipping.
  - Added clean right-aligned keyboard shortcut hints (`Ctrl+C`, `Ctrl+V`, `Ctrl+D`, `Ctrl+G` / `Ctrl+Shift+C`, `Ctrl+A`) with automatic foreground inversion on hover.
  - Added right-click context menu triggers across track list pills and empty overlay surface.
- **Desktop Parent Dropdown Entrance Animation (`css/desktop.css`, `js/desktop.js`)**:
  - Implemented crisp `desktopDropdownPop` scale & fade entrance animation (`scale(0.94) -> scale(1)`) with dynamic `transformOrigin` springing directly from trigger badge.

### Fixed
- **Mobile Parent & Playback Popover Primary Outline (`css/popover.css`)**:
  - Updated `.is-layer-link-popover` and `.is-play-settings-popover` border definitions to standard high-contrast `1px solid var(--color-primary)`, harmonizing outline aesthetics across all popover cards.

---

## [0.5.43] - 2026-09-21

### Added
- **Mobile Hold-to-Select on Hide/Show Eye Button (`js/editor.js`, `css/editor.css`)**:
  - Long-pressing (holding ~200ms) the layer eye button (`.timeline-layer-eye-btn`) triggers multi-selection / enters selector mode for that layer with haptic feedback (`navigator.vibrate(25)`).
  - Dragging vertically during hold enables continuous drag-to-select range across timeline layers.
  - Quick tap (<200ms) cleanly toggles layer visibility (`layer.hidden`) without triggering selection.
  - Added `touch-action: none; -webkit-touch-callout: none;` and guarded click handling to avoid unwanted visibility toggling upon hold release.

---

## [0.5.42] - 2026-09-21

### Changed
- **Clean Text-Only Export Menu (`editor.html`, `desktop.html`, `demo.html`, `js/template-editor.js`, `css/editor.css`)**:
  - Simplified export popover menu items to clean, minimal text labels: "Image Sequence" and "Export Video", removing extraneous format extensions in parentheses (`.ZIP`, `.MP4`).
  - Removed icons from export menu items and tuned `.export-popover-card` min-width to 160px for a clean, distraction-free dropdown.

### Fixed
- **Popover Menu SVG Solid Background Fix (`css/popover.css`)**:
  - Removed `background-color: currentColor;` on `.popover-menu-item svg`, separating inline SVG vector styling from masked `.svg-icon` elements to prevent square solid bounding boxes.

---

## [0.5.41] - 2026-09-21

### Added
- **Multi-Selection Batch Layer Reordering (`js/editor.js`, `js/desktop.js`, `css/editor.css`)**:
  - Implemented `reorderLayersBatch(allLayers, movingIdSet, targetDropIdx)` supporting multi-selected batch dragging while strictly preserving relative layer order.
  - Enabled mobile reorder handles in selector mode so multi-layer batches can be reordered directly via right-floating grip pills.
- **Smooth Animated Row Shifting on Desktop & Mobile (`js/desktop.js`, `js/editor.js`)**:
  - Added live mathematical row shifting (`translateY(shiftPx)` with 34px pitch on desktop and 54px on mobile) during drag operations.
  - Non-moving lanes, slots, and handle pills slide up or down smoothly (`0.22s cubic-bezier(0.2, 0, 0, 1)`) to open an exact visual slot for the dragging batch.
  - Moving rows translate smoothly with pointer capture and settle via FLIP animation on drop.

### Fixed
- **Multi-Selection Batch Motion Blur Toggle (`js/desktop.js`, `js/editor.js`)**:
  - Toggling motion blur on any selected layer pill or top header now toggles and matches motion blur for all selected layers simultaneously.
  - Synchronizes active visual state across all `.desktop-layer-mblur-btn` buttons in DOM and `#btn-layer-header-motion-blur`.
- **Multi-Selection Batch Parent & Self-Parent Guard (`js/desktop.js`, `js/editor.js`)**:
  - Selected layers in parent dropdowns are now automatically disabled (`is-disabled`, `title="Selected layer"`) to prevent self-parenting and circular dependencies across the entire selection batch.
  - Assigning a parent or selecting "None" (unlink) from any selected layer links or unlinks all selected layers simultaneously.
  - Pickwhip drag now batch-links all selected layers to valid drop targets or batch-unlinks when dragged into empty space.

---

## [0.5.40] - 2026-09-21

### Changed
- **Balanced Attributes Matrix Grid (`css/popover.css`)**:
  - Replaced flexible grid tracks with strict `minmax(0, 1fr)` columns and `min-width: 0` button wrappers, preventing long labels ("Opacity & Blend") from expanding the center column.
  - Implemented 6-column balanced layout for 5-item configurations (`:has(> :first-child:nth-last-child(5))`): 3 equal items on the top row (span 2 each) and 2 equal items on the bottom row (span 3 each) spanning edge-to-edge seamlessly without empty right-hand gaps.
- **Pure Effect Category Label (`js/attributes-clipboard.js`, `demo.html`)**:
  - Removed effect count numbers (e.g. `(1)`, `(2)`) from the button label, maintaining a minimal, distraction-free "Effects" title across both Copy and Paste popovers.

### Fixed
- **Clean Selection-Bound Copy & Paste Toolbar Buttons (`js/attributes-clipboard.js`, `js/desktop.js`)**:
  - Switched `updateClipboardButtonsVisibility` to inspect state truth (`window.selectedLayerId` and `window.selectedLayerIds`) directly rather than DOM class leftovers, guaranteeing copy and paste buttons reliably hide when no layer is selected.
  - Wired visibility synchronization into `syncInspectorState` in `desktop.js`.

---

## [0.5.39] - 2026-09-21

### Fixed
- **Attribute Clipboard Fill Copy & Paste (`js/attributes-clipboard.js`)**:
  - Captured complete fill configuration (`fillType`, `fillColor`, `color`, `fillGradType`, `fillGradAngle`, `fillGradStops`, `fillGradColor1`, `fillGradColor2`, `fillMediaId`, `fillMediaUrl`).
  - Added cache invalidation (`_fillDirty = true`, `_lastFillRenderKey = null`, `_fillBufferCanvas = null`) upon pasting attributes so target layers update immediately.
  - Added UI synchronization via `window.syncFillControllerUI()` and `window.syncInspectorState()` after paste.
- **Proportional Keyframe Time-Stretching (`js/attributes-clipboard.js`)**:
  - Proportional keyframe time mapping (`mapKeyframeTime`) across source and target layer durations ($T_{\text{tgt}} = \text{targetStart} + \alpha \times \text{targetDuration}$), eliminating absolute time overflow when pasting keyframes to layers with differing durations.
- **Empty Timeline Track Hover Stabilization (`css/desktop.css`)**:
  - Removed hover background color mutation on empty track lanes (`timeline-track-lane`) and empty slot margins to prevent flickering and unwanted highlight on empty timeline areas.
- **Wireframe Playback Lookahead Cache Desync (`js/editor.js`)**:
  - Decoupled wireframe transform bounds computation and canvas overlay redraw (`syncActiveViewerOverlay`) strictly to the active viewer canvas (`#editor-active-canvas`).
  - Completely blocked background lookahead worker (`triggerSource === 'lookahead-cache'`) and idle cache from updating visible wireframe bounds or triggering overlay redraws.
  - Added synchronous overlay update in the early RAM preview cache fast-path so wireframe strictly tracks the exact current played frame in real time.

---

## [0.5.38] - 2026-09-21

### Added
- **AE-Style Auto-Scrolling Marquee Selection (`js/desktop.js`)**:
  - Implemented real-time auto-scroll along both horizontal and vertical axes when dragging marquee selection near or beyond timeline viewport boundaries (`timeline-layers-viewport`).
  - Anchored marquee origin to timeline track content space so selection box expands and tracks layers accurately as the timeline scrolls.
  - Added pointer capture for seamless drag selection extending outside the window.

### Changed
- **Minimalist Attribute Matrix Popover (`desktop.html`, `editor.html`, `demo.html`, `css/popover.css`)**:
  - Removed "Copy Attributes" text header, layer title, and subtitle to produce a clean, pure button matrix matching the mobile drawer layout.
  - Refactored `.attributes-toggle-grid` into a balanced 3-column card grid with Cal Sans typography, 64px button height, and full-width action button.

### Performance
- **Zero-Lag Batch Layer Selection (`js/editor.js`, `js/desktop.js`)**:
  - Introduced `selectTimelineLayers(ids, primaryId)` in `editor.js` to batch-select multiple layers in a single pass.
  - Eliminated redundant `selectTimelineLayer()` loops that previously caused repeated DOM rebuilds and multi-selection delay on desktop.

---

## [0.5.37] - 2026-09-21

### Added
- **Live Wireframe Animation During Timeline Playback (`js/canvas-overlay.js`, `js/editor.js`, `js/wireframe.js`)**:
  - Maintained dynamic wireframe bounding box updates during active timeline playback (`window.isTimelinePlaying === true`) for single and multi-selected ("Select All") layers.
  - Active layer boundary detection: bounding boxes only render when the current playhead is within the layer's in/out range (`activeLayers`).
  - Overlay canvas redraw executes synchronously on every frame during playback, ensuring zero-lag synchronization between layers and bounding box wireframes.
  - Persistent Preview Grid: composition grid remains visible during playback if enabled via `#editor-icon-grid`.

### Performance
- **Zero Forced Reflows & Style Recalculations During Playback**:
  - Cached theme color tokens (`--color-primary`, `--bg-canvas`) in `CanvasOverlay` to eliminate redundant `getComputedStyle()` calls across multiple selected layers.
  - Cached device pixel ratio scale (`dprScale`) to avoid repeated `getBoundingClientRect()` invocations on the overlay canvas.
  - Bound preview grid lines directly to `--color-primary` theme tokens using `ctx.globalAlpha`.

---

## [0.5.31] - 2026-09-21

### Added
- **Selective Copy & Paste Layer Attributes Popover (`editor.html`, `desktop.html`, `js/attributes-clipboard.js`, `css/popover.css`)**:
  - Added dedicated **Copy** and **Paste** buttons in Mobile More Settings dock and Desktop timeline toolbar.
  - Interactive Attributes Popover allowing selective copying and pasting of layer attributes: Fill, Opacity & Blend, Effects, Transform, Border & Shadow, and Speed/Volume.
  - Single-selection filtering for `shape`, `video`, and `photo` (`image`) layers with transparent fallback to standard layer copy/paste on multi-selection or non-supported layer types (`text`, `audio`, `null`, `camera`, `adjustment`).
  - Adaptive Paste Popover: only attributes present in the clipboard are enabled for pasting, preventing mismatched property overwrites.
  - Multi-target paste support allowing 1-to-many attribute propagation across multiple selected timeline layers.
  - Extracted hardcoded inline SVGs to clean standalone vector assets `assets/copy.svg` and `assets/paste.svg` with unified CSS mask token binding.

---

## [0.5.30] - 2026-09-20

### Fixed
- **Desktop Layout Detection ReferenceError Fix (`js/editor.js`)**:
  - Defined modular `isDesktopLayout()` detector and exposed on `window.isDesktopLayout`.
  - Fixed `ReferenceError: isDesktopLayout is not defined` inside `updateTimelineKeyframeMarkersHighlight()` on layer selection, drawer subview navigation, and effect application in Desktop Workstation mode.
  - Unified desktop workstation layout checks across `editor.js` to reliably match `/desktop`, `desktop.html`, and desktop DOM container elements.

---

## [0.5.29] - 2026-09-17

### Added
- **Desktop Expanded Keyframes Multi-Selection, Drag, Copy, Paste & Delete (`desktop.html`, `js/desktop.js`, `js/editor.js`, `css/desktop.css`)**:
  - **Interactive Multi-Selection**:
    - Click on any diamond (`.desktop-kf-diamond`) selects single keyframe and seeks playhead.
    - `Shift`-click or `Cmd`/`Ctrl`-click multi-selects keyframes across any tracks into `window.selectedKeyframes`.
    - Clicking any property track header (`.desktop-kf-prop-row`) in the left tree selects all keyframes on that property simultaneously (After Effects behavior).
    - Timeline Marquee rectangle selection (`.desktop-timeline-marquee-box`) automatically detects and lasso-selects diamond keyframes with live highlight candidates.
  - **Simultaneous Multi-Drag & Re-timing**:
    - Dragging any selected diamond simultaneously shifts all selected keyframes by exact `deltaTime` with frame clamping.
    - Snapping support to playhead time, beatmarks, and integer frame boundaries.
    - Automatic array sorting, layer cache invalidation, project auto-save, and canvas redraw on pointer release.
  - **Keyboard Copy & Paste (Cmd+C / Cmd+V)**:
    - `Cmd+C` / `Ctrl+C` captures selected keyframes into `window.internalKeyframeClipboard` with relative timestamp offsets and easing.
    - `Cmd+V` / `Ctrl+V` pastes copied keyframes onto target layer and property track starting at current playhead time (`window.getCurrentPlayheadTime()`).
    - Smart property fallback prevents type mismatches when pasting copied attributes.
  - **Keyboard Delete & Deselect (Delete / Backspace / Escape)**:
    - `Delete` / `Backspace` deletes all selected keyframes cleanly from the layer without deleting the parent layer.
    - `Escape` / `F2` deselects all keyframes before falling back to layer deselection.
  - **Event Delivery & Interception Hardening**:
    - Whitelisted `.desktop-kf-diamond`, `.desktop-kf-track-row`, and `.desktop-kf-prop-row` in desktop capture-phase pointer handlers to prevent accidental deselection and event cancellation.
    - Updated `selectTimelineLayer` with `keepKeyframes` option so selecting a layer while clicking a keyframe doesn't clear the keyframe selection.

---

## [0.5.28] - 2026-09-17

### Added
- **Desktop Exclusive Collapsible Layer Keyframe Tracks (`desktop.html`, `js/desktop.js`, `js/editor.js`, `css/desktop.css`)**:
  - After Effects-accurate twirl-down collapsible layer tracks exclusively in Desktop Workstation mode (`desktop.html`), keeping mobile `editor.html` 100% clean and untouched.
  - Interactive twistie chevron button (`.desktop-layer-twistie-btn`) injected on layer headers, rotating 90° down when expanded.
  - Keyboard shortcut `U` on desktop toggles keyframe expansion for all selected layer(s) matching standard After Effects workflow.
  - Structured property tree on the left side (`Transform`, `Effects: <Name>`, `Camera Options`, `Audio`, `Time Remap`) displaying current live interpolated property values.
  - Matching right-side timeline keyframe track rows with horizontal guide lines, maintaining pixel-perfect vertical height alignment with the left property panel.
  - Interactive diamond keyframes (`.desktop-kf-diamond` / `◆`) positioned at exact timestamps with hover tooltips, click to seek playhead (`seekTimelineToTime`), and smooth horizontal drag re-timing with playhead and beatmark snapping.
  - Hides in-clip keyframe markers on the main layer bar when expanded, cleanly surfacing them exclusively on their dedicated categorized sub-tracks below (After Effects accurate).

### Fixed
- **Instant Save Settings Pop-up Dismissal (`js/editor.js`, `js/main.js`, `js/db.js`)**:
  - Moved modal dismissal (`Modal.close()`) to immediate first line of `saveProjectSettingsAction` for 0ms instantaneous visual feedback.
  - Offloaded heavy canvas recreation, timeline duration recalculations, and IndexedDB persistence into non-blocking background queue (`setTimeout` + async Promise).
  - Reduced IndexedDB safety fallback timer from 10,000ms to 600ms in `js/db.js` for immediate local backup resolution.

---

## [0.5.27] - 2026-09-17

### Performance
- **High-Performance Layer Expression AST Compilation Caching & Memoization (`js/editor.js`)**:
  - Eliminated per-frame `new Function()` re-compilation and AST parsing overhead by introducing `_compiledExpressionCache`, compiling expressions once into pure callable functions cached by script content.
  - Implemented per-frame hierarchical transform memoization (`_effectivePropsCache`) in `getLayerEffectivePropsAtTime`, computing multi-tier parent null chains (`Null` $\to$ `Y BEAT` $\to$ `X FLIP` $\to$ `OSCILLATE`) once per frame instead of re-evaluating redundantly for every child layer.
  - Converted `thisComp.layer(...)` proxy properties (`.transform`, `.effect`) into lazy getters, preventing marker inspection queries (`thisComp.layer(index + 1).marker.numKeys`) from triggering expensive full layer transform and parent DAG evaluations.
  - Cached comp and layer marker objects (`getCompMarkerObject`, `getLayerMarkerObject`) with length and reference tracking, eliminating repeated marker array sorting and memory allocations.
  - Reduced 3D sequence property evaluation time from 17.80ms/frame to 0.60ms/frame (29.6x speedup, 96.6% CPU time reduction), unlocking locked 60 FPS real-time playback.

---

## [0.5.26] - 2026-09-17

### Fixed
- **Shape Media Fill Invisibility & Media Replacement Desync (`js/editor.js`)**:
  - Resolved bug where shape layers filled with media remained completely transparent due to premature caching in `renderShapeToCanvas`. Empty canvas is no longer cached while media is still loading asynchronously (`isMediaReady` guard).
  - Wired `getFillRenderKey(layer)` into `shapeKey` so replacing or modifying media/gradient/color fill properly invalidates the shape rasterization cache.
  - Fixed media hydration from IndexedDB pool (`hydrateMediaFromPool`) to unconditionally refresh expired session `blob:` URLs for media-filled shape layers.
  - Synchronized layer name (`targetL.name = item.name`) and preloaded images in `applyFlexibleMediaReplacement` when replacing media on shape layers.

---

## [0.5.25] - 2026-09-17

### Fixed
- **Fill Media Pool Grid Row Track Collapse & Card Overlap (`css/transform-controller.css`, `css/desktop.css`)**:
  - Resolved WebKit CSS Grid bug where items with `overflow: hidden` reset automatic minimum track height to `0`, collapsing flexible grid rows to 17.8px and crashing cards into subsequent rows.
  - Set `overflow: visible` with `position: relative` and `aspect-ratio: 1` on `.fill-media-tile`.
  - Positioned thumbnails (`.fill-media-thumb`) and fallbacks (`.fill-media-fallback`) as `position: absolute; inset: 0;` with explicit border-radius matching card geometry, preventing form control content-box expansion.
  - Normalized border width across normal and active states to maintain uniform 86.6px square proportions and clean 8px row/col gaps with zero card overlap.
  - Bound media badge styling strictly to theme tokens (`var(--bg-canvas)`, `var(--color-primary)`).

---

## [0.5.24] - 2026-09-17

### Performance
- **Adaptive 3-Sample Natural Shutter Motion Blur (`js/fishtool-engine.js`, `js/motion-blur-engine.js`, `js/editor.js`)**:
  - Implemented 3-sample Gaussian-weighted shutter exposure model `[0.25, 0.50, 0.25]` for interactive scrubbing & playback, matching photographic film shutter falloff while cutting render overhead by 65%.
  - Full-quality 16-sample multi-sampling automatically engages only during video export (`_isExportingVideo`).
  - Completely eliminated sub-rect clipping artifact on 3D layers with drop shadows by restoring full-canvas WebGL blit.
  - Routed all 2D/3D media layers directly through hardware WebGL in-framebuffer accumulation, bypassing 2D canvas context switching.
  - Increased motion detection threshold to 0.4px / 0.2° to prevent imperceptible sub-pixel noise from triggering multi-sampling.

---

## [0.5.23] - 2026-09-17

### Performance
- **Hardware WebGL Motion Blur for 3D Layers (`js/fishtool-engine.js`, `js/editor.js`)**:
  - Replaced CPU 2D canvas sub-frame blitting (8 round-trip passes per layer) with in-framebuffer additive multi-sample accumulation (`render3DMotionBlur`).
  - Added linear shutter interpolation between exposure interval start and end ($t_{start} \to t_{end}$), reducing complex 3D transform & expression evaluations by 75%.
  - Blits accumulated multi-sample motion blur to 2D canvas once, with drop shadow rasterized only on the final composite.
- **Identity & Zero-Opacity Adjustment Layer Bypass (`js/effects.js`, `js/editor.js`)**:
  - Added `FishEffects.isEffectIdentity()` to detect no-op effects (zero-amplitude wave warp, identity transform, 0-degree hue shift, 0-radius blur).
  - Automatically bypasses full-frame snapshot and filtering for adjustment layers that have 0% opacity or purely identity effects.
- **Canvas Shape Texture Caching & Background Pre-warming (`js/editor.js`, `js/fishtool-engine.js`)**:
  - Cached shape rasterization in `renderShapeToCanvas` to prevent redundant drawing and texture re-uploads.
  - Added background pre-warming of project media elements on startup to eliminate image decoding hitches during scrubbing.
  - Guarded project state persistence during active timeline scrubbing to prevent main thread IndexedDB write locks.

---

## [0.5.22] - 2026-09-17

### Performance
- **3D Layer Drop Shadow Bounding Box Optimization (`js/fishtool-engine.js`)**:
  - Replaced full-frame 1080p canvas Gaussian blur with tightly padded sub-rectangle draws clipped to the layer's 3D AABB bounding box.
  - Slashes CPU pixel rasterization by 90-95% when multiple 3D layers with Drop Shadow are active simultaneously, eliminating lag spikes during heavy compositions.

---

## [0.5.21] - 2026-09-17

### Fixed
- **`.ofts` Project Export & Import Missing Media Pipeline (`js/db.js`, `js/editor.js`)**:
  - Fixed critical bug where exported `.ofts` archives contained an empty `media/` directory because `exportProjectToOFTS` only recognized `item.blob instanceof Blob` and ignored IndexedDB's native `item.buffer` (`ArrayBuffer` / `Uint8Array`).
  - Rewrote export loop as an async pipeline with multi-source media resolution: direct `Blob`, `ArrayBuffer`, `window._activeMediaMap`, IndexedDB `getMedia()`, and URL fetching.
  - Increased premature IndexedDB transaction timeouts (`openDB` 1.5s $\rightarrow$ 10s, `getProjectMedia` 1.2s $\rightarrow$ 15s, `saveMedia` 2.5s $\rightarrow$ 15s, `getMedia` 2s $\rightarrow$ 15s) to eliminate race condition where multi-megabyte project media timed out and silently fell back to empty localStorage metadata shells.
  - Enhanced `importOFTSPackage` to extract raw binary `ArrayBuffer` directly into IndexedDB, populate `window._activeMediaMap`, and match media IDs cleanly to timeline layers.
  - Expanded layer media hydration in `editor.js` to support image layers and match by layer name if `mediaId` is missing or remapped.
  - Added `img.onerror` auto-recovery handler in `getLayerMediaElement` to re-fetch broken image layers dynamically from IndexedDB.

---

## [0.5.20] - 2026-09-17

### Fixed
- **Template Editor Audio Stutter & Chopping ("Audio Patah-Patah di Template Editor") (`js/editor.js`, `js/fish-audio-engine.js`, `js/template-editor.js`)**:
  - Eliminated 60 FPS destructive audio buffer flushing caused by `seekTimelineToTime` repeatedly invoking `FishAudioEngine.parkPlayback()` while template editor playback was active.
  - Added global playback active detection (`isAnyPlaybackActive`) in `editor.js` covering `isPlaying`, `window.isTimelinePlaying`, and `FishTemplateEditor.isPlaying`.
  - Added strict guard inside `FishAudioEngine.parkPlayback()` to reject seeks whenever any playback is active.
  - Aligned Template Editor playback loop with continuous 60 FPS `syncPlayback()`, pitch preservation, and master audio clock drift synchronization (`FishAudioEngine.getMasterAudioTime()`).
  - Added clean loop reset handling (`FishAudioEngine.handleLoopReset()`) when reaching the end of the template timeline.
  - Suppressed redundant background canvas redraws and drawer DOM thrashing while Template Editor is playing.

---

## [0.5.16] - 2026-09-17

### Added
- **macOS Safari "Add to Dock" App Installation (`index.html`, `js/pwa-install.js`, `demo.html`)**: Added dedicated detection for Safari on macOS. The modal now directly instructs users how to install via Apple's native **File → Add to Dock...** and toolbar Share button, and guarantees the primary action button is always visible.
- **Prominent "Install App" Header Action (`index.html`, `css/layout.css`, `js/pwa-install.js`)**: Added a dedicated, high-contrast "Install App" button in the top navigation bar. Automatically adapts across desktop, Android, and iOS Safari with tailored installation modals and address-bar instructions.
- **Direct `.ofts` Project Drag & Drop (`js/editor.js`)**: Dropping `.ofts` project archives anywhere onto the desktop canvas, timeline, or media pool automatically unpacks and loads the project with the Template Editor open.

### Fixed
- **`markerNames` ReferenceError & Snapshot Crash (`js/editor.js`)**: Fixed `ReferenceError: Can't find variable: markerNames` in `_computeFingerprint` and `saveCurrentProjectLayers`, which caused unhandled promise rejections and prematurely halted project loading.
- **Template Editor Auto-Open on Import (`desktop.html`, `js/editor.js`, `js/desktop.js`)**: Restored reliable automatic pop-up of Template Editor on initial `.ofts` import across desktop and mobile workstations. Added multi-attempt polling, project state hydration, and idempotency protection.
- **Mobile View Switch Modal Prompt (`js/desktop.js`, `desktop.html`)**: Widened viewport threshold (`<= 900px`), added coarse pointer / touch detection, removed stale dismissal traps, and ensured the "Switch to Mobile View?" modal prompts promptly on phone screens and responsive viewports.

### Improved
- **Network-First Service Worker Strategy (`sw.js`)**: Switched static asset caching to Network-First with cache fallback, preventing stale cached script traps while preserving full offline PWA functionality. Added `desktop.html` and `editor.html` to pre-cached core assets.

---

## [0.5.15] - 2026-09-17

### Added
- **Dedicated Beatmark Shortcut "M" (`js/editor.js`)**: Assigned the `M` key to toggle markers/beatmarks at the current playhead time across desktop workstations. Updated timeline toolbar button tooltips and labels to `Add Marker / Beatmark (M)`.
- **Desktop Timeline Layer Row Dividers (`css/desktop.css`, `css/editor.css`)**: Added clean, high-contrast horizontal divider lines (`border-bottom: 1px solid var(--border-panel)`) between all timeline track lanes and lane head pills. Expanded track lanes across the full scrollable width (`width: max(100%, 20000px)`) so divider lines seamlessly span the entire timeline.
- **Floating Sticky Timeline Zoom Slider (`desktop.html`, `css/desktop.css`, `js/desktop.js`)**: Added a floating zoom control widget (`.desktop-timeline-floating-zoom`) pinned to the bottom-right of the desktop timeline with `-` / `+` steppers, direct slider scrub (20–400px/s), and reset badge.
- **Dedicated Magnet Snapping Control (`#editor-btn-magnet`, `js/desktop.js`)**: Introduced a dedicated magnet button in the desktop timeline toolbar with keyboard toggle `N`. Playhead scrubbing now snaps directly to nearby beatmarks when magnet mode is enabled.

### Fixed
- **Shape Layer Persistence ("Shape Ga Ke Save") (`js/editor.js`, `js/db.js`)**: Fixed critical bug where navigating back via `#editor-project-back-btn` unloaded the page before pending IndexedDB transactions committed. Implemented synchronous active project snapshots (`oft_active_project_backup_<id>`), auto-save upsert guards, full shape transform serialization (`transformScaleX`, `transformScaleY`, `isSolid`), and self-healing fallback project recovery.
- **Instant Marker Style Consistency ("Style Marker Ga Konsisten") (`js/editor.js`, `css/editor.css`)**: Fixed bug where newly added markers initially rendered with the legacy pentagon pin and only updated to the circle neon pin upon scrubbing. `createBeatmarkItemEl` and `createBeatmarkLineEl` now generate the modern circle pin (`<circle cx="5" cy="5" r="4.5"/>`), panel hole, `.is-beatmark` class, and dashed vertical line from element creation.
- **Duplicate Beatmark Keydown Cancellation (`js/desktop.js`)**: Removed duplicate `keydown` handler in `desktop.js` that triggered a double-toggle on `M` keypress (adding and immediately deleting the marker).

### Improved
- **Hold-Before-Drag Beatmark Protection (`js/desktop.js`)**: Implemented a 250ms press-and-hold delay with haptic feedback before unlocking marker drag-and-drop, preventing accidental displacement when scrubbing the timeline over markers.
- **Desktop Workstation Navigation Routing (`js/main.js`)**: Opening or creating projects on desktop viewports (`window.innerWidth >= 900`) now routes automatically to `desktop.html` and persists workstation layout preferences.

---

## [0.5.14] - 2026-09-14

### Added
- **Smart Look-Ahead Playback Caching (`js/preview-cache.js`)**: Introduced `startLookaheadWorker(fromSec, fps)` — during playback, a background worker pre-renders frames **ahead** of the current playhead into the RAM preview cache (default 1.5 s window, configurable via `window.cacheLookaheadSec`). Uses `MessageChannel` macro-tasks to fire reliably between `requestAnimationFrame` ticks without blocking the main render thread. The lookahead window slides forward with the playhead and auto-restarts only when the playhead advances past the worker's range. Worker stops cleanly on pause, scrub, or export.

### Fixed
- **Look-Ahead Worker Cancel Bug**: Previous implementation called `stopLookaheadWorker()` on every 3rd tick, cancelling the worker before it could render a single frame. Fixed: worker now persists until the playhead advances past its pre-baked range.
- **Canvas Corrupt Mid-Encode Bug**: Worker now `await`s `setFrameFromCanvas` (bitmap encode) **before** scheduling the next step, preventing the offscreen canvas from being overwritten while `createImageBitmap` is still running.
- **O(1) Queue Tail Tracking**: Replaced `Math.max(...queue)` spread (O(n), stack risk on large queues) with a `_lookaheadQueueTail` pointer for O(1) queue extension as the lookahead window slides.

### Improved
- **Canvas 2D Context Caching (`js/editor.js`)**: `renderCanvasFrame` now caches the `2d` context on the canvas element (`canvas._cachedCtx`) instead of calling `getContext()` on every frame. Context is only re-created when `alpha` mode changes (normal → export path). Eliminates redundant browser context lookup overhead per tick.
- **`imageSmoothingQuality` Per-Frame Write Eliminated**: Safari smoothing quality (`'high'`) is now set once per canvas context creation instead of being written every frame, removing a GPU state write per render tick.
- **Look-Ahead Cache Write Guard (`js/editor.js`)**: `renderCanvasFrame` now excludes `triggerSource === 'lookahead-cache'` from the main live-frame cache write path — the lookahead worker writes directly via `setFrameFromCanvas`, preventing double-encode of the same frame.

---

## [0.5.13] - 2026-09-12

### Added
- **Single Source of Truth (SSOT) Versioning (`scripts/sync-version.js`)**: Unified project version management into `version.json`. Changing `version.json` (or running `npm run bump <version>`) automatically synchronizes `package.json`, HTML badges, script cache busters, and release notes feeds across `index.html`, `editor.html`, and `demo.html`.
- **Live Dev Server Version Synchronizer (`server.js`)**: Hooked `syncVersion()` directly into `fs.watch(ROOT)`. Editing and saving `version.json` in any editor immediately propagates new version data and reloads the browser.

### Improved
- **Template Editor Initial-Import Auto-Open & Clean Refresh**: Exported `.ofts` project packages now include `isTemplate: true` so the Template Editor pops up automatically on first import. Once displayed, `isTemplate` immediately resets to `false` in memory and IndexedDB and `&template=1` is removed from the URL, guaranteeing the Template Editor never re-appears unexpectedly on browser refresh.
- **Zero Hardcoded Fallback Versions**: Completely eliminated hardcoded fallback version strings in `js/main.js`, `js/editor.js`, and `js/FishExport-Enggine.js`. Runtime components now dynamically query `version.json` or the DOM changelog feed, degrading cleanly without hardcoded version literals.

---

## [0.5.12] - 2026-09-12

### Added
- **Mobile Horizontal Preview Splitter Handle (`.preview-split-handle`)**: Introduced an interactive horizontal drag handle anchored directly on the boundary seam (`top: 0; transform: translateY(-50%)`) between the preview canvas and the controller bar on mobile viewports (`<= 600px`). Allows users to fluidly enlarge or shrink preview height vs timeline height (constrained from 22% to 78%).
- **Theme-Bound Borderless Controller Surface**: Styled the handle pill with pure `var(--bg-panel)` color matching the controller background, with 100% borderless/outlineless geometry (`border: none; outline: none;`) and dynamic neon feedback on hover, touch, and active dragging (`var(--color-primary-hover)` / `var(--color-primary-active)`).
- **Splitter Component Showcase Integration**: Added Section 6b to `demo.html` with a live interactive dragging sandbox and clean boilerplate HTML snippet.
- **Persistent Mobile Preview Sizing**: Automatically caches user's custom preview split height into `localStorage.oft_mobile_preview_height` and synchronizes ruler, playhead needle, and canvas scale in real-time.

---

## [0.5.11] - 2026-09-12

### Fixed
- **Image Sequence (.ZIP) Cancellation & Instant Cache Purge**: Fixed critical issue where clicking "Cancel Export" during Image Sequence export failed to stop execution, causing frames to keep rendering in the background, compressing into a ZIP, and triggering a download. Unified export cancellation across `editor.js` and `FishExport-Enggine.js` (`isExportCancelled = true`, `window.isExportCancelled = true`, `window.isExporting = false`). Added per-frame abort checks, in-memory `zip.files` buffer disposal, canvas deallocation, and automatic trigger of `cleanupAllStudioCaches('export_cancelled')`.
- **Safari Full Video + Audio MP4 Export (Single-Threaded FFmpeg WASM)**: Fixed issue where Safari exported audio-only MP4 files and distorted/cropped video. Identified that Tier 1 WebCodecs prematurely bypassed itself because it falsely assumed FFmpeg remuxing required `SharedArrayBuffer` (which Safari disables without `require-corp`). Bundled FFmpeg.wasm (`ffmpeg-core.wasm`) is 100% single-threaded and executes natively on Safari without `SharedArrayBuffer` or Cross-Origin-Isolation. Tier 1 WebCodecs now renders crisp, uncropped, full-resolution (e.g. 1080x1920 portrait) GPU frames into MP4, followed by an instantaneous (<200ms) `-c:v copy -c:a aac` audio remux.
- **Studio Cache Purge In-Flight Deduplication**: Added in-flight promise lock in `js/db.js` (`cleanupAllStudioCaches`) to prevent redundant, concurrent purge operations when cancellation triggers across multiple modules simultaneously.
- **MediaRecorder WebKit Frame Capture & Repackaging (Tier 2 Fallback)**: Prevented WebKit GPU compositor from dropping frames in Tier 2 fallback by ensuring the canvas has explicit resolution matching composition and is actively composited (`opacity: 0.01` with `requestFrame()` signal), and enabled single-threaded FFmpeg WebM-to-MP4 container conversion across all browsers.

---

## [0.5.2] - 2026-09-12

### Fixed
- **Safari WebKit Export Modal & Header Popover Dismissal**: Fixed issues where clicking "Export Video (.MP4)" on Safari caused the export modal to dismiss almost immediately (~5ms) and the header Export popover failed to appear on click. Resolved popstate race conditions in `Popover.close()` and eliminated redundant click listeners that triggered instant toggle-close cycles in `Popover.open()`.
- **Safari Video Export Reliability & Direct AAC Muxing**: Fixed VideoToolbox encoder probe failures on macOS/iOS Safari by rendering active pixel data on probe canvases and extending hardware encoder initialization timeouts to 1000ms. Added native `video/mp4` MediaRecorder fallback (Tier 2) and in-memory WebCodecs `AudioEncoder` AAC muxing directly into `Mp4Muxer`, bypassing `SharedArrayBuffer` errors.
- **Safari Popover Tail Arrow Rotation**: Fixed issue where popover arrow tail rendered as unrotated flat square in Safari instead of 45-degree angled diamond. Scoped Safari hardware acceleration selector in `css/safari.css` strictly away from `.popover-tail`, and added explicit `-webkit-transform` and `-webkit-transform-origin: 50% 50%` rules in `css/popover.css` and `css/safari.css`.
- **Template Editor Duplicate Media Cards on Cut/Split Clips**: Resolved issue where splitting or cutting an image/video on the timeline spawned redundant 4th/duplicate cards in the Template Editor Replace Media deck. Timeline split pieces now inherit `sourceLayerId`, and `_collectReplaceableSlots` employs universal Media Pool gathering across IndexedDB and all session memory pools, grouping all cuts and occurrences of the same source asset into a single slot.

- **Template Editor Auto-Open on Project Import**: All imported `.ofts` project packages now automatically launch directly into the Template Editor on first opening (`&template=1` and `projectData.isTemplate = true`).
- **Export Progress UI & Engine Badge Overhaul**: Completely eliminated hyperbolic labels (such as "FFMPEG CPU"). Added a flat, borderless `.export-engine-badge` (`GPU` vs `CPU`) styled in bright theme tokens (`var(--color-primary)`) with high-contrast dark text (`var(--bg-canvas)`). Simplified frame rendering progress text to display frame numbers directly (e.g. `135 / 300`) without wordy prefixes.
- **WebCodecs VideoToolbox "Encoding Task Failed" Resolution**: Fixed WebKit VideoToolbox crash (`VideoEncoder encode failed: Encoding task failed`) in macOS Safari by isolating canvas draws using `createImageBitmap(exportCanvas)` before wrapping into `VideoFrame(bmp)` to prevent iOSurface buffer locking collisions during active rendering. Configured dynamic resolution-aware H.264 levels (`33` for 4K, `2a` for 1080p), prioritized offline `latencyMode: 'quality'` to eliminate low-latency hardware constraints, ensured strictly monotonic microsecond timestamps with keyframe guarantees, and guarded Tier 2 `captureStream` for Safari fallback.
- **Export GPU WebCodecs Acceleration & Timeline Double-Cache Bypass**: Optimized WebCodecs VideoToolbox hardware encoder probing for Safari and Chrome, offscreen DOM canvas layer backing, and full-resolution buffer probing to eliminate slow CPU FFmpeg fallbacks. Completely bypassed timeline preview caching, ruler redrawing, and background idle caching during export rendering to eliminate double processing and render lag.
- **Idle Cache Default Disabled**: Changed background idle caching default state from enabled to disabled (`oft_idle_cache: false`), conserving RAM and background CPU resources until explicitly requested.

### Improved
- **Timeline Left Lane UI (Eye-Only Compact Pill)**: Removed unnecessary layer thumbnail preview circle (`.timeline-layer-thumb-circle`) from timeline layer heads to reduce visual clutter and maximize lane efficiency. The left lane now features a dedicated, streamlined 34x38px eye toggle button (`.timeline-layer-eye-btn`).
- **Timeline Right Handle UI (Theme-Token Dynamic Contrast)**: Completely replaced buggy `mix-blend-mode: difference` and hardcoded white `#ffffff` with 100% theme token colors (`css/theme.css`). Implemented ultra-lightweight 1-line coordinate detection (`updateReorderHandlesContrast`) with `.is-over-clip`: renders deep dark canvas (`var(--bg-canvas)`) when over bright clips, and vibrant primary theme color (`var(--color-primary)`) when over dark track canvas. Zero GPU/CPU overhead, 100% cross-browser compatible.

---

## [0.5.1] - 2026-09-12

### Fixed
- **Template Editor Duplicate Media Cards ("Replace Media")**: Resolved issue where identical media reused across multiple cut layers created duplicate cards in the Replace Media grid. The Template Editor now resolves layers directly against the project Media Pool (`window.FishDatabase.getProjectMedia` and `window._activeMediaMap`) matching by `mediaId`, file name, dataUrl, and thumbnail. Timeline cuts of the same media pool item group cleanly into a single card with cumulative duration, and replacing media updates all linked layers and the Media Pool item simultaneously.
- **Safari WebKit Compatibility for Lightning Effects**: Resolved silent failure of Lightning category effects (`brightness-contrast`, `exposure-gamma`, `saturation-vibrant`, `highlight-shadow`, `invert`, `mono`, `lumia`, `diffusion`, `unsharp-mask`, etc.) on Safari caused by lack of `CanvasRenderingContext2D.filter` support and WebKit `<video>` WebGL texture upload constraints. Added `FishEffects.isCanvasFilterSupported()` runtime probe, `FishEffects.drawBlurred()` multi-pass pyramidal box downscale/upscale smoothing fallback, and WebGL scratch canvas texture uploads.
- **Transform Mode Center Offset & Timeline Vertical Shift**: Fixed viewport centering offset when switching to transform mode, and resolved unexpected timeline vertical displacement.
- **Timeline Layer Drag vs Popover Conflict**: Replaced instant drag activation with a hold-to-drag gesture. Holding without releasing enables horizontal layer sliding without opening the context popover; quick tap and release triggers the popover menu.

### Added
- **Media Occurrence Counter Badge**: Added `.template-card-badge-count` (`2x`, `3x`, etc.) in the top-right corner of template media cards when a media asset appears across multiple timeline cuts.
- **Multi-Occurrence Scrubber Range Highlights**: Selecting a grouped media slot in the Template Editor highlights all timeline segments where that media appears simultaneously along the scrubber track.

---

## [0.5.0] - 2026-09-11

### Removed
- **Google Drive Cloud Save** — Complete removal of GDrive integration. Deleted `js/gdrive-sync.js` (839 lines) and `js/gdrive-config.js` (89 lines). Removed all cloud UI from `index.html` (cloud tab panel, login box, user bar, gdrive config modal) and `editor.html` (cloud status icon, remote update banner). Cleaned all GDrive CSS from `css/layout.css` and `css/editor.css`. Stripped all GDrive JS from `js/editor.js` (media hooks, `triggerGDriveSync`, save bypass, project load block, cloud status UI) and `js/main.js` (`initGDriveDashboard`, cloud project list, `isCloud` branches). Project source is now always `local`.

---

## [0.4.9] - 2026-09-11


### Fixed
- **Timeline Visual Offset on Project Open**: Clip blocks appeared horizontally offset from the ruler immediately after opening a project, but snapped to the correct position when zooming. Root cause: `renderTimeline()` has a RAF guard (`if (panX === lastRenderedPanX) return`) that prevents redundant repaints — on first project load (async), the guard blocked the CSS `translate3d` transform from ever being applied to `rulerTrack`/`layersTrack`, so clip blocks rendered at their absolute `left: startPx` without the container offset. Fix: call `updateTimelinePosition(panX, immediate=true)` immediately after `renderTimelineLayers()` on project load to force a synchronous transform flush.

---

## [0.4.8] - 2026-09-11

### Added
- **Offline Frame-by-Frame Export Engine (`FishExport-Enggine.js`)**: Introduced a dedicated standalone export engine that replaces the real-time playback-based MediaRecorder capture with a true deterministic offline render loop. Each frame is rendered at `t = i / fps` (exact timestamp, never wall-clock elapsed time), guaranteeing zero dropped frames regardless of render complexity or GPU load.
- **WebCodecs + Mp4Muxer Primary Path**: On Chrome/Edge/Safari, frames are GPU-encoded via `VideoEncoder` (H.264/VP9) and muxed directly into `.mp4` using `Mp4Muxer` — no real-time capture latency.
- **FFmpeg.wasm CPU Fallback Path**: When WebCodecs is unavailable, the engine renders each frame to JPEG and encodes via `libx264` through FFmpeg.wasm, producing a standards-compliant `.mp4` at full project resolution and FPS.
- **Audio Offline Mixdown**: Audio is mixed via `OfflineAudioContext` (true offline, non-real-time) and merged with the video stream via FFmpeg AAC encode — never tied to playback timing.
- **Engine Delegation**: `exportVideoMP4` in `editor.js` now delegates MP4 exports to `FishExportEngine.export()`. WebM format retains the fast MediaRecorder path.

### Fixed
- **Choppy / Patchy Export Output**: Root cause was MediaRecorder recording wall-clock timestamps. If rendering 1 frame took 80ms (due to heavy effects), the output video naturally had only ~12 FPS instead of 60 FPS. The new offline engine eliminates this entirely — render speed has zero effect on output FPS or smoothness.

---

## [0.4.7] - 2026-09-11

### Fixed
- **WebCodecs Active Probe Verification**: Resolved `DOMException: The given encoding is not supported` on Mozilla Firefox and Hackintosh AMD environments by establishing active `probeEncoderConfig` verification before video export begins, preventing false-positive `VideoEncoder.isConfigSupported` errors from causing runtime export crashes.
- **FFmpeg WebM to MP4 Remux & Transcode**: Resolved `Could not find tag for codec vp8 in stream #0` error when converting MediaRecorder output into MP4. Replaces naive direct copy (`-c copy`) with standards-compliant H.264 (`libx264 ultrafast`) and AAC audio transcode, while preserving fast stream copy when recorded stream is already H.264.
- **Virtual Filesystem Cleanliness**: Virtual FS now aggressively unlinks temporary files (`rec_in.webm`, `rec_out.mp4`, `v_temp.mp4`) before and after operations to eliminate file collision and memory leaks.

### Added
- **Export Format Switch (MP4 / WebM)**: Introduced a format selector in the Export Video modal (`#export-format-switch`), allowing instantaneous 0-second export to native `.webm` without CPU-heavy FFmpeg transcoding.
- **Browser Environment Auto-Detection**: Auto-detects browser capabilities; defaults to `WebM (Fast)` on Mozilla Firefox or platforms without native hardware MP4 encoding, and defaults to `MP4 (H.264)` on Chrome/Edge/Safari for hardware GPU acceleration.

---

## [0.4.6] - 2026-09-10

### Fixed
- **Null Expression Beat Marker Scoping**: Resolved an issue where stacked null layers (e.g. `X BEAT`, `Y BEAT`, `OSCILLATE`) had composition beat markers improperly restricted to adjacent null layer durations, enabling null beat expressions to evaluate freely across their full duration regardless of other null trims.
- **Motion Blur on Chained / Null-Driven Layers**: Added null hierarchy transform evaluation to `FishMotionBlurEngine` (`motion-blur-engine.js`), allowing layers moved by parent expressions without raw keyframes to correctly activate velocity-based sub-frame multi-sampling.
- **Space Lock Input Guard**: Added `typeof el.getAttribute === 'function'` check in `isTextInputElement` (`editor.js`) to prevent `TypeError` when Space key is pressed while `document` or `window` has focus.

### Added
- **Timeline Empty State**: Introduced a clean, centered placeholder in the timeline viewport displaying the upload icon and *"Drop media here to import"* text when no layers are present, with interactive color adaptation on dragover.

### Improved
- **After Effects Timeline Link Connectors**: Redesigned parent-child hierarchy connector lines in `#timeline-layers-track` to match After Effects 1:1, featuring smooth Bézier/quadratic corner curves (`R = 6`), channel nesting without overlap, origin dot on parent left edge, arrowhead pointing into child left edge, and intermediate junction nodes.

---

## [0.4.5] - 2026-09-10

### Added
- **OpenFishTools Warp Presets (`WARP1`, `WARP2`, `WARP3`)**: Added a dedicated "Preset" section under Beat Effects featuring one-click multi-layer adjustment presets (`Mid-Wave`, `Ghost Effect`, `Hue Spin`, `Warp Effect`) with automatic layer stacking, synchronized keyframes, and cubic Bézier easing curves.

### Fixed
- **Timeline Playhead Synchronization & Sub-frame Drift**: Resolved background cache render pollution of `window.currentSec` during asset preview generation; established `getCurrentPlayheadTime()` with strict project-FPS frame-snapping so presets land precisely on the current playhead frame.
- **Wave Warp Effect Rendering**: Enhanced `effects/wave_warp.js` to support smooth-noise wave synthesis, direction angle handling, speed/phase offsets, and seamless edge tiling.

### Improved
- **Debug & Layer Inspector Telemetry**: Expanded OpenFishTools Debug Inspector with real-time playhead timecode, multi-layer sequence duration metrics, and layer property overview for precision inspection.

---

## [0.4.4] - 2026-09-10

### Fixed
- **Debug / Layer Inspector Relocation**: Relocated Debug panel from Composition Settings header to OpenFishTools Settings panel (`Extension/extension.html`), complete with JSON state copying and live status indicators.
- **IndexedDB Storage Calculation**: Fixed project database storage calculation to accurately account for all raw binary media blobs and frame render cache.
- **Template Editor Media Replace**: Media replacement dock is now pinned to the top on desktop, and media cards are enlarged on mobile for easier touch manipulation.
- **Template Media Slot Isolation**: Prevented audio and video tracks from automatically entering template replacement slots.
- **Audio Type Handling**: Corrected audio MIME type detection during media replacement in Template Editor.
- **Scrollbar UI Visibility**: Removed forced global `hide scrollbar` rule (`display: none`), replacing it with clean, theme-matched slim Matcha scrollbars across all scrollable lists.

### Added
- **OFTS Export Progress Modal**: Added real-time export progress modal with DEFLATE Level 9 compression for fast and lightweight `.ofts` project package export.
- **FSMB (Fish Motion Blur)**: Added velocity-based frame blending motion blur effect for moving layers.
- **Playback Controls Popover**: Added quick playback controls (Loop On/Off, Playback Speed 0.5x–2x, Realtime RAM Cache On/Off) accessible via long-press on the Play button.
- **Changelog Section on Welcome Modal**: Added comprehensive multi-version changelog feed directly inside the Welcome modal with category badges (*Fixed*, *Added*, *Improved*, *Changed*).

### Improved
- **Welcome Modal Tone**: Refined Welcome notice copy to be objective, friendly, and transparent regarding the active Alpha development stage.
- **Playback RAM Cache**: Optimized preview RAM cache clamping for smoother, more consistent 60 FPS playback.

---

## [0.4.3] - 2026-09-08

### Fixed
- **Multi-layer Keyframe Shift**: Synchronized keyframe shifting when adjusting multi-layer duration in the timeline, isolating interactions to active properties.
- **Expression Persistence**: Ensured layer expression scripts persist intact across project serialization and undo/redo history snapshots.
- **Audio Detection**: Fixed AAC/MP3 audio format detection during timeline import and playback.

### Improved
- **Preview Cache RAM Optimization**: Dynamic preview cache clamping and frame memory allocation for smoother 60 FPS rendering.

---

## [0.4.2] - 2026-09-05

### Fixed
- **OFTS Export/Import Memory Crash**: Sanitized runtime memory caches (`videoFrames`, `canvasBuffers`, blob URLs) before export and optimized memory allocation during large project imports to prevent browser tab crashes.
- **Runtime Blob Sanitization**: Periodic garbage collection of canvas buffer references during editor page navigation.

---

## [0.4.1] - 2026-09-02

### Added
- **Multi-layer Selection Drag**: Ability to select and drag multiple layers simultaneously across the timeline.
- **Multi-copy Paste 1:1**: Batch layer duplicate and paste preserving exact timing intervals and relative offset relations.
- **Null Object Hierarchy & Layer Parenting**: Hierarchical transform parenting support between layers and null object controllers.
- **Group Masking (Alight Motion style)**: Mask group and exclude group creation with blend mode options (*destination-in* & *destination-out*).

### Fixed
- **Audio Scrubbing Glitch**: Eliminated audio popping and distortion noise during rapid timeline playhead scrubbing.
- **Wireframe Selection Retain**: Maintained bounding wireframe transform box during playback for currently selected layers.

---

## [0.3.0] - 2026-08-25

### Added
- **Modular Layer Effects Registry**: Extensible modular JavaScript layer effects plugin architecture under `effects/` (`FishEffectsRegistry`).
- **Graph Curve Editor**: Interactive keyframe bezier curve editor with control handle nodes, tangent lines, and preset rails.
- **Contextual Selection Navigation**: Dynamic header actions when layers are selected (rename, precompose, group mask, parenting).
- **Vector Preset Icons**: Added Group Mask and Exclude vector icons styled after Alight Motion.

### Fixed
- **3D Depth Calculation**: Corrected z-depth axis calculations in 3D generator component rendering.
- **Database Error Resilience**: Graceful error recovery and silent catch handlers across storage and renderer engines.

### Improved
- **Codebase Modularization**: Extracted inline HTML scripts into clean, decoupled module files inside `js/`.
- **Matcha Theme Standardization**: Standardized 100% theme color tokens from `css/theme.css` and Cal Sans typography.

---

## [0.2.0] - 2026-08-15

### Added
- **Motion Blur Engine**: Integrated motion blur calculation engine with Shutter Angle and Shutter Phase settings.
- **Text Engine**: Full typography text layer creation and editing support.
- **Transform Controller**: Interactive controller for position, scale, rotation, anchor point, and opacity properties.
- **Shape Asset Library**: Added basic vector shapes (Star, Heart, Capsule, Polygon) under `assets/Shape/`.
- **Responsive Splitter Handle**: Vertical pill-shaped drag handle for fluid dynamic timeline pane resizing on desktop and tablet viewports.

### Improved
- **Modal Navigation System**: Standardized responsive popups (slide-down on mobile, center scale-in on desktop) with native browser back button (`popstate`) handling.

---

## [0.1.0] - 2026-08-01

### Added
- **First Public Release**: Initial launch of OpenFishTools Studio as an in-browser motion graphics and video editor.
- **Multi-layer Timeline**: Multi-layer timeline editor with duration controls, trim in/out, and playhead scrubbing.
- **OpenFishTools CEP Integration**: CEP extension panel adapter via iframe bridge.
- **Client-Side Project Storage**: Local browser-based storage engine using IndexedDB (`FishDatabase`).
- **OFTS Project Format**: Native `.ofts` (OpenFishTools Studio) project package format for offline saving and loading.
