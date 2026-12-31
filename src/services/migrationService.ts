import {
  collection,
  doc,
  getDocs,
  query,
  where,
  writeBatch,
} from 'firebase/firestore';
import { isLegacyAutoSeededStore } from '../data/seedData';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { DukaanStoreData } from '../types';
import { buildFirestoreExpensePayload } from './expenseService';
import {
  buildFirestoreProductPayload,
  buildFirestoreStockAdjustmentPayload,
} from './productService';
import { buildFirestoreSalePayload } from './salesService';
import { sanitizeLoadedStoreData, STORAGE_KEY } from './storageRepository';

export interface LocalDataSummary {
  hasLocalData: boolean;
  productCount: number;
  saleCount: number;
  expenseCount: number;
  adjustmentCount: number;
  shopName: string;
}

export function inspectLocalBrowserData(): LocalDataSummary {
  if (typeof window === 'undefined' || !window.localStorage) {
    return {
      hasLocalData: false,
      productCount: 0,
      saleCount: 0,
      expenseCount: 0,
      adjustmentCount: 0,
      shopName: '',
    };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw || !raw.trim()) {
      return {
        hasLocalData: false,
        productCount: 0,
        saleCount: 0,
        expenseCount: 0,
        adjustmentCount: 0,
        shopName: '',
      };
    }
    const parsed = JSON.parse(raw);
    const sanitized = sanitizeLoadedStoreData(parsed);
    if (!sanitized.valid || !sanitized.data || isLegacyAutoSeededStore(sanitized.data)) {
      return {
        hasLocalData: false,
        productCount: 0,
        saleCount: 0,
        expenseCount: 0,
        adjustmentCount: 0,
        shopName: '',
      };
    }
    const d = sanitized.data;
    const totalRecords =
      d.products.length + d.sales.length + d.expenses.length + d.stockAdjustments.length;
    return {
      hasLocalData: totalRecords > 0,
      productCount: d.products.length,
      saleCount: d.sales.length,
      expenseCount: d.expenses.length,
      adjustmentCount: d.stockAdjustments.length,
      shopName: d.settings.shopName,
    };
  } catch {
    return {
      hasLocalData: false,
      productCount: 0,
      saleCount: 0,
      expenseCount: 0,
      adjustmentCount: 0,
      shopName: '',
    };
  }
}

export function loadSanitizedLocalBrowserData(): DukaanStoreData | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const sanitized = sanitizeLoadedStoreData(parsed);
    if (!sanitized.valid || !sanitized.data || isLegacyAutoSeededStore(sanitized.data)) {
      return null;
    }
    return sanitized.data;
  } catch {
    return null;
  }
}

export interface MigrationResult {
  success: boolean;
  importedProducts: number;
  importedSales: number;
  importedExpenses: number;
  importedAdjustments: number;
  skippedDuplicates: number;
  error?: string;
}

/**
 * Safely imports records from LocalStorage into the authenticated user's Firestore shop.
 * Checks existing document IDs in Firestore first so repeated clicks never create duplicate records.
 */
