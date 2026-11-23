import React, { useRef, useState } from 'react';
import {
  Copy,
  Eraser,
  Link2,
  Pause,
  Play,
  Plus,
  SkipBack,
  SkipForward,
  Tag,
  Trash2,
  Unlink2,
} from 'lucide-react';
import { celKey, getBufferBounds, isBufferEmpty } from '../../core/index.js';
import type { EditorStore } from '../state/useEditorStore.js';

interface Props {
  store: EditorStore;
}

export const TimelinePanel: React.FC<Props> = ({ store }) => {
  const { doc, dispatch, isPlaying, setIsPlaying } = store;
  const [addingTag, setAddingTag] = useState(false);
  const [tagName, setTagName] = useState('idle');

  // Frame drag-and-drop state (sync ref + state for zero-lag drag events)
  const draggingFramesRef = useRef<number[] | null>(null);
  const [draggingFrames, setDraggingFrames] = useState<number[] | null>(null);
  const [frameDropTarget, setFrameDropTarget] = useState<{ idx: number; pos: 'left' | 'right' } | null>(null);

  // Layer drag-and-drop state inside timeline
  const draggingLayersRef = useRef<string[] | null>(null);
  const [draggingLayers, setDraggingLayers] = useState<string[] | null>(null);
  const [layerDropTarget, setLayerDropTarget] = useState<{ displayIdx: number; pos: 'before' | 'after' } | null>(null);

  const activeFrame = doc.frames[doc.activeFrameIndex];
  const selectedLayerSet = new Set(doc.selectedLayerIds);
  const selectedFrameSet = new Set(doc.selectedFrameIndices);

  // Count how many cels reference each bufferId so we can highlight linked cels
  const bufferRefCounts = new Map<string, number>();
  for (const cel of Object.values(doc.cels)) {
    bufferRefCounts.set(cel.bufferId, (bufferRefCounts.get(cel.bufferId) ?? 0) + 1);
  }

  const topToBottomLayers = [...doc.layers].reverse();

  const activeCel = activeFrame ? doc.cels[celKey(doc.activeLayerId, activeFrame.id)] : undefined;
  const activeCelIsLinked = activeCel ? (bufferRefCounts.get(activeCel.bufferId) ?? 0) > 1 : false;
  const canDeleteFrames = doc.frames.length - doc.selectedFrameIndices.length >= 1;
  const minSelFrame = Math.min(...doc.selectedFrameIndices);
  const maxSelFrame = Math.max(...doc.selectedFrameIndices);
  const multiSelectedFrames = doc.selectedFrameIndices.length > 1;
  const multiSelectedLayers = doc.selectedLayerIds.length > 1;

  return (
    <section className="timeline-dock">
      <div className="timeline-toolbar">
        <button
          title="Previous Frame (,)"
          onClick={() =>
            store.selectFrameByClick(
              (doc.activeFrameIndex - 1 + doc.frames.length) % doc.frames.length,
              {},
            )
          }
        >
          <SkipBack size={12} />
        </button>
        <button
          className={isPlaying ? 'active' : ''}
          title="Play / Pause Animation (Enter)"
          onClick={() => setIsPlaying((p) => !p)}
        >
          {isPlaying ? <Pause size={12} /> : <Play size={12} />}
          {isPlaying ? 'Pause' : 'Play'}
        </button>
        <button
          title="Next Frame (.)"
          onClick={() =>
            store.selectFrameByClick((doc.activeFrameIndex + 1) % doc.frames.length, {})
          }
        >
          <SkipForward size={12} />
        </button>

        <div className="opt-sep" />

        <button
          title="Add Empty Frame"
          onClick={() => dispatch({ type: 'frame-add', duplicatePrevious: false })}
        >
          <Plus size={12} />
          Frame
        </button>
        <button
          title={
            multiSelectedFrames
              ? `Duplicate ${doc.selectedFrameIndices.length} Selected Frames`
              : 'Duplicate Active Frame (Alt+N)'
          }
          onClick={() => dispatch({ type: 'frame-duplicate', frames: doc.selectedFrameIndices })}
        >
          <Copy size={12} />
          Dup{multiSelectedFrames ? ` (${doc.selectedFrameIndices.length})` : ''}
        </button>
        <button
          title={
            multiSelectedFrames
              ? `Delete ${doc.selectedFrameIndices.length} Selected Frames`
              : 'Delete Active Frame'
          }
          disabled={!canDeleteFrames}
          onClick={() => dispatch({ type: 'frame-remove', frames: doc.selectedFrameIndices })}
        >
          <Trash2 size={12} />
        </button>

        <div className="opt-sep" />

        <div className="opt-group">
          <span className="opt-label">Duration</span>
          <input
            type="number"
            min={10}
            max={10000}
            step={10}
            style={{ width: 62, fontFamily: 'var(--font-mono)' }}
            value={activeFrame?.durationMs ?? 120}
            title={
              multiSelectedFrames
                ? `Applies to all ${doc.selectedFrameIndices.length} selected frames`
                : 'Active frame duration (ms)'
            }
            onChange={(e) =>
              dispatch({
                type: 'frame-duration',
                frames: doc.selectedFrameIndices,
                durationMs: Math.max(10, Number(e.target.value) || 100),
              })
            }
          />
          <span className="opt-label">ms</span>
        </div>

        <div className="opt-sep" />

        <button
          title="Clear Selected Cel(s)"
          onClick={() =>
            dispatch({
              type: 'cel-clear',
              layers: doc.selectedLayerIds,
              frames: doc.selectedFrameIndices,
            })
          }
        >
          <Eraser size={12} />
          Clear Cel
        </button>
        <button
          title="Link Active Cel from Previous Frame"
          disabled={doc.activeFrameIndex <= 0}
          onClick={() =>
            dispatch({
              type: 'cel-link',
              fromFrame: doc.activeFrameIndex - 1,
              toFrame: doc.activeFrameIndex,
            })
          }
        >
          <Link2 size={12} />
          Link Prev
        </button>
        {activeCelIsLinked && (
          <button title="Unlink Active Cel" onClick={() => dispatch({ type: 'cel-unlink' })}>
            <Unlink2 size={12} />
            Unlink
          </button>
        )}

        <div className="opt-sep" />

        {!addingTag ? (
          <button title="Add Animation Tag" onClick={() => setAddingTag(true)}>
            <Tag size={12} />
            + Tag
          </button>
        ) : (
          <div className="opt-group">
            <input
              type="text"
              value={tagName}
              style={{ width: 90 }}
              placeholder="Tag name"
              onChange={(e) => setTagName(e.target.value)}
            />
            <button
              className="primary"
              onClick={() => {
                if (tagName.trim()) {
                  const from = multiSelectedFrames ? minSelFrame : 0;
                  const to = multiSelectedFrames ? maxSelFrame : doc.frames.length - 1;
                  dispatch({
                    type: 'tag-add',
                    name: tagName.trim(),
                    from,
                    to,
                  });
                }
                setAddingTag(false);
              }}
            >
              Add ({multiSelectedFrames ? `${minSelFrame + 1}..${maxSelFrame + 1}` : `1..${doc.frames.length}`})
            </button>
            <button onClick={() => setAddingTag(false)}>Cancel</button>
          </div>
        )}

        {(multiSelectedFrames || multiSelectedLayers) && (
          <span className="sel-count-pill" style={{ marginLeft: 'auto' }}>
            {doc.selectedLayerIds.length}L × {doc.selectedFrameIndices.length}F selected
          </span>
        )}
      </div>

      <div className="timeline-grid-wrap">
        <table className="timeline-table">
          <thead>
            {doc.tags.length > 0 && (
              <tr>
                <th className="timeline-layer-col" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                  Tags
                </th>
                {doc.frames.map((frame, fIdx) => {
                  const tag = doc.tags.find((t) => fIdx >= t.from && fIdx <= t.to);
                  return (
                    <th
                      key={`tag-${frame.id}`}
                      className="tag-row-cell"
                      style={{
                        background: tag ? tag.color : 'transparent',
                        cursor: tag ? 'pointer' : 'default',
                      }}
                      title={tag ? `Tag "${tag.name}" [${tag.from + 1}..${tag.to + 1}] (click to delete)` : ''}
                      onClick={() => {
                        if (tag) dispatch({ type: 'tag-remove', nameOrId: tag.id });
                      }}
                    >
                      {tag && fIdx === tag.from ? tag.name.slice(0, 6) : ''}
                    </th>
                  );
                })}
              </tr>
            )}
            <tr>
              <th
                className="timeline-layer-col"
                title="Click / Ctrl / Shift to multi-select • Drag headers to reorder"
              >
                Layers \ Frames
              </th>
              {doc.frames.map((frame, fIdx) => {
                const isActive = fIdx === doc.activeFrameIndex;
                const isSel = selectedFrameSet.has(fIdx);
                const isDragging = draggingFrames?.includes(fIdx) ?? false;
                const isDropLeft = frameDropTarget?.idx === fIdx && frameDropTarget.pos === 'left';
                const isDropRight = frameDropTarget?.idx === fIdx && frameDropTarget.pos === 'right';

                return (
                  <th
                    key={frame.id}
                    draggable
                    className={`timeline-frame-hdr ${isSel ? 'selected' : ''} ${
                      isActive ? 'active' : ''
                    } ${isDragging ? 'dragging' : ''} ${isDropLeft ? 'drop-left' : ''} ${
                      isDropRight ? 'drop-right' : ''
                    }`}
                    title={`Frame ${fIdx + 1} (${frame.durationMs}ms) • Ctrl/Shift multi-select • Drag to reorder`}
                    onClick={(e) => {
                      store.selectFrameByClick(fIdx, {
                        ctrlKey: e.ctrlKey || e.metaKey,
                        shiftKey: e.shiftKey,
                      });
                    }}
                    onDragStart={(e) => {
                      const moving = selectedFrameSet.has(fIdx) ? [...doc.selectedFrameIndices] : [fIdx];
                      if (!selectedFrameSet.has(fIdx)) {
                        store.selectFrameByClick(fIdx, {});
                      }
                      draggingFramesRef.current = moving;
                      setDraggingFrames(moving);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('application/x-paf-frames', JSON.stringify(moving));
                      e.dataTransfer.setData('text/plain', String(fIdx + 1));
                    }}
                    onDragOver={(e) => {
                      const active =
                        draggingFramesRef.current ??
                        (e.dataTransfer.types.includes('application/x-paf-frames') ? [] : null);
                      if (!active) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pos = e.clientX < rect.left + rect.width / 2 ? 'left' : 'right';
                      setFrameDropTarget({ idx: fIdx, pos });
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      let moving = draggingFramesRef.current;
                      if (!moving) {
                        try {
                          const raw = e.dataTransfer.getData('application/x-paf-frames');
                          if (raw) moving = JSON.parse(raw) as number[];
                        } catch {
                          moving = null;
                        }
                      }
                      if (moving && moving.length > 0) {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const pos = e.clientX < rect.left + rect.width / 2 ? 'left' : 'right';
                        const insertBeforeIdx = pos === 'left' ? fIdx : fIdx + 1;
                        store.reorderFrames(moving, insertBeforeIdx);
                      }
                      draggingFramesRef.current = null;
                      setDraggingFrames(null);
                      setFrameDropTarget(null);
                    }}
                    onDragEnd={() => {
                      draggingFramesRef.current = null;
                      setDraggingFrames(null);
                      setFrameDropTarget(null);
                    }}
                  >
                    {fIdx + 1}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {topToBottomLayers.map((layer, displayIdx) => {
              const isActiveLayer = layer.id === doc.activeLayerId;
              const isSelectedLayer = selectedLayerSet.has(layer.id);
              const isDropBefore =
                layerDropTarget?.displayIdx === displayIdx && layerDropTarget.pos === 'before';
              const isDropAfter =
                layerDropTarget?.displayIdx === displayIdx && layerDropTarget.pos === 'after';

              return (
                <tr
                  key={layer.id}
                  className={`timeline-layer-row ${isDropBefore ? 'drop-before' : ''} ${
                    isDropAfter ? 'drop-after' : ''
                  }`}
                  onDragOver={(e) => {
                    const active =
                      draggingLayersRef.current ??
                      (e.dataTransfer.types.includes('application/x-paf-layers') ? [] : null);
                    if (!active) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    const rect = e.currentTarget.getBoundingClientRect();
                    const pos = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                    setLayerDropTarget({ displayIdx, pos });
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    let moving = draggingLayersRef.current;
                    if (!moving) {
                      try {
                        const raw = e.dataTransfer.getData('application/x-paf-layers');
                        if (raw) moving = JSON.parse(raw) as string[];
                      } catch {
                        moving = null;
                      }
                    }
                    if (moving && moving.length > 0) {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pos = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                      const n = doc.layers.length;
                      const insertBeforeDocIdx = pos === 'before' ? n - displayIdx : n - 1 - displayIdx;
                      store.reorderLayers(moving, insertBeforeDocIdx);
                    }
                    draggingLayersRef.current = null;
                    setDraggingLayers(null);
                    setLayerDropTarget(null);
                  }}
                >
                  <td
                    draggable
                    className={`timeline-layer-col ${isSelectedLayer ? 'selected-layer' : ''} ${
                      isActiveLayer ? 'active-layer' : ''
                    }`}
                    style={{
                      cursor: 'grab',
                      opacity: draggingLayers?.includes(layer.id) ? 0.45 : 1,
                    }}
                    title={`${layer.name} • Ctrl/Shift multi-select • Drag to reorder`}
                    onClick={(e) => {
                      store.selectLayerByClick(layer.id, {
                        ctrlKey: e.ctrlKey || e.metaKey,
                        shiftKey: e.shiftKey,
                      });
                    }}
                    onDragStart={(e) => {
                      const moving = selectedLayerSet.has(layer.id)
                        ? [...doc.selectedLayerIds]
                        : [layer.id];
                      if (!selectedLayerSet.has(layer.id)) {
                        store.selectLayerByClick(layer.id, {});
                      }
                      draggingLayersRef.current = moving;
                      setDraggingLayers(moving);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('application/x-paf-layers', JSON.stringify(moving));
                      e.dataTransfer.setData('text/plain', layer.name);
                    }}
                    onDragEnd={() => {
                      draggingLayersRef.current = null;
                      setDraggingLayers(null);
                      setLayerDropTarget(null);
                    }}
                  >
                    {layer.name}
                  </td>
                  {doc.frames.map((frame, fIdx) => {
                    const cel = doc.cels[celKey(layer.id, frame.id)];
                    const buf = cel ? doc.buffers[cel.bufferId] : undefined;
                    const hasPixels = buf ? !isBufferEmpty(buf.data) : false;
                    const isLinked = cel ? (bufferRefCounts.get(cel.bufferId) ?? 0) > 1 : false;
                    const isActiveCel = isActiveLayer && fIdx === doc.activeFrameIndex;
                    const isSelectedCel = isSelectedLayer && selectedFrameSet.has(fIdx);
                    const isActiveCol = fIdx === doc.activeFrameIndex;

                    let offCanvas = false;
                    let boundsLabel = '';
                    if (cel && buf && hasPixels) {
                      const lb = getBufferBounds(buf.data, buf.width, buf.height);
                      if (lb) {
                        const cx = cel.x + lb.x;
                        const cy = cel.y + lb.y;
                        offCanvas =
                          cx < 0 || cy < 0 || cx + lb.width > doc.width || cy + lb.height > doc.height;
                        boundsLabel = ` • content(${cx},${cy} ${lb.width}×${lb.height})${
                          offCanvas ? ' [extends off-canvas]' : ''
                        }`;
                      }
                    }

                    return (
                      <td
                        key={`${layer.id}-${frame.id}`}
                        className={`timeline-cel ${isActiveCol ? 'active-col' : ''} ${
                          isSelectedCel ? 'selected-cel' : ''
                        } ${isActiveCel ? 'active-cel' : ''}`}
                        title={`${layer.name} / Frame ${fIdx + 1}${isLinked ? ' (Linked)' : ''}${boundsLabel}`}
                        onClick={(e) => {
                          store.selectCelByClick(layer.id, fIdx, {
                            ctrlKey: e.ctrlKey || e.metaKey,
                            shiftKey: e.shiftKey,
                          });
                        }}
                      >
                        <span
                          className={`cel-dot ${isLinked ? 'linked' : hasPixels ? 'filled' : ''}`}
                        />
                        {offCanvas && <span className="cel-offcanvas-mark" />}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};
