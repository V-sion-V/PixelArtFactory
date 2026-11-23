# PixelArtFactory (`paf`) CLI & JSON Operations Reference

## 1. Studio Lifecycle & Live Remote Control

```bash
# Discover running instances (standalone `paf studio` AND Vite `npm run dev`)
paf studio list --json

# Launch Studio in background from ANY directory (opens on http://127.0.0.1:4173)
paf studio start --detach --open --json
paf studio start --port 4174 --file ./sprites/boss.paf.json --cwd . --detach --json

# Stop a standalone Studio instance
paf studio stop --json
paf studio stop --port 4174 --json
paf studio stop --all --json

# Operate directly inside a running Studio (auto-discovers port, or pass --url http://127.0.0.1:<port>)
paf live status --json
paf live info --json
paf live inspect --frame 0 [--layer Body] [--region 0,0,16,16] [--format ascii|ansi]
paf live new -W 32 -H 32 --name knight --palette endesga32 [--file knight.paf.json] --json
paf live open ./sprites/hero.paf.json --json
paf live save [./sprites/hero.paf.json] --json
paf live undo --json
paf live redo --json
paf live exec --ops ops.json [--save] --json
paf live exec --stdin [--save] --json
paf live export png --out preview.png --scale 8 --grid --json
paf live export spritesheet --out sheet.png --meta sheet.json --layout horizontal --scale 4 --json
paf live export gif --out anim.gif --scale 4 [--tag walk] --json
paf live import png --in ref.png [--resize-canvas] [--x 0 --y 0] --json
```

### Universal `@live` Target
Any standard `paf` command accepts `@live` or `@live:<port>` instead of a `.paf.json` file path:
```bash
paf draw ellipse @live 6 6 12 12 --color "#63c74d" --filled --json
paf draw outline @live --color "#181425" --mode 4-way --json
paf layer add @live --name "Sword" --blend normal --json
paf transform shift @live 10 -4 --layers Body,Face --json
paf color hsl @live --hue 30 --sat 10 --scope all --json
paf export gif @live --out anim.gif --scale 4 --json
```

---

## 2. Standard Subcommand Summary

- **Project**: `paf new <file> -W <w> -H <h> --palette <preset>`, `paf info <file>`, `paf inspect <file>`, `paf exec <file> --ops|--inline|--stdin`, `paf ops`
- **Draw**:
  - `paf draw pixel <file> <x> <y> <color> [--layer] [--frame] [--blend]`
  - `paf draw pixels <file> --data '<json>|@file.json'`
  - `paf draw stroke <file> --points "x0,y0;x1,y1" [--color] [--shape square|circle|diamond|hline|vline|diag-right|diag-left] [--size] [--opacity] [--pixel-perfect] [--sym-x] [--sym-y] [--erase]`
  - `paf draw erase <file> --points "x0,y0;..." [--shape] [--size]`
  - `paf draw line <file> <x0> <y0> <x1> <y1> [--color] [--shape] [--size]`
  - `paf draw rect <file> <x> <y> <w> <h> [--color] [--filled]`
  - `paf draw ellipse <file> <x> <y> <w> <h> [--color] [--filled]`
  - `paf draw fill <file> <x> <y> [--color] [--tolerance] [--global]`
  - `paf draw eyedrop <file> <x> <y> [--target fg|bg|none] [--layer-only]`
  - `paf draw outline <file> [--color] [--mode 4-way|8-way|inside] [--scope cel|layer|all]`
  - `paf draw clear <file>`
- **Selection**:
  - `paf select rect|ellipse <file> <x> <y> <w> <h> [--mode replace|add|subtract]`
  - `paf select wand <file> <x> <y> [--tolerance] [--global] [--composite] [--mode]`
  - `paf select all|none|invert <file>`
- **Transform (Non-Destructive Oversized Cels)**:
  - `paf transform resize-canvas <file> <w> <h> [--anchor top-left|top|top-right|left|center|right|bottom-left|bottom|bottom-right] [--fill <hex>]`
  - `paf transform resize-sprite <file> <w> <h>` (nearest-neighbor pixel scaling)
  - `paf transform crop <file> [x y w h]` (crops to active selection if coords omitted)
  - `paf transform trim <file>`
  - `paf transform flip <file> horizontal|vertical [--scope cel|document]`
  - `paf transform rotate <file> 90|180|270`
  - `paf transform shift <file> <dx> <dy> [--layers a,b] [--frames 0-2] [--wrap]` (off-canvas pixels preserved!)
