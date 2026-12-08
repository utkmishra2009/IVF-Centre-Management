import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react';

type ToastType = 'success' | 'error' | 'warning' | 'info';
interface Toast {
  id: number;
  type: ToastType;
  title: string;
  message?: string;
  action?: { label: string; run: () => void };
  ms?: number;
}
interface ToastApi {
  push: (type: ToastType, title: string, message?: string) => void;
  success: (title: string, message?: string) => void;
  error: (title: string, message?: string) => void;
  warning: (title: string, message?: string) => void;
  info: (title: string, message?: string) => void;
  /**
   * Forgiveness: show the outcome immediately, commit after a short grace
   * period unless the user taps Undo. `onUndo` restores optimistic UI state.
   */
  undoable: (title: string, message: string | undefined, commit: () => Promise<void> | void, onUndo?: () => void) => void;
}

const ToastContext = createContext<ToastApi | null>(null);
let seq = 0;

const ICON = { success: CircleCheck, error: CircleAlert, warning: TriangleAlert, info: Info };

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback(
    (type: ToastType, title: string, message?: string, extra?: Pick<Toast, 'action' | 'ms'>) => {
      const id = ++seq;
      const ms = extra?.ms ?? (type === 'error' ? 7000 : 4200);
      setToasts((t) => [...t.slice(-3), { id, type, title, message, ...extra, ms }]);
      setTimeout(() => dismiss(id), ms);
      return id;
    },
    [dismiss],
  );
  const undoable = useCallback<ToastApi['undoable']>(
    (title, message, commit, onUndo) => {
      let undone = false;
      const id = push('success', title, message, {
        ms: 5000,
        action: {
          label: 'Undo',
          run: () => {
            undone = true;
            clearTimeout(timer);
            onUndo?.();
            dismiss(id);
          },
        },
      });
      const timer = setTimeout(async () => {
        if (undone) return;
        try {
          await commit();
        } catch (e) {
          onUndo?.();
          push('error', 'Could not complete', e instanceof Error ? e.message : String(e));
        }
      }, 5000);
    },
    [push, dismiss],
  );
  const api = useMemo<ToastApi>(
    () => ({
      push: (ty, t, m) => void push(ty, t, m),
      success: (t, m) => push('success', t, m),
      error: (t, m) => push('error', t, m),
      warning: (t, m) => push('warning', t, m),
      info: (t, m) => push('info', t, m),
      undoable,
    }),
    [push, undoable],
  );
  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toasts" role="region" aria-label="Notifications" aria-live="polite">
        {toasts.map((t) => {
          const Icon = ICON[t.type];
          return (
            <div key={t.id} className={`toast toast--${t.type} ${t.action ? 'has-action' : ''}`} role={t.type === 'error' ? 'alert' : 'status'} style={{ ['--toast-ms' as string]: `${t.ms}ms` } as React.CSSProperties}>
              <Icon aria-hidden />
              <div>
                <div className="toast__title">{t.title}</div>
                {t.message && <div className="toast__msg">{t.message}</div>}
              </div>
              {t.action && (
                <button type="button" className="toast__action" onClick={t.action.run}>
                  {t.action.label}
                </button>
              )}
              {t.action && <span className="toast__timer" aria-hidden />}
              <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss notification">
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
