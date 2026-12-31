import { DukaanStoreData, Expense, Product, Sale, ShopSettings, StockAdjustment } from '../types';
import { getDaysAgoDateKey, getTodayDateKey } from '../utils/dateUtils';
import { calculateLineAmountPaise } from '../utils/moneyAndQuantity';

export const CURRENT_SCHEMA_VERSION = 1;

export const LEGACY_SEED_PRODUCT_IDS = new Set([
  'prod-atta-5kg',
  'prod-sugar-loose',
  'prod-toor-dal',
  'prod-basmati-rice',
  'prod-mustard-oil',
  'prod-sunflower-oil',
  'prod-tata-salt',
  'prod-amul-milk',
  'prod-amul-butter',
  'prod-maggi-single',
  'prod-red-label',
  'prod-parle-g',
  'prod-surf-excel',
  'prod-notebook-a4',
]);

export const LEGACY_SEED_EXPENSE_IDS = new Set(['exp-seed-1', 'exp-seed-2', 'exp-seed-3']);
export const LEGACY_SEED_ADJUSTMENT_IDS = new Set(['adj-seed-1', 'adj-seed-2', 'adj-seed-3']);

export function createDefaultSettings(): ShopSettings {
  return {
    shopName: 'My Kirana Store',
    shopPhone: '',
    shopAddress: '',
    currency: 'INR',
    defaultLowStockThreshold: 10,
    receiptFooterNote: 'Thank you for shopping with us!',
    enableLowStockHighlight: true,
    defaultPaymentMethod: 'UPI',
    schemaVersion: CURRENT_SCHEMA_VERSION,
  };
}

export function createEmptyStoreData(): DukaanStoreData {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    products: [],
    stockAdjustments: [],
    sales: [],
    expenses: [],
    settings: createDefaultSettings(),
  };
}

export function isLegacyAutoSeededStore(data: DukaanStoreData): boolean {
  // Real invoices also start with INV-202. Only an untouched sample catalog is disposable.
  if (data.sales.length || data.expenses.length || data.stockAdjustments.length) return false;
  const seed = createSeedData();
  if (!data.products.length || data.products.length !== seed.products.length) return false;
  if (Object.keys(seed.settings).some((key) =>
    data.settings[key as keyof ShopSettings] !== seed.settings[key as keyof ShopSettings]
  )) return false;
  return seed.products.every((sample) => {
    const product = data.products.find((entry) => entry.id === sample.id);
    return product && Object.keys(sample).every((key) =>
      key === 'createdAt' || key === 'updatedAt' ||
      product[key as keyof Product] === sample[key as keyof Product]
    );
  });
}

