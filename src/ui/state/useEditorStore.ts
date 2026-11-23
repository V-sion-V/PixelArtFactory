import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createDocument,
  deserializeDocument,
  DocumentManager,
  importPngIntoDocument,
  serializeDocument,
  type BrushConfig,
  type Operation,
  type PixelDocument,
  type Point,
  type SelectionMode,
  type ToolId,
} from '../../core/index.js';

export type ModalId =
  | null
  | 'new'
  | 'resize-canvas'
  | 'resize-sprite'
  | 'adjust-color'
  | 'export'
  | 'workspace';

export interface EditorOptions {
  tool: ToolId;
  brush: BrushConfig;
  shapeFilled: boolean;
  fillTolerance: number;
  fillContiguous: boolean;
  wandComposite: boolean;
  selectionMode: SelectionMode;
  moveWrap: boolean;
  showGrid: boolean;
  onionSkin: boolean;
  zoom: number;
  pan: Point;
  isPlaying: boolean;
  activeTagId: string | null;
}

export function useEditorStore() {
  const managerRef = useRef<DocumentManager | null>(null);
  if (!managerRef.current) {
    managerRef.current = new DocumentManager(
      createDocument({ name: 'sprite', width: 32, height: 32, palette: 'endesga32' }),
    );
  }
  const manager = managerRef.current;

  const [revision, setRevision] = useState(0);
  const bump = useCallback(() => setRevision((r) => r + 1), []);

  const [tool, setTool] = useState<ToolId>('brush');
  const [brush, setBrush] = useState<BrushConfig>({
    shape: 'square',
    size: 1,
    opacity: 255,
    pixelPerfect: false,
    symmetryX: false,
    symmetryY: false,
  });
  const [shapeFilled, setShapeFilled] = useState(false);
  const [fillTolerance, setFillTolerance] = useState(0);
  const [fillContiguous, setFillContiguous] = useState(true);
  const [wandComposite, setWandComposite] = useState(false);
  const [selectionMode, setSelectionMode] = useState<SelectionMode>('replace');
  const [moveWrap, setMoveWrap] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [onionSkin, setOnionSkin] = useState(false);
  const [zoom, setZoom] = useState(14);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [isPlaying, setIsPlaying] = useState(false);
  const [cursorInfo, setCursorInfo] = useState<{ x: number; y: number; color: string } | null>(null);
  const [modal, setModal] = useState<ModalId>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [workspacePath, setWorkspacePath] = useState<string | null>(null);
  const [autoSync, setAutoSync] = useState(false);
  const [liveStatus, setLiveStatus] = useState<{ connected: boolean; url: string; port: number } | null>(null);
  const lastMtimeRef = useRef<number>(0);
  const layerAnchorIdRef = useRef<string>(manager.doc.activeLayerId);
  const frameAnchorRef = useRef<number>(manager.doc.activeFrameIndex);
  const liveClientIdRef = useRef<string>(`gui_${Math.random().toString(36).slice(2, 9)}`);
  const lastSyncedLiveRevRef = useRef<number>(-1);
  const suppressLivePushRef = useRef<boolean>(false);
  const liveReadyRef = useRef<boolean>(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const dispatch = useCallback(
    (op: Operation, recordHistory = true) => {
      try {
        const res = manager.execute(op, recordHistory);
        bump();
        return res;
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err));
        return null;
      }
    },
    [manager, bump, showToast],
  );

  const dispatchBatch = useCallback(
    (ops: Operation[], recordHistory = true) => {
      try {
        const res = manager.executeBatch(ops, recordHistory);
        bump();
        return res;
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err));
        return null;
      }
    },
    [manager, bump, showToast],
  );

  const undo = useCallback(() => {
    if (manager.undo()) {
      bump();
      showToast('Undo');
    }
  }, [manager, bump, showToast]);

  const redo = useCallback(() => {
    if (manager.redo()) {
      bump();
      showToast('Redo');
    }
  }, [manager, bump, showToast]);

  const copySelection = useCallback(() => {
    const res = manager.copySelection();
    if (res) showToast(`Copied ${res.rect.width}x${res.rect.height}`);
  }, [manager, showToast]);

  const cutSelection = useCallback(() => {
    const res = manager.cutSelection();
    if (res) {
      bump();
      showToast(`Cut ${res.rect.width}x${res.rect.height}`);
    }
  }, [manager, bump, showToast]);

  const pasteClipboard = useCallback(() => {
    const res = manager.pasteClipboard();
    if (res) {
      bump();
      showToast('Pasted');
    }
  }, [manager, bump, showToast]);

  const loadNewDocument = useCallback(
    (doc: PixelDocument, wsPath: string | null = null) => {
      setIsPlaying(false);
      manager.loadDocument(doc);
      layerAnchorIdRef.current = doc.activeLayerId;
      frameAnchorRef.current = doc.activeFrameIndex;
      setWorkspacePath(wsPath);
      setPan({ x: 0, y: 0 });
      const fitZoom = Math.max(2, Math.min(24, Math.floor(420 / Math.max(doc.width, doc.height))));
      setZoom(fitZoom);
      bump();
    },
    [manager, bump],
  );

  // Standard Ctrl / Shift multi-selection for Layers
  const selectLayerByClick = useCallback(
    (layerId: string, mods: { ctrlKey?: boolean; shiftKey?: boolean } = {}) => {
      const doc = manager.doc;
      const validAnchor = doc.layers.some((l) => l.id === layerAnchorIdRef.current)
        ? layerAnchorIdRef.current
        : doc.activeLayerId;

      if (mods.shiftKey) {
        if (mods.ctrlKey) {
          // Ctrl+Shift+Click: add contiguous range [anchor..layerId] to existing selection
          const aIdx = doc.layers.findIndex((l) => l.id === validAnchor);
          const bIdx = doc.layers.findIndex((l) => l.id === layerId);
          if (aIdx >= 0 && bIdx >= 0) {
            const lo = Math.min(aIdx, bIdx);
            const hi = Math.max(aIdx, bIdx);
            const rangeIds = doc.layers.slice(lo, hi + 1).map((l) => l.id);
            dispatch({ type: 'layer-select', layers: rangeIds, mode: 'add' }, false);
          }
        } else {
          dispatch(
            { type: 'layer-select', layer: layerId, mode: 'range', anchorLayer: validAnchor },
            false,
          );
        }
      } else if (mods.ctrlKey) {
        dispatch({ type: 'layer-select', layer: layerId, mode: 'toggle' }, false);
        layerAnchorIdRef.current = layerId;
      } else {
        dispatch({ type: 'layer-select', layer: layerId, mode: 'replace' }, false);
        layerAnchorIdRef.current = layerId;
      }
    },
    [manager, dispatch],
  );

  // Standard Ctrl / Shift multi-selection for Frames
  const selectFrameByClick = useCallback(
    (frameIdx: number, mods: { ctrlKey?: boolean; shiftKey?: boolean } = {}) => {
      const doc = manager.doc;
      const anchor = Math.max(0, Math.min(doc.frames.length - 1, frameAnchorRef.current));

      if (mods.shiftKey) {
        if (mods.ctrlKey) {
          const lo = Math.min(anchor, frameIdx);
          const hi = Math.max(anchor, frameIdx);
          const range: number[] = [];
          for (let i = lo; i <= hi; i++) range.push(i);
          dispatch({ type: 'frame-select', frames: range, mode: 'add' }, false);
        } else {
          dispatch(
            { type: 'frame-select', frame: frameIdx, mode: 'range', anchorFrame: anchor },
            false,
          );
        }
      } else if (mods.ctrlKey) {
        dispatch({ type: 'frame-select', frame: frameIdx, mode: 'toggle' }, false);
        frameAnchorRef.current = frameIdx;
      } else {
        dispatch({ type: 'frame-select', frame: frameIdx, mode: 'replace' }, false);
        frameAnchorRef.current = frameIdx;
      }
    },
    [manager, dispatch],
  );

  // Timeline Cel click (supports Shift rectangular range and Ctrl additive/toggle)
  const selectCelByClick = useCallback(
    (layerId: string, frameIdx: number, mods: { ctrlKey?: boolean; shiftKey?: boolean } = {}) => {
      if (mods.shiftKey) {
        selectLayerByClick(layerId, { shiftKey: true, ctrlKey: mods.ctrlKey });
        selectFrameByClick(frameIdx, { shiftKey: true, ctrlKey: mods.ctrlKey });
      } else if (mods.ctrlKey) {
        const doc = manager.doc;
        const layerAlready = doc.selectedLayerIds.includes(layerId);
        const frameAlready = doc.selectedFrameIndices.includes(frameIdx);
        if (layerAlready && !frameAlready) {
          selectFrameByClick(frameIdx, { ctrlKey: true });
        } else if (!layerAlready && frameAlready) {
          selectLayerByClick(layerId, { ctrlKey: true });
        } else if (layerAlready && frameAlready) {
          if (doc.selectedFrameIndices.length > 1) selectFrameByClick(frameIdx, { ctrlKey: true });
          else if (doc.selectedLayerIds.length > 1) selectLayerByClick(layerId, { ctrlKey: true });
        } else {
          dispatch({ type: 'layer-select', layer: layerId, mode: 'add' }, false);
          dispatch({ type: 'frame-select', frame: frameIdx, mode: 'add' }, false);
          layerAnchorIdRef.current = layerId;
          frameAnchorRef.current = frameIdx;
        }
      } else {
        selectLayerByClick(layerId, {});
        selectFrameByClick(frameIdx, {});
      }
    },
    [manager, dispatch, selectLayerByClick, selectFrameByClick],
  );

  const reorderLayers = useCallback(
    (layerIds: string[], insertBeforeDocIndex: number) => {
      dispatch({ type: 'layer-reorder', layers: layerIds, toIndex: insertBeforeDocIndex });
    },
    [dispatch],
  );

  const reorderFrames = useCallback(
    (frameIndices: number[], insertBeforeIndex: number) => {
      const res = dispatch({ type: 'frame-reorder', frames: frameIndices, toIndex: insertBeforeIndex });
      if (res) {
        frameAnchorRef.current = manager.doc.activeFrameIndex;
      }
    },
    [dispatch, manager],
  );

  const openWorkspaceFile = useCallback(
    async (relPath: string) => {
      const res = await fetch(`/api/workspace/file?path=${encodeURIComponent(relPath)}`);
      const json = (await res.json()) as { ok: boolean; content?: string; mtimeMs?: number; error?: string };
      if (!json.ok || !json.content) {
        throw new Error(json.error ?? 'Failed to open workspace file');
      }
      const loaded = deserializeDocument(json.content);
      lastMtimeRef.current = json.mtimeMs ?? 0;
      loadNewDocument(loaded, relPath);
      showToast(`Opened ${relPath}`);
    },
    [loadNewDocument, showToast],
  );

  const saveToWorkspace = useCallback(
    async (targetPath?: string) => {
      const savePath = targetPath ?? workspacePath;
      if (!savePath) return false;
      const content = serializeDocument(manager.doc, true);
      const res = await fetch(`/api/workspace/file?path=${encodeURIComponent(savePath)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: content,
      });
      const json = (await res.json()) as { ok: boolean; mtimeMs?: number; error?: string };
      if (!json.ok) {
        throw new Error(json.error ?? 'Failed to save workspace file');
      }
      lastMtimeRef.current = json.mtimeMs ?? Date.now();
      setWorkspacePath(savePath);
      showToast(`Saved ${savePath}`);
      return true;
    },
    [workspacePath, manager, showToast],
  );

  const downloadProjectFile = useCallback(() => {
    const json = serializeDocument(manager.doc, true);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${manager.doc.name || 'sprite'}.paf.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Downloaded ${a.download}`);
  }, [manager, showToast]);

  const importPngBytes = useCallback(
    (bytes: Uint8Array, resizeCanvas: boolean) => {
      manager.pushSnapshot();
      const res = importPngIntoDocument(manager.doc, bytes, { resizeCanvas });
      bump();
      showToast(`Imported PNG (${res.width}x${res.height})`);
    },
    [manager, bump, showToast],
  );

  // Live Agent <-> GUI Real-Time SSE Connection (/api/live/*)
  useEffect(() => {
    let cancelled = false;
    let eventSource: EventSource | null = null;

    const pullRemoteDoc = async (reason?: string, recordUndo = true) => {
      try {
        const res = await fetch('/api/live/doc');
        if (!res.ok || cancelled) return;
        const json = (await res.json()) as {
          ok: boolean;
          revision?: number;
          openFile?: string | null;
          content?: string;
        };
        if (!json.ok || !json.content || cancelled) return;
        const rev = json.revision ?? 0;
        if (rev <= lastSyncedLiveRevRef.current) return;
        lastSyncedLiveRevRef.current = rev;

        const remoteDoc = deserializeDocument(json.content);
        suppressLivePushRef.current = true;
        if (recordUndo && liveReadyRef.current) {
          manager.pushSnapshot();
          manager.doc = remoteDoc;
        } else {
          manager.loadDocument(remoteDoc);
          const fitZoom = Math.max(
            2,
            Math.min(24, Math.floor(420 / Math.max(remoteDoc.width, remoteDoc.height))),
          );
          setZoom(fitZoom);
          setPan({ x: 0, y: 0 });
        }
        layerAnchorIdRef.current = remoteDoc.activeLayerId;
        frameAnchorRef.current = remoteDoc.activeFrameIndex;
        if (json.openFile !== undefined) {
          setWorkspacePath(json.openFile);
        }
        bump();
        if (reason && liveReadyRef.current) {
          showToast(`Live sync (${reason})`);
        }
      } catch {
        // Static build without live server -> gracefully stay offline
      }
    };

    const initLive = async () => {
      try {
        const res = await fetch('/api/live/status');
        if (!res.ok || cancelled) return;
        const status = (await res.json()) as {
          ok: boolean;
          url?: string;
          port?: number;
          revision?: number;
          openFile?: string | null;
        };
        if (!status.ok || cancelled) return;
        setLiveStatus({
          connected: true,
          url: status.url ?? window.location.origin,
          port: status.port ?? Number(window.location.port || 80),
        });

        if ((status.revision ?? 0) > 0 || status.openFile) {
          await pullRemoteDoc(undefined, false);
        } else {
          lastSyncedLiveRevRef.current = status.revision ?? 0;
        }
        liveReadyRef.current = true;

        eventSource = new EventSource('/api/live/events');
        eventSource.addEventListener('connected', (ev) => {
          try {
            const data = JSON.parse((ev as MessageEvent).data) as { port?: number; url?: string };
            setLiveStatus({
              connected: true,
              url: data.url ?? window.location.origin,
              port: data.port ?? Number(window.location.port || 80),
            });
          } catch {
            // ignore
          }
        });
        eventSource.addEventListener('doc-updated', (ev) => {
          try {
            const data = JSON.parse((ev as MessageEvent).data) as {
              revision: number;
              sourceClientId?: string;
              reason?: string;
            };
            if (data.sourceClientId === liveClientIdRef.current) return;
            if (data.revision <= lastSyncedLiveRevRef.current) return;
            void pullRemoteDoc(data.reason ?? 'agent', true);
          } catch {
            // ignore
          }
        });
        eventSource.onerror = () => {
          setLiveStatus((prev) => (prev ? { ...prev, connected: false } : null));
        };
      } catch {
        // Running as static bundle without live server
      }
    };

    void initLive();
    return () => {
      cancelled = true;
      eventSource?.close();
    };
  }, [manager, bump, showToast]);

  // Push local GUI edits to Live Studio Hub so connected Agents always see latest state
  useEffect(() => {
    if (!liveReadyRef.current) return;
    if (suppressLivePushRef.current) {
      suppressLivePushRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      const content = serializeDocument(manager.doc, false);
      void fetch('/api/live/doc', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content,
          openFile: workspacePath,
          sourceClientId: liveClientIdRef.current,
          reason: 'gui-edit',
        }),
      })
        .then((r) => r.json())
        .then((j: { ok: boolean; revision?: number }) => {
          if (j.ok && j.revision !== undefined) {
            lastSyncedLiveRevRef.current = Math.max(lastSyncedLiveRevRef.current, j.revision);
          }
        })
        .catch(() => {
          // ignore offline
        });
    }, 80);
    return () => clearTimeout(timer);
  }, [revision, workspacePath, manager]);

  // Live workspace auto-sync (lets user watch an AI agent draw via CLI in real time!)
  useEffect(() => {
    if (!autoSync || !workspacePath) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/workspace/file?path=${encodeURIComponent(workspacePath)}`);
        if (!res.ok) return;
        const json = (await res.json()) as { ok: boolean; mtimeMs?: number; content?: string };
        if (json.ok && json.content && json.mtimeMs && json.mtimeMs > lastMtimeRef.current + 50) {
          lastMtimeRef.current = json.mtimeMs;
          const updated = deserializeDocument(json.content);
          manager.loadDocument(updated);
          bump();
          showToast(`Synced external update: ${workspacePath}`);
        }
      } catch {
        // ignore transient polling errors
      }
    }, 1200);
    return () => clearInterval(timer);
  }, [autoSync, workspacePath, manager, bump, showToast]);

  // Animation playback loop honoring per-frame durations
  useEffect(() => {
    if (!isPlaying) return;
    const doc = manager.doc;
    if (doc.frames.length <= 1) return;
    const duration = Math.max(20, doc.frames[doc.activeFrameIndex]?.durationMs ?? 120);
    const timer = setTimeout(() => {
      const nextIdx = (manager.doc.activeFrameIndex + 1) % manager.doc.frames.length;
      dispatch({ type: 'frame-select', frame: nextIdx }, false);
    }, duration);
    return () => clearTimeout(timer);
  }, [isPlaying, revision, manager, dispatch]);

  // Global Aseprite-style keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod) {
        if (key === 'z' && !e.shiftKey) {
          e.preventDefault();
          undo();
          return;
        }
        if (key === 'y' || (key === 'z' && e.shiftKey)) {
          e.preventDefault();
          redo();
          return;
        }
        if (key === 'c') {
          e.preventDefault();
          copySelection();
          return;
        }
        if (key === 'x') {
          e.preventDefault();
          cutSelection();
          return;
        }
        if (key === 'v') {
          e.preventDefault();
          pasteClipboard();
          return;
        }
        if (key === 'a') {
          e.preventDefault();
          dispatch({ type: 'select-all' });
          return;
        }
        if (key === 'd') {
          e.preventDefault();
          dispatch({ type: 'select-none' });
          return;
        }
        if (key === 'i' && e.shiftKey) {
          e.preventDefault();
          dispatch({ type: 'select-invert' });
          return;
        }
        if (key === 's') {
          e.preventDefault();
          if (workspacePath) {
            void saveToWorkspace().catch((err) => showToast(String(err)));
          } else {
            downloadProjectFile();
          }
          return;
        }
        if (key === 'e' && e.shiftKey) {
          e.preventDefault();
          setModal('export');
          return;
        }
        if (key === 'n') {
          e.preventDefault();
          setModal('new');
          return;
        }
        return;
      }

      if (e.altKey && key === 'n') {
        e.preventDefault();
        dispatch({ type: 'frame-add', duplicatePrevious: true });
        return;
      }

      switch (key) {
        case 'b':
          setTool('brush');
          break;
        case 'e':
          setTool('eraser');
          break;
        case 'g':
          setTool('bucket');
          break;
        case 'i':
          setTool('eyedropper');
          break;
        case 'm':
          setTool(e.shiftKey ? 'select-ellipse' : 'select-rect');
          break;
        case 'w':
          setTool('magic-wand');
          break;
        case 'l':
          setTool('line');
          break;
        case 'u':
          setTool(e.shiftKey ? 'ellipse' : 'rect');
          break;
        case 'v':
          setTool('move');
          break;
        case 'x':
          dispatch({ type: 'swap-colors' }, false);
          break;
        case '[':
          setBrush((b) => ({ ...b, size: Math.max(1, b.size - 1) }));
          break;
        case ']':
          setBrush((b) => ({ ...b, size: Math.min(32, b.size + 1) }));
          break;
        case 'o':
          setOnionSkin((v) => !v);
          break;
        case 'enter':
          setIsPlaying((v) => !v);
          break;
        case ',': {
          const prev = (manager.doc.activeFrameIndex - 1 + manager.doc.frames.length) % manager.doc.frames.length;
          dispatch({ type: 'frame-select', frame: prev }, false);
          break;
        }
        case '.': {
          const next = (manager.doc.activeFrameIndex + 1) % manager.doc.frames.length;
          dispatch({ type: 'frame-select', frame: next }, false);
          break;
        }
        case 'delete':
        case 'backspace':
          dispatch({ type: 'clear' });
          break;
        case 'escape':
          if (modal) setModal(null);
          else dispatch({ type: 'select-none' });
          break;
        case '=':
        case '+':
          setZoom((z) => Math.min(48, Math.round(z * 1.25) || z + 1));
          break;
        case '-':
          setZoom((z) => Math.max(1, Math.floor(z * 0.8)));
          break;
        case '0':
          setPan({ x: 0, y: 0 });
          setZoom(Math.max(2, Math.min(24, Math.floor(420 / Math.max(manager.doc.width, manager.doc.height)))));
          break;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    undo,
    redo,
    copySelection,
    cutSelection,
    pasteClipboard,
    dispatch,
    workspacePath,
    saveToWorkspace,
    downloadProjectFile,
    showToast,
    manager,
    modal,
  ]);

  return {
    manager,
    doc: manager.doc,
    revision,
    bump,
    tool,
    setTool,
    brush,
    setBrush,
    shapeFilled,
    setShapeFilled,
    fillTolerance,
    setFillTolerance,
    fillContiguous,
    setFillContiguous,
    wandComposite,
    setWandComposite,
    selectionMode,
    setSelectionMode,
    moveWrap,
    setMoveWrap,
    showGrid,
    setShowGrid,
    onionSkin,
    setOnionSkin,
    zoom,
    setZoom,
    pan,
    setPan,
    isPlaying,
    setIsPlaying,
    cursorInfo,
    setCursorInfo,
    modal,
    setModal,
    toast,
    showToast,
    workspacePath,
    setWorkspacePath,
    autoSync,
    setAutoSync,
    liveStatus,
    dispatch,
    dispatchBatch,
    undo,
    redo,
    copySelection,
    cutSelection,
    pasteClipboard,
    loadNewDocument,
    selectLayerByClick,
    selectFrameByClick,
    selectCelByClick,
    reorderLayers,
    reorderFrames,
    openWorkspaceFile,
    saveToWorkspace,
    downloadProjectFile,
    importPngBytes,
  };
}

export type EditorStore = ReturnType<typeof useEditorStore>;
