export type ProductUnit = 'piece' | 'packet' | 'kg' | 'litre' | 'box';

export type ProductCategory =
  | 'Grains & Pulses'
  | 'Dairy & Bakery'
  | 'Cooking Oil & Spices'
  | 'Snacks & Beverages'
  | 'Household & Personal Care'
  | 'Stationery & Misc';

export const PRODUCT_UNITS: { value: ProductUnit; label: string; shortLabel: string; allowsDecimal: boolean }[] = [
  { value: 'packet', label: 'Packet (pkt)', shortLabel: 'pkt', allowsDecimal: false },
  { value: 'piece', label: 'Piece (pc)', shortLabel: 'pc', allowsDecimal: false },
  { value: 'kg', label: 'Kilogram (kg)', shortLabel: 'kg', allowsDecimal: true },
  { value: 'litre', label: 'Litre (L)', shortLabel: 'L', allowsDecimal: true },
  { value: 'box', label: 'Box (box)', shortLabel: 'box', allowsDecimal: false },
];

export const PRODUCT_CATEGORIES: ProductCategory[] = [
  'Grains & Pulses',
  'Dairy & Bakery',
  'Cooking Oil & Spices',
  'Snacks & Beverages',
  'Household & Personal Care',
  'Stationery & Misc',
];

export interface Product {
  id: string;
  name: string;
  sku?: string;
  category: ProductCategory;
  unit: ProductUnit;
  /** Purchase cost per 1 unit in integer paise (1 INR = 100 paise) */
  costPaise: number;
  /** Selling price per 1 unit in integer paise (1 INR = 100 paise) */
  pricePaise: number;
  /** Current stock quantity (whole number for piece/packet/box; up to 3 decimals for kg/litre) */
  stock: number;
  /** Low-stock threshold quantity (same precision rule as stock) */
  lowStockThreshold: number;
  /** Archived products are hidden from new POS sales but preserved for historical records */
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export type StockAdjustmentReason =
  | 'Supplier Delivery'
  | 'Damaged / Expired'
  | 'Inventory Audit'
  | 'Customer Return'
  | 'Sale Reversal'
  | 'Initial Stock';

export const STOCK_ADJUSTMENT_REASONS: StockAdjustmentReason[] = [
  'Supplier Delivery',
  'Damaged / Expired',
  'Inventory Audit',
  'Customer Return',
];

export interface StockAdjustment {
  id: string;
  productId: string;
  productName: string;
  unit: ProductUnit;
  previousStock: number;
  newStock: number;
  delta: number;
  reason: StockAdjustmentReason;
  notes?: string;
  timestamp: string;
}

export type PaymentMethod = 'Cash' | 'UPI' | 'Card';

export const PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'UPI', 'Card'];

export type SaleStatus = 'COMPLETED' | 'REVERSED';

export interface SaleItem {
  productId: string;
  productName: string;
  sku?: string;
  unit: ProductUnit;
  /** Quantity sold (whole number or up to 3 decimal places for kg/litre) */
  quantity: number;
  /** Snapshotted purchase cost per unit in paise at time of sale */
  unitCostPaise: number;
  /** Snapshotted selling price per unit in paise at time of sale */
  unitPricePaise: number;
  /** Line total selling amount in integer paise */
  lineTotalPaise: number;
  /** Line total historical cost (COGS) in integer paise */
  lineCostPaise: number;
}

export interface Sale {
  id: string;
  items: SaleItem[];
  totalRevenuePaise: number;
  totalCogsPaise: number;
  grossProfitPaise: number;
  paymentMethod: PaymentMethod;
  customerPhone?: string;
  customerName?: string;
  status: SaleStatus;
  reversalReason?: string;
  createdAt: string;
  reversedAt?: string;
}

export type ExpenseCategory = 'Rent' | 'Utilities' | 'Transport' | 'Salary' | 'Supplies' | 'Other';

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Rent',
  'Utilities',
  'Transport',
  'Salary',
  'Supplies',
  'Other',
];

export interface Expense {
  id: string;
  title: string;
  category: ExpenseCategory;
  /** Positive integer amount in paise */
  amountPaise: number;
  /** Local date string YYYY-MM-DD */
  expenseDate: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ShopSettings {
  shopName: string;
  ownerName?: string;
  shopPhone: string;
  shopAddress: string;
  gstNumber?: string;
  currency: 'INR';
  defaultLowStockThreshold: number;
  receiptFooterNote: string;
  enableLowStockHighlight: boolean;
  defaultPaymentMethod: PaymentMethod;
  schemaVersion: number;
}

export interface DukaanStoreData {
  schemaVersion: number;
  products: Product[];
  stockAdjustments: StockAdjustment[];
  sales: Sale[];
  expenses: Expense[];
  settings: ShopSettings;
}

export type ActivePage = 'dashboard' | 'inventory' | 'pos' | 'expenses' | 'reports' | 'settings';

export interface FinancialReportSummary {
  startDate: string;
  endDate: string;
  salesRevenuePaise: number;
  costOfGoodsSoldPaise: number;
  grossProfitPaise: number;
  recordedExpensesPaise: number;
  estimatedNetProfitPaise: number;
  completedSaleCount: number;
  reversedSaleCount: number;
  paymentMethodBreakdown: Record<PaymentMethod, { count: number; totalPaise: number }>;
  bestSellingProducts: {
    productId: string;
    productName: string;
    unit: ProductUnit;
    quantitySold: number;
    revenuePaise: number;
    grossProfitPaise: number;
  }[];
  dailyTrend: {
    date: string;
    label: string;
    revenuePaise: number;
    grossProfitPaise: number;
    expensePaise: number;
    saleCount: number;
  }[];
}

export type WhapiDeliveryStatus = 'idle' | 'sending' | 'accepted' | 'delivered' | 'failed';

export interface ReceiptDeliveryRecord {
  saleId: string;
  recipientPhone: string;
  normalizedRecipient: string;
  status: WhapiDeliveryStatus;
  whapiMessageId?: string;
  attemptCount: number;
  lastAttemptAt: string;
  errorMessage?: string;
  errorCode?: string;
}

export interface WhapiBackendStatus {
  configured: boolean;
  provider: 'whapi.cloud';
  pdfSupported: boolean;
}

export interface UserProfileRecord {
  uid: string;
  email: string;
  displayName: string;
  defaultShopId: string;
  role: 'owner';
  createdAt?: string;
  updatedAt?: string;
}

export interface ShopProfileRecord extends ShopSettings {
  id: string;
  ownerUid: string;
  ownerName: string;
  gstNumber: string;
  createdAt?: string;
  updatedAt?: string;
}