export function createSeedData(now: Date = new Date()): DukaanStoreData {
  const isoDay = (daysAgo: number, hour = 10, minute = 30): string => {
    const d = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - daysAgo,
      hour,
      minute,
      0
    );
    return d.toISOString();
  };

  const createdBase = isoDay(14, 9, 0);

  const products: Product[] = [
    {
      id: 'prod-atta-5kg',
      name: 'Aashirvaad Shudh Chakki Atta (5 kg)',
      sku: 'KIR-ATTA-5K',
      category: 'Grains & Pulses',
      unit: 'packet',
      costPaise: 21500, // ₹215.00
      pricePaise: 24500, // ₹245.00
      stock: 18,
      lowStockThreshold: 8,
      isArchived: false,
      createdAt: createdBase,
      updatedAt: isoDay(1, 11, 20),
    },
    {
      id: 'prod-sugar-loose',
      name: 'Refined White Sugar (Loose)',
      sku: 'KIR-SUGR-KG',
      category: 'Grains & Pulses',
      unit: 'kg',
      costPaise: 3800, // ₹38.00 / kg
      pricePaise: 4400, // ₹44.00 / kg
      stock: 32.5, // Supports fractional kg
      lowStockThreshold: 10,
      isArchived: false,
      createdAt: createdBase,
      updatedAt: isoDay(0, 9, 45),
    },
    {
      id: 'prod-toor-dal',
      name: 'Unpolished Arhar / Toor Dal (Loose)',
      sku: 'KIR-TDAL-KG',
      category: 'Grains & Pulses',
      unit: 'kg',
      costPaise: 13200, // ₹132.00 / kg
      pricePaise: 15600, // ₹156.00 / kg
      stock: 6.25, // Low stock fractional kg
      lowStockThreshold: 8,
      isArchived: false,
      createdAt: createdBase,
      updatedAt: isoDay(0, 10, 15),
    },
    {
      id: 'prod-basmati-rice',
      name: 'Daawat Rozana Basmati Rice',
      sku: 'KIR-RICE-KG',
      category: 'Grains & Pulses',
      unit: 'kg',
      costPaise: 7800, // ₹78.00 / kg
      pricePaise: 9200, // ₹92.00 / kg
      stock: 24.5,
      lowStockThreshold: 10,
      isArchived: false,
      createdAt: createdBase,
      updatedAt: isoDay(2, 16, 0),
    },
    {
      id: 'prod-mustard-oil',
      name: 'Kachi Ghani Mustard Oil (Loose / Refill)',
      sku: 'KIR-MOIL-LT',
      category: 'Cooking Oil & Spices',
      unit: 'litre',
      costPaise: 13500, // ₹135.00 / L
      pricePaise: 15800, // ₹158.00 / L
      stock: 4.5, // Low stock fractional litre
      lowStockThreshold: 6,
      isArchived: false,
      createdAt: createdBase,
      updatedAt: isoDay(1, 14, 10),
    },
    {
      id: 'prod-sunflower-oil',
      name: 'Fortune Sunlite Sunflower Oil (1 L Pouch)',
      sku: 'KIR-FOIL-1L',
      category: 'Cooking Oil & Spices',
      unit: 'packet',
      costPaise: 12200, // ₹122.00
      pricePaise: 14000, // ₹140.00
      stock: 15,
      lowStockThreshold: 8,
      isArchived: false,
      createdAt: createdBase,
      updatedAt: isoDay(2, 12, 0),
    },
    {
      id: 'prod-tata-salt',
      name: 'Tata Iodized Salt (1 kg Packet)',
      sku: 'KIR-SALT-1K',
      category: 'Cooking Oil & Spices',
      unit: 'packet',
      costPaise: 2200, // ₹22.00
      pricePaise: 2800, // ₹28.00
      stock: 34,
      lowStockThreshold: 12,
      isArchived: false,
      createdAt: createdBase,
      updatedAt: isoDay(1, 17, 0),
    },
    {
      id: 'prod-amul-milk',
      name: 'Amul Taaza Toned Milk (500 ml)',
      sku: 'KIR-MILK-500',
      category: 'Dairy & Bakery',
      unit: 'packet',
      costPaise: 2500, // ₹25.00
      pricePaise: 2700, // ₹27.00
      stock: 5, // Low stock
      lowStockThreshold: 12,
      isArchived: false,
      createdAt: createdBase,
      updatedAt: isoDay(0, 8, 30),
    },
    {
      id: 'prod-amul-butter',
      name: 'Amul Pasteurised Butter (100 g)',
      sku: 'KIR-BUTR-100',
      category: 'Dairy & Bakery',
      unit: 'packet',
      costPaise: 5100, // ₹51.00
      pricePaise: 5800, // ₹58.00
      stock: 0, // Out of stock
      lowStockThreshold: 5,
      isArchived: false,
      createdAt: createdBase,
      updatedAt: isoDay(1, 19, 0),
    },
    {
      id: 'prod-maggi-single',
      name: 'Maggi 2-Minute Masala Noodles (70 g)',
      sku: 'KIR-MAGG-70',
      category: 'Snacks & Beverages',
      unit: 'packet',
      costPaise: 1200, // ₹12.00
      pricePaise: 1400, // ₹14.00
      stock: 42,
      lowStockThreshold: 15,
      isArchived: false,
      createdAt: createdBase,
      updatedAt: isoDay(0, 11, 0),
    },
    {
      id: 'prod-red-label',
      name: 'Brooke Bond Red Label Tea (250 g)',
      sku: 'KIR-TEA-250',
      category: 'Snacks & Beverages',
      unit: 'packet',
      costPaise: 11200, // ₹112.00
      pricePaise: 13500, // ₹135.00
      stock: 11,
      lowStockThreshold: 6,
      isArchived: false,
      createdAt: createdBase,
      updatedAt: isoDay(3, 15, 0),
    },
    {
      id: 'prod-parle-g',
      name: 'Parle-G Original Gluco Biscuits (250 g)',
      sku: 'KIR-PARL-250',
      category: 'Snacks & Beverages',
      unit: 'packet',
      costPaise: 2100, // ₹21.00
      pricePaise: 2500, // ₹25.00
      stock: 28,
      lowStockThreshold: 10,
      isArchived: false,
      createdAt: createdBase,
      updatedAt: isoDay(1, 16, 0),
    },
    {
      id: 'prod-surf-excel',
      name: 'Surf Excel Easy Wash Detergent (1 kg)',
      sku: 'KIR-SURF-1K',
      category: 'Household & Personal Care',
      unit: 'packet',
      costPaise: 11400, // ₹114.00
      pricePaise: 13200, // ₹132.00
      stock: 4, // Low stock
      lowStockThreshold: 6,
      isArchived: false,
      createdAt: createdBase,
      updatedAt: isoDay(2, 18, 0),
    },
    {
      id: 'prod-notebook-a4',
      name: 'Classmate Single-Line Long Notebook (172 Pages)',
      sku: 'KIR-NOTE-172',
      category: 'Stationery & Misc',
      unit: 'piece',
      costPaise: 5200, // ₹52.00
      pricePaise: 6500, // ₹65.00
      stock: 19,
      lowStockThreshold: 8,
      isArchived: false,
      createdAt: createdBase,
      updatedAt: isoDay(4, 12, 0),
    },
  ];

  const stockAdjustments: StockAdjustment[] = [];
  const sales: Sale[] = [];
  const expenses: Expense[] = [];

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    products,
    stockAdjustments,
    sales,
    expenses,
    settings: createDefaultSettings(),
  };
}
