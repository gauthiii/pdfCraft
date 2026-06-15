# PDFcraft — client-side PDF studio

A single-page PDF workspace that runs **entirely in the browser**. Upload PDFs,
reorder / rotate / delete / crop pages visually, split by range or burst every
page into a ZIP, and compress — without a single byte leaving the device.

Built with **React + Vite + TypeScript** and **Tailwind CSS**, using
`pdf-lib` for page manipulation, Mozilla's `pdfjs-dist` for rendering, and
`@hello-pangea/dnd` for drag-and-drop reordering.

---

## Quick start

```bash
npm install        # install dependencies
npm run dev        # start the dev server (http://localhost:5173)
npm run build      # type-check + production build into dist/
npm run preview    # serve the production build locally
```

Requires Node 18+.

### Dependencies

```bash
npm install pdf-lib pdfjs-dist @hello-pangea/dnd jszip
npm install -D tailwindcss@3 postcss autoprefixer
```

---

## How it works

Everything runs client-side. Two libraries split the work:

- **pdf-lib** does all *writing* — copying page objects between documents,
  setting `/Rotate`, `/CropBox`, and re-serializing to bytes.
- **pdf.js** does all *rasterizing* — turning vector pages into pixels for
  thumbnails, the crop preview, and the rasterize-based compressor (pdf-lib
  cannot render).

### Non-destructive model

Source files are never edited. Each page is a `PageModel` carrying *intent*
(rotation, crop, deletion, order). On export, the engine builds a **fresh**
pdf-lib document and replays that intent via `copyPages` -> `setRotation` ->
`setCropBox` -> `addPage`. See `src/lib/pdfEngine.ts`, which is commented to
explain how each pdf-lib call mutates the underlying object graph.

### Feature -> code map

| Feature | Where |
| --- | --- |
| Drag-drop upload, 100 MB guard | `src/ui/Dropzone.tsx` |
| Thumbnail grid, reorder | `src/App.tsx` + `@hello-pangea/dnd` |
| Rotate / delete / crop actions | `src/ui/PageCard.tsx` |
| Visual crop bounding box | `src/ui/CropModal.tsx` -> `setCropBox` |
| Range split + extract-all ZIP | `pdfEngine.splitRange` / `extractAllZip` |
| Rasterize compression | `pdfEngine.compressByRaster` |
| Password-protected PDFs | `src/ui/PasswordModal.tsx` + `openPdfJs` |
| Toasts / spinners / progress | `src/ui/Toast.tsx`, `src/ui/Feedback.tsx` |

---

## Project structure

```
src/
├── App.tsx              # orchestration: state, ingestion, tool wiring
├── main.tsx             # entry + ToastProvider
├── types.ts             # PageModel, SourceFile, CropFrac, ToolId
├── index.css            # Tailwind + theme
├── lib/
│   ├── pdfEngine.ts     # pdf-lib: assemble, split, zip, compress, download
│   └── pdfRender.ts     # pdf.js: worker setup, canvas + thumbnail rendering
└── ui/
    ├── Dropzone.tsx     PageCard.tsx     ToolPanel.tsx
    ├── CropModal.tsx    PasswordModal.tsx Toast.tsx
    ├── Feedback.tsx     icons.tsx
```

---

## Notes & trade-offs

- **Compression** rasterizes pages to JPEG. This shrinks heavy scans
  dramatically but flattens selectable text — the documented behavior of the
  "strong" strategy. Light / Balanced / Strong presets vary JPEG quality and
  render scale.
- **Reordering** operates on the visible (non-deleted) pages; deleted pages are
  parked at the tail of state and excluded from every export.
- **Merge** is implicit: drop multiple files and all their pages join one grid.
- **Encrypted PDFs**: files with a user password prompt for unlock via pdf.js;
  owner-password-only files are read with `ignoreEncryption`.

All processing is local — no servers, no uploads, no telemetry.
 