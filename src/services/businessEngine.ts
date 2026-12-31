import {
  DukaanStoreData,
  Expense,
  ExpenseCategory,
  FinancialReportSummary,
  PaymentMethod,
  Product,
  ProductCategory,
  ProductUnit,
  Sale,
  SaleItem,
  ShopSettings,
  StockAdjustment,
  StockAdjustmentReason,
} from '../types';
import {
  enumerateDateKeys,
  formatShortDayLabel,
  getTodayDateKey,
  isDateKeyInRange,
  toLocalDateKey,
} from '../utils/dateUtils';
import {
  addQuantities,
  calculateLineAmountPaise,
  normalizeQuantity,
  subtractQuantities,
  toMilliUnits,
  validateIndianMobileNumber,
  validateQuantity,
} from '../utils/moneyAndQuantity';

export interface OperationResult<T = DukaanStoreData> {
  success: boolean;
  data?: T;
  error?: string;
}

export interface ProductInput {
  name: string;
  sku?: string;
  category: ProductCategory;
  unit: ProductUnit;
  costPaise: number;
  pricePaise: number;
  stock: number;
  lowStockThreshold: number;
}

export interface CartCheckoutItemInput {
  productId: string;
  quantity: number;
}

export interface CheckoutInput {
  items: CartCheckoutItemInput[];
  paymentMethod: PaymentMethod;
  customerPhone?: string;
  customerName?: string;
}

export interface ExpenseInput {
  title: string;
  category: ExpenseCategory;
  amountPaise: number;
  expenseDate: string;
  notes?: string;
}

/**
 * Checks whether a product is referenced by any historical sale or stock adjustment.
 * Products with history cannot be permanently deleted and must be archived instead.
 */
export function hasProductHistory(state: DukaanStoreData, productId: string): {
  hasHistory: boolean;
  saleCount: number;
  adjustmentCount: number;
} {
  const saleCount = state.sales.filter((s) => s.items.some((i) => i.productId === productId)).length;
  const adjustmentCount = state.stockAdjustments.filter((a) => a.productId === productId).length;
  return {
    hasHistory: saleCount > 0 || adjustmentCount > 0,
    saleCount,
    adjustmentCount,
  };
}

/**
 * Validates and adds a new product. Prevents negative prices, invalid unit quantities, and duplicate SKUs.
 */
