# AGENTS.md — PixelArtFactory Engineering & Agent Usage Guide

## 1. Core Architectural Invariant (MANDATORY)

**GUI & CLI / Agent Parity Rule:**
- **Every feature in PixelArtFactory MUST be operable both through the graphical user interface (`src/ui`) AND through the command-line interface (`paf` / `src/cli`) for AI agents.**
- **For all future features, unless the user explicitly states otherwise, agent/CLI adaptation is REQUIRED as part of the definition of done.**
- Do **not** implement pixel-editing, layer, animation, color, transform, or I/O logic solely inside UI components.

### Required Implementation Flow for Any Feature
1. **Core Engine (`src/core/`)**: Implement the pure deterministic logic and register it as a typed `Operation` in `src/core/operations.ts` (and expose it on `DocumentManager` if stateful). `src/core` must remain **environment-agnostic** (no `window`, `document`, DOM canvas, or `node:fs` imports) so both Node.js CLI and browser GUI run identical pixel math.
2. **CLI & Batch Protocol (`src/cli/`)**: Expose the feature as:
   - a structured `paf` subcommand with deterministic flags and `--json` machine-readable output, AND
   - an operation supported by `paf exec` (JSON operation batching).
3. **GUI (`src/ui/`)**: Wire UI controls, shortcuts, and dialogs to dispatch the same core operations.
4. **Tests (`tests/`)**: Add tests covering both the core behavior and the CLI invocation.

---

## 2. Project Structure

```text
src/
├── core/        # Pure TypeScript pixel art engine (Document, Layers, Cels, Animation, Brushes, Selection, Blend, Color Adjust, Transform, PNG/GIF/Spritesheet codecs, ASCII Inspector, Operations dispatcher)
├── cli/         # `paf` CLI (Commander-based subcommands, JSON batch execution, local workspace bridge)
└── ui/          # Aseprite-inspired React + HTML5 Canvas GUI studio
tests/           # Vitest unit & end-to-end CLI tests
examples/        # Sample .paf.json sprites and exported assets
```

### Native Project Format (`.paf.json`)
- Human- and agent-inspectable JSON metadata (dimensions, palette, layers, blend modes, frames, durations, tags, active & multi-selected layers/frames, active pixel selection).
- **Non-destructive oversized / positioned cels**: Each cel stores its own canvas offset `(x, y)` and each cel buffer stores its own `(width, height)` with RLE + Base64 pixel data. Moving a layer outside the canvas or importing a larger image never truncates pixels — rendering/export clips to the canvas viewport while full off-canvas pixel data is preserved in memory and `.paf.json`.

---

## 3. Agent Workflow Guide (`paf` CLI)

Run via `npm run paf -- <command>` (dev/source) or `node dist/cli/index.js <command>` (built) or `npx paf <command>`.
Pass `--json` to any command for structured JSON output.

### Recommended Agent Loop for Creating or Editing Pixel Art
1. **Create or inspect a project**:
   - `paf new sprite.paf.json --width 32 --height 32 --palette endesga32`
   - `paf info sprite.paf.json --json`
   - `paf inspect sprite.paf.json` (renders an ASCII symbol map + color legend + bounding box so text-only agents can see exact pixels)
   - `paf cel info sprite.paf.json --layer Body --frame 0 --json` (inspect cel `(x, y, width, height)` & off-canvas bounds)
   - `paf export png sprite.paf.json --out preview.png --scale 8 --grid` (scaled preview with coordinate grid for multimodal vision verification)
2. **Draw & edit** (individual commands or fast batch execution):
   - Single commands: `paf draw pixel`, `paf draw stroke`, `paf draw line`, `paf draw rect`, `paf draw ellipse`, `paf draw fill`, `paf draw erase`, `paf draw eyedrop`, `paf draw outline`
   - Batch script (preferred for multi-step art creation):
     ```bash
     paf exec sprite.paf.json --ops ops.json
     # or pipe JSON array of Operation objects via stdin:
     cat ops.json | paf exec sprite.paf.json --stdin
     ```
3. **Layers, multi-selection, reordering, blending, transforms, color adjustments**:
   - `paf layer list|add|remove|rename|visibility|lock|opacity|blend|move|reorder|duplicate|merge-down|merge|flatten|select`
     - Multi-select & block reorder: `paf layer select sprite.paf.json Body Face --mode replace`, `paf layer reorder sprite.paf.json 4 --layers Body,Face`, `paf layer merge sprite.paf.json --layers Body,Face`
   - `paf select rect|ellipse|wand|all|none|invert`
   - `paf transform resize-canvas|resize-sprite|crop|trim|flip|rotate|shift`
     - Non-destructive off-canvas move: `paf transform shift sprite.paf.json 20 -10 --layers Body,Face` (preserves off-canvas pixels; use `paf cel crop-canvas` only if explicitly clipping)
   - `paf color hsl|bc|invert|grayscale|replace`
   - `paf palette list|add|set|remove|preset|extract`
4. **Animation**:
   - `paf frame list|add|duplicate|remove|duration|move|reorder|select`
     - Multi-select & block reorder: `paf frame select sprite.paf.json 0 2`, `paf frame reorder sprite.paf.json 4 --frames 0,2`
   - `paf cel info|clear|copy|link|unlink|crop-canvas`
   - `paf tag list|add|remove`
5. **Import & Export**:
   - `paf import png sprite.paf.json --in input.png`
   - `paf export png sprite.paf.json --out frame.png --frame 0 --scale 4`
   - `paf export spritesheet sprite.paf.json --out sheet.png --meta sheet.json --layout horizontal`
   - `paf export gif sprite.paf.json --out anim.gif --scale 4`
6. **Cross-Workspace Studio Launch & Live Remote Control**:
   - `paf studio start --detach --open --json` (launches GUI + Live API from any working directory)
   - `paf studio list --json` (discovers running `paf studio` and `npm run dev` instances via `~/.paf/instances.json`)
   - `paf studio stop --json`
   - `paf live info|inspect|exec|new|open|save|undo|redo|export|import` (real-time SSE sync to open GUI)
   - Universal `@live` / `@live:<port>` target supported as `<file>` in every `paf` subcommand!
   - Global Antigravity Skill lives in `skills/pixel-art-factory/` and syncs to `~/.gemini/config/skills/pixel-art-factory/` via `npm run install-skill`.

---

## 4. Feature Parity Checklist (Verify Before Merging Any Change)

- [ ] Core logic lives in `src/core` with zero DOM/Node-fs coupling.
- [ ] Typed `Operation` added to `src/core/operations.ts` and handled in `applyOperation`.
- [ ] CLI subcommand added/updated in `src/cli/` with `--json` support and `--help` docs.
- [ ] GUI updated in `src/ui/` using the same core operation.
- [ ] Undo/Redo works properly in `DocumentManager`.
- [ ] Automated tests pass (`npm test`) and build succeeds (`npm run build`).
