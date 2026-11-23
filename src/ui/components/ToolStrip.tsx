import React from 'react';
import {
  BoxSelect,
  Circle,
  CircleDashed,
  Eraser,
  Minus,
  Move,
  PaintBucket,
  Pencil,
  Pipette,
  Square,
  Wand2,
} from 'lucide-react';
import type { ToolId } from '../../core/index.js';
import type { EditorStore } from '../state/useEditorStore.js';

interface Props {
  store: EditorStore;
}

const TOOLS: Array<{ id: ToolId; label: string; hotkey: string; icon: React.ReactNode }> = [
  { id: 'brush', label: 'Pencil / Brush', hotkey: 'B', icon: <Pencil size={16} /> },
  { id: 'eraser', label: 'Eraser', hotkey: 'E', icon: <Eraser size={16} /> },
  { id: 'bucket', label: 'Paint Bucket (Fill)', hotkey: 'G', icon: <PaintBucket size={16} /> },
  { id: 'eyedropper', label: 'Eyedropper', hotkey: 'I', icon: <Pipette size={16} /> },
  { id: 'select-rect', label: 'Rectangular Marquee', hotkey: 'M', icon: <BoxSelect size={16} /> },
  { id: 'select-ellipse', label: 'Elliptical Marquee', hotkey: '⇧M', icon: <CircleDashed size={16} /> },
  { id: 'magic-wand', label: 'Magic Wand', hotkey: 'W', icon: <Wand2 size={16} /> },
  { id: 'line', label: 'Line Tool', hotkey: 'L', icon: <Minus size={16} /> },
  { id: 'rect', label: 'Rectangle Tool', hotkey: 'U', icon: <Square size={16} /> },
  { id: 'ellipse', label: 'Ellipse Tool', hotkey: '⇧U', icon: <Circle size={16} /> },
  { id: 'move', label: 'Move / Shift Tool', hotkey: 'V', icon: <Move size={16} /> },
];

export const ToolStrip: React.FC<Props> = ({ store }) => {
  return (
    <div className="tool-strip">
      {TOOLS.map((t) => (
        <button
          key={t.id}
          className={`tool-btn ${store.tool === t.id ? 'active' : ''}`}
          title={`${t.label} (${t.hotkey})`}
          onClick={() => store.setTool(t.id)}
        >
          {t.icon}
          <span className="hotkey">{t.hotkey}</span>
        </button>
      ))}
    </div>
  );
};
