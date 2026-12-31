import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import type { ActivePage, PaymentMethod } from '../types';
import { parseDraft, readSession, resolveRoute, routes, saveSession } from '../services/workspaceSession';
import type { CartDraftItem } from '../services/workspaceSession';

export function useWorkspaceRoute(scope: string) {
  const key = scope + ':page';
  const [route, setRoute] = useState(() => {
    const path = window.location.pathname;
    return resolveRoute(path === '/' ? readSession(key) || path : path);
  });

  useLayoutEffect(() => {
    const { pathname, search, hash } = window.location;
    if (pathname !== route.path) {
      window.history.replaceState(window.history.state, '', route.path + search + hash);
    }
    saveSession(key, route.path);
    document.title = (route.history ? 'Sales History' : route.page === 'pos' ? 'POS' :
      route.page[0].toUpperCase() + route.page.slice(1)) + ' | Kirana Ledger';
    document.documentElement.scrollTop = 0;
  }, [key, route]);

  useEffect(() => {
    const restore = () => setRoute(resolveRoute(window.location.pathname));
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);

  const setActivePage = useCallback((page: ActivePage, history = false) => {
    const target = page === 'pos' && history ? '/pos/history' : routes[page];
    if (window.location.pathname === target) return;
    window.history.pushState(null, '', target);
    setRoute(resolveRoute(target));
  }, []);
  return { activePage: route.page, salesHistory: route.history, setActivePage };
}

// Kept above the POS page so a route change cannot drop an in-flight checkout.
export function useBillDraft(scope: string, defaultMethod: PaymentMethod) {
  const key = scope + ':bill';
  const [initial] = useState(() => parseDraft(readSession(key)));
  const [cart, setCart] = useState<CartDraftItem[]>(initial?.cart ?? []);
  const [paymentMethod, setPaymentMethod] = useState(initial?.paymentMethod ?? defaultMethod);
  const [customerPhone, setCustomerPhone] = useState(initial?.phone ?? '');
  const [needsReview, setNeedsReview] = useState(initial?.pending ?? false);
  const [storageFailed, setStorageFailed] = useState(false);
  const [restored, setRestored] = useState(!!initial);

  useLayoutEffect(() => {
    if (!cart.length) {
      setRestored(false);
      setNeedsReview(false);
      setPaymentMethod(defaultMethod);
    }
    const raw = cart.length ? JSON.stringify({
      cart, paymentMethod, phone: customerPhone, pending: needsReview,
    }) : null;
    setStorageFailed(!saveSession(key, raw));
  }, [key, cart, customerPhone, paymentMethod, needsReview, defaultMethod]);

  const clearBill = useCallback(() => {
    saveSession(key, null);
    setCart([]);
    setCustomerPhone('');
    setNeedsReview(false);
  }, [key]);

  return { cart, setCart, paymentMethod, setPaymentMethod, customerPhone, setCustomerPhone,
    needsReview, setNeedsReview, restored, storageFailed, clearBill };
}
