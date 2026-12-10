# OpenFishTools Studio — MCP (Standalone Desktop Exclusive)

OpenFishTools Studio's **Model Context Protocol (MCP `2025-03-26`)** integration is **exclusive to the OpenFishTools Studio Standalone desktop app** (macOS / Windows).

- Runs natively inside Standalone's Rust backend — **zero Node.js required**.
- Strictly bound to loopback **`http://127.0.0.1:3000/mcp`** (automatically falls back to `3001..=3010` if `3000` is in use; check the green **MCP** status pill in Standalone's header and click **Copy URL**).
- Automatically stays in sync with `mcp/manifest.json` and workflow skills under `mcp/skills/*/SKILL.md` (including `jedag-jedug-3d`) whenever Standalone syncs Studio from GitHub.

---

## Connect Any MCP Client

Launch **OpenFishTools Studio Standalone** on desktop, then point your MCP client to the Streamable HTTP endpoint shown in the header **MCP** pill:

```json
{
  "mcpServers": {
    "openfishtools-studio": {
      "serverUrl": "http://127.0.0.1:3000/mcp"
    }
  }
}
```

## Capabilities

- **33 Tools**: Project management, full 2D/3D layer CRUD, keyframes & expressions, 80+ effects, 3D PBR materials, Extension tools (`AUTO_MARK`, `OSCILLATE`, `PANNING_MIX_PR`, `GEN_3D_*`, etc.), `manage_beatmarks`, `read_studio_skill`, local file import (`<= 150MB` allowlisted), live `capture_frame` visual feedback, `batch_operations`, Undo/Redo, Template Editor slots, and disk export.
- **8 Resources**: `studio://sessions`, `studio://project/current`, `studio://project/layers`, `studio://registry/effects`, `studio://registry/extensions`, `studio://registry/fonts`, `studio://skills`, and `studio://skills/jedag-jedug-3d`.
- **4 Prompts**: `create_3d_title`, `create_3d_png_logo`, `beat_synced_edit`, and `create_jedag_jedug_3d`.
