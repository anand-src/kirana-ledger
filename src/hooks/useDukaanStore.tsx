import { useWorkspaceRoute, useBillDraft } from './useWorkspaceSession';
import { sessionKey } from '../services/workspaceSession';
import { createWriteLock } from '../services/writeSafety';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAuth } from '../contexts/AuthContext';
import { createDefaultSettings, CURRENT_SCHEMA_VERSION } from '../data/seedData';
import { isSeededDemoSaleId } from '../utils/receiptAndExport';
import {
  addExpense,
  addProduct,
  adjustProductStock,
  CheckoutInput,
  deleteExpense,
  deleteProductSafely,
  ExpenseInput,
  OperationResult,
  processSaleCheckout,
  ProductInput,
  reverseSale,
  setProductArchived,
  updateExpense,
  updateProduct,
  updateShopSettings,
} from '../services/businessEngine';
import {
  createExpenseInCloud,
  deleteExpenseInCloud,
  subscribeToShopExpenses,
  updateExpenseInCloud,
} from '../services/expenseService';
import {
  importLocalBrowserDataToCloud,
  MigrationResult,
} from '../services/migrationService';
import {
  createProductInCloud,
  deleteProductAndInitialAdjustmentsInCloud,
  recordStockAdjustmentInCloud,
  subscribeToShopProducts,
  subscribeToShopStockAdjustments,
  updateProductInCloud,
} from '../services/productService';
import {
  clearReceiptDeliveries,
  fetchWhapiBackendStatus,
  loadReceiptDeliveries,
  registerSaleOnBackend,
  requestWhapiReceiptSend,
  saveReceiptDeliveries,
} from '../services/receiptDeliveryService';
import {
  executeCloudSaleCheckoutTransaction,
  executeCloudSaleReversalTransaction,
  saveReceiptDeliveryInCloud,
  subscribeToShopReceiptDeliveries,
  subscribeToShopSales,
} from '../services/salesService';
import { updateShopSettingsInCloud } from '../services/shopService';
import { StorageRepository } from '../services/storageRepository';
import {
  ActivePage,
  DukaanStoreData,
  Expense,
  Product,
  ReceiptDeliveryRecord,
  Sale,
  ShopSettings,
  StockAdjustment,
  StockAdjustmentReason,
  WhapiBackendStatus,
} from '../types';
import { getTodayDateKey } from '../utils/dateUtils';
import { validateIndianMobileNumber } from '../utils/moneyAndQuantity';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}

interface DukaanStoreContextValue {
  data: DukaanStoreData;
  syncLabel: string;
  saving: boolean;
  syncError: boolean;
  offline: boolean;
  cloudLoading: boolean;
  activePage: ActivePage;
  setActivePage: (page: ActivePage, history?: boolean) => void;
  salesHistory: boolean;
  bill: ReturnType<typeof useBillDraft>;
  recoveryWarning: string | null;
  dismissRecoveryWarning: () => void;
  toasts: ToastMessage[];
  showToast: (type: ToastMessage['type'], title: string, description?: string) => void;
  dismissToast: (id: string) => void;
  activeReceiptSale: Sale | null;
  setActiveReceiptSale: (sale: Sale | null) => void;
  quickActionIntent: 'add-product' | 'add-expense' | 'adjust-stock' | null;
  quickActionProductId: string | null;
  triggerQuickAction: (
    intent: 'add-product' | 'add-expense' | 'adjust-stock' | null,
    productId?: string | null
  ) => void;
  clearQuickAction: () => void;

  // Separate WhatsApp Receipt Delivery Tracking & Whapi.Cloud Integration
  whapiBackendStatus: WhapiBackendStatus;
  receiptDeliveries: Record<string, ReceiptDeliveryRecord>;
  sendReceiptViaWhapi: (
    sale: Sale,
    recipientPhone: string,
    isRetry?: boolean
  ) => Promise<{ success: boolean; error?: string }>;

