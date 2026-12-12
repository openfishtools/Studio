# Beat Extension & BeatMark Reference (`Extension/beat_effects.js`)

Use Studio's native Beat Extension tools via MCP `run_extension_tool` instead of manually recreating shake/bounce expressions. Every Continuous Motion tool automatically creates a parented Null with expression sliders synced to timeline beatmarks (`thisComp.marker`) and/or `layer.markers`.

---

## 1. Reading & Managing BeatMarks and Named Markers via MCP

Studio stores UI beatmarks and named section markers (`Intro`, `Main`, `Drop`, `Loop`, `Outro`) on the composition timeline (`currentProjectState.beatmarks` + `markerNames`), while `AUTO_MARK` and layer-scoped operations may also populate `layer.markers`.

- `get_project_state` (`studio://project/current`) includes `markers`, `namedMarkers`, `beatmarks`, and `markerNames` immediately on first inspection.
- `manage_beatmarks` supports `scope: "all" | "timeline" | "layer"`:
  - `action: "get"` defaults to `scope: "all"` and returns structured entries `{ time, timeSec, name?, label?, color?, source, layerId }` plus `namedMarkers`, `timelineMarkers`, and `layerMarkers`.
  - `action: "set" | "add"` accepts either plain numeric timestamps (`number[]`) or marker objects (`{ time, name?, label?, color? }`), defaulting to `scope: "timeline"` when `layerId` is omitted (so markers render directly on the Studio UI ruler).
  - `action: "remove" | "clear"` defaults to `scope: "all"` so deleted ranges are cleared from both timeline ruler and layers.

```json
// Inspect ALL existing timeline beatmarks, named markers, and layer markers
{ "tool": "manage_beatmarks", "args": { "action": "get" } }

// Inspect strictly timeline/ruler markers (including named section markers)
{ "tool": "manage_beatmarks", "args": { "action": "get", "scope": "timeline" } }

// Set curated beatmarks & named section markers on the timeline ruler
{
  "tool": "manage_beatmarks",
  "args": {
    "action": "set",
    "scope": "timeline",
    "markers": [
      { "time": 0, "name": "Intro" },
      { "time": 3.95, "name": "Main Drop" },
      4.42, 4.89, 5.36, 5.83, 6.30,
      { "time": 8.18, "name": "Outro" }
    ]
  }
}

// Add or rename a marker at an existing timestamp
{ "tool": "manage_beatmarks", "args": { "action": "add", "scope": "timeline", "markers": [{ "time": 4.42, "name": "Pulse" }] } }

// Clear markers outside Main/Loop if AUTO_MARK stamped Intro/Outro (cleans both timeline & layers)
{ "tool": "manage_beatmarks", "args": { "action": "remove", "minSec": 0, "maxSec": 3.90 } }
```

Optional assistant (only when user requests auto-detection as a starting draft, then trim Intro/Outro):
```json
{ "tool": "run_extension_tool", "args": { "toolName": "AUTO_MARK", "selectLayerIds": ["<audioLayerId>"] } }
```

---

## 2. Beat Extension Tool Catalog (`run_extension_tool`)

Pass `selectLayerIds: ["<targetLayerId>"]` when invoking any tool below.

### Continuous Motion Beat Nulls (Marker-Driven)
| Tool ID | Motion Effect | Best Used For |
| :--- | :--- | :--- |
| `OSCILLATE` | Elastic sine bounce per beat | Essential JJ base bounce on top of 3D Y-swing |
| `SHAKY` | Energetic organic beat shake | High-energy drops & hardcore AM hits |
| `SWING` | 2D rotational swing on beats | Extra rotational punch alongside 3D Y-swing |
| `Y_BEAT` | Downward vertical kick per beat | Classic JJ downward thump |
| `Y_FLIP` | Alternating up/down beat kicks | Bouncy rhythmic alternation |
| `X_BEAT` | Horizontal kick per beat | Sideways punch accents |
| `X_FLIP` | Alternating left/right kicks | Energetic side-to-side JJ |
| `SCALE_BEAT` | Zoom pulse punch on every beat | Strong bass-drop scale impact |
| `SCALE_OVERLAP` | Overlapping zoom pump | Smooth continuous zoom flow |
| `PANNING_POS` | Stepped X/Y position pan across beats | Adds lively spatial drift beyond plain L/R |
| `PANNING_ROT` | Stepped Z-rotation drift | Subtle camera roll groove |
| `PANNING_SCALE` | Stepped zoom-in/out drift | Breathing camera scale |
| `PANNING_MIX_PR` | Combined Position + Rotation panning | Best all-around motion layer over 3D Swing |
| `PANNING_MIX_ALL` | Combined Position + Rotation + Scale | Full dynamic movement layer |
| `IDLE_MOVE_1`..`6` | Smooth floating idle motion patterns | Intro, Outro, or Pulse-hold floating feel |

### Impact / Current-Beat Accent Tools
| Tool ID | Effect | Best Used For |
| :--- | :--- | :--- |
| `FLASH` / `EXPO` | Exposure flash burst on beat | Main drop entry & major beat accents |
| `BLUR` / `LENS` | Quick lens/motion blur pop | Whip cuts & hard beat hits |
| `WARP` / `WARP1` / `WARP2` | Wave warp distortion hit | Bass impact & transition punch |
| `FISHEYE` | Fish-eye ripple punch | Aggressive drop accents |
| `MIDWAVE` | Mid-frame wave hit | Vocal/synth swell accents |
| `GHST` | Ghost echo trail | Dreamy/Y2K or hardcore accent beats |
| `HUESPIN` | Color hue spin beat | Neon/cyberpunk beat accents |

---

## 3. Recommended Combos by User Taste

Ask the user which flavor they prefer during Stage 0:

1. **Soft Aesthetic / Cute Y2K JJ**:
   - Base 3D Room (`rotY ±6°–8°` + Pulse hold)
   - Beat Extensions: `OSCILLATE` + `PANNING_MIX_PR` (light) + `FLASH` on drop transitions only.
2. **Balanced Classic JJ 3D**:
   - Base 3D Room (`rotY ±8°–10°` + Pulse hold)
   - Beat Extensions: `OSCILLATE` + `Y_BEAT` + `PANNING_MIX_PR` + `SCALE_BEAT` + `FLASH` & `BLUR` on major drops.
3. **Hardcore AM / Heavy JJ**:
   - Base 3D Room (`rotY ±10°–14°` + Pulse hold)
   - Beat Extensions: `SHAKY` + `OSCILLATE` + `X_FLIP` or `Y_FLIP` + `SCALE_BEAT` + `WARP`/`FISHEYE` + `FLASH` + `BLUR` (always add `tile` with `mirror: 1` before shake layers so edges never leak!).
