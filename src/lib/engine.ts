// Main-thread client for the pdf-lib engine running in pdfWorker.ts.
//
// Source bytes are transferred into the worker once (engineRegister), so the
// 400 MB+ buffers live on the worker side and are never copied per operation.
// Each call returns a promise and can report progress.

import type { PageModel } from '../types';

let worker: Worker | null = null;
let seq = 0;

interface Pending {
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  onProgress?: (done: number, total: number) => void;
}
const pending = new Map<number, Pending>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./pdfWorker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent) => {
    const msg = e.data;
    if (msg.kind === 'progress') {
      pending.get(msg.reqId)?.onProgress?.(msg.done, msg.total);
      return;
    }
    if (msg.kind === 'result') {
      const p = pending.get(msg.reqId);
      if (!p) return;
      pending.delete(msg.reqId);
      if (msg.ok) p.resolve(msg.data);
      else p.reject(new Error(msg.error || 'Worker operation failed.'));
    }
  };
  return worker;
}

/** Transfer one source file's bytes into the worker (zero-copy). */
export function engineRegister(fileId: string, bytes: Uint8Array) {
  // Transfer the underlying buffer — `bytes` is detached on this side after.
  getWorker().postMessage({ kind: 'register', fileId, bytes }, [bytes.buffer]);
}

/** Drop all cached source bytes/parsed docs in the worker. */
export function engineClear() {
  getWorker().postMessage({ kind: 'clear' });
}

// Strip the (potentially large) thumbnail data URLs before structured-cloning
// page models into the worker — it only needs the transform intent.
function slim(pages: PageModel[]): PageModel[] {
  return pages.map(({ thumb: _thumb, ...rest }) => rest as PageModel);
}

function call<T>(payload: object, onProgress?: (done: number, total: number) => void): Promise<T> {
  const reqId = (seq += 1);
  return new Promise<T>((resolve, reject) => {
    pending.set(reqId, { resolve: resolve as (v: unknown) => void, reject, onProgress });
    getWorker().postMessage({ ...payload, reqId });
  });
}

export function engineAssemble(pages: PageModel[], onProgress?: (d: number, t: number) => void) {
  return call<Uint8Array>({ kind: 'assemble', pages: slim(pages) }, onProgress);
}

export function engineSplit(pages: PageModel[], from: number, to: number, onProgress?: (d: number, t: number) => void) {
  return call<Uint8Array>({ kind: 'split', pages: slim(pages), from, to }, onProgress);
}

export function engineExtractAll(pages: PageModel[], baseName: string, onProgress?: (d: number, t: number) => void) {
  return call<Blob>({ kind: 'extractAll', pages: slim(pages), baseName }, onProgress);
}