  // Product & Inventory actions
  createProduct: (input: ProductInput) => Promise<OperationResult<Product>>;
  editProduct: (original: Product, input: Omit<ProductInput, 'stock'>) => Promise<OperationResult<Product>>;
  archiveOrRestoreProduct: (original: Product, isArchived: boolean) => Promise<OperationResult<Product>>;
  removeProductPermanently: (original: Product) => Promise<OperationResult<void>>;
  recordStockAdjustment: (original: Product, params: {
    productId: string;
    newStock: number;
    reason: StockAdjustmentReason;
    notes?: string;
  }) => Promise<OperationResult<Product>>;

  // POS & Sales actions
  completeSale: (input: CheckoutInput) => Promise<OperationResult<Sale>>;
  voidAndReverseSale: (saleId: string, reason: string) => Promise<OperationResult<Sale>>;

  // Expenses actions
  createExpense: (input: ExpenseInput) => Promise<OperationResult<Expense>>;
  editExpense: (original: Expense, input: ExpenseInput) => Promise<OperationResult<Expense>>;
  removeExpense: (original: Expense) => Promise<OperationResult<void>>;

  // Settings, Cloud Migration & Demo reset
  saveSettings: (updates: Partial<ShopSettings>) => Promise<OperationResult<void>>;
  migrateLocalDataToCloud: () => Promise<MigrationResult>;
  resetDemoData: () => void;
}

const DukaanStoreContext = createContext<DukaanStoreContextValue | null>(null);

