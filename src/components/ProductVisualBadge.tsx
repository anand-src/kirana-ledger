import React from 'react';
import {
  BookOpen,
  Coffee,
  Droplets,
  Milk,
  PackageCheck,
  Wheat,
} from 'lucide-react';
import { ProductCategory } from '../types';

interface ProductVisualBadgeProps {
  category: ProductCategory;
  name?: string;
  size?: 'sm' | 'md' | 'lg';
}

const CATEGORY_STYLES: Record<
  ProductCategory,
  {
    bg: string;
    border: string;
    iconColor: string;
    code: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  'Grains & Pulses': {
    bg: 'bg-amber-50/80',
    border: 'border-amber-200',
    iconColor: 'text-amber-800',
    code: 'GRN',
    Icon: Wheat,
  },
  'Dairy & Bakery': {
    bg: 'bg-sky-50/80',
    border: 'border-sky-200',
    iconColor: 'text-sky-700',
    code: 'DRY',
    Icon: Milk,
  },
  'Cooking Oil & Spices': {
    bg: 'bg-yellow-50/80',
    border: 'border-yellow-200',
    iconColor: 'text-yellow-800',
    code: 'OIL',
    Icon: Droplets,
  },
  'Snacks & Beverages': {
    bg: 'bg-orange-50/80',
    border: 'border-orange-200',
    iconColor: 'text-orange-700',
    code: 'SNK',
    Icon: Coffee,
  },
  'Household & Personal Care': {
    bg: 'bg-slate-100',
    border: 'border-slate-300',
    iconColor: 'text-slate-700',
    code: 'HPC',
    Icon: PackageCheck,
  },
  'Stationery & Misc': {
    bg: 'bg-emerald-50/80',
    border: 'border-emerald-200',
    iconColor: 'text-emerald-800',
    code: 'MSC',
    Icon: BookOpen,
  },
};

export const ProductVisualBadge: React.FC<ProductVisualBadgeProps> = ({
  category,
  size = 'md',
}) => {
  const style = CATEGORY_STYLES[category] || CATEGORY_STYLES['Grains & Pulses'];
  const Icon = style.Icon;

  if (size === 'sm') {
    return (
      <div
        className={`w-7 h-7 rounded-[2px] border ${style.bg} ${style.border} flex items-center justify-center shrink-0`}
      >
        <Icon className={`w-3.5 h-3.5 ${style.iconColor}`} />
      </div>
    );
  }

  if (size === 'lg') {
    return (
      <div
        className={`w-full h-11 px-2.5 rounded-[2px] border ${style.bg} ${style.border} flex items-center justify-between`}
      >
        <Icon className={`w-4 h-4 ${style.iconColor} shrink-0`} />
        <span className={`font-mono text-[10px] font-bold tracking-wider ${style.iconColor}`}>
          {style.code}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`w-8 h-8 rounded-[2px] border ${style.bg} ${style.border} flex items-center justify-center shrink-0`}
    >
      <Icon className={`w-4 h-4 ${style.iconColor}`} />
    </div>
  );
};
