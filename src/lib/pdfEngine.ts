// Main-thread pdf-lib operations that don't parse the (potentially huge) source
// document. The write/split/extract engine — which DOES parse the whole source —
// lives in pdfWorker.ts so it never blocks the tab; see engine.ts for that API.
//
// What stays here:
//  - compressByRaster: builds a NEW pdf from canvases rendered by PDF.js, so it
//    never parses the source via pdf-lib. It's already page-by-page with
//    progress, so it stays on the main thread alongside the PDF.js renderer.
//  - downloadBlob: pure DOM helper.

import { PDFDocument } from 'pdf-lib';
import type { PageModel } from '../types';

/**
 * Rasterize-based compression.
 *
 * pdf-lib alone cannot down-sample images, so for "strong" compression we
 * render each kept page to a canvas via PDF.js, re-encode it as a quality-
 * controlled JPEG, and embed that bitmap as a full-page image in a new PDF.
 * This collapses fonts/vectors into pixels (text becomes non-selectable) but
 * yields large size reductions — exactly the documented trade-off.
 *
 * `renderFn` is injected so this module stays free of PDF.js imports.
 */
export async function compressByRaster(
  pages: PageModel[],
  renderFn: (fileId: string, srcIndex: number, scale: number) => Promise<HTMLCanvasElement>,
  opts: { quality: number; scale: number },
  onProgress?: (done: number, total: number) => void,
): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const kept = pages.filter((p) => !p.deleted);
  let i = 0;
  for (const model of kept) {
    const canvas = await renderFn(model.fileId, model.srcIndex, opts.scale);
    const jpegUrl = canvas.toDataURL('image/jpeg', opts.quality);
    const jpegBytes = dataUrlToBytes(jpegUrl);
    const img = await out.embedJpg(jpegBytes);
    // Preserve the page's on-screen orientation by swapping dims at 90/270.
    const rot = model.rotation % 360;
    const swap = rot === 90 || rot === 270;
    const pw = swap ? model.height : model.width;
    const ph = swap ? model.width : model.height;
    const page = out.addPage([pw, ph]);
    page.drawImage(img, { x: 0, y: 0, width: pw, height: ph });
    i += 1;
    onProgress?.(i, kept.length);
  }
  return out.save({ useObjectStreams: true });
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const b64 = dataUrl.split(',')[1];
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let j = 0; j < bin.length; j += 1) bytes[j] = bin.charCodeAt(j);
  return bytes;
}

/** Trigger a browser download for raw bytes or a Blob. */
export function downloadBlob(data: Uint8Array | Blob, filename: string) {
  const blob = data instanceof Blob ? data : new Blob([data.slice(0) as unknown as BlobPart], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
