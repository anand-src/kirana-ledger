import { checkQuote } from './writeSafety';
import {
  collection,
  doc,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  PAYMENT_METHODS,
  Product,
  PRODUCT_UNITS,
  ReceiptDeliveryRecord,
  Sale,
  SaleItem,
  StockAdjustment,
} from '../types';
import { getTodayDateKey } from '../utils/dateUtils';
import {
  addQuantities,
  calculateLineAmountPaise,
  normalizeQuantity,
  subtractQuantities,
  toMilliUnits,
  validateIndianMobileNumber,
  validateQuantity,
} from '../utils/moneyAndQuantity';
import { CheckoutInput, OperationResult } from './businessEngine';
import {
  buildFirestoreProductPayload,
  buildFirestoreStockAdjustmentPayload,
  mapFirestoreDocToProduct,
} from './productService';

export function buildFirestoreSalePayload(
  shopId: string,
  ownerUid: string,
  sale: Sale,
  isCreate: boolean
) {
  const sanitizedItems = sale.items.slice(0, 100).map((item) => ({
    productId: item.productId,
    productName: item.productName.trim().slice(0, 120),
    sku: (item.sku || '').trim().slice(0, 64),
    unit: item.unit,
    quantity: item.quantity,
    unitCostPaise: Math.max(0, Math.round(item.unitCostPaise)),
    unitPricePaise: Math.max(0, Math.round(item.unitPricePaise)),
    lineTotalPaise: Math.max(0, Math.round(item.lineTotalPaise)),
    lineCostPaise: Math.max(0, Math.round(item.lineCostPaise)),
  }));

  if (isCreate) {
    return {
      id: sale.id,
      shopId,
      ownerUid,
      items: sanitizedItems,
      totalRevenuePaise: Math.max(0, Math.round(sale.totalRevenuePaise)),
      totalCogsPaise: Math.max(0, Math.round(sale.totalCogsPaise)),
      grossProfitPaise: Math.round(sale.grossProfitPaise),
      paymentMethod: sale.paymentMethod,
      customerPhone: (sale.customerPhone || '').trim().slice(0, 20),
      customerName: (sale.customerName || '').trim().slice(0, 120),
      status: sale.status,
      reversalReason: (sale.reversalReason || '').trim().slice(0, 240),
      createdAtIso: sale.createdAt.slice(0, 40),
      reversedAtIso: (sale.reversedAt || '').slice(0, 40),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
  }

  return {
    status: sale.status,
    reversalReason: (sale.reversalReason || '').trim().slice(0, 240),
    reversedAtIso: (sale.reversedAt || new Date().toISOString()).slice(0, 40),
    updatedAt: serverTimestamp(),
  };
}

export function mapFirestoreDocToSale(id: string, d: Record<string, unknown>): Sale {
  const validUnits = new Set(PRODUCT_UNITS.map((u) => u.value));
  const rawItems = Array.isArray(d.items) ? d.items : [];
  const items: SaleItem[] = rawItems.map((raw) => {
    const item = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const unit = validUnits.has(item.unit as any)
      ? (item.unit as Product['unit'])
      : 'packet';
    return {
      productId: String(item.productId || ''),
      productName: String(item.productName || 'Item'),
      sku: typeof item.sku === 'string' && item.sku.trim() ? item.sku.trim() : undefined,
      unit,
      quantity: typeof item.quantity === 'number' ? item.quantity : 1,
      unitCostPaise: typeof item.unitCostPaise === 'number' ? Math.round(item.unitCostPaise) : 0,
      unitPricePaise: typeof item.unitPricePaise === 'number' ? Math.round(item.unitPricePaise) : 0,
      lineTotalPaise: typeof item.lineTotalPaise === 'number' ? Math.round(item.lineTotalPaise) : 0,
      lineCostPaise: typeof item.lineCostPaise === 'number' ? Math.round(item.lineCostPaise) : 0,
    };
  });

  const paymentMethod = PAYMENT_METHODS.includes(d.paymentMethod as any)
    ? (d.paymentMethod as Sale['paymentMethod'])
    : 'Cash';

  return {
    id: String(d.id || id),
    items,
    totalRevenuePaise:
      typeof d.totalRevenuePaise === 'number' ? Math.round(d.totalRevenuePaise) : 0,
    totalCogsPaise: typeof d.totalCogsPaise === 'number' ? Math.round(d.totalCogsPaise) : 0,
    grossProfitPaise:
      typeof d.grossProfitPaise === 'number' ? Math.round(d.grossProfitPaise) : 0,
    paymentMethod,
    customerPhone:
      typeof d.customerPhone === 'string' && d.customerPhone.trim()
        ? d.customerPhone.trim()
        : undefined,
    customerName:
      typeof d.customerName === 'string' && d.customerName.trim()
        ? d.customerName.trim()
        : undefined,
    status: d.status === 'REVERSED' ? 'REVERSED' : 'COMPLETED',
    reversalReason:
      typeof d.reversalReason === 'string' && d.reversalReason.trim()
        ? d.reversalReason.trim()
        : undefined,
    createdAt:
      typeof d.createdAtIso === 'string' && d.createdAtIso
        ? d.createdAtIso
        : new Date().toISOString(),
    reversedAt:
      typeof d.reversedAtIso === 'string' && d.reversedAtIso
        ? d.reversedAtIso
        : undefined,
  };
}

export function subscribeToShopSales(
  shopId: string,
  ownerUid: string,
  onData: (sales: Sale[]) => void,
  onFailure?: () => void
): () => void {
  const path = `shops/${shopId}/sales`;
  const q = query(
    collection(db, 'shops', shopId, 'sales'),
    where('ownerUid', '==', ownerUid),
    where('shopId', '==', shopId)
  );
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      const items = snapshot.docs
        .map((docSnap) => mapFirestoreDocToSale(docSnap.id, docSnap.data()))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items);
    },
    (error) => {
      if (onFailure) return onFailure();
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeToShopReceiptDeliveries(
  shopId: string,
  ownerUid: string,
  onData: (records: Record<string, ReceiptDeliveryRecord>) => void,
  onFailure?: () => void
): () => void {
  const path = `shops/${shopId}/receiptDeliveries`;
  const q = query(
    collection(db, 'shops', shopId, 'receiptDeliveries'),
    where('ownerUid', '==', ownerUid),
    where('shopId', '==', shopId)
  );
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      const map: Record<string, ReceiptDeliveryRecord> = {};
      for (const docSnap of snapshot.docs) {
        const d = docSnap.data();
        const saleId = String(d.saleId || docSnap.id);
        map[saleId] = {
          saleId,
          recipientPhone: String(d.recipientPhone || ''),
          normalizedRecipient: String(d.normalizedRecipient || ''),
          status: (d.status as ReceiptDeliveryRecord['status']) || 'idle',
          whapiMessageId:
            typeof d.whapiMessageId === 'string' && d.whapiMessageId
              ? d.whapiMessageId
              : undefined,
          attemptCount: typeof d.attemptCount === 'number' ? d.attemptCount : 1,
          lastAttemptAt:
            typeof d.lastAttemptAt === 'string' && d.lastAttemptAt
              ? d.lastAttemptAt
              : new Date().toISOString(),
          errorMessage:
            typeof d.errorMessage === 'string' && d.errorMessage ? d.errorMessage : undefined,
          errorCode:
            typeof d.errorCode === 'string' && d.errorCode ? d.errorCode : undefined,
        };
      }
      onData(map);
    },
    (error) => {
      if (onFailure) return onFailure();
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function saveReceiptDeliveryInCloud(
  shopId: string,
  ownerUid: string,
  record: ReceiptDeliveryRecord
): Promise<void> {
  const path = `shops/${shopId}/receiptDeliveries/${record.saleId}`;
  try {
    await setDoc(doc(db, 'shops', shopId, 'receiptDeliveries', record.saleId), {
      saleId: record.saleId,
      shopId,
      ownerUid,
      recipientPhone: record.recipientPhone.slice(0, 20),
      normalizedRecipient: record.normalizedRecipient.slice(0, 20),
      status: record.status,
      whapiMessageId: (record.whapiMessageId || '').slice(0, 128),
      attemptCount: Math.max(0, Math.min(1000, Math.round(record.attemptCount))),
      lastAttemptAt: record.lastAttemptAt.slice(0, 40),
      errorMessage: (record.errorMessage || '').slice(0, 300),
      errorCode: (record.errorCode || '').slice(0, 64),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Atomic Cloud Firestore Transaction for POS Checkout:
 * - Reads current product documents and daily invoice counter inside `runTransaction`
 * - Validates live stock and non-archived state for every cart item
 * - Generates collision-free invoice ID (`INV-YYYYMMDD-NNN`)
 * - Deducts stock and writes the completed Sale document atomically
 */
export async function executeCloudSaleCheckoutTransaction(
  shopId: string,
  ownerUid: string,
  input: CheckoutInput,
  knownSalesCountForToday: number,
  quotedItems: SaleItem[]
): Promise<OperationResult<Sale>> {
  if (!input.items || input.items.length === 0) {
    return {
      success: false,
      error: 'Cart is empty. Add at least one product to complete a sale.',
    };
  }
  if (!['Cash', 'UPI', 'Card'].includes(input.paymentMethod)) {
    return { success: false, error: 'Select a valid payment method (Cash, UPI, or Card).' };
  }
  const phoneValidation = validateIndianMobileNumber(input.customerPhone || '');
  if (!phoneValidation.valid) {
    return { success: false, error: phoneValidation.error };
  }

  // Aggregate duplicate product lines
  const mergedOrder: string[] = [];
  const rawQtyMap = new Map<string, number>();
  for (const line of input.items) {
    if (!line.productId || typeof line.quantity !== 'number' || line.quantity <= 0) {
      return { success: false, error: 'Invalid cart item or quantity.' };
    }
    if (!rawQtyMap.has(line.productId)) {
      mergedOrder.push(line.productId);
      rawQtyMap.set(line.productId, line.quantity);
    } else {
      rawQtyMap.set(line.productId, rawQtyMap.get(line.productId)! + line.quantity);
    }
  }

  const now = new Date();
  const timestamp = now.toISOString();
  const dateKeyCompact = getTodayDateKey(now).replace(/-/g, '');
  const counterId = `inv-${dateKeyCompact}`;
  const counterRef = doc(db, 'shops', shopId, 'counters', counterId);

  try {
    const completedSale = await runTransaction(db, async (tx) => {
      // 1. Read all product docs and counter doc first (Firestore transactions require all reads before writes)
      const productSnaps = await Promise.all(
        mergedOrder.map((productId) => tx.get(doc(db, 'shops', shopId, 'products', productId)))
      );
      const counterSnap = await tx.get(counterRef);


      const saleItems: SaleItem[] = [];
      const updatedProducts: Product[] = [];

      for (let i = 0; i < mergedOrder.length; i++) {
        const productId = mergedOrder[i];
        const snap = productSnaps[i];
        if (!snap.exists()) {
          throw new Error(
            'One of the selected products no longer exists in cloud inventory. Checkout aborted.'
          );
        }
        const product = mapFirestoreDocToProduct(snap.id, snap.data());
        checkQuote(product, quotedItems);
        if (product.isArchived) {
          throw new Error(
            `"${product.name}" has been archived and cannot be sold. Remove it from the cart.`
          );
        }

        const rawQty = rawQtyMap.get(productId)!;
        const qtyCheck = validateQuantity(rawQty, product.unit, {
          allowZero: false,
          fieldName: `Quantity for "${product.name}"`,
        });
        if (!qtyCheck.valid) {
          throw new Error(qtyCheck.error || `Invalid quantity for "${product.name}".`);
        }

        const requestedQty = qtyCheck.normalized;
        if (toMilliUnits(requestedQty) > toMilliUnits(product.stock)) {
          throw new Error(
            `Insufficient stock for "${product.name}". Available: ${product.stock} ${product.unit}, Requested: ${requestedQty} ${product.unit}.`
          );
        }

        const remainingStock = subtractQuantities(product.stock, requestedQty, product.unit);
        updatedProducts.push({
          ...product,
          stock: remainingStock,
          updatedAt: timestamp,
        });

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

      // 2. Determine next invoice sequence number
      let nextSeq = knownSalesCountForToday + 1;
      if (counterSnap.exists()) {
        const currentSeq = Number(counterSnap.data().seq) || 0;
        nextSeq = Math.max(nextSeq, currentSeq + 1);
      }
      const invoiceId = `INV-${dateKeyCompact}-${String(nextSeq).padStart(3, '0')}`;

      const totalRevenuePaise = saleItems.reduce((sum, item) => sum + item.lineTotalPaise, 0);
      const totalCogsPaise = saleItems.reduce((sum, item) => sum + item.lineCostPaise, 0);
      const grossProfitPaise = totalRevenuePaise - totalCogsPaise;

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

      // 3. Write updated product stocks
      for (const updatedProd of updatedProducts) {
        tx.update(
          doc(db, 'shops', shopId, 'products', updatedProd.id),
          buildFirestoreProductPayload(shopId, ownerUid, updatedProd, false)
        );
      }

      // 4. Write counter document
      if (counterSnap.exists()) {
        tx.update(counterRef, {
          seq: nextSeq,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(counterRef, {
          id: counterId,
          shopId,
          ownerUid,
          dateKeyCompact,
          seq: nextSeq,
          updatedAt: serverTimestamp(),
        });
      }

      // 5. Write completed Sale document
      tx.set(
        doc(db, 'shops', shopId, 'sales', newSale.id),
        buildFirestoreSalePayload(shopId, ownerUid, newSale, true)
      );

      return newSale;
    });

    return { success: true, data: completedSale };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Cloud checkout failed.';
    if (message.includes('Missing or insufficient permissions')) {
      handleFirestoreError(error, OperationType.WRITE, `shops/${shopId}/sales`);
    }
    return { success: false, error: message };
  }
}

/**
 * Atomic Cloud Firestore Transaction for Sale Reversal:
 * - Verifies sale exists and is COMPLETED
 * - Marks sale as REVERSED with reversalReason and reversedAtIso
 * - Restores stock to each existing product in inventory
 * - Creates a 'Sale Reversal' StockAdjustment audit record for each restored item
 */
export async function executeCloudSaleReversalTransaction(
  shopId: string,
  ownerUid: string,
  saleId: string,
  reason: string
): Promise<OperationResult<Sale>> {
  const trimmedReason = reason.trim();
  if (!trimmedReason) {
    return { success: false, error: 'Please provide a reason for reversing this sale.' };
  }

  const now = new Date();
  const timestamp = now.toISOString();
  const saleRef = doc(db, 'shops', shopId, 'sales', saleId);

  try {
    const reversedSale = await runTransaction(db, async (tx) => {
      const saleSnap = await tx.get(saleRef);
      if (!saleSnap.exists()) {
        throw new Error('Sale transaction not found in cloud database.');
      }
      const existingSale = mapFirestoreDocToSale(saleSnap.id, saleSnap.data());
      if (existingSale.status === 'REVERSED') {
        throw new Error('This sale has already been reversed.');
      }

      const restoredQtyByProduct = new Map<string, number>();
      for (const item of existingSale.items) {
        const prev = restoredQtyByProduct.get(item.productId) || 0;
        restoredQtyByProduct.set(item.productId, prev + item.quantity);
      }

      const productIds = Array.from(restoredQtyByProduct.keys());
      const productSnaps = await Promise.all(
        productIds.map((pid) => tx.get(doc(db, 'shops', shopId, 'products', pid)))
      );

      const updatedSale: Sale = {
        ...existingSale,
        status: 'REVERSED',
        reversalReason: trimmedReason,
        reversedAt: timestamp,
      };

      // Update sale document
      tx.update(saleRef, buildFirestoreSalePayload(shopId, ownerUid, updatedSale, false));

      // Restore stock and create adjustment records for products that still exist
      for (let i = 0; i < productIds.length; i++) {
        const pid = productIds[i];
        const pSnap = productSnaps[i];
        if (!pSnap.exists()) {
          throw new Error('A product is missing. Stock could not be restored. Reversal cancelled.');
        }

        const product = mapFirestoreDocToProduct(pSnap.id, pSnap.data());
        const restoreDelta = normalizeQuantity(restoredQtyByProduct.get(pid)!, product.unit);
        const newStock = addQuantities(product.stock, restoreDelta, product.unit);

        const updatedProduct: Product = {
          ...product,
          stock: newStock,
          updatedAt: timestamp,
        };

        tx.update(
          doc(db, 'shops', shopId, 'products', product.id),
          buildFirestoreProductPayload(shopId, ownerUid, updatedProduct, false)
        );

        const cleanPidSuffix = product.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(-4) || 'item';
        const adjustment: StockAdjustment = {
          id: `adj-rev-${now.getTime()}-${cleanPidSuffix}-${Math.random()
            .toString(36)
            .slice(2, 5)}`,
          productId: product.id,
          productName: product.name,
          unit: product.unit,
          previousStock: product.stock,
          newStock,
          delta: restoreDelta,
          reason: 'Sale Reversal',
          notes: `Restored from reversed receipt ${existingSale.id}: ${trimmedReason}`.slice(
            0,
            240
          ),
          timestamp,
        };

        tx.set(
          doc(db, 'shops', shopId, 'stockAdjustments', adjustment.id),
          buildFirestoreStockAdjustmentPayload(shopId, ownerUid, adjustment)
        );
      }

      return updatedSale;
    });

    return { success: true, data: reversedSale };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Cloud sale reversal failed.';
    if (message.includes('Missing or insufficient permissions')) {
      handleFirestoreError(error, OperationType.UPDATE, `shops/${shopId}/sales/${saleId}`);
    }
    return { success: false, error: message };
  }
}
