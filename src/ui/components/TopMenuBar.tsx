import React, { useEffect, useRef, useState } from 'react';
import { Download, FolderOpen, Redo2, RefreshCw, Save, Undo2 } from 'lucide-react';
import { deserializeDocument } from '../../core/index.js';
import type { EditorStore } from '../state/useEditorStore.js';

interface Props {
  store: EditorStore;
}

type MenuKey = 'file' | 'edit' | 'sprite' | 'adjust' | 'view' | null;

export const TopMenuBar: React.FC<Props> = ({ store }) => {
  const [openMenu, setOpenMenu] = useState<MenuKey>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const openPafInputRef = useRef<HTMLInputElement>(null);
  const importPngInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, []);

  const runAndClose = (fn: () => void) => {
    setOpenMenu(null);
    fn();
  };

  const handleOpenPafFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const loaded = deserializeDocument(text);
      store.loadNewDocument(loaded, null);
      store.showToast(`Opened ${file.name}`);
    } catch (err) {
      store.showToast(`Open failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleImportPngFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      store.importPngBytes(buf, false);
    } catch (err) {
      store.showToast(`Import PNG failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  return (
    <div className="top-menubar" ref={barRef}>
      <div className="brand-badge" title="PixelArtFactory (GUI + CLI Agent Parity)">
        PAF
      </div>

      <input
        ref={openPafInputRef}
        type="file"
        accept=".paf.json,.paf,.json"
        style={{ display: 'none' }}
        onChange={handleOpenPafFile}
      />
      <input
        ref={importPngInputRef}
        type="file"
        accept="image/png"
        style={{ display: 'none' }}
        onChange={handleImportPngFile}
      />

      <div className="menu-group">
        <button
          className={`menu-trigger ${openMenu === 'file' ? 'open' : ''}`}
          onClick={() => setOpenMenu(openMenu === 'file' ? null : 'file')}
        >
          File
        </button>
        {openMenu === 'file' && (
          <div className="menu-dropdown">
            <button className="menu-item" onClick={() => runAndClose(() => store.setModal('new'))}>
              <span>New Sprite...</span>
              <span className="shortcut">Ctrl+N</span>
            </button>
            <button
              className="menu-item"
              onClick={() => runAndClose(() => openPafInputRef.current?.click())}
            >
              <span>Open .paf.json...</span>
            </button>
            <button
              className="menu-item"
              onClick={() => runAndClose(() => store.setModal('workspace'))}
            >
              <span>Workspace Files (Agent Sync)...</span>
            </button>
            <div className="menu-divider" />
            <button
              className="menu-item"
              onClick={() =>
                runAndClose(() => {
                  if (store.workspacePath) {
                    void store.saveToWorkspace().catch((e) => store.showToast(String(e)));
                  } else {
                    store.downloadProjectFile();
                  }
                })
              }
            >
              <span>{store.workspacePath ? 'Save to Workspace' : 'Save .paf.json'}</span>
              <span className="shortcut">Ctrl+S</span>
            </button>
            <button className="menu-item" onClick={() => runAndClose(() => store.downloadProjectFile())}>
              <span>Download Copy (.paf.json)</span>
            </button>
            <div className="menu-divider" />
            <button
              className="menu-item"
              onClick={() => runAndClose(() => importPngInputRef.current?.click())}
            >
              <span>Import PNG into Active Cel...</span>
            </button>
            <button className="menu-item" onClick={() => runAndClose(() => store.setModal('export'))}>
              <span>Export PNG / Spritesheet / GIF...</span>
              <span className="shortcut">Ctrl+Shift+E</span>
            </button>
          </div>
        )}
      </div>

      <div className="menu-group">
        <button
          className={`menu-trigger ${openMenu === 'edit' ? 'open' : ''}`}
          onClick={() => setOpenMenu(openMenu === 'edit' ? null : 'edit')}
        >
          Edit
        </button>
        {openMenu === 'edit' && (
          <div className="menu-dropdown">
            <button
              className="menu-item"
              disabled={!store.manager.canUndo()}
              onClick={() => runAndClose(store.undo)}
            >
              <span>Undo</span>
              <span className="shortcut">Ctrl+Z</span>
            </button>
            <button
              className="menu-item"
              disabled={!store.manager.canRedo()}
              onClick={() => runAndClose(store.redo)}
            >
              <span>Redo</span>
              <span className="shortcut">Ctrl+Y</span>
            </button>
            <div className="menu-divider" />
            <button className="menu-item" onClick={() => runAndClose(store.cutSelection)}>
              <span>Cut</span>
              <span className="shortcut">Ctrl+X</span>
            </button>
            <button className="menu-item" onClick={() => runAndClose(store.copySelection)}>
              <span>Copy</span>
              <span className="shortcut">Ctrl+C</span>
            </button>
            <button
              className="menu-item"
              disabled={!store.manager.clipboard}
              onClick={() => runAndClose(store.pasteClipboard)}
            >
              <span>Paste</span>
              <span className="shortcut">Ctrl+V</span>
            </button>
            <button
              className="menu-item"
              onClick={() => runAndClose(() => store.dispatch({ type: 'clear' }))}
            >
              <span>Clear Selection / Cel</span>
              <span className="shortcut">Del</span>
            </button>
            <div className="menu-divider" />
            <button
              className="menu-item"
              onClick={() => runAndClose(() => store.dispatch({ type: 'select-all' }))}
            >
              <span>Select All</span>
              <span className="shortcut">Ctrl+A</span>
            </button>
            <button
              className="menu-item"
              onClick={() => runAndClose(() => store.dispatch({ type: 'select-none' }))}
            >
              <span>Deselect</span>
              <span className="shortcut">Ctrl+D</span>
            </button>
            <button
              className="menu-item"
              onClick={() => runAndClose(() => store.dispatch({ type: 'select-invert' }))}
            >
              <span>Invert Selection</span>
              <span className="shortcut">Ctrl+Shift+I</span>
            </button>
          </div>
        )}
      </div>

      <div className="menu-group">
        <button
          className={`menu-trigger ${openMenu === 'sprite' ? 'open' : ''}`}
          onClick={() => setOpenMenu(openMenu === 'sprite' ? null : 'sprite')}
        >
          Sprite
        </button>
        {openMenu === 'sprite' && (
          <div className="menu-dropdown">
            <button
              className="menu-item"
              onClick={() => runAndClose(() => store.setModal('resize-canvas'))}
            >
              <span>Canvas Size...</span>
            </button>
            <button
              className="menu-item"
              onClick={() => runAndClose(() => store.setModal('resize-sprite'))}
            >
              <span>Sprite Size (Nearest Scale)...</span>
            </button>
            <div className="menu-divider" />
            <button
              className="menu-item"
              disabled={!store.doc.selection}
              onClick={() => runAndClose(() => store.dispatch({ type: 'crop' }))}
            >
              <span>Crop to Selection</span>
            </button>
            <button
              className="menu-item"
              onClick={() => runAndClose(() => store.dispatch({ type: 'trim' }))}
            >
              <span>Trim Transparent Borders</span>
            </button>
            <div className="menu-divider" />
            <button
              className="menu-item"
              onClick={() =>
                runAndClose(() =>
                  store.dispatch({ type: 'flip', direction: 'horizontal', scope: 'cel' }),
                )
              }
            >
              <span>Flip Cel Horizontal</span>
            </button>
            <button
              className="menu-item"
              onClick={() =>
                runAndClose(() =>
                  store.dispatch({ type: 'flip', direction: 'vertical', scope: 'cel' }),
                )
              }
            >
              <span>Flip Cel Vertical</span>
            </button>
            <button
              className="menu-item"
              onClick={() =>
                runAndClose(() =>
                  store.dispatch({ type: 'flip', direction: 'horizontal', scope: 'document' }),
                )
              }
            >
              <span>Flip Entire Sprite Horizontal</span>
            </button>
            <div className="menu-divider" />
            <button
              className="menu-item"
              onClick={() => runAndClose(() => store.dispatch({ type: 'rotate', angle: 90 }))}
            >
              <span>Rotate 90° CW</span>
            </button>
            <button
              className="menu-item"
              onClick={() => runAndClose(() => store.dispatch({ type: 'rotate', angle: 270 }))}
            >
              <span>Rotate 90° CCW</span>
            </button>
            <button
              className="menu-item"
              onClick={() => runAndClose(() => store.dispatch({ type: 'rotate', angle: 180 }))}
            >
              <span>Rotate 180°</span>
            </button>
          </div>
        )}
      </div>

      <div className="menu-group">
        <button
          className={`menu-trigger ${openMenu === 'adjust' ? 'open' : ''}`}
          onClick={() => setOpenMenu(openMenu === 'adjust' ? null : 'adjust')}
        >
          Adjust
        </button>
        {openMenu === 'adjust' && (
          <div className="menu-dropdown">
            <button
              className="menu-item"
              onClick={() => runAndClose(() => store.setModal('adjust-color'))}
            >
              <span>Color Adjustments / Outline...</span>
            </button>
            <div className="menu-divider" />
            <button
              className="menu-item"
              onClick={() =>
                runAndClose(() => store.dispatch({ type: 'auto-outline', mode: '4-way' }))
              }
            >
              <span>Quick 4-Way Outline (FG Color)</span>
            </button>
            <button
              className="menu-item"
              onClick={() => runAndClose(() => store.dispatch({ type: 'color-invert' }))}
            >
              <span>Invert Colors</span>
            </button>
            <button
              className="menu-item"
              onClick={() => runAndClose(() => store.dispatch({ type: 'color-grayscale' }))}
            >
              <span>Grayscale</span>
            </button>
          </div>
        )}
      </div>

      <div className="menu-group">
        <button
          className={`menu-trigger ${openMenu === 'view' ? 'open' : ''}`}
          onClick={() => setOpenMenu(openMenu === 'view' ? null : 'view')}
        >
          View
        </button>
        {openMenu === 'view' && (
          <div className="menu-dropdown">
            <button
              className="menu-item"
              onClick={() => runAndClose(() => store.setShowGrid((g) => !g))}
            >
              <span>{store.showGrid ? '✓ Pixel Grid' : '  Pixel Grid'}</span>
            </button>
            <button
              className="menu-item"
              onClick={() => runAndClose(() => store.setOnionSkin((o) => !o))}
            >
              <span>{store.onionSkin ? '✓ Onion Skinning' : '  Onion Skinning'}</span>
              <span className="shortcut">O</span>
            </button>
            <div className="menu-divider" />
            <button
              className="menu-item"
              onClick={() =>
                runAndClose(() => {
                  store.setPan({ x: 0, y: 0 });
                  store.setZoom(
                    Math.max(
                      2,
                      Math.min(24, Math.floor(420 / Math.max(store.doc.width, store.doc.height))),
                    ),
                  );
                })
              }
            >
              <span>Fit & Center Canvas</span>
              <span className="shortcut">0</span>
            </button>
          </div>
        )}
      </div>

      <div className="doc-title-pill" title={store.workspacePath ?? store.doc.name}>
        {store.workspacePath ?? `${store.doc.name}.paf.json`} ({store.doc.width}×{store.doc.height})
      </div>

      {store.liveStatus && (
        <button
          className={store.liveStatus.connected ? 'active' : ''}
          style={
            store.liveStatus.connected
              ? {
                  background: 'rgba(99, 199, 77, 0.16)',
                  borderColor: 'rgba(99, 199, 77, 0.6)',
                  color: '#8ee878',
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                }
              : undefined
          }
          title={`Live Agent API active at ${store.liveStatus.url} — Agents can connect from any workspace via \`paf live info\` or \`@live\``}
          onClick={() => {
            store.showToast(`Live API: ${store.liveStatus?.url} (CLI target: @live)`);
          }}
        >
          ● LIVE :{store.liveStatus.port}
        </button>
      )}

      {store.workspacePath && (
        <button
          className={store.autoSync ? 'active' : ''}
          title="Auto-reload file when modified externally by CLI / Agent"
          onClick={() => store.setAutoSync((s) => !s)}
        >
          <RefreshCw size={12} />
          {store.autoSync ? 'Live Sync ON' : 'Live Sync'}
        </button>
      )}

      <div className="menubar-spacer" />

      <button
        disabled={!store.manager.canUndo()}
        onClick={store.undo}
        title="Undo (Ctrl+Z)"
      >
        <Undo2 size={13} />
      </button>
      <button
        disabled={!store.manager.canRedo()}
        onClick={store.redo}
        title="Redo (Ctrl+Y)"
      >
        <Redo2 size={13} />
      </button>
      <button onClick={() => store.setModal('workspace')} title="Open / Save Workspace Files">
        <FolderOpen size={13} />
        Workspace
      </button>
      <button
        onClick={() => {
          if (store.workspacePath) {
            void store.saveToWorkspace().catch((e) => store.showToast(String(e)));
          } else {
            store.downloadProjectFile();
          }
        }}
        title="Save Project (Ctrl+S)"
      >
        <Save size={13} />
        Save
      </button>
      <button className="primary" onClick={() => store.setModal('export')} title="Export PNG / Sheet / GIF">
        <Download size={13} />
        Export
      </button>
    </div>
  );
};
