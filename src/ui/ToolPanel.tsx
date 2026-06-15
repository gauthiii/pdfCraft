import { useState } from 'react';
import type { ToolId } from '../types';
import { IconGrid, IconScissors, IconShrink, IconDownload } from './icons';

interface Props {
  active: ToolId;
  setActive: (t: ToolId) => void;
  pageCount: number;
  onProcessOrganize: () => void;
  onRangeSplit: (from: number, to: number) => void;
  onExtractAll: () => void;
  onCompress: (quality: number, scale: number) => void;
}

const tools: { id: ToolId; label: string; icon: typeof IconGrid; blurb: string }[] = [
  { id: 'organize', label: 'Organize & Merge', icon: IconGrid, blurb: 'Reorder, rotate, delete, then export one PDF.' },
  { id: 'crop', label: 'Crop', icon: IconShrink, blurb: 'Trim margins page-by-page from the grid.' },
  { id: 'split', label: 'Split', icon: IconScissors, blurb: 'Extract a range or burst every page out.' },
  { id: 'compress', label: 'Compress', icon: IconShrink, blurb: 'Rasterize pages to shrink large PDFs.' },
];

export function ToolPanel(props: Props) {
  const { active, setActive, pageCount } = props;
  return (
    <aside className="flex w-full flex-col gap-3 lg:w-72">
      <div className="rounded-2xl border border-edge bg-panel/60 p-2">
        {tools.map((t) => {
          const Icon = t.icon;
          const on = active === t.id;
          return (
            <button key={t.id} onClick={() => setActive(t.id)}
              className={`flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition
                ${on ? 'bg-ink text-paper shadow-lift' : 'text-mist hover:bg-ink/50 hover:text-paper'}`}>
              <span className={`mt-0.5 ${on ? 'text-coral' : ''}`}><Icon /></span>
              <span>
                <span className="block font-display text-sm font-medium">{t.label}</span>
                <span className="block text-xs text-mist">{t.blurb}</span>
              </span>
            </button>
          );
        })}
      </div>

      {active === 'organize' && (
        <Panel title="Export document">
          <p className="text-xs text-mist">Builds a single PDF in the current order with rotations and crops applied. Deleted pages are dropped.</p>
          <PrimaryBtn onClick={props.onProcessOrganize}>Process & download</PrimaryBtn>
        </Panel>
      )}

      {active === 'crop' && (
        <Panel title="Crop pages">
          <p className="text-xs text-mist">Hover any page in the grid and hit the crop icon to open the visual editor. Cropped pages are flagged. Export from here.</p>
          <PrimaryBtn onClick={props.onProcessOrganize}>Process & download</PrimaryBtn>
        </Panel>
      )}

      {active === 'split' && <SplitControls pageCount={pageCount} onRange={props.onRangeSplit} onAll={props.onExtractAll} />}
      {active === 'compress' && <CompressControls onCompress={props.onCompress} />}
    </aside>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-edge bg-panel/60 p-4">
      <h3 className="font-display text-sm font-semibold text-paper">{title}</h3>
      {children}
    </div>
  );
}

function PrimaryBtn({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick}
      className="flex items-center justify-center gap-2 rounded-xl bg-coral px-4 py-2.5 text-sm font-semibold text-ink transition hover:bg-coralDim active:scale-[0.99]">
      <IconDownload width={16} height={16} /> {children}
    </button>
  );
}

function SplitControls({ pageCount, onRange, onAll }: { pageCount: number; onRange: (a: number, b: number) => void; onAll: () => void }) {
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(pageCount);
  // Keep the range valid against the current document.
  const safeFrom = Math.min(from, pageCount);
  const safeTo = Math.min(Math.max(to, safeFrom), pageCount);
  return (
    <Panel title="Split">
      <div className="flex items-center gap-2">
        <SelectField label="From" value={safeFrom} min={1} max={pageCount}
          onChange={(n) => { setFrom(n); if (n > safeTo) setTo(n); }} />
        <span className="mt-5 text-mist">–</span>
        <SelectField label="To" value={safeTo} min={safeFrom} max={pageCount} onChange={setTo} />
      </div>
      <PrimaryBtn onClick={() => onRange(safeFrom, safeTo)}>Extract range &amp; download</PrimaryBtn>
      <div className="my-1 flex items-center gap-2 text-xs text-mist">
        <span className="h-px flex-1 bg-edge" /> or <span className="h-px flex-1 bg-edge" />
      </div>
      <button onClick={onAll}
        className="flex items-center justify-center gap-2 rounded-xl border border-edge px-4 py-2.5 text-sm font-medium text-paper transition hover:border-coral">
        <IconDownload width={16} height={16} /> Extract every page (.zip)
      </button>
    </Panel>
  );
}

function CompressControls({ onCompress }: { onCompress: (q: number, s: number) => void }) {
  const [level, setLevel] = useState<'light' | 'balanced' | 'strong'>('balanced');
  const map = { light: { q: 0.82, s: 1.5 }, balanced: { q: 0.65, s: 1.1 }, strong: { q: 0.5, s: 0.85 } };
  return (
    <Panel title="Compress">
      <p className="text-xs text-mist">Pages are re-rendered to images and re-encoded as JPEG. This shrinks heavy scans dramatically; selectable text becomes flattened.</p>
      <div className="grid grid-cols-3 gap-1.5">
        {(['light', 'balanced', 'strong'] as const).map((l) => (
          <button key={l} onClick={() => setLevel(l)}
            className={`rounded-lg border px-2 py-2 text-xs font-medium capitalize transition
              ${level === l ? 'border-coral bg-coral/10 text-coral' : 'border-edge text-mist hover:text-paper'}`}>
            {l}
          </button>
        ))}
      </div>
      <PrimaryBtn onClick={() => onCompress(map[level].q, map[level].s)}>Compress & download</PrimaryBtn>
    </Panel>
  );
}

// Rendering one <option> per page is fine for typical docs, but a dropdown with
// thousands of options is slow. Past this many pages we fall back to a number
// input.
const SELECT_OPTION_LIMIT = 300;

function SelectField({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  if (max - min + 1 > SELECT_OPTION_LIMIT) {
    return (
      <label className="flex-1 text-xs text-mist">
        {label}
        <input type="number" value={value} min={min} max={max}
          onChange={(e) => onChange(Math.max(min, Math.min(max, Number(e.target.value) || min)))}
          className="mt-1 w-full rounded-lg border border-edge bg-ink px-2.5 py-2 text-sm text-paper outline-none focus:border-coral" />
      </label>
    );
  }
  const options = [];
  for (let n = min; n <= max; n += 1) options.push(n);
  return (
    <label className="flex-1 text-xs text-mist">
      {label}
      <select value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 w-full rounded-lg border border-edge bg-ink px-2.5 py-2 text-sm text-paper outline-none focus:border-coral">
        {options.map((n) => (
          <option key={n} value={n}>Page {n}</option>
        ))}
      </select>
    </label>
  );
}

