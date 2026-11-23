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
  const lastMtimeRef = useRef<number>(0);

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
      setWorkspacePath(wsPath);
      setPan({ x: 0, y: 0 });
      const fitZoom = Math.max(2, Math.min(24, Math.floor(420 / Math.max(doc.width, doc.height))));
      setZoom(fitZoom);
      bump();
    },
    [manager, bump],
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
    dispatch,
    dispatchBatch,
    undo,
    redo,
    copySelection,
    cutSelection,
    pasteClipboard,
    loadNewDocument,
    openWorkspaceFile,
    saveToWorkspace,
    downloadProjectFile,
    importPngBytes,
  };
}

export type EditorStore = ReturnType<typeof useEditorStore>;
