import { useCallback, useRef, useState } from 'react';
import { IconUpload } from './icons';
import { MAX_FILE_SIZE_BYTES, MAX_FILE_SIZE_MB } from '../lib/config';

interface Props {
  onFiles: (files: File[]) => void;
  compact?: boolean;
}

export function Dropzone({ onFiles, compact }: Props) {
  const [hover, setHover] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handle = useCallback(
    (list: FileList | null) => {
      if (!list) return;
      const files = Array.from(list).filter((f) => {
        if (f.type !== 'application/pdf' && !f.name.toLowerCase().endsWith('.pdf')) return false;
        if (f.size > MAX_FILE_SIZE_BYTES) return false;
        return true;
      });
      if (files.length) onFiles(files);
    },
    [onFiles],
  );

  if (compact) {
    return (
      <>
        <button
          onClick={() => inputRef.current?.click()}
          className="flex items-center gap-2 rounded-lg border border-dashed border-edge px-3 py-2 text-sm text-mist transition hover:border-coral hover:text-paper"
        >
          <IconUpload width={16} height={16} /> Add files
        </button>
        <input ref={inputRef} type="file" accept="application/pdf" multiple hidden
          onChange={(e) => handle(e.target.files)} />
      </>
    );
  }

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setHover(true); }}
      onDragLeave={() => setHover(false)}
      onDrop={(e) => { e.preventDefault(); setHover(false); handle(e.dataTransfer.files); }}
      onClick={() => inputRef.current?.click()}
      className={`group relative cursor-pointer overflow-hidden rounded-3xl border-2 border-dashed p-12 text-center transition-all
        ${hover ? 'border-coral bg-coral/5 shadow-glow' : 'border-edge bg-panel/40 hover:border-mist/60'}`}
    >
      <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-coral/10 blur-3xl transition group-hover:bg-coral/20" />
      <div className="relative flex flex-col items-center gap-4">
        <div className={`grid h-16 w-16 place-items-center rounded-2xl border border-edge bg-ink transition ${hover ? 'scale-110' : ''}`}>
          <IconUpload width={26} height={26} className="text-coral" />
        </div>
        <div>
          <p className="font-display text-lg font-semibold text-paper">
            Drop PDFs here or click to browse
          </p>
          <p className="mt-1 text-sm text-mist">
            Single or multiple files · everything stays on your device · up to {MAX_FILE_SIZE_MB.toLocaleString()}&nbsp;MB each
          </p>
        </div>
      </div>
      <input ref={inputRef} type="file" accept="application/pdf" multiple hidden
        onChange={(e) => handle(e.target.files)} />
    </div>
  );
}
