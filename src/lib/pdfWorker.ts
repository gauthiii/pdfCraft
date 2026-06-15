// Web Worker hosting the PDF write engine — powered by MuPDF (WebAssembly).
//
// Why MuPDF and not pdf-lib: pdf-lib's PDFDocument.load() parses the WHOLE
// document into a JavaScript object graph, and copyPages() deep-clones it again.
// For a 400 MB / 3000-page file that is multi-GB of JS heap — it OOMs the worker
// even to extract a handful of pages. MuPDF keeps the document in the compact
// WASM/C heap and grafts pages by reference; the JS side holds only thin
// handles. Peak memory tracks source-size + grafted-subset, not a multiplied
// graph, so huge files fit under the wasm32 ~4 GB ceiling.
//
// WASM memory is NOT garbage-collected: every Userdata handle (Document, Buffer,
// PDFGraftMap, …) must be .destroy()'d explicitly or it leaks.
//
// Importing `mupdf` runs top-level await to initialize the WASM module, so the
// worker only starts handling messages once the engine is ready.

import * as mupdf from 'mupdf';
import JSZip from 'jszip';
import type { PageModel, CropFrac } from '../types';

/** Raw bytes per source file id, transferred from the main thread. */
const byteCache = new Map<string, Uint8Array>();
/** Cache of opened MuPDF documents, keyed by source file id (reused across ops). */
const docCache = new Map<string, mupdf.PDFDocument>();

function loadSource(fileId: string): mupdf.PDFDocument {
  const cached = docCache.get(fileId);
  if (cached) return cached;
  const bytes = byteCache.get(fileId);
  if (!bytes) throw new Error('Source file not loaded in worker.');
  const doc = new mupdf.PDFDocument(bytes);
  // Owner-password-only files (permissions encryption) open but report needing a
  // password; an empty user password unlocks them. Truly locked files are caught
  // earlier by PDF.js on the main side.
  if (doc.needsPassword()) doc.authenticatePassword('');
  docCache.set(fileId, doc);
  return doc;
}

function dropSource(fileId: string) {
  docCache.get(fileId)?.destroy();
  docCache.delete(fileId);
}

/** Read a 4-number box object [x0,y0,x1,y1]; null if absent/malformed. */
function readBox(obj: mupdf.PDFObject): [number, number, number, number] | null {
  if (!obj || obj.isNull() || !obj.isArray() || obj.length < 4) return null;
  return [obj.get(0).asNumber(), obj.get(1).asNumber(), obj.get(2).asNumber(), obj.get(3).asNumber()];
}

/**
 * Copy one source page into `out` (in order) via the shared graft map, replaying
 * the PageModel's rotation/crop intent. We build the destination page dictionary
 * by hand and graft only MediaBox/Resources/Contents — matching pdf-lib's
 * copyPages, which drops annotations.
 */
function graftPageInto(out: mupdf.PDFDocument, map: mupdf.PDFGraftMap, model: PageModel) {
  const src = loadSource(model.fileId);
  const srcPage = src.findPage(model.srcIndex);

  const dst = out.newDictionary();
  dst.put('Type', out.newName('Page'));

  // MediaBox & Resources can be inherited from page-tree ancestors.
  const mediaBox = srcPage.getInheritable('MediaBox');
  const resources = srcPage.getInheritable('Resources');
  const contents = srcPage.get('Contents');
  if (mediaBox && !mediaBox.isNull()) dst.put('MediaBox', map.graftObject(mediaBox));
  if (resources && !resources.isNull()) dst.put('Resources', map.graftObject(resources));
  if (contents && !contents.isNull()) dst.put('Contents', map.graftObject(contents));

  // Rotation is additive on top of any rotation baked into the source page.
  const rotObj = srcPage.getInheritable('Rotate');
  const existing = rotObj && rotObj.isNumber() ? rotObj.asNumber() : 0;
  const rot = (((existing + model.rotation) % 360) + 360) % 360;
  if (rot !== 0) dst.put('Rotate', out.newInteger(rot));

  // Crop: CropFrac are fractional insets of the un-rotated MediaBox.
  if (model.crop) {
    const box = readBox(mediaBox) ?? [0, 0, model.width, model.height];
    const [x0, y0, x1, y1] = box;
    const w = x1 - x0;
    const h = y1 - y0;
    const c: CropFrac = model.crop;
    const arr = out.newArray();
    arr.push(out.newReal(x0 + c.left * w));
    arr.push(out.newReal(y0 + c.bottom * h));
    arr.push(out.newReal(x1 - c.right * w));
    arr.push(out.newReal(y1 - c.top * h));
    dst.put('CropBox', arr);
  }

  out.insertPage(-1, out.addObject(dst));
}

