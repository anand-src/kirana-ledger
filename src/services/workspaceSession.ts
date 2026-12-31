import type { ActivePage, PaymentMethod } from '../types';
import { PAYMENT_METHODS } from '../types';

export const routes: Record<ActivePage, string> = {
  dashboard: '/dashboard',
  pos: '/pos',
  inventory: '/inventory',
  expenses: '/expenses',
  reports: '/reports',
  settings: '/settings',
};

export function resolveRoute(path: string) {
  const clean = path.replace(/\/+$/, '');
  const history = clean === '/pos/history';
  const page = history ? 'pos' : (Object.keys(routes) as ActivePage[])
    .find((key) => routes[key] === clean) ?? 'dashboard';
  return { page, history, path: history ? '/pos/history' : routes[page] };
}

export function sessionKey(shop: string | null, uid: string | null) {
  return 'kirana:v1:' + JSON.stringify([shop, uid]);
}

export function readSession(key: string) {
  try { return window.sessionStorage.getItem(key); } catch { return null; }
}

export function saveSession(key: string, value: string | null) {
  try {
    if (value === null) window.sessionStorage.removeItem(key);
    else window.sessionStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export interface CartDraftItem {
  productId: string;
  quantity: number;
  rawInput: string;
}

export interface BillDraft {
  cart: CartDraftItem[];
  paymentMethod: PaymentMethod;
  phone: string;
  pending: boolean;
}

export function parseDraft(raw: string | null): BillDraft | null {
  if (!raw) return null;
  try {
    const draft = JSON.parse(raw);
    if (!Array.isArray(draft.cart) || !draft.cart.length ||
        !PAYMENT_METHODS.includes(draft.paymentMethod) ||
        typeof draft.phone !== 'string' || draft.phone.length > 32 ||
        typeof draft.pending !== 'boolean') return null;
    const seen = new Set<string>();
    for (const item of draft.cart) {
      if (typeof item.productId !== 'string' || !item.productId || seen.has(item.productId) ||
          typeof item.rawInput !== 'string' || !Number.isFinite(item.quantity) ||
          item.quantity < 0 || Number(item.rawInput) !== item.quantity) return null;
      seen.add(item.productId);
    }
    return draft;
  } catch {
    return null;
  }
}
