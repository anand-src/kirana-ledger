import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'subtle' | 'danger' | 'warning' | 'ghost';
export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

/**
 * Strict CTA Prominence Hierarchy:
 * - primary: High-contrast forest green (#14532D) reserved strictly for the single primary action per view.
 * - secondary: Crisp white surface with slate border for secondary actions (Export, Print, Copy, Cancel).
 * - subtle: Soft tinted green for contextual inline actions (Restock, Adjust, View Receipt).
 * - danger: Reserved for destructive / reversal actions.
 */
const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] text-white border border-transparent',
  secondary:
    'bg-[var(--color-surface)] hover:bg-[var(--color-bg-subtle)] text-[var(--color-text-primary)] border border-[var(--color-border-strong)]',
  subtle:
    'bg-[var(--color-primary-subtle)] hover:bg-emerald-100/80 text-[var(--color-primary)] border border-[var(--color-primary-border)]',
  danger:
    'bg-[var(--color-danger-bg)] hover:bg-red-100 text-[var(--color-danger)] border border-red-200',
  warning:
    'bg-[var(--color-warning-bg)] hover:bg-amber-200/70 text-amber-950 border border-amber-300',
  ghost:
    'bg-transparent hover:bg-[var(--color-bg-subtle)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] border border-transparent',
};

/**
 * Spatial & Touch Target Math with Cohesive Architectural Ledger Radii (rounded-[3px]):
 * Horizontal padding ≈ 2x vertical padding; minimum interactive height >= 36px (sm) / >= 40px (md) / >= 46px (lg).
 */
const BUTTON_SIZES: Record<ButtonSize, string> = {
  xs: 'min-h-[32px] px-2.5 py-1 text-xs rounded-md gap-1.5',
  sm: 'min-h-[38px] px-3.5 py-1.5 text-xs rounded-lg gap-1.5',
  md: 'min-h-[42px] px-4 py-2 text-xs sm:text-sm rounded-lg gap-2',
  lg: 'min-h-[46px] px-5 py-2.5 text-sm sm:text-base rounded-lg gap-2.5',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className = '',
  disabled,
  children,
  ...rest
}) => {
  return (
    <button
      disabled={disabled}
      className={`inline-flex items-center justify-center font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)] ${
        disabled
          ? 'bg-slate-200/80 text-slate-400 border border-slate-200 cursor-not-allowed shadow-none'
          : BUTTON_VARIANTS[variant]
      } ${BUTTON_SIZES[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};

export interface SurfaceCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

/**
 * Single-elevation surface with a crisp border and consistent 12px radius.
 */
export const SurfaceCard: React.FC<SurfaceCardProps> = ({
  className = '',
  children,
  ...rest
}) => {
  return (
    <div
      className={`bg-[var(--color-surface)] border border-[var(--color-border)] rounded-xl ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
};

export interface FieldLabelProps {
  htmlFor?: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}

export const FieldLabel: React.FC<FieldLabelProps> = ({
  htmlFor,
  required,
  hint,
  children,
}) => {
  return (
    <div className="flex items-baseline justify-between gap-2 mb-1.5">
      <label
        htmlFor={htmlFor}
        className="block text-xs font-semibold text-[var(--color-text-primary)]"
      >
        {children}
        {required && <span className="text-[var(--color-danger)] ml-0.5">*</span>}
      </label>
      {hint && <span className="text-[11px] text-[var(--color-text-secondary)]">{hint}</span>}
    </div>
  );
};

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  mono?: boolean;
  subtleBg?: boolean;
  hasError?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ mono = false, subtleBg = false, hasError = false, className = '', ...rest }, ref) => {
    return (
      <input
        ref={ref}
        className={`w-full min-h-[42px] px-3.5 py-2 text-sm rounded-lg border transition-colors duration-150 focus:outline-none ${
          mono ? 'font-mono tabular-nums' : ''
        } ${
          subtleBg
            ? 'bg-[var(--color-bg-main)] focus:bg-[var(--color-surface)]'
            : 'bg-[var(--color-surface)]'
        } ${
          hasError
            ? 'border-[var(--color-danger)] text-[var(--color-danger)] focus:border-[var(--color-danger)]'
            : 'border-[var(--color-border-strong)] text-[var(--color-text-primary)] focus:border-[var(--color-primary)]'
        } disabled:bg-[var(--color-bg-main)] disabled:text-[var(--color-text-secondary)] disabled:cursor-not-allowed ${className}`}
        {...rest}
      />
    );
  }
);
Input.displayName = 'Input';

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  subtleBg?: boolean;
}

export const Select: React.FC<SelectProps> = ({
  subtleBg = false,
  className = '',
  children,
  ...rest
}) => {
  return (
    <select
      className={`w-full min-h-[42px] px-3 py-2 text-sm rounded-lg border border-[var(--color-border-strong)] text-[var(--color-text-primary)] transition-colors duration-150 focus:outline-none focus:border-[var(--color-primary)] ${
        subtleBg ? 'bg-[var(--color-bg-main)] focus:bg-[var(--color-surface)]' : 'bg-[var(--color-surface)]'
      } disabled:bg-[var(--color-bg-main)] disabled:text-[var(--color-text-secondary)] disabled:cursor-not-allowed ${className}`}
      {...rest}
    >
      {children}
    </select>
  );
};

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
}) => {
  return (
    <div className="p-10 sm:p-12 text-center">
      {icon && <div className="flex justify-center mb-3 text-slate-300">{icon}</div>}
      <p className="font-display text-sm font-bold text-[var(--color-text-primary)]">{title}</p>
      <p className="text-xs text-[var(--color-text-secondary)] mt-1 max-w-md mx-auto leading-relaxed">
        {description}
      </p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
};
