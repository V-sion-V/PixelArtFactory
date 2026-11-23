# PixelArtFactory

An **Aseprite-inspired pixel art & animation studio** engineered from day one for **100% GUI + CLI / AI Agent parity**.

Every pixel-editing, layer, blending, selection, color adjustment, resize/transform, animation, and export capability runs through a single pure TypeScript engine (`src/core`) exposed identically to:
- **Humans** via a responsive, dark-themed Aseprite-style web studio (`src/ui`)
- **AI Agents & scripts** via the `paf` command-line interface (`src/cli`) with structured `--json` output, ASCII/ANSI visual inspection, and atomic JSON operation batching (`paf exec`)

> See [AGENTS.md](./AGENTS.md) for the mandatory GUI ↔ CLI parity rules and full agent workflow reference.

---

## Features (v0.1)

- **Brushes & Drawing Tools**:
  - 7 brush shapes: `square`, `circle`, `diamond`, `hline`, `vline`, `diag-right`, `diag-left`
  - Adjustable size (`1..64px`), opacity, Aseprite-style **Pixel-Perfect** 1px mode, **Horizontal / Vertical Mirror Symmetry**
  - Pencil/Brush (`B`), Eraser (`E`), Paint Bucket Flood Fill (`G` — contiguous/global & tolerance), Eyedropper (`I` or `Alt+Click`), Line (`L`), Rectangle (`U`), Ellipse (`Shift+U`), Move/Shift (`V`, optional wrap-edges for tiles)
- **Selections & Clipboard**:
  - Rectangular Marquee (`M`), Elliptical Marquee (`Shift+M`), Magic Wand (`W`), Replace / Add / Subtract modes, Select All / Deselect / Invert, Cut / Copy / Paste / Clear, animated Marching Ants
  - All drawing, color adjustments, flips, and shifts respect the active selection mask
- **Palettes & Color Adjustments**:
  - Built-in presets (`endesga32`, `db32`, `pico8`, `sweetie16`, `gameboy`, `grayscale16`), FG/BG swatches with swap (`X`), HSL + Alpha sliders, palette extraction from canvas
  - Hue / Saturation / Lightness, Brightness / Contrast, Replace Color (with tolerance), Invert, Grayscale, and **Auto-Outline** (`4-way`, `8-way`, `inside`)
- **Sizing & Transforms**:
  - Canvas Size with 9-point anchor grid, Sprite Size (nearest-neighbor pixel scaling), Crop to Selection, Trim Transparent Borders, Flip Horizontal/Vertical, Rotate 90°/180°/270°
- **Layers & Blending**:
  - Unlimited layers, visibility, lock, opacity, reorder, duplicate, merge down, flatten
  - 9 blend modes: `normal`, `multiply`, `screen`, `overlay`, `darken`, `lighten`, `addition`, `difference`, `soft-light`
- **Animation**:
  - Layers × Frames timeline matrix, per-frame duration (ms), real-time playback + live mini-preview, **Onion Skinning** (`O`), **Linked Cels** (shared buffers across frames), named Animation Tags (`forward`, `reverse`, `pingpong`)
- **Save, Import, Export & Live Agent Sync**:
  - Lossless `.paf.json` native project format (compact RLE+Base64 pixel buffers)
  - Export **PNG** (with integer scaling & optional pixel grid), **Spritesheet** (horizontal/vertical/grid + Aseprite-compatible JSON metadata), and **Animated GIF**
  - Import **PNG**
  - **Live Workspace Sync**: Open/save `.paf.json` files directly from the GUI (`Workspace` button) and toggle `Live Sync` to watch an AI agent edit the sprite in real time via `paf` CLI!

---

## Quick Start

```bash
npm install
```

### 1. Launch the GUI Studio
```bash
npm run dev
```
Open `http://127.0.0.1:5173/` in your browser. Click **Workspace** to open the sample animated sprite `examples/slime-knight.paf.json` (which was created entirely using the `paf` CLI!).

### 2. Use the CLI (`paf`) for AI Agents & Scripting
```bash
# Build production web app + CLI bundle
npm run build

# Run CLI (via built bundle or tsx dev wrapper)
node dist/cli/index.js --help
# or:
npm run paf -- --help
```

Example agent workflow:
```bash
# Create a 32x32 project
node dist/cli/index.js new hero.paf.json -W 32 -H 32 --palette endesga32 --json

# Draw with brush shapes, shapes, auto-outline, layers, and animation
node dist/cli/index.js draw ellipse hero.paf.json 8 8 16 16 --color "#63c74d" --filled
node dist/cli/index.js draw outline hero.paf.json --color "#181425" --mode 4-way

# Or execute dozens of operations atomically via JSON batch:
node dist/cli/index.js ops
cat ops.json | node dist/cli/index.js exec hero.paf.json --stdin --json

# Inspect exact pixel grid in text (for LLM agents)
node dist/cli/index.js inspect hero.paf.json --frame 0

# Export PNG (scaled with grid), Spritesheet, and Animated GIF
node dist/cli/index.js export png hero.paf.json --out preview.png --scale 8 --grid
node dist/cli/index.js export spritesheet hero.paf.json --out sheet.png --meta sheet.json --scale 4
node dist/cli/index.js export gif hero.paf.json --out anim.gif --scale 4
```

### 3. Global CLI, Live Studio & Antigravity Agent Skill (Use From Any Workspace!)
Install `paf` globally and register the `pixel-art-factory` Skill so AI agents can launch or connect to PixelArtFactory from **any project directory** without opening this repository:
```bash
npm run build
npm link
npm run install-skill
```

Then from **any workspace**:
```bash
# Launch live GUI Studio in background (or detect an already-running GUI!)
paf studio start --detach --open --json
paf studio list --json

# Operate LIVE inside the open browser Studio (user watches updates in real time!)
paf live new -W 32 -H 32 --name hero --json
cat ops.json | paf live exec --stdin --json
paf draw ellipse @live 8 8 16 16 --color "#63c74d" --filled
paf live save ./assets/hero.paf.json --json
paf live export gif --out ./assets/hero.gif --scale 4 --json
paf studio stop --json
```

### 4. Installing on Another Computer (From Git / Copied Repository)

**Prerequisite**: Node.js v20+ (includes `npm`).

1. Clone this repository (or copy the folder without `node_modules/` and `dist/`) onto the target machine.
2. Run the 4 setup commands inside the repository root:
   ```bash
   npm install           # Install dependencies
   npm run build         # Build web GUI (dist/web) and CLI (dist/cli/index.js)
   npm link              # Install global `paf` command onto PATH (prefix `sudo` on macOS/Linux if needed)
   npm run install-skill # Install global `pixel-art-factory` Skill into ~/.gemini/config/skills/
   ```
3. Verify from **any other directory**:
   ```bash
   paf --version
   paf studio start --open
   ```
   - Antigravity agents in any workspace on that computer will now automatically discover `pixel-art-factory` and can launch or connect to your running Studio.
   - To use the skill with other agent tools (Claude Code / Codex / Cursor), copy `skills/pixel-art-factory/` into that tool's global skills folder.

### 5. Run Tests & Typecheck
```bash
npm run typecheck
npm test
```
