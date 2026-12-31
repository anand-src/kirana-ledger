import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { ToastMessage } from '../hooks/useDukaanStore';

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="no-print fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
    >
      {toasts.map((toast) => {
        const isSuccess = toast.type === 'success';
        const isError = toast.type === 'error';

        const borderAccent = isSuccess
          ? 'border-l-[3px] border-l-[var(--color-success)]'
          : isError
          ? 'border-l-[3px] border-l-[var(--color-danger)]'
          : 'border-l-[3px] border-l-[var(--color-primary)]';

        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-3 p-3.5 rounded-[2px] border border-[var(--color-border-strong)] bg-[var(--color-surface)] text-[var(--color-text-primary)] transition-all ${borderAccent}`}
          >
            {isSuccess && (
              <CheckCircle2 className="w-4 h-4 text-[var(--color-success)] shrink-0 mt-0.5" />
            )}
            {isError && (
              <AlertCircle className="w-4 h-4 text-[var(--color-danger)] shrink-0 mt-0.5" />
            )}
            {!isSuccess && !isError && (
              <Info className="w-4 h-4 text-[var(--color-primary)] shrink-0 mt-0.5" />
            )}

            <div className="flex-1 min-w-0">
              <p className="font-display text-xs font-bold leading-snug text-[var(--color-text-primary)]">
                {toast.title}
              </p>
              {toast.description && (
                <p className="text-xs text-[var(--color-text-secondary)] mt-0.5 leading-relaxed">
                  {toast.description}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] p-0.5 rounded-[2px] transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
