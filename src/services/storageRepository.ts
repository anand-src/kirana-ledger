import {
  createDefaultSettings,
  createEmptyStoreData,
  createSeedData,
  CURRENT_SCHEMA_VERSION,
  isLegacyAutoSeededStore,
} from '../data/seedData';
import {
  DukaanStoreData,
  Expense,
  Product,
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
  Sale,
  ShopSettings,
  StockAdjustment,
} from '../types';
import { normalizeQuantity } from '../utils/moneyAndQuantity';

export const STORAGE_KEY = 'dukaandesk_store_v1';

export interface StorageBackend {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

class InMemoryStorageBackend implements StorageBackend {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

function getDefaultBackend(): StorageBackend {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return new InMemoryStorageBackend();
}

/**
 * Validates and sanitizes parsed JSON from storage so malformed or corrupted entries
 * never crash the application.
 */
export function sanitizeLoadedStoreData(raw: unknown): {
  valid: boolean;
  data: DukaanStoreData | null;
  recoveredWarning?: string;
} {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, data: null, recoveredWarning: 'Stored data was not a valid JSON object.' };
  }

  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.products) || !Array.isArray(obj.sales) || !Array.isArray(obj.expenses)) {
    return {
      valid: false,
      data: null,
      recoveredWarning: 'Stored data was missing required collections (products, sales, or expenses).',
    };
  }

  const validUnits = new Set(PRODUCT_UNITS.map((u) => u.value));
  const validCategories = new Set(PRODUCT_CATEGORIES);

  const products: Product[] = [];
  for (const item of obj.products) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    if (typeof p.id !== 'string' || typeof p.name !== 'string' || !p.name.trim()) continue;

    const unit = validUnits.has(p.unit as any) ? (p.unit as Product['unit']) : 'packet';
    const category = validCategories.has(p.category as any)
      ? (p.category as Product['category'])
      : 'Grains & Pulses';
    const costPaise = typeof p.costPaise === 'number' && Number.isFinite(p.costPaise) && p.costPaise >= 0
      ? Math.round(p.costPaise)
      : 0;
    const pricePaise = typeof p.pricePaise === 'number' && Number.isFinite(p.pricePaise) && p.pricePaise >= 0
      ? Math.round(p.pricePaise)
      : 0;
    const rawStock = typeof p.stock === 'number' && Number.isFinite(p.stock) && p.stock >= 0 ? p.stock : 0;
    const rawThreshold =
      typeof p.lowStockThreshold === 'number' && Number.isFinite(p.lowStockThreshold) && p.lowStockThreshold >= 0
        ? p.lowStockThreshold
        : 5;

    products.push({
      id: p.id,
      name: p.name.trim(),
      sku: typeof p.sku === 'string' && p.sku.trim() ? p.sku.trim() : undefined,
      category,
      unit,
      costPaise,
      pricePaise,
      stock: normalizeQuantity(rawStock, unit),
      lowStockThreshold: normalizeQuantity(rawThreshold, unit),
      isArchived: Boolean(p.isArchived),
      createdAt: typeof p.createdAt === 'string' ? p.createdAt : new Date().toISOString(),
      updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : new Date().toISOString(),
    });
  }

  const stockAdjustments: StockAdjustment[] = Array.isArray(obj.stockAdjustments)
    ? obj.stockAdjustments
        .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object' && typeof (a as any).id === 'string'))
        .map((a) => ({
          id: String(a.id),
          productId: String(a.productId || ''),
          productName: String(a.productName || 'Product'),
          unit: validUnits.has(a.unit as any) ? (a.unit as Product['unit']) : 'packet',
          previousStock: typeof a.previousStock === 'number' && Number.isFinite(a.previousStock) ? a.previousStock : 0,
          newStock: typeof a.newStock === 'number' && Number.isFinite(a.newStock) ? a.newStock : 0,
          delta: typeof a.delta === 'number' && Number.isFinite(a.delta) ? a.delta : 0,
          reason: (a.reason as StockAdjustment['reason']) || 'Inventory Audit',
          notes: typeof a.notes === 'string' ? a.notes : undefined,
          timestamp: typeof a.timestamp === 'string' ? a.timestamp : new Date().toISOString(),
        }))
    : [];

  const sales: Sale[] = obj.sales
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object' && typeof (s as any).id === 'string' && Array.isArray((s as any).items)))
    .map((s) => ({
      id: String(s.id),
      items: (s.items as any[]).map((item) => ({
        productId: String(item.productId || ''),
        productName: String(item.productName || 'Item'),
        sku: typeof item.sku === 'string' ? item.sku : undefined,
        unit: validUnits.has(item.unit) ? item.unit : 'packet',
        quantity: typeof item.quantity === 'number' && Number.isFinite(item.quantity) ? item.quantity : 1,
        unitCostPaise: typeof item.unitCostPaise === 'number' && Number.isFinite(item.unitCostPaise) ? Math.round(item.unitCostPaise) : 0,
        unitPricePaise: typeof item.unitPricePaise === 'number' && Number.isFinite(item.unitPricePaise) ? Math.round(item.unitPricePaise) : 0,
        lineTotalPaise: typeof item.lineTotalPaise === 'number' && Number.isFinite(item.lineTotalPaise) ? Math.round(item.lineTotalPaise) : 0,
        lineCostPaise: typeof item.lineCostPaise === 'number' && Number.isFinite(item.lineCostPaise) ? Math.round(item.lineCostPaise) : 0,
      })),
      totalRevenuePaise: typeof s.totalRevenuePaise === 'number' && Number.isFinite(s.totalRevenuePaise) ? Math.round(s.totalRevenuePaise) : 0,
      totalCogsPaise: typeof s.totalCogsPaise === 'number' && Number.isFinite(s.totalCogsPaise) ? Math.round(s.totalCogsPaise) : 0,
      grossProfitPaise: typeof s.grossProfitPaise === 'number' && Number.isFinite(s.grossProfitPaise) ? Math.round(s.grossProfitPaise) : 0,
      paymentMethod: s.paymentMethod === 'Cash' || s.paymentMethod === 'UPI' || s.paymentMethod === 'Card' ? s.paymentMethod : 'Cash',
      customerPhone: typeof s.customerPhone === 'string' ? s.customerPhone : undefined,
      customerName: typeof s.customerName === 'string' ? s.customerName : undefined,
      status: s.status === 'REVERSED' ? 'REVERSED' : 'COMPLETED',
      reversalReason: typeof s.reversalReason === 'string' ? s.reversalReason : undefined,
      createdAt: typeof s.createdAt === 'string' ? s.createdAt : new Date().toISOString(),
      reversedAt: typeof s.reversedAt === 'string' ? s.reversedAt : undefined,
    }));

  const expenses: Expense[] = obj.expenses
    .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === 'object' && typeof (e as any).id === 'string'))
    .map((e) => ({
      id: String(e.id),
      title: String(e.title || 'Expense'),
      category: (e.category as Expense['category']) || 'Other',
      amountPaise: typeof e.amountPaise === 'number' && Number.isFinite(e.amountPaise) && e.amountPaise > 0 ? Math.round(e.amountPaise) : 100,
      expenseDate: typeof e.expenseDate === 'string' ? e.expenseDate : new Date().toISOString().slice(0, 10),
      notes: typeof e.notes === 'string' ? e.notes : undefined,
      createdAt: typeof e.createdAt === 'string' ? e.createdAt : new Date().toISOString(),
      updatedAt: typeof e.updatedAt === 'string' ? e.updatedAt : new Date().toISOString(),
    }));

  const defaultSettings = createDefaultSettings();
  const rawSettings = (obj.settings && typeof obj.settings === 'object' ? obj.settings : {}) as Record<string, unknown>;
  const settings: ShopSettings = {
    shopName: typeof rawSettings.shopName === 'string' && rawSettings.shopName.trim() ? rawSettings.shopName.trim() : defaultSettings.shopName,
    shopPhone: typeof rawSettings.shopPhone === 'string' ? rawSettings.shopPhone.trim() : defaultSettings.shopPhone,
    shopAddress: typeof rawSettings.shopAddress === 'string' ? rawSettings.shopAddress.trim() : defaultSettings.shopAddress,
    currency: 'INR',
    defaultLowStockThreshold:
      typeof rawSettings.defaultLowStockThreshold === 'number' &&
      Number.isFinite(rawSettings.defaultLowStockThreshold) &&
      rawSettings.defaultLowStockThreshold >= 0
        ? Math.round(rawSettings.defaultLowStockThreshold)
        : defaultSettings.defaultLowStockThreshold,
    receiptFooterNote:
      typeof rawSettings.receiptFooterNote === 'string'
        ? rawSettings.receiptFooterNote
        : defaultSettings.receiptFooterNote,
    enableLowStockHighlight:
      typeof rawSettings.enableLowStockHighlight === 'boolean'
        ? rawSettings.enableLowStockHighlight
        : defaultSettings.enableLowStockHighlight,
    defaultPaymentMethod:
      rawSettings.defaultPaymentMethod === 'Cash' ||
      rawSettings.defaultPaymentMethod === 'UPI' ||
      rawSettings.defaultPaymentMethod === 'Card'
        ? rawSettings.defaultPaymentMethod
        : defaultSettings.defaultPaymentMethod,
    schemaVersion: CURRENT_SCHEMA_VERSION,
  };

  return {
    valid: true,
    data: {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      products,
      stockAdjustments,
      sales,
      expenses,
      settings,
    },
  };
}

