---
name: pixel-art-factory
description: >-
  Create, edit, animate, inspect, and export pixel art using PixelArtFactory (`paf`) from ANY workspace
  without opening the PixelArtFactory source repository. Use this skill whenever the user asks to draw
  pixel art, design game sprites/icons/tilesets, animate sprite frames, export PNG/spritesheets/GIFs,
  launch the PixelArtFactory studio, or connect to and edit inside a running PixelArtFactory GUI window.
---

# PixelArtFactory Agent Skill (`paf`)

PixelArtFactory is a local Aseprite-inspired pixel art & animation studio with 100% GUI and CLI parity.
You can invoke it from **any working directory** — either headlessly on `.paf.json` files, by launching your own live GUI Studio, or by attaching to a Studio window the user already opened.

## 1. CLI Invocation (Works From Any Workspace)

Use the globally linked `paf` command directly:
```bash
paf --version
```
If `paf` is not found on `PATH`, fall back to the compiled binary path:
```bash
node "E:/VibeProjects/PixelArtFactory/dist/cli/index.js" --version
```
Always pass `--json` for machine-readable structured output.

## 2. Choose the Right Connection Mode

Always check for an already-running Studio first when the user mentions "my open canvas", "connect to the tool", or wants to watch live edits:

```bash
paf studio list --json
```

| Situation | Mode | Commands |
| :--- | :--- | :--- |
| **User already started PixelArtFactory** (`paf studio` on `:4173` or `npm run dev` on `:5173`) | **Connect Live** | Use `paf live ...` or pass `@live` (or `@live:<port>`) as `<file>` in **any** `paf` command. Changes appear in the user's browser immediately via SSE and support `Ctrl+Z` Undo. |
| **User wants to see/edit in GUI, none running yet** | **Self-Launch Live Studio** | In a normal shell run `paf studio start --detach --open --json` (add `--file path/to/sprite.paf.json` if opening a file). **Important for sandboxed agent shell tools** (e.g., Antigravity `run_command` which terminates child processes when a non-daemon command exits): start the foreground server `paf studio start --port 4173` with `IsDaemon: true` so it stays alive across turns! Then operate via `paf live ...` / `@live`. |
| **Pure asset generation / CI / no GUI needed** | **Headless File Mode** | Run `paf new`, `paf exec`, `paf inspect`, `paf export` directly on `.paf.json` paths in the user's current workspace. |

> **Workspace paths**: `paf live open <file>`, `paf live save <file>`, `paf live export ... --out <path>`, and `paf live import ... --in <path>` automatically resolve paths relative to **your current working directory**, even if the Studio was started elsewhere.

## 3. Core Workflow Loop for Creating or Editing Pixel Art

### Step A — Attach or Initialize
- **If connecting to user's open Studio**:
  ```bash
  paf live info --json
  paf live inspect --frame 0
  ```
- **If starting a fresh Studio for the user**:
  ```bash
  paf studio start --detach --open --json
  paf live new -W 32 -H 32 --name hero --palette endesga32 --file assets/hero.paf.json --json
  ```
- **If working headless on disk**:
  ```bash
  paf new assets/hero.paf.json -W 32 -H 32 --palette endesga32 --json
  ```

### Step B — Draw & Animate via Atomic JSON Batching (`exec`)
Prefer `paf live exec --stdin --json` (or `paf exec <file> --stdin --json`) to send an entire structured layer/frame build in one fast, single-undo operation instead of dozens of tiny commands:
- Organize art into clean layers (bottom -> top): e.g. `Shadow` (`multiply`, opacity ~140), `Base` (`normal`), `Shading` / `Highlights` (`screen` or `addition`), `Details`, and apply `auto-outline` (`4-way`) on silhouette layers.
- Use `cel-link` for static parts across animation frames (e.g., ground shadow or background), and `frame-duplicate` + `shift` / `set-pixels` for smooth squash-and-stretch or walk cycles.
- Moving layers outside the canvas (`shift`) is **non-destructive**: off-canvas pixels are preserved in memory and `.paf.json`, clipped only on render/export.
- Remember: **every** single `paf` subcommand (`draw`, `layer`, `frame`, `cel`, `select`, `transform`, `color`, `palette`, `tag`, `export`, `import`) also accepts `@live` in place of `<file>`.

For exact command flags and all JSON `Operation` schemas, read [references/cli-and-ops.md](./references/cli-and-ops.md) (or run `paf ops`).

### Step C — Visually Verify Your Work (Mandatory Quality Gate)
Never assume pixel art looks right blindly:
1. **Text-grid check**: Run `paf live inspect --frame 0` (or `paf inspect <file> --frame 0`) to inspect exact pixel coordinates, bounding box, and color counts.
2. **Visual image check** (recommended for multimodal inspection): Export a scaled preview with coordinate gridlines and view it with `read_file`:
   ```bash
   paf live export png --out /tmp/preview.png --scale 8 --grid --json
   # or headless:
   paf export png assets/hero.paf.json --out preview.png --scale 8 --grid --json
   ```
3. Check silhouette clarity, symmetry, contrast, eye/feature alignment, and animation consistency across frames; refine with follow-up `exec` operations if anything looks off.

### Step D — Save & Export Deliverables
- Save the editable native project file:
  ```bash
  paf live save assets/hero.paf.json --json
  ```
- Export game-ready / shareable formats as requested:
  ```bash
  paf live export png --out assets/hero.png --scale 1 --json
  paf live export spritesheet --out assets/hero_sheet.png --meta assets/hero_sheet.json --layout horizontal --scale 1 --json
  paf live export gif --out assets/hero.gif --scale 4 --json
  ```
- If you launched a temporary detached Studio that the user does not want kept open, stop it cleanly:
  ```bash
  paf studio stop --json
  ```
- If the user wants to keep painting in it, tell them the live Studio URL returned by `paf studio start` (e.g. `http://127.0.0.1:4173`).
