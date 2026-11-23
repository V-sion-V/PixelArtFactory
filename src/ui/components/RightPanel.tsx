import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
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

  // Synchronous ref + React state for lag-free drag-and-drop reordering
  const draggingIdsRef = useRef<string[] | null>(null);
  const [draggingIds, setDraggingIds] = useState<string[] | null>(null);
  const [dropTarget, setDropTarget] = useState<{ displayIdx: number; pos: 'before' | 'after' } | null>(null);

  const selectedSet = new Set(doc.selectedLayerIds);
  const activeLayerIndex = doc.layers.findIndex((l) => l.id === doc.activeLayerId);
  const activeLayer = doc.layers[activeLayerIndex] ?? doc.layers[0];
  const selectedIndices = doc.layers
    .map((l, i) => (selectedSet.has(l.id) ? i : -1))
    .filter((i) => i >= 0);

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

  // Layers rendered top-to-bottom visually (index 0 = top of stack = doc.layers[N-1])
  const topToBottomLayers = [...doc.layers].reverse();
  const scaleFit = Math.max(1, Math.min(4, Math.floor(120 / Math.max(doc.width, doc.height))));

  const canMoveUp = selectedIndices.length > 0 && Math.max(...selectedIndices) < doc.layers.length - 1;
  const canMoveDown = selectedIndices.length > 0 && Math.min(...selectedIndices) > 0;
  const canDelete = doc.layers.length - doc.selectedLayerIds.length >= 1;
  const multiSelected = doc.selectedLayerIds.length > 1;

  const handleMoveBlockUp = () => {
    if (!canMoveUp) return;
    const maxIdx = Math.max(...selectedIndices);
    store.reorderLayers(doc.selectedLayerIds, maxIdx + 2);
  };

  const handleMoveBlockDown = () => {
    if (!canMoveDown) return;
    const minIdx = Math.min(...selectedIndices);
    store.reorderLayers(doc.selectedLayerIds, minIdx - 1);
  };

  const clearDrag = () => {
    draggingIdsRef.current = null;
    setDraggingIds(null);
    setDropTarget(null);
  };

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
        {multiSelected && (
          <span className="sel-count-pill">{doc.selectedLayerIds.length} sel</span>
        )}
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
                  layers: doc.selectedLayerIds,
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
                  layers: doc.selectedLayerIds,
                  opacity: Number(e.target.value),
                })
              }
            />
            <span className="val">{Math.round((activeLayer.opacity / 255) * 100)}%</span>
          </div>
        </div>
      )}

      <div
        className="layer-list"
        title="Click to select • Ctrl/Shift+Click to multi-select • Drag to reorder"
      >
        {topToBottomLayers.map((layer, displayIdx) => {
          const isActive = layer.id === doc.activeLayerId;
          const isSelected = selectedSet.has(layer.id);
          const isDragging = draggingIds?.includes(layer.id) ?? false;
          const isDropBefore = dropTarget?.displayIdx === displayIdx && dropTarget.pos === 'before';
          const isDropAfter = dropTarget?.displayIdx === displayIdx && dropTarget.pos === 'after';

          return (
            <div
              key={layer.id}
              draggable={renamingId !== layer.id}
              className={`layer-item ${isSelected ? 'selected' : ''} ${isActive ? 'active' : ''} ${
                isDragging ? 'dragging' : ''
              } ${isDropBefore ? 'drop-before' : ''} ${isDropAfter ? 'drop-after' : ''}`}
              onClick={(e) => {
                store.selectLayerByClick(layer.id, {
                  ctrlKey: e.ctrlKey || e.metaKey,
                  shiftKey: e.shiftKey,
                });
              }}
              onDoubleClick={() => {
                setRenamingId(layer.id);
                setRenameDraft(layer.name);
              }}
              onDragStart={(e) => {
                const moving = selectedSet.has(layer.id) ? [...doc.selectedLayerIds] : [layer.id];
                if (!selectedSet.has(layer.id)) {
                  store.selectLayerByClick(layer.id, {});
                }
                draggingIdsRef.current = moving;
                setDraggingIds(moving);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('application/x-paf-layers', JSON.stringify(moving));
                e.dataTransfer.setData('text/plain', layer.name);
              }}
              onDragOver={(e) => {
                const activeDrag =
                  draggingIdsRef.current ??
                  (e.dataTransfer.types.includes('application/x-paf-layers') ? [] : null);
                if (!activeDrag) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                const rect = e.currentTarget.getBoundingClientRect();
                const pos = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                setDropTarget({ displayIdx, pos });
              }}
              onDrop={(e) => {
                e.preventDefault();
                let moving = draggingIdsRef.current;
                if (!moving) {
                  try {
                    const raw = e.dataTransfer.getData('application/x-paf-layers');
                    if (raw) moving = JSON.parse(raw) as string[];
                  } catch {
                    moving = null;
                  }
                }
                if (!moving || moving.length === 0) {
                  clearDrag();
                  return;
                }
                const rect = e.currentTarget.getBoundingClientRect();
                const pos = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                // Translate top-to-bottom display gap into bottom-to-top doc.layers insertion gap
                const n = doc.layers.length;
                const insertBeforeDocIdx = pos === 'before' ? n - displayIdx : n - 1 - displayIdx;
                store.reorderLayers(moving, insertBeforeDocIdx);
                clearDrag();
              }}
              onDragEnd={clearDrag}
            >
              <span className="drag-grip" title="Drag to reorder layer(s)">
                <GripVertical size={12} />
              </span>
              <button
                className="layer-icon-btn"
                title={layer.visible ? 'Hide Layer(s)' : 'Show Layer(s)'}
                onClick={(e) => {
                  e.stopPropagation();
                  const targets = isSelected && multiSelected ? doc.selectedLayerIds : [layer.id];
                  dispatch({ type: 'layer-visibility', layers: targets, visible: !layer.visible });
                }}
              >
                {layer.visible ? <Eye size={13} /> : <EyeOff size={13} opacity={0.4} />}
              </button>
              <button
                className="layer-icon-btn"
                title={layer.locked ? 'Unlock Layer(s)' : 'Lock Layer(s)'}
                onClick={(e) => {
                  e.stopPropagation();
                  const targets = isSelected && multiSelected ? doc.selectedLayerIds : [layer.id];
                  dispatch({ type: 'layer-lock', layers: targets, locked: !layer.locked });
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
                <span className="layer-name" title="Click / Ctrl / Shift to select • Double-click to rename">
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
          title={multiSelected ? `Duplicate ${doc.selectedLayerIds.length} Layers` : 'Duplicate Layer'}
          onClick={() => dispatch({ type: 'layer-duplicate', layers: doc.selectedLayerIds })}
        >
          <Copy size={13} />
        </button>
        <button title="Move Selected Layer(s) Up" disabled={!canMoveUp} onClick={handleMoveBlockUp}>
          <ArrowUp size={13} />
        </button>
        <button title="Move Selected Layer(s) Down" disabled={!canMoveDown} onClick={handleMoveBlockDown}>
          <ArrowDown size={13} />
        </button>
        <button
          title={multiSelected ? `Merge ${doc.selectedLayerIds.length} Selected Layers` : 'Merge Down'}
          disabled={!multiSelected && activeLayerIndex <= 0}
          onClick={() => {
            if (multiSelected) {
              dispatch({ type: 'layer-merge', layers: doc.selectedLayerIds });
            } else {
              dispatch({ type: 'layer-merge-down', layer: activeLayer?.id });
            }
          }}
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
          title={multiSelected ? `Delete ${doc.selectedLayerIds.length} Selected Layers` : 'Delete Layer'}
          disabled={!canDelete}
          onClick={() => dispatch({ type: 'layer-remove', layers: doc.selectedLayerIds })}
        >
          <Trash2 size={13} />
        </button>
      </div>
    </aside>
  );
};
