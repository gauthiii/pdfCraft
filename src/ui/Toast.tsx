import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import type { ToastMessage } from '../types';

interface ToastApi {
  push: (kind: ToastMessage['kind'], text: string) => void;
}
const Ctx = createContext<ToastApi>({ push: () => {} });
// eslint-disable-next-line react-refresh/only-export-components
export const useToast = () => useContext(Ctx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastMessage[]>([]);
  const push = useCallback((kind: ToastMessage['kind'], text: string) => {
    const id = crypto.randomUUID();
    setItems((prev) => [...prev, { id, kind, text }]);
    setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), 4200);
  }, []);

  const color = {
    info: 'border-edge text-paper',
    success: 'border-mint/50 text-mint',
    error: 'border-coral/60 text-coral',
  };

  return (
    <Ctx.Provider value={{ push }}>
      {children}
      <div className="fixed bottom-5 right-5 z-50 flex w-[min(92vw,360px)] flex-col gap-2">
        {items.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`animate-fade-up rounded-xl border bg-panel/95 px-4 py-3 text-sm shadow-lift backdrop-blur ${color[t.kind]}`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
