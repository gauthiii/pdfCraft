export function Spinner({ size = 18 }: { size?: number }) {
  return (
    <span
      className="inline-block animate-spin-slow rounded-full border-2 border-edge border-t-coral"
      style={{ width: size, height: size }}
      aria-hidden
    />
  );
}

export function ProgressBar({ value }: { value: number }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-edge">
      <div
        className="h-full rounded-full bg-gradient-to-r from-coral to-amber transition-[width] duration-200"
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}

/** Full-screen blocking overlay used during heavy processing. */
export function BusyOverlay({ label, progress }: { label: string; progress?: number }) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-ink/70 backdrop-blur-sm">
      <div className="w-[min(90vw,380px)] rounded-2xl border border-edge bg-panel p-6 shadow-lift">
        <div className="flex items-center gap-3">
          <Spinner size={22} />
          <span className="font-display text-sm font-medium text-paper">{label}</span>
        </div>
        {typeof progress === 'number' && (
          <div className="mt-4">
            <ProgressBar value={progress} />
            <p className="mt-2 text-right font-mono text-xs text-mist">{Math.round(progress)}%</p>
          </div>
        )}
      </div>
    </div>
  );
}
