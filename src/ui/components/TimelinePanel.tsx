import React, { useState } from 'react';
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
import { celKey, isBufferEmpty } from '../../core/index.js';
import type { EditorStore } from '../state/useEditorStore.js';

interface Props {
  store: EditorStore;
}

export const TimelinePanel: React.FC<Props> = ({ store }) => {
  const { doc, dispatch, isPlaying, setIsPlaying } = store;
  const [addingTag, setAddingTag] = useState(false);
  const [tagName, setTagName] = useState('idle');

  const activeFrame = doc.frames[doc.activeFrameIndex];

  // Count how many cels reference each bufferId so we can highlight linked cels!
  const bufferRefCounts = new Map<string, number>();
  for (const cel of Object.values(doc.cels)) {
    bufferRefCounts.set(cel.bufferId, (bufferRefCounts.get(cel.bufferId) ?? 0) + 1);
  }

  const topToBottomLayers = [...doc.layers].reverse();

  const activeCel = activeFrame ? doc.cels[celKey(doc.activeLayerId, activeFrame.id)] : undefined;
  const activeCelIsLinked = activeCel ? (bufferRefCounts.get(activeCel.bufferId) ?? 0) > 1 : false;

  return (
    <section className="timeline-dock">
      <div className="timeline-toolbar">
        <button
          title="Previous Frame (,)"
          onClick={() =>
            dispatch(
              {
                type: 'frame-select',
                frame: (doc.activeFrameIndex - 1 + doc.frames.length) % doc.frames.length,
              },
              false,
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
            dispatch(
              {
                type: 'frame-select',
                frame: (doc.activeFrameIndex + 1) % doc.frames.length,
              },
              false,
            )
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
          title="Duplicate Active Frame (Alt+N)"
          onClick={() => dispatch({ type: 'frame-duplicate' })}
        >
          <Copy size={12} />
          Dup
        </button>
        <button
          title="Delete Active Frame"
          disabled={doc.frames.length <= 1}
          onClick={() => dispatch({ type: 'frame-remove' })}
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
            onChange={(e) =>
              dispatch({
                type: 'frame-duration',
                durationMs: Math.max(10, Number(e.target.value) || 100),
              })
            }
          />
          <span className="opt-label">ms</span>
        </div>

        <div className="opt-sep" />

        <button
          title="Clear Active Cel"
          onClick={() => dispatch({ type: 'cel-clear' })}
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
                  dispatch({
                    type: 'tag-add',
                    name: tagName.trim(),
                    from: 0,
                    to: doc.frames.length - 1,
                  });
                }
                setAddingTag(false);
              }}
            >
              Add (0..{doc.frames.length - 1})
            </button>
            <button onClick={() => setAddingTag(false)}>Cancel</button>
          </div>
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
                      title={tag ? `Tag "${tag.name}" [${tag.from}..${tag.to}] (click to delete)` : ''}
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
              <th className="timeline-layer-col">Layers \ Frames</th>
              {doc.frames.map((frame, fIdx) => (
                <th
                  key={frame.id}
                  className={`timeline-frame-hdr ${fIdx === doc.activeFrameIndex ? 'active' : ''}`}
                  title={`Frame ${fIdx + 1} (${frame.durationMs}ms)`}
                  onClick={() => dispatch({ type: 'frame-select', frame: fIdx }, false)}
                >
                  {fIdx + 1}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {topToBottomLayers.map((layer) => (
              <tr key={layer.id}>
                <td
                  className="timeline-layer-col"
                  style={{
                    color: layer.id === doc.activeLayerId ? '#ffffff' : 'var(--text-secondary)',
                    fontWeight: layer.id === doc.activeLayerId ? 600 : 400,
                    cursor: 'pointer',
                  }}
                  onClick={() => dispatch({ type: 'layer-select', layer: layer.id }, false)}
                >
                  {layer.name}
                </td>
                {doc.frames.map((frame, fIdx) => {
                  const cel = doc.cels[celKey(layer.id, frame.id)];
                  const buf = cel ? doc.buffers[cel.bufferId] : undefined;
                  const hasPixels = buf ? !isBufferEmpty(buf) : false;
                  const isLinked = cel ? (bufferRefCounts.get(cel.bufferId) ?? 0) > 1 : false;
                  const isActiveCel =
                    layer.id === doc.activeLayerId && fIdx === doc.activeFrameIndex;
                  const isActiveCol = fIdx === doc.activeFrameIndex;

                  return (
                    <td
                      key={`${layer.id}-${frame.id}`}
                      className={`timeline-cel ${isActiveCol ? 'active-col' : ''} ${
                        isActiveCel ? 'active-cel' : ''
                      }`}
                      title={`${layer.name} / Frame ${fIdx + 1}${isLinked ? ' (Linked)' : ''}`}
                      onClick={() => {
                        dispatch({ type: 'layer-select', layer: layer.id }, false);
                        dispatch({ type: 'frame-select', frame: fIdx }, false);
                      }}
                    >
                      <span
                        className={`cel-dot ${isLinked ? 'linked' : hasPixels ? 'filled' : ''}`}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};