export async function importLocalBrowserDataToCloud(
  shopId: string,
  ownerUid: string
): Promise<MigrationResult> {
  const localData = loadSanitizedLocalBrowserData();
  if (!localData) {
    return {
      success: false,
      importedProducts: 0,
      importedSales: 0,
      importedExpenses: 0,
      importedAdjustments: 0,
      skippedDuplicates: 0,
      error: 'No valid local browser data found to import.',
    };
  }

  try {
    // 1. Fetch existing IDs in Firestore to prevent duplicates
    const [existingProdsSnap, existingSalesSnap, existingExpsSnap, existingAdjsSnap] =
      await Promise.all([
        getDocs(
          query(
            collection(db, 'shops', shopId, 'products'),
            where('ownerUid', '==', ownerUid),
            where('shopId', '==', shopId)
          )
        ),
        getDocs(
          query(
            collection(db, 'shops', shopId, 'sales'),
            where('ownerUid', '==', ownerUid),
            where('shopId', '==', shopId)
          )
        ),
        getDocs(
          query(
            collection(db, 'shops', shopId, 'expenses'),
            where('ownerUid', '==', ownerUid),
            where('shopId', '==', shopId)
          )
        ),
        getDocs(
          query(
            collection(db, 'shops', shopId, 'stockAdjustments'),
            where('ownerUid', '==', ownerUid),
            where('shopId', '==', shopId)
          )
        ),
      ]);

    const existingProdIds = new Set(existingProdsSnap.docs.map((d) => d.id));
    const existingSaleIds = new Set(existingSalesSnap.docs.map((d) => d.id));
    const existingExpIds = new Set(existingExpsSnap.docs.map((d) => d.id));
    const existingAdjIds = new Set(existingAdjsSnap.docs.map((d) => d.id));

    let importedProducts = 0;
    let importedSales = 0;
    let importedExpenses = 0;
    let importedAdjustments = 0;
    let skippedDuplicates = 0;

    // Collect write operations in chunks of 400 to respect Firestore's 500-operation batch limit
    const operations: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

    for (const prod of localData.products) {
      const cleanId = prod.id.replace(/[^a-zA-Z0-9_-]/g, '');
      if (!cleanId) continue;
      if (existingProdIds.has(cleanId)) {
        skippedDuplicates += 1;
        continue;
      }
      importedProducts += 1;
      const sanitizedProd = { ...prod, id: cleanId };
      operations.push((batch) => {
        batch.set(
          doc(db, 'shops', shopId, 'products', cleanId),
          buildFirestoreProductPayload(shopId, ownerUid, sanitizedProd, true)
        );
      });
    }

    for (const adj of localData.stockAdjustments) {
      const cleanId = adj.id.replace(/[^a-zA-Z0-9_-]/g, '');
      const cleanProdId = adj.productId.replace(/[^a-zA-Z0-9_-]/g, '');
      if (!cleanId || !cleanProdId) continue;
      if (existingAdjIds.has(cleanId)) {
        skippedDuplicates += 1;
        continue;
      }
      importedAdjustments += 1;
      const sanitizedAdj = { ...adj, id: cleanId, productId: cleanProdId };
      operations.push((batch) => {
        batch.set(
          doc(db, 'shops', shopId, 'stockAdjustments', cleanId),
          buildFirestoreStockAdjustmentPayload(shopId, ownerUid, sanitizedAdj)
        );
      });
    }

    for (const sale of localData.sales) {
      const cleanId = sale.id.replace(/[^a-zA-Z0-9_-]/g, '');
      if (!cleanId || sale.items.length === 0) continue;
      if (existingSaleIds.has(cleanId)) {
        skippedDuplicates += 1;
        continue;
      }
      importedSales += 1;
      const sanitizedSale = { ...sale, id: cleanId };
      operations.push((batch) => {
        batch.set(
          doc(db, 'shops', shopId, 'sales', cleanId),
          buildFirestoreSalePayload(shopId, ownerUid, sanitizedSale, true)
        );
      });
    }

    for (const exp of localData.expenses) {
      const cleanId = exp.id.replace(/[^a-zA-Z0-9_-]/g, '');
      if (!cleanId) continue;
      if (existingExpIds.has(cleanId)) {
        skippedDuplicates += 1;
        continue;
      }
      importedExpenses += 1;
      const sanitizedExp = { ...exp, id: cleanId };
      operations.push((batch) => {
        batch.set(
          doc(db, 'shops', shopId, 'expenses', cleanId),
          buildFirestoreExpensePayload(shopId, ownerUid, sanitizedExp, true)
        );
      });
    }

    const CHUNK_SIZE = 400;
    for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
      const chunk = operations.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const op of chunk) {
        op(batch);
      }
      await batch.commit();
    }

    return {
      success: true,
      importedProducts,
      importedSales,
      importedExpenses,
      importedAdjustments,
      skippedDuplicates,
    };
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Failed to import local data.';
    if (msg.includes('Missing or insufficient permissions')) {
      handleFirestoreError(error, OperationType.WRITE, `shops/${shopId}`);
    }
    return {
      success: false,
      importedProducts: 0,
      importedSales: 0,
      importedExpenses: 0,
      importedAdjustments: 0,
      skippedDuplicates: 0,
      error: msg,
    };
  }
}
