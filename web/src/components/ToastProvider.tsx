import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export type ToastKind = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

interface ToastContextValue {
  pushToast: (kind: ToastKind, message: string) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (kind: ToastKind, message: string) => {
      const id = nextId.current++;
      setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const value: ToastContextValue = {
    pushToast,
    success: useCallback((msg: string) => pushToast('success', msg), [pushToast]),
    error: useCallback((msg: string) => pushToast('error', msg), [pushToast]),
    info: useCallback((msg: string) => pushToast('info', msg), [pushToast]),
  };

  return (
    <ToastContext.Provider value={value}>
      {children}

      {/* Desktop: top-right | Mobile: floating cleanly above Bottom Nav */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-20 left-4 z-50 flex flex-col gap-2 lg:top-4 lg:bottom-auto lg:left-auto lg:w-96"
      >
        {toasts.map((t) => {
          const styles =
            t.kind === 'success'
              ? 'border-emerald-200 bg-white text-[#111418]'
              : t.kind === 'error'
                ? 'border-red-200 bg-white text-[#111418]'
                : 'border-[#E8E6DF] bg-white text-[#111418]';

          return (
            <div
              key={t.id}
              className={`animate-toast-in pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs font-medium shadow-[0_10px_28px_rgba(17,20,24,0.12)] ${styles}`}
            >
              {t.kind === 'success' && (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0D9459]" />
              )}
              {t.kind === 'error' && (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              )}
              {t.kind === 'info' && (
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#E94E24]" />
              )}
              <p className="flex-1 leading-relaxed">{t.message}</p>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label="Đóng thông báo"
                className="cursor-pointer rounded-md p-0.5 text-[#5A6270] hover:bg-[#F1EFE9] hover:text-[#111418]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return ctx;
}
