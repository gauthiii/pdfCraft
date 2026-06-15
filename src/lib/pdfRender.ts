// Rendering layer powered by Mozilla's PDF.js (pdfjs-dist).
// PDF.js handles *rasterization* (turning vector PDF pages into pixels) which
// pdf-lib cannot do. We use it for thumbnails, crop previews, and the
// rasterize-based compressor.

import * as pdfjsLib from 'pdfjs-dist';
// Vite resolves this ?url import to the bundled worker asset.
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export type PdfDoc = Awaited<ReturnType<typeof pdfjsLib.getDocument>['promise']>;

/**
 * Open a PDF with PDF.js. Throws a tagged error for password-protected files
 * so the UI can prompt for a password instead of showing a generic failure.
 */
export async function openPdfJs(bytes: Uint8Array, password?: string): Promise<PdfDoc> {
  try {
    const task = pdfjsLib.getDocument({ data: bytes.slice(0), password });
    return await task.promise;
  } catch (err: unknown) {
    const name = (err as { name?: string })?.name;
    if (name === 'PasswordException') {
      const e = new Error('PASSWORD_REQUIRED');
      e.name = 'PasswordException';
      throw e;
    }
    throw err;
  }
}

/** Render one page to a canvas and return it (caller decides what to do). */
export async function renderPageToCanvas(
  doc: PdfDoc,
  pageNumber: number,
  scale: number,
): Promise<HTMLCanvasElement> {
  const page = await doc.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d')!;
  // White matte so transparent PDFs don't render onto a black thumbnail.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport }).promise;
  return canvas;
}

/** Convenience: render a page straight to a JPEG/PNG data URL for thumbnails. */
export async function renderThumb(
  doc: PdfDoc,
  pageNumber: number,
  targetWidth = 220,
): Promise<string> {
  const page = await doc.getPage(pageNumber);
  const base = page.getViewport({ scale: 1 });
  const scale = targetWidth / base.width;
  const canvas = await renderPageToCanvas(doc, pageNumber, scale);
  return canvas.toDataURL('image/jpeg', 0.8);
}
