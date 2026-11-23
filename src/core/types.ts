export interface RGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type BlendMode =
  | 'normal'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'addition'
  | 'difference'
  | 'soft-light';

export const BLEND_MODES: BlendMode[] = [
  'normal',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
  'addition',
  'difference',
  'soft-light',
];

export type BrushShape =
  | 'square'
  | 'circle'
  | 'diamond'
  | 'hline'
  | 'vline'
  | 'diag-right'
  | 'diag-left';

export const BRUSH_SHAPES: BrushShape[] = [
  'square',
  'circle',
  'diamond',
  'hline',
  'vline',
  'diag-right',
  'diag-left',
];

export interface BrushConfig {
  shape: BrushShape;
  size: number;
  opacity: number; // 0..255
  pixelPerfect?: boolean;
  symmetryX?: boolean;
  symmetryY?: boolean;
}

export type Anchor =
  | 'top-left'
  | 'top'
  | 'top-right'
  | 'left'
  | 'center'
  | 'right'
  | 'bottom-left'
  | 'bottom'
  | 'bottom-right';

export type SelectionMode = 'replace' | 'add' | 'subtract';

export type MultiSelectMode = 'replace' | 'add' | 'toggle' | 'range';

export type FlipDirection = 'horizontal' | 'vertical';

export type RotateAngle = 90 | 180 | 270;

export type TagDirection = 'forward' | 'reverse' | 'pingpong';

export type ToolId =
  | 'brush'
  | 'eraser'
  | 'bucket'
  | 'eyedropper'
  | 'select-rect'
  | 'select-ellipse'
  | 'magic-wand'
  | 'line'
  | 'rect'
  | 'ellipse'
  | 'move';

export interface Layer {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number; // 0..255
  blendMode: BlendMode;
}

export interface Frame {
  id: string;
  durationMs: number;
}

export interface CelRef {
  layerId: string;
  frameId: string;
  bufferId: string;
  /** Top-left X offset of this cel buffer in canvas coordinates (may be negative or outside canvas). */
  x: number;
  /** Top-left Y offset of this cel buffer in canvas coordinates (may be negative or outside canvas). */
  y: number;
}

export interface CelBuffer {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface AnimationTag {
  id: string;
  name: string;
  from: number; // 0-based frame index inclusive
  to: number;   // 0-based frame index inclusive
  direction: TagDirection;
  color: string;
}

export interface SelectionMask {
  width: number;
  height: number;
  mask: Uint8Array; // length = width * height, 0 or 1
}

export interface PixelDocument {
  version: 1;
  name: string;
  width: number;
  height: number;
  layers: Layer[]; // bottom (0) -> top (length - 1)
  frames: Frame[];
  cels: Record<string, CelRef>; // key: `${layerId}:${frameId}`
  buffers: Record<string, CelBuffer>; // key: bufferId, can be larger or smaller than canvas!
  palette: string[]; // hex colors
  tags: AnimationTag[];
  activeLayerId: string;
  selectedLayerIds: string[];
  activeFrameIndex: number;
  selectedFrameIndices: number[];
  fgColor: string;
  bgColor: string;
  selection: SelectionMask | null;
}

export function celKey(layerId: string, frameId: string): string {
  return `${layerId}:${frameId}`;
}
