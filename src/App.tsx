import { useCallback, useRef, useState } from 'react';
import { DragDropContext, Droppable, Draggable, type DropResult } from '@hello-pangea/dnd';
import type { PageModel, SourceFile, ToolId } from './types';
import { openPdfJs, renderThumb, renderPageToCanvas, type PdfDoc } from './lib/pdfRender';
import { compressByRaster, downloadBlob } from './lib/pdfEngine';
import {
  engineRegister, engineAssemble, engineSplit, engineExtractAll, engineClear,
} from './lib/engine';
import { useToast } from './ui/Toast';
import { Dropzone } from './ui/Dropzone';
import { PageCard } from './ui/PageCard';
import { ToolPanel } from './ui/ToolPanel';
import { CropModal } from './ui/CropModal';
import { PasswordModal } from './ui/PasswordModal';
import { BusyOverlay } from './ui/Feedback';
import { IconPlus } from './ui/icons';
import { THUMBNAIL_PAGE_LIMIT, REORDER_PAGE_LIMIT, GRID_RENDER_LIMIT } from './lib/config';

export default function App() {
  const toast = useToast();
  // Tracks ingested file ids/names. Raw bytes live in the worker, not here.
  const [, setSources] = useState<Map<string, SourceFile>>(new Map());
  const [pages, setPages] = useState<PageModel[]>([]);
  const [tool, setTool] = useState<ToolId>('organize');
  const [busy, setBusy] = useState<{ label: string; progress?: number } | null>(null);
  const [cropTarget, setCropTarget] = useState<PageModel | null>(null);
  const [baseName, setBaseName] = useState('document');

  // Password flow: queue of files awaiting a password.
  const [pwQueue, setPwQueue] = useState<File[]>([]);
  const [pwError, setPwError] = useState(false);

  // PDF.js doc cache for rendering (separate from pdf-lib engine cache).
  const jsDocs = useRef<Map<string, PdfDoc>>(new Map());

  const reset = useCallback(() => {
    setSources(new Map());
    setPages([]);
    setTool('organize');
    jsDocs.current.clear();
    engineClear();
  }, []);

  /** Ingest one File, optionally with a password. Returns false if locked. */
  const ingest = useCallback(async (file: File, password?: string): Promise<boolean> => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    // PDF.js may transfer (detach) the buffer it's handed, so make the worker's
    // copy first. This is the only full copy — afterwards the bytes live solely
    // in the worker, not on the main thread.
    const workerBytes = bytes.slice();
    let doc: PdfDoc;
    try {
      doc = await openPdfJs(bytes, password);
    } catch (err) {
      if ((err as Error).name === 'PasswordException') return false;
      toast.push('error', `Could not read "${file.name}". The file may be corrupted.`);
      return true; // handled (give up on this file)
    }

    const fileId = crypto.randomUUID();
    jsDocs.current.set(fileId, doc);
    engineRegister(fileId, workerBytes); // transfers workerBytes into the worker
    setSources((prev) => new Map(prev).set(fileId, { id: fileId, name: file.name }));
    setBaseName((prev) => (pages.length === 0 ? file.name.replace(/\.pdf$/i, '') : prev));

    // Seed page models. Reading each page's size (getPage + getViewport) for a
    // huge document is a long pass, so we do it in chunks and yield to the event
    // loop between chunks — this keeps the tab responsive and lets the progress
    // bar update instead of freezing.
    const newPages: PageModel[] = [];
    const total = doc.numPages;
    const CHUNK = 100;
    for (let i = 1; i <= total; i += 1) {
      const page = await doc.getPage(i);
      const vp = page.getViewport({ scale: 1 });
      newPages.push({
        id: crypto.randomUUID(), srcIndex: i - 1, fileId,
        rotation: 0, deleted: false,
        width: vp.width, height: vp.height,
      });
      if (i % CHUNK === 0 && i < total) {
        if (total > THUMBNAIL_PAGE_LIMIT) setBusy({ label: 'Reading pages…', progress: (i / total) * 100 });
        // Yield so the browser can paint and stay interactive.
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    setPages((prev) => [...prev, ...newPages]);

    // When the document is large, thumbnails are skipped — rendering hundreds of
    // page previews is slow and memory-heavy. Cards show a placeholder instead.
    const totalAfter = pages.length + newPages.length;
    if (totalAfter > THUMBNAIL_PAGE_LIMIT) return true;

    // Render thumbnails off the critical path.
    (async () => {
      for (const pm of newPages) {
        try {
          const thumb = await renderThumb(doc, pm.srcIndex + 1, 240);
          setPages((prev) => prev.map((p) => (p.id === pm.id ? { ...p, thumb } : p)));
        } catch { /* ignore single-page render failures */ }
      }
    })();

    return true;
  }, [pages.length, toast]);

  const onFiles = useCallback(async (files: File[]) => {
    setBusy({ label: 'Reading PDFs…' });
    const locked: File[] = [];
    for (const f of files) {
      const ok = await ingest(f);
      if (!ok) locked.push(f);
    }
    setBusy(null);
    if (locked.length) { setPwQueue(locked); setPwError(false); }
    else toast.push('success', `Loaded ${files.length} file${files.length > 1 ? 's' : ''}.`);
  }, [ingest, toast]);

  // Resolve the password queue one file at a time.
  const submitPassword = useCallback(async (pw: string) => {
    const [file, ...rest] = pwQueue;
    setBusy({ label: 'Unlocking…' });
    const ok = await ingest(file, pw);
    setBusy(null);
    if (!ok) { setPwError(true); return; }
    setPwError(false);
    if (rest.length) setPwQueue(rest);
    else { setPwQueue([]); toast.push('success', 'PDF unlocked.'); }
  }, [pwQueue, ingest, toast]);

  // ---- Page operations -------------------------------------------------
  const rotate = (id: string, dir: 1 | -1) =>
    setPages((prev) => prev.map((p) => p.id === id ? { ...p, rotation: ((p.rotation + dir * 90) % 360 + 360) % 360 } : p));
  const del = (id: string) =>
    setPages((prev) => prev.map((p) => p.id === id ? { ...p, deleted: true } : p));
  const applyCrop = (id: string, crop: PageModel['crop']) => {
    setPages((prev) => prev.map((p) => p.id === id ? { ...p, crop } : p));
    setCropTarget(null);
  };

  const onDragEnd = (r: DropResult) => {
    if (!r.destination) return;
    setPages((prev) => {
      const visible = prev.filter((p) => !p.deleted);
      const deleted = prev.filter((p) => p.deleted);
      const moved = visible.splice(r.source.index, 1)[0];
      visible.splice(r.destination!.index, 0, moved);
      return [...visible, ...deleted];
    });
  };

  const kept = pages.filter((p) => !p.deleted);
  const previewsOff = pages.length > THUMBNAIL_PAGE_LIMIT;
  const reorderOff = pages.length > REORDER_PAGE_LIMIT;
  const gridOff = pages.length > GRID_RENDER_LIMIT;

  // ---- Export flows ----------------------------------------------------
  const guard = (fn: () => Promise<void>) => async () => {
    if (kept.length === 0) { toast.push('error', 'No pages left to export.'); return; }
    try { await fn(); } catch (e) { toast.push('error', (e as Error).message || 'Something went wrong.'); setBusy(null); }
  };

  const onPct = (label: string) => (done: number, total: number) =>
    setBusy({ label, progress: total ? (done / total) * 100 : undefined });

  const exportOrganized = guard(async () => {
    setBusy({ label: 'Building PDF…', progress: 0 });
    const bytes = await engineAssemble(pages, onPct('Building PDF…'));
    downloadBlob(bytes, `${baseName}_processed.pdf`);
    setBusy(null);
    toast.push('success', 'Download ready.');
  });

  const doRangeSplit = (from: number, to: number) => guard(async () => {
    setBusy({ label: 'Extracting range…', progress: 0 });
    const bytes = await engineSplit(pages, from, to, onPct('Extracting range…'));
    downloadBlob(bytes, `${baseName}_p${from}-${to}.pdf`);
    setBusy(null);
    toast.push('success', `Pages ${from}–${to} extracted.`);
  })();

  const doExtractAll = guard(async () => {
    setBusy({ label: 'Bursting pages…', progress: 0 });
    const blob = await engineExtractAll(pages, baseName, onPct('Bursting pages…'));
    downloadBlob(blob, `${baseName}_pages.zip`);
    setBusy(null);
    toast.push('success', 'Zip ready.');
  });

  const doCompress = (quality: number, scale: number) => guard(async () => {
    setBusy({ label: 'Compressing…', progress: 0 });
    const renderFn = async (fileId: string, srcIndex: number, s: number) => {
      const doc = jsDocs.current.get(fileId)!;
      return renderPageToCanvas(doc, srcIndex + 1, s);
    };
    const bytes = await compressByRaster(pages, renderFn, { quality, scale },
      (d, t) => setBusy({ label: 'Compressing…', progress: (d / t) * 100 }));
    downloadBlob(bytes, `${baseName}_compressed.pdf`);
    setBusy(null);
    toast.push('success', 'Compressed PDF ready.');
  })();

  const hasDoc = pages.length > 0;

  // Higher-res preview for the crop modal on demand.
  const cropPreview = useCallback(async () => {
    if (!cropTarget) return '';
    const doc = jsDocs.current.get(cropTarget.fileId)!;
    return renderThumb(doc, cropTarget.srcIndex + 1, 520);
  }, [cropTarget]);

  return (
    <div className="grain min-h-screen">
      <Header hasDoc={hasDoc} onReset={reset} pageCount={kept.length} onAdd={onFiles} />

      <main className="mx-auto w-full max-w-7xl px-4 pb-20 pt-6 sm:px-6">
        {!hasDoc ? (
          <Hero onFiles={onFiles} />
        ) : (
          <div className="flex flex-col gap-6 lg:flex-row">
            <ToolPanel
              active={tool} setActive={setTool} pageCount={kept.length}
              onProcessOrganize={exportOrganized}
              onRangeSplit={doRangeSplit}
              onExtractAll={doExtractAll}
              onCompress={doCompress}
            />

            <section className="flex-1">
              <div className="mb-4 flex items-center justify-between">
                <p className="font-mono text-xs text-mist">{kept.length} page{kept.length !== 1 ? 's' : ''}{reorderOff ? '' : ' · drag to reorder'}</p>
              </div>

              {previewsOff && (
                <div className="mb-4 rounded-xl border border-amber/30 bg-amber/10 px-4 py-3 text-xs text-amber">
                  Page count is high (over {THUMBNAIL_PAGE_LIMIT}). Thumbnail previews are
                  turned off to keep things fast — all page tools still work normally.
                </div>
              )}

              {reorderOff && !gridOff && (
                <div className="mb-4 rounded-xl border border-amber/30 bg-amber/10 px-4 py-3 text-xs text-amber">
                  Page count is very high (over {REORDER_PAGE_LIMIT}). Drag-to-reorder is
                  disabled to keep the grid responsive — rotate, crop, delete and split
                  still work.
                </div>
              )}

              {gridOff ? (
                <div className="rounded-2xl border border-edge bg-panel/40 px-6 py-12 text-center">
                  <p className="font-display text-lg font-semibold text-paper">
                    Document too large to preview
                  </p>
                  <p className="mx-auto mt-2 max-w-md text-sm text-mist">
                    This document has {kept.length.toLocaleString()} pages (over the{' '}
                    {GRID_RENDER_LIMIT.toLocaleString()}-page preview limit). Rendering a
                    card per page would freeze the tab, so the visual grid is hidden.
                    Use the panel on the left to <strong>split</strong> a page range,{' '}
                    <strong>compress</strong>, or <strong>export</strong> — these all work
                    on the full document.
                  </p>
                </div>
              ) : reorderOff ? (
                // Plain grid, no drag-and-drop wrapper (much cheaper to mount).
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
                  {kept.map((p, i) => (
                    <div key={p.id} className="animate-fade-up">
                      <PageCard
                        page={p} index={i + 1}
                        previewsOff={previewsOff}
                        reorderOff
                        onRotate={(d) => rotate(p.id, d)}
                        onDelete={() => del(p.id)}
                        onCrop={() => setCropTarget(p)}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <DragDropContext onDragEnd={onDragEnd}>
                  <Droppable droppableId="grid" direction="horizontal">
                    {(provided) => (
                      <div ref={provided.innerRef} {...provided.droppableProps}
                        className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5">
                        {kept.map((p, i) => (
                          <Draggable key={p.id} draggableId={p.id} index={i}>
                            {(dp) => (
                              <div ref={dp.innerRef} {...dp.draggableProps} className="animate-fade-up">
                                <PageCard
                                  page={p} index={i + 1}
                                  previewsOff={previewsOff}
                                  dragHandleProps={dp.dragHandleProps ?? undefined}
                                  onRotate={(d) => rotate(p.id, d)}
                                  onDelete={() => del(p.id)}
                                  onCrop={() => setCropTarget(p)}
                                />
                              </div>
                            )}
                          </Draggable>
                        ))}
                        {provided.placeholder}
                      </div>
                    )}
                  </Droppable>
                </DragDropContext>
              )}
            </section>
          </div>
        )}
      </main>

      {busy && <BusyOverlay label={busy.label} progress={busy.progress} />}
      {cropTarget && (
        <CropModal
          page={cropTarget}
          renderPreview={cropPreview}
          onApply={(crop) => applyCrop(cropTarget.id, crop)}
          onClose={() => setCropTarget(null)}
        />
      )}
      {pwQueue.length > 0 && (
        <PasswordModal
          fileName={pwQueue[0].name}
          error={pwError}
          onSubmit={submitPassword}
          onCancel={() => { setPwQueue([]); setPwError(false); }}
        />
      )}
    </div>
  );
}

function Header({ hasDoc, onReset, pageCount, onAdd }: { hasDoc: boolean; onReset: () => void; pageCount: number; onAdd: (f: File[]) => void }) {
  return (
    <header className="sticky top-0 z-30 border-b border-edge/70 bg-ink/80 backdrop-blur">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-coral font-display text-lg font-bold text-ink">P</span>
          <div className="leading-tight">
            <span className="font-display text-sm font-semibold text-paper">PDFcraft</span>
            <span className="block font-mono text-[10px] text-mist">client-side pdf studio</span>
          </div>
        </div>
        {hasDoc && (
          <div className="flex items-center gap-3">
            <span className="hidden font-mono text-xs text-mist sm:inline">{pageCount} pages</span>
            <Dropzone onFiles={onAdd} compact />
            <button onClick={onReset}
              className="flex items-center gap-1.5 rounded-lg border border-edge px-3 py-1.5 text-xs font-medium text-mist transition hover:border-coral hover:text-paper">
              <IconPlus width={14} height={14} /> New document
            </button>
          </div>
        )}
      </div>
    </header>
  );
}

function Hero({ onFiles }: { onFiles: (f: File[]) => void }) {
  return (
    <div className="mx-auto max-w-3xl pt-10 sm:pt-16">
      <div className="mb-8 text-center">
        <p className="mb-3 inline-block rounded-full border border-edge bg-panel/50 px-3 py-1 font-mono text-[11px] text-mist">
          nothing uploaded · runs entirely in your browser
        </p>
        <h1 className="font-display text-4xl font-bold leading-tight text-paper sm:text-5xl">
          Organize, split, crop and<br /><span className="text-coral">compress</span> PDFs locally.
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-mist">
          Drop a file to open the visual workspace. Reorder pages by dragging, rotate or
          delete with a click, then export — your documents never leave this device.
        </p>
      </div>
      <Dropzone onFiles={onFiles} />
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[['Reorder', 'drag & drop'], ['Rotate', '90° steps'], ['Split', 'range or burst'], ['Compress', 'rasterize']].map(([t, s]) => (
          <div key={t} className="rounded-xl border border-edge bg-panel/40 p-3">
            <p className="font-display text-sm font-medium text-paper">{t}</p>
            <p className="font-mono text-[11px] text-mist">{s}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
