import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  createDocument,
  exportAnimatedGif,
  exportFramePng,
  exportSpritesheet,
  PALETTE_PRESETS,
  type Anchor,
  type OutlineMode,
  type SpritesheetLayout,
} from '../../core/index.js';
import type { EditorStore } from '../state/useEditorStore.js';

interface Props {
  store: EditorStore;
}

const ANCHORS: Array<{ id: Anchor; arrow: string }> = [
  { id: 'top-left', arrow: '↖' },
  { id: 'top', arrow: '↑' },
  { id: 'top-right', arrow: '↗' },
  { id: 'left', arrow: '←' },
  { id: 'center', arrow: '●' },
  { id: 'right', arrow: '→' },
  { id: 'bottom-left', arrow: '↙' },
  { id: 'bottom', arrow: '↓' },
  { id: 'bottom-right', arrow: '↘' },
];

function triggerDownload(bytes: Uint8Array | string, filename: string, mime: string) {
  let blob: Blob;
  if (typeof bytes === 'string') {
    blob = new Blob([bytes], { type: mime });
  } else {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    blob = new Blob([copy], { type: mime });
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const Modals: React.FC<Props> = ({ store }) => {
  const { modal, setModal, doc, dispatch } = store;

  // New Sprite state
  const [newName, setNewName] = useState('sprite');
  const [newW, setNewW] = useState(32);
  const [newH, setNewH] = useState(32);
  const [newPalette, setNewPalette] = useState('endesga32');

  // Resize Canvas state
  const [rcW, setRcW] = useState(doc.width);
  const [rcH, setRcH] = useState(doc.height);
  const [rcAnchor, setRcAnchor] = useState<Anchor>('center');
  const [rcFill, setRcFill] = useState('');

  // Resize Sprite state
  const [rsW, setRsW] = useState(doc.width);
  const [rsH, setRsH] = useState(doc.height);
  const [lockRatio, setLockRatio] = useState(true);

  // Color Adjust state
  const [adjTab, setAdjTab] = useState<'hsl' | 'bc' | 'replace' | 'outline'>('hsl');
  const [adjScope, setAdjScope] = useState<'cel' | 'layer' | 'all'>('cel');
  const [hue, setHue] = useState(0);
  const [sat, setSat] = useState(0);
  const [light, setLight] = useState(0);
  const [brightness, setBrightness] = useState(0);
  const [contrast, setContrast] = useState(0);
  const [repFrom, setRepFrom] = useState(doc.fgColor);
  const [repTo, setRepTo] = useState(doc.bgColor);
  const [repTol, setRepTol] = useState(0);
  const [outColor, setOutColor] = useState('#181425');
  const [outMode, setOutMode] = useState<OutlineMode>('4-way');

  // Export state
  const [expTab, setExpTab] = useState<'png' | 'sheet' | 'gif'>('png');
  const [expScale, setExpScale] = useState(4);
  const [expGrid, setExpGrid] = useState(false);
  const [expBg, setExpBg] = useState('');
  const [sheetLayout, setSheetLayout] = useState<SpritesheetLayout>('horizontal');
  const [sheetCols, setSheetCols] = useState(4);
  const [sheetPad, setSheetPad] = useState(0);
  const [sheetWithMeta, setSheetWithMeta] = useState(true);
  const [gifTag, setGifTag] = useState('');

  // Workspace state
  const [wsFiles, setWsFiles] = useState<string[]>([]);
  const [wsError, setWsError] = useState<string | null>(null);
  const [wsSavePath, setWsSavePath] = useState(store.workspacePath ?? `examples/${doc.name || 'sprite'}.paf.json`);

  useEffect(() => {
    if (modal === 'resize-canvas') {
      setRcW(doc.width);
      setRcH(doc.height);
    } else if (modal === 'resize-sprite') {
      setRsW(doc.width);
      setRsH(doc.height);
    } else if (modal === 'adjust-color') {
      setRepFrom(doc.fgColor);
      setRepTo(doc.bgColor);
      setHue(0);
      setSat(0);
      setLight(0);
      setBrightness(0);
      setContrast(0);
    } else if (modal === 'workspace') {
      setWsSavePath(store.workspacePath ?? `examples/${doc.name || 'sprite'}.paf.json`);
      setWsError(null);
      fetch('/api/workspace/files')
        .then((r) => r.json())
        .then((j: { ok: boolean; files?: string[]; error?: string }) => {
          if (j.ok && j.files) setWsFiles(j.files);
          else setWsError(j.error ?? 'Workspace bridge unavailable');
        })
        .catch(() => setWsError('Workspace bridge is only active when running via `npm run dev`'));
    }
  }, [modal, doc.width, doc.height, doc.fgColor, doc.bgColor, doc.name, store.workspacePath]);

  if (!modal) return null;

  const close = () => setModal(null);

  return (
    <div className="modal-backdrop" onMouseDown={close}>
      <div className="modal-card" onMouseDown={(e) => e.stopPropagation()}>
        {modal === 'new' && (
          <>
            <div className="modal-header">
              <span>New Pixel Art Sprite</span>
              <button onClick={close}>
                <X size={13} />
              </button>
            </div>
            <div className="modal-body">
              <div className="form-row">
                <label>Name</label>
                <input type="text" value={newName} onChange={(e) => setNewName(e.target.value)} />
              </div>
              <div className="form-row">
                <label>Presets</label>
                <div style={{ display: 'flex', gap: 4, flex: 1 }}>
                  {[16, 32, 48, 64, 128].map((sz) => (
                    <button
                      key={sz}
                      onClick={() => {
                        setNewW(sz);
                        setNewH(sz);
                      }}
                    >
                      {sz}×{sz}
                    </button>
                  ))}
                </div>
              </div>
              <div className="form-row">
                <label>Width (px)</label>
                <input type="number" min={1} max={1024} value={newW} onChange={(e) => setNewW(Number(e.target.value))} />
              </div>
              <div className="form-row">
                <label>Height (px)</label>
                <input type="number" min={1} max={1024} value={newH} onChange={(e) => setNewH(Number(e.target.value))} />
              </div>
              <div className="form-row">
                <label>Palette</label>
                <select value={newPalette} onChange={(e) => setNewPalette(e.target.value)}>
                  {Object.keys(PALETTE_PRESETS).map((p) => (
                    <option key={p} value={p}>
                      {p} ({PALETTE_PRESETS[p].length} colors)
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={close}>Cancel</button>
              <button
                className="primary"
                onClick={() => {
                  const created = createDocument({
                    name: newName.trim() || 'sprite',
                    width: newW,
                    height: newH,
                    palette: newPalette,
                  });
                  store.loadNewDocument(created, null);
                  close();
                }}
              >
                Create Sprite
              </button>
            </div>
          </>
        )}

        {modal === 'resize-canvas' && (
          <>
            <div className="modal-header">
              <span>Canvas Size (No Pixel Scaling)</span>
              <button onClick={close}>
                <X size={13} />
              </button>
            </div>
            <div className="modal-body">
              <div className="form-row">
                <label>Width (px)</label>
                <input type="number" min={1} max={2048} value={rcW} onChange={(e) => setRcW(Number(e.target.value))} />
              </div>
              <div className="form-row">
                <label>Height (px)</label>
                <input type="number" min={1} max={2048} value={rcH} onChange={(e) => setRcH(Number(e.target.value))} />
              </div>
              <div className="form-row">
                <label>Anchor</label>
                <div className="anchor-grid">
                  {ANCHORS.map((a) => (
                    <button
                      key={a.id}
                      className={`anchor-cell ${rcAnchor === a.id ? 'active' : ''}`}
                      title={a.id}
                      onClick={() => setRcAnchor(a.id)}
                    >
                      {a.arrow}
                    </button>
                  ))}
                </div>
              </div>
              <div className="form-row">
                <label>Fill (optional)</label>
                <input
                  type="text"
                  placeholder="transparent (or #rrggbb)"
                  value={rcFill}
                  onChange={(e) => setRcFill(e.target.value)}
                />
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={close}>Cancel</button>
              <button
                className="primary"
                onClick={() => {
                  dispatch({
                    type: 'resize-canvas',
                    width: rcW,
                    height: rcH,
                    anchor: rcAnchor,
                    fill: rcFill.trim() || undefined,
                  });
                  close();
                }}
              >
                Apply Canvas Size
              </button>
            </div>
          </>
        )}

        {modal === 'resize-sprite' && (
          <>
            <div className="modal-header">
              <span>Sprite Size (Nearest-Neighbor Scale)</span>
              <button onClick={close}>
                <X size={13} />
              </button>
            </div>
            <div className="modal-body">
              <div className="form-row">
                <label>Quick Scale</label>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button
                    onClick={() => {
                      setRsW(Math.max(1, Math.round(doc.width / 2)));
                      setRsH(Math.max(1, Math.round(doc.height / 2)));
                    }}
                  >
                    50%
                  </button>
                  <button
                    onClick={() => {
                      setRsW(doc.width * 2);
                      setRsH(doc.height * 2);
                    }}
                  >
                    200%
                  </button>
                  <button
                    onClick={() => {
                      setRsW(doc.width * 4);
                      setRsH(doc.height * 4);
                    }}
                  >
                    400%
                  </button>
                </div>
              </div>
              <div className="form-row">
                <label>Width (px)</label>
                <input
                  type="number"
                  min={1}
                  max={2048}
                  value={rsW}
                  onChange={(e) => {
                    const w = Number(e.target.value) || 1;
                    setRsW(w);
                    if (lockRatio) setRsH(Math.max(1, Math.round((w * doc.height) / doc.width)));
                  }}
                />
              </div>
              <div className="form-row">
                <label>Height (px)</label>
                <input
                  type="number"
                  min={1}
                  max={2048}
                  value={rsH}
                  onChange={(e) => {
                    const h = Number(e.target.value) || 1;
                    setRsH(h);
                    if (lockRatio) setRsW(Math.max(1, Math.round((h * doc.width) / doc.height)));
                  }}
                />
              </div>
              <div className="form-row">
                <label>Aspect Ratio</label>
                <button className={lockRatio ? 'active' : ''} onClick={() => setLockRatio((v) => !v)}>
                  {lockRatio ? 'Locked' : 'Unlocked'}
                </button>
              </div>
            </div>
            <div className="modal-footer">
              <button onClick={close}>Cancel</button>
              <button
                className="primary"
                onClick={() => {
                  dispatch({ type: 'resize-sprite', width: rsW, height: rsH });
                  close();
                }}
              >
                Scale Sprite
              </button>
            </div>
          </>
        )}

        {modal === 'adjust-color' && (
          <>
            <div className="modal-header">
              <span>Color Adjustments & Effects</span>
              <button onClick={close}>
                <X size={13} />
              </button>
            </div>
            <div className="modal-body">
              <div className="tab-row">
                <button className={adjTab === 'hsl' ? 'active' : ''} onClick={() => setAdjTab('hsl')}>
                  Hue / Sat / Light
                </button>
                <button className={adjTab === 'bc' ? 'active' : ''} onClick={() => setAdjTab('bc')}>
                  Bright / Contrast
                </button>
                <button className={adjTab === 'replace' ? 'active' : ''} onClick={() => setAdjTab('replace')}>
                  Replace Color
                </button>
                <button className={adjTab === 'outline' ? 'active' : ''} onClick={() => setAdjTab('outline')}>
                  Auto-Outline
                </button>
              </div>

              <div className="form-row">
                <label>Apply Scope</label>
                <select
                  value={adjScope}
                  onChange={(e) => setAdjScope(e.target.value as 'cel' | 'layer' | 'all')}
                >
                  <option value="cel">Active Cel (respects selection)</option>
                  <option value="layer">All Frames on Active Layer</option>
                  <option value="all">Entire Document (unlocked layers)</option>
                </select>
              </div>

              {adjTab === 'hsl' && (
                <>
                  <div className="form-row">
                    <label>Hue ({hue}°)</label>
                    <input type="range" min={-180} max={180} value={hue} onChange={(e) => setHue(Number(e.target.value))} />
                  </div>
                  <div className="form-row">
                    <label>Saturation ({sat})</label>
                    <input type="range" min={-100} max={100} value={sat} onChange={(e) => setSat(Number(e.target.value))} />
                  </div>
                  <div className="form-row">
                    <label>Lightness ({light})</label>
                    <input type="range" min={-100} max={100} value={light} onChange={(e) => setLight(Number(e.target.value))} />
                  </div>
                </>
              )}

              {adjTab === 'bc' && (
                <>
                  <div className="form-row">
                    <label>Brightness ({brightness})</label>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      value={brightness}
                      onChange={(e) => setBrightness(Number(e.target.value))}
                    />
                  </div>
                  <div className="form-row">
                    <label>Contrast ({contrast})</label>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      value={contrast}
                      onChange={(e) => setContrast(Number(e.target.value))}
                    />
                  </div>
                </>
              )}

              {adjTab === 'replace' && (
                <>
                  <div className="form-row">
                    <label>From Color</label>
                    <input type="text" value={repFrom} onChange={(e) => setRepFrom(e.target.value)} />
                  </div>
                  <div className="form-row">
                    <label>To Color</label>
                    <input type="text" value={repTo} onChange={(e) => setRepTo(e.target.value)} />
                  </div>
                  <div className="form-row">
                    <label>Tolerance ({repTol})</label>
                    <input type="range" min={0} max={255} value={repTol} onChange={(e) => setRepTol(Number(e.target.value))} />
                  </div>
                </>
              )}

              {adjTab === 'outline' && (
                <>
                  <div className="form-row">
                    <label>Outline Color</label>
                    <input type="text" value={outColor} onChange={(e) => setOutColor(e.target.value)} />
                  </div>
                  <div className="form-row">
                    <label>Mode</label>
                    <select value={outMode} onChange={(e) => setOutMode(e.target.value as OutlineMode)}>
                      <option value="4-way">4-Way (Classic Pixel Outline)</option>
                      <option value="8-way">8-Way (Thick Diagonal Outline)</option>
                      <option value="inside">Inside Edge</option>
                    </select>
                  </div>
                </>
              )}
            </div>
            <div className="modal-footer">
              <button onClick={close}>Cancel</button>
              <button
                className="primary"
                onClick={() => {
                  if (adjTab === 'hsl') {
                    dispatch({ type: 'adjust-hsl', hue, saturation: sat, lightness: light, scope: adjScope });
                  } else if (adjTab === 'bc') {
                    dispatch({ type: 'adjust-bc', brightness, contrast, scope: adjScope });
                  } else if (adjTab === 'replace') {
                    dispatch({ type: 'color-replace', from: repFrom, to: repTo, tolerance: repTol, scope: adjScope });
                  } else {
                    dispatch({ type: 'auto-outline', color: outColor, mode: outMode, scope: adjScope });
                  }
                  close();
                }}
              >
                Apply Effect
              </button>
            </div>
          </>
        )}

        {modal === 'export' && (
          <>
            <div className="modal-header">
              <span>Export Sprite</span>
              <button onClick={close}>
                <X size={13} />
              </button>
            </div>
            <div className="modal-body">
              <div className="tab-row">
                <button className={expTab === 'png' ? 'active' : ''} onClick={() => setExpTab('png')}>
                  PNG Image
                </button>
                <button className={expTab === 'sheet' ? 'active' : ''} onClick={() => setExpTab('sheet')}>
                  Spritesheet
                </button>
                <button className={expTab === 'gif' ? 'active' : ''} onClick={() => setExpTab('gif')}>
                  Animated GIF
                </button>
              </div>

              <div className="form-row">
                <label>Scale Factor</label>
                <select value={expScale} onChange={(e) => setExpScale(Number(e.target.value))}>
                  {[1, 2, 4, 6, 8, 12, 16].map((s) => (
                    <option key={s} value={s}>
                      {s}× ({doc.width * s}×{doc.height * s} px)
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-row">
                <label>Background</label>
                <input
                  type="text"
                  placeholder="transparent (or #rrggbb)"
                  value={expBg}
                  onChange={(e) => setExpBg(e.target.value)}
                />
              </div>

              {expTab === 'png' && (
                <div className="form-row">
                  <label>Pixel Grid</label>
                  <button
                    className={expGrid ? 'active' : ''}
                    disabled={expScale < 4}
                    onClick={() => setExpGrid((g) => !g)}
                  >
                    {expGrid ? 'Overlay Grid ON' : 'No Grid'} (scale ≥ 4×)
                  </button>
                </div>
              )}

              {expTab === 'sheet' && (
                <>
                  <div className="form-row">
                    <label>Layout</label>
                    <select
                      value={sheetLayout}
                      onChange={(e) => setSheetLayout(e.target.value as SpritesheetLayout)}
                    >
                      <option value="horizontal">Horizontal Strip</option>
                      <option value="vertical">Vertical Strip</option>
                      <option value="grid">Grid</option>
                    </select>
                  </div>
                  {sheetLayout === 'grid' && (
                    <div className="form-row">
                      <label>Columns</label>
                      <input
                        type="number"
                        min={1}
                        max={64}
                        value={sheetCols}
                        onChange={(e) => setSheetCols(Number(e.target.value))}
                      />
                    </div>
                  )}
                  <div className="form-row">
                    <label>Padding (px)</label>
                    <input
                      type="number"
                      min={0}
                      max={64}
                      value={sheetPad}
                      onChange={(e) => setSheetPad(Number(e.target.value))}
                    />
                  </div>
                  <div className="form-row">
                    <label>JSON Metadata</label>
                    <button
                      className={sheetWithMeta ? 'active' : ''}
                      onClick={() => setSheetWithMeta((v) => !v)}
                    >
                      {sheetWithMeta ? 'Also Download .json' : 'PNG Only'}
                    </button>
                  </div>
                </>
              )}

              {expTab === 'gif' && doc.tags.length > 0 && (
                <div className="form-row">
                  <label>Animation Tag</label>
                  <select value={gifTag} onChange={(e) => setGifTag(e.target.value)}>
                    <option value="">All Frames ({doc.frames.length})</option>
                    {doc.tags.map((t) => (
                      <option key={t.id} value={t.name}>
                        {t.name} ({t.from}..{t.to}, {t.direction})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button onClick={close}>Cancel</button>
              <button
                className="primary"
                onClick={() => {
                  const base = doc.name || 'sprite';
                  const bg = expBg.trim() || undefined;
                  if (expTab === 'png') {
                    const bytes = exportFramePng(doc, doc.activeFrameIndex, {
                      scale: expScale,
                      grid: expGrid,
                      background: bg,
                    });
                    triggerDownload(bytes, `${base}_f${doc.activeFrameIndex}.png`, 'image/png');
                    store.showToast(`Exported PNG (${doc.width * expScale}x${doc.height * expScale})`);
                  } else if (expTab === 'sheet') {
                    const sheet = exportSpritesheet(doc, {
                      layout: sheetLayout,
                      columns: sheetCols,
                      padding: sheetPad,
                      scale: expScale,
                      background: bg,
                    });
                    triggerDownload(sheet.png, `${base}_sheet.png`, 'image/png');
                    if (sheetWithMeta) {
                      triggerDownload(
                        JSON.stringify(sheet.metadata, null, 2),
                        `${base}_sheet.json`,
                        'application/json',
                      );
                    }
                    store.showToast(`Exported Spritesheet (${sheet.width}x${sheet.height})`);
                  } else {
                    const gif = exportAnimatedGif(doc, {
                      scale: expScale,
                      background: bg,
                      tag: gifTag || undefined,
                    });
                    triggerDownload(gif, `${base}.gif`, 'image/gif');
                    store.showToast(`Exported Animated GIF (${doc.frames.length} frames)`);
                  }
                  close();
                }}
              >
                Export & Download
              </button>
            </div>
          </>
        )}

        {modal === 'workspace' && (
          <>
            <div className="modal-header">
              <span>Workspace Files (GUI ↔ CLI Agent Sync)</span>
              <button onClick={close}>
                <X size={13} />
              </button>
            </div>
            <div className="modal-body">
              {wsError ? (
                <div style={{ color: '#f6757a' }}>{wsError}</div>
              ) : (
                <>
                  <div style={{ color: 'var(--text-secondary)', fontSize: 11 }}>
                    Open or save `.paf.json` files directly in the project workspace so you and `paf` CLI agents edit the exact same file.
                  </div>

                  <div className="form-row">
                    <label>Save As Path</label>
                    <input
                      type="text"
                      value={wsSavePath}
                      onChange={(e) => setWsSavePath(e.target.value)}
                    />
                    <button
                      className="primary"
                      onClick={() => {
                        void store
                          .saveToWorkspace(wsSavePath.trim())
                          .then(() => close())
                          .catch((err) => store.showToast(String(err)));
                      }}
                    >
                      Save
                    </button>
                  </div>

                  <div style={{ fontWeight: 600, marginTop: 4 }}>Existing .paf.json Files</div>
                  {wsFiles.length === 0 ? (
                    <div style={{ color: 'var(--text-muted)' }}>No .paf.json files found in workspace yet.</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {wsFiles.map((f) => (
                        <button
                          key={f}
                          style={{ justifyContent: 'space-between', fontFamily: 'var(--font-mono)' }}
                          onClick={() => {
                            void store
                              .openWorkspaceFile(f)
                              .then(() => close())
                              .catch((err) => store.showToast(String(err)));
                          }}
                        >
                          <span>{f}</span>
                          <span style={{ color: 'var(--accent)' }}>Open</span>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
            <div className="modal-footer">
              <button onClick={close}>Close</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
