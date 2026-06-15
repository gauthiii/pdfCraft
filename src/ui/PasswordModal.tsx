import { useState } from 'react';
import { IconLock } from './icons';

interface Props {
  fileName: string;
  onSubmit: (password: string) => void;
  onCancel: () => void;
  error?: boolean;
}

export function PasswordModal({ fileName, onSubmit, onCancel, error }: Props) {
  const [pw, setPw] = useState('');
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/75 p-4 backdrop-blur-sm">
      <div className="w-[min(92vw,420px)] animate-fade-up rounded-2xl border border-edge bg-panel p-6 shadow-lift">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl border border-edge bg-ink text-amber">
            <IconLock />
          </span>
          <div>
            <h3 className="font-display font-semibold text-paper">This PDF is protected</h3>
            <p className="truncate text-xs text-mist">{fileName}</p>
          </div>
        </div>
        <p className="mt-4 text-sm text-mist">Enter the password to unlock and continue.</p>
        <input
          autoFocus
          type="password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && pw && onSubmit(pw)}
          placeholder="Password"
          className={`mt-3 w-full rounded-lg border bg-ink px-3 py-2.5 text-sm text-paper outline-none transition
            ${error ? 'border-coral' : 'border-edge focus:border-coral'}`}
        />
        {error && <p className="mt-2 text-xs text-coral">Incorrect password. Try again.</p>}
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onCancel}
            className="rounded-lg px-4 py-2 text-sm text-mist transition hover:text-paper">
            Cancel
          </button>
          <button onClick={() => pw && onSubmit(pw)} disabled={!pw}
            className="rounded-lg bg-coral px-4 py-2 text-sm font-medium text-ink transition hover:bg-coralDim disabled:opacity-40">
            Unlock
          </button>
        </div>
      </div>
    </div>
  );
}
