# Beat Extension & BeatMark Reference (`Extension/beat_effects.js`)

Use Studio's native Beat Extension tools via MCP `run_extension_tool` instead of manually recreating shake/bounce expressions. Every Continuous Motion tool automatically creates a parented Null with expression sliders synced to `layer.markers`.

---

## 1. Reading & Managing BeatMarks via MCP

Use the `manage_beatmarks` MCP tool on the audio layer (or reference layer):

```json
// Inspect existing beatmarks placed by user
{ "tool": "manage_beatmarks", "args": { "layerId": "<audioLayerId>", "action": "get" } }

// Set curated beatmarks strictly inside Main/Loop range (seconds)
{ "tool": "manage_beatmarks", "args": { "layerId": "<audioLayerId>", "action": "set", "markers": [3.95, 4.42, 4.89, 5.36, 5.83, 6.30, 8.18] } }

// Clear markers outside Main/Loop if AUTO_MARK stamped Intro/Outro
{ "tool": "manage_beatmarks", "args": { "layerId": "<audioLayerId>", "action": "remove", "minSec": 0, "maxSec": 3.90 } }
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
