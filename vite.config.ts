import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  // Project is served from https://gauthiii.github.io/pdfCraft/
  base: '/pdfCraft/',
  plugins: [react()],
  // MuPDF (used in src/lib/pdfWorker.ts) ships a WASM module loaded at runtime.
  // Exclude it from esbuild pre-bundling (which mangles its wasm loader), let
  // Vite emit the .wasm as an asset, and build workers as ES modules to match
  // `new Worker(url, { type: 'module' })`.
  optimizeDeps: { exclude: ['mupdf'] },
  assetsInclude: ['**/*.wasm'],
  worker: { format: 'es' },
})
