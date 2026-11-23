import React from 'react';
import { FlipHorizontal2, FlipVertical2, Grid3x3, Layers2 } from 'lucide-react';
import { getCelEntry, type BrushShape, type SelectionMode } from '../../core/index.js';
import type { EditorStore } from '../state/useEditorStore.js';

interface Props {
  store: EditorStore;
}

const SHAPE_META: Array<{ id: BrushShape; label: string; glyph: string }> = [
  { id: 'square', label: 'Square Brush', glyph: '■' },
  { id: 'circle', label: 'Circle Brush', glyph: '●' },
  { id: 'diamond', label: 'Diamond Brush', glyph: '◆' },
  { id: 'hline', label: 'Horizontal Line Brush', glyph: '━' },
  { id: 'vline', label: 'Vertical Line Brush', glyph: '┃' },
  { id: 'diag-right', label: 'Slash Diagonal Brush', glyph: '╱' },
  { id: 'diag-left', label: 'Backslash Diagonal Brush', glyph: '╲' },
];

export const ToolOptionsBar: React.FC<Props> = ({ store }) => {
  const { tool, brush, setBrush } = store;

  const isBrushLike =
    tool === 'brush' ||
    tool === 'eraser' ||
    tool === 'line' ||
    tool === 'rect' ||
    tool === 'ellipse';
  const isShape = tool === 'rect' || tool === 'ellipse';
  const isFill = tool === 'bucket';
  const isWand = tool === 'magic-wand';
  const isSelect = tool === 'select-rect' || tool === 'select-ellipse' || tool === 'magic-wand';
  const isMove = tool === 'move';

  return (
    <div className="tool-options-bar">
      {isBrushLike && (
        <>
          <div className="opt-group">
            <span className="opt-label">Shape</span>
            {SHAPE_META.map((s) => (
              <button
                key={s.id}
                className={`shape-btn ${brush.shape === s.id ? 'active' : ''}`}
                title={s.label}
                onClick={() => setBrush((b) => ({ ...b, shape: s.id }))}
              >
                {s.glyph}
              </button>
            ))}
          </div>

          <div className="opt-sep" />

          <div className="opt-group">
            <span className="opt-label">Size</span>
            <input
              type="range"
              min={1}
              max={24}
              value={brush.size}
              style={{ width: 72 }}
              onChange={(e) => setBrush((b) => ({ ...b, size: Number(e.target.value) }))}
            />
            <input
              type="number"
              min={1}
              max={64}
              value={brush.size}
              style={{ width: 44 }}
              onChange={(e) =>
                setBrush((b) => ({ ...b, size: Math.max(1, Math.min(64, Number(e.target.value) || 1)) }))
              }
            />
          </div>

          <div className="opt-group">
            <span className="opt-label">Opacity</span>
            <input
              type="range"
              min={1}
              max={255}
              value={brush.opacity}
              style={{ width: 64 }}
              onChange={(e) => setBrush((b) => ({ ...b, opacity: Number(e.target.value) }))}
            />
            <span style={{ fontFamily: 'var(--font-mono)', width: 32 }}>
              {Math.round((brush.opacity / 255) * 100)}%
            </span>
          </div>

          <div className="opt-sep" />

          {tool === 'brush' && (
            <button
              className={brush.pixelPerfect ? 'active' : ''}
              title="Pixel-Perfect mode: removes 1px L-corners automatically"
              onClick={() => setBrush((b) => ({ ...b, pixelPerfect: !b.pixelPerfect }))}
            >
              Pixel-Perfect
            </button>
          )}

          {isShape && (
            <button
              className={store.shapeFilled ? 'active' : ''}
              title="Draw filled shape instead of outline"
              onClick={() => store.setShapeFilled((v) => !v)}
            >
              {store.shapeFilled ? 'Filled' : 'Outline'}
            </button>
          )}

          <button
            className={brush.symmetryX ? 'active' : ''}
            title="Horizontal Mirror Symmetry"
            onClick={() => setBrush((b) => ({ ...b, symmetryX: !b.symmetryX }))}
          >
            <FlipHorizontal2 size={13} />
            Sym X
          </button>
          <button
            className={brush.symmetryY ? 'active' : ''}
            title="Vertical Mirror Symmetry"
            onClick={() => setBrush((b) => ({ ...b, symmetryY: !b.symmetryY }))}
          >
            <FlipVertical2 size={13} />
            Sym Y
          </button>
        </>
      )}

      {(isFill || isWand) && (
        <div className="opt-group">
          <span className="opt-label">Tolerance</span>
          <input
            type="range"
            min={0}
            max={255}
            value={store.fillTolerance}
            style={{ width: 80 }}
            onChange={(e) => store.setFillTolerance(Number(e.target.value))}
          />
          <span style={{ fontFamily: 'var(--font-mono)', width: 26 }}>{store.fillTolerance}</span>
          <button
            className={store.fillContiguous ? 'active' : ''}
            onClick={() => store.setFillContiguous((v) => !v)}
          >
            Contiguous
          </button>
          {isWand && (
            <button
              className={store.wandComposite ? 'active' : ''}
              onClick={() => store.setWandComposite((v) => !v)}
            >
              All Layers
            </button>
          )}
        </div>
      )}

      {isSelect && (
        <>
          <div className="opt-sep" />
          <div className="opt-group">
            <span className="opt-label">Mode</span>
            {(['replace', 'add', 'subtract'] as SelectionMode[]).map((m) => (
              <button
                key={m}
                className={store.selectionMode === m ? 'active' : ''}
                onClick={() => store.setSelectionMode(m)}
              >
                {m[0].toUpperCase() + m.slice(1)}
              </button>
            ))}
          </div>
          {store.doc.selection && (
            <div className="opt-group">
              <button onClick={() => store.dispatch({ type: 'crop' })}>Crop</button>
              <button onClick={() => store.dispatch({ type: 'select-invert' })}>Invert</button>
              <button onClick={() => store.dispatch({ type: 'select-none' })}>Deselect</button>
            </div>
          )}
        </>
      )}

      {isMove && (() => {
        const activeCel = getCelEntry(store.doc, store.doc.activeLayerId, store.doc.activeFrameIndex);
        return (
          <div className="opt-group">
            <button
              className={store.moveWrap ? 'active' : ''}
              onClick={() => store.setMoveWrap((v) => !v)}
              title="Wrap pixels around edges when shifting (tile mode)"
            >
              Wrap Edges
            </button>
            <span className="opt-label">Nudge:</span>
            <button
              onClick={() =>
                store.dispatch({
                  type: 'shift',
                  dx: -1,
                  dy: 0,
                  wrap: store.moveWrap,
                  layers: store.doc.selectedLayerIds,
                  frames: store.doc.selectedFrameIndices,
                })
              }
            >
              ←
            </button>
            <button
              onClick={() =>
                store.dispatch({
                  type: 'shift',
                  dx: 1,
                  dy: 0,
                  wrap: store.moveWrap,
                  layers: store.doc.selectedLayerIds,
                  frames: store.doc.selectedFrameIndices,
                })
              }
            >
              →
            </button>
            <button
              onClick={() =>
                store.dispatch({
                  type: 'shift',
                  dx: 0,
                  dy: -1,
                  wrap: store.moveWrap,
                  layers: store.doc.selectedLayerIds,
                  frames: store.doc.selectedFrameIndices,
                })
              }
            >
              ↑
            </button>
            <button
              onClick={() =>
                store.dispatch({
                  type: 'shift',
                  dx: 0,
                  dy: 1,
                  wrap: store.moveWrap,
                  layers: store.doc.selectedLayerIds,
                  frames: store.doc.selectedFrameIndices,
                })
              }
            >
              ↓
            </button>
            {activeCel && (
              <>
                <div className="opt-sep" />
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-secondary)' }}>
                  Cel ({activeCel.cel.x}, {activeCel.cel.y}) {activeCel.buffer.width}×{activeCel.buffer.height}
                </span>
                <button
                  title="Discard pixels outside canvas bounds on active cel"
                  onClick={() => store.dispatch({ type: 'cel-crop-to-canvas' })}
                >
                  Trim to Canvas
                </button>
              </>
            )}
          </div>
        );
      })()}

      {tool === 'eyedropper' && (
        <div className="opt-group">
          <span className="opt-label">Left-click picks FG color • Right-click picks BG color</span>
        </div>
      )}

      <div style={{ flex: 1 }} />

      <div className="opt-group">
        <button
          className={store.showGrid ? 'active' : ''}
          title="Toggle Pixel Grid"
          onClick={() => store.setShowGrid((g) => !g)}
        >
          <Grid3x3 size={13} />
          Grid
        </button>
        <button
          className={store.onionSkin ? 'active' : ''}
          title="Toggle Onion Skinning (O)"
          onClick={() => store.setOnionSkin((o) => !o)}
        >
          <Layers2 size={13} />
          Onion
        </button>
        <select
          value={store.zoom}
          onChange={(e) => store.setZoom(Number(e.target.value))}
          title="Canvas Zoom"
        >
          {[1, 2, 4, 6, 8, 10, 12, 14, 16, 20, 24, 32, 40].map((z) => (
            <option key={z} value={z}>
              {z * 100}%
            </option>
          ))}
          {![1, 2, 4, 6, 8, 10, 12, 14, 16, 20, 24, 32, 40].includes(store.zoom) && (
            <option value={store.zoom}>{store.zoom * 100}%</option>
          )}
        </select>
      </div>
    </div>
  );
};
