import React from 'react';
import { getSelectionBounds } from '../core/index.js';
import { useEditorStore } from './state/useEditorStore.js';
import { TopMenuBar } from './components/TopMenuBar.js';
import { ToolOptionsBar } from './components/ToolOptionsBar.js';
import { PalettePanel } from './components/PalettePanel.js';
import { CanvasViewport } from './components/CanvasViewport.js';
import { ToolStrip } from './components/ToolStrip.js';
import { RightPanel } from './components/RightPanel.js';
import { TimelinePanel } from './components/TimelinePanel.js';
import { Modals } from './components/Modals.js';

export const App: React.FC = () => {
  const store = useEditorStore();
  const { doc, cursorInfo, zoom, toast } = store;

  const activeLayer = doc.layers.find((l) => l.id === doc.activeLayerId);
  const selBounds = getSelectionBounds(doc.selection);

  return (
    <div className="studio-shell">
      <TopMenuBar store={store} />
      <ToolOptionsBar store={store} />

      <div className="workspace-body">
        <PalettePanel store={store} />
        <CanvasViewport store={store} />
        <ToolStrip store={store} />
        <RightPanel store={store} />
      </div>

      <TimelinePanel store={store} />

      <footer className="status-bar">
        <span>
          Cursor:{' '}
          <strong className="accent">
            {cursorInfo ? `${cursorInfo.x}, ${cursorInfo.y}` : '—, —'}
          </strong>
          {cursorInfo ? ` (${cursorInfo.color})` : ''}
        </span>
        <span>
          Sprite: <strong>{doc.width}×{doc.height}</strong>
        </span>
        {selBounds && (
          <span>
            Sel: <strong className="accent">{selBounds.x},{selBounds.y} ({selBounds.width}×{selBounds.height})</strong>
          </span>
        )}
        <span>
          Zoom: <strong>{zoom * 100}%</strong>
        </span>
        <span>
          Layer: <strong>{activeLayer?.name ?? '—'}</strong> ({activeLayer?.blendMode})
        </span>
        <span>
          Frame: <strong>{doc.activeFrameIndex + 1}/{doc.frames.length}</strong> ({doc.frames[doc.activeFrameIndex]?.durationMs}ms)
        </span>
        <span style={{ marginLeft: 'auto', color: 'var(--text-muted)' }}>
          CLI parity: <code style={{ color: 'var(--text-secondary)' }}>paf --help</code>
        </span>
      </footer>

      <Modals store={store} />

      {toast && <div className="toast-banner">{toast}</div>}
    </div>
  );
};

export default App;
