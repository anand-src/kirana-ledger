import { ProductUnit } from '../types';

/**
 * Money & Fixed-Precision Quantity Utilities
 *
 * Monetary Rule:
 * - All monetary values are stored and calculated as integer paise (1 INR = 100 paise).
 *
 * Quantity Rule:
 * - Discrete units ('piece', 'packet', 'box') only allow whole numbers (integers).
 * - Weight & liquid units ('kg', 'litre') allow fractional quantities up to 3 decimal places
 *   (milli-unit precision: 1 unit = 1000 milli-units, e.g., 0.250 kg = 250 milli-units).
 */

export const MILLI_SCALE = 1000;

export function allowsFractionalQuantity(unit: ProductUnit): boolean {
  return unit === 'kg' || unit === 'litre';
}

export function getUnitStep(unit: ProductUnit): number {
  return allowsFractionalQuantity(unit) ? 0.25 : 1;
}

export function getUnitShortLabel(unit: ProductUnit): string {
  switch (unit) {
    case 'packet':
      return 'pkt';
    case 'piece':
      return 'pc';
    case 'kg':
      return 'kg';
    case 'litre':
      return 'L';
    case 'box':
      return 'box';
  }
}

/**
 * Converts a quantity number into integer milli-units (e.g., 1.25 -> 1250)
 * to eliminate IEEE-754 floating-point drift during stock math.
 */
export function toMilliUnits(quantity: number): number {
  if (!Number.isFinite(quantity)) return 0;
  return Math.round(quantity * MILLI_SCALE);
}

/**
 * Converts integer milli-units back to fixed-precision decimal number (max 3 decimals).
 */
export function fromMilliUnits(milli: number): number {
  return Math.round(milli) / MILLI_SCALE;
}

/**
 * Normalizes a quantity according to its unit rules.
 */
export function normalizeQuantity(quantity: number, unit: ProductUnit): number {
  if (!Number.isFinite(quantity)) return 0;
  if (!allowsFractionalQuantity(unit)) {
    return Math.round(quantity);
  }
  return fromMilliUnits(toMilliUnits(quantity));
}

/**
 * Safely adds or subtracts two quantities using integer milli-unit arithmetic.
 */
export function addQuantities(a: number, b: number, unit: ProductUnit): number {
  const sumMilli = toMilliUnits(a) + toMilliUnits(b);
  return normalizeQuantity(fromMilliUnits(sumMilli), unit);
}

export function subtractQuantities(a: number, b: number, unit: ProductUnit): number {
  const diffMilli = toMilliUnits(a) - toMilliUnits(b);
  return normalizeQuantity(fromMilliUnits(diffMilli), unit);
}

/**
 * Validates a quantity for a given unit.
 * allowZero = true for stock balances and thresholds; allowZero = false for POS cart quantities.
 */
export function validateQuantity(
  value: number,
  unit: ProductUnit,
  options: { allowZero?: boolean; fieldName?: string } = {}
): { valid: boolean; normalized: number; error?: string } {
  const { allowZero = false, fieldName = 'Quantity' } = options;

  if (typeof value !== 'number' || !Number.isFinite(value) || Number.isNaN(value)) {
    return { valid: false, normalized: 0, error: `${fieldName} must be a valid number.` };
  }

  if (allowZero ? value < 0 : value <= 0) {
    return {
      valid: false,
      normalized: 0,
      error: `${fieldName} must be ${allowZero ? 'zero or greater' : 'greater than zero'}.`,
    };
  }

  if (!allowsFractionalQuantity(unit)) {
    // Must be a whole number (within tiny epsilon for float safety)
    if (Math.abs(value - Math.round(value)) > 1e-6) {
      return {
        valid: false,
        normalized: Math.round(value),
        error: `${fieldName} for "${unit}" must be a whole number (no decimals).`,
      };
    }
    return { valid: true, normalized: Math.round(value) };
  }

  // Fractional unit ('kg' or 'litre'): allow up to 3 decimal places
  const scaled = value * MILLI_SCALE;
  if (Math.abs(scaled - Math.round(scaled)) > 1e-4) {
    return {
      valid: false,
      normalized: fromMilliUnits(Math.round(scaled)),
      error: `${fieldName} for "${unit}" can have at most 3 decimal places (e.g. 0.25 or 0.125).`,
    };
  }

  const normalized = fromMilliUnits(Math.round(scaled));
  if (!allowZero && normalized <= 0) {
    return {
      valid: false,
      normalized: 0,
      error: `${fieldName} must be at least 0.001 ${unit}.`,
    };
  }

  return { valid: true, normalized };
}