export const DukaanStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isCloudMode, firebaseUser, shopProfile, activeShopId, refreshShopProfile } = useAuth();
  const repoRef = useRef<StorageRepository>(new StorageRepository());

  // Local / Demo state
  const [localData, setLocalData] = useState<DukaanStoreData>(() =>
    repoRef.current.loadOrInitialize()
  );
  const [recoveryWarning, setRecoveryWarning] = useState<string | null>(
    () => repoRef.current.lastRecoveryWarning
  );

  // Cloud Firestore real-time state
  const [cloudProducts, setCloudProducts] = useState<Product[]>([]);
  const [cloudAdjustments, setCloudAdjustments] = useState<StockAdjustment[]>([]);
  const [cloudSales, setCloudSales] = useState<Sale[]>([]);
  const [cloudExpenses, setCloudExpenses] = useState<Expense[]>([]);
  const [cloudDeliveries, setCloudDeliveries] = useState<Record<string, ReceiptDeliveryRecord>>({});
  const [cloudLoading, setCloudLoading] = useState(isCloudMode);
  const [deliveryError, setDeliveryError] = useState(false);
  const [readError, setReadError] = useState(false);

  const scope = sessionKey(isCloudMode ? activeShopId : null, isCloudMode ? firebaseUser?.uid ?? null : null);
  const { activePage, setActivePage, salesHistory } = useWorkspaceRoute(scope);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [activeReceiptSale, setActiveReceiptSale] = useState<Sale | null>(null);
  const [quickActionIntent, setQuickActionIntent] = useState<
    'add-product' | 'add-expense' | 'adjust-stock' | null
  >(null);
  const [quickActionProductId, setQuickActionProductId] = useState<string | null>(null);

  // Separate WhatsApp receipt delivery state (stored independently of sales)
  const [whapiBackendStatus, setWhapiBackendStatus] = useState<WhapiBackendStatus>({
    configured: false,
    provider: 'whapi.cloud',
    pdfSupported: false,
  });
  const [localReceiptDeliveries, setLocalReceiptDeliveries] = useState<
    Record<string, ReceiptDeliveryRecord>
  >(() => loadReceiptDeliveries());
  const inFlightWhapiRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let mounted = true;
    fetchWhapiBackendStatus().then((status) => {
      if (mounted) {
        setWhapiBackendStatus(status);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Subscribe to real-time Cloud Firestore collections when authenticated in Cloud Mode
  useEffect(() => {
    if (!isCloudMode || !firebaseUser || !activeShopId) {
      setCloudProducts([]);
      setCloudAdjustments([]);
      setCloudSales([]);
      setCloudExpenses([]);
      setCloudDeliveries({});
      setCloudLoading(false);
      return;
    }

    setCloudLoading(true);
    const uid = firebaseUser.uid;
    setReadError(false);
    setDeliveryError(false);
    const loaded = new Set<string>();
    const ready = (collection: string) => {
      loaded.add(collection);
      if (loaded.size === 4) setCloudLoading(false);
    };
    const failed = () => {
      setReadError(true);
      setCloudLoading(false);
    };
    const unsubProducts = subscribeToShopProducts(activeShopId, uid, (items) => {
      setCloudProducts(items);
      ready('products');
    }, failed);
    const unsubAdjustments = subscribeToShopStockAdjustments(activeShopId, uid, (items) => {
      setCloudAdjustments(items);
      ready('adjustments');
    }, failed);
    const unsubSales = subscribeToShopSales(activeShopId, uid, (items) => {
      setCloudSales(items);
      ready('sales');
    }, failed);
    const unsubExpenses = subscribeToShopExpenses(activeShopId, uid, (items) => {
      setCloudExpenses(items);
      ready('expenses');
    }, failed);
    const unsubDeliveries = subscribeToShopReceiptDeliveries(activeShopId, uid, setCloudDeliveries, () => setDeliveryError(true));

    return () => {
      unsubProducts();
      unsubAdjustments();
      unsubSales();
      unsubExpenses();
      unsubDeliveries();
    };
  }, [isCloudMode, firebaseUser, activeShopId]);

  const data: DukaanStoreData = useMemo(() => {
    if (!isCloudMode) {
      return localData;
    }
    const defaults = createDefaultSettings();
    const settings: ShopSettings = shopProfile
      ? {
          shopName: shopProfile.shopName,
          ownerName: shopProfile.ownerName,
          shopPhone: shopProfile.shopPhone,
          shopAddress: shopProfile.shopAddress,
          gstNumber: shopProfile.gstNumber,
          currency: 'INR',
          defaultLowStockThreshold: shopProfile.defaultLowStockThreshold,
          receiptFooterNote: shopProfile.receiptFooterNote,
          enableLowStockHighlight: shopProfile.enableLowStockHighlight,
          defaultPaymentMethod: shopProfile.defaultPaymentMethod,
          schemaVersion: CURRENT_SCHEMA_VERSION,
        }
      : defaults;

    return {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      products: cloudProducts,
      stockAdjustments: cloudAdjustments,
      sales: cloudSales,
      expenses: cloudExpenses,
      settings,
    };
  }, [
    isCloudMode,
    localData,
    shopProfile,
    cloudProducts,
    cloudAdjustments,
    cloudSales,
    cloudExpenses,
  ]);

  const receiptDeliveries = isCloudMode ? cloudDeliveries : localReceiptDeliveries;

  const updateDeliveryRecord = useCallback(
    (record: ReceiptDeliveryRecord) => {
      if (isCloudMode && activeShopId && firebaseUser) {
        setCloudDeliveries((prev) => ({ ...prev, [record.saleId]: record }));
        void saveReceiptDeliveryInCloud(activeShopId, firebaseUser.uid, record).catch(() => setDeliveryError(true));
      } else {
        setLocalReceiptDeliveries((prev) => {
          const next = { ...prev, [record.saleId]: record };
          saveReceiptDeliveries(next);
          return next;
        });
      }
    },
    [isCloudMode, activeShopId, firebaseUser]
  );

  const showToast = useCallback(
    (type: ToastMessage['type'], title: string, description?: string) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, type, title, description }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4200);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const dismissRecoveryWarning = useCallback(() => {
    setRecoveryWarning(null);
  }, []);

  const triggerQuickAction = useCallback(
    (
      intent: 'add-product' | 'add-expense' | 'adjust-stock' | null,
      productId: string | null = null
    ) => {
      setQuickActionIntent(intent);
      setQuickActionProductId(productId);
      if (intent === 'add-product' || intent === 'adjust-stock') {
        setActivePage('inventory');
      } else if (intent === 'add-expense') {
        setActivePage('expenses');
      }
    },
    [setActivePage]
  );

  const clearQuickAction = useCallback(() => {
    setQuickActionIntent(null);
    setQuickActionProductId(null);
  }, []);

  const commitLocalState = useCallback((nextState: DukaanStoreData) => {
    if (!repoRef.current.save(nextState)) throw new Error('Storage unavailable');
    setLocalData(nextState);
  }, []);

  const sendReceiptViaWhapi = useCallback(
    async (
      sale: Sale,
      recipientPhone: string,
      isRetry = false
    ): Promise<{ success: boolean; error?: string }> => {
      if (sale.status !== 'COMPLETED') {
        const msg = 'Receipts can only be sent for completed sales.';
        showToast('error', 'Cannot Send Receipt', msg);
        return { success: false, error: msg };
      }

      if (isSeededDemoSaleId(sale.id)) {
        const msg =
          'Pre-loaded demo transactions cannot trigger live WhatsApp API sends. Complete a new sale in POS to send a live receipt.';
        showToast('info', 'Demo Sale Record', msg);
        return { success: false, error: msg };
      }

      if (inFlightWhapiRef.current.has(sale.id)) {
        return {
          success: false,
          error: 'A WhatsApp send request for this receipt is already in progress.',
        };
      }

      const phoneCheck = validateIndianMobileNumber(recipientPhone);
      if (!phoneCheck.valid || !phoneCheck.cleaned10Digit) {
        const msg =
          phoneCheck.error ||
          'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.';
        showToast('error', 'Invalid WhatsApp Number', msg);
        return { success: false, error: msg };
      }

      const existing = receiptDeliveries[sale.id];
      const attemptCount = (existing?.attemptCount || 0) + 1;

      inFlightWhapiRef.current.add(sale.id);
      updateDeliveryRecord({
        saleId: sale.id,
        recipientPhone: phoneCheck.cleaned10Digit,
        normalizedRecipient: `91${phoneCheck.cleaned10Digit}`,
        status: 'sending',
        attemptCount,
        lastAttemptAt: new Date().toISOString(),
      });

      try {
        const res = await requestWhapiReceiptSend({
          sale,
          settings: data.settings,
          recipientPhone: phoneCheck.cleaned10Digit,
          isRetry,
        });

        if (!res.success) {
          const failedRecord: ReceiptDeliveryRecord = res.deliveryRecord || {
            saleId: sale.id,
            recipientPhone: phoneCheck.cleaned10Digit,
            normalizedRecipient: `91${phoneCheck.cleaned10Digit}`,
            status: 'failed',
            attemptCount,
            lastAttemptAt: new Date().toISOString(),
            errorMessage: res.error || 'Failed to send WhatsApp receipt.',
            errorCode: res.errorCode,
          };
          updateDeliveryRecord(failedRecord);
          showToast(
            'error',
            'WhatsApp Receipt Send Failed',
            failedRecord.errorMessage || 'You can safely retry from the receipt window.'
          );
          return { success: false, error: failedRecord.errorMessage };
        }

        const acceptedRecord: ReceiptDeliveryRecord = res.deliveryRecord || {
          saleId: sale.id,
          recipientPhone: phoneCheck.cleaned10Digit,
          normalizedRecipient: `91${phoneCheck.cleaned10Digit}`,
          status: 'accepted',
          attemptCount,
          lastAttemptAt: new Date().toISOString(),
        };
        updateDeliveryRecord(acceptedRecord);
        setWhapiBackendStatus((prev) => (prev.configured ? prev : { ...prev, configured: true }));
        showToast(
          'success',
          acceptedRecord.status === 'delivered'
            ? 'WhatsApp Receipt Delivered'
            : 'Receipt Sent / Accepted by WhatsApp Gateway',
          `Sent receipt ${sale.id} to +91 ${phoneCheck.cleaned10Digit} via Whapi.Cloud.`
        );
        return { success: true };
      } finally {
        inFlightWhapiRef.current.delete(sale.id);
      }
    },
    [data.settings, receiptDeliveries, showToast, updateDeliveryRecord]
  );

  const createProduct = useCallback(
    async (input: ProductInput): Promise<OperationResult<Product>> => {
      const result = addProduct(data, input);
      if (!result.success || !result.data) {
        return { success: false, error: result.error };
      }
      const newProduct = result.data.product;

      if (isCloudMode && activeShopId && firebaseUser) {
        const initialAdj =
          newProduct.stock > 0 ? result.data.state.stockAdjustments[0] : undefined;
        await createProductInCloud(activeShopId, firebaseUser.uid, newProduct, initialAdj);
      } else {
        commitLocalState(result.data.state);
      }

      showToast('success', 'Product Added', `"${newProduct.name}" saved to inventory.`);
      return { success: true, data: newProduct };
    },
    [data, isCloudMode, activeShopId, firebaseUser, commitLocalState, showToast]
  );

  const editProduct = useCallback(
    async (original: Product, input: Omit<ProductInput, 'stock'>): Promise<OperationResult<Product>> => {
      const productId = original.id;
      const result = updateProduct(data, productId, input);
      if (!result.success || !result.data) {
        return { success: false, error: result.error };
      }
      const updated = result.data.product;

      if (isCloudMode && activeShopId && firebaseUser) {
        await updateProductInCloud(activeShopId, firebaseUser.uid, updated, original);
      } else {
        commitLocalState(result.data.state);
      }

      showToast('success', 'Product Updated', `Changes to "${updated.name}" saved.`);
      return { success: true, data: updated };
    },
    [data, isCloudMode, activeShopId, firebaseUser, commitLocalState, showToast]
  );

  const archiveOrRestoreProduct = useCallback(
    async (original: Product, isArchived: boolean): Promise<OperationResult<Product>> => {
      const productId = original.id;
      const result = setProductArchived(data, productId, isArchived);
      if (!result.success || !result.data) {
        return { success: false, error: result.error };
      }
      const updated = result.data.product;

      if (isCloudMode && activeShopId && firebaseUser) {
        await updateProductInCloud(activeShopId, firebaseUser.uid, updated, original);
      } else {
        commitLocalState(result.data.state);
      }

      showToast(
        'info',
        isArchived ? 'Product Archived' : 'Product Restored',
        isArchived
          ? `"${updated.name}" is now hidden from new POS sales while preserving history.`
          : `"${updated.name}" is active for POS sales again.`
      );
      return { success: true, data: updated };
    },
    [data, isCloudMode, activeShopId, firebaseUser, commitLocalState, showToast]
  );

  const removeProductPermanently = useCallback(
    async (original: Product): Promise<OperationResult<void>> => {
      const productId = original.id;
      const target = data.products.find((p) => p.id === productId);
      const initialAdjustmentIds = data.stockAdjustments
        .filter((a) => a.productId === productId)
        .map((a) => a.id);

      const result = deleteProductSafely(data, productId);
      if (!result.success || !result.data) {
        return { success: false, error: result.error };
      }

      if (isCloudMode && activeShopId && firebaseUser) {
        await deleteProductAndInitialAdjustmentsInCloud(
          activeShopId,
          productId,
          initialAdjustmentIds,
          original
        );
      } else {
        commitLocalState(result.data);
      }

      showToast(
        'info',
        'Product Deleted',
        `"${target?.name || 'Product'}" was permanently removed.`
      );
      return { success: true };
    },
    [data, isCloudMode, activeShopId, firebaseUser, commitLocalState, showToast]
  );

  const recordStockAdjustment = useCallback(
    async (original: Product, params: {
      productId: string;
      newStock: number;
      reason: StockAdjustmentReason;
      notes?: string;
    }): Promise<OperationResult<Product>> => {
      const result = adjustProductStock(data, params);
      if (!result.success || !result.data) {
        return { success: false, error: result.error };
      }
      const { product: updatedProd, adjustment } = result.data;

      if (isCloudMode && activeShopId && firebaseUser) {
        await recordStockAdjustmentInCloud(
          activeShopId,
          firebaseUser.uid,
          updatedProd,
          adjustment,
          original
        );
      } else {
        commitLocalState(result.data.state);
      }

      showToast(
        'success',
        'Stock Updated',
        `"${updatedProd.name}" stock adjusted to ${updatedProd.stock} ${updatedProd.unit}.`
      );
      return { success: true, data: updatedProd };
    },
    [data, isCloudMode, activeShopId, firebaseUser, commitLocalState, showToast]
  );

  const completeSale = useCallback(
    async (input: CheckoutInput): Promise<OperationResult<Sale>> => {
      // 1. Validate & compute locally first so POS UI responds immediately and validates stock/units
      const result = processSaleCheckout(data, input);
      if (!result.success || !result.data) {
        return { success: false, error: result.error };
      }
      let sale = result.data.sale;

      if (isCloudMode && activeShopId && firebaseUser) {
        const todayCompact = getTodayDateKey(new Date()).replace(/-/g, '');
        const todayPrefix = `INV-${todayCompact}-`;
        const knownTodayCount = data.sales.filter((s) => s.id.startsWith(todayPrefix)).length;

        const confirmed = await executeCloudSaleCheckoutTransaction(
          activeShopId, firebaseUser.uid, input, knownTodayCount, sale.items
        );
        if (!confirmed.success || !confirmed.data) {
          return { success: false, error: confirmed.error || 'Sale was not confirmed.' };
        }
        sale = confirmed.data;
      } else {
        commitLocalState(result.data.state);
      }

      setActiveReceiptSale(sale);
      showToast('success', 'Sale completed', 'Receipt ' + sale.id + ' recorded via ' + sale.paymentMethod + '.');
      // Receipt delivery is separate from the confirmed sale.
      void registerSaleOnBackend(sale, data.settings).then((registered) => {
        if (!sale.customerPhone?.trim()) return;
        if (!registered) {
          showToast('error', 'Sale saved', 'Receipt registration failed. Retry from sales history.');
          return;
        }
        return sendReceiptViaWhapi(sale, sale.customerPhone, false);
      }).catch(() => showToast('error', 'Sale saved', 'Receipt delivery failed.'));
      return { success: true, data: sale };
    },
    [
      data,
      isCloudMode,
      activeShopId,
      firebaseUser,
      commitLocalState,
      showToast,
      sendReceiptViaWhapi,
    ]
  );

  const voidAndReverseSale = useCallback(
    async (saleId: string, reason: string): Promise<OperationResult<Sale>> => {
      const result = reverseSale(data, saleId, reason);
      if (!result.success || !result.data) {
        return { success: false, error: result.error };
      }
      let reversedSaleObj = result.data.sale;

      if (isCloudMode && activeShopId && firebaseUser) {
        const confirmed = await executeCloudSaleReversalTransaction(
          activeShopId, firebaseUser.uid, saleId, reason
        );
        if (!confirmed.success || !confirmed.data) {
          return { success: false, error: confirmed.error || 'Reversal was not confirmed.' };
        }
        reversedSaleObj = confirmed.data;
      } else {
        commitLocalState(result.data.state);
      }
      setActiveReceiptSale((previous) => previous?.id === saleId ? reversedSaleObj : previous);

      showToast(
        'info',
        'Sale Reversed & Stock Restored',
        `Receipt ${saleId} marked as reversed and item quantities returned to stock.`
      );
      return { success: true, data: reversedSaleObj };
    },
    [data, isCloudMode, activeShopId, firebaseUser, commitLocalState, showToast]
  );

  const createExpense = useCallback(
    async (input: ExpenseInput): Promise<OperationResult<Expense>> => {
      const result = addExpense(data, input);
      if (!result.success || !result.data) {
        return { success: false, error: result.error };
      }
      const newExp = result.data.expense;

      if (isCloudMode && activeShopId && firebaseUser) {
        await createExpenseInCloud(activeShopId, firebaseUser.uid, newExp);
      } else {
        commitLocalState(result.data.state);
      }

      showToast('success', 'Expense Recorded', `"${newExp.title}" logged.`);
      return { success: true, data: newExp };
    },
    [data, isCloudMode, activeShopId, firebaseUser, commitLocalState, showToast]
  );

  const editExpense = useCallback(
    async (original: Expense, input: ExpenseInput): Promise<OperationResult<Expense>> => {
      const expenseId = original.id;
      const result = updateExpense(data, expenseId, input);
      if (!result.success || !result.data) {
        return { success: false, error: result.error };
      }
      const updatedExp = result.data.expense;

      if (isCloudMode && activeShopId && firebaseUser) {
        await updateExpenseInCloud(activeShopId, firebaseUser.uid, updatedExp, original);
      } else {
        commitLocalState(result.data.state);
      }

      showToast('success', 'Expense Updated', `"${updatedExp.title}" updated.`);
      return { success: true, data: updatedExp };
    },
    [data, isCloudMode, activeShopId, firebaseUser, commitLocalState, showToast]
  );

  const removeExpense = useCallback(
    async (original: Expense): Promise<OperationResult<void>> => {
      const expenseId = original.id;
      const result = deleteExpense(data, expenseId);
      if (!result.success || !result.data) {
        return { success: false, error: result.error };
      }

      if (isCloudMode && activeShopId && firebaseUser) {
        await deleteExpenseInCloud(activeShopId, expenseId, original);
      } else {
        commitLocalState(result.data);
      }

      showToast('info', 'Expense Deleted', 'Expense entry removed.');
      return { success: true };
    },
    [data, isCloudMode, activeShopId, firebaseUser, commitLocalState, showToast]
  );

  const saveSettings = useCallback(
    async (updates: Partial<ShopSettings>): Promise<OperationResult<void>> => {
      const result = updateShopSettings(data, updates);
      if (!result.success || !result.data) {
        return { success: false, error: result.error };
      }

      if (isCloudMode && activeShopId && firebaseUser) {
        await updateShopSettingsInCloud(activeShopId, data.settings, updates);
        try {
          await refreshShopProfile();
        } catch {
          showToast('info', 'Settings saved', 'Reload to see your updated preferences.');
          return { success: true };
        }
      } else {
        commitLocalState(result.data);
      }

      showToast('success', 'Settings Saved', 'Shop preferences updated.');
      return { success: true };
    },
    [
      data,
      isCloudMode,
      activeShopId,
      firebaseUser,
      refreshShopProfile,
      commitLocalState,
      showToast,
    ]
  );

  const migrateLocalDataToCloud = useCallback(async (): Promise<MigrationResult> => {
    if (!isCloudMode || !activeShopId || !firebaseUser) {
      return {
        success: false,
        importedProducts: 0,
        importedSales: 0,
        importedExpenses: 0,
        importedAdjustments: 0,
        skippedDuplicates: 0,
        error: 'Sign in to your Cloud Shop first to migrate local data.',
      };
    }

    const res = await importLocalBrowserDataToCloud(activeShopId, firebaseUser.uid);
    if (res.success) {
      showToast(
        'success',
        'Local Data Migrated to Cloud',
        `Imported ${res.importedProducts} products, ${res.importedSales} sales, and ${res.importedExpenses} expenses (${res.skippedDuplicates} duplicates skipped).`
      );
    } else {
      showToast('error', 'Migration Failed', res.error || 'Could not import local data.');
    }
    return res;
  }, [isCloudMode, activeShopId, firebaseUser, showToast]);

  const resetDemoData = useCallback(() => {
    if (isCloudMode) {
      showToast(
        'info',
        'Cloud Mode Active',
        'Demo seed reset only applies to Local Demo Mode and will not overwrite your Cloud Firestore shop.'
      );
      return;
    }
    let freshData: DukaanStoreData;
    try {
      freshData = repoRef.current.resetToDemoSeed();
    } catch {
      showToast('error', 'Could not reset demo', 'Check browser storage and try again.');
      return;
    }
    clearReceiptDeliveries();
    setLocalReceiptDeliveries({});
    setLocalData(freshData);
    setActiveReceiptSale(null);
    showToast(
      'info',
      'Demo Data Reset',
      'Sample Indian Kirana catalog, transactions, and expenses have been restored.'
    );
  }, [isCloudMode, showToast]);

  const [runWrite] = useState(() => createWriteLock());
  const [saving, setSaving] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [offline, setOffline] = useState(() => !navigator.onLine);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  const guard = useCallback(<A extends unknown[], T>(
    action: (...args: A) => Promise<OperationResult<T>>
  ) => async (...args: A): Promise<OperationResult<T>> => {
    if (isCloudMode && (!activeShopId || !firebaseUser || cloudLoading || !navigator.onLine || readError)) {
      const error = 'Check your connection and wait for shop data to load before saving.';
      showToast('error', 'Cannot save', error);
      return { success: false, error };
    }
    try {
      const result = await runWrite(() => action(...args), setSaving);
      if (!result.success) showToast('error', 'Not saved', result.error);
      else setSyncError(false);
      return result;
    } catch {
      const error = isCloudMode
        ? 'Save not confirmed. Check your connection and latest records before retrying.'
        : 'Could not save on this device. Check available browser storage.';
      setSyncError(true);
      showToast('error', 'Save failed', error);
      return { success: false, error };
    }
  }, [runWrite, isCloudMode, activeShopId, firebaseUser, cloudLoading, readError, showToast]);

  const bill = useBillDraft(scope, data.settings.defaultPaymentMethod);
  const value = useMemo<DukaanStoreContextValue>(
    () => ({
      data,
      saving,
      offline,
      syncError: syncError || readError || deliveryError,
      syncLabel: saving ? 'Saving…' : readError || deliveryError ? 'Sync failed' : syncError ? 'Save failed'
        : !isCloudMode ? 'Local storage' : offline ? 'Offline' : cloudLoading ? 'Loading…' : 'Cloud account',
      cloudLoading,
      activePage, salesHistory, bill,
      setActivePage,
      recoveryWarning,
      dismissRecoveryWarning,
      toasts,
      showToast,
      dismissToast,
      activeReceiptSale,
      setActiveReceiptSale,
      quickActionIntent,
      quickActionProductId,
      triggerQuickAction,
      clearQuickAction,
      whapiBackendStatus,
      receiptDeliveries,
      sendReceiptViaWhapi,
      createProduct: guard(createProduct),
      editProduct: guard(editProduct),
      archiveOrRestoreProduct: guard(archiveOrRestoreProduct),
      removeProductPermanently: guard(removeProductPermanently),
      recordStockAdjustment: guard(recordStockAdjustment),
      completeSale: guard(completeSale),
      voidAndReverseSale: guard(voidAndReverseSale),
      createExpense: guard(createExpense),
      editExpense: guard(editExpense),
      removeExpense: guard(removeExpense),
      saveSettings: guard(saveSettings),
      migrateLocalDataToCloud,
      resetDemoData,
    }),
    [
      data,
      isCloudMode,
      guard, saving, offline, syncError, readError, deliveryError,
      cloudLoading,
      activePage, salesHistory, bill, setActivePage,
      recoveryWarning,
      dismissRecoveryWarning,
      toasts,
      showToast,
      dismissToast,
      activeReceiptSale,
      quickActionIntent,
      quickActionProductId,
      triggerQuickAction,
      clearQuickAction,
      whapiBackendStatus,
      receiptDeliveries,
      sendReceiptViaWhapi,
      createProduct,
      editProduct,
      archiveOrRestoreProduct,
      removeProductPermanently,
      recordStockAdjustment,
      completeSale,
      voidAndReverseSale,
      createExpense,
      editExpense,
      removeExpense,
      saveSettings,
      migrateLocalDataToCloud,
      resetDemoData,
    ]
  );

  return <DukaanStoreContext.Provider value={value}>{children}</DukaanStoreContext.Provider>;
};

export function useDukaanStore(): DukaanStoreContextValue {
  const ctx = useContext(DukaanStoreContext);
  if (!ctx) {
    throw new Error('useDukaanStore must be used within a DukaanStoreProvider');
  }
  return ctx;
}
