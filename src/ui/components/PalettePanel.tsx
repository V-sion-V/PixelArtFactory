import React, { useState } from 'react';
import { ArrowLeftRight, Plus, Sparkles, Trash2 } from 'lucide-react';
import { hslToRgb, PALETTE_PRESETS, parseColor, rgbaToHex, rgbToHsl } from '../../core/index.js';
import type { EditorStore } from '../state/useEditorStore.js';

interface Props {
  store: EditorStore;
}

export const PalettePanel: React.FC<Props> = ({ store }) => {
  const { doc, dispatch } = store;
  const [preset, setPreset] = useState('endesga32');
  const [hexDraft, setHexDraft] = useState<string | null>(null);

  const fgRgba = parseColor(doc.fgColor);
  const fgHsl = rgbToHsl(fgRgba.r, fgRgba.g, fgRgba.b);

  const updateFgHsl = (h: number, s: number, l: number, a: number) => {
    const rgb = hslToRgb(h, s, l);
    const hex = rgbaToHex({ ...rgb, a });
    dispatch({ type: 'set-fg-color', color: hex }, false);
  };

  const fgIndex = doc.palette.findIndex((c) => c.toLowerCase() === doc.fgColor.toLowerCase());

  return (
    <aside className="left-dock">
      <div className="panel-header">
        <span>Palette ({doc.palette.length})</span>
        <div style={{ display: 'flex', gap: 3 }}>
          <button
            style={{ padding: '1px 5px', fontSize: 10 }}
            title="Extract palette from sprite colors"
            onClick={() => dispatch({ type: 'palette-extract', maxColors: 64 })}
          >
            <Sparkles size={11} />
          </button>
          <button
            style={{ padding: '1px 5px', fontSize: 10 }}
            title="Add current FG color to palette"
            onClick={() => dispatch({ type: 'palette-add', color: doc.fgColor })}
          >
            <Plus size={11} />
          </button>
          <button
            style={{ padding: '1px 5px', fontSize: 10 }}
            disabled={fgIndex < 0}
            title="Remove selected FG swatch from palette"
            onClick={() => {
              if (fgIndex >= 0) dispatch({ type: 'palette-remove', index: fgIndex });
            }}
          >
            <Trash2 size={11} />
          </button>
        </div>
      </div>

      <div className="palette-controls">
        <select
          value={preset}
          onChange={(e) => {
            setPreset(e.target.value);
            dispatch({ type: 'palette-load-preset', preset: e.target.value });
          }}
        >
          {Object.keys(PALETTE_PRESETS).map((name) => (
            <option key={name} value={name}>
              {name} ({PALETTE_PRESETS[name].length})
            </option>
          ))}
        </select>
      </div>

      <div className="palette-grid" title="Left-click = FG color • Right-click = BG color">
        {doc.palette.map((color, idx) => {
          const isFg = color.toLowerCase() === doc.fgColor.toLowerCase();
          const isBg = color.toLowerCase() === doc.bgColor.toLowerCase();
          return (
            <div
              key={`${idx}-${color}`}
              className={`swatch ${isFg ? 'is-fg' : ''} ${isBg ? 'is-bg' : ''}`}
              style={{ background: color }}
              title={`[${idx}] ${color} (L-click: FG, R-click: BG)`}
              onClick={() => dispatch({ type: 'set-fg-color', color }, false)}
              onContextMenu={(e) => {
                e.preventDefault();
                dispatch({ type: 'set-bg-color', color }, false);
              }}
            />
          );
        })}
      </div>

      <div className="color-editor-box">
        <div className="fg-bg-row">
          <div className="fg-bg-stack" title="FG (top-left) / BG (bottom-right)">
            <div className="color-chip bg" style={{ background: doc.bgColor }} />
            <div className="color-chip fg" style={{ background: doc.fgColor }} />
          </div>

          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', gap: 4, alignItems: 'center', minWidth: 0 }}>
              <input
                type="color"
                value={rgbaToHex({ r: fgRgba.r, g: fgRgba.g, b: fgRgba.b, a: 255 })}
                style={{ width: 22, height: 22, flexShrink: 0, padding: 0, border: 'none', background: 'none' }}
                onChange={(e) => {
                  const rgb = parseColor(e.target.value);
                  dispatch(
                    { type: 'set-fg-color', color: rgbaToHex({ ...rgb, a: fgRgba.a }) },
                    false,
                  );
                }}
              />
              <input
                type="text"
                value={hexDraft ?? doc.fgColor}
                style={{ width: 0, flex: 1, minWidth: 0, fontFamily: 'var(--font-mono)', fontSize: 11 }}
                onChange={(e) => setHexDraft(e.target.value)}
                onBlur={() => {
                  if (hexDraft) {
                    try {
                      dispatch({ type: 'set-fg-color', color: hexDraft }, false);
                    } catch {
                      // revert
                    }
                  }
                  setHexDraft(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && hexDraft) {
                    try {
                      dispatch({ type: 'set-fg-color', color: hexDraft }, false);
                    } catch {
                      // ignore
                    }
                    setHexDraft(null);
                  }
                }}
              />
              <button
                style={{ flexShrink: 0, padding: '3px 5px' }}
                title="Swap FG / BG (X)"
                onClick={() => dispatch({ type: 'swap-colors' }, false)}
              >
                <ArrowLeftRight size={11} />
              </button>
            </div>
            <div style={{ fontSize: 10, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
              RGB({fgRgba.r},{fgRgba.g},{fgRgba.b}) A:{fgRgba.a}
            </div>
          </div>
        </div>

        <div className="slider-row">
          <span className="lbl">H</span>
          <input
            type="range"
            min={0}
            max={360}
            value={Math.round(fgHsl.h)}
            onChange={(e) => updateFgHsl(Number(e.target.value), fgHsl.s, fgHsl.l, fgRgba.a)}
          />
          <span className="val">{Math.round(fgHsl.h)}°</span>
        </div>
        <div className="slider-row">
          <span className="lbl">S</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(fgHsl.s)}
            onChange={(e) => updateFgHsl(fgHsl.h, Number(e.target.value), fgHsl.l, fgRgba.a)}
          />
          <span className="val">{Math.round(fgHsl.s)}%</span>
        </div>
        <div className="slider-row">
          <span className="lbl">L</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(fgHsl.l)}
            onChange={(e) => updateFgHsl(fgHsl.h, fgHsl.s, Number(e.target.value), fgRgba.a)}
          />
          <span className="val">{Math.round(fgHsl.l)}%</span>
        </div>
        <div className="slider-row">
          <span className="lbl">A</span>
          <input
            type="range"
            min={0}
            max={255}
            value={fgRgba.a}
            onChange={(e) => updateFgHsl(fgHsl.h, fgHsl.s, fgHsl.l, Number(e.target.value))}
          />
          <span className="val">{fgRgba.a}</span>
        </div>
      </div>
    </aside>
  );
};