- **Color & Palette**:
  - `paf color fg|bg <file> <hex>`, `paf color swap <file>`
  - `paf color hsl <file> [--hue -180..180] [--sat -100..100] [--light -100..100] [--scope cel|layer|all]`
  - `paf color bc <file> [--brightness -100..100] [--contrast -100..100] [--scope cel|layer|all]`
  - `paf color replace <file> <from> <to> [--tolerance] [--scope cel|layer|all]`
  - `paf color invert|grayscale <file> [--scope cel|layer|all]`
  - `paf palette presets|list|add|set|remove|preset|extract`
    - Built-in presets: `endesga32`, `db32`, `pico8`, `sweetie16`, `gameboy`, `grayscale16`
- **Layers (Multi-Select & Block Reorder)**:
  - `paf layer list|add|remove|rename|visibility|lock|opacity|blend|move|reorder|duplicate|merge-down|merge|flatten|select`
  - Blend modes: `normal`, `multiply`, `screen`, `overlay`, `darken`, `lighten`, `addition`, `difference`, `soft-light`
  - Multi-layer flags: `--layers "Body,Face"` or `--selected`
- **Animation (Frames, Cels, Tags)**:
  - `paf frame list|add|duplicate|remove|duration|move|reorder|select`
  - `paf cel info|clear|copy|link|unlink|crop-canvas`
  - `paf tag list|add|remove` (`--direction forward|reverse|pingpong`)

---

## 3. JSON `Operation[]` Batch Example (`paf live exec --stdin`)

Pipe an array of `Operation` objects into `paf live exec --stdin --json` (or save to a temp file and pass `--ops ops.json` on Windows PowerShell for reliable UTF-8/quoting):

```json
[
  { "type": "layer-rename", "name": "Shadow" },
  { "type": "layer-blend", "blendMode": "multiply" },
  { "type": "layer-opacity", "opacity": 140 },
  { "type": "ellipse", "x": 4, "y": 13, "width": 8, "height": 2, "color": "#262b44", "filled": true },

  { "type": "layer-add", "name": "Potion" },
  { "type": "ellipse", "x": 4, "y": 6, "width": 8, "height": 8, "color": "#e43b44", "filled": true },
  { "type": "rect", "x": 6, "y": 3, "width": 4, "height": 3, "color": "#c0cbdc", "filled": true },
  { "type": "rect", "x": 6, "y": 2, "width": 4, "height": 1, "color": "#b86f50", "filled": true },
  { "type": "auto-outline", "color": "#181425", "mode": "4-way" },

  { "type": "layer-add", "name": "Glint", "blendMode": "screen", "opacity": 220 },
  {
    "type": "set-pixels",
    "pixels": [
      { "x": 6, "y": 8, "color": "#ffffff" },
      { "x": 6, "y": 9, "color": "#f6757a" }
    ]
  },

  { "type": "frame-duplicate" },
  { "type": "shift", "dx": 0, "dy": -1, "layers": ["Potion", "Glint"], "frames": [1] },
  { "type": "tag-add", "name": "bob", "from": 0, "to": 1, "direction": "pingpong" }
]
```

### Windows PowerShell Piping Tip
In PowerShell, use a single-quoted here-string (`@' ... '@`) or write to a JSON file and run `--ops`:
```powershell
@'
[
  { "type": "rect", "x": 2, "y": 2, "width": 12, "height": 12, "color": "#0099db", "filled": true }
]
'@ | paf live exec --stdin --json
```

---

## 4. Troubleshooting
- **No running Studio found**: Start one from anywhere with `paf studio start --detach --open --json`.
- **Multiple Studio instances running**: Run `paf studio list --json` to see each instance's URL/port/openFile, then target a specific one via `--url http://127.0.0.1:<port>` or `@live:<port>`.
- **Built web studio missing**: Run `npm run build` inside `E:\VibeProjects\PixelArtFactory`.
- **`paf` command not found**: Either run `npm link` inside `E:\VibeProjects\PixelArtFactory` or invoke `node "E:/VibeProjects/PixelArtFactory/dist/cli/index.js" ...`.
