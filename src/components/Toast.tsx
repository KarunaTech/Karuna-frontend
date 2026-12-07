import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

type ToastType = 'info' | 'success' | 'error';
type ToastFn = (msg: string, type?: ToastType) => void;

interface Item {
  id: number;
  msg: string;
  type: ToastType;
  show: boolean;
}

const ToastContext = createContext<ToastFn>(() => {});

export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const nextId = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  const later = (fn: () => void, ms: number) => {
    const t = setTimeout(() => {
      timers.current.delete(t);
      fn();
    }, ms);
    timers.current.add(t);
  };

  const toast = useCallback<ToastFn>((msg, type = 'info') => {
    const id = ++nextId.current;
    const patch = (p: Partial<Item>) => setItems((list) => list.map((x) => (x.id === id ? { ...x, ...p } : x)));
    setItems((list) => [...list, { id, msg, type, show: false }]);
    requestAnimationFrame(() => requestAnimationFrame(() => patch({ show: true })));
    later(() => {
      patch({ show: false });
      later(() => setItems((list) => list.filter((x) => x.id !== id)), 300);
    }, type === 'error' ? 4500 : 3000);
  }, []);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div id="toast-root" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast toast-${t.type}${t.show ? ' show' : ''}`} role={t.type === 'error' ? 'alert' : 'status'}>
            {t.msg}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
