import type { Product, SaleItem } from '../types';
import type { OperationResult } from './businessEngine';

// A synchronous lock covers two clicks in the same React render.
export function createWriteLock() {
  let pending = false;
  return async function run<T>(
    action: () => Promise<OperationResult<T>>,
    onPending: (value: boolean) => void
  ): Promise<OperationResult<T>> {
    if (pending) return { success: false, error: 'A save is already in progress.' };
    pending = true;
    try {
      onPending(true);
      return await action();
    } finally {
      pending = false;
      onPending(false);
    }
  };
}

export function checkProduct(current: Record<string, unknown> | undefined, original: Product) {
  if (!current || current.stock !== original.stock || current.updatedAtIso !== original.updatedAt) {
    throw new Error('Product changed. Review the latest stock before saving.');
  }
}

export function checkQuote(product: Product, quotedItems: SaleItem[]) {
  const quoted = quotedItems.find((item) => item.productId === product.id);
  if (!quoted || quoted.unitPricePaise !== product.pricePaise || quoted.unit !== product.unit) {
    throw new Error('Price or unit changed. Review the updated bill before checkout.');
  }
}
