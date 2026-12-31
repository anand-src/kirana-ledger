import { checkProduct } from './writeSafety';
import {
  collection,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  runTransaction,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  Product,
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
  StockAdjustment,
} from '../types';
import { normalizeQuantity } from '../utils/moneyAndQuantity';

export function buildFirestoreProductPayload(
  shopId: string,
  ownerUid: string,
  product: Product,
  isCreate: boolean
) {
  const base = {
    name: product.name.trim().slice(0, 120),
    sku: (product.sku || '').trim().slice(0, 64),
    category: product.category,
    unit: product.unit,
    costPaise: Math.max(0, Math.min(10000000000, Math.round(product.costPaise))),
    pricePaise: Math.max(0, Math.min(10000000000, Math.round(product.pricePaise))),
    stock: Math.max(0, Math.min(10000000, normalizeQuantity(product.stock, product.unit))),
    lowStockThreshold: Math.max(
      0,
      Math.min(10000000, normalizeQuantity(product.lowStockThreshold, product.unit))
    ),
    isArchived: Boolean(product.isArchived),
    updatedAtIso: product.updatedAt.slice(0, 40),
    updatedAt: serverTimestamp(),
  };

  if (isCreate) {
    return {
      id: product.id,
      shopId,
      ownerUid,
      ...base,
      createdAtIso: product.createdAt.slice(0, 40),
      createdAt: serverTimestamp(),
    };
  }
  return base;
}

export function buildFirestoreStockAdjustmentPayload(
  shopId: string,
  ownerUid: string,
  adjustment: StockAdjustment
) {
  return {
    id: adjustment.id,
    shopId,
    ownerUid,
    productId: adjustment.productId,
    productName: adjustment.productName.trim().slice(0, 120),
    unit: adjustment.unit,
    previousStock: Math.max(0, Math.min(10000000, adjustment.previousStock)),
    newStock: Math.max(0, Math.min(10000000, adjustment.newStock)),
    delta: Math.max(-10000000, Math.min(10000000, adjustment.delta)),
    reason: adjustment.reason,
    notes: (adjustment.notes || '').trim().slice(0, 240),
    timestampIso: adjustment.timestamp.slice(0, 40),
    createdAt: serverTimestamp(),
  };
}

export function mapFirestoreDocToProduct(id: string, d: Record<string, unknown>): Product {
  const validUnits = new Set(PRODUCT_UNITS.map((u) => u.value));
  const validCategories = new Set(PRODUCT_CATEGORIES);
  const unit = validUnits.has(d.unit as any) ? (d.unit as Product['unit']) : 'packet';
  const category = validCategories.has(d.category as any)
    ? (d.category as Product['category'])
    : 'Grains & Pulses';

  return {
    id: String(d.id || id),
    name: String(d.name || 'Product'),
    sku: typeof d.sku === 'string' && d.sku.trim() ? d.sku.trim() : undefined,
    category,
    unit,
    costPaise: typeof d.costPaise === 'number' ? Math.round(d.costPaise) : 0,
    pricePaise: typeof d.pricePaise === 'number' ? Math.round(d.pricePaise) : 0,
    stock: typeof d.stock === 'number' ? normalizeQuantity(d.stock, unit) : 0,
    lowStockThreshold:
      typeof d.lowStockThreshold === 'number'
        ? normalizeQuantity(d.lowStockThreshold, unit)
        : 5,
    isArchived: Boolean(d.isArchived),
    createdAt:
      typeof d.createdAtIso === 'string' && d.createdAtIso
        ? d.createdAtIso
        : new Date().toISOString(),
    updatedAt:
      typeof d.updatedAtIso === 'string' && d.updatedAtIso
        ? d.updatedAtIso
        : new Date().toISOString(),
  };
}

