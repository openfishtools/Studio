---
name: jedag-jedug-3d
description: >-
  Complete workflow for building 3D Jedag Jedug (JJ 3D) music-synced edits in
  OpenFishTools Studio via MCP. Use this skill whenever the user asks to create,
  remake, or polish a Jedag Jedug / JJ / JJ 3D / AM-style beat-synced edit,
  3D room beat animation, or glowing cutout outline edit in OpenFishTools Studio.
---

# Jedag Jedug 3D (JJ 3D) Workflow — OpenFishTools Studio

Follow this exact 5-stage workflow when creating a 3D Jedag Jedug edit in OpenFishTools Studio via MCP (`http://127.0.0.1:3000/mcp`).

---

## Stage 0 — Ask the User First (Mandatory Pre-Flight)

Never assume song structure, beatmark placement, precompose style, or beat-extension intensity. Before placing beatmarks or beat effects, ask the user:

1. **Song Sections, BeatMarks & Media Pool Assets**:
   - Call `get_project_state` first — it directly returns timeline `markers`, `namedMarkers` (e.g., `Intro`, `Main`, `Drop`, `Loop`, `Outro`), `beatmarks`, `markerNames`, AND the project's existing **`mediaPool`** (`mediaPoolCount`, `mediaPool` with `mediaId`, `name`, `type`, `width`, `height`, `duration`, `httpUrl`, `filePath`).
   - Always check `mediaPool` (or call `list_media` / read `studio://project/media`) and inspect photos visually via `get_media({ mediaId })` **before** asking the user for local file paths — if the user already imported photos/videos/audio into the Studio Media Pool, place them directly with `create_layer({ type: "image"|"video"|"audio", mediaId })`!
   - For the full combined view of timeline/named markers AND audio/visual layer markers, call `manage_beatmarks({ action: "get" })` (defaults to `scope: "all"` so timeline and named markers are never missed even when `layer.markers` is empty).
   - If the user has not placed or named section markers yet, ask which timestamp ranges are **Intro**, **Main**, **Loop** (or Bridge), and **Outro**, and confirm beatmarks before animating.
   - **Rule**: Never blindly run `AUTO_MARK` across the entire track — `AUTO_MARK` is ~50/50 (not every song follows bass transients, and BPM grids stamp markers over Intro and Outro, which ruins the pacing). If `AUTO_MARK` is used as a helper, always trim markers outside the active **Main / Loop** ranges using `manage_beatmarks({ action: "remove", minSec, maxSec })` (defaults to `scope: "all"` so both timeline and layer markers are cleaned).
2. **Precompose Preference** *(user taste)*:
   - **Precompose (Clean/Tidy)**: Group the Base 3D Room + Master Swing Null into a Precomp (`group_layers`) before attaching Beat Extension shakes.
   - **Open Timeline (Visible Craft)**: Keep all layers expanded and attach Beat Extensions directly to the Master 3D Null / Camera.
3. **Beat Extension Vibe / Intensity** *(user taste)*:
   - **Soft Aesthetic**, **Balanced Y2K JJ**, or **Hardcore AM** — see [references/beat_extensions.md](./references/beat_extensions.md) for the exact `Extension/beat_effects.js` combos.

---

## Stage 1 — Build the Base 3D Room (Before Any Beat Animation)

Always finish a clean, balanced **Base** before animating beats. Call `get_project_state` first to read `width`, `height`, `coordinateSystem`, and existing timeline `markers` / `namedMarkers`.

### 1.1 Deep 3D Room Shell
- Use `threeDEngine: "classic"` for bright pastel/Y2K vibrant edits (no dark lighting falloff) or `"advance"` only when physically lit 3D geometry/reflections are requested.
- Set `cameraLens: 50` (`scaleW: compW`, `scaleH: compH`) on the camera layer to prevent curved edge distortion (`camLens < 50` applies lens warp in `fishtool-engine.js`).
- Build a **deep** 3D room spanning `Z = -1300` (back wall) to `Z = +600` (front opening) with matching Left, Right, Ceiling, Floor, and Back planes so wide camera swings never reveal black corners.

### 1.2 Hero Cutout + Glowing Pop Outline (Signature Recipe)
1. Place the clean transparent **Hero Cutout** at the center of the room (`posX: compW/2`, `posZ: -70`).
2. **Duplicate** the Hero layer (`Hero_Outline`), place it directly behind the Hero (`posZ: -76`, stack index immediately below Hero), and attach this 3-effect stack via `manage_layer_effects`:
   - `matte-choker`: negative `choke` (`-12` to `-22`, `softness: 0–2`) to dilate/expand the alpha silhouette like Minimax.
   - `texture-flux`: `color1` and `color2` harmonious with the room palette (`fluxScale: 40–55`, `fluxSpeed: 55–80`, `opacity: 100`).
   - `deep-glow`: `radius: 65–95`, `exposure: 75–125`, `coreBoost: 130–170`, `threshold: 45–65`, tinted to the theme accent so the silhouette **POPs** sharply against the 3D background.

