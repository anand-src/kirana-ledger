import React from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { Button } from './ui/Primitives';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  variant?: 'danger' | 'warning' | 'primary';
  onConfirm: () => void;
  onCancel: () => void;
  children?: React.ReactNode;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  variant = 'danger',
  onConfirm,
  onCancel,
  children,
}) => {
  if (!isOpen) return null;

  const iconStyles =
    variant === 'danger'
      ? 'bg-red-50 text-[var(--color-danger)] border-red-200'
      : variant === 'warning'
      ? 'bg-[var(--color-warning-bg)] text-[var(--color-warning)] border-amber-300'
      : 'bg-[var(--color-primary-subtle)] text-[var(--color-primary)] border-[var(--color-primary-border)]';

  const topAccent =
    variant === 'danger'
      ? 'border-t-[var(--color-danger)]'
      : variant === 'warning'
      ? 'border-t-[var(--color-warning)]'
      : 'border-t-[var(--color-primary)]';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-[1px]"
    >
      <div
        className={`bg-[var(--color-surface)] border border-[var(--color-border-strong)] border-t-2 ${topAccent} rounded-[3px] max-w-md w-full p-6`}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className={`w-9 h-9 rounded-[2px] border flex items-center justify-center shrink-0 ${iconStyles}`}
            >
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div>
              <h3
                id="confirm-dialog-title"
                className="font-display text-base font-bold text-[var(--color-text-primary)] leading-snug"
              >
                {title}
              </h3>
              <p className="text-xs text-[var(--color-text-secondary)] mt-1 leading-relaxed">
                {description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close dialog"
            className="text-slate-400 hover:text-[var(--color-text-primary)] p-1 rounded-[2px] hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {children && <div className="mt-4">{children}</div>}

        <div className="mt-6 pt-4 border-t border-[var(--color-border)] flex items-center justify-end gap-2.5">
          <Button type="button" variant="secondary" size="sm" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button type="button" variant={variant} size="sm" onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
};