export function mapFirestoreDocToStockAdjustment(
  id: string,
  d: Record<string, unknown>
): StockAdjustment {
  const validUnits = new Set(PRODUCT_UNITS.map((u) => u.value));
  const unit = validUnits.has(d.unit as any) ? (d.unit as Product['unit']) : 'packet';
  return {
    id: String(d.id || id),
    productId: String(d.productId || ''),
    productName: String(d.productName || 'Product'),
    unit,
    previousStock: typeof d.previousStock === 'number' ? d.previousStock : 0,
    newStock: typeof d.newStock === 'number' ? d.newStock : 0,
    delta: typeof d.delta === 'number' ? d.delta : 0,
    reason: (d.reason as StockAdjustment['reason']) || 'Inventory Audit',
    notes: typeof d.notes === 'string' && d.notes.trim() ? d.notes.trim() : undefined,
    timestamp:
      typeof d.timestampIso === 'string' && d.timestampIso
        ? d.timestampIso
        : new Date().toISOString(),
  };
}

export function subscribeToShopProducts(
  shopId: string,
  ownerUid: string,
  onData: (products: Product[]) => void,
  onFailure?: () => void
): () => void {
  const path = `shops/${shopId}/products`;
  const q = query(
    collection(db, 'shops', shopId, 'products'),
    where('ownerUid', '==', ownerUid),
    where('shopId', '==', shopId)
  );
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      const items = snapshot.docs
        .map((docSnap) => mapFirestoreDocToProduct(docSnap.id, docSnap.data()))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items);
    },
    (error) => {
      if (onFailure) return onFailure();
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeToShopStockAdjustments(
  shopId: string,
  ownerUid: string,
  onData: (adjustments: StockAdjustment[]) => void,
  onFailure?: () => void
): () => void {
  const path = `shops/${shopId}/stockAdjustments`;
  const q = query(
    collection(db, 'shops', shopId, 'stockAdjustments'),
    where('ownerUid', '==', ownerUid),
    where('shopId', '==', shopId)
  );
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      const items = snapshot.docs
        .map((docSnap) => mapFirestoreDocToStockAdjustment(docSnap.id, docSnap.data()))
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      onData(items);
    },
    (error) => {
      if (onFailure) return onFailure();
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createProductInCloud(
  shopId: string,
  ownerUid: string,
  product: Product,
  initialAdjustment?: StockAdjustment
): Promise<void> {
  const path = `shops/${shopId}/products/${product.id}`;
  try {
    await runTransaction(db, async (tx) => {
      tx.set(
        doc(db, 'shops', shopId, 'products', product.id),
        buildFirestoreProductPayload(shopId, ownerUid, product, true)
      );
      if (initialAdjustment) {
        tx.set(
          doc(db, 'shops', shopId, 'stockAdjustments', initialAdjustment.id),
          buildFirestoreStockAdjustmentPayload(shopId, ownerUid, initialAdjustment)
        );
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProductInCloud(
  shopId: string,
  ownerUid: string,
  product: Product,
  original: Product
): Promise<void> {
  const path = `shops/${shopId}/products/${product.id}`;
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'shops', shopId, 'products', product.id);
      checkProduct((await tx.get(ref)).data(), original);
      tx.update(ref, buildFirestoreProductPayload(shopId, ownerUid, product, false));
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProductAndInitialAdjustmentsInCloud(
  shopId: string,
  productId: string,
  initialAdjustmentIds: string[],
  original: Product
): Promise<void> {
  const path = `shops/${shopId}/products/${productId}`;
  try {
    await runTransaction(db, async (tx) => {
      const current = await tx.get(doc(db, 'shops', shopId, 'products', original.id));
      checkProduct(current.data(), original);
      tx.delete(doc(db, 'shops', shopId, 'products', productId));
      for (const adjId of initialAdjustmentIds) {
        tx.delete(doc(db, 'shops', shopId, 'stockAdjustments', adjId));
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordStockAdjustmentInCloud(
  shopId: string,
  ownerUid: string,
  updatedProduct: Product,
  adjustment: StockAdjustment,
  original: Product
): Promise<void> {
  const path = `shops/${shopId}/stockAdjustments/${adjustment.id}`;
  try {
    await runTransaction(db, async (tx) => {
      const current = await tx.get(doc(db, 'shops', shopId, 'products', original.id));
      checkProduct(current.data(), original);
      tx.update(
        doc(db, 'shops', shopId, 'products', updatedProduct.id),
        buildFirestoreProductPayload(shopId, ownerUid, updatedProduct, false)
      );
      tx.set(
        doc(db, 'shops', shopId, 'stockAdjustments', adjustment.id),
        buildFirestoreStockAdjustmentPayload(shopId, ownerUid, adjustment)
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
