import type { PageModel } from '../types';
import { IconRotateCw, IconRotateCcw, IconTrash, IconCrop, IconDrag, IconGrid } from './icons';
import { Spinner } from './Feedback';

interface Props {
  page: PageModel;
  index: number;          // display number among kept pages
  previewsOff?: boolean;  // skip thumbnail, show placeholder (high page count)
  reorderOff?: boolean;   // hide the drag handle (very high page count)
  dragHandleProps?: object;
  onRotate: (dir: 1 | -1) => void;
  onDelete: () => void;
  onCrop: () => void;
}

export function PageCard({ page, index, previewsOff, reorderOff, dragHandleProps, onRotate, onDelete, onCrop }: Props) {
  // The thumbnail is rendered un-rotated; we spin it in CSS to mirror /Rotate.
  const rot = page.rotation % 360;
  const cropStyle = page.crop
    ? { clipPath: `inset(${page.crop.top * 100}% ${page.crop.right * 100}% ${page.crop.bottom * 100}% ${page.crop.left * 100}%)` }
    : undefined;

  return (
    <div className="group relative flex flex-col rounded-xl border border-edge bg-panel/70 p-2 transition hover:border-mist/50 hover:shadow-lift">
      {/* Action bar */}
      <div className="pointer-events-none absolute inset-x-2 top-2 z-10 flex items-center justify-between opacity-0 transition group-hover:opacity-100">
        {reorderOff ? (
          <span />
        ) : (
          <span {...dragHandleProps}
            className="pointer-events-auto grid h-7 w-7 cursor-grab place-items-center rounded-lg bg-ink/90 text-mist hover:text-paper active:cursor-grabbing">
            <IconDrag width={15} height={15} />
          </span>
        )}
        <div className="pointer-events-auto flex gap-1">
          <button title="Rotate left" onClick={() => onRotate(-1)} className="grid h-7 w-7 place-items-center rounded-lg bg-ink/90 text-mist hover:text-paper"><IconRotateCcw width={15} height={15} /></button>
          <button title="Rotate right" onClick={() => onRotate(1)} className="grid h-7 w-7 place-items-center rounded-lg bg-ink/90 text-mist hover:text-paper"><IconRotateCw width={15} height={15} /></button>
          <button title="Crop" onClick={onCrop} className="grid h-7 w-7 place-items-center rounded-lg bg-ink/90 text-mist hover:text-paper"><IconCrop width={15} height={15} /></button>
          <button title="Delete" onClick={onDelete} className="grid h-7 w-7 place-items-center rounded-lg bg-ink/90 text-mist hover:text-coral"><IconTrash width={15} height={15} /></button>
        </div>
      </div>

      {/* Thumbnail */}
      <div className="grid aspect-[3/4] place-items-center overflow-hidden rounded-lg bg-ink">
        {previewsOff && !page.thumb ? (
          <div className="flex flex-col items-center gap-2 px-2 text-center text-mist">
            <IconGrid width={22} height={22} />
            <span className="font-mono text-[10px] leading-snug">Preview off · high page count</span>
          </div>
        ) : page.thumb ? (
          <img
            src={page.thumb}
            alt={`Page ${index}`}
            className="h-full w-full object-contain transition-transform duration-200"
            style={{ transform: `rotate(${rot}deg)`, ...cropStyle }}
            draggable={false}
          />
        ) : (
          <Spinner />
        )}
      </div>

      <div className="mt-2 flex items-center justify-between px-1">
        <span className="font-mono text-xs text-mist">#{index}</span>
        {page.crop && <span className="rounded bg-amber/15 px-1.5 py-0.5 text-[10px] font-medium text-amber">cropped</span>}
        {rot !== 0 && <span className="rounded bg-coral/15 px-1.5 py-0.5 text-[10px] font-medium text-coral">{rot}°</span>}
      </div>
    </div>
  );
}
