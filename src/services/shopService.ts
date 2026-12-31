import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  runTransaction,
} from 'firebase/firestore';
import { createDefaultSettings, CURRENT_SCHEMA_VERSION } from '../data/seedData';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { ShopProfileRecord, ShopSettings, UserProfileRecord } from '../types';

export function buildShopIdForUser(uid: string): string {
  const cleanUid = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 96);
  return `shop-${cleanUid}`;
}

export async function getUserProfile(uid: string): Promise<UserProfileRecord | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      uid: String(data.uid || uid),
      email: String(data.email || ''),
      displayName: String(data.displayName || ''),
      defaultShopId: String(data.defaultShopId || buildShopIdForUser(uid)),
      role: 'owner',
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getShopProfile(shopId: string): Promise<ShopProfileRecord | null> {
  const path = `shops/${shopId}`;
  try {
    const snap = await getDoc(doc(db, 'shops', shopId));
    if (!snap.exists()) return null;
    const d = snap.data();
    const defaults = createDefaultSettings();
    return {
      id: String(d.id || shopId),
      ownerUid: String(d.ownerUid || ''),
      shopName: String(d.shopName || defaults.shopName),
      ownerName: String(d.ownerName || ''),
      shopPhone: String(d.shopPhone || ''),
      shopAddress: String(d.shopAddress || ''),
      gstNumber: String(d.gstNumber || ''),
      currency: 'INR',
      defaultLowStockThreshold:
        typeof d.defaultLowStockThreshold === 'number'
          ? d.defaultLowStockThreshold
          : defaults.defaultLowStockThreshold,
      receiptFooterNote:
        typeof d.receiptFooterNote === 'string'
          ? d.receiptFooterNote
          : defaults.receiptFooterNote,
      enableLowStockHighlight:
        typeof d.enableLowStockHighlight === 'boolean'
          ? d.enableLowStockHighlight
          : defaults.enableLowStockHighlight,
      defaultPaymentMethod:
        d.defaultPaymentMethod === 'Cash' ||
        d.defaultPaymentMethod === 'UPI' ||
        d.defaultPaymentMethod === 'Card'
          ? d.defaultPaymentMethod
          : defaults.defaultPaymentMethod,
      schemaVersion: CURRENT_SCHEMA_VERSION,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export interface CreateShopAndProfileParams {
  uid: string;
  email: string;
  displayName: string;
  shopName: string;
  ownerName: string;
  shopPhone: string;
  shopAddress: string;
  gstNumber?: string;
  receiptFooterNote?: string;
}

export async function createInitialShopAndUserProfile(
  params: CreateShopAndProfileParams
): Promise<{ userProfile: UserProfileRecord; shopProfile: ShopProfileRecord }> {
  const shopId = buildShopIdForUser(params.uid);
  const defaults = createDefaultSettings();

  const sanitizedShopName = (params.shopName.trim() || 'My Kirana Store').slice(0, 80);
  const sanitizedOwnerName = (params.ownerName.trim() || params.displayName.trim() || 'Shopkeeper').slice(0, 120);
  const sanitizedPhone = params.shopPhone.trim().slice(0, 25);
  const sanitizedAddress = params.shopAddress.trim().slice(0, 140);
  const sanitizedGst = (params.gstNumber || '').trim().slice(0, 30);
  const sanitizedFooter = (
    params.receiptFooterNote?.trim() || defaults.receiptFooterNote
  ).slice(0, 140);

  const shopDocPayload = {
    id: shopId,
    ownerUid: params.uid,
    shopName: sanitizedShopName,
    ownerName: sanitizedOwnerName,
    shopPhone: sanitizedPhone,
    shopAddress: sanitizedAddress,
    gstNumber: sanitizedGst,
    currency: 'INR' as const,
    defaultLowStockThreshold: defaults.defaultLowStockThreshold,
    receiptFooterNote: sanitizedFooter,
    enableLowStockHighlight: defaults.enableLowStockHighlight,
    defaultPaymentMethod: defaults.defaultPaymentMethod,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'shops', shopId), shopDocPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `shops/${shopId}`);
  }

  const userDocPayload = {
    uid: params.uid,
    email: (params.email || '').trim().slice(0, 254),
    displayName: sanitizedOwnerName,
    defaultShopId: shopId,
    role: 'owner' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', params.uid), userDocPayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${params.uid}`);
  }

  return {
    userProfile: {
      uid: params.uid,
      email: userDocPayload.email,
      displayName: userDocPayload.displayName,
      defaultShopId: shopId,
      role: 'owner',
    },
    shopProfile: {
      id: shopId,
      ownerUid: params.uid,
      shopName: sanitizedShopName,
      ownerName: sanitizedOwnerName,
      shopPhone: sanitizedPhone,
      shopAddress: sanitizedAddress,
      gstNumber: sanitizedGst,
      currency: 'INR',
      defaultLowStockThreshold: defaults.defaultLowStockThreshold,
      receiptFooterNote: sanitizedFooter,
      enableLowStockHighlight: defaults.enableLowStockHighlight,
      defaultPaymentMethod: defaults.defaultPaymentMethod,
      schemaVersion: CURRENT_SCHEMA_VERSION,
    },
  };
}

export async function updateShopSettingsInCloud(
  shopId: string,
  currentSettings: ShopSettings,
  updates: Partial<ShopSettings>
): Promise<void> {
  const path = `shops/${shopId}`;
  const merged: ShopSettings = {
    ...currentSettings,
    ...updates,
    currency: 'INR',
  };

  const payload = {
    shopName: (merged.shopName.trim() || 'Kirana Ledger Store').slice(0, 80),
    ownerName: (merged.ownerName || '').trim().slice(0, 120),
    shopPhone: (merged.shopPhone || '').trim().slice(0, 25),
    shopAddress: (merged.shopAddress || '').trim().slice(0, 140),
    gstNumber: (merged.gstNumber || '').trim().slice(0, 30),
    defaultLowStockThreshold: Math.max(
      0,
      Math.min(1000000, Math.round(merged.defaultLowStockThreshold || 0))
    ),
    receiptFooterNote: (merged.receiptFooterNote || '').trim().slice(0, 140),
    enableLowStockHighlight: Boolean(merged.enableLowStockHighlight),
    defaultPaymentMethod: merged.defaultPaymentMethod,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    updatedAt: serverTimestamp(),
  };

  try {
    await runTransaction(db, async (tx) => {
      tx.update(doc(db, 'shops', shopId), payload);
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