/**
 * Formats a quantity cleanly with up to 3 decimals for kg/litre and 0 decimals for whole units.
 */
export function formatQuantity(quantity: number, unit?: ProductUnit): string {
  if (!Number.isFinite(quantity)) return '0';
  const normalized = unit ? normalizeQuantity(quantity, unit) : Math.round(quantity * MILLI_SCALE) / MILLI_SCALE;
  const formatted = Number.isInteger(normalized)
    ? normalized.toString()
    : normalized.toFixed(3).replace(/\.?0+$/, '');
  return unit ? `${formatted} ${getUnitShortLabel(unit)}` : formatted;
}

/**
 * Converts a user-entered INR Rupee number or string into integer paise.
 */
export function rupeesToPaise(rupeesInput: string | number): {
  valid: boolean;
  paise: number;
  error?: string;
} {
  const num = typeof rupeesInput === 'string' ? Number(rupeesInput.trim()) : rupeesInput;
  if (typeof rupeesInput === 'string' && rupeesInput.trim() === '') {
    return { valid: false, paise: 0, error: 'Amount is required.' };
  }
  if (!Number.isFinite(num) || Number.isNaN(num)) {
    return { valid: false, paise: 0, error: 'Amount must be a valid number.' };
  }
  if (num < 0) {
    return { valid: false, paise: 0, error: 'Amount cannot be negative.' };
  }
  // Check at most 2 decimal places
  const scaled = num * 100;
  if (Math.abs(scaled - Math.round(scaled)) > 1e-4) {
    return { valid: false, paise: Math.round(scaled), error: 'Amount can have at most 2 decimal places (paise).' };
  }
  return { valid: true, paise: Math.round(scaled) };
}

/**
 * Converts integer paise to decimal Rupees (e.g. for pre-filling form inputs).
 */
export function paiseToRupees(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return Math.round(paise) / 100;
}

/**
 * Computes line total or line cost in integer paise from unit price/cost (paise) and quantity.
 * Formula: Math.round((unitPaise * quantityMilli) / 1000)
 */
export function calculateLineAmountPaise(unitAmountPaise: number, quantity: number): number {
  const qtyMilli = toMilliUnits(quantity);
  return Math.round((Math.round(unitAmountPaise) * qtyMilli) / MILLI_SCALE);
}

/**
 * Formats integer paise into Indian Rupee currency string (e.g. ₹1,240.50 or ₹1,240).
 */
export function formatINR(paise: number, options: { showDecimalsIfZero?: boolean } = {}): string {
  if (!Number.isFinite(paise)) return '₹0';
  const isNegative = paise < 0;
  const absRupees = Math.abs(Math.round(paise)) / 100;
  const hasPaise = Math.abs(Math.round(paise)) % 100 !== 0;
  const showDecimals = options.showDecimalsIfZero || hasPaise;

  const formatted = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(absRupees);

  return isNegative ? `-${formatted}` : formatted;
}

/**
 * Validates an optional Indian 10-digit mobile number (allows optional +91 or 91 prefix or spaces).
 */
export function validateIndianMobileNumber(input: string): {
  valid: boolean;
  cleaned10Digit: string;
  error?: string;
} {
  const trimmed = input.trim();
  if (!trimmed) {
    return { valid: true, cleaned10Digit: '' };
  }

  // Strip spaces, dashes, parentheses
  let digits = trimmed.replace(/[\s\-()]/g, '');
  if (digits.startsWith('+91')) {
    digits = digits.slice(3);
  } else if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  if (!/^[6-9]\d{9}$/.test(digits)) {
    return {
      valid: false,
      cleaned10Digit: digits,
      error: 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.',
    };
  }

  return { valid: true, cleaned10Digit: digits };
}
