import {
  collection,
  runTransaction,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { Expense, EXPENSE_CATEGORIES } from '../types';

export function buildFirestoreExpensePayload(
  shopId: string,
  ownerUid: string,
  expense: Expense,
  isCreate: boolean
) {
  const base = {
    title: expense.title.trim().slice(0, 120),
    category: expense.category,
    amountPaise: Math.max(1, Math.min(100000000000, Math.round(expense.amountPaise))),
    expenseDate: expense.expenseDate.slice(0, 10),
    notes: (expense.notes || '').trim().slice(0, 240),
    updatedAtIso: expense.updatedAt.slice(0, 40),
    updatedAt: serverTimestamp(),
  };

  if (isCreate) {
    return {
      id: expense.id,
      shopId,
      ownerUid,
      ...base,
      createdAtIso: expense.createdAt.slice(0, 40),
      createdAt: serverTimestamp(),
    };
  }
  return base;
}

export function mapFirestoreDocToExpense(
  id: string,
  d: Record<string, unknown>
): Expense {
  const validCategories = new Set(EXPENSE_CATEGORIES);
  const category = validCategories.has(d.category as any)
    ? (d.category as Expense['category'])
    : 'Other';
  return {
    id: String(d.id || id),
    title: String(d.title || 'Expense'),
    category,
    amountPaise: typeof d.amountPaise === 'number' && d.amountPaise > 0 ? Math.round(d.amountPaise) : 100,
    expenseDate:
      typeof d.expenseDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.expenseDate)
        ? d.expenseDate
        : new Date().toISOString().slice(0, 10),
    notes: typeof d.notes === 'string' && d.notes.trim() ? d.notes.trim() : undefined,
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

export function subscribeToShopExpenses(
  shopId: string,
  ownerUid: string,
  onData: (expenses: Expense[]) => void,
  onFailure?: () => void
): () => void {
  const path = `shops/${shopId}/expenses`;
  const q = query(
    collection(db, 'shops', shopId, 'expenses'),
    where('ownerUid', '==', ownerUid),
    where('shopId', '==', shopId)
  );
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      const items = snapshot.docs
        .map((docSnap) => mapFirestoreDocToExpense(docSnap.id, docSnap.data()))
        .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));
      onData(items);
    },
    (error) => {
      if (onFailure) return onFailure();
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createExpenseInCloud(
  shopId: string,
  ownerUid: string,
  expense: Expense
): Promise<void> {
  const path = `shops/${shopId}/expenses/${expense.id}`;
  try {
    await runTransaction(db, async (tx) => {
      tx.set(
        doc(db, 'shops', shopId, 'expenses', expense.id),
        buildFirestoreExpensePayload(shopId, ownerUid, expense, true)
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateExpenseInCloud(
  shopId: string,
  ownerUid: string,
  expense: Expense,
  original: Expense
): Promise<void> {
  const path = `shops/${shopId}/expenses/${expense.id}`;
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'shops', shopId, 'expenses', original.id);
      if ((await tx.get(ref)).data()?.updatedAtIso !== original.updatedAt) {
        throw new Error('Expense changed. Review the latest entry before saving.');
      }
      tx.update(ref, buildFirestoreExpensePayload(shopId, ownerUid, expense, false));
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteExpenseInCloud(
  shopId: string,
  expenseId: string,
  original: Expense
): Promise<void> {
  const path = `shops/${shopId}/expenses/${expenseId}`;
  try {
    await runTransaction(db, async (tx) => {
      const ref = doc(db, 'shops', shopId, 'expenses', original.id);
      if ((await tx.get(ref)).data()?.updatedAtIso !== original.updatedAt) {
        throw new Error('Expense changed. Review the latest entry before saving.');
      }
      tx.delete(ref);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