export class StorageRepository {
  private backend: StorageBackend;
  private storageKey: string;
  public lastRecoveryWarning: string | null = null;

  constructor(backend: StorageBackend = getDefaultBackend(), storageKey: string = STORAGE_KEY) {
    this.backend = backend;
    this.storageKey = storageKey;
  }

  /**
   * Loads existing store data from storage.
   * Initializes a clean empty store state when no existing data is present.
   * If stored data is malformed/corrupted, safely recovers without crashing.
   */
  loadOrInitialize(_now: Date = new Date()): DukaanStoreData {
    this.lastRecoveryWarning = null;
    try {
      const rawText = this.backend.getItem(this.storageKey);
      if (rawText === null || rawText.trim() === '') {
        const initialData = createEmptyStoreData();
        this.save(initialData);
        return initialData;
      }

      const parsed = JSON.parse(rawText);
      const sanitized = sanitizeLoadedStoreData(parsed);
      if (sanitized.valid && sanitized.data) {
        if (isLegacyAutoSeededStore(sanitized.data)) {
          return createEmptyStoreData();
        }
        return sanitized.data;
      }

      this.lastRecoveryWarning =
        sanitized.recoveredWarning ||
        'Stored browser data was malformed. Loaded safe recovery state without overwriting raw backup.';
      // Return empty safe structure rather than crashing
      return createEmptyStoreData();
    } catch (err) {
      this.lastRecoveryWarning =
        'Stored browser data contained invalid JSON or storage is restricted. Running with safe in-memory state.';
      return createEmptyStoreData();
    }
  }

  save(data: DukaanStoreData): boolean {
    try {
      const serialized = JSON.stringify(data);
      this.backend.setItem(this.storageKey, serialized);
      return true;
    } catch {
      return false;
    }
  }

  resetToDemoSeed(now: Date = new Date()): DukaanStoreData {
    const freshSeed = createSeedData(now);
    if (!this.save(freshSeed)) throw new Error('Storage unavailable');
    this.lastRecoveryWarning = null;
    return freshSeed;
  }
}
