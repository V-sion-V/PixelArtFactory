import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  compositeFrame,
  compositeOnionSkin,
  createBuffer,
  expandSymmetry,
  getBrushOffsets,
  getBufferBounds,
  getCelEntry,
  getPixel,
  paintEllipse,
  paintLine,
  paintRect,
  paintStroke,
  rgbaToHex,
  type Point,
} from '../../core/index.js';
import type { EditorStore } from '../state/useEditorStore.js';

interface Props {
  store: EditorStore;
}

interface DragState {
  kind: 'pan' | 'stroke' | 'shape' | 'select' | 'move';
  button: number;
  startClient: Point;
  startPan: Point;
  startPixel: Point;
  currPixel: Point;
  points: Point[];
  shiftKey: boolean;
}

export const CanvasViewport: React.FC<Props> = ({ store }) => {
  const { doc, revision, tool, brush, zoom, setZoom, pan, setPan, showGrid, onionSkin, dispatch } =
    store;

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const onionOffscreenRef = useRef<HTMLCanvasElement | null>(null);

  const [viewportSize, setViewportSize] = useState({ w: 800, h: 600 });
  const [hoverPixel, setHoverPixel] = useState<Point | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);
  const [antsOffset, setAntsOffset] = useState(0);
  const dragRef = useRef<DragState | null>(null);
  const [dragTick, setDragTick] = useState(0);

  // Track container resize
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        setViewportSize({ w: Math.max(1, Math.floor(width)), h: Math.max(1, Math.floor(height)) });
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Space key for pan mode
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat) {
        const t = e.target as HTMLElement | null;
        if (t && ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return;
        setSpacePressed(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  // Marching ants timer only when selection exists
  useEffect(() => {
    if (!doc.selection) return;
    const t = setInterval(() => setAntsOffset((o) => (o + 1) % 8), 140);
    return () => clearInterval(t);
  }, [doc.selection, revision]);

  const getSpriteOrigin = useCallback(() => {
    const spriteW = doc.width * zoom;
    const spriteH = doc.height * zoom;
    const ox = Math.floor((viewportSize.w - spriteW) / 2 + pan.x);
    const oy = Math.floor((viewportSize.h - spriteH) / 2 + pan.y);
    return { ox, oy, spriteW, spriteH };
  }, [doc.width, doc.height, zoom, viewportSize, pan]);

  const clientToPixel = useCallback(
    (clientX: number, clientY: number): Point => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      const { ox, oy } = getSpriteOrigin();
      const x = Math.floor((clientX - rect.left - ox) / zoom);
      const y = Math.floor((clientY - rect.top - oy) / zoom);
      return { x, y };
    },
    [getSpriteOrigin, zoom],
  );

  const getConstrainedEnd = (start: Point, curr: Point, shift: boolean, shapeTool: string): Point => {
    if (!shift) return curr;
    const dx = curr.x - start.x;
    const dy = curr.y - start.y;
    if (shapeTool === 'line') {
      const angle = Math.atan2(dy, dx);
      const snapped = Math.round(angle / (Math.PI / 4)) * (Math.PI / 4);
      const dist = Math.hypot(dx, dy);
      return {
        x: Math.round(start.x + Math.cos(snapped) * dist),
        y: Math.round(start.y + Math.sin(snapped) * dist),
      };
    }
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    return {
      x: start.x + (dx >= 0 ? side : -side),
      y: start.y + (dy >= 0 ? side : -side),
    };
  };

  // Main render pass
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = viewportSize.w * dpr;
    canvas.height = viewportSize.h * dpr;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, viewportSize.w, viewportSize.h);

    const { ox, oy, spriteW, spriteH } = getSpriteOrigin();

    // Drop shadow behind artboard
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(ox + 4, oy + 4, spriteW, spriteH);

    // Checkerboard background
    const checkSize = Math.max(4, Math.min(16, Math.floor(zoom >= 8 ? zoom / 2 : 8)));
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, spriteW, spriteH);
    ctx.clip();
    for (let y = 0; y < spriteH; y += checkSize) {
      for (let x = 0; x < spriteW; x += checkSize) {
        const even = (Math.floor(x / checkSize) + Math.floor(y / checkSize)) % 2 === 0;
        ctx.fillStyle = even ? '#2c3040' : '#222634';
        ctx.fillRect(ox + x, oy + y, checkSize, checkSize);
      }
    }

    const drag = dragRef.current;

    // Live Move Tool offset overrides (smooth non-destructive dragging across & outside canvas!)
    let layerOffsetOverrides: Record<string, { dx: number; dy: number }> | undefined;
    if (drag && drag.kind === 'move' && !doc.selection && !store.moveWrap) {
      const dx = drag.currPixel.x - drag.startPixel.x;
      const dy = drag.currPixel.y - drag.startPixel.y;
      if (dx !== 0 || dy !== 0) {
        layerOffsetOverrides = {};
        for (const lid of doc.selectedLayerIds) {
          const l = doc.layers.find((layer) => layer.id === lid);
          if (l && !l.locked) {
            layerOffsetOverrides[lid] = { dx, dy };
          }
        }
      }
    }

    // Build live preview overlay if actively dragging a drawing tool
    let overlayBuffer: Uint8ClampedArray | undefined;
    if (drag && (drag.kind === 'stroke' || drag.kind === 'shape')) {
      const activeColor = drag.button === 2 ? doc.bgColor : doc.fgColor;
      const isErase = tool === 'eraser';
      if (!isErase) {
        overlayBuffer = createBuffer(doc.width, doc.height);
        if (drag.kind === 'stroke') {
          paintStroke(overlayBuffer, doc.width, doc.height, drag.points, activeColor, brush, doc.selection, false);
        } else if (tool === 'line') {
          const end = getConstrainedEnd(drag.startPixel, drag.currPixel, drag.shiftKey, 'line');
          paintLine(
            overlayBuffer,
            doc.width,
            doc.height,
            drag.startPixel.x,
            drag.startPixel.y,
            end.x,
            end.y,
            activeColor,
            brush,
            doc.selection,
            false,
          );
        } else if (tool === 'rect') {
          const end = getConstrainedEnd(drag.startPixel, drag.currPixel, drag.shiftKey, 'rect');
          const x = Math.min(drag.startPixel.x, end.x);
          const y = Math.min(drag.startPixel.y, end.y);
          const w = Math.abs(end.x - drag.startPixel.x) + 1;
          const h = Math.abs(end.y - drag.startPixel.y) + 1;
          paintRect(
            overlayBuffer,
            doc.width,
            doc.height,
            x,
            y,
            w,
            h,
            activeColor,
            store.shapeFilled,
            brush,
            doc.selection,
            false,
          );
        } else if (tool === 'ellipse') {
          const end = getConstrainedEnd(drag.startPixel, drag.currPixel, drag.shiftKey, 'ellipse');
          const x = Math.min(drag.startPixel.x, end.x);
          const y = Math.min(drag.startPixel.y, end.y);
          const w = Math.abs(end.x - drag.startPixel.x) + 1;
          const h = Math.abs(end.y - drag.startPixel.y) + 1;
          paintEllipse(
            overlayBuffer,
            doc.width,
            doc.height,
            x,
            y,
            w,
            h,
            activeColor,
            store.shapeFilled,
            brush,
            doc.selection,
            false,
          );
        }
      }
    }

    // Onion skin underneath active frame
    if (onionSkin && doc.frames.length > 1) {
      const onionRgba = compositeOnionSkin(doc, doc.activeFrameIndex, 1, 1);
      if (!onionOffscreenRef.current) onionOffscreenRef.current = document.createElement('canvas');
      const oc = onionOffscreenRef.current;
      oc.width = doc.width;
      oc.height = doc.height;
      const octx = oc.getContext('2d');
      if (octx) {
        octx.putImageData(new ImageData(new Uint8ClampedArray(onionRgba), doc.width, doc.height), 0, 0);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(oc, ox, oy, spriteW, spriteH);
      }
    }

    // Composite frame (clipped cleanly to canvas viewport!)
    const composited = compositeFrame(doc, doc.activeFrameIndex, {
      overlayLayerId: overlayBuffer ? doc.activeLayerId : undefined,
      overlayBuffer,
      layerOffsetOverrides,
    });

    if (drag && drag.kind === 'stroke' && tool === 'eraser') {
      paintStroke(composited, doc.width, doc.height, drag.points, '#00000000', brush, doc.selection, true);
    }

    if (!offscreenRef.current) offscreenRef.current = document.createElement('canvas');
    const off = offscreenRef.current;
    off.width = doc.width;
    off.height = doc.height;
    const offCtx = off.getContext('2d');
    if (offCtx) {
      offCtx.putImageData(new ImageData(new Uint8ClampedArray(composited), doc.width, doc.height), 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(off, ox, oy, spriteW, spriteH);
    }

    // Pixel grid
    if (showGrid && zoom >= 4) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 1; x < doc.width; x++) {
        const px = ox + x * zoom + 0.5;
        ctx.moveTo(px, oy);
        ctx.lineTo(px, oy + spriteH);
      }
      for (let y = 1; y < doc.height; y++) {
        const py = oy + y * zoom + 0.5;
        ctx.moveTo(ox, py);
        ctx.lineTo(ox + spriteW, py);
      }
      ctx.stroke();
    }

    // Symmetry guides
    if (brush.symmetryX) {
      ctx.save();
      ctx.strokeStyle = 'rgba(254, 174, 52, 0.75)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      const sx = ox + (doc.width * zoom) / 2;
      ctx.moveTo(sx, oy);
      ctx.lineTo(sx, oy + spriteH);
      ctx.stroke();
      ctx.restore();
    }
    if (brush.symmetryY) {
      ctx.save();
      ctx.strokeStyle = 'rgba(254, 174, 52, 0.75)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      const sy = oy + (doc.height * zoom) / 2;
      ctx.moveTo(ox, sy);
      ctx.lineTo(ox + spriteW, sy);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();

    // Crisp artboard border
    ctx.strokeStyle = '#586182';
    ctx.lineWidth = 1;
    ctx.strokeRect(ox - 0.5, oy - 0.5, spriteW + 1, spriteH + 1);

    // Non-destructive cel content bounds indicator (visible outside canvas when Move tool active or cel extends off-canvas!)
    for (const lid of doc.selectedLayerIds) {
      const entry = getCelEntry(doc, lid, doc.activeFrameIndex);
      if (!entry) continue;
      const lb = getBufferBounds(entry.buffer.data, entry.buffer.width, entry.buffer.height);
      if (!lb) continue;
      const delta = layerOffsetOverrides?.[lid] ?? { dx: 0, dy: 0 };
      const bx = entry.cel.x + lb.x + delta.dx;
      const by = entry.cel.y + lb.y + delta.dy;
      const extendsOff =
        bx < 0 || by < 0 || bx + lb.width > doc.width || by + lb.height > doc.height;
      if (tool === 'move' || extendsOff) {
        ctx.save();
        ctx.strokeStyle =
          lid === doc.activeLayerId ? 'rgba(254, 174, 52, 0.85)' : 'rgba(99, 155, 255, 0.65)';
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 3]);
        ctx.strokeRect(
          ox + bx * zoom + 0.5,
          oy + by * zoom + 0.5,
          lb.width * zoom - 1,
          lb.height * zoom - 1,
        );
        ctx.restore();
      }
    }

    // Active selection marching ants
    if (doc.selection) {
      const sel = doc.selection;
      ctx.save();
      ctx.lineWidth = 1;
      const drawEdges = (strokeStyle: string, dashOffset: number) => {
        ctx.strokeStyle = strokeStyle;
        ctx.setLineDash([4, 4]);
        ctx.lineDashOffset = dashOffset;
        ctx.beginPath();
        for (let y = 0; y < sel.height; y++) {
          for (let x = 0; x < sel.width; x++) {
            if (sel.mask[y * sel.width + x] !== 1) continue;
            const px = ox + x * zoom;
            const py = oy + y * zoom;
            if (y === 0 || sel.mask[(y - 1) * sel.width + x] !== 1) {
              ctx.moveTo(px, py + 0.5);
              ctx.lineTo(px + zoom, py + 0.5);
            }
            if (y === sel.height - 1 || sel.mask[(y + 1) * sel.width + x] !== 1) {
              ctx.moveTo(px, py + zoom - 0.5);
              ctx.lineTo(px + zoom, py + zoom - 0.5);
            }
            if (x === 0 || sel.mask[y * sel.width + (x - 1)] !== 1) {
              ctx.moveTo(px + 0.5, py);
              ctx.lineTo(px + 0.5, py + zoom);
            }
            if (x === sel.width - 1 || sel.mask[y * sel.width + (x + 1)] !== 1) {
              ctx.moveTo(px + zoom - 0.5, py);
              ctx.lineTo(px + zoom - 0.5, py + zoom);
            }
          }
        }
        ctx.stroke();
      };
      drawEdges('#000000', antsOffset);
      drawEdges('#ffffff', antsOffset + 4);
      ctx.restore();
    }

    // Live marquee drag box
    if (drag && drag.kind === 'select') {
      const x = Math.min(drag.startPixel.x, drag.currPixel.x);
      const y = Math.min(drag.startPixel.y, drag.currPixel.y);
      const w = Math.abs(drag.currPixel.x - drag.startPixel.x) + 1;
      const h = Math.abs(drag.currPixel.y - drag.startPixel.y) + 1;
      ctx.save();
      ctx.strokeStyle = '#639bff';
      ctx.fillStyle = 'rgba(99, 155, 255, 0.16)';
      ctx.setLineDash([4, 3]);
      if (tool === 'select-ellipse') {
        ctx.beginPath();
        ctx.ellipse(
          ox + (x + w / 2) * zoom,
          oy + (y + h / 2) * zoom,
          (w * zoom) / 2,
          (h * zoom) / 2,
          0,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillRect(ox + x * zoom, oy + y * zoom, w * zoom, h * zoom);
        ctx.strokeRect(ox + x * zoom + 0.5, oy + y * zoom + 0.5, w * zoom - 1, h * zoom - 1);
      }
      ctx.restore();
    }

    // Live move drag HUD
    if (drag && drag.kind === 'move') {
      const dx = drag.currPixel.x - drag.startPixel.x;
      const dy = drag.currPixel.y - drag.startPixel.y;
      const label = `Move ${dx >= 0 ? '+' : ''}${dx}, ${dy >= 0 ? '+' : ''}${dy}${
        doc.selectedLayerIds.length > 1 ? ` (${doc.selectedLayerIds.length}L)` : ''
      }`;
      ctx.save();
      ctx.font = '11px monospace';
      const tw = ctx.measureText(label).width + 14;
      ctx.fillStyle = 'rgba(20,24,36,0.9)';
      ctx.fillRect(ox + 6, oy + 6, tw, 20);
      ctx.strokeStyle = '#feae34';
      ctx.strokeRect(ox + 6, oy + 6, tw, 20);
      ctx.fillStyle = '#feae34';
      ctx.fillText(label, ox + 12, oy + 20);
      ctx.restore();
    }

    // Brush cursor footprint preview
    if (hoverPixel && !spacePressed && (!drag || drag.kind === 'stroke')) {
      const isBrushCursor =
        tool === 'brush' ||
        tool === 'eraser' ||
        tool === 'line' ||
        tool === 'rect' ||
        tool === 'ellipse';
      const offsets = isBrushCursor ? getBrushOffsets(brush.shape, brush.size) : [{ x: 0, y: 0 }];
      const symCenters = isBrushCursor
        ? expandSymmetry(hoverPixel, doc.width, doc.height, brush.symmetryX, brush.symmetryY)
        : [hoverPixel];

      ctx.save();
      ctx.strokeStyle = tool === 'eraser' ? '#ff6677' : 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 1;
      for (const center of symCenters) {
        for (const off of offsets) {
          const px = center.x + off.x;
          const py = center.y + off.y;
          if (px < 0 || py < 0 || px >= doc.width || py >= doc.height) continue;
          ctx.strokeRect(
            ox + px * zoom + 0.5,
            oy + py * zoom + 0.5,
            Math.max(1, zoom - 1),
            Math.max(1, zoom - 1),
          );
        }
      }
      ctx.restore();
    }
  }, [
    doc,
    revision,
    viewportSize,
    zoom,
    pan,
    showGrid,
    onionSkin,
    hoverPixel,
    tool,
    brush,
    store.shapeFilled,
    store.moveWrap,
    spacePressed,
    antsOffset,
    dragTick,
    getSpriteOrigin,
  ]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = clientToPixel(e.clientX, e.clientY);

    if (e.button === 1 || spacePressed) {
      dragRef.current = {
        kind: 'pan',
        button: e.button,
        startClient: { x: e.clientX, y: e.clientY },
        startPan: { ...pan },
        startPixel: pt,
        currPixel: pt,
        points: [pt],
        shiftKey: e.shiftKey,
      };
      return;
    }

    if (e.altKey || tool === 'eyedropper') {
      dispatch(
        {
          type: 'eyedrop',
          x: pt.x,
          y: pt.y,
          sampleComposite: true,
          target: e.button === 2 ? 'bg' : 'fg',
        },
        false,
      );
      return;
    }

    const activeColor = e.button === 2 ? doc.bgColor : doc.fgColor;

    if (tool === 'bucket') {
      dispatch({
        type: 'fill',
        x: pt.x,
        y: pt.y,
        color: activeColor,
        tolerance: store.fillTolerance,
        contiguous: store.fillContiguous,
      });
      return;
    }

    if (tool === 'magic-wand') {
      dispatch({
        type: 'select-wand',
        x: pt.x,
        y: pt.y,
        tolerance: store.fillTolerance,
        contiguous: store.fillContiguous,
        sampleComposite: store.wandComposite,
        mode: store.selectionMode,
      });
      return;
    }

    if (tool === 'brush' || tool === 'eraser') {
      dragRef.current = {
        kind: 'stroke',
        button: e.button,
        startClient: { x: e.clientX, y: e.clientY },
        startPan: { ...pan },
        startPixel: pt,
        currPixel: pt,
        points: [pt],
        shiftKey: e.shiftKey,
      };
      setDragTick((t) => t + 1);
      return;
    }

    if (tool === 'line' || tool === 'rect' || tool === 'ellipse') {
      dragRef.current = {
        kind: 'shape',
        button: e.button,
        startClient: { x: e.clientX, y: e.clientY },
        startPan: { ...pan },
        startPixel: pt,
        currPixel: pt,
        points: [pt],
        shiftKey: e.shiftKey,
      };
      setDragTick((t) => t + 1);
      return;
    }

    if (tool === 'select-rect' || tool === 'select-ellipse') {
      dragRef.current = {
        kind: 'select',
        button: e.button,
        startClient: { x: e.clientX, y: e.clientY },
        startPan: { ...pan },
        startPixel: pt,
        currPixel: pt,
        points: [pt],
        shiftKey: e.shiftKey,
      };
      setDragTick((t) => t + 1);
      return;
    }

    if (tool === 'move') {
      dragRef.current = {
        kind: 'move',
        button: e.button,
        startClient: { x: e.clientX, y: e.clientY },
        startPan: { ...pan },
        startPixel: pt,
        currPixel: pt,
        points: [pt],
        shiftKey: e.shiftKey,
      };
      setDragTick((t) => t + 1);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = clientToPixel(e.clientX, e.clientY);
    setHoverPixel(pt);

    if (pt.x >= 0 && pt.y >= 0 && pt.x < doc.width && pt.y < doc.height) {
      const comp = compositeFrame(doc, doc.activeFrameIndex);
      const px = getPixel(comp, doc.width, doc.height, pt.x, pt.y);
      store.setCursorInfo({
        x: pt.x,
        y: pt.y,
        color: px.a === 0 ? 'transparent' : rgbaToHex(px),
      });
    } else {
      store.setCursorInfo(null);
    }

    const drag = dragRef.current;
    if (!drag) return;

    if (drag.kind === 'pan') {
      setPan({
        x: drag.startPan.x + (e.clientX - drag.startClient.x),
        y: drag.startPan.y + (e.clientY - drag.startClient.y),
      });
      return;
    }

    drag.currPixel = pt;
    drag.shiftKey = e.shiftKey;

    if (drag.kind === 'stroke') {
      const last = drag.points[drag.points.length - 1];
      if (!last || last.x !== pt.x || last.y !== pt.y) {
        drag.points.push(pt);
        setDragTick((t) => t + 1);
      }
      return;
    }

    setDragTick((t) => t + 1);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    setDragTick((t) => t + 1);

    if (drag.kind === 'pan') return;

    const activeColor = drag.button === 2 ? doc.bgColor : doc.fgColor;

    if (drag.kind === 'stroke') {
      dispatch({
        type: 'stroke',
        points: drag.points,
        color: activeColor,
        brush,
        erase: tool === 'eraser',
      });
      return;
    }

    if (drag.kind === 'shape') {
      const end = getConstrainedEnd(drag.startPixel, drag.currPixel, e.shiftKey, tool);
      if (tool === 'line') {
        dispatch({
          type: 'line',
          x0: drag.startPixel.x,
          y0: drag.startPixel.y,
          x1: end.x,
          y1: end.y,
          color: activeColor,
          brush,
        });
      } else {
        const x = Math.min(drag.startPixel.x, end.x);
        const y = Math.min(drag.startPixel.y, end.y);
        const w = Math.abs(end.x - drag.startPixel.x) + 1;
        const h = Math.abs(end.y - drag.startPixel.y) + 1;
        dispatch({
          type: tool === 'rect' ? 'rect' : 'ellipse',
          x,
          y,
          width: w,
          height: h,
          color: activeColor,
          filled: store.shapeFilled,
          brush,
        });
      }
      return;
    }

    if (drag.kind === 'select') {
      const x = Math.min(drag.startPixel.x, drag.currPixel.x);
      const y = Math.min(drag.startPixel.y, drag.currPixel.y);
      const w = Math.abs(drag.currPixel.x - drag.startPixel.x) + 1;
      const h = Math.abs(drag.currPixel.y - drag.startPixel.y) + 1;
      dispatch({
        type: tool === 'select-ellipse' ? 'select-ellipse' : 'select-rect',
        x,
        y,
        width: w,
        height: h,
        mode: store.selectionMode,
      });
      return;
    }

    if (drag.kind === 'move') {
      const dx = drag.currPixel.x - drag.startPixel.x;
      const dy = drag.currPixel.y - drag.startPixel.y;
      if (dx !== 0 || dy !== 0) {
        dispatch({
          type: 'shift',
          dx,
          dy,
          wrap: store.moveWrap,
          layers: doc.selectedLayerIds,
          frames: doc.selectedFrameIndices,
        });
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.2 : 0.83;
    const nextZoom = Math.max(
      1,
      Math.min(48, Math.round(zoom * factor) || (e.deltaY < 0 ? zoom + 1 : zoom - 1)),
    );
    if (nextZoom === zoom) return;
    setZoom(nextZoom);
  };

  return (
    <div
      className="canvas-viewport"
      ref={containerRef}
      style={{ cursor: spacePressed ? 'grab' : tool === 'move' ? 'move' : 'crosshair' }}
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          setHoverPixel(null);
          store.setCursorInfo(null);
        }}
        onWheel={handleWheel}
        onContextMenu={(e) => e.preventDefault()}
      />
    </div>
  );
};
