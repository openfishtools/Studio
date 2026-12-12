/**
 * OpenFishTools Studio - Shared Welcome & Release Notes Modal
 * Single source of truth for #modal-welcome across index.html, editor.html, and desktop.html.
 * Synchronized automatically by scripts/sync-version.js.
 */
(function () {
  'use strict';

  const WELCOME_MODAL_CARD_HTML = `
    <div class="modal-card welcome-modal-card" onclick="event.stopPropagation()">
      <header class="welcome-modal-header">
        <div class="welcome-header-title-box">
          <h3 class="modal-title">FishTools Studio</h3>
          <span class="welcome-badge">v0.9.8</span>
        </div>
        <button type="button" class="modal-btn-close" aria-label="Close" onclick="closeWelcomeModal()">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
            <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/>
          </svg>
        </button>
      </header>

      <div class="welcome-modal-body">
        <div class="welcome-banner">
          <div class="welcome-banner-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/>
            </svg>
          </div>
          <div class="welcome-banner-text">
            <strong>Active Development Stage (Alpha)</strong>
            <p>FishTools Studio is a browser-based motion graphics and video editor. Rendering calculations and project storage run entirely locally on your device.</p>
          </div>
        </div>

        <!-- Changelog Column with Category Badges -->
        <div class="welcome-changelog-card">
          <div class="welcome-changelog-header">
            <div class="welcome-changelog-header-left">
              <span class="welcome-changelog-title">Release Notes</span>
            </div>
            <a href="CHANGELOG.md" target="_blank" rel="noopener noreferrer" class="welcome-changelog-link" title="Open CHANGELOG.md">
              <span>CHANGELOG.md</span>
              <svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor">
                <path d="M19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z"/>
              </svg>
            </a>
          </div>
          <div class="welcome-changelog-feed">
            <!-- Version 0.9.8 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.9.8</span>
                <span class="welcome-version-badge-latest">Latest</span>
                <span class="welcome-version-date">Dec 12, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">MCP Media Pool Access</span>
                  <span class="changelog-item-desc">Menambahkan tool MCP \`list_media\`, \`get_media\` (termasuk preview visual PNG inline untuk gambar/video/model 3D), resource \`studio://project/media\`, serta \`mediaPool\` / \`mediaPoolCount\` langsung pada \`get_project_state\` (\`studio://project/current\`).</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Standalone Version Detector &amp; Settings Info</span>
                  <span class="changelog-item-desc">Studio kini mendeteksi versi aplikasi Standalone secara independen (\`minStandaloneVersion: 1.0.0\`), menampilkan notifikasi update bila versi Standalone tidak cocok/tertinggal, serta menampilkan informasi versi Standalone, status kompatibilitas, dan tombol update di Settings Home maupun Editor/Desktop.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.9.7 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.9.7</span>
                <span class="welcome-version-date">Dec 12, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Light Mode Themes</span>
                  <span class="changelog-item-desc">Menambahkan 6 tema terang baru (\`Light Sage\`, \`Paper White\`, \`Cloud Blue\`, \`Sakura Latte\`, \`Lavender Mist\`, \`Warm Sand\`) di Settings Home, Editor, Desktop, serta Interface Export lengkap dengan adaptasi checkerboard transparan, warna waveform, scrollbar, dan kontras label folder.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">macOS Standalone Audio Silence</span>
                  <span class="changelog-item-desc">Perbaikan audio yang kadang hilang di macOS Standalone (\`WKWebView\`) lewat proteksi \`masterGain\` saat scrub/pinch/Spacebar (\`ensureAudible\`), decode background via \`OfflineAudioContext\` sebelum gesture, watchdog auto-recovery \`AudioContext\` yang beku/interrupted, serta menjaga koneksi \`MediaElementAudioSourceNode\` saat mute atau mematikan efek audio.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.9.6 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.9.6</span>
                <span class="welcome-version-date">Dec 12, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">MCP Project State &amp; Layer Markers</span>
                  <span class="changelog-item-desc">\`get_project_state\` (\`studio://project/current\`) dan \`get_layer\` kini langsung menyertakan timeline beatmarks dan named markers beserta label &amp; sumbernya.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">MCP Beatmark Scope &amp; Schema</span>
                  <span class="changelog-item-desc">\`manage_beatmarks\` kini mendukung parameter \`scope\` (\`all\`, \`timeline\`, \`layer\`) serta input/output marker bernama dan berwarna (\`{ time, name, color }\`), lengkap dengan pembaruan skill \`jedag-jedug-3d\`.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">MCP Beatmarks &amp; Named Markers Read</span>
                  <span class="changelog-item-desc">Perbaikan bug \`manage_beatmarks({ action: "get" })\` yang sebelumnya mengembalikan \`count: 0\` saat beatmark dan named markers ditambahkan melalui UI timeline editor.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.9.5 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.9.5</span>
                <span class="welcome-version-date">Dec 12, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Mobile Marker Naming</span>
                  <span class="changelog-item-desc">Penamaan dan hapus marker kini tersedia di editor mobile lewat klik kanan atau hold pada pin maupun label marker.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Mobile Marker Label Theme</span>
                  <span class="changelog-item-desc">Label nama marker di mobile kini mengikuti theme Studio, berada di sebelah kanan pin, dan ikut turun mulus bersama pin saat melewati time badge.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Shared Marker Popover</span>
                  <span class="changelog-item-desc">Popover penamaan marker dan styling-nya kini disatukan ke modul bersama untuk mobile dan desktop tanpa duplikasi markup.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.9.4 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.9.4</span>
                <span class="welcome-version-date">Dec 11, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Preview Cache &amp; Playback WebKit</span>
                  <span class="changelog-item-desc">Cold-cache kini memakai encoder JPEG hardware-accelerated, skip hashing konten saat playback, batas antrian GPU lebih ringan, serta throttle 120Hz ProMotion lebih stabil.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Instant Audio Prefetch</span>
                  <span class="changelog-item-desc">Waveform dan \`FishAudioScheduler\` kini berbagi \`AudioBuffer\` tanpa decode ganda, langsung prefetch saat load/tambah layer, dan deduplikasi pembacaan media paralel di Standalone.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Standalone Audio Playback Delay</span>
                  <span class="changelog-item-desc">\`AudioContext\` kini memakai \`latencyHint: 'interactive'\`, silent keep-alive untuk WKWebView (\`GPUProcess\`), pre-wake saat \`pointerdown\`/Space, re-anchor saat \`resume()\`, dan \`preload="auto"\` pada fallback \`&lt;audio&gt;\`.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Legacy Precomp 3D &amp; AO</span>
                  <span class="changelog-item-desc">Migrasi otomatis pengaturan Advance 3D, Ambient Occlusion, Environment Map, dan Motion Blur pada precomp proyek \`.ofts\` lama.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Effect Persistence on Load</span>
                  <span class="changelog-item-desc">Efek yang belum selesai dimuat tidak lagi hilang saat project dibuka dan otomatis dipulihkan dari snapshot.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.9.3 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.9.3</span>
                <span class="welcome-version-date">Dec 10, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">3D PNG Extrude &amp; Bevel</span>
                  <span class="changelog-item-desc">Dukungan extrude, multi-bevel, pilihan side color, dan 4-mode slot fill untuk layer gambar PNG.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Text Randomize &amp; Custom Fonts</span>
                  <span class="changelog-item-desc">Opsi randomize (position, rotation, displace) pada animasi teks In/Mid/Out serta import custom font global yang ikut tersimpan di project.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">MCP Client Bridge</span>
                  <span class="changelog-item-desc">Bridge client di Studio untuk integrasi MCP dengan aplikasi Standalone desktop.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Shared UI Modules</span>
                  <span class="changelog-item-desc">Modul Template Editor, Project Settings, dan Export kini dibagikan bersama antara \`editor.html\` dan \`desktop.html\`.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Tile &amp; Expressions</span>
                  <span class="changelog-item-desc">Perbaikan kebocoran tepi Tile saat digabung efek movement, perbaikan return pada ekspresi \`if/else\`, dan konfigurasi \`.assetsignore\` untuk \`js/storage/db.js\`.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.9.2 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.9.2</span>
                <span class="welcome-version-date">Dec 6, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Built-in 2D &amp; Advance 3D Text Presets + Full-Layer User Preset Saving (\`js/plugins/text/{clean_outline,caption_pill,retro_block,bevel_round,bevel_double,bevel_step}.js\`, \`js/editor/editor-layers.js\`, \`js/storage/db.js\`, \`editor.html\`, \`desktop.html\`)</span>
                  <span class="changelog-item-desc">Expanded Project Assets -&gt; Text with built-in 2D (\`Clean Outline\`, \`Caption Pill\`, \`Retro Block\`) and zero-bevel thin-extruded Advance 3D (\`3D Extrude\`, \`3D Gold\`, \`3D Chrome\`) presets rendered as live Canvas 2D and offscreen WebGL 3D \`&lt;canvas&gt;\` thumbnails. Selecting an Advance 3D preset automatically switches the active composition to \`Advance 3D\`, while the \`+\` card saves the entire selected text layer (typography, 3D bevels, PBR materials, animations, effects, and keyframes) into IndexedDB and \`localStorage\` with delete actions restricted to user-saved presets.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Unified Text In/Out Interpolation Curves (\`js/core/text-engine.js\`, \`js/core/fish3d-text.js\`, \`js/core/motion-blur-engine.js\`, \`js/media/preview-cache.js\`, \`editor.html\`, \`desktop.html\`)</span>
                  <span class="changelog-item-desc">Consolidated Text \`In\` and \`Out\` animation selectors into pure interpolation curves (\`None\`, \`Linear\`, \`Ease Out\`, \`Easy Ease\`, \`Overshoot\`, \`Bounce\`, \`Elastic\`, \`Glitch\`), removed implicit scale and opacity overrides when \`From\` / \`To\` offsets are \`0\`, hid inactive parameter rows when set to \`None\`, and added independent \`Out\` spring parameters (\`Decay\`, \`Frequency\`, \`Amplitude\`) for \`Bounce\`.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Default Advance 3D Light Orientation &amp; Procedural Studio Reflections (\`js/core/fishtool-engine.js\`)</span>
                  <span class="changelog-item-desc">Corrected the default Advance 3D key light Y direction for screen-Y-down coordinates so lighting illuminates 3D text from above rather than below, and added analytical studio reflections for metallic and glossy surfaces when no custom environment map is bound.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.9.1 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.9.1</span>
                <span class="welcome-version-date">Dec 6, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Unbounded Grid Action Viewport Across 2D, Multi-Effect &amp; 3D Layers (\`effects/grid_action.js\`, \`js/plugins/effects.js\`, \`js/core/fishtool-engine.js\`)</span>
                  <span class="changelog-item-desc">Mapped the full composition canvas through the inverse 2D context transform and expanded 3D and multi-effect offscreen bounds up to \`2048px\` per side so scattered, twisted, and 3D-rotated balls no longer clip at source layer boundaries.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.9.0 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.9.0</span>
                <span class="welcome-version-date">Dec 6, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Advance 3D Extruded &amp; Beveled Vector Text Engine (\`js/core/fish3d-text.js\`, \`js/core/text-engine.js\`, \`js/core/fishtool-engine.js\`, \`js/editor/editor-layers.js\`, \`js/editor/editor-3d-materials.js\`, \`js/editor/editor-inspector.js\`)</span>
                  <span class="changelog-item-desc">Added real-time WebGL VBO/VAO 3D text geometry powered by an exact linear-time 2D Euclidean Signed Distance Field (Felzenszwalb-Huttenlocher SDF), supporting multi-copy bevel stacks, selectable bevel profiles and sides, unified or split 4-face PBR material slots (Front, Bevel, Extrude, Back), and per-glyph 3D Text Animator (\`IN\` / \`MID\` / \`OUT\`) transforms, rotations, and depth-sorted opacity fades.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Transparent Alpha Video Export: HEVC RGBA &amp; Apple ProRes 4444 (\`js/media/hevc-alpha-muxer.js\`, \`js/media/ffmpeg-export-worker.js\`, \`js/media/fish-export-engine.js\`, \`js/editor/editor-export.js\`, \`editor.html\`, \`desktop.html\`)</span>
                  <span class="changelog-item-desc">Added an \`Export Transparency (RGBA)\` toggle and \`ProRes\` codec option to Video Export Settings. WebCodecs \`HEVC RGBA\` muxes dual base and alpha HEVC streams into a QuickTime \`.mov\` container (\`muxa\` brand, Annex-F multi-layer \`hvcC\` with \`AuxId=1\`, \`almo\` box, straight-alpha SEI, and GPU \`all-intra\` B-frame fallback), while \`ProRes\` runs off-main-thread inside a dedicated FFmpeg Web Worker (\`prores_aw\` 10-bit \`yuva444p10le\` ProRes 4444 with alpha and \`yuv422p10le\` ProRes 422 HQ when opaque) using zero-copy \`Transferable\` 32-bit RLE \`.tga\` frame buffers and instant worker cancellation.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">10 New GPU &amp; Procedural Modular Effects (\`effects/{ascii_art,digital_glitch,dither_diffusion,film_grain,find_edges,grid_action,halftone,kaleidoscope,pixelate,radial_blur}.js\`, \`effects/loader.js\`, \`effects/manifest.json\`)</span>
                  <span class="changelog-item-desc">Expanded the built-in open-source effects library from 70 to 80 effects with ASCII Art, Digital Glitch, Dither Diffusion, Film Grain, Find Edges, Grid Action, Halftone, Kaleidoscope, Pixelate, and Radial Blur, paired with WebP gallery thumbnails and automated schema checks.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Safe After Effects-Compatible Expression Sandbox (\`js/core/expression-sandbox.js\`, \`js/editor/editor-animation.js\`, \`scripts/test-suite.js\`)</span>
                  <span class="changelog-item-desc">Replaced \`new Function\` / \`eval\` expression evaluation with a zero-\`eval\` AST tokenizer, parser, and interpreter supporting AE expression APIs (\`wiggle\`, \`loopIn\`, \`loopOut\`, \`linear\`, \`ease\`, \`easeIn\`, \`easeOut\`, \`posterizeTime\`, \`valueAtTime\`, \`velocityAtTime\`, \`thisComp.layer()\`, \`effect()()\`, and vector math helpers) while blocking prototype and global sandbox escapes.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">12 Studio Color Themes &amp; Theme-Aware Interface Video Export (\`css/tokens/theme.css\`, \`index.html\`, \`editor.html\`, \`desktop.html\`, \`js/media/interface-export-renderer.js\`, \`js/ui/folderanim.js\`)</span>
                  <span class="changelog-item-desc">Expanded the flat token theme system to 12 themes (\`Default\`, \`AMOLED\`, \`AMOLED Matcha\`, \`Graphite\`, \`Matcha Tea\`, \`Mint Pop\`, \`Sky Candy\`, \`Lavender Night\`, \`Sakura Milk\`, \`Crimson Noir\`, \`Peach Glow\`, and \`Lemon Soda\`), synchronized active theme palettes into Interface Video Export, and bound modal/folder popup backdrops dynamically to \`--overlay-backdrop\`.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Transparent Canvas Checkerboard Backdrop (\`assets/checkerboard.svg\`, \`css/components/modal.css\`, \`css/layout/editor.css\`, \`js/editor/editor-canvas.js\`, \`js/media/preview-cache.js\`)</span>
                  <span class="changelog-item-desc">Added a theme-adaptive checkerboard backdrop behind \`#editor-preview-canvas\` when composition or precomposition background is set to \`transparent\`, while keeping the render \`&lt;canvas&gt;\` pure RGBA (\`alpha = 0\`) so checkerboard patterns never bake into PNG, WebP, or RGBA video exports.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">On-Demand Vendor Loader, Shared Modal Modules &amp; Cross-Platform Launchers (\`js/core/vendor-loader.js\`, \`js/ui/welcome-modal.js\`, \`js/ui/progress-modals.js\`, \`run.sh\`, \`run.command\`, \`OpenFishTools Studio.desktop\`, \`_headers\`, \`.gitattributes\`)</span>
                  <span class="changelog-item-desc">Extracted shared Welcome/Release Notes and Export/OFTS Progress modals out of individual HTML pages into single-source-of-truth modules, added lazy on-demand loading for \`JSZip\`, \`QRCode\`, \`FFmpeg\`, and \`ONNX\` runtimes, and added Linux/macOS launcher scripts alongside static security headers.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Shared WebGL Effect Context, \`outLayer\` Spill Expansion &amp; Scale-Invariant Parameters (\`js/plugins/effects.js\`, \`effects/{anamorphic_flare,camera_lens_blur,chromatic_aberration,deep_glow,glow_aura,haze_flare,optic_compensation,turbulent_displace,warp,wave_warp,wipe_jaws}.js\`)</span>
                  <span class="changelog-item-desc">Upgraded GPU effects to share \`FishEffects.getSharedWebGL2()\`, added \`outLayer\` dynamic bounding-box expansion (\`getExpandPadding\`) so glow, blur, warp, and flare effects spill past layer bounds without rectangular clipping, and normalized \`unitScale\` / \`bufferScale\` across Draft preview and high-resolution exports.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">MP4 Rotation Matrix (\`tkhd\`) &amp; Edit List (\`elst\`) Support in WebCodecs Decoder (\`js/media/video-decoder-worker.js\`, \`js/media/video-stream-manager.js\`, \`js/editor/editor-state.js\`)</span>
                  <span class="changelog-item-desc">Added binary \`mvhd\`, \`tkhd\` (0/90/180/270 degree rotation matrices), and \`elst\` media-time offset parsing in the MP4 demuxer so mobile portrait recordings decode with accurate orientation, dimensions, and start timestamps.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Bounded VRAM LRU &amp; IndexedDB Spill Cache for AI Video Background Removal (\`js/media/bg-removal-engine.js\`)</span>
                  <span class="changelog-item-desc">Capped hot in-memory video cutout \`ImageBitmap\` buffers (\`240\` desktop / \`90\` mobile) with automatic LRU eviction and asynchronous IndexedDB spill/rehydration to prevent GPU memory exhaustion on long clips.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Codec-First Export Settings UI, Direct Render Action &amp; Compact Editor Controls (\`editor.html\`, \`desktop.html\`, \`js/editor/editor-export.js\`, \`js/ui/elements/dropdown.js\`, \`css/components/{drawer,modal,switch}.css\`, \`css/layout/{editor,desktop}.css\`)</span>
                  <span class="changelog-item-desc">Reordered Video Export Settings (\`Video Codec\` -&gt; \`Transparency\` -&gt; \`Quality Preset\` -&gt; \`Audio\`), hid \`Quality Preset\` automatically when \`ProRes\` or \`Export Transparency (RGBA)\` is active, added direct \`Render\` buttons inside settings sub-panels, unified timeline and controller backgrounds, switched Layer Categories to a compact horizontal icon-left layout, and added body-portaled custom dropdown menus (\`FishDropdownPortal\`) to prevent overflow clipping.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Deterministic Project Loading Without Hardcoded Timeouts (\`editor.html\`, \`desktop.html\`, \`js/editor/editor-state.js\`, \`js/editor/editor-3d-materials.js\`)</span>
                  <span class="changelog-item-desc">Removed the hardcoded 4-second loading overlay timeout and synchronized overlay dismissal to wait for all editor scripts, stylesheets, fonts, modular effects, IndexedDB media hydration, decoded layer images, initial playhead video frames, audio waveforms, 3D models, PBR/environment textures, and the first painted composition frame.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">5-Stage Automated Test Suite &amp; Security Hardening (\`scripts/test-suite.js\`, \`scripts/static-scope-audit.js\`, \`server.js\`, \`_worker.js\`, \`functions/api/{project,share}.js\`)</span>
                  <span class="changelog-item-desc">Expanded \`npm test\` into a 5-stage verification suite covering syntax across 200 JS files, AST undeclared-reference auditing, effect/version synchronizers, HTML and shared-module integrity, expression sandbox escape prevention, MP4 rotation/edit-list unit tests, \`RES_MAP\` parity, HTML/XSS escaping, and strict loopback dev-endpoint access controls.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Legacy Service Worker &amp; PWA Install Banner (\`sw.js\`, \`manifest.webmanifest\`, \`js/app/pwa-install.js\`, \`index.html\`, \`js/app/main.js\`)</span>
                  <span class="changelog-item-desc">Removed offline Service Worker caching and PWA install prompts so studio updates load cleanly without stale cached assets.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Consistent Single-Layer 3D Ambient Occlusion &amp; Deep Glow When Static (\`js/core/fishtool-engine.js\`)</span>
                  <span class="changelog-item-desc">Added \`_aoSceneFbo\` and \`_runAOPostPass()\` support to single-layer 3D \`renderLayer()\` and forwarded \`bufferScale\` / \`unitScale\` into \`_applyDeepGlowScreenSpace()\`, fixing disappearing SSAO and overblown Deep Glow when Motion Blur is disabled or when 3D text/mesh animations rest at static poses without running extra shutter samples.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Tier 1 / Tier 2 Video Export &amp; FFmpeg Fallback Edge Cases (\`js/media/fish-export-engine.js\`, \`js/editor/editor-export.js\`)</span>
                  <span class="changelog-item-desc">Fixed \`probeEncoder\` timeout false negatives on 1080p60 hardware HEVC encoders, added automatic main-thread FFmpeg fallback if Web Worker initialization fails, allowed WebCodecs GPU video export to complete without audio when neither \`AudioEncoder\` nor \`FFmpeg\` is supported instead of failing into Tier 2, fixed \`OFTSNative.ffmpeg\` capability detection, and ensured \`window.isExporting\` resets cleanly on early exits.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.8.8 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.8.8</span>
                <span class="welcome-version-date">Dec 4, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Effects Are Finally Open Source (\`effects/*.js\`, \`effects/fluid_fish.js\`, \`effects/loader.js\`, \`scripts/sync-effects.js\`)</span>
                  <span class="changelog-item-desc">All 70 built-in effects are now released as plain, readable JavaScript files in \`effects/\` instead of being compiled and encrypted into \`effects/effects.wasm\`. Anyone can read, modify, fork, and contribute effects directly. \`Fluid Fish\` was ported from the Rust/WASM mesh solver to a pure JavaScript 28x28 mesh solver (Morph &amp; Genie) with pre-allocated buffers, with no behavior change.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Simplified Effects Pipeline (\`effects/loader.js\`, \`scripts/sync-effects.js\`, \`js/plugins/effects.js\`, \`js/editor/editor-effects.js\`, \`js/editor/editor-state.js\`, \`editor.html\`, \`desktop.html\`, \`tools/effect-thumb-generator.html\`)</span>
                  <span class="changelog-item-desc">\`effects/loader.js\` is back to a lightweight auto-loader (live \`/api/effects\` scan, \`effects/manifest.json\`, embedded fallback list). \`npm run sync:effects\` no longer needs Rust/\`cargo\` or a separate \`wasm\` crate. Effects are pre-warmed through the registry on project load.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Docs (\`README.md\`, \`CONTRIBUTING.md\`)</span>
                  <span class="changelog-item-desc">Updated to describe open source effects and removed the old fork/watermark policy.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">WASM Effects Bundle, Domain Guard &amp; Watermark (\`effects/effects.wasm\`, \`effects/backup/\`, \`assets/watermark.svg\`, \`js/plugins/effects.js\`)</span>
                  <span class="changelog-item-desc">Removed the encrypted \`effects.wasm\` bundle, the domain verification, and the anti-tamper watermark. Forks and self-hosted deployments now get all effects without watermarks.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.8.7 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.8.7</span>
                <span class="welcome-version-date">Dec 2, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Cross-Device Black Screen (WebGL Context Exhaustion &amp; Lost-Context Recovery) (\`js/plugins/effects.js\`, \`effects/effects.wasm\`, \`js/core/fishtool-engine.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.8.6 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.8.6</span>
                <span class="welcome-version-date">Nov 29, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Project Settings vs Per-Precomposition Settings (\`editor.html\`, \`desktop.html\`, \`css/components/modal.css\`, \`js/editor/editor-state.js\`, \`js/editor/editor-timeline-ops.js\`, \`js/editor/editor-canvas.js\`, \`js/core/fishtool-engine.js\`, \`js/editor/editor-3d-materials.js\`, \`js/storage/db.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Multi-Scale Bidirectional GPU Optical Flow &amp; Precomp-Level Interpolation (\`js/core/fishtool-engine.js\`, \`js/editor/editor-canvas.js\`, \`js/media/video-stream-manager.js\`, \`js/media/fish-export-engine.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Active Comp FPS &amp; Summary Sync (\`js/editor/editor-timeline-core.js\`, \`js/editor/editor-state.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.8.5 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.8.5</span>
                <span class="welcome-version-date">Nov 29, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Optical Flow / Frame Blend Engine Binding (\`js/media/videocomp-enggine.js\`, \`js/core/fishtool-engine.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.8.4 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.8.4</span>
                <span class="welcome-version-date">Nov 29, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">GPU Bidirectional Optical Flow &amp; Destination Project FPS Frame Interpolation (\`js/core/fishtool-engine.js\`, \`js/media/video-stream-manager.js\`, \`js/media/videocomp-enggine.js\`, \`js/media/fish-export-engine.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Time Remap Persistence on Save, Reload, Share Preset &amp; Copy/Paste (\`js/editor/editor-state.js\`, \`js/extensions/attributes-clipboard.js\`, \`js/editor/editor-canvas.js\`, \`js/storage/db.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.8.3 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.8.3</span>
                <span class="welcome-version-date">Nov 28, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Firefox WebCodecs MP4 Export &amp; avcC Sanitizer (\`js/media/fish-export-engine.js\`)</span>
                  <span class="changelog-item-desc">Fixed Firefox WebCodecs H.264 export corruption and black/skipped frames by switching Firefox frames to immutable RGBA \`Uint8Array\` snapshots (\`maxEncQueue = 1\`) and sanitizing malformed Gecko/OpenH264 \`avcC\` SPS/PPS NAL headers and reserved bits before MP4 muxing.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Deterministic 2-Tier Export Pipeline &amp; Quality Presets (\`js/media/fish-export-engine.js\`, \`js/editor/editor-export.js\`, \`editor.html\`, \`desktop.html\`, \`css/layout/editor.css\`)</span>
                  <span class="changelog-item-desc">Removed realtime \`MediaRecorder\` screen-recording fallback and promoted deterministic frame-by-frame \`FFmpeg.wasm\` directly to Tier 2, upgraded Tier 2 encoding (\`JPEG 0.95-0.98\`, H.264 High, \`veryfast\`/\`superfast\`, \`-bf 0\`, CRF \`21\`/\`18\`/\`16\`, removed \`-tune fastdecode\`), raised synchronized bitrate presets (\`Light\` 6.5 / \`Normal\` 11.5 / \`Detail\` 22.0 Mbps, \`80 Mbps\` cap), and added a subtle fallback notice below the export progress bar whenever \`FFmpeg.wasm\` is used.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.8.2 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.8.2</span>
                <span class="welcome-version-date">Nov 28, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Cross-Device Video Export Black Frames &amp; Android Frame Drops (\`js/media/fish-export-engine.js\`, \`js/media/videocomp-enggine.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.8.1 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.8.1</span>
                <span class="welcome-version-date">Nov 28, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Content-Addressed Frame Deduplication (\`js/media/preview-cache.js\`)</span>
                  <span class="changelog-item-desc">Added After Effects-style content-hash RAM cache deduplication (\`computeFrameContentHash\`, \`tryReuseFrameByContent\`, ref-counted \`_releaseEntry\`) so cut, duplicated, or looped precomps (including \`Collapse Transformations\` 3D precomps) reuse already-cached frames instantaneously with 0ms render and 0 extra RAM.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Lightweight Mobile-Friendly SSAO Pipeline &amp; Preset Rebalancing (\`js/core/fishtool-engine.js\`)</span>
                  <span class="changelog-item-desc">Forced half-resolution AO (\`vw &gt;&gt; 1, vh &gt;&gt; 1\`), switched bilateral blur to 5-tap (\`k = -2..2\`), introduced mobile &amp; playback-aware adaptive sample counts (\`8/6/4\` mobile, \`10/8/6\` desktop, capped at \`6\` during playback/scrubbing), skipped SSAO on flat 3D precomp quad batches with no 3D meshes, and rebalanced AO presets so \`Low\` matches prior \`High\` while \`Medium\` and \`High\` deliver progressively tighter, deeper contact occlusion.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Android Mobile GPU SSAO Blotches &amp; Depth Sampler Precision (\`js/core/fishtool-engine.js\`)</span>
                  <span class="changelog-item-desc">Added explicit \`precision highp sampler2D;\` and \`precision highp int;\` to \`AO_PASS_FS\`, \`AO_BLUR_FS\`, \`AO_COMP_FS\`, and \`FS_SOURCE\` (fixing 8-bit \`lowp\` depth truncation on ARM Mali / Qualcomm Adreno), added depth-adaptive AO bias, guarded \`pow(0.0, y)\` against mobile \`NaN\`, and fixed \`batch[bi].item\` lookup so SSAO stays active when Global Motion Blur is disabled.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.8.0 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.8.0</span>
                <span class="welcome-version-date">Nov 28, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Next-Gen WebCodecs Video Engine (\`js/media/video-decoder-worker.js\`, \`js/media/video-stream-manager.js\`, \`js/media/videocomp-enggine.js\`, \`js/media/preview-cache.js\`, \`js/media/bg-removal-engine.js\`, \`js/media/fish-export-engine.js\`)</span>
                  <span class="changelog-item-desc">Replaced the legacy frame-baking pipeline (\`frame-extractor.js\` removed) with a persistent WebCodecs sliding-window GOP streaming decoder featuring a continuous forward cursor, dedicated random-access seek decoder with 10ms fuzzy timestamp matching, directional LRU cache (\`180\` desktop / \`72\` mobile frames) with zero-GC lookups, Auto-Proxy (\`&gt;1080p\` desktop / \`&gt;720p\` mobile, full-res on export), \`warmAheadForLayers\` cache-boundary bridging, and direct \`ownCopy\` frame delivery for AI Background Removal and video export.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Shared Precomp Render Cache (\`js/editor/editor-canvas.js\`)</span>
                  <span class="changelog-item-desc">Added recursive content-signature caching (\`_sharedPrecompFrameCache\`, \`_getPrecompContentSig\`, \`_getSharedPrecompCanvas\`) so duplicated and nested precomps with identical inner content render once per frame (\`N× → 1×\`) while keeping edited copies isolated and bypassing \`collapseTransformations\`.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Media Pool Replace &amp; Full 3D Model Disposal (\`editor.html\`, \`desktop.html\`, \`js/editor/editor-media.js\`, \`js/editor/editor-3d-materials.js\`)</span>
                  <span class="changelog-item-desc">Added **Replace Media** (\`#btn-media-replace\`) to the Media Pool right-click/hold context menu for images, videos, audio, and 3D models. Replacing a 3D model updates all referencing layers (including inside precomps) while preserving transforms, keyframes, expressions, effects, and non-texture settings, resets material slots/textures to the new model, and fully disposes the old 3D model from GPU buffers, memory, texture caches, Media Pool, and IndexedDB.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Template Editor 3D Object &amp; Text Replacement (\`js/app/template-editor.js\`, \`css/panels/template-editor.css\`)</span>
                  <span class="changelog-item-desc">Extended Template Editor slot detection and replacement beyond images/videos to support **3D Model** slots (with full old-model disposal and preserved transforms/effects) and **Text** slots (with a live flat inline text editor panel that updates preview and timeline layers in real time).</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">AI Remove Background Progress &amp; WebCodecs Integration (\`js/media/bg-removal-engine.js\`, \`js/media/video-stream-manager.js\`)</span>
                  <span class="changelog-item-desc">Fixed AI background removal stalling at \`0%\` after removing frame baking by streaming frames on demand through \`VideoStreamManager\` with \`ownCopy: true\` and strict \`.close()\` lifecycle cleanup.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Interface Export Bookmark Button Tap Feedback (\`js/media/interface-export-renderer.js\`)</span>
                  <span class="changelog-item-desc">Removed \`beatHit\` (\`380ms\` post-landing bounce) from the Bookmark button fill state and tightened launch tap feedback to \`85ms\` so rapid beats render as crisp individual clicks instead of looking held down.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Default Layer Duration &amp; Playhead Insertion Timing (\`js/editor/editor-layers.js\`)</span>
                  <span class="changelog-item-desc">Fixed \`getSelectedLayerTiming()\` overriding \`currentProjectState.defaultDuration\` and playhead position with the selected or topmost layer's duration when creating new layers.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.7.5 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.7.5</span>
                <span class="welcome-version-date">Nov 28, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Editor Camera View Popover &amp; Blender-Style Camera Frustum Wireframes (\`editor.html\`, \`desktop.html\`, \`js/editor/editor-layers.js\`, \`js/editor/editor-canvas.js\`, \`js/core/canvas-overlay.js\`, \`css/components/popover.css\`, \`css/panels/transform-controller.css\`)</span>
                  <span class="changelog-item-desc">Added an editor-only virtual orbit camera popover using native \`.rotate-jogwheel\` controls (vertical Orbit X &amp; Zoom, center 2D Pan Pad, horizontal Orbit Y), preset dropdown (\`Active Camera\`, \`Front\`, \`Back\`, \`Left\`, \`Right\`, \`Top\`, \`Bottom\`, \`Custom\`), outline-to-filled camera trigger icon, and dynamic Blender-style multi-camera frustum wireframes reacting to focal length, zoom, and DOF without affecting video exports.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">After Effects-Style Timeline Beatmark Pins (\`js/editor/editor-timeline-core.js\`, \`css/layout/editor.css\`)</span>
                  <span class="changelog-item-desc">Replaced plain ruler beatmark lines with flat After Effects pentagon/shield pins that smoothly glide around the rounded bottom contour of \`#timeline-time-badge\`.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Interface Export Beatmark Fly-In Vector Morphing (\`js/media/interface-export-renderer.js\`)</span>
                  <span class="changelog-item-desc">Added parabolic Bookmark-to-After-Effects-Pin 7-vertex morphing animation launching from the controller bar Bookmark button to the timeline ruler playhead on each beat.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">True Native \`rem\` UI Scaling (\`css/</span>
                  <span class="changelog-item-desc">/*.css\`, \`index.html\`, \`editor.html\`, \`desktop.html\`, \`js/app/main.js\`, \`js/editor/editor-state.js\`, \`js/editor/editor-media.js\`, \`js/storage/db.js\`, \`js/ui/*.js\`, \`js/app/desktop.js\`)**: Migrated all 18 CSS files and inline HTML styles to native \`rem\` scaling (\`document.documentElement.style.fontSize\`), completely removing CSS \`zoom\`, \`html.is-scaled\`, and \`oftUiScaleFactor\` / \`__OFT_ZOOM\` coordinate workarounds while keeping \`1px\` borders, viewport units, pointer coordinates, and canvas resolution native.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Interface Export 1:1 Scale &amp; Smooth Horizontal Intro/Outro (\`js/media/interface-export-renderer.js\`)</span>
                  <span class="changelog-item-desc">Synced Portrait &amp; Landscape Interface Export scaling 1:1 with Editor UI Scale, simplified the export header to layer count + resolution/FPS, added unified offscreen UI shell fade-in/fade-out, and synchronized C² smootherstep pan/zoom for horizontal intro and outro transitions.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Global Popover Tail &amp; Controller Bar Polish (\`css/components/popover.css\`, \`css/layout/editor.css\`, \`js/ui/popover.js\`)</span>
                  <span class="changelog-item-desc">Fixed popover tail background inheritance, stacking order behind UI content, and outward-only \`clip-path\`, plus dedicated outline/filled Bookmark button and boxed Play button.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Detached Playback Timecode Glitch &amp; First-Play Imported Audio Silence (\`js/editor/editor-timeline-core.js\`, \`js/media/fish-audio-engine.js\`, \`js/media/fish-audio-scheduler.js\`, \`js/editor/editor-animation.js\`, \`js/editor/editor-media.js\`)</span>
                  <span class="changelog-item-desc">Fixed timecode flicker after scrubbing during playback and invalidated audio buffer caches immediately after importing audio so first-play outputs sound reliably.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.7.4 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.7.4</span>
                <span class="welcome-version-date">Nov 27, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Eliminated Post-Drag &amp; Pause-to-Play Micro-Freeze Stutters (\`js/editor/editor-state.js\`, \`js/storage/db.js\`, \`js/media/preview-cache.js\`, \`js/editor/editor-timeline-core.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.7.3 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.7.3</span>
                <span class="welcome-version-date">Nov 27, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Instant Local Media Pool Imports (\`js/editor/editor-media.js\`, \`js/editor/editor-3d-materials.js\`)</span>
                  <span class="changelog-item-desc">Added an in-memory fast path (\`renderMediaGrid(true)\`) so imported local Images, Videos, Audio, and 3D \`.zip\`/\`.fbx\`/\`.obj\` models appear immediately in the Project Pool without waiting for a full IndexedDB \`getProjectMedia\` round-trip, while metadata, thumbnails, and persistent storage continue in the background.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">3D \`.zip\`/\`.fbx\` Import Crash &amp; 120-Byte Project Size Bug (\`js/storage/db.js\`, \`js/editor/editor-3d-materials.js\`)</span>
                  <span class="changelog-item-desc">Stripped \`modelData\` (heavy geometry typed arrays, skeletal rigs, and base64 textures) from \`saveMetaToLocal()\` so 3D models are never \`JSON.stringify\`'d into \`localStorage\` (eliminating \`QuotaExceededError\`, severe lag, and reload crashes), and computed accurate \`modelRecord.size\` byte totals for Dashboard project size reporting.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Advance 3D Reflection Blackout / GPU Hang on Heavy FBX Meshes (\`js/core/fishtool-engine.js\`)</span>
                  <span class="changelog-item-desc">Rendered the Screen-Space Reflection pass at half resolution (\`vw &gt;&gt; 1\`, \`vh &gt;&gt; 1\`) with a lighter 16+3 raymarch to prevent GPU TDR / WebGL context loss, and prevented unlit metallic surfaces without an environment map from darkening sharply when Reflection is enabled.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.7.2 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.7.2</span>
                <span class="welcome-version-date">Nov 27, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Interface Video Export (\`js/media/interface-export-renderer.js\`, \`js/media/fish-export-engine.js\`, \`js/editor/editor-export.js\`, \`editor.html\`, \`desktop.html\`, \`css/layout/editor.css\`)</span>
                  <span class="changelog-item-desc">Added a new **Interface Video** export mode that renders the live composition inside a 1:1 \`editor.html\` UI mockup (Portrait 9:16 &amp; Landscape 16:9) following the user's UI scale, with live Play/Pause state, persistent-layer-aware timeline auto-scroll, \`Select All Layers\`, \`Show Keyframes\`, \`Show Active Wireframe\` (clipped to the Preview Stage Well), smooth \`In/Out Zoom\` (C² smootherstep + exponential scale synced to Beatmark 1 -&gt; Beatmark 2), After Effects-style map-pin beatmark drops (\`0.0ms\` impact sync), optional \`Interface Motion Blur\` (default off, synced with project Shutter Angle/Phase/Samples), and a live per-frame render preview in \`#editor-export-progress-overlay\`.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">WebCodecs Normal Quality Preset (\`js/media/fish-export-engine.js\`, \`js/editor/editor-export.js\`)</span>
                  <span class="changelog-item-desc">Tuned \`Normal\` preset quality-per-byte with \`latencyMode: 'quality'\` priority, Beat-Aware Smart GOP (\`4s\` max + beat/layer cut keyframes), and \`12.5 Mbps\` base VBR for cleaner output at compact file sizes.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Full-Container Timeline Pill Hitboxes (\`css/layout/editor.css\`, \`js/editor/editor-timeline-ops.js\`, \`js/editor/editor-timeline-core.js\`)</span>
                  <span class="changelog-item-desc">Unified left timeline pill sizing (\`34px × 100%\`) across Eye and Selection modes and expanded both the Eye toggle and Selection checkbox hit targets to the full pill container while preserving explicit Selection Mode on single-layer toggles.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Selection Mode Checkmark Contrast (\`css/layout/editor.css\`)</span>
                  <span class="changelog-item-desc">Fixed dark-on-dark checkmark rendering inside \`.timeline-layer-ctrl-pill.is-selected .timeline-layer-checkbox.is-selected\` by setting \`color: var(--color-primary) !important;\` (and \`var(--bg-canvas)\` fallback), ensuring crisp visibility in both dark and light themes.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.7.1 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.7.1</span>
                <span class="welcome-version-date">Nov 26, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Standalone Native App Integration (\`js/storage/db.js\`, \`js/media/fish-export-engine.js\`, \`js/editor/editor-state.js\`, \`js/app/main.js\`, \`effects/loader.js\`)</span>
                  <span class="changelog-item-desc">Added native \`window.OFTSNative\` support for the standalone desktop &amp; Android app, including local disk storage (bypassing browser sandbox quota), streamed direct-to-disk MP4 export, native FFmpeg acceleration, \`Ctrl+S\` project overwrite, and window title sync.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Studio Sage Default Theme (\`css/tokens/theme.css\`, \`js/app/main.js\`)</span>
                  <span class="changelog-item-desc">Added the \`Studio Sage\` theme matching the official logo palette (\`#212a1a\` / \`#9cb477\` / \`#c7dc9c\`) as the new default theme, while keeping \`Matcha Tea\` available in Theme Settings.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.7.0 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.7.0</span>
                <span class="welcome-version-date">Nov 25, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Advance 3D Rendering Engine (\`js/core/fishtool-engine.js\`, \`js/core/fish3d.js\`, \`js/editor/editor-state.js\`, \`editor.html\`, \`desktop.html\`)</span>
                  <span class="changelog-item-desc">Added a new **3D Engine** category in Project Settings with \`Classic 3D\` (default, pixel-identical) and \`Advance 3D\` modes, plus controls for **Ambient Occlusion** (\`Disabled\`, \`Low\`, \`Medium\`, \`High\`), **Shadow Quality** (\`Disabled\`, \`512px\`, \`1024px\`, \`2048px\`), **Environment** map selection, and **Enable Reflection**.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">3D Light Layers &amp; Live Viewport Gizmos (\`js/core/canvas-overlay.js\`, \`js/editor/editor-inspector.js\`, \`js/editor/editor-canvas.js\`)</span>
                  <span class="changelog-item-desc">Introduced \`Point Light\`, \`Sun Light\`, and \`Ambient Light\` control layers (up to 4 simultaneous lights per composition level with keyframeable position, rotation, color, intensity 0-500%, and radius), Blinn-Phong diffuse/specular shading, and theme-aware editor-only overlays excluded from export.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Real-Time SSAO, Shadow Mapping &amp; Screen-Space Reflections (\`js/core/fishtool-engine.js\`)</span>
                  <span class="changelog-item-desc">Added WebGL2 Screen-Space Ambient Occlusion (SSAO) with bilateral depth-aware blur, real-time 3×3 PCF depth shadow mapping for Sun and Point lights (supporting 3D shapes, imported 3D models, and alpha-cutout layers), and 2-pass WebGL2 Screen-Space Reflections (SSR) so glossy and metallic surfaces reflect neighboring 3D objects in real time.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Zero-Dependency 3D Model Importer &amp; FBX Skeletal Animation (\`js/core/fish3d-loader.js\`, \`js/editor/editor-3d-materials.js\`, \`js/editor/editor-media.js\`)</span>
                  <span class="changelog-item-desc">Added native \`.OBJ\` + \`.MTL\`, Binary/ASCII \`.FBX\` (node hierarchy, \`Skin\`/\`Cluster\` skeletal rigs, multi-clip animation with Quaternion SLERP), and \`.ZIP\` bundle import with automatic diffuse texture matching. Imported models appear in the Media Pool under a dedicated \`3D\` filter with 3D thumbnails, long-press delete, and \`Replace Selected 3D\`.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Per-Slot 3D Material Editor &amp; Built-In Environment Gallery (\`js/editor/editor-3d-materials.js\`, \`assets/environments/\`, \`css/components/popover.css\`)</span>
                  <span class="changelog-item-desc">Added multi-slot **Texture** inspector (\`Fill\`, \`Color\`, \`Image\`, \`Accepts Lights\`, \`Glossy\`, \`Metallic\`, \`Roughness\`, \`Diffuse\`, \`Specular\`, \`Env Reflection\`) with live shaded material preview spheres, plus a built-in gallery of 15 \`Basic 2K\` environment maps alongside custom Media Pool environments.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Tight 3D Model Wireframe &amp; Unified Panel Spacing (\`js/core/fish3d-loader.js\`, \`js/core/canvas-overlay.js\`, \`js/editor/editor-inspector.js\`, \`css/components/drawer.css\`, \`css/layout/desktop.css\`)</span>
                  <span class="changelog-item-desc">Imported 3D models use tight local-bounds wireframes with near-plane clipping protection and disabled on-canvas resize handles; hid inapplicable \`Edit Shape\` on 3D shapes and models; standardized desktop Project Assets panel padding and \`8px\` spacing across all tabs; made Camera Settings scrollable and balanced the Inspector action grid.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Direct Timeline Scrubbing &amp; Preview Cache Gating (\`js/editor/editor-timeline-core.js\`, \`js/editor/editor-state.js\`, \`js/editor/editor-canvas.js\`)</span>
                  <span class="changelog-item-desc">Removed timeline scroll momentum/inertia glide for crisp scrubbing, persisted the Play popup Cache toggle across sessions, and deferred RAM preview caching until 3D models, material slot textures, and environment maps finish loading.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">FBX Animation Gimbal Flip Spikes &amp; IndexedDB Reload Playback (\`js/core/fish3d-loader.js\`)</span>
                  <span class="changelog-item-desc">Replaced linear Euler interpolation on FBX rotation tracks with zero-GC Quaternion SLERP (preserving single-axis multi-turn spins) to eliminate brief 1-2 frame bone-whip glitches on baked animations, and hardened scratch buffer initialization when reloading saved 3D rigs from IndexedDB.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">3D Motion Blur Depth, Opacity &amp; SSAO Preservation (\`js/core/fishtool-engine.js\`, \`js/core/motion-blur-engine.js\`)</span>
                  <span class="changelog-item-desc">Fixed translucent artifacts on 3D meshes with motion blur via opaque offscreen FBO rendering, per-sample camera evaluation, and strided SSAO preservation.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Particle Engine &amp; Shatter Camera Zoom Scaling (\`effects/loader.js\`, \`js/editor/editor-animation.js\`)</span>
                  <span class="changelog-item-desc">Bridged inverse camera scale to \`cameraZoom\` so particle and shatter effects scale accurately with 3D camera zoom.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">3D Material Texture Readiness Race Condition (\`js/editor/editor-canvas.js\`, \`js/editor/editor-3d-materials.js\`)</span>
                  <span class="changelog-item-desc">Fixed readiness detection for \`slot.surfaceMode === 'media'\` and invalidated RAM preview cache once model \`mtex_*\` textures decode so reloaded 3D models always render with textures.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.6.13 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.6.13</span>
                <span class="welcome-version-date">Nov 5, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Organized Media Pool Toolbar &amp; Sub-Filter Pills (\`editor.html\`, \`desktop.html\`, \`css/components/drawer.css\`, \`css/layout/desktop.css\`, \`js/editor/editor-media.js\`)</span>
                  <span class="changelog-item-desc">Added quick category filter tabs (All, Videos, Photos, Audio, and Comps) with dynamic live item count badges that automatically update upon import or deletion. Comps tab dynamically reveals itself whenever precompositions exist in the project.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Quick Media Search Bar (\`editor.html\`, \`desktop.html\`, \`css/components/drawer.css\`, \`js/editor/editor-media.js\`)</span>
                  <span class="changelog-item-desc">Real-time client-side media search filtering by file name across both mobile and desktop panels, complete with search icon, clear button (\`×\`), and \`Escape\` keyboard shortcut.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Specialized Audio Tiles &amp; Duration Badges (\`css/components/drawer.css\`, \`js/editor/editor-media.js\`)</span>
                  <span class="changelog-item-desc">Audio assets now render as elegant dark-gradient cards featuring sound wave iconography, legible track titles, an \`AUD\` badge, and timestamped duration badges (\`m:ss\` or \`h:mm:ss\`). Videos display crisp thumbnails, \`VID\` badges, and duration badges.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Contextual Empty States for Media Pool (\`editor.html\`, \`desktop.html\`, \`css/components/drawer.css\`, \`js/editor/editor-media.js\`)</span>
                  <span class="changelog-item-desc">When an active category filter has no assets or search returns zero matches, informative empty states with contextual icons and friendly guidance are displayed instead of blank screens.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Desktop &amp; Mobile Media Panel Synchronization (\`css/layout/desktop.css\`, \`js/editor/editor-media.js\`)</span>
                  <span class="changelog-item-desc">Unified event delegation and bidirectional state synchronization between mobile bottom drawer and desktop left sidebar panels for seamless responsive workflow.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.6.12 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.6.12</span>
                <span class="welcome-version-date">Nov 5, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">H.265 (HEVC) Video Export with Hardware Probe (\`js/editor/editor-export.js\`, \`js/media/fish-export-engine.js\`, \`css/components/modal.css\`, \`editor.html\`, \`desktop.html\`)</span>
                  <span class="changelog-item-desc">Added Video Codec setting to Video Export dialog (\`H.264 (AVC)\` vs \`H.265 (HEVC)\`). Dynamically probes WebCodecs support via \`VideoEncoder.isConfigSupported\` (\`hvc1\` and \`hev1\` profiles) and gracefully disables the H.265 pill with an explanatory tooltip on browsers without hardware HEVC encoding (e.g. Firefox default). Configures \`Mp4Muxer\` with native \`hevc\` tracks and includes graceful runtime fallback to H.264.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Detached View Scrubbing During Playback (\`js/editor/editor-timeline-core.js\`, \`css/layout/editor.css\`)</span>
                  <span class="changelog-item-desc">Panning or scrubbing the timeline during active playback now seamlessly detaches the viewport from the playhead, allowing users to freely browse clips while audio/video playback continues uninterrupted. Re-centering re-locks focus instantly without delay.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Automatic Project Aspect Ratio Inheritance on Video Export (\`editor.html\`, \`desktop.html\`, \`js/editor/editor-export.js\`)</span>
                  <span class="changelog-item-desc">Removed the redundant Aspect Ratio selector grid from the Video Export dialog; video exports now strictly inherit the project's aspect ratio and dimensions from Project Settings.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">High-Efficiency H.265 Bitrate Presets (\`js/media/fish-export-engine.js\`, \`js/editor/editor-export.js\`)</span>
                  <span class="changelog-item-desc">Tuned \`computeExportVideoBitrate\` with a \`0.6\` multiplier for H.265 (~12 Mbps for 1080p Detail preset), achieving ~40% smaller file sizes with transparent visual quality. Realtime export file size estimation immediately updates when toggling codecs.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Compact Edge-to-Edge Batch Selection Drawer (\`css/layout/editor.css\`, \`editor.html\`, \`desktop.html\`)</span>
                  <span class="changelog-item-desc">Rebuilt the layer multi-selection drawer into a compact, full-width, icon-only action bar with automatic height and hidden text labels, preventing overlay clipping.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Sub-Pixel Timeline Ruler Alignment (\`css/layout/editor.css\`, \`editor.html\`, \`desktop.html\`)</span>
                  <span class="changelog-item-desc">Refactored the selection button in the ruler using absolute positioning and a clean dual-circle checkmark icon, eliminating ruler displacement and ensuring 0.0px needle precision.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Duplicate Playhead Lines on Detached Playback (\`js/editor/editor-timeline-core.js\`)</span>
                  <span class="changelog-item-desc">Unified the current time needle to prevent duplicate indicator lines when scrubbing while playback is active.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.6.11 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.6.11</span>
                <span class="welcome-version-date">Nov 1, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Extension Builder (\`extension-builder.html\`, \`extension-builder/\`, \`vendor/codemirror/\`)</span>
                  <span class="changelog-item-desc">New drag-and-drop page for building extensions without writing JS from scratch. Palette of \`ui.*\` components (section, text, button, input, textarea, switch, slider, segmented, grid, form row), a WYSIWYG canvas that renders through the real \`CardBuilder\` inside a 1:1 replica of the editor's Extensions panel (panel header + card header with plugin icon and name), Pointer-Events drag &amp; drop, pinch-zoom / two-finger pan / wheel zoom, undo / redo and autosave, an inspector generated from component schemas, and a theme-aware CodeMirror 6 script editor (Handler / Shared / Output tabs) with \`ctx.*\` autocomplete and a searchable SDK helper (\`sdk-manifest.js\`). Exports a plain \`Card({...})\` \`.js\` file for \`Studio/Extension/\` (with an embedded model comment so it can be re-imported). Mobile: floating Canvas / Preview bar, FAB that morphs into the Add element card, and one bottom drawer for Properties + Script; desktop: floating cards. Linked from the Extension modal next to Import .js.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Live Preview Embeds the Real Editor (\`extension-builder/js/live-preview.js\`)</span>
                  <span class="changelog-item-desc">The Preview view loads \`desktop.html\` (or \`editor.html\` below 900 px) in an iframe and injects the draft with \`CardBuilder.loadExtensionJS(code, false)\`, so buttons run against the editor's real \`ctx\`. Only the draft card is shown in the editor's Extensions panel. The draft is temporary: it is never saved to \`oft_custom_extensions\`, the draft's \`ctx.storage\` and the panel-open preference are restored, and the scratch project is deleted when the builder closes.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">\`Userscript\` Category (\`js/extensions/extension-manager.js\`, \`css/layout/layout.css\`)</span>
                  <span class="changelog-item-desc">Imported \`.js\` extensions are listed with a \`Userscript\` badge instead of \`Built-in\` and get a one-click delete button (red border); built-in cards never show it.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">\`CardBuilder.mount(def, host, ctx?)\` (\`js/ui/elements/card-builder.js\`)</span>
                  <span class="changelog-item-desc">Renders a card definition into any host with an optional sandbox \`ctx\`.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Richer Extension SDK (\`js/ui/elements/card-builder.js\`)</span>
                  <span class="changelog-item-desc">\`ctx.timeline.getBeatmarks(layer)\`, \`getFps()\`, \`getPps()\`, \`getPlayhead()\`, \`ctx.toast()\`, \`ctx.project.commit(reason, layersToInvalidate)\`, and a \`getDimensions()\` result usable with both object and array destructuring.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Test Suite Covers the Builder (\`scripts/test-suite.js\`, \`scripts/static-scope-audit.js\`)</span>
                  <span class="changelog-item-desc">\`extension-builder/\` JS and \`extension-builder.html\` are now syntax-checked, scope-audited (0 undeclared references) and structure-checked.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">\`ctx.timeline.getBeatmarks is not a function\` (Beat Effects)</span>
                  <span class="changelog-item-desc">The SDK names used by extensions now exist on \`ctx\`.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Unstyled \`ui.text\` Variants (\`css/panels/extensions.css\`)</span>
                  <span class="changelog-item-desc">\`label\` and \`hint\` variants now have styles.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Sticky Note Clipboard Rejection (\`Extension/sticky_note.js\`)</span>
                  <span class="changelog-item-desc">A blocked clipboard write no longer raises an unhandled promise rejection and shows a toast instead.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Accessibility (\`extension-builder/\`, \`js/ui/elements/card-builder.js\`)</span>
                  <span class="changelog-item-desc">Pinch-zoom no longer disabled, decorative icons are \`aria-hidden\`, icon buttons have labels, tabs expose \`role="tab"\` / \`aria-selected\`, canvas components are keyboard operable (Enter / Space select, Alt+arrows move, Ctrl/Cmd+D duplicate), text contrast raised to ≥ 4.5:1 and control borders to ≥ 3:1 across all six themes, 44 px touch targets on touch screens, and a visible \`:focus-visible\` ring.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.6.10 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.6.10</span>
                <span class="welcome-version-date">Oct 31, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Texture Flux Background Fill Effect &amp; Automated WASM Bundle Compilation (\`effects/backup/texture_flux.js\`, \`effects/effects.wasm\`, \`effects/manifest.json\`, \`effects/loader.js\`, \`scripts/sync-effects.js\`, \`js/media/frame-extractor.js\`)</span>
                  <span class="changelog-item-desc">Added \`Texture Flux\` (\`id: 'texture-flux'\`) under the \`background\` category, synthesizing animated multi-octave swirling turbulence (\`Flux Scale\`, \`Flux Speed\`, \`Flux Color 1\`, \`Flux Color 2\`, \`Roughness\`, \`Opacity\`, \`Blend\`) directly as a full layer/alpha fill without the outer outline ring of \`Solid Aura (Flux)\`. Integrated automatic SplitMix64 encryption and \`effects.wasm\` compilation into \`scripts/sync-effects.js\` so \`npm run sync:effects\` and \`npm test\` automatically rebuild \`effects/effects.wasm\` whenever effects are added or modified.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Web Audio Clip Scheduler (default-enabled) (\`js/media/fish-audio-scheduler.js\`, \`js/media/fish-audio-engine.js\`, \`js/editor/editor-timeline-core.js\`, \`js/media/fish-export-engine.js\`, \`editor.html\`, \`desktop.html\`)</span>
                  <span class="changelog-item-desc">\`FishAudioScheduler\` decodes each audio / video clip's audio once into an \`AudioBuffer\` (sequential decode queue, LRU memory budget 640 MB desktop / 192 MB mobile) and plays it with an \`AudioBufferSourceNode\` scheduled on the \`AudioContext\` clock (250 ms tick, 2 s lookahead). The same clock (output-latency compensated) drives the playhead during cached playback, so picture (\`VideoFrameExtractor\` frames rendered at timeline time) and sound share one sample-accurate clock and cannot drift; loop / seek simply reschedule sources instead of seeking media elements. Supports root and nested \`precomp\` clips (with parent window clamping, source offset, speed, and gain scaling), reverse playback (\`speed &lt; 0\` via cached sample-reversed \`AudioBuffer\`), time remap (\`speedMode === 'time_remap'\` on layer or parent precomp) and speed keyframes (\`keyframes.speed\`) via \`playbackRate\` automation, volume keyframes / expressions via \`GainNode\` automation, and per-voice Web Audio effect chains (\`reverb\`, \`delay\` on clip and parent precomp). Enabled by default (\`localStorage.setItem('oft_audio_engine', 'legacy')\` to force legacy element engine).</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Playback Lag From Per-Tick Media Lookups (\`js/editor/editor-media.js\`)</span>
                  <span class="changelog-item-desc">\`getOrLoadLayerMedia\` runs on every playback tick and triggered \`VideoFrameExtractor.extractLayerRange\`, which begins with an IndexedDB \`getProjectMedia()\` query, 60-120 times per second even when every frame was cached. Requests are now throttled per layer (once per 1.5 s, never while one is in flight).</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Stutter After Loop / Seek (\`js/editor/editor-timeline-core.js\`)</span>
                  <span class="changelog-item-desc">The playhead no longer hard-snaps to the media element audio clock (which stalls after every seek); wall-clock drives motion and audio pulls it gently, with a 450 ms settle window after play / loop.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Export Dimension Fallback (\`js/editor/editor-export.js\`)</span>
                  <span class="changelog-item-desc">MediaRecorder bitrate now uses the already-resolved composition dimensions instead of a hardcoded \`1080p\` / \`16:9\` fallback.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.6.9 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.6.9</span>
                <span class="welcome-version-date">Oct 31, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Adaptive Export Bitrate &amp; H.264 High Profile (\`js/media/fish-export-engine.js\`, \`js/editor/editor-export.js\`)</span>
                  <span class="changelog-item-desc">Replaced fixed 16 / 25 / 50 Mbps export bitrates with \`computeExportVideoBitrate\`, which scales with resolution and frame rate (1080p30 targets: Light 6, Normal 10, Detail 20 Mbps; clamped 2-100 Mbps). All presets now use VBR (Detail CBR removed), H.264 High profile is probed first (then Main / Baseline / VP9), and the H.264 level is chosen by pixel rate (4.2 / 5.1 / 5.2). Export files are typically 40-60% smaller with no visible quality loss.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Playback Lookahead in Browser Idle Time (\`js/media/preview-cache.js\`, \`js/editor/editor-canvas.js\`)</span>
                  <span class="changelog-item-desc">Playback lookahead no longer renders uncached frames synchronously inside the \`requestAnimationFrame\` tick. It runs via \`requestIdleCallback\` only when the measured render cost fits the remaining idle budget, eliminating periodic stutter while the cache bar extends ahead.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Playback Hot-Path Cost (\`js/media/preview-cache.js\`)</span>
                  <span class="changelog-item-desc">Occupancy checks are throttled (skipped during playback), \`isAudioOnlyComposition\` and \`getBakingTimeRanges\` are memoized during playback, audio-only frames count as cached so idle / lookahead workers stop when the bar is full, and ruler repaint during playback is throttled to 250 ms.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Measured Slow-Mo Audio Sync (\`js/editor/editor-timeline-core.js\`, \`js/media/videocomp-enggine.js\`)</span>
                  <span class="changelog-item-desc">Audio rate now follows the timeline's real achieved speed (0.05 steps, 120 ms hold, down to 0.25x) with closed-loop drift trimming during slow-mo, and the master audio clock is released when not slaved so drift correction always applies.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Direct O(1) Audio-Only Span Caching (\`js/media/preview-cache.js\`)</span>
                  <span class="changelog-item-desc">Genuine audio-only regions (e.g. the right-hand tail after all visual layers end) are cached instantly and painted green on the ruler, with a 1.5-frame safety margin so photo boundaries, cut seams and fades are never treated as audio-only.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Missing Layers After Refresh (\`js/editor/editor-canvas.js\`, \`js/editor/editor-media.js\`)</span>
                  <span class="changelog-item-desc">Layers skipped because their media was not decoded yet are now redrawn automatically (bounded retry), broken / never-hydrated image entries self-heal instead of staying cached, and image load invalidates the cache of every layer sharing the same media.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Cut / Trim Frame Seams (\`js/editor/editor-timeline-ops.js\`, \`js/editor/editor-canvas.js\`)</span>
                  <span class="changelog-item-desc">Cuts use the exact frame-quantized playhead time, trim snapping uses the snap target's exact seconds, and layer activity checks tolerate float noise, preventing 1-frame gaps or drops at split points and beatmarks.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Idle Cache Crash (\`js/media/preview-cache.js\`)</span>
                  <span class="changelog-item-desc">Fixed a call to a non-existent \`scheduleRulerUpdate\` method that threw a \`TypeError\` and aborted idle / prune steps.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.6.8 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.6.8</span>
                <span class="welcome-version-date">Oct 27, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">After Effects Photographic Exposure Calibration (\`effects/exposure_gamma.js\`, \`effects/loader.js\`)</span>
                  <span class="changelog-item-desc">Fixed severe discontinuity and non-monotonic brightness curve in the Exposure / Gamma effect. Removed the arbitrary \`abs(exposure) &gt; 20 ? exposure / 50\` step condition that previously caused 0-1 to explode by 200% and values above 20 to drop by ~800,000x back to near-normal. Standardized slider to After Effects EV Stops (\`min: -5, max: 5, step: 0.1, decimals: 2, unit: 'EV'\`), enabling smooth, precise jog wheel scrubbing and fine-grain decimal tuning for beat flash keyframing.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.6.7 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.6.7</span>
                <span class="welcome-version-date">Oct 26, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Temporal Occupancy Partitioning &amp; Void Realtime Bypass (\`js/media/preview-cache.js\`, \`js/editor/editor-canvas.js\`)</span>
                  <span class="changelog-item-desc">Implemented Algoritma 5 (Temporal Occupancy Partitioning + Realtime Bypass) in \`PreviewCacheManager\`. Automatically partitions timeline durations into active visual intervals and void (empty / audio-only) spans via \`rebuildOccupancyIntervals\`. Completely bypasses idle caching loops on void spans, eliminating browser freezes and saving up to ~26 GB of GPU VRAM on mixed audio/visual projects. Void spans provide O(1) virtual cache hits (\`hasFrame\` and \`getFrame\`) using a shared background canvas, and timeline ruler cache bars for empty spans fill green instantly with a single \`ctx.fillRect\`.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">True After Effects Live Precompose Architecture &amp; Transform Isolation (\`js/media/videocomp-enggine.js\`, \`js/media/frame-extractor.js\`, \`js/media/preview-cache.js\`, \`js/editor/editor-canvas.js\`)</span>
                  <span class="changelog-item-desc">Eliminated precomposition frame baking completely in favor of live dynamic evaluation via \`renderPrecompToCanvas\` and \`resolvePrecompElement\`. Outer precomp container transform changes (position, scale, rotation) are isolated from inner layer buffers, preventing unnecessary buffer clears and playback stalls.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Strict Project Resolution Validation &amp; Toast Errors (\`js/editor/editor-state.js\`)</span>
                  <span class="changelog-item-desc">Eliminated silent fallback masking on invalid project resolutions, triggering explicit error toasts (\`window.showToast\`) whenever an unrecognized resolution or aspect ratio is supplied.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Test Runner Process Exit (\`scripts/verify-videocomp-and-cache.js\`)</span>
                  <span class="changelog-item-desc">Ensured background verification suites terminate cleanly with \`process.exit(0)\` upon passing 100% of functional tests.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.6.6 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.6.6</span>
                <span class="welcome-version-date">Oct 26, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Dual Blur Beat Effect &amp; Mobile 2-Second Hold Support (\`Extension/beat_effects.jsx\`, \`js/extensions/extension-manager.js\`, \`js/ui/elements/card-builder.js\`, \`js/extensions/JSX-Translator.js\`, \`js/extensions/openfishtools-controller.js\`, \`js/editor/editor-extension-bridge.js\`, \`js/extensions/fishtools-adapter.js\`)</span>
                  <span class="changelog-item-desc">Updated the Beat Effects extension card to support dual blur modes on the \`BLUR\` tool button: left-click applies Fast Box Blur (\`fast-box-blur\`), while right-click applies Camera Lens Blur (\`camera-lens-blur\`). Added long-press detection (2 seconds / 2000ms hold with optional haptic vibration) in \`card-builder.js\` for touch/mobile devices to trigger the secondary contextmenu action seamlessly without requiring a physical mouse.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Exposure-Like Beat Blur Decay &amp; Calibrated Amplitude (\`js/extensions/JSX-Translator.js\`, \`js/extensions/openfishtools-controller.js\`, \`js/editor/editor-extension-bridge.js\`)</span>
                  <span class="changelog-item-desc">Calibrated blur beat expression behavior to match Exposure Flash (\`EXPO\`), removing the artificial \`t &lt;= 0.5s\` cutoff and tuning default \`Decay\` to \`5.0\` so each beatmark flashes instantly and decays smoothly towards the next marker. Reduced default \`Amp\` from 10-50 px down to a subtle 4 px for Fast Box Blur and 2.5 px for Camera Lens Blur.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Precompose Baking Performance &amp; Event Loop Macro-Yielding (\`js/media/frame-extractor.js\`, \`js/media/preview-cache.js\`)</span>
                  <span class="changelog-item-desc">Eliminated browser "Not Responding" tab freezes during precompose baking by replacing zero-delay microtask yields with guaranteed 5-8ms macro-yields (10-14ms on mobile) between frames and batches, expanding the lightweight precomp threshold from 8 to 24 layers so non-video precomps render live at 0ms without baking, batch-filling static hold intervals in O(1) time, and throttling progress listeners and \`pruneBakingFrames\` cache scans to avoid event loop choking.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Baking Range Cache Protection &amp; Invalidation (\`js/media/preview-cache.js\`, \`js/media/frame-extractor.js\`, \`js/editor/editor-canvas.js\`)</span>
                  <span class="changelog-item-desc">Guarded the preview cache manager against caching frames within active baking time ranges, properly mapped nested video bounds within precompositions, and ensured cache cleanup immediately prunes frames when trimming layer in/out points or adjusting duration.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.6.5 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.6.5</span>
                <span class="welcome-version-date">Oct 25, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Video-to-Audio Conversion Placeholder Slot &amp; Progress Bar (\`js/editor/editor-media.js\`, \`js/editor/editor-timeline-ops.js\`, \`css/components/drawer.css\`, \`css/layout/editor.css\`)</span>
                  <span class="changelog-item-desc">Added an immediate empty placeholder slot/track that acts as a real-time progress bar with a centered percentage badge (\`0%\`-\`100%\`) whenever converting video to MP3 in the Media Pool or extracting audio from a video clip on the timeline, before smoothly transforming into the final audio item.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Zero-Drop 60fps RAM Preview Playback &amp; Async Lookahead Caching (\`js/editor/editor-timeline-core.js\`, \`js/editor/editor-canvas.js\`, \`js/media/preview-cache.js\`, \`js/media/frame-extractor.js\`, \`js/media/videocomp-enggine.js\`)</span>
                  <span class="changelog-item-desc">Eliminated synchronous \`createImageBitmap\` stalls during active playback by keeping displayed frames on fast main-canvas GPU blits while offloading bitmap creation and \`f+1..f+4\` lookahead pre-baking to asynchronous microtasks, plus pausing background video frame extraction while \`isPlaying\` is active so playback stays at 1.0x real-time speed without dropping frames.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Sequential Innermost-First Precompose Baking &amp; Smart 3-Tier Fast-Path (\`js/media/frame-extractor.js\`, \`js/media/videocomp-enggine.js\`, \`js/editor/editor-canvas.js\`)</span>
                  <span class="changelog-item-desc">Rebuilt Precompose (\`precomp\`) frame extraction with strict 1-by-1 innermost-child-first queuing (\`_precompExtractionQueue\`, \`_waitForLayerExtractionDone\`) and a smart 3-tier complexity analyzer (\`_analyzePrecompComplexity\`): \`static\` precomps render 1 shared \`ImageBitmap\` in \`&lt;2ms\`, \`lightweight\` animated precomps (transform/opacity/camera/text animations on non-video layers) bypass frame baking completely (\`0ms\`, \`_lightweightFastPath = true\`) for instant live canvas rendering, and \`heavy\` precomps reuse cached static hold frames outside active keyframe intervals.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Removed UI Browser History Stack Pollution (\`js/ui/drawer.js\`, \`js/ui/modal.js\`, \`js/ui/popover.js\`, \`js/ui/context-menu.js\`, \`js/ui/folderanim.js\`, \`js/editor/editor-inspector.js\`, \`js/editor/editor-timeline-ops.js\`, \`js/editor/editor-export.js\`, \`js/app/template-editor.js\`, \`js/app/main.js\`)</span>
                  <span class="changelog-item-desc">Removed all \`history.pushState\`, \`history.replaceState\`, \`history.back()\`, and \`popstate\` UI state listeners across drawers, modals, popovers, context menus, inspector subviews, folders, precompose navigation, and export overlays so browser "Go Back" navigates cleanly without stepping through UI states.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.6.4 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.6.4</span>
                <span class="welcome-version-date">Oct 24, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Multi-Layer Save as Element &amp; Playhead-Exact Copy/Paste/Import (\`editor.html\`, \`js/editor/editor-timeline-ops.js\`, \`js/editor/editor-effects.js\`, \`js/storage/db.js\`)</span>
                  <span class="changelog-item-desc">Enabled saving multiple selected layers (including Select All) as a reusable Element template via \`#popover-btn-save-element\` and \`#btn-batch-float-save-element\`, while preserving 100% exact playhead-relative offset (\`anchorSec\`), layer stacking order, \`parentId\` hierarchy, and keyframe timing during Copy/Paste and Save/Import Element.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Always Mobile Layout Switch (\`index.html\`, \`editor.html\`, \`js/app/main.js\`, \`js/editor/editor-state.js\`, \`js/editor/editor-timeline-core.js\`, \`css/layout/editor.css\`)</span>
                  <span class="changelog-item-desc">Added an "Always Mobile" toggle switch (\`#settings-always-mobile-switch\`) in the \`index.html\` Settings modal (\`EDITOR LAYOUT\` section). When enabled, opening projects routes to \`editor.html\` and enforces the stacked mobile layout (\`html.force-mobile-view\`, preview on top, timeline below, horizontal \`#preview-split-handle\` resizer active, and side-by-side split disabled) even on large screens (\`&gt; 600px\`). Persists bidirectionally across \`localStorage\` (\`oft_always_mobile\`, \`oft_tablet_split_view\`) and IndexedDB (\`FishDatabase\` \`settings.config\`).</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Clean All Beatmarks Button (\`editor.html\`, \`desktop.html\`, \`js/editor/editor-layers.js\`, \`js/app/desktop.js\`)</span>
                  <span class="changelog-item-desc">Added a dedicated "Clean All Beatmarks" button (\`#btn-beatmark-clean-all\`) with \`delete_sweep\` icon in the beatmark drawer/inspector panel next to the remove beatmark button. Clicking it removes all beatmarks and marker names with an undo/redo history snapshot, live ruler refresh, and toast confirmation.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">NLE-Based Timeline Audio Synchronization (\`js/editor/editor-timeline-core.js\`, \`js/media/fish-audio-engine.js\`, \`js/media/videocomp-enggine.js\`)</span>
                  <span class="changelog-item-desc">Converted timeline playback to a deterministic NLE master transport clock where all active \`&lt;audio&gt;\` and \`&lt;video&gt;\` tracks strictly slave to the timeline playhead (\`nextSec\`). Removed the 220ms/250ms startup mute delay in \`FishAudioEngine.syncPlayback\`, reduced parked audio pre-seek debounce to 16ms (\`scheduleParkAudio\`), and tightened \`VideoCompEngine.correctPlaybackDrift\` from \`2.5s\` to \`85ms\` with smooth proportional playbackRate micro-steering (\`0.92x-1.08x\`) for \`&lt; 15ms\` phase-locked sync without free-running audio delay.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">OS &amp; Mobile Media Player Notification Suppression (\`js/media/fish-audio-engine.js\`, \`js/editor/editor-media.js\`, \`js/editor/editor-timeline-core.js\`)</span>
                  <span class="changelog-item-desc">Suppressed browser/OS Media Session integration (\`navigator.mediaSession.playbackState = 'none'\`, \`metadata = null\`, cleared action handlers, and \`disableRemotePlayback\`/\`playsinline\` attributes on all audio elements) so playing the timeline in Studio does not spawn external music player popups or lockscreen/notification shade media widgets across PC (Firefox, Chrome) and mobile devices.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Multi-Layer Drag Keyframe Shift (\`js/editor/editor-timeline-ops.js\`, \`js/app/desktop.js\`)</span>
                  <span class="changelog-item-desc">Fixed \`multiDragLayers\` initialization in \`onClipPointerDown\` cloning \`l.keyframes\` (each individual selected layer's own keyframes) instead of \`layer.keyframes\` (the primary clicked layer), and added live frame-quantized keyframe shifting and marker re-rendering during multi-layer dragging across both Mobile/Always Mobile and Desktop timelines.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Always Mobile Preview Resize Handle Position (\`css/layout/editor.css\`)</span>
                  <span class="changelog-item-desc">Added \`position: relative\` to \`.editor-controller\` in \`@media (min-width: 601px)\` and \`html.force-mobile-view .editor-controller\` so \`#preview-split-handle\` remains anchored on the border between the preview canvas and controller bar instead of jumping to the top header bar on screens \`&gt; 600px\`.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Beatmark FPS Alignment &amp; Navigation Loop Fix (\`js/editor/editor-timeline-core.js\`, \`js/app/desktop.js\`, \`js/editor/editor-layers.js\`)</span>
                  <span class="changelog-item-desc">Fixed beatmark addition, dragging, and detection to strictly quantize beatmark timestamps to the project's exact FPS frame boundaries (\`Math.round(sec * fps) / fps\`) with dynamic half-frame tolerance (\`0.5 / fps\`), preventing playhead from falling off-frame or getting trapped when navigating forward or backward between beatmarks. Re-quantizes and deduplicates existing beatmarks when changing project FPS in \`setTimelineFps\`.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.6.3 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.6.3</span>
                <span class="welcome-version-date">Oct 20, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Direct On-Canvas Vector &amp; Corner Roundness Controls (\`js/core/canvas-overlay.js\`, \`js/editor/editor-canvas.js\`, \`js/editor/editor-layers.js\`)</span>
                  <span class="changelog-item-desc">Added interactive on-canvas Corner Roundness handles for roundable shapes and media layers, plus direct on-canvas Vector Path editing (moving anchor points, dragging symmetric or independent \`in\`/\`out\` Bézier curve handles, clicking/dragging segments or \`+\` midpoints to subdivide/bend, and clicking/dragging on the canvas in \`+ NEW\` mode to place points).</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Instant Curve Mode Auto-Rounding (\`js/plugins/shapes/vector.js\`, \`js/editor/editor-layers.js\`, \`js/editor/editor-canvas.js\`)</span>
                  <span class="changelog-item-desc">Implemented \`ensureVectorPointAutoCurve()\` so activating Curve Mode (\`#btn-vector-tool-curve\`) or selecting a sharp vector node in Curve Mode immediately generates smooth Catmull-Rom / bisector Bézier handles and rounds the corner without requiring a manual touchpad drag first.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Fill Media Fit Modes (\`Stretch\`, \`Fit\`, \`Fill\`) (\`desktop.html\`, \`editor.html\`, \`js/editor/editor-media.js\`, \`js/editor/editor-canvas.js\`, \`css/panels/transform-controller.css\`, \`css/layout/desktop.css\`)</span>
                  <span class="changelog-item-desc">Added a compact \`Stretch\`, \`Fit\`, and \`Fill\` segmented control inside the Fill -&gt; Media panel across both Desktop and Mobile Editor. Media replacements and shape/vector media fills default to \`Fill\` (aspect-ratio-preserving cover crop) so replacing photos or videos never stretches the image.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Native Vector Icon Glyph in \`fticons\` Font (\`fticons/fticons.woff2\`, \`fticons/fticons.ttf\`, \`fticons/fticons.svg\`, \`fticons/fticons.css\`, \`desktop.html\`, \`editor.html\`)</span>
                  <span class="changelog-item-desc">Designed and compiled a dedicated Bézier curve &amp; handle vector glyph (\`\\ea4f\`, \`.fti-vector-shape\`) into \`fticons.woff2\` and replaced inline SVG vector icons across Desktop and Mobile Editor.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Unbounded Vector Canvas Rendering &amp; Tight Wireframe Bounds (\`js/editor/editor-canvas.js\`, \`js/editor/editor-inspector.js\`)</span>
                  <span class="changelog-item-desc">Removed fixed canvas clipping boundaries for vector shape layers via dynamic buffer expansion (\`_vectorCanvasMult\`) and implemented \`computeVectorPathTightBounds()\` (sampling cubic Bézier segments and stroke width) so selection wireframes, handles, and hit-testing track the exact vector geometry.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Desktop Vector Stroke Settings Panel Precision (\`css/components/drawer.css\`, \`css/layout/desktop.css\`)</span>
                  <span class="changelog-item-desc">Unified row heights (\`28px\` on Desktop, \`30px\` on Mobile), full-width column sizing, \`1px solid var(--border-subtle)\` borders, and top-aligned card layout across \`Stroke\`, \`Rounded\`, and \`Color\` controls in \`#pane-vector-stroke\`.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Desktop Toolbar &amp; Inspector Icon Centering (\`css/layout/desktop.css\`, \`fticons/fticons.css\`)</span>
                  <span class="changelog-item-desc">Normalized \`i[class^="fti-"]\` flex centering, line-height, and button padding across Desktop toolbars and inspector buttons to eliminate icon offset.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.6.2 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.6.2</span>
                <span class="welcome-version-date">Oct 18, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Professional Domain-Categorized Directory Structure (\`js/\`, \`css/\`, \`vendor/\`)</span>
                  <span class="changelog-item-desc">Reorganized all JavaScript, CSS, and vendor files into structured domain subdirectories (\`js/app/\`, \`js/core/\`, \`js/media/\`, \`js/editor/\`, \`js/extensions/\`, \`js/ui/\`, \`js/plugins/\`, \`js/storage/\`, \`css/tokens/\`, \`css/layout/\`, \`css/components/\`, \`css/panels/\`, \`css/fixes/\`, and \`vendor/\`) and updated all asset, worker, and script paths across \`index.html\`, \`editor.html\`, \`desktop.html\`, \`privacy.html\`, and \`terms.html\`.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Runtime Canvas &amp; Timeline Performance Optimization (\`js/editor/editor-canvas.js\`, \`js/editor/editor-timeline-ops.js\`, \`js/editor/editor-media.js\`, \`js/editor/editor-state.js\`)</span>
                  <span class="changelog-item-desc">Implemented \`requestAnimationFrame\` canvas render coalescing (\`redrawComposition\`), pre-allocated zero-GC scratch arrays/sets in \`renderCanvasFrame\`, reflow suppression guards during timeline playback/scrubbing/panning, \`{ passive: true }\` high-frequency event listeners, an Object URL lifecycle registry (\`_studioObjectUrls\`), GPU buffer release on layer teardown (\`releaseLayerMediaElement\`), and centralized editor cleanup (\`teardownEditor\`).</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Asynchronous WASM Effects Loader (\`effects/loader.js\`, \`scripts/sync-effects.js\`)</span>
                  <span class="changelog-item-desc">Replaced main-thread synchronous \`XMLHttpRequest\` with asynchronous \`fetch()\` over HTTP/HTTPS when loading \`effects.wasm\`, eliminating browser deprecation warnings while retaining a fallback for local \`file://\` execution.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Codebase Audit, Dead Code Removal &amp; AST Scope Verification (\`scripts/static-scope-audit.js\`, \`scripts/test-suite.js\`, \`AGENTS.md\`, \`README.md\`)</span>
                  <span class="changelog-item-desc">Removed dead functions, duplicate DOM IDs, and redundant debugging console logs across HTML, CSS, and JS files, and upgraded the Acorn AST scope auditor to dynamically verify cross-module \`window\` exports across all 138 JS files.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Cross-Module State Synchronization &amp; Temporal Dead Zone (TDZ) Fixes (\`js/editor/editor-state.js\`, \`js/editor/editor-timeline-core.js\`, \`js/editor/editor-timeline-ops.js\`, \`js/editor/editor-inspector.js\`)</span>
                  <span class="changelog-item-desc">Resolved \`isPlaying\` TDZ initialization errors during \`initTimelineRulerAndPan()\` and eliminated \`selectedLayerIds\` cross-module \`ReferenceError\` crashes by hoisting module-level state declarations and binding shared mutable state via live \`Object.defineProperty(window, ...)\` getters and setters.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.6.1 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.6.1</span>
                <span class="welcome-version-date">Oct 17, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Settings Storage Card &amp; UI Scale Controls (\`index.html\`, \`css/modal.css\`, \`js/main.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Folder Animation Performance (\`js/folderanim.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Extension Modal Desktop Layout on Scaled UI (\`css/modal.css\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Scaled UI Viewport Compensation (\`css/modal.css\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Settings Modal Header Clipping (\`css/modal.css\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Popup Backdrop Duplication (\`css/modal.css\`, \`css/layout.css\`, \`js/folderanim.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Un Group Precompose Layers (\`editor.html\`, \`desktop.html\`, \`js/editor.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Edit Shape &amp; Corner Roundness for Media &amp; Precompose (\`editor.html\`, \`desktop.html\`, \`js/editor.js\`, \`css/drawer.css\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Fluid Fish Simulation Effect (\`effects/fluid_fish.js\`, \`effects/manifest.json\`, \`effects/loader.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">After Effects Extension Bridge &amp; Modular JSX Suite (\`Extension/\`, \`js/extension-manager.js\`, \`js/extensions.js\`, \`js/JSX-Translator.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Element Template Architecture (\`element/\`, \`editor.html\`, \`desktop.html\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Timeline Ruler &amp; Playhead Needle Polish (\`css/editor.css\`, \`css/desktop.css\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Desktop Workstation &amp; Dual-Tier Ruler Layout (\`desktop.html\`, \`css/desktop.css\`, \`js/desktop.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Iconography &amp; Custom Font Rendering (\`fticons/\`, \`assets/icon.svg\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Precompose Canvas Bounds &amp; Wireframe Hit-Testing (\`js/editor.js\`, \`js/wireframe.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Timeline Context Menu Pointer Event Discrimination (\`js/editor.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.6.0 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.6.0</span>
                <span class="welcome-version-date">Oct 13, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Un Group Precompose Layers (\`editor.html\`, \`desktop.html\`, \`js/editor.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Edit Shape &amp; Corner Roundness for Media &amp; Precompose (\`editor.html\`, \`desktop.html\`, \`js/editor.js\`, \`css/drawer.css\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.133 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.133</span>
                <span class="welcome-version-date">Oct 11, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-changed">Changed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">License changed to CC BY-NC-SA 4.0 (\`LICENSE\`, \`README.md\`)</span>
                  <span class="changelog-item-desc">From this version, FishTools Studio is licensed under CC BY-NC-SA 4.0 instead of MIT. Noncommercial use, modification and sharing are allowed with credit; selling it and removing the credit are not allowed. Modified versions must use the same license.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.132 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.132</span>
                <span class="welcome-version-date">Oct 8, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Shape Asset Icons Vector Rendering (\`desktop.html\`, \`editor.html\`, \`js/shapes.js\`, \`css/desktop.css\`, \`css/drawer.css\`)</span>
                  <span class="changelog-item-desc">Replaced generic font icons in Project Asset Shape grid with crisp rendered SVG vector previews using normalized shape contours and theme-token colors.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Shape Edit Live Canvas Invalidation Bug (\`js/editor.js\`, \`js/desktop.js\`)</span>
                  <span class="changelog-item-desc">Fixed live shape preview rendering not updating when adjusting shape parameters (roundness, points, sides, inner radius, size, and stroke); serialized all shape properties in \`shapeKey\` and cleared stale buffer canvas cache flags so the canvas updates immediately without requiring a browser refresh.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Desktop Inspector Effects &amp; Transform Layout (\`desktop.html\`, \`css/desktop.css\`)</span>
                  <span class="changelog-item-desc">Cleaned up transform mode buttons into clean text-only controls and adjusted effect parameter spacing in desktop inspector.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.131 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.131</span>
                <span class="welcome-version-date">Oct 4, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Motion Blur Hue Breakup on Trails (\`js/motion-blur-engine.js\`, \`js/text-engine.js\`, \`js/fishtool-engine.js\`, \`effects/fsmb.js\`, \`effects/shatter.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">One-Sided Motion Blur Trails (\`js/motion-blur-engine.js\`, \`js/text-engine.js\`, \`js/fishtool-engine.js\`, \`effects/fsmb.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">3D Layer Penetration Lost Under Motion Blur (\`js/fishtool-engine.js\`, \`js/editor.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">True-Shape 3D Extrude for Text &amp; Shapes (\`js/fishtool-engine.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Effects Gallery Sticky Chip Gap (\`css/effects-rack.css\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Project Background Colors &amp; Custom Picker (\`index.html\`, \`editor.html\`, \`desktop.html\`, \`css/modal.css\`, \`js/main.js\`, \`js/editor.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.121 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.121</span>
                <span class="welcome-version-date">Oct 3, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Deep Glow 60fps GPU Acceleration &amp; Polygon Artifact Elimination (\`effects/deep_glow.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.120 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.120</span>
                <span class="welcome-version-date">Oct 3, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Deep Glow Radiant Bloom &amp; True Optical Falloff Engine (\`effects/deep_glow.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">HDR Exposure Accumulation</span>
                  <span class="changelog-item-desc">Replaced single-clamp alpha limiter with progressive multi-pass accumulator, allowing \`exposure\` (up to 500%) to scale light exponentially without premature 1.0 clamping.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">6-Octave Optical Bloom Pyramid</span>
                  <span class="changelog-item-desc">Expanded from 5 to 6 progressive octaves (from 0.15x hot core to 6.8x atmospheric dispersion) with 500px boundary padding to eliminate border cutoff.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Universal Linear De-Gamma</span>
                  <span class="changelog-item-desc">Applied \`deGammaLut\` (\`pow(x, 1/2.2)\`) and clean alpha unmulting across all blend modes, restoring luminous inverse-square glow in mid-tones and outer halos that were previously squashed dark.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Non-Destructive Composite</span>
                  <span class="changelog-item-desc">Re-engineered \`source-over\`, \`screen\`, and \`lighter\` compositing so the glow layers additively over the source without muting or dimming the crisp white cores.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.119 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.119</span>
                <span class="welcome-version-date">Oct 3, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Particle Engine 'Still / Locked in Place' Motion Style (\`effects/particle_engine.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.118 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.118</span>
                <span class="welcome-version-date">Oct 3, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Particle Engine Ambient In-Place Spawn &amp; Glow Synergy (\`effects/particle_engine.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.117 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.117</span>
                <span class="welcome-version-date">Oct 3, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Deep Glow 50x GPU Hardware Acceleration Overhaul (\`effects/deep_glow.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.116 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.116</span>
                <span class="welcome-version-date">Oct 3, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Effects Gallery Static Registration &amp; Cache Busting (\`editor.html\`, \`desktop.html\`, \`scripts/sync-effects.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.115 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.115</span>
                <span class="welcome-version-date">Oct 3, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">3D Particle Engine Layer Effect (\`effects/particle_engine.js\`, \`assets/icon-particles.svg\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Source Fill Suppression</span>
                  <span class="changelog-item-desc">When placed on a Solid Layer or any layer, the original fill color or image is suppressed by default (\`hideSource: 1\`), turning the layer into a pure particle canvas.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">3D Camera Depth &amp; Tracking</span>
                  <span class="changelog-item-desc">Full real-time integration with scene 3D Camera (\`cam.posX\`, \`cam.posY\`, \`cam.posZ\`, \`cam.rotX\`, \`cam.rotY\`, \`cam.rotZ\`, \`cam.cameraZoom\`, \`cam.cameraLens\`). Moving, panning, tilting, dollying, and orbiting the camera renders particles with authentic 3D parallax, depth scaling, near/far depth fade, and painter's algorithm Z-sorting.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Comprehensive Emitter Controls</span>
                  <span class="changelog-item-desc">Point, Box, Sphere, and Disc emitters with 3D positions, volumes, directional angles, cone spread, and initial velocity with randomness.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Physics &amp; Dynamics</span>
                  <span class="changelog-item-desc">Analytical 3D physics with gravity, air resistance/drag, 3D directional wind, and harmonic curl turbulence wiggle.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Particle Styles &amp; Optimization</span>
                  <span class="changelog-item-desc">Glow Sphere, Sparkle Star, Crisp Circle, Glowing Ring, Smoke Puff, and Streak with cached sprite rendering, color blending over life, and 100% deterministic frame scrubbing and export.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.106 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.106</span>
                <span class="welcome-version-date">Oct 3, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Mobile &amp; Low-End Laptop Performance Engine (\`js/editor.js\`, \`js/text-engine.js\`, \`js/motion-blur-engine.js\`, \`js/fishtool-engine.js\`, \`js/preview-cache.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Adaptive Canvas DPR</span>
                  <span class="changelog-item-desc">Capped preview canvas to 1.0 DPR on mobile and 1.5 on desktop/laptop (0.5 in Draft Mode), cutting GPU pixel redraw load by up to 75% on high-DPI smartphone displays.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Text Buffer Cache &amp; WebGL Texture Re-upload Bypass</span>
                  <span class="changelog-item-desc">Implemented state-keyed buffer caching via \`_lastRenderKey\` and \`_contentVersion\` in \`FishTextEngine.renderTextToCanvas\`. Static and resting text layers bypass canvas clearing, glyph re-measurement, and \`gl.texImage2D\` texture re-uploads completely during playback and scrubbing.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Timeline Playhead DOM Thrashing Reduction</span>
                  <span class="changelog-item-desc">Cached \`.desktop-workstation, .desktop-viewport\` query selector checks and throttled playhead timecode DOM string updates to ~25fps (40ms interval) during active playback, significantly relieving mobile browser main-thread load.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Adaptive Motion Blur Sampling</span>
                  <span class="changelog-item-desc">Preview multi-sampling on mobile and Draft Mode is reduced to 2 passes with equal weight distribution, slashing multi-pass compositing overhead by 33% while preserving high-quality rendering (up to 64 samples) during export.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Adaptive RAM Preview Cache Memory Budget</span>
                  <span class="changelog-item-desc">Dynamically scales RAM preview frame limits based on mobile detection and \`navigator.deviceMemory\` (180 frames on mobile, 150-300 on low-RAM machines), protecting mobile browsers from OS memory pressure and OOM tab crashes.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Baked Precompose Mechanism Removal (\`js/preview-cache.js\`, \`js/editor.js\`)</span>
                  <span class="changelog-item-desc">Purged baked image sequence precompose pipeline that caused massive lag and memory pressure.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Warp 1/2/3 Layer Purge Bug (\`js/openfishtools-controller.js\`)</span>
                  <span class="changelog-item-desc">Fixed layer disappearance bug when repeatedly clicking Warp presets across different playback timestamps.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Text Layer Canvas Boundary Disappearance (\`js/text-engine.js\`, \`js/editor.js\`, \`js/fishtool-engine.js\`)</span>
                  <span class="changelog-item-desc">Fixed issue where large text or text positioned near canvas bounds disappeared due to premature bounding box clipping.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.105 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.105</span>
                <span class="welcome-version-date">Oct 2, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Volumetric 3D Effects Suite (\`effects/box_3d.js\`, \`effects/extrude_3d.js\`, \`effects/pyramid_3d.js\`, \`effects/sphere_3d.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Invisible 3D Layer Rendering Without Effects (\`js/fishtool-engine.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Duplicate 3D Cube Gallery Item (\`effects/box_3d.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Transform Scale Z Auto-Reveal (\`js/editor.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.100 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.100</span>
                <span class="welcome-version-date">Oct 2, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Overlap Camera &amp; Overlap Null - Flag Persistence Bug (\`js/editor.js\`)</span>
                  <span class="changelog-item-desc">\`isOverlapCamera\` and \`isOverlapNull\` flags were missing from \`serializeLayer\`, causing them to be stripped on every IDB save. On project reload/refresh, layers silently reverted to plain Camera / Null with no leapfrog behavior. Both flags are now explicitly serialized and preserved across all save paths (IndexedDB, \`.ofts\` export).</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Overlap Keyframe Drag Delay (\`js/editor.js\`)</span>
                  <span class="changelog-item-desc">During keyframe drag (\`window.isTransformInteracting === true\`), leapfrog accumulation is bypassed and standard linear interpolation is used instead. This makes the composition preview snap directly to the dragged keyframe's destination value, giving immediate visual feedback without the leapfrog phase offset delay.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.99 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.99</span>
                <span class="welcome-version-date">Oct 2, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Overlap Camera &amp; Overlap Null - Authentic Leapfrog Math (\`js/editor.js\`)</span>
                  <span class="changelog-item-desc">Rewrote leapfrog accumulation in \`getLayerEffectivePropsAtTime\` to correctly mirror the \`_OVERLAP\` null-rig architecture from \`host/modules/misc.jsx\`. Each transition \`i\` now contributes a **relative delta** \`(K_{i+1} - K_i) × progress_i\` additively on top of \`K_0\` baseline (\`finalValue = K0 + Σ (K_{i+1} - K_i) × progress_i\`), exactly matching the physical null-rig behavior in \`applyKeyframeOverlap\`. Previously, the label \`accumulated\` implied absolute interpolation but the math was computing sequential delta sums that double-counted intermediate keyframe values in 4+ keyframe scenarios.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Overlap Last-Keyframe Overshoot (\`js/editor.js\`)</span>
                  <span class="changelog-item-desc">Final transition span extends to \`t_M + (t_M - t_{M-1})\`, so the animation continues past the last keyframe by one interval duration before clamping. Keyframe \`K_M\` value is now reached at \`tEndFinal\`, not at \`t_M\`, giving the last segment the same leapfrog momentum feel as intermediate transitions.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">CONTROL Grid Layout - Mobile Drawer &amp; Desktop Panel (\`css/drawer.css\`, \`css/desktop.css\`)</span>
                  <span class="changelog-item-desc">Fixed asymmetric control grid. Mobile drawer \`#add-layer-control-grid\` now uses \`repeat(3, 1fr)\` (was misaligned with hanging empty slot). Desktop panel control grid uses \`repeat(3, minmax(0, 1fr))\` matching Shape grid symmetry. Button order reorganized into logical paired rows: Row 1 - Camera / Null / Adjustment; Row 2 - Overlap Camera / Overlap Null / Solid.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Overlap Camera &amp; Overlap Null Default Easing</span>
                  <span class="changelog-item-desc">Default leapfrog Bezier curve uses dynamically computed \`influenceOut\`/\`influenceIn\` based on the interval span ratio (0.85 base influence, clamped 0.33-1.0), providing smooth organic overlap momentum. User-set graph easing is respected and propagated across all keyframes simultaneously via \`setActiveEasing\`.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.87 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.87</span>
                <span class="welcome-version-date">Sep 30, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Camera Lens Blur Gamma Scaling, Sharpness, &amp; View Iris Fix (\`effects/camera_lens_blur.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.86 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.86</span>
                <span class="welcome-version-date">Sep 30, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Camera Lens Blur Gamma Isolation &amp; Layer Exposure Protection (\`effects/camera_lens_blur.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.85 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.85</span>
                <span class="welcome-version-date">Sep 30, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Frischluft Lenscare Out of Focus Architecture (\`effects/camera_lens_blur.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Gamma</span>
                  <span class="changelog-item-desc">Continuous optical light accumulation power curve (\`gamma\`: 100 to 1000 / 1.0 to 10.0, default 220, supports extreme filmic bokeh at 626.0) replacing artificial gain/threshold bloom.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">View Iris</span>
                  <span class="changelog-item-desc">Live aperture shape preview mode toggle rendering the isolated aperture diaphragm footprint on black background.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Iris Shape</span>
                  <span class="changelog-item-desc">6 Sides (Hexagon), 5 Sides (Pentagon), 7 Sides, 8 Sides (Octagon), 9 Sides, 10 Sides, Circle, 3 Sides, 4 Sides.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Iris Curvature</span>
                  <span class="changelog-item-desc">Dual-direction continuous blade curvature from -500.0 (concave star blades) to 0.0 (straight polygon blades) to +500.0 (convex circular blades).</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Scale X &amp; Scale Y</span>
                  <span class="changelog-item-desc">Independent horizontal and vertical anamorphic squeeze/stretch controls.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Bokeh &amp; Bokeh Shading</span>
                  <span class="changelog-item-desc">Radial energy distribution bias (-100 to +100) and optical aperture edge falloff shading.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Quality</span>
                  <span class="changelog-item-desc">Sharper (112 samples), Standard (72 samples), and Faster (48 samples).</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.84 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.84</span>
                <span class="welcome-version-date">Sep 30, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Camera Lens Blur Spikiness Elimination &amp; Natural Color Fidelity (\`effects/camera_lens_blur.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.83 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.83</span>
                <span class="welcome-version-date">Sep 30, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Authentic Optical Camera Lens Blur Bokeh Overhaul (\`effects/camera_lens_blur.js\`, \`assets/icon-camera-lens-blur.svg\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.82 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.82</span>
                <span class="welcome-version-date">Sep 30, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Effect Blend Mode Isolation (\`js/editor.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.81 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.81</span>
                <span class="welcome-version-date">Sep 30, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Anamorphic Flare &amp; Haze Flare Inverted Photo Ghost Fix (\`effects/anamorphic_flare.js\`, \`effects/haze_flare.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.80 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.80</span>
                <span class="welcome-version-date">Sep 30, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Magic Bullet Looks Anamorphic Flare &amp; Haze Flare Porting (\`effects/anamorphic_flare.js\`, \`effects/haze_flare.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Anamorphic Flare (\`anam\`)</span>
                  <span class="changelog-item-desc">Complete Magic Bullet Looks architecture with \`Boost\`, \`Threshold\`, \`Threshold Softness\`, \`Size\`, \`Thickness\`, \`Reflection\` (secondary inverted ghost flare across optical axis center \`1.0 - uv\`), \`Reflection Boost\`, \`Tint\`, \`Core Glow\`, \`Chromatic Fringe\`, \`Blend Mode\`, and \`Flare Only\`. WebGL multi-pass GPU pipeline and Canvas 2D fallback.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Haze / Flare (\`haze\`)</span>
                  <span class="changelog-item-desc">Full Magic Bullet Looks optical diffusion and light scattering architecture with \`Spillage\` (controls highlight threshold &amp; midtone bleed), \`Softness\` (multi-octave spherical Gaussian diffusion), \`Reach\` (horizontal cylindrical flare streak), \`Exposure\`, \`Reflection\` (secondary ghost flare bounce), \`Reflection Exposure\`, \`Matte Box Size\` &amp; \`Matte Box Shade\` (lens hood light occlusion), \`Tint\`, \`Blend Mode\`, and \`Haze Only\`. WebGL multi-FBO pipeline and Canvas 2D fallback.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.79 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.79</span>
                <span class="welcome-version-date">Sep 29, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Per-Layer 3D Toggle Switch (After Effects Parity)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">3D Depth Space Partitioning (\`js/fishtool-engine.js\`)</span>
                  <span class="changelog-item-desc">2D layers between 3D layers now properly split 3D depth passes, compositing in strict timeline stack order just like Adobe After Effects.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Dynamic Transform Controller &amp; Keyframe Inspector (\`js/editor.js\`)</span>
                  <span class="changelog-item-desc">Automatically adapts UI controls (Z ruler, Z value cards, rotation axis segmented switch X/Y/Z) based on the layer's 3D switch state.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.78 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.78</span>
                <span class="welcome-version-date">Sep 23, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Authentic After Effects Switch Box Slots (\`css/desktop.css\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.77 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.77</span>
                <span class="welcome-version-date">Sep 23, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Timeline Switches &amp; "Control" Category Header (\`desktop.html\`, \`css/desktop.css\`, \`js/desktop.js\`, \`js/editor.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.76 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.76</span>
                <span class="welcome-version-date">Sep 22, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Instant Effect Deletion Latency Elimination (\`js/editor.js\`)</span>
                  <span class="changelog-item-desc">Eliminated UI delay when deleting effects from layer rack. Added optimistic zero-latency element hiding on delete button click, deferred heavy full-timeline DOM reconstruction (\`renderTimelineLayers\`) and composition redraw to next animation frame (\`requestAnimationFrame\`), and invoked \`onRemove\` lifecycle hook to dispose heavy WebGL/Three.js resources cleanly.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.75 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.75</span>
                <span class="welcome-version-date">Sep 22, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">3D Preview XYZ Gizmo Inversion &amp; Camera Screen Projection (\`js/scene-editor.js\`, \`js/3d_element_manager.js\`)</span>
                  <span class="changelog-item-desc">Replaced naive axis delta guesswork with exact 3D camera screen projection of axis vectors, ensuring moving mouse along any axis (X, Y, Z) smoothly and intuitively drives object movement in world space matching cursor direction under all camera angles and rotations. Fixed inverted Y axis movement in \`moveSelectedOnAxis\`.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Model Sinking Below Grid &amp; Position Reset (\`js/3d_element_manager.js\`, \`effects/3d_element.js\`)</span>
                  <span class="changelog-item-desc">Fixed \`mesh.position.set(posX, posY, posZ)\` in \`updateModelTransform\` which previously inverted \`posY\` with \`-posY\`, causing objects to sink 50 units below the floor grid whenever properties or scenes were restored. Protected 3D manager models from being overridden by background timeline/composition render while Scene Editor is open.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Proportional Gizmo Sizing &amp; Hit Detection (\`js/3d_element_manager.js\`, \`js/scene-editor.js\`)</span>
                  <span class="changelog-item-desc">Compacted gizmo arrow length from 80 to 50 and refined camera distance scale factor from \`dist / 400\` to \`dist / 650\`, eliminating oversized arrows that dwarfed models. Added origin sphere and replaced \`visible: false\` on hit cylinder with \`transparent: true, opacity: 0\` so Three.js Raycaster reliably registers grab clicks. Added dynamic \`grab\` / \`grabbing\` cursor feedback.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.74 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.74</span>
                <span class="welcome-version-date">Sep 22, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Restored \`editor.html\` &amp; Bundled 3D Scene Editor Suite (\`editor.html\`)</span>
                  <span class="changelog-item-desc">Restored full 4900+ lines \`editor.html\` core layout and wired \`css/scene-editor.css\`, \`js/three-loader.js\`, \`js/3d-element-db.js\`, \`js/3d_element_manager.js\`, \`js/scene-editor.js\`, and \`effects/3d_element.js\`.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Window Dragging Jumping &amp; Offset Fix (\`js/scene-editor.js\`)</span>
                  <span class="changelog-item-desc">Replaced flex-relative \`style.left/top\` manipulation with cumulative \`transform: translate3d(...)\` tracking, eliminating all jump offsets when dragging the floating Scene Setup window.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">3D Visual Light Helpers (\`js/3d_element_manager.js\`, \`js/scene-editor.js\`)</span>
                  <span class="changelog-item-desc">Added visual 3D wireframe helpers (\`THREE.PointLightHelper\`, \`THREE.SpotLightHelper\`, \`THREE.DirectionalLightHelper\`) rendered live inside the 3D viewport with real-time update on position and intensity slider changes.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Cleaned Scene Setup Header &amp; Viewport (\`css/scene-editor.css\`, \`js/scene-editor.js\`)</span>
                  <span class="changelog-item-desc">Removed macOS traffic lights, menubar (\`File\`, \`Window\`, \`Help\`), and subtitle, replacing them with a crisp vector \`✕\` close button. Removed "No Model - click create" text overlay.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Starter Primitive Spawning Crash Fix (\`js/3d_element_manager.js\`)</span>
                  <span class="changelog-item-desc">Fixed \`ReferenceError: mesh is not defined\` in procedural primitive creation, enabling instant click-to-spawn for Box, Cone, Cylinder, Plane, Sphere, and Torus.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.73 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.73</span>
                <span class="welcome-version-date">Sep 22, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Native 3D Rendered Primitive Thumbnails (\`assets/primitives/\`, \`js/scene-editor.js\`, \`css/scene-editor.css\`)</span>
                  <span class="changelog-item-desc">Replaced flat vector SVGs with true Three.js WebGL 3D rendered thumbnails (\`box.png\`, \`sphere.png\`, \`cylinder.png\`, \`plane.png\`, \`torus.png\`, \`cone.png\`) featuring studio 3-point lighting, metallic surface shading, and transparent backgrounds matching Adobe After Effects Video Copilot Element 3D Scene Setup. Deleted inaccurate primitive SVGs.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Cone Procedural Primitive (\`js/3d_element_manager.js\`, \`js/scene-editor.js\`)</span>
                  <span class="changelog-item-desc">Added 3D Cone primitive support across procedural mesh generation and scene tree hierarchy.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.72 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.72</span>
                <span class="welcome-version-date">Sep 22, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Text Overlap &amp; Panel Containment (\`css/scene-editor.css\`, \`js/scene-editor.js\`)</span>
                  <span class="changelog-item-desc">Replaced shared \`.se-viewport-empty\` (\`position: absolute; inset: 0\`) in materials, properties, and tree panels with dedicated \`.se-panel-empty\`, preventing "No Materials in Scene" and "No Selection" labels from breaking out and overlapping on top of the 3D viewport canvas. Added strict \`position: relative\` containment to drawer tabs and property panes.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Pure Vector SVG Starter Primitives &amp; UI Icons (\`assets/\`, \`js/scene-editor.js\`, \`css/scene-editor.css\`)</span>
                  <span class="changelog-item-desc">Eliminated all emojis across the 3D suite. Replaced primitive card emojis with crisp, dedicated vector SVGs (\`assets/primitive-box.svg\`, \`primitive-sphere.svg\`, \`primitive-cylinder.svg\`, \`primitive-plane.svg\`, \`primitive-torus.svg\`). Replaced navigation toolbar emojis (Orbit, Pan, Zoom, Reset Camera), hierarchy eye visibility buttons, and item deletion icons with crisp theme-token bound vector SVGs.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Scale Factor TypeError on Primitives (\`js/3d_element_manager.js\`)</span>
                  <span class="changelog-item-desc">Fixed \`TypeError: can't access property "scaleFactor", entry.bounds is undefined\` when creating procedural primitives or updating transforms by computing bounding box and scaling factor upon primitive instantiation, and adding optional chaining in \`updateModelTransform\`. Primitives now serialize and restore cleanly across scene sessions.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.71 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.71</span>
                <span class="welcome-version-date">Sep 22, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Effects Registry \`onButtonClick\` Dispatch (\`js/effects.js\`)</span>
                  <span class="changelog-item-desc">Fixed \`FishEffectsRegistry.register()\` dropping custom descriptor callbacks including \`onButtonClick\`. Custom action buttons (like "Open Scene Editor") now correctly trigger their target handler without failing silently.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Instant Floating Window Display for Scene Editor (\`js/scene-editor.js\`)</span>
                  <span class="changelog-item-desc">Scene Editor floating popup window now appears instantly upon button click with smooth animation, running background 3D initialization and environment maps asynchronously with comprehensive try-catch safeguards.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Three.js r128 Color Space Compatibility (\`js/3d_element_manager.js\`)</span>
                  <span class="changelog-item-desc">Added dual fallback between modern \`THREE.SRGBColorSpace\` and Three.js r128 \`THREE.sRGBEncoding\` for renderer output and texture encoding.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">3D Suite Asset Loading &amp; MIME Types (\`editor.html\`, \`desktop.html\`, \`server.js\`)</span>
                  <span class="changelog-item-desc">Bundled Scene Editor stylesheets and scripts into \`editor.html\` with cache buster query parameters, and registered 3D asset MIME types (\`.glb\`, \`.gltf\`, \`.bin\`, \`.hdr\`) in \`server.js\`.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.70 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.70</span>
                <span class="welcome-version-date">Sep 22, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Local Three.js Vendoring &amp; Offline Support (\`vendor/three/\`, \`js/three-loader.js\`)</span>
                  <span class="changelog-item-desc">Vendored Three.js r128 UMD build (\`three.min.js\`, \`GLTFLoader.js\`, \`OrbitControls.js\`) locally into \`vendor/three/\` to eliminate external CDN 404s, CORS blocking, and subresource integrity errors. Provides 100% offline 3D element rendering with automatic CDN fallback.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Select Parameter Handling in Effects Rack (\`js/effects.js\`)</span>
                  <span class="changelog-item-desc">Fixed \`Uncaught TypeError: o.toLowerCase is not a function\` when rendering effects with structured \`{ value, label }\` options (such as \`alphaMode\` in 3D Element), preventing effects rack inspector crashes.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Service Worker Fetch Interception (\`sw.js\`)</span>
                  <span class="changelog-item-desc">Replaced invalid \`null\` return on external fetch failure with a valid 408 Request Timeout Response, preventing browser worker interception failures.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.69 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.69</span>
                <span class="welcome-version-date">Sep 22, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Keyframe Deselection in Expand Layer (\`js/editor.js\`, \`js/desktop.js\`)</span>
                  <span class="changelog-item-desc">Clicking on empty track space (\`.desktop-kf-track-row\`, \`.desktop-kf-tracks-wrapper\`) or clicking on an already-selected single diamond now reliably deselects keyframes. Empty timeline clicks now prioritize deselecting keyframes before closing/deselecting layers.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">AE-Style Dual-Tone Keyframe Diamonds (\`css/desktop.css\`)</span>
                  <span class="changelog-item-desc">Overhauled keyframe diamonds to precisely match Adobe After Effects visual hierarchy. Unselected keyframes now render as subtle 8px dual-tone silver/gray diamonds (\`::before\` split). Selected keyframes expand to 12px with a prominent 2px solid primary selection border and dark perimeter outline, eliminating visual confusion between selected and unselected states.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.68 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.68</span>
                <span class="welcome-version-date">Sep 22, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Solid Layer Button in Control Camera Layer Panel (\`desktop.html\`, \`editor.html\`, \`js/editor.js\`, \`css/desktop.css\`, \`css/drawer.css\`, \`assets/control-solid.svg\`)</span>
                  <span class="changelog-item-desc">Added Solid Layer button alongside Camera, Null, and Adjustment in the Control Camera Layer category panel. Creates a full-bleed shape layer automatically dimensioned to match project resolution, with interactive timeline drag-and-drop support.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.67 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.67</span>
                <span class="welcome-version-date">Sep 22, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">3D Element Plugin &amp; Three.js Scene Setup (\`effects/3d_element.js\`, \`js/3d_element_manager.js\`, \`js/scene-editor.js\`, \`css/scene-editor.css\`)</span>
                  <span class="changelog-item-desc">Isolated Three.js rendering plugin directly inside Effects Rack. Features Scene Editor floating window with resizable panels, scene tree hierarchy, 3D viewport with OrbitControls, multi-model support, customizable point/directional lighting, material inspector (color, roughness, metalness, wireframe, opacity), and project save/discard confirmation dialog.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">IndexedDB 3D Model Storage (\`js/3d-element-db.js\`)</span>
                  <span class="changelog-item-desc">Persistent offline model storage via \`FishTools3DModels\` IndexedDB store for imported OBJ/GLTF/GLB models.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Effects Rack Button &amp; Hidden Param Types (\`js/effects.js\`, \`js/editor.js\`, \`css/effects-rack.css\`)</span>
                  <span class="changelog-item-desc">Effects definition now supports \`type: 'button'\` for interactive action triggers and \`type: 'hidden'\` for persisting serialized scene state.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.65 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.65</span>
                <span class="welcome-version-date">Sep 22, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Effects Rack Actions Persistence (\`js/effects.js\`, \`css/effects-rack.css\`)</span>
                  <span class="changelog-item-desc">Hide/show effect toggle (eye button) and reorder drag handle no longer disappear when an effect card is expanded. Both buttons remain permanently accessible in both collapsed and expanded states, alongside kebab menu and quick delete.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Desktop Inspector Effects Rack Theme Overhaul (\`css/desktop.css\`, \`css/effects-rack.css\`, \`js/editor.js\`)</span>
                  <span class="changelog-item-desc">Overhauled effect cards for desktop mode to sync with desktop inspector design language ("mengkotak dan rounded dikit"). Cards now feature \`border-radius: var(--desktop-radius-sm)\` (3px), elevated surface contrast (\`--bg-panel\` on \`--bg-dashboard\`), compact 28px header height, and 20px squared action buttons. Controls area inside cards now features recessed interior (\`--bg-panel-inner\`), compact 22px rows, and squared scrubbers (\`--bg-canvas\` with 3px radius) replacing rounded mobile pills. Mobile swipe-to-delete is disabled on desktop.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.64 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.64</span>
                <span class="welcome-version-date">Sep 22, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Anamorphic Flare Overhaul (\`effects/anamorphic_flare.js\`)</span>
                  <span class="changelog-item-desc">Replaced broken whole-frame squash/stretch and contrast filter with genuine optical anamorphic lens flare engine. Implements strict Rec.709 specular highlight extraction with smooth shoulder (midtones and darks zeroed out), 1D directional horizontal streak shader with progressive exponential decay, white-hot specular core hotspot preservation, chromatic dispersion fringe, and universal Canvas2D fallback.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Haze / Flare Overhaul (\`effects/haze_flare.js\`)</span>
                  <span class="changelog-item-desc">Replaced flat full-screen milky fog box (\`fillRect lighter\`) and contrast filter with authentic cinematic diffusion haze and 35mm film halation. Implements soft-shoulder highlight roll-off extraction, Kodak Vision3 5219 red scatter halation rim bleed along highlight boundaries, multi-octave atmospheric diffusion bloom, color temperature warmth control, and zero contrast destruction in unlit shadows.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.48 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.48</span>
                <span class="welcome-version-date">Sep 21, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Playhead Needle Position Sync on Panel Resize (\`js/desktop.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Open-Source Project Documentation &amp; Licensing (\`README.md\`, \`LICENSE\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.47 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.47</span>
                <span class="welcome-version-date">Sep 21, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">After Effects Style Timeline Panel Resizer (\`desktop.html\`, \`css/desktop.css\`, \`js/desktop.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Fluid Layer Name Column Expansion (\`js/desktop.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.46 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.46</span>
                <span class="welcome-version-date">Sep 21, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Timeline &amp; Canvas Rectangle Lasso Marquee Selection (\`js/desktop.js\`, \`js/editor.js\`, \`css/desktop.css\`, \`css/editor.css\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.45 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.45</span>
                <span class="welcome-version-date">Sep 21, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Paste Fill Image Replacement (\`js/attributes-clipboard.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Desktop Toolbar Contextual Visibility (\`desktop.html\`, \`js/attributes-clipboard.js\`, \`js/editor.js\`, \`js/desktop.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.44 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.44</span>
                <span class="welcome-version-date">Sep 21, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Desktop After Effects-Style Context Menu (\`js/popover.js\`, \`css/popover.css\`, \`js/editor.js\`, \`editor.html\`, \`desktop.html\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Desktop Parent Dropdown Entrance Animation (\`css/desktop.css\`, \`js/desktop.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Mobile Parent &amp; Playback Popover Primary Outline (\`css/popover.css\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.43 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.43</span>
                <span class="welcome-version-date">Sep 21, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Mobile Hold-to-Select on Hide/Show Eye Button (\`js/editor.js\`, \`css/editor.css\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.42 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.42</span>
                <span class="welcome-version-date">Sep 21, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Clean Text-Only Export Menu (\`editor.html\`, \`desktop.html\`, \`demo.html\`, \`js/template-editor.js\`, \`css/editor.css\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Popover Menu SVG Solid Background Fix (\`css/popover.css\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.41 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.41</span>
                <span class="welcome-version-date">Sep 21, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Multi-Selection Batch Layer Reordering (\`js/editor.js\`, \`js/desktop.js\`, \`css/editor.css\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Smooth Animated Row Shifting on Desktop &amp; Mobile (\`js/desktop.js\`, \`js/editor.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Multi-Selection Batch Motion Blur Toggle (\`js/desktop.js\`, \`js/editor.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Multi-Selection Batch Parent &amp; Self-Parent Guard (\`js/desktop.js\`, \`js/editor.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.40 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.40</span>
                <span class="welcome-version-date">Sep 21, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Balanced Attributes Matrix Grid (\`css/popover.css\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Pure Effect Category Label (\`js/attributes-clipboard.js\`, \`demo.html\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Clean Selection-Bound Copy &amp; Paste Toolbar Buttons (\`js/attributes-clipboard.js\`, \`js/desktop.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.39 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.39</span>
                <span class="welcome-version-date">Sep 21, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Attribute Clipboard Fill Copy &amp; Paste (\`js/attributes-clipboard.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Proportional Keyframe Time-Stretching (\`js/attributes-clipboard.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Empty Timeline Track Hover Stabilization (\`css/desktop.css\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Wireframe Playback Lookahead Cache Desync (\`js/editor.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.38 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.38</span>
                <span class="welcome-version-date">Sep 21, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">AE-Style Auto-Scrolling Marquee Selection (\`js/desktop.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Minimalist Attribute Matrix Popover (\`desktop.html\`, \`editor.html\`, \`demo.html\`, \`css/popover.css\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Zero-Lag Batch Layer Selection (\`js/editor.js\`, \`js/desktop.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.37 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.37</span>
                <span class="welcome-version-date">Sep 21, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Live Wireframe Animation During Timeline Playback (\`js/canvas-overlay.js\`, \`js/editor.js\`, \`js/wireframe.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Zero Forced Reflows &amp; Style Recalculations During Playback</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.31 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.31</span>
                <span class="welcome-version-date">Sep 21, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Selective Copy &amp; Paste Layer Attributes Popover (\`editor.html\`, \`desktop.html\`, \`js/attributes-clipboard.js\`, \`css/popover.css\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.30 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.30</span>
                <span class="welcome-version-date">Sep 20, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Desktop Layout Detection ReferenceError Fix (\`js/editor.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.29 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.29</span>
                <span class="welcome-version-date">Sep 17, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Desktop Expanded Keyframes Multi-Selection, Drag, Copy, Paste &amp; Delete (\`desktop.html\`, \`js/desktop.js\`, \`js/editor.js\`, \`css/desktop.css\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Interactive Multi-Selection</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Simultaneous Multi-Drag &amp; Re-timing</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Keyboard Copy &amp; Paste (Cmd+C / Cmd+V)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Keyboard Delete &amp; Deselect (Delete / Backspace / Escape)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Event Delivery &amp; Interception Hardening</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.28 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.28</span>
                <span class="welcome-version-date">Sep 17, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Desktop Exclusive Collapsible Layer Keyframe Tracks (\`desktop.html\`, \`js/desktop.js\`, \`js/editor.js\`, \`css/desktop.css\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Instant Save Settings Pop-up Dismissal (\`js/editor.js\`, \`js/main.js\`, \`js/db.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.27 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.27</span>
                <span class="welcome-version-date">Sep 17, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">High-Performance Layer Expression AST Compilation Caching &amp; Memoization (\`js/editor.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.26 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.26</span>
                <span class="welcome-version-date">Sep 17, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Shape Media Fill Invisibility &amp; Media Replacement Desync (\`js/editor.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.25 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.25</span>
                <span class="welcome-version-date">Sep 17, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Fill Media Pool Grid Row Track Collapse &amp; Card Overlap (\`css/transform-controller.css\`, \`css/desktop.css\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.24 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.24</span>
                <span class="welcome-version-date">Sep 17, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Adaptive 3-Sample Natural Shutter Motion Blur (\`js/fishtool-engine.js\`, \`js/motion-blur-engine.js\`, \`js/editor.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.23 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.23</span>
                <span class="welcome-version-date">Sep 17, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Hardware WebGL Motion Blur for 3D Layers (\`js/fishtool-engine.js\`, \`js/editor.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Identity &amp; Zero-Opacity Adjustment Layer Bypass (\`js/effects.js\`, \`js/editor.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Canvas Shape Texture Caching &amp; Background Pre-warming (\`js/editor.js\`, \`js/fishtool-engine.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.22 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.22</span>
                <span class="welcome-version-date">Sep 17, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">3D Layer Drop Shadow Bounding Box Optimization (\`js/fishtool-engine.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.21 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.21</span>
                <span class="welcome-version-date">Sep 17, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">\`.ofts\` Project Export &amp; Import Missing Media Pipeline (\`js/db.js\`, \`js/editor.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.20 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.20</span>
                <span class="welcome-version-date">Sep 17, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Template Editor Audio Stutter &amp; Chopping ("Audio Patah-Patah di Template Editor") (\`js/editor.js\`, \`js/fish-audio-engine.js\`, \`js/template-editor.js\`)</span>
                  <span class="changelog-item-desc"></span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.16 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.16</span>
                <span class="welcome-version-date">Sep 17, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Direct \`.ofts\` Project Drag &amp; Drop (\`js/editor.js\`)</span>
                  <span class="changelog-item-desc">Dropping \`.ofts\` project archives anywhere onto the desktop canvas, timeline, or media pool automatically unpacks and loads the project with the Template Editor open.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">\`markerNames\` ReferenceError &amp; Snapshot Crash (\`js/editor.js\`)</span>
                  <span class="changelog-item-desc">Fixed \`ReferenceError: Can't find variable: markerNames\` in \`_computeFingerprint\` and \`saveCurrentProjectLayers\`, which caused unhandled promise rejections and prematurely halted project loading.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Template Editor Auto-Open on Import (\`desktop.html\`, \`js/editor.js\`, \`js/desktop.js\`)</span>
                  <span class="changelog-item-desc">Restored reliable automatic pop-up of Template Editor on initial \`.ofts\` import across desktop and mobile workstations. Added multi-attempt polling, project state hydration, and idempotency protection.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Mobile View Switch Modal Prompt (\`js/desktop.js\`, \`desktop.html\`)</span>
                  <span class="changelog-item-desc">Widened viewport threshold (\`&lt;= 900px\`), added coarse pointer / touch detection, removed stale dismissal traps, and ensured the "Switch to Mobile View?" modal prompts promptly on phone screens and responsive viewports.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Network-First Service Worker Strategy (\`sw.js\`)</span>
                  <span class="changelog-item-desc">Switched static asset caching to Network-First with cache fallback, preventing stale cached script traps while preserving full offline PWA functionality. Added \`desktop.html\` and \`editor.html\` to pre-cached core assets.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.15 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.15</span>
                <span class="welcome-version-date">Sep 17, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Dedicated Beatmark Shortcut "M" (\`js/editor.js\`)</span>
                  <span class="changelog-item-desc">Assigned the \`M\` key to toggle markers/beatmarks at the current playhead time across desktop workstations. Updated timeline toolbar button tooltips and labels to \`Add Marker / Beatmark (M)\`.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Desktop Timeline Layer Row Dividers (\`css/desktop.css\`, \`css/editor.css\`)</span>
                  <span class="changelog-item-desc">Added clean, high-contrast horizontal divider lines (\`border-bottom: 1px solid var(--border-panel)\`) between all timeline track lanes and lane head pills. Expanded track lanes across the full scrollable width (\`width: max(100%, 20000px)\`) so divider lines seamlessly span the entire timeline.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Floating Sticky Timeline Zoom Slider (\`desktop.html\`, \`css/desktop.css\`, \`js/desktop.js\`)</span>
                  <span class="changelog-item-desc">Added a floating zoom control widget (\`.desktop-timeline-floating-zoom\`) pinned to the bottom-right of the desktop timeline with \`-\` / \`+\` steppers, direct slider scrub (20-400px/s), and reset badge.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Dedicated Magnet Snapping Control (\`#editor-btn-magnet\`, \`js/desktop.js\`)</span>
                  <span class="changelog-item-desc">Introduced a dedicated magnet button in the desktop timeline toolbar with keyboard toggle \`N\`. Playhead scrubbing now snaps directly to nearby beatmarks when magnet mode is enabled.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Shape Layer Persistence ("Shape Ga Ke Save") (\`js/editor.js\`, \`js/db.js\`)</span>
                  <span class="changelog-item-desc">Fixed critical bug where navigating back via \`#editor-project-back-btn\` unloaded the page before pending IndexedDB transactions committed. Implemented synchronous active project snapshots (\`oft_active_project_backup_&lt;id&gt;\`), auto-save upsert guards, full shape transform serialization (\`transformScaleX\`, \`transformScaleY\`, \`isSolid\`), and self-healing fallback project recovery.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Instant Marker Style Consistency ("Style Marker Ga Konsisten") (\`js/editor.js\`, \`css/editor.css\`)</span>
                  <span class="changelog-item-desc">Fixed bug where newly added markers initially rendered with the legacy pentagon pin and only updated to the circle neon pin upon scrubbing. \`createBeatmarkItemEl\` and \`createBeatmarkLineEl\` now generate the modern circle pin (\`&lt;circle cx="5" cy="5" r="4.5"/&gt;\`), panel hole, \`.is-beatmark\` class, and dashed vertical line from element creation.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Duplicate Beatmark Keydown Cancellation (\`js/desktop.js\`)</span>
                  <span class="changelog-item-desc">Removed duplicate \`keydown\` handler in \`desktop.js\` that triggered a double-toggle on \`M\` keypress (adding and immediately deleting the marker).</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Hold-Before-Drag Beatmark Protection (\`js/desktop.js\`)</span>
                  <span class="changelog-item-desc">Implemented a 250ms press-and-hold delay with haptic feedback before unlocking marker drag-and-drop, preventing accidental displacement when scrubbing the timeline over markers.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Desktop Workstation Navigation Routing (\`js/main.js\`)</span>
                  <span class="changelog-item-desc">Opening or creating projects on desktop viewports (\`window.innerWidth &gt;= 900\`) now routes automatically to \`desktop.html\` and persists workstation layout preferences.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.14 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.14</span>
                <span class="welcome-version-date">Sep 14, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Smart Look-Ahead Playback Caching (\`js/preview-cache.js\`)</span>
                  <span class="changelog-item-desc">Introduced \`startLookaheadWorker(fromSec, fps)\` - during playback, a background worker pre-renders frames **ahead** of the current playhead into the RAM preview cache (default 1.5 s window, configurable via \`window.cacheLookaheadSec\`). Uses \`MessageChannel\` macro-tasks to fire reliably between \`requestAnimationFrame\` ticks without blocking the main render thread. The lookahead window slides forward with the playhead and auto-restarts only when the playhead advances past the worker's range. Worker stops cleanly on pause, scrub, or export.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Look-Ahead Worker Cancel Bug</span>
                  <span class="changelog-item-desc">Previous implementation called \`stopLookaheadWorker()\` on every 3rd tick, cancelling the worker before it could render a single frame. Fixed: worker now persists until the playhead advances past its pre-baked range.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Canvas Corrupt Mid-Encode Bug</span>
                  <span class="changelog-item-desc">Worker now \`await\`s \`setFrameFromCanvas\` (bitmap encode) **before** scheduling the next step, preventing the offscreen canvas from being overwritten while \`createImageBitmap\` is still running.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">O(1) Queue Tail Tracking</span>
                  <span class="changelog-item-desc">Replaced \`Math.max(...queue)\` spread (O(n), stack risk on large queues) with a \`_lookaheadQueueTail\` pointer for O(1) queue extension as the lookahead window slides.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Canvas 2D Context Caching (\`js/editor.js\`)</span>
                  <span class="changelog-item-desc">\`renderCanvasFrame\` now caches the \`2d\` context on the canvas element (\`canvas._cachedCtx\`) instead of calling \`getContext()\` on every frame. Context is only re-created when \`alpha\` mode changes (normal → export path). Eliminates redundant browser context lookup overhead per tick.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">\`imageSmoothingQuality\` Per-Frame Write Eliminated</span>
                  <span class="changelog-item-desc">Safari smoothing quality (\`'high'\`) is now set once per canvas context creation instead of being written every frame, removing a GPU state write per render tick.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Look-Ahead Cache Write Guard (\`js/editor.js\`)</span>
                  <span class="changelog-item-desc">\`renderCanvasFrame\` now excludes \`triggerSource === 'lookahead-cache'\` from the main live-frame cache write path - the lookahead worker writes directly via \`setFrameFromCanvas\`, preventing double-encode of the same frame.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.13 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.13</span>
                <span class="welcome-version-date">Sep 12, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Single Source of Truth (SSOT) Versioning (\`scripts/sync-version.js\`)</span>
                  <span class="changelog-item-desc">Unified project version management into \`version.json\`. Changing \`version.json\` (or running \`npm run bump &lt;version&gt;\`) automatically synchronizes \`package.json\`, HTML badges, script cache busters, and release notes feeds across \`index.html\`, \`editor.html\`, and \`demo.html\`.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Live Dev Server Version Synchronizer (\`server.js\`)</span>
                  <span class="changelog-item-desc">Hooked \`syncVersion()\` directly into \`fs.watch(ROOT)\`. Editing and saving \`version.json\` in any editor immediately propagates new version data and reloads the browser.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Template Editor Initial-Import Auto-Open &amp; Clean Refresh</span>
                  <span class="changelog-item-desc">Exported \`.ofts\` project packages now include \`isTemplate: true\` so the Template Editor pops up automatically on first import. Once displayed, \`isTemplate\` immediately resets to \`false\` in memory and IndexedDB and \`&amp;template=1\` is removed from the URL, guaranteeing the Template Editor never re-appears unexpectedly on browser refresh.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Zero Hardcoded Fallback Versions</span>
                  <span class="changelog-item-desc">Completely eliminated hardcoded fallback version strings in \`js/main.js\`, \`js/editor.js\`, and \`js/FishExport-Enggine.js\`. Runtime components now dynamically query \`version.json\` or the DOM changelog feed, degrading cleanly without hardcoded version literals.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.12 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.12</span>
                <span class="welcome-version-date">Sep 12, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-new">New</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Mobile Preview Splitter Drag Handle</span>
                  <span class="changelog-item-desc">Interactive horizontal drag handle anchored right on the boundary between preview canvas and controller on mobile viewports. Fluidly resize preview height (22%-78%).</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Borderless Theme-Bound Splitter Styling</span>
                  <span class="changelog-item-desc">Pill surface styled seamlessly with controller background without outlines or borders, featuring vibrant primary neon feedback on touch and drag.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Persistent Mobile Sizing &amp; Showcase</span>
                  <span class="changelog-item-desc">Custom preview split height is saved to local storage with real-time ruler and needle recalibration. Showcase added to component catalog.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.11 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.11</span>
                <span class="welcome-version-date">Sep 12, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Image Sequence (.ZIP) Cancel &amp; Cache Purge</span>
                  <span class="changelog-item-desc">Clicking Cancel Export during Image Sequence export now immediately aborts frame loops, halts ZIP packing, purges memory buffers, and wipes all studio caches.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Safari Full Video + Audio MP4 Export</span>
                  <span class="changelog-item-desc">Resolved audio-only output on Safari. Tier 1 WebCodecs GPU renders full-resolution uncropped frames, and single-threaded FFmpeg seamlessly attaches AAC audio in &lt;200ms without SharedArrayBuffer errors.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Unified Export Cancellation &amp; Deduplication</span>
                  <span class="changelog-item-desc">Synchronized cancellation handlers across all export engines with in-flight lock on cache purges to eliminate redundant operations.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.5.2 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.5.2</span>
                <span class="welcome-version-date">Sep 12, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Safari Modal Popstate &amp; Popover Dismissal</span>
                  <span class="changelog-item-desc">Eliminated popstate race conditions that caused export modals to close prematurely in Safari, and fixed popover tail arrow rotation.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Template Editor Cut Media Deduplication</span>
                  <span class="changelog-item-desc">Cuts and splits of the same source media are now grouped cleanly into a single card with cumulative duration and occurrence badges.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Timeline Left/Right Lane UI Overhaul</span>
                  <span class="changelog-item-desc">Removed clutter layer preview circle in favor of compact eye button, and added automatic theme token contrast for reorder handles.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.4.8 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.4.8</span>
                <span class="welcome-version-date">Sep 11, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-added">Added</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Offline Frame-by-Frame Export Engine</span>
                  <span class="changelog-item-desc">New <code>FishExport-Enggine.js</code> - deterministic render loop (<code>t = i/fps</code>). Zero dropped frames regardless of effect complexity or GPU load.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Choppy / Patchy Export Output</span>
                  <span class="changelog-item-desc">Eliminated wall-clock timestamp dependency. Render speed no longer affects output FPS or smoothness.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.4.7 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.4.7</span>
                <span class="welcome-version-date">Sep 11, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-added">Added</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Export Format Switch (MP4 / WebM)</span>
                  <span class="changelog-item-desc">Added format switch to export modal with browser auto-detection for instant 0-second WebM export on Firefox.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">WebCodecs Active Probe &amp; FFmpeg Transcoding</span>
                  <span class="changelog-item-desc">Fixed DOMException on Firefox/Hackintosh AMD and VP8→MP4 codec compatibility errors.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.4.6 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.4.6</span>
                <span class="welcome-version-date">Sep 10, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Null Expression Beat Marker Scoping</span>
                  <span class="changelog-item-desc">Resolved stacked null layers losing beat markers outside adjacent null duration windows.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Timeline Parent-Child Link Connectors</span>
                  <span class="changelog-item-desc">Restructured hierarchy connector lines to match After Effects 1:1 with non-overlapping channels and smooth curves.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Motion Blur on Null-Driven Layers</span>
                  <span class="changelog-item-desc">Enabled velocity detection and sub-frame multi-sampling for layers animated via parent expressions.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-added">Added</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Timeline Empty State</span>
                  <span class="changelog-item-desc">Added centered 'Drop media here to import' placeholder with interactive dragover highlight.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.4.5 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.4.5</span>
                <span class="welcome-version-date">Sep 10, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-added">Added</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">OpenFishTools Warp Presets</span>
                  <span class="changelog-item-desc">Added Preset section under Beat Effects featuring one-click multi-layer adjustment presets (WARP1, WARP2, WARP3).</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Timeline Playhead Synchronization</span>
                  <span class="changelog-item-desc">Resolved playhead drift during background cache renders; frame-snapped preset placement precisely to the current playhead frame.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Wave Warp Effect Rendering</span>
                  <span class="changelog-item-desc">Enhanced Wave Warp canvas shader to support smooth-noise synthesis, directional angle rotation, and seamless edge tiling.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.4.4 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.4.4</span>
                <span class="welcome-version-date">Sep 10, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Debug Panel Relocation</span>
                  <span class="changelog-item-desc">Moved Debug / Layer Inspector from Composition Settings header to OpenFishTools settings panel.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">IndexedDB Storage Calculation</span>
                  <span class="changelog-item-desc">Accurate project database storage calculation including raw binary media blobs and frame render cache.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Template Editor Layout</span>
                  <span class="changelog-item-desc">Pinned media replacement dock to the top on desktop and enlarged touch-friendly cards on mobile.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">UI Scrollbar Visibility</span>
                  <span class="changelog-item-desc">Removed forced scrollbar hiding; enabled clean, theme-matched slim scrollbars across all scrollable lists.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-added">Added</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">OFTS Export Progress Modal</span>
                  <span class="changelog-item-desc">Real-time export progress indicator with DEFLATE Level 9 compression for fast and lightweight .ofts project files.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-added">Added</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">FSMB Effect &amp; Playback Popover</span>
                  <span class="changelog-item-desc">Fish Motion Blur velocity-based frame blending and long-press Play menu with Loop, Speed, and Cache controls.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Welcome Notice Refinement</span>
                  <span class="changelog-item-desc">Clean, objective presentation with complete transparency regarding the active Alpha development phase.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.4.3 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.4.3</span>
                <span class="welcome-version-date">Sep 08, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Multi-layer Keyframe Shift</span>
                  <span class="changelog-item-desc">Synchronized keyframe shifting when adjusting multi-layer duration in the timeline.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Expression Persistence</span>
                  <span class="changelog-item-desc">Ensured layer expression scripts persist intact across project serialization and undo/redo states.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Preview RAM Cache Optimization</span>
                  <span class="changelog-item-desc">Dynamic frame memory management and cache clamping for smoother 60 FPS playback.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.4.2 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.4.2</span>
                <span class="welcome-version-date">Sep 05, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">OFTS Memory Crash Prevention</span>
                  <span class="changelog-item-desc">Sanitizes canvas buffers, frame caches, and blob URLs before exporting large projects to prevent browser tab crashes.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Runtime Memory Sanitization</span>
                  <span class="changelog-item-desc">Periodic garbage collection of canvas buffer references during editor page navigation.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.4.1 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.4.1</span>
                <span class="welcome-version-date">Sep 02, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-added">Added</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Multi-layer Selection &amp; Drag</span>
                  <span class="changelog-item-desc">Select and drag multiple layers simultaneously across the timeline.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-added">Added</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Null Object &amp; Layer Parenting</span>
                  <span class="changelog-item-desc">Hierarchical transform parenting between layers and null object controllers.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-added">Added</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Group Masking (Alight Motion style)</span>
                  <span class="changelog-item-desc">Mask and Exclude group creation with destination-in and destination-out blend modes.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-fixed">Fixed</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Audio Scrubbing Glitch</span>
                  <span class="changelog-item-desc">Eliminated audio noise artifacts during rapid timeline playhead scrubbing.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.3.0 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.3.0</span>
                <span class="welcome-version-date">Aug 25, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-added">Added</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Modular Layer Effects Registry</span>
                  <span class="changelog-item-desc">Extensible modular JavaScript layer effects plugin architecture under effects/.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-added">Added</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Interactive Graph Curve Editor</span>
                  <span class="changelog-item-desc">Interactive bezier curve editor with control nodes, tangent lines, and timing presets.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-improved">Improved</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Matcha Theme Standardization</span>
                  <span class="changelog-item-desc">Standardized color tokens from css/theme.css and 100% Cal Sans typography.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.2.0 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.2.0</span>
                <span class="welcome-version-date">Aug 15, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-added">Added</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Motion Blur Engine &amp; Text Layers</span>
                  <span class="changelog-item-desc">Integrated motion blur calculation, typography text layer editor, and vector shape library.</span>
                </div>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-added">Added</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">Responsive Splitter Handle</span>
                  <span class="changelog-item-desc">Vertical pill drag handle for fluid dynamic timeline pane resizing on desktop and tablet.</span>
                </div>
              </div>
            </div>

            <!-- Version 0.1.0 -->
            <div class="welcome-version-block">
              <div class="welcome-version-header">
                <span class="welcome-version-pill">v0.1.0</span>
                <span class="welcome-version-date">Aug 01, 2026</span>
              </div>
              <div class="welcome-changelog-item">
                <span class="changelog-badge badge-added">Added</span>
                <div class="changelog-item-content">
                  <span class="changelog-item-title">First Public Release</span>
                  <span class="changelog-item-desc">Initial launch of FishTools Studio, multi-layer timeline, and native .ofts project format.</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="welcome-features-list">
          <div class="welcome-feature-item">
            <div class="welcome-feature-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                <path d="M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm-7 12h-2v-2h2v2zm0-4h-2V6h2v4z"/>
              </svg>
            </div>
            <div class="feature-text">
              <strong>Bug Reports &amp; Feedback</strong>
              <span>Encountered an issue or error? Send feedback to help improve upcoming releases.</span>
            </div>
            <a href="https://www.cutefish.my.id/#contact" target="_blank" rel="noopener noreferrer" class="welcome-link-btn" aria-label="Send Feedback">
              <span>Feedback</span>
              <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor">
                <path d="M19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z"/>
              </svg>
            </a>
          </div>
        </div>
      </div>

      <footer class="welcome-modal-footer">
        <label class="welcome-dismiss-label">
          <input type="checkbox" id="welcome-dismiss-checkbox" class="welcome-dismiss-checkbox">
          <span>Don't show again</span>
        </label>
        <div class="welcome-footer-btns">
          <button type="button" class="modal-btn-secondary" onclick="openDonateFromWelcome()">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
              <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>
            </svg>
            <span>Donate</span>
          </button>
          <button type="button" class="modal-btn-create" onclick="closeWelcomeModal()">
            <span>Get Started</span>
          </button>
        </div>
      </footer>
    </div>
  `;

  function getLatestVersion() {
    const match = WELCOME_MODAL_CARD_HTML.match(/welcome-version-pill">v?([^<]+)<\/span>/);
    return match ? match[1].trim() : '';
  }

  function ensureMounted(forceImmediate) {
    const container = document.getElementById('modal-welcome');
    if (!container) return;
    if (container.querySelector('.welcome-modal-card')) return;

    const existingTemplate = container.querySelector('template');
    if (existingTemplate && !forceImmediate) return;

    const isEditorShell = !!document.querySelector('.editor-viewport, .desktop-workstation, .desktop-viewport');
    if (isEditorShell && !forceImmediate) {
      const tmpl = document.createElement('template');
      tmpl.id = 'template-modal-welcome';
      tmpl.innerHTML = WELCOME_MODAL_CARD_HTML;
      container.innerHTML = '';
      container.appendChild(tmpl);
    } else {
      container.innerHTML = WELCOME_MODAL_CARD_HTML;
    }
  }

  function closeWelcomeModalFallback() {
    const checkbox = document.getElementById('welcome-dismiss-checkbox');
    if (checkbox && checkbox.checked) {
      try {
        localStorage.setItem('oft_seen_welcome_v1', '1');
      } catch (_) {}
    }
    if (window.Modal && typeof window.Modal.close === 'function') {
      window.Modal.close();
    }
  }

  function openDonateFromWelcomeFallback() {
    const checkbox = document.getElementById('welcome-dismiss-checkbox');
    if (checkbox && checkbox.checked) {
      try {
        localStorage.setItem('oft_seen_welcome_v1', '1');
      } catch (_) {}
    }
    if (window.Modal && typeof window.Modal.open === 'function') {
      window.Modal.open('modal-donate');
    }
  }

  function toggleQrisDisplayFallback() {
    const content = document.getElementById('donate-qris-content');
    const arrow = document.getElementById('qris-arrow-icon');
    if (!content) return;
    const isHidden = content.classList.contains('is-hidden') || content.style.display === 'none' || (!content.style.display && getComputedStyle(content).display === 'none');
    if (isHidden) {
      content.classList.remove('is-hidden');
      content.style.display = 'flex';
      if (arrow) arrow.classList.add('is-open');
    } else {
      content.classList.add('is-hidden');
      content.style.display = 'none';
      if (arrow) arrow.classList.remove('is-open');
    }
  }

  if (typeof window !== 'undefined') {
    window.FishWelcomeModal = {
      ensureMounted: ensureMounted,
      getLatestVersion: getLatestVersion,
      getHtml: function () { return WELCOME_MODAL_CARD_HTML; }
    };
    if (typeof window.closeWelcomeModal !== 'function') {
      window.closeWelcomeModal = closeWelcomeModalFallback;
    }
    if (typeof window.openDonateFromWelcome !== 'function') {
      window.openDonateFromWelcome = openDonateFromWelcomeFallback;
    }
    if (typeof window.toggleQrisDisplay !== 'function') {
      window.toggleQrisDisplay = toggleQrisDisplayFallback;
    }

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { ensureMounted(false); });
    } else {
      ensureMounted(false);
    }
  }
})();