### 1.3 Multi-Plane Cute Props (Front & Back — Zero Collisions)
Layer cohesive theme-matched props across **3 depth zones** so Y-axis swings create dramatic parallax without obstructing the subject's face:
- **Back Zone (`Z = -900` to `-220`)**: Deep floating clouds, sparkles, wall stickers, spinning flowers, and an optional architectural **Archway / Window Frame** (`Z ≈ -380`) directly behind the Hero for *room-inside-a-room* depth.
- **Hero Zone (`Z = -76` to `-70`)**: `Hero_Outline` behind `Hero_Cutout`.
- **Foreground Zone (`Z = +160` to `+380`)**: Left/Right framing pillars, corner clouds, coquette bows, bottom-center flowers, butterflies, glowing hearts, and soft-blur lens bokeh elements placed strictly along **edges and lower/upper corners** — never colliding with the Hero's face.

> **Critical WebGL Batching Rule**: Layers carrying 2D effects (`matte-choker`, `texture-flux`, `deep-glow`) break the WebGL 3D depth batch. Always keep **timeline stack order** aligned with Z depth:
> `Foreground props` (lowest indices / top) → `Hero_Cutout` → `Hero_Outline` → `Back props` → `3D Room Shell` (highest indices / bottom).

---

## Stage 2 — 3D Beat Swing (Y-Axis) + Pulse Variation

Once the Base 3D Room and BeatMarks (`t[0], t[1], ..., t[N]`) are ready:

1. **Master 3D Null Rig**:
   - Create a 3D Null (`JJ_Master_Null`, `is3D: true`) at composition center `(compW/2, compH/2, 0)`.
   - Parent all 3D Room elements (walls, back props, Hero, Hero_Outline, foreground props) to `JJ_Master_Null` — **or** parent the 3D Camera to a center 3D Null.
   - Remember: in Studio, parented children keep bind-pose world coordinates (`parentPos + offset`).
2. **Alternating Y-Axis Swing (`rotY`)**:
   - On active beat marks inside **Main / Loop**, alternate `rotY` between **`+A°`** and **`-A°`** where `A` is **`6°` to `12°`** (e.g., `+8° → -8° → +8° → -8°`).
   - Use a **snappy fast-out / hold** easing curve: `ease: "expoOut"` (or cubic bezier `[0.16, 1.0, 0.3, 1.0]`) so every beat hits sharp and glides smoothly into the hold.
3. **Pulse Variation (Break Monotony!)**:
   - Never swing mechanically on every single beat for the entire song.
   - Pattern example across a **10-beat phrase**:
     - **Beats 1 → 5**: Normal alternating Y-axis swing (`+8°`, `-8°`, `+8°`, `-8°`, `+8°`).
     - **Beat 6 → Beat 10 (Pulse Hold)**: Place `+6°` at **Beat 6** and `-6°` directly at **Beat 10** — leaving **Beats 7, 8, and 9 completely empty** (no swing keyframes in between) so the room glides smoothly in one long breath across the pulse before snapping back on Beat 10.
   - Repeat with organic phrasing matching the song's vocal/drop cadence.

---

## Stage 3 — Optional Precompose & Beat Extension Combo

Do **not** hand-keyframe basic shakes or bounce expressions when Studio's built-in **Beat Extension** (`Extension/beat_effects.js`) already creates beat-marker-synced expression controllers automatically via `run_extension_tool`.

1. **Optional Precompose** *(per Stage 0 answer)*:
   - If user wants a clean timeline, call `group_layers` on the Base 3D Room + `JJ_Master_Null` (beat expressions read both composition timeline markers via `thisComp.marker` and layer markers via `thisLayer.marker`).
2. **Layer Beat Extensions via `run_extension_tool`**:
   - Select the target layer (Precomp or `JJ_Master_Null`) using `selectLayerIds`, then invoke tools from [references/beat_extensions.md](./references/beat_extensions.md) (e.g., `OSCILLATE`, `PANNING_MIX_PR`, `Y_BEAT`, `SCALE_BEAT`, `SHAKY`, `FLASH`, `BLUR`, `WARP`).
   - Whenever applying horizontal/vertical shakes on a 2D precomp or clipped frame, attach `tile` (`mirror: 1`) **before** the shake effect so edges never leak black borders.
3. **Intro & Outro Treatment**:
   - Keep **Intro** and **Outro** free of rapid JJ beat swings: use clean 3D object reveals, smooth camera pushes, or slow `IDLE_MOVE_*` drift into the Main beat drop, and end with a clean bloom/dark fade.

---

## Stage 4 — Visual Multi-Angle Verification

Never declare a JJ 3D edit finished without visually inspecting rendered frames via `capture_frame`:

1. Capture at least **3 timestamps** inside the Main 3D section:
   - A **Swing Left (`+rotY`)** beat frame
   - A **Swing Right (`-rotY`)** beat frame
   - A **Pulse Hold** or **Impact Hit** frame
2. Inspect each captured PNG and confirm:
   - **Zero black margins or wall gaps** at extreme `rotY` angles.
   - **Hero Outline POPs** cleanly behind Hero (`matte-choker` + `texture-flux` + `deep-glow`) without washing out the face.
   - **True front/back depth separation**: foreground props clearly shift faster than mid-back and deep-back props, and never collide with the Hero's face.
   - **BeatMarks & Beat Extensions** only fire on intended Main/Loop sections (not bleeding into Intro/Outro).
