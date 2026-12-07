/*
 * Modal dialogs. `useModal().open((close) => <SomeDialog onClose={close} />)` shows a dialog on top
 * of any already open. Dialogs render the shared <Modal> shell, which handles Escape, focus and the
 * footer buttons. A footer action whose onClick returns false keeps the dialog open.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useToast } from './Toast';

type Render = (close: () => void) => ReactNode;

interface Api {
  open: (render: Render) => () => void;
  closeAll: () => void;
}

const ModalApi = createContext<Api>({ open: () => () => {}, closeAll: () => {} });
const ModalEntry = createContext<{ close: () => void; isTop: boolean }>({ close: () => {}, isTop: true });

export const useModal = () => useContext(ModalApi);

export function ModalProvider({ children }: { children: ReactNode }) {
  const [stack, setStack] = useState<{ id: number; render: Render }[]>([]);
  const nextId = useRef(0);

  const open = useCallback((render: Render) => {
    const id = ++nextId.current;
    setStack((s) => [...s, { id, render }]);
    return () => setStack((s) => s.filter((x) => x.id !== id));
  }, []);
  const closeAll = useCallback(() => setStack([]), []);
  const api = useMemo(() => ({ open, closeAll }), [open, closeAll]);

  return (
    <ModalApi.Provider value={api}>
      {children}
      <div id="modal-root">
        {stack.map((m, i) => {
          const close = () => setStack((s) => s.filter((x) => x.id !== m.id));
          return (
            <ModalEntry.Provider key={m.id} value={{ close, isTop: i === stack.length - 1 }}>
              {m.render(close)}
            </ModalEntry.Provider>
          );
        })}
      </div>
    </ModalApi.Provider>
  );
}

export interface ModalAction {
  label: string;
  cls?: string;
  /** Return false to keep the dialog open. */
  onClick?: () => boolean | void;
}

export function Modal({ title, wide = false, actions = [], children }: {
  title: string;
  wide?: boolean;
  actions?: ModalAction[];
  children: ReactNode;
}) {
  const { close, isTop } = useContext(ModalEntry);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const first = ref.current?.querySelector<HTMLElement>('.modal-body input, .modal-body select, .modal-body textarea');
    (first || ref.current?.querySelector<HTMLElement>('[data-close]'))?.focus();
  }, []);

  useEffect(() => {
    if (!isTop) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isTop, close]);

  return (
    <div className="modal-backdrop" ref={ref}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button type="button" className="icon-btn" data-close aria-label="Close" onClick={close}>✕</button>
        </div>
        <div className="modal-body">{children}</div>
        {actions.length > 0 && (
          <div className="modal-foot">
            {actions.map((a, i) => (
              <button
                key={i}
                type="button"
                className={`btn ${a.cls || 'btn-ghost'}`}
                onClick={() => {
                  if (a.onClick && a.onClick() === false) return;
                  close();
                }}
              >
                {a.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  withReason?: boolean;
  /** Throw to show the error and keep the dialog open. */
  onConfirm: (reason?: string) => void;
}

function ConfirmDialog({ title, message, confirmLabel = 'Confirm', danger = false, withReason = false, onConfirm }: ConfirmOptions) {
  const toast = useToast();
  const reason = useRef<HTMLInputElement>(null);
  return (
    <Modal
      title={title}
      actions={[
        { label: 'Go back', cls: 'btn-ghost' },
        {
          label: confirmLabel,
          cls: danger ? 'btn-danger' : 'btn-primary',
          onClick: () => {
            try {
              onConfirm(withReason ? reason.current!.value.trim() : undefined);
            } catch (err) {
              toast((err as Error).message, 'error');
              return false;
            }
          },
        },
      ]}
    >
      <p>{message}</p>
      {withReason && (
        <label className="field">
          <span>Reason (optional)</span>
          <input className="input" ref={reason} maxLength={120} />
        </label>
      )}
    </Modal>
  );
}

export function useConfirm() {
  const { open } = useModal();
  return useCallback((opts: ConfirmOptions) => open(() => <ConfirmDialog {...opts} />), [open]);
}
