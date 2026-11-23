import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  Layers,
  Lock,
  Merge,
  Plus,
  Trash2,
  Unlock,
} from 'lucide-react';
import { BLEND_MODES, compositeFrame, type BlendMode } from '../../core/index.js';
import type { EditorStore } from '../state/useEditorStore.js';

interface Props {
  store: EditorStore;
}

export const RightPanel: React.FC<Props> = ({ store }) => {
  const { doc, revision, dispatch } = store;
  const previewRef = useRef<HTMLCanvasElement>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const activeLayerIndex = doc.layers.findIndex((l) => l.id === doc.activeLayerId);
  const activeLayer = doc.layers[activeLayerIndex] ?? doc.layers[0];

  // Render crisp mini live preview
  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas) return;
    const comp = compositeFrame(doc, doc.activeFrameIndex);
    canvas.width = doc.width;
    canvas.height = doc.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(comp), doc.width, doc.height), 0, 0);
  }, [doc, revision]);

  // Layers rendered top-to-bottom visually
  const topToBottomLayers = [...doc.layers].reverse();

  const scaleFit = Math.max(1, Math.min(4, Math.floor(120 / Math.max(doc.width, doc.height))));

  return (
    <aside className="right-dock">
      <div className="panel-header">
        <span>Preview ({scaleFit}×)</span>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10 }}>
          F{doc.activeFrameIndex + 1}/{doc.frames.length}
        </span>
      </div>
      <div className="preview-box">
        <div className="preview-canvas-wrap">
          <canvas
            ref={previewRef}
            style={{
              width: doc.width * scaleFit,
              height: doc.height * scaleFit,
            }}
          />
        </div>
      </div>

      <div className="panel-header">
        <span>Layers ({doc.layers.length})</span>
      </div>

      {activeLayer && (
        <div className="layer-props">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="opt-label" style={{ width: 42 }}>
              Blend
            </span>
            <select
              style={{ flex: 1 }}
              value={activeLayer.blendMode}
              onChange={(e) =>
                dispatch({
                  type: 'layer-blend',
                  layer: activeLayer.id,
                  blendMode: e.target.value as BlendMode,
                })
              }
            >
              {BLEND_MODES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div className="slider-row">
            <span style={{ width: 42 }}>Opac</span>
            <input
              type="range"
              min={0}
              max={255}
              value={activeLayer.opacity}
              onChange={(e) =>
                dispatch({
                  type: 'layer-opacity',
                  layer: activeLayer.id,
                  opacity: Number(e.target.value),
                })
              }
            />
            <span className="val">{Math.round((activeLayer.opacity / 255) * 100)}%</span>
          </div>
        </div>
      )}

      <div className="layer-list">
        {topToBottomLayers.map((layer) => {
          const isActive = layer.id === doc.activeLayerId;
          return (
            <div
              key={layer.id}
              className={`layer-item ${isActive ? 'active' : ''}`}
              onClick={() => dispatch({ type: 'layer-select', layer: layer.id }, false)}
              onDoubleClick={() => {
                setRenamingId(layer.id);
                setRenameDraft(layer.name);
              }}
            >
              <button
                className="layer-icon-btn"
                title={layer.visible ? 'Hide Layer' : 'Show Layer'}
                onClick={(e) => {
                  e.stopPropagation();
                  dispatch({ type: 'layer-visibility', layer: layer.id, visible: !layer.visible });
                }}
              >
                {layer.visible ? <Eye size={13} /> : <EyeOff size={13} opacity={0.4} />}
              </button>
              <button
                className="layer-icon-btn"
                title={layer.locked ? 'Unlock Layer' : 'Lock Layer'}
                onClick={(e) => {
                  e.stopPropagation();
                  dispatch({ type: 'layer-lock', layer: layer.id, locked: !layer.locked });
                }}
              >
                {layer.locked ? <Lock size={12} color="#feae34" /> : <Unlock size={12} opacity={0.35} />}
              </button>

              {renamingId === layer.id ? (
                <input
                  type="text"
                  autoFocus
                  value={renameDraft}
                  style={{ flex: 1, minWidth: 0, height: 20, fontSize: 11 }}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  onBlur={() => {
                    if (renameDraft.trim()) {
                      dispatch({ type: 'layer-rename', layer: layer.id, name: renameDraft.trim() });
                    }
                    setRenamingId(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      if (renameDraft.trim()) {
                        dispatch({ type: 'layer-rename', layer: layer.id, name: renameDraft.trim() });
                      }
                      setRenamingId(null);
                    } else if (e.key === 'Escape') {
                      setRenamingId(null);
                    }
                  }}
                />
              ) : (
                <span className="layer-name" title="Double-click to rename">
                  {layer.name}
                </span>
              )}

              {layer.blendMode !== 'normal' && (
                <span className="layer-badge" title={`Blend: ${layer.blendMode}`}>
                  {layer.blendMode}
                </span>
              )}
              {layer.opacity < 255 && (
                <span className="layer-badge">{Math.round((layer.opacity / 255) * 100)}%</span>
              )}
            </div>
          );
        })}
      </div>

      <div className="layer-toolbar">
        <button title="Add Layer" onClick={() => dispatch({ type: 'layer-add' })}>
          <Plus size={13} />
        </button>
        <button
          title="Duplicate Layer"
          onClick={() => dispatch({ type: 'layer-duplicate', layer: activeLayer?.id })}
        >
          <Copy size={13} />
        </button>
        <button
          title="Move Layer Up"
          disabled={activeLayerIndex >= doc.layers.length - 1}
          onClick={() =>
            dispatch({ type: 'layer-move', layer: activeLayer?.id, toIndex: activeLayerIndex + 1 })
          }
        >
          <ArrowUp size={13} />
        </button>
        <button
          title="Move Layer Down"
          disabled={activeLayerIndex <= 0}
          onClick={() =>
            dispatch({ type: 'layer-move', layer: activeLayer?.id, toIndex: activeLayerIndex - 1 })
          }
        >
          <ArrowDown size={13} />
        </button>
        <button
          title="Merge Down"
          disabled={activeLayerIndex <= 0}
          onClick={() => dispatch({ type: 'layer-merge-down', layer: activeLayer?.id })}
        >
          <Merge size={13} />
        </button>
        <button
          title="Flatten All Layers"
          disabled={doc.layers.length <= 1}
          onClick={() => dispatch({ type: 'layer-flatten' })}
        >
          <Layers size={13} />
        </button>
        <button
          title="Delete Layer"
          disabled={doc.layers.length <= 1}
          onClick={() => dispatch({ type: 'layer-remove', layer: activeLayer?.id })}
        >
          <Trash2 size={13} />
        </button>
      </div>
    </aside>
  );
};
