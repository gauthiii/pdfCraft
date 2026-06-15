import { useEffect, useMemo, useRef, useState } from 'react';
import type { CropFrac, PageModel } from '../types';
import { IconX } from './icons';
import { Spinner } from './Feedback';

interface Props {
  page: PageModel;
  renderPreview: () => Promise<string>; // returns a data URL preview
  onApply: (crop: CropFrac | undefined) => void;
  onClose: () => void;
}

type Handle = 'l' | 'r' | 't' | 'b' | 'move' | null;

/**
 * Visual crop editor. The bounding box is stored as fractions of the page so it
 * stays resolution-independent. On apply we hand the fractions to pdf-lib's
 * setCropBox (see pdfEngine.applyTransforms).
 */
export function CropModal({ page, renderPreview, onApply, onClose }: Props) {
  const [img, setImg] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  // Crop rect in fractions (left, top, right, bottom = insets).
  const [crop, setCrop] = useState<CropFrac>(page.crop ?? { left: 0.08, top: 0.08, right: 0.08, bottom: 0.08 });
  const drag = useRef<{ handle: Handle; startX: number; startY: number; orig: CropFrac } | null>(null);

  useEffect(() => { renderPreview().then(setImg); }, [renderPreview]);

  // Derived visible rect (left/top/width/height as fractions) for styling.
  const rect = useMemo(() => ({
    left: crop.left,
    top: crop.top,
    width: 1 - crop.left - crop.right,
    height: 1 - crop.top - crop.bottom,
  }), [crop]);

  function onPointerDown(handle: Handle, e: React.PointerEvent) {
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { handle, startX: e.clientX, startY: e.clientY, orig: crop };
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!drag.current || !boxRef.current) return;
    const { handle, startX, startY, orig } = drag.current;
    const r = boxRef.current.getBoundingClientRect();
    const dx = (e.clientX - startX) / r.width;
    const dy = (e.clientY - startY) / r.height;
    const clamp = (v: number) => Math.max(0, Math.min(0.45, v));
    const next = { ...orig };
    if (handle === 'l') next.left = clamp(orig.left + dx);
    if (handle === 'r') next.right = clamp(orig.right - dx);
    if (handle === 't') next.top = clamp(orig.top + dy);
    if (handle === 'b') next.bottom = clamp(orig.bottom - dy);
    if (handle === 'move') {
      next.left = clamp(orig.left + dx); next.right = clamp(orig.right - dx);
      next.top = clamp(orig.top + dy); next.bottom = clamp(orig.bottom - dy);
    }
    setCrop(next);
  }

  function endDrag() { drag.current = null; }

  const handleCls = 'absolute z-10 bg-coral rounded-full shadow';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/80 p-4 backdrop-blur-sm">
      <div className="flex w-[min(94vw,560px)] flex-col rounded-2xl border border-edge bg-panel p-5 shadow-lift">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-display font-semibold text-paper">Crop page</h3>
          <button onClick={onClose} className="text-mist transition hover:text-paper"><IconX /></button>
        </div>

        <div className="relative mx-auto max-h-[60vh] select-none">
          {!img ? (
            <div className="grid h-72 w-56 place-items-center rounded-lg border border-edge bg-ink"><Spinner /></div>
          ) : (
            <div
              ref={boxRef}
              className="relative touch-none"
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerLeave={endDrag}
            >
              <img src={img} alt="Page preview" className="max-h-[60vh] rounded-lg" draggable={false} />
              {/* Dim mask outside the crop window */}
              <div className="pointer-events-none absolute inset-0 rounded-lg"
                style={{ boxShadow: 'inset 0 0 0 9999px rgba(12,14,20,0.55)',
                  clipPath: `polygon(0 0,100% 0,100% 100%,0 100%,0 0,
                    ${rect.left * 100}% ${rect.top * 100}%,
                    ${rect.left * 100}% ${(rect.top + rect.height) * 100}%,
                    ${(rect.left + rect.width) * 100}% ${(rect.top + rect.height) * 100}%,
                    ${(rect.left + rect.width) * 100}% ${rect.top * 100}%,
                    ${rect.left * 100}% ${rect.top * 100}%)` }} />
              {/* Crop frame */}
              <div
                onPointerDown={(e) => onPointerDown('move', e)}
                className="absolute cursor-move border-2 border-coral"
                style={{ left: `${rect.left * 100}%`, top: `${rect.top * 100}%`, width: `${rect.width * 100}%`, height: `${rect.height * 100}%` }}
              >
                <span onPointerDown={(e) => onPointerDown('l', e)} className={`${handleCls} left-[-6px] top-1/2 h-4 w-3 -translate-y-1/2 cursor-ew-resize`} />
                <span onPointerDown={(e) => onPointerDown('r', e)} className={`${handleCls} right-[-6px] top-1/2 h-4 w-3 -translate-y-1/2 cursor-ew-resize`} />
                <span onPointerDown={(e) => onPointerDown('t', e)} className={`${handleCls} left-1/2 top-[-6px] h-3 w-4 -translate-x-1/2 cursor-ns-resize`} />
                <span onPointerDown={(e) => onPointerDown('b', e)} className={`${handleCls} bottom-[-6px] left-1/2 h-3 w-4 -translate-x-1/2 cursor-ns-resize`} />
              </div>
            </div>
          )}
        </div>

        <div className="mt-5 flex items-center justify-between">
          <button
            onClick={() => onApply(undefined)}
            className="rounded-lg px-3 py-2 text-sm text-mist transition hover:text-paper"
          >
            Clear crop
          </button>
          <div className="flex gap-2">
            <button onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-mist transition hover:text-paper">Cancel</button>
            <button onClick={() => onApply(crop)}
              className="rounded-lg bg-coral px-4 py-2 text-sm font-medium text-ink transition hover:bg-coralDim">
              Apply crop
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