function assembleDocument(
  pages: PageModel[],
  onProgress?: (done: number, total: number) => void,
): Uint8Array {
  const out = new mupdf.PDFDocument();
  const map = out.newGraftMap();
  try {
    const kept = pages.filter((p) => !p.deleted);
    let i = 0;
    for (const model of kept) {
      graftPageInto(out, map, model);
      i += 1;
      onProgress?.(i, kept.length);
    }
    const buf = out.saveToBuffer('compress,garbage');
    try {
      // Copy out of WASM memory: the view returned by asUint8Array() points into
      // the heap that destroy() frees, and we also need an owned buffer to transfer.
      return buf.asUint8Array().slice();
    } finally {
      buf.destroy();
    }
  } finally {
    map.destroy();
    out.destroy();
  }
}

function splitRange(
  pages: PageModel[],
  from: number,
  to: number,
  onProgress?: (done: number, total: number) => void,
): Uint8Array {
  const kept = pages.filter((p) => !p.deleted);
  const slice = kept.slice(from - 1, to);
  if (slice.length === 0) throw new Error('Selected range contains no pages.');
  return assembleDocument(slice, onProgress);
}

async function extractAllZip(
  pages: PageModel[],
  baseName: string,
  onProgress?: (done: number, total: number) => void,
): Promise<Blob> {
  const zip = new JSZip();
  const kept = pages.filter((p) => !p.deleted);
  const pad = String(kept.length).length;
  let n = 0;
  for (const model of kept) {
    n += 1;
    const bytes = assembleDocument([model]);
    const label = String(n).padStart(pad, '0');
    zip.file(`${baseName}_page_${label}.pdf`, bytes);
    onProgress?.(n, kept.length);
  }
  return zip.generateAsync({ type: 'blob' });
}

// ---- Message protocol (unchanged contract with engine.ts) -------------------

type Incoming =
  | { kind: 'register'; fileId: string; bytes: Uint8Array }
  | { kind: 'clear' }
  | { kind: 'assemble'; reqId: number; pages: PageModel[] }
  | { kind: 'split'; reqId: number; pages: PageModel[]; from: number; to: number }
  | { kind: 'extractAll'; reqId: number; pages: PageModel[]; baseName: string };

const post = (msg: unknown, transfer?: Transferable[]) =>
  (self as unknown as Worker).postMessage(msg, transfer ?? []);

const progress = (reqId: number) => (done: number, total: number) =>
  post({ kind: 'progress', reqId, done, total });

self.onmessage = async (e: MessageEvent<Incoming>) => {
  const msg = e.data;

  if (msg.kind === 'register') {
    dropSource(msg.fileId); // free any prior doc for this id before replacing bytes
    byteCache.set(msg.fileId, msg.bytes);
    return;
  }
  if (msg.kind === 'clear') {
    for (const id of [...docCache.keys()]) dropSource(id);
    byteCache.clear();
    return;
  }

  const { reqId } = msg;
  try {
    if (msg.kind === 'assemble') {
      const data = assembleDocument(msg.pages, progress(reqId));
      post({ kind: 'result', reqId, ok: true, data }, [data.buffer]);
    } else if (msg.kind === 'split') {
      const data = splitRange(msg.pages, msg.from, msg.to, progress(reqId));
      post({ kind: 'result', reqId, ok: true, data }, [data.buffer]);
    } else if (msg.kind === 'extractAll') {
      const data = await extractAllZip(msg.pages, msg.baseName, progress(reqId));
      post({ kind: 'result', reqId, ok: true, data });
    }
  } catch (err) {
    post({ kind: 'result', reqId, ok: false, error: (err as Error).message });
  }
};