export function addProduct(
  state: DukaanStoreData,
  input: ProductInput,
  now: Date = new Date()
): OperationResult<{ state: DukaanStoreData; product: Product }> {
  const trimmedName = input.name.trim();
  if (!trimmedName) {
    return { success: false, error: 'Product name is required.' };
  }

  const trimmedSku = input.sku?.trim() || undefined;
  if (trimmedSku) {
    const duplicateSku = state.products.find(
      (p) => p.sku && p.sku.toLowerCase() === trimmedSku.toLowerCase()
    );
    if (duplicateSku) {
      return {
        success: false,
        error: `SKU / Barcode "${trimmedSku}" is already assigned to "${duplicateSku.name}".`,
      };
    }
  }

  if (!Number.isFinite(input.costPaise) || input.costPaise < 0) {
    return { success: false, error: 'Purchase cost cannot be negative.' };
  }
  if (!Number.isFinite(input.pricePaise) || input.pricePaise < 0) {
    return { success: false, error: 'Selling price cannot be negative.' };
  }

  const stockCheck = validateQuantity(input.stock, input.unit, {
    allowZero: true,
    fieldName: 'Opening stock quantity',
  });
  if (!stockCheck.valid) {
    return { success: false, error: stockCheck.error };
  }

  const thresholdCheck = validateQuantity(input.lowStockThreshold, input.unit, {
    allowZero: true,
    fieldName: 'Low-stock threshold',
  });
  if (!thresholdCheck.valid) {
    return { success: false, error: thresholdCheck.error };
  }

  const timestamp = now.toISOString();
  const newProduct: Product = {
    id: `prod-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
    name: trimmedName,
    sku: trimmedSku,
    category: input.category,
    unit: input.unit,
    costPaise: Math.round(input.costPaise),
    pricePaise: Math.round(input.pricePaise),
    stock: stockCheck.normalized,
    lowStockThreshold: thresholdCheck.normalized,
    isArchived: false,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  const nextAdjustments = [...state.stockAdjustments];
  if (newProduct.stock > 0) {
    nextAdjustments.unshift({
      id: `adj-${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`,
      productId: newProduct.id,
      productName: newProduct.name,
      unit: newProduct.unit,
      previousStock: 0,
      newStock: newProduct.stock,
      delta: newProduct.stock,
      reason: 'Initial Stock',
      notes: 'Opening stock recorded on product creation',
      timestamp,
    });
  }

  const nextState: DukaanStoreData = {
    ...state,
    products: [newProduct, ...state.products],
    stockAdjustments: nextAdjustments,
  };

  return { success: true, data: { state: nextState, product: newProduct } };
}

/**
 * Updates an existing product's metadata, pricing, unit, or threshold.
 * Note: Changing unit from fractional (kg/litre) to discrete (piece/packet/box) is blocked if current stock is fractional.
 */
export function updateProduct(
  state: DukaanStoreData,
  productId: string,
  input: Omit<ProductInput, 'stock'>,
  now: Date = new Date()
): OperationResult<{ state: DukaanStoreData; product: Product }> {
  const existing = state.products.find((p) => p.id === productId);
  if (!existing) {
    return { success: false, error: 'Product not found.' };
  }

  const trimmedName = input.name.trim();
  if (!trimmedName) {
    return { success: false, error: 'Product name is required.' };
  }

  const trimmedSku = input.sku?.trim() || undefined;
  if (trimmedSku) {
    const duplicateSku = state.products.find(
      (p) => p.id !== productId && p.sku && p.sku.toLowerCase() === trimmedSku.toLowerCase()
    );
    if (duplicateSku) {
      return {
        success: false,
        error: `SKU / Barcode "${trimmedSku}" is already used by "${duplicateSku.name}".`,
      };
    }
  }

  if (!Number.isFinite(input.costPaise) || input.costPaise < 0) {
    return { success: false, error: 'Purchase cost cannot be negative.' };
  }
  if (!Number.isFinite(input.pricePaise) || input.pricePaise < 0) {
    return { success: false, error: 'Selling price cannot be negative.' };
  }

  // Verify existing stock is compatible with the selected unit
  const currentStockValidation = validateQuantity(existing.stock, input.unit, {
    allowZero: true,
    fieldName: 'Current stock for new unit',
  });
  if (!currentStockValidation.valid) {
    return {
      success: false,
      error: `Cannot change unit to "${input.unit}" while current stock (${existing.stock}) has fractional decimals. Adjust stock to a whole number first.`,
    };
  }

  const thresholdCheck = validateQuantity(input.lowStockThreshold, input.unit, {
    allowZero: true,
    fieldName: 'Low-stock threshold',
  });
  if (!thresholdCheck.valid) {
    return { success: false, error: thresholdCheck.error };
  }

  const updatedProduct: Product = {
    ...existing,
    name: trimmedName,
    sku: trimmedSku,
    category: input.category,
    unit: input.unit,
    costPaise: Math.round(input.costPaise),
    pricePaise: Math.round(input.pricePaise),
    stock: currentStockValidation.normalized,
    lowStockThreshold: thresholdCheck.normalized,
    updatedAt: now.toISOString(),
  };

  const nextState: DukaanStoreData = {
    ...state,
    products: state.products.map((p) => (p.id === productId ? updatedProduct : p)),
  };

  return { success: true, data: { state: nextState, product: updatedProduct } };
}

/**
 * Archives or restores a product. Archived products are hidden from active POS sales
 * but preserved in historical sales, stock history, and reports.
 */
export function setProductArchived(
  state: DukaanStoreData,
  productId: string,
  isArchived: boolean,
  now: Date = new Date()
): OperationResult<{ state: DukaanStoreData; product: Product }> {
  const existing = state.products.find((p) => p.id === productId);
  if (!existing) {
    return { success: false, error: 'Product not found.' };
  }

  const updatedProduct: Product = {
    ...existing,
    isArchived,
    updatedAt: now.toISOString(),
  };

  return {
    success: true,
    data: {
      state: {
        ...state,
        products: state.products.map((p) => (p.id === productId ? updatedProduct : p)),
      },
      product: updatedProduct,
    },
  };
}

/**
 * Permanently deletes a product ONLY when it has zero historical sales and zero manual stock adjustments.
 * If referenced by historical records, blocks permanent deletion and directs the user to archive it.
 */
export function deleteProductSafely(
  state: DukaanStoreData,
  productId: string
): OperationResult<DukaanStoreData> {
  const existing = state.products.find((p) => p.id === productId);
  if (!existing) {
    return { success: false, error: 'Product not found.' };
  }

  const history = hasProductHistory(state, productId);
  // Note: If the only stock adjustment is a single 'Initial Stock' entry and there are 0 sales,
  // check if any non-initial adjustment or sale exists:
  const hasSales = history.saleCount > 0;
  const hasManualAdjustments = state.stockAdjustments.some(
    (a) => a.productId === productId && a.reason !== 'Initial Stock'
  );

  if (hasSales || hasManualAdjustments) {
    return {
      success: false,
      error: `"${existing.name}" is referenced in historical sales or stock adjustments and cannot be permanently deleted. Please archive it instead to preserve historical reports.`,
    };
  }

  return {
    success: true,
    data: {
      ...state,
      products: state.products.filter((p) => p.id !== productId),
      stockAdjustments: state.stockAdjustments.filter((a) => a.productId !== productId),
    },
  };
}

/**
 * Adjusts product stock by a signed delta or to an exact new stock level, requiring a valid reason.
 */
export function adjustProductStock(
  state: DukaanStoreData,
  params: {
    productId: string;
    newStock: number;
    reason: StockAdjustmentReason;
    notes?: string;
  },
  now: Date = new Date()
): OperationResult<{ state: DukaanStoreData; adjustment: StockAdjustment; product: Product }> {
  const product = state.products.find((p) => p.id === params.productId);
  if (!product) {
    return { success: false, error: 'Product not found.' };
  }

  if (!params.reason) {
    return { success: false, error: 'Stock adjustment reason is required.' };
  }

  const stockCheck = validateQuantity(params.newStock, product.unit, {
    allowZero: true,
    fieldName: 'New stock quantity',
  });
  if (!stockCheck.valid) {
    return { success: false, error: stockCheck.error };
  }

  const newStockNormalized = stockCheck.normalized;
  const delta = subtractQuantities(newStockNormalized, product.stock, product.unit);

  if (toMilliUnits(delta) === 0) {
    return {
      success: false,
      error: 'New stock quantity is identical to current stock. Enter a different quantity.',
    };
  }

  const timestamp = now.toISOString();
  const updatedProduct: Product = {
    ...product,
    stock: newStockNormalized,
    updatedAt: timestamp,
  };

  const adjustment: StockAdjustment = {
    id: `adj-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
    productId: product.id,
    productName: product.name,
    unit: product.unit,
    previousStock: product.stock,
    newStock: newStockNormalized,
    delta,
    reason: params.reason,
    notes: params.notes?.trim() || undefined,
    timestamp,
  };

  return {
    success: true,
    data: {
      state: {
        ...state,
        products: state.products.map((p) => (p.id === product.id ? updatedProduct : p)),
        stockAdjustments: [adjustment, ...state.stockAdjustments],
      },
      adjustment,
      product: updatedProduct,
    },
  };
}

/**
 * All-or-Nothing POS Checkout Operation.
 * - Revalidates every item against current product stock and active (non-archived) status.
 * - Aggregates duplicate product lines in the cart before checking stock so split lines cannot oversell.
 * - Validates fractional vs whole-number quantity rules per unit.
 * - Validates optional 10-digit Indian mobile number.
 * - Deducts stock and saves historical cost snapshots only when the entire cart succeeds.
 */
export function processSaleCheckout(
  state: DukaanStoreData,
  input: CheckoutInput,
  now: Date = new Date()
): OperationResult<{ state: DukaanStoreData; sale: Sale }> {
  if (!input.items || input.items.length === 0) {
    return { success: false, error: 'Cart is empty. Add at least one product to complete a sale.' };
  }

  if (!['Cash', 'UPI', 'Card'].includes(input.paymentMethod)) {
    return { success: false, error: 'Select a valid payment method (Cash, UPI, or Card).' };
  }

  const phoneValidation = validateIndianMobileNumber(input.customerPhone || '');
  if (!phoneValidation.valid) {
    return { success: false, error: phoneValidation.error };
  }

  // Merge any duplicate productIds in the cart input after validating each line
  const mergedOrder: string[] = [];
  const rawQtyMilliByProduct = new Map<string, number>();

  for (const line of input.items) {
    if (!line.productId) {
      return { success: false, error: 'Invalid product in cart.' };
    }
    if (typeof line.quantity !== 'number' || !Number.isFinite(line.quantity) || line.quantity <= 0) {
      return { success: false, error: 'Each cart item quantity must be greater than zero.' };
    }
    const productForLine = state.products.find((p) => p.id === line.productId);
    if (!productForLine) {
      return {
        success: false,
        error: 'One of the selected products no longer exists in inventory. Checkout aborted.',
      };
    }
    const lineCheck = validateQuantity(line.quantity, productForLine.unit, {
      allowZero: false,
      fieldName: `Quantity for "${productForLine.name}"`,
    });
    if (!lineCheck.valid) {
      return { success: false, error: lineCheck.error };
    }

    const lineMilli = toMilliUnits(lineCheck.normalized);
    if (!rawQtyMilliByProduct.has(line.productId)) {
      mergedOrder.push(line.productId);
      rawQtyMilliByProduct.set(line.productId, lineMilli);
    } else {
      const currentMilli = rawQtyMilliByProduct.get(line.productId)!;
      rawQtyMilliByProduct.set(line.productId, currentMilli + lineMilli);
    }
  }

  const saleItems: SaleItem[] = [];
  const updatedStockByProductId = new Map<string, number>();

  // Phase 1: Validate every merged cart item against stock and archive status before mutating state
  for (const productId of mergedOrder) {
    const product = state.products.find((p) => p.id === productId);
    if (!product) {
      return {
        success: false,
        error: `One of the selected products no longer exists in inventory. Checkout aborted.`,
      };
    }

    if (product.isArchived) {
      return {
        success: false,
        error: `"${product.name}" has been archived and cannot be sold. Remove it from the cart to proceed.`,
      };
    }

    const totalMilli = rawQtyMilliByProduct.get(productId)!;
    const requestedQty = normalizeQuantity(totalMilli / 1000, product.unit);

    if (totalMilli > toMilliUnits(product.stock)) {
      return {
        success: false,
        error: `Insufficient stock for "${product.name}". Available: ${product.stock} ${product.unit}, Requested: ${requestedQty} ${product.unit}.`,
      };
    }

    const remainingStock = subtractQuantities(product.stock, requestedQty, product.unit);
    updatedStockByProductId.set(product.id, remainingStock);

    const lineTotalPaise = calculateLineAmountPaise(product.pricePaise, requestedQty);
    const lineCostPaise = calculateLineAmountPaise(product.costPaise, requestedQty);

    saleItems.push({
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      unit: product.unit,
      quantity: requestedQty,
      unitCostPaise: product.costPaise,
      unitPricePaise: product.pricePaise,
      lineTotalPaise,
      lineCostPaise,
    });
  }

  // Phase 2: All items passed validation. Commit atomic update in memory.
  const totalRevenuePaise = saleItems.reduce((sum, item) => sum + item.lineTotalPaise, 0);
  const totalCogsPaise = saleItems.reduce((sum, item) => sum + item.lineCostPaise, 0);
  const grossProfitPaise = totalRevenuePaise - totalCogsPaise;

  const dateKeyCompact = getTodayDateKey(now).replace(/-/g, '');
  const prefix = `INV-${dateKeyCompact}-`;
  const existingIds = new Set(state.sales.map((s) => s.id));
  let maxSeq = 0;
  for (const s of state.sales) {
    if (s.id.startsWith(prefix)) {
      const numPart = Number(s.id.slice(prefix.length));
      if (Number.isFinite(numPart) && numPart > maxSeq) {
        maxSeq = numPart;
      }
    }
  }
  let nextSeq = maxSeq + 1;
  let invoiceId = `${prefix}${String(nextSeq).padStart(3, '0')}`;
  while (existingIds.has(invoiceId)) {
    nextSeq += 1;
    invoiceId = `${prefix}${String(nextSeq).padStart(3, '0')}`;
  }
  const timestamp = now.toISOString();

  const newSale: Sale = {
    id: invoiceId,
    items: saleItems,
    totalRevenuePaise,
    totalCogsPaise,
    grossProfitPaise,
    paymentMethod: input.paymentMethod,
    customerPhone: phoneValidation.cleaned10Digit || undefined,
    customerName: input.customerName?.trim() || undefined,
    status: 'COMPLETED',
    createdAt: timestamp,
  };

  const nextProducts = state.products.map((p) => {
    if (!updatedStockByProductId.has(p.id)) return p;
    return {
      ...p,
      stock: updatedStockByProductId.get(p.id)!,
      updatedAt: timestamp,
    };
  });

  const nextState: DukaanStoreData = {
    ...state,
    products: nextProducts,
    sales: [newSale, ...state.sales],
  };

  return { success: true, data: { state: nextState, sale: newSale } };
}

/**
 * Safely reverses a completed sale with a mandatory reason:
 * - Marks the sale as REVERSED (preserving the audit record).
 * - Restores the exact sold quantities back to each product's stock.
 * - Records a 'Sale Reversal' entry in stockAdjustments for each restored item.
 */
export function reverseSale(
  state: DukaanStoreData,
  saleId: string,
  reason: string,
  now: Date = new Date()
): OperationResult<{ state: DukaanStoreData; sale: Sale }> {
  const sale = state.sales.find((s) => s.id === saleId);
  if (!sale) {
    return { success: false, error: 'Sale transaction not found.' };
  }
  if (sale.status === 'REVERSED') {
    return { success: false, error: 'This sale has already been reversed.' };
  }

  const trimmedReason = reason.trim();
  if (!trimmedReason) {
    return { success: false, error: 'Please provide a reason for reversing this sale.' };
  }

  const timestamp = now.toISOString();
  const updatedSale: Sale = {
    ...sale,
    status: 'REVERSED',
    reversalReason: trimmedReason,
    reversedAt: timestamp,
  };

  const restoredQtyByProduct = new Map<string, number>();
  for (const item of sale.items) {
    const prev = restoredQtyByProduct.get(item.productId) || 0;
    restoredQtyByProduct.set(item.productId, prev + item.quantity);
  }

  const newAdjustments: StockAdjustment[] = [];
  const nextProducts = state.products.map((product) => {
    if (!restoredQtyByProduct.has(product.id)) return product;
    const restoreDelta = normalizeQuantity(restoredQtyByProduct.get(product.id)!, product.unit);
    const newStock = addQuantities(product.stock, restoreDelta, product.unit);

    newAdjustments.push({
      id: `adj-rev-${now.getTime()}-${product.id.slice(-4)}-${Math.random().toString(36).slice(2, 5)}`,
      productId: product.id,
      productName: product.name,
      unit: product.unit,
      previousStock: product.stock,
      newStock,
      delta: restoreDelta,
      reason: 'Sale Reversal',
      notes: `Restored from reversed receipt ${sale.id}: ${trimmedReason}`,
      timestamp,
    });

    return {
      ...product,
      stock: newStock,
      updatedAt: timestamp,
    };
  });

  const nextState: DukaanStoreData = {
    ...state,
    products: nextProducts,
    stockAdjustments: [...newAdjustments, ...state.stockAdjustments],
    sales: state.sales.map((s) => (s.id === saleId ? updatedSale : s)),
  };

  return { success: true, data: { state: nextState, sale: updatedSale } };
}

/**
 * Adds a validated operating expense.
 */
export function addExpense(
  state: DukaanStoreData,
  input: ExpenseInput,
  now: Date = new Date()
): OperationResult<{ state: DukaanStoreData; expense: Expense }> {
  const trimmedTitle = input.title.trim();
  if (!trimmedTitle) {
    return { success: false, error: 'Expense title is required.' };
  }
  if (!Number.isFinite(input.amountPaise) || input.amountPaise <= 0) {
    return { success: false, error: 'Expense amount must be greater than zero.' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.expenseDate)) {
    return { success: false, error: 'Select a valid expense date (YYYY-MM-DD).' };
  }

  const timestamp = now.toISOString();
  const expense: Expense = {
    id: `exp-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
    title: trimmedTitle,
    category: input.category,
    amountPaise: Math.round(input.amountPaise),
    expenseDate: input.expenseDate,
    notes: input.notes?.trim() || undefined,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  return {
    success: true,
    data: {
      state: {
        ...state,
        expenses: [expense, ...state.expenses],
      },
      expense,
    },
  };
}

export function updateExpense(
  state: DukaanStoreData,
  expenseId: string,
  input: ExpenseInput,
  now: Date = new Date()
): OperationResult<{ state: DukaanStoreData; expense: Expense }> {
  const existing = state.expenses.find((e) => e.id === expenseId);
  if (!existing) {
    return { success: false, error: 'Expense record not found.' };
  }
  const trimmedTitle = input.title.trim();
  if (!trimmedTitle) {
    return { success: false, error: 'Expense title is required.' };
  }
  if (!Number.isFinite(input.amountPaise) || input.amountPaise <= 0) {
    return { success: false, error: 'Expense amount must be greater than zero.' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.expenseDate)) {
    return { success: false, error: 'Select a valid expense date (YYYY-MM-DD).' };
  }

  const updated: Expense = {
    ...existing,
    title: trimmedTitle,
    category: input.category,
    amountPaise: Math.round(input.amountPaise),
    expenseDate: input.expenseDate,
    notes: input.notes?.trim() || undefined,
    updatedAt: now.toISOString(),
  };

  return {
    success: true,
    data: {
      state: {
        ...state,
        expenses: state.expenses.map((e) => (e.id === expenseId ? updated : e)),
      },
      expense: updated,
    },
  };
}

export function deleteExpense(
  state: DukaanStoreData,
  expenseId: string
): OperationResult<DukaanStoreData> {
  if (!state.expenses.some((e) => e.id === expenseId)) {
    return { success: false, error: 'Expense record not found.' };
  }
  return {
    success: true,
    data: {
      ...state,
      expenses: state.expenses.filter((e) => e.id !== expenseId),
    },
  };
}

export function updateShopSettings(
  state: DukaanStoreData,
  updates: Partial<ShopSettings>
): OperationResult<DukaanStoreData> {
  const shopName = updates.shopName !== undefined ? updates.shopName.trim() : state.settings.shopName;
  if (!shopName) {
    return { success: false, error: 'Shop name cannot be empty.' };
  }

  const threshold =
    updates.defaultLowStockThreshold !== undefined
      ? updates.defaultLowStockThreshold
      : state.settings.defaultLowStockThreshold;

  if (!Number.isFinite(threshold) || threshold < 0) {
    return { success: false, error: 'Default low-stock threshold must be zero or greater.' };
  }

  const nextSettings: ShopSettings = {
    ...state.settings,
    ...updates,
    shopName,
    defaultLowStockThreshold: Math.round(threshold),
    currency: 'INR',
  };

  return {
    success: true,
    data: {
      ...state,
      settings: nextSettings,
    },
  };
}

/**
 * Calculates financial summary for any inclusive [startDateKey, endDateKey] period (YYYY-MM-DD).
 * Strictly uses historical snapshotted unit costs stored on SaleItems, never current product costs.
 */
export function calculateFinancialReport(
  state: DukaanStoreData,
  startDateKey: string,
  endDateKey: string
): FinancialReportSummary {
  const salesInPeriod = state.sales.filter((sale) => {
    const saleDateKey = toLocalDateKey(sale.createdAt);
    return isDateKeyInRange(saleDateKey, startDateKey, endDateKey);
  });

  const completedSales = salesInPeriod.filter((s) => s.status === 'COMPLETED');
  const reversedSales = salesInPeriod.filter((s) => s.status === 'REVERSED');

  const expensesInPeriod = state.expenses.filter((expense) =>
    isDateKeyInRange(expense.expenseDate, startDateKey, endDateKey)
  );

  let salesRevenuePaise = 0;
  let costOfGoodsSoldPaise = 0;

  const paymentMethodBreakdown: Record<PaymentMethod, { count: number; totalPaise: number }> = {
    Cash: { count: 0, totalPaise: 0 },
    UPI: { count: 0, totalPaise: 0 },
    Card: { count: 0, totalPaise: 0 },
  };

  const productStatsMap = new Map<
    string,
    {
      productId: string;
      productName: string;
      unit: ProductUnit;
      quantityMilli: number;
      revenuePaise: number;
      costPaise: number;
    }
  >();

  for (const sale of completedSales) {
    salesRevenuePaise += sale.totalRevenuePaise;
    costOfGoodsSoldPaise += sale.totalCogsPaise;

    const method = sale.paymentMethod;
    if (paymentMethodBreakdown[method]) {
      paymentMethodBreakdown[method].count += 1;
      paymentMethodBreakdown[method].totalPaise += sale.totalRevenuePaise;
    }

    for (const item of sale.items) {
      const existing = productStatsMap.get(item.productId);
      const itemQtyMilli = toMilliUnits(item.quantity);
      if (existing) {
        existing.quantityMilli += itemQtyMilli;
        existing.revenuePaise += item.lineTotalPaise;
        existing.costPaise += item.lineCostPaise;
      } else {
        productStatsMap.set(item.productId, {
          productId: item.productId,
          productName: item.productName,
          unit: item.unit,
          quantityMilli: itemQtyMilli,
          revenuePaise: item.lineTotalPaise,
          costPaise: item.lineCostPaise,
        });
      }
    }
  }

  const grossProfitPaise = salesRevenuePaise - costOfGoodsSoldPaise;
  const recordedExpensesPaise = expensesInPeriod.reduce((sum, e) => sum + e.amountPaise, 0);
  const estimatedNetProfitPaise = grossProfitPaise - recordedExpensesPaise;

  const bestSellingProducts = Array.from(productStatsMap.values())
    .map((p) => ({
      productId: p.productId,
      productName: p.productName,
      unit: p.unit,
      quantitySold: normalizeQuantity(p.quantityMilli / 1000, p.unit),
      revenuePaise: p.revenuePaise,
      grossProfitPaise: p.revenuePaise - p.costPaise,
    }))
    .sort((a, b) => {
      if (b.quantitySold !== a.quantitySold) return b.quantitySold - a.quantitySold;
      return b.revenuePaise - a.revenuePaise;
    });

  const dateKeys = enumerateDateKeys(startDateKey, endDateKey);
  const dailyTrend = dateKeys.map((dateKey) => {
    const daySales = completedSales.filter((s) => toLocalDateKey(s.createdAt) === dateKey);
    const dayExpenses = expensesInPeriod.filter((e) => e.expenseDate === dateKey);
    const revenuePaise = daySales.reduce((sum, s) => sum + s.totalRevenuePaise, 0);
    const cogsPaise = daySales.reduce((sum, s) => sum + s.totalCogsPaise, 0);
    const expensePaise = dayExpenses.reduce((sum, e) => sum + e.amountPaise, 0);

    return {
      date: dateKey,
      label: formatShortDayLabel(dateKey),
      revenuePaise,
      grossProfitPaise: revenuePaise - cogsPaise,
      expensePaise,
      saleCount: daySales.length,
    };
  });

  return {
    startDate: startDateKey,
    endDate: endDateKey,
    salesRevenuePaise,
    costOfGoodsSoldPaise,
    grossProfitPaise,
    recordedExpensesPaise,
    estimatedNetProfitPaise,
    completedSaleCount: completedSales.length,
    reversedSaleCount: reversedSales.length,
    paymentMethodBreakdown,
    bestSellingProducts,
    dailyTrend,
  };
}

/**
 * Returns active (non-archived) products that are out of stock or at/below their low-stock threshold.
 */
export function getLowStockProducts(state: DukaanStoreData): Product[] {
  return state.products
    .filter((p) => !p.isArchived && toMilliUnits(p.stock) <= toMilliUnits(p.lowStockThreshold))
    .sort((a, b) => a.stock - b.stock);
}
