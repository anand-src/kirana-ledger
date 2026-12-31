import React from 'react';

export interface BrandLogoProps {
  variant?: 'light' | 'dark' | 'on-green';
  size?: 'sm' | 'md' | 'lg';
  showSubtitle?: boolean;
  className?: string;
}

/**
 * Kirana Ledger Brand Identity:
 * A clean, compact, professional retail/ledger symbol
 * combining a shopping bag / storefront ledger notebook motif.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'dark',
  size = 'md',
  showSubtitle = true,
  className = '',
}) => {
  const isDark = variant === 'dark';
  const isOnGreen = variant === 'on-green';

  const iconSizes = {
    sm: 'w-7 h-7 p-1.5',
    md: 'w-8 h-8 p-1.5',
    lg: 'w-10 h-10 p-2',
  };

  const titleSizes = {
    sm: 'text-sm',
    md: 'text-base',
    lg: 'text-lg',
  };

  const subtitleSizes = {
    sm: 'text-[10px]',
    md: 'text-xs',
    lg: 'text-xs',
  };

  return (
    <div className={`flex items-center gap-2.5 select-none ${className}`}>
      {/* Retail Ledger Monogram Icon */}
      <div
        className={`rounded-lg flex items-center justify-center shrink-0 transition-transform ${iconSizes[size]} ${
          isOnGreen
            ? 'bg-white/15 text-white border border-white/20'
            : isDark
              ? 'bg-[#145A43] text-white shadow-xs'
              : 'bg-white text-[#145A43] border border-[#DDE6DF]'
        }`}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-full h-full"
        >
          {/* Outer Storefront / Retail Bag Silhouette */}
          <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
          <line x1="3" y1="6" x2="21" y2="6" />
          {/* Ledger / Receipt lines inside */}
          <path d="M9 10h6" />
          <path d="M9 14h6" />
          <path d="M9 18h3" />
        </svg>
      </div>

      {/* Brand Text Hierarchy */}
      <div className="min-w-0">
        <div
          className={`font-bold tracking-tight leading-tight ${titleSizes[size]} ${
            isOnGreen
              ? 'text-white'
              : isDark
                ? 'text-[#17221D]'
                : 'text-white'
          }`}
        >
          Kirana Ledger
        </div>
        {showSubtitle && (
          <div
            className={`font-medium tracking-normal leading-none mt-0.5 ${subtitleSizes[size]} ${
              isOnGreen
                ? 'text-white/70'
                : isDark
                  ? 'text-[#69766F]'
                  : 'text-white/80'
            }`}
          >
            Retail Management
          </div>
        )}
      </div>
    </div>
  );
};
