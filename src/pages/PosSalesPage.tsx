import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  History,
  LayoutGrid,
  List,
  Minus,
  Plus,
  ReceiptIndianRupee,
  RotateCcw,
  Search,
  ShoppingCart,
  Trash2,
  Wallet,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ProductVisualBadge } from '../components/ProductVisualBadge';
import {
  Button,
  EmptyState,
  FieldLabel,
  Input,
  SurfaceCard,
} from '../components/ui/Primitives';
import { useDukaanStore } from '../hooks/useDukaanStore';
import {
  PAYMENT_METHODS,
  Product,
  PRODUCT_CATEGORIES,
  Sale,
} from '../types';
import { formatDisplayDateTime } from '../utils/dateUtils';
import {
  allowsFractionalQuantity,
  calculateLineAmountPaise,
  formatINR,
  formatQuantity,
  getUnitStep,
  normalizeQuantity,
  paiseToRupees,
  toMilliUnits,
  validateIndianMobileNumber,
  validateQuantity,
} from '../utils/moneyAndQuantity';

export const PosSalesPage: React.FC = () => {
  const {
    data,
    completeSale, bill, salesHistory, setActivePage, cloudLoading, saving,
    voidAndReverseSale,
    setActiveReceiptSale,
    receiptDeliveries,
    triggerQuickAction,
  } = useDukaanStore();

  const subTab = salesHistory ? 'history' : 'counter';
  const [catalogView, setCatalogView] = useState<'grid' | 'list'>('grid');

  // POS Catalog Search & Category Filter
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');

  // Cart & Checkout State
  const { cart, setCart, paymentMethod, setPaymentMethod, customerPhone, setCustomerPhone,
    clearBill, needsReview, setNeedsReview, restored, storageFailed } = bill;
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const isSubmittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const cartPanelRef = useRef<HTMLDivElement>(null);

  // The bill can start lower after restoring a draft or showing a sync warning.
  useLayoutEffect(() => {
    const panel = cartPanelRef.current;
    if (!panel) return;
    const resize = () => {
      const top = Math.max(80, Math.ceil(panel.getBoundingClientRect().top));
      panel.style.setProperty('--bill-top', top + 'px');
    };
    resize();
    window.addEventListener('scroll', resize, { passive: true });
    window.addEventListener('resize', resize);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    observer?.observe(document.body);
    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', resize);
      window.removeEventListener('resize', resize);
    };
  }, [salesHistory, restored, cloudLoading, needsReview, storageFailed]);

  // Transaction History Filters & Reversal State
  const [historySearch, setHistorySearch] = useState('');
  const [historyPaymentFilter, setHistoryPaymentFilter] = useState<string>('ALL');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'ALL' | 'COMPLETED' | 'REVERSED'>(
    'ALL'
  );
  const [reverseCandidate, setReverseCandidate] = useState<Sale | null>(null);
  const [reverseReason, setReverseReason] = useState('Customer returned items / billing correction');
  const [reverseError, setReverseError] = useState<string | null>(null);

  const activeProducts = useMemo(
    () => data.products.filter((p) => !p.isArchived),
    [data.products]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: activeProducts.length };
    for (const cat of PRODUCT_CATEGORIES) {
      counts[cat] = 0;
    }
    for (const p of activeProducts) {
      counts[p.category] = (counts[p.category] || 0) + 1;
    }
    return counts;
  }, [activeProducts]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (selectedCategory !== 'ALL' && p.category !== selectedCategory) return false;
      if (q) {
        const matchName = p.name.toLowerCase().includes(q);
        const matchSku = p.sku?.toLowerCase().includes(q);
        if (!matchName && !matchSku) return false;
      }
      return true;
    });
  }, [activeProducts, selectedCategory, searchQuery]);

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    data.products.forEach((p) => map.set(p.id, p));
    return map;
  }, [data.products]);

  const getCartQtyForProduct = (productId: string): number => {
    const found = cart.find((c) => c.productId === productId);
    return found ? found.quantity : 0;
  };

  const handleAddToCart = (product: Product, incrementQty?: number) => {
    setCheckoutError(null);
    if (product.stock <= 0) {
      setCheckoutError(`"${product.name}" is out of stock.`);
      return;
    }

    const defaultAdd = incrementQty ?? (allowsFractionalQuantity(product.unit) ? 0.5 : 1);
    const existingItem = cart.find((c) => c.productId === product.id);
    const currentQty = existingItem ? existingItem.quantity : 0;
    const desiredQty = normalizeQuantity(currentQty + defaultAdd, product.unit);

    const cappedQty =
      toMilliUnits(desiredQty) > toMilliUnits(product.stock)
        ? product.stock
        : desiredQty;

    if (toMilliUnits(currentQty) >= toMilliUnits(product.stock)) {
      setCheckoutError(
        `Maximum available stock (${formatQuantity(product.stock, product.unit)}) for "${
          product.name
        }" is already in the cart.`
      );
      return;
    }

    if (existingItem) {
      setCart((prev) =>
        prev.map((c) =>
          c.productId === product.id
            ? { ...c, quantity: cappedQty, rawInput: String(cappedQty) }
            : c
        )
      );
    } else {
      const initialQty =
        toMilliUnits(defaultAdd) > toMilliUnits(product.stock)
          ? product.stock
          : normalizeQuantity(defaultAdd, product.unit);
      setCart((prev) => [
        ...prev,
        { productId: product.id, quantity: initialQty, rawInput: String(initialQty) },
      ]);
    }
  };

  const handleStepCartQty = (product: Product, delta: number) => {
    setCheckoutError(null);
    const item = cart.find((c) => c.productId === product.id);
    if (!item) return;

    const rawNext = normalizeQuantity(item.quantity + delta, product.unit);
    if (toMilliUnits(rawNext) <= 0) {
      setCart((prev) => prev.filter((c) => c.productId !== product.id));
      return;
    }

    if (delta > 0 && toMilliUnits(item.quantity) >= toMilliUnits(product.stock)) {
      setCheckoutError(
        `Cannot exceed available stock (${formatQuantity(product.stock, product.unit)}) for "${
          product.name
        }".`
      );
      return;
    }

    const nextQty =
      toMilliUnits(rawNext) > toMilliUnits(product.stock) ? product.stock : rawNext;

    setCart((prev) =>
      prev.map((c) =>
        c.productId === product.id
          ? { ...c, quantity: nextQty, rawInput: String(nextQty) }
          : c
      )
    );
  };

  const handleDirectQtyChange = (product: Product, rawValue: string) => {
    setCheckoutError(null);
    const num = Number(rawValue);
    setCart((prev) =>
      prev.map((c) =>
        c.productId === product.id
          ? {
              ...c,
              rawInput: rawValue,
              quantity: Number.isFinite(num) && num >= 0 ? num : 0,
            }
          : c
      )
    );
  };

  const handleRemoveCartItem = (productId: string) => {
    setCheckoutError(null);
    setCart((prev) => prev.filter((c) => c.productId !== productId));
  };

  const handleClearCart = () => {
    setCheckoutError(null);
    clearBill();
  };

  const detailedCart = useMemo(() => {
    return cart
      .map((c) => {
        const product = productMap.get(c.productId);
        if (!product) return null;
        const qtyValidation = validateQuantity(c.quantity, product.unit, {
          allowZero: false,
          fieldName: product.name,
        });
        const exceedsStock = toMilliUnits(c.quantity) > toMilliUnits(product.stock);
        const lineTotalPaise = qtyValidation.valid
          ? calculateLineAmountPaise(product.pricePaise, qtyValidation.normalized)
          : 0;
        const lineCostPaise = qtyValidation.valid
          ? calculateLineAmountPaise(product.costPaise, qtyValidation.normalized)
          : 0;
        return {
          draft: c,
          product,
          qtyValidation,
          exceedsStock,
          lineTotalPaise,
          lineCostPaise,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [cart, productMap]);

  const cartGrandTotalPaise = useMemo(
    () => detailedCart.reduce((sum, item) => sum + item.lineTotalPaise, 0),
    [detailedCart]
  );

  const cartEstimatedProfitPaise = useMemo(
    () => detailedCart.reduce((sum, item) => sum + (item.lineTotalPaise - item.lineCostPaise), 0),
    [detailedCart]
  );

  const hasCartValidationErrors = useMemo(
    () => detailedCart.some((item) => !item.qtyValidation.valid || item.exceedsStock),
    [detailedCart]
  );

  const unavailable = cloudLoading ? [] : cart.filter((line) => {
    const product = productMap.get(line.productId);
    return !product || product.isArchived;
  });
  const checkoutBlocked = saving || cloudLoading || needsReview || unavailable.length > 0 ||
    !detailedCart.length || hasCartValidationErrors || isSubmitting;

  const handleConfirmSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmittingRef.current || checkoutBlocked) return;
    setCheckoutError(null);

    if (detailedCart.length === 0) {
      setCheckoutError('Add at least one product to the cart before completing a sale.');
      return;
    }

    for (const line of detailedCart) {
      if (line.draft.rawInput.trim() === '' || !line.qtyValidation.valid) {
        setCheckoutError(
          line.qtyValidation.error || `Enter a valid quantity for "${line.product.name}".`
        );
        return;
      }
      if (line.exceedsStock) {
        setCheckoutError(
          `Quantity for "${line.product.name}" (${line.draft.quantity} ${line.product.unit}) exceeds available stock (${line.product.stock} ${line.product.unit}).`
        );
        return;
      }
    }

    const phoneCheck = validateIndianMobileNumber(customerPhone);
    if (!phoneCheck.valid) {
      cartPanelRef.current?.scrollIntoView?.({ block: 'start' });
      document.getElementById('pos-customer-phone')?.focus();
      setCheckoutError(phoneCheck.error || 'Invalid mobile number.');
      return;
    }

    setNeedsReview(true);
    isSubmittingRef.current = true;
    setIsSubmitting(true);

    try {
      const result = await completeSale({
        items: detailedCart.map((line) => ({
          productId: line.product.id,
          quantity: line.qtyValidation.normalized,
        })),
        paymentMethod,
        customerPhone: phoneCheck.cleaned10Digit || undefined,
      });

      if (!result.success) {
        setNeedsReview(false);
        cartPanelRef.current?.scrollIntoView?.({ block: 'start' });
        setCheckoutError(result.error || 'Checkout failed. Stock was not modified.');
        return;
      }

      clearBill();
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const filteredSalesHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return data.sales.filter((sale) => {
      if (historyPaymentFilter !== 'ALL' && sale.paymentMethod !== historyPaymentFilter) {
        return false;
      }
      if (historyStatusFilter !== 'ALL' && sale.status !== historyStatusFilter) {
        return false;
      }
      if (q) {
        const matchId = sale.id.toLowerCase().includes(q);
        const matchPhone = sale.customerPhone?.toLowerCase().includes(q);
        const matchItem = sale.items.some((i) => i.productName.toLowerCase().includes(q));
        if (!matchId && !matchPhone && !matchItem) return false;
      }
      return true;
    });
  }, [data.sales, historySearch, historyPaymentFilter, historyStatusFilter]);

  const historySummary = useMemo(() => {
    let completedRevenuePaise = 0;
    let completedGrossProfitPaise = 0;
    let completedCount = 0;
    let reversedCount = 0;
    for (const s of filteredSalesHistory) {
      if (s.status === 'COMPLETED') {
        completedCount += 1;
        completedRevenuePaise += s.totalRevenuePaise;
        completedGrossProfitPaise += s.grossProfitPaise;
      } else {
        reversedCount += 1;
      }
    }
    return {
      completedRevenuePaise,
      completedGrossProfitPaise,
      completedCount,
      reversedCount,
    };
  }, [filteredSalesHistory]);

  return (
    <div className="space-y-5">
      {storageFailed && <p role="alert">Browser storage is unavailable. Keep this tab open until checkout.</p>}
      {restored && !salesHistory && !needsReview && (
        <p role="status" className="text-sm font-medium">Bill restored. Review current prices and stock before checkout.</p>
      )}
      {needsReview && !saving && !salesHistory && (
        <div role="alert" className="p-3 bg-amber-50 text-amber-950 text-sm">
          Checkout was interrupted. Check Sales History before charging again.
          <button type="button" className="p-2 underline" onClick={() => setActivePage('pos', true)}>Sales History</button>
          <button type="button" className="p-2 underline" onClick={() => setNeedsReview(false)}>I checked, sale is missing</button>
        </div>
      )}
      {!!unavailable.length && !salesHistory && (
        <div role="alert" className="p-3 bg-amber-50 text-amber-950 text-sm">
          {unavailable.length} unavailable item(s). Review the bill before continuing.
          <button type="button" className="p-2 underline" onClick={() => setCart(cart.filter((line) => !unavailable.includes(line)))}>
            Remove unavailable items
          </button>
        </div>
      )}
      {/* Top Sub-Tab Switcher: New Sale (POS) vs Sales History */}
      <SurfaceCard className="px-4 py-3 flex flex-wrap items-center justify-between gap-3 bg-[var(--color-bg-subtle)]/50">
        <div className="inline-flex max-w-full items-center overflow-x-auto border border-[var(--color-border-strong)] bg-[var(--color-surface)] rounded-[2px] divide-x divide-[var(--color-border)]">
          <button
            type="button"
            onClick={() => setActivePage('pos')}
            className={`inline-flex items-center gap-2 px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === 'counter'
                ? 'bg-[var(--color-primary)] text-white'
                : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-subtle)]'
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>New Sale</span>
          </button>
          <button
            type="button"
            onClick={() => setActivePage('pos', true)}
            className={`inline-flex items-center gap-2 px-4 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === 'history'
                ? 'bg-[var(--color-primary)] text-white'
                : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-subtle)]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Sales History ({data.sales.length})</span>
          </button>
        </div>

        {subTab === 'counter' && (
          <div className="flex items-center gap-2.5">
            <span className="text-xs text-[var(--color-text-secondary)] hidden sm:inline">
              Catalog density:
            </span>
            <div className="inline-flex items-center border border-[var(--color-border-strong)] bg-[var(--color-surface)] rounded-[2px] divide-x divide-[var(--color-border)]">
              <button
                type="button"
                onClick={() => setCatalogView('grid')}
                aria-label="Grid view"
                className={`p-1.5 transition-colors ${
                  catalogView === 'grid'
                    ? 'bg-[var(--color-primary)] text-white'
                    : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setCatalogView('list')}
                aria-label="List view"
                className={`p-1.5 transition-colors ${
                  catalogView === 'list'
                    ? 'bg-[var(--color-primary)] text-white'
                    : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </SurfaceCard>

      {subTab === 'counter' ? (
        <div className="pos-grid grid gap-4 items-start">
          {/* Left Pane (7 cols): Product Catalog Ledger Sheet */}
          <SurfaceCard className="min-w-0 overflow-hidden">
            {/* Search & Category Filter Header */}
            <div className="p-4 border-b border-[var(--color-border)] space-y-3 bg-[var(--color-bg-subtle)]/35">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  type="search"
                  subtleBg
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search product by name or scan SKU barcode..."
                  aria-label="Search POS catalog"
                  className="pl-9"
                />
              </div>

              {/* Category Filter Tabs with Real Item Counts */}
              <div className="catalog-chips flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedCategory('ALL')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-[2px] border transition-colors whitespace-nowrap shrink-0 ${
                    selectedCategory === 'ALL'
                      ? 'bg-[var(--color-primary)] border-[var(--color-primary)] text-white'
                      : 'bg-[var(--color-surface)] border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                  }`}
                >
                  All Items ({categoryCounts.ALL || 0})
                </button>
                {PRODUCT_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-[2px] border transition-colors whitespace-nowrap shrink-0 ${
                      selectedCategory === cat
                        ? 'bg-[var(--color-primary)] border-[var(--color-primary)] text-white'
                        : 'bg-[var(--color-surface)] border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                    }`}
                  >
                    {cat} ({categoryCounts[cat] || 0})
                  </button>
                ))}
              </div>
            </div>

            {/* Catalog Display */}
            {filteredCatalog.length === 0 ? (
              <EmptyState
                icon={<Search className="w-8 h-8" />}
                title={
                  activeProducts.length === 0
                    ? 'No products added yet.'
                    : 'No active products match your search'
                }
                description={
                  activeProducts.length === 0
                    ? 'Add your first product to your shop inventory so you can select items and create customer bills here.'
                    : 'Try another keyword or category. Archived products are excluded from new POS sales.'
                }
                action={
                  activeProducts.length === 0 ? (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => triggerQuickAction('add-product')}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add your first product</span>
                    </Button>
                  ) : (
                    (searchQuery || selectedCategory !== 'ALL') && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setSearchQuery('');
                          setSelectedCategory('ALL');
                        }}
                      >
                        Clear Catalog Filter
                      </Button>
                    )
                  )
                }
              />
            ) : catalogView === 'grid' ? (
              <div className="catalog-grid grid gap-2 max-h-[660px] overflow-y-auto">
                {filteredCatalog.map((product) => {
                  const isOut = product.stock <= 0;
                  const isLow = !isOut && product.stock <= product.lowStockThreshold;
                  const inCartQty = getCartQtyForProduct(product.id);
                  const isFractional = allowsFractionalQuantity(product.unit);
                  const highlight = data.settings.enableLowStockHighlight;

                  return (
                    <div
                      key={product.id}
                      className={`group rounded-[3px] border p-3 flex flex-col justify-between transition-colors ${
                        isOut
                          ? 'bg-slate-50 border-[var(--color-border)] opacity-60'
                          : inCartQty > 0
                          ? 'bg-[var(--color-primary-subtle)]/50 border-[var(--color-primary)]'
                          : 'bg-[var(--color-surface)] border-[var(--color-border-strong)] hover:border-[var(--color-primary)]'
                      }`}
                    >
                      <div>
                        <div
                          onClick={() => !isOut && handleAddToCart(product, 1)}
                          className={isOut ? 'cursor-not-allowed' : 'cursor-pointer'}
                        >
                          <ProductVisualBadge category={product.category} size="lg" />
                        </div>

                        <div className="mt-2.5">
                          <p
                            className="text-xs font-bold text-[var(--color-text-primary)] line-clamp-2 leading-snug"
                            title={product.name}
                          >
                            {product.name}
                          </p>
                          <p className="font-mono text-sm font-bold text-[var(--color-text-primary)] mt-1 tabular-nums">
                            {formatINR(product.pricePaise)}
                            <span className="text-[11px] font-normal text-[var(--color-text-secondary)]">
                              {' '}
                              / {product.unit}
                            </span>
                          </p>
                          <p
                            className={`text-[11px] font-medium mt-0.5 tabular-nums ${
                              isOut && highlight
                                ? 'text-[var(--color-danger)] font-semibold'
                                : isLow && highlight
                                ? 'text-[var(--color-warning)] font-semibold'
                                : 'text-[var(--color-success)]'
                            }`}
                          >
                            {isOut
                              ? 'Out of Stock'
                              : `Stock: ${formatQuantity(product.stock, product.unit)}`}
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 pt-2 border-t border-[var(--color-border-subtle)] space-y-1.5">
                        {isFractional && !isOut && (
                          <div className="grid grid-cols-2 gap-1">
                            <button
                              type="button"
                              onClick={() => handleAddToCart(product, 0.25)}
                              className="py-1 px-1.5 text-[10px] font-mono font-semibold text-[var(--color-text-primary)] bg-[var(--color-bg-subtle)] hover:bg-slate-200 border border-[var(--color-border)] rounded-[2px] transition-colors"
                            >
                              +0.25 {product.unit}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAddToCart(product, 0.5)}
                              className="py-1 px-1.5 text-[10px] font-mono font-semibold text-[var(--color-text-primary)] bg-[var(--color-bg-subtle)] hover:bg-slate-200 border border-[var(--color-border)] rounded-[2px] transition-colors"
                            >
                              +0.5 {product.unit}
                            </button>
                          </div>
                        )}

                        <button
                          type="button"
                          disabled={isOut}
                          onClick={() => handleAddToCart(product, 1)}
                          className={`w-full min-h-[34px] py-1.5 px-2.5 rounded-[2px] text-xs font-semibold flex items-center justify-center gap-1 transition-colors border ${
                            isOut
                              ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                              : inCartQty > 0
                              ? 'bg-[var(--color-primary)] text-white border-[var(--color-primary)] hover:bg-[var(--color-primary-hover)]'
                              : 'bg-[var(--color-bg-main)] hover:bg-[var(--color-primary-subtle)] text-[var(--color-text-primary)] hover:text-[var(--color-primary)] border-[var(--color-border-strong)] hover:border-[var(--color-primary)]'
                          }`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>
                            {inCartQty > 0
                              ? `In Bill (${formatQuantity(inCartQty, product.unit)})`
                              : isFractional
                              ? `Add 1 ${product.unit}`
                              : 'Add to Bill'}
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Compact List View */
              <div className="divide-y divide-[var(--color-border)] max-h-[660px] overflow-y-auto">
                {filteredCatalog.map((product) => {
                  const isOut = product.stock <= 0;
                  const isLow = !isOut && product.stock <= product.lowStockThreshold;
                  const inCartQty = getCartQtyForProduct(product.id);
                  const isFractional = allowsFractionalQuantity(product.unit);

                  return (
                    <div
                      key={product.id}
                      className={`py-3 px-4 flex items-center justify-between gap-3 ${
                        isOut ? 'opacity-60' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <ProductVisualBadge category={product.category} size="sm" />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[var(--color-text-primary)] truncate">
                            {product.name}
                          </p>
                          <p className="text-xs text-[var(--color-text-secondary)] font-mono tabular-nums">
                            {formatINR(product.pricePaise)} / {product.unit} ·{' '}
                            <span
                              className={
                                isOut
                                  ? 'text-[var(--color-danger)] font-semibold'
                                  : isLow
                                  ? 'text-[var(--color-warning)] font-semibold'
                                  : 'text-[var(--color-success)]'
                              }
                            >
                              Stock: {formatQuantity(product.stock, product.unit)}
                            </span>
                            {inCartQty > 0
                              ? ` · In Cart: ${formatQuantity(inCartQty, product.unit)}`
                              : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isFractional && !isOut && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleAddToCart(product, 0.25)}
                              className="px-2 py-1 text-xs font-mono bg-[var(--color-bg-subtle)] border border-[var(--color-border)] rounded-[2px] hover:bg-slate-200"
                            >
                              +0.25
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAddToCart(product, 0.5)}
                              className="px-2 py-1 text-xs font-mono bg-[var(--color-bg-subtle)] border border-[var(--color-border)] rounded-[2px] hover:bg-slate-200"
                            >
                              +0.5
                            </button>
                          </>
                        )}
                        <Button
                          type="button"
                          variant={inCartQty > 0 ? 'subtle' : 'secondary'}
                          size="xs"
                          disabled={isOut}
                          onClick={() => handleAddToCart(product, 1)}
                        >
                          <Plus className="w-3 h-3" />
                          <span>{inCartQty > 0 ? 'Add More' : 'Add'}</span>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </SurfaceCard>

          {/* Right Pane (5 cols): Cart & Complete Sale Panel (Dominant Counter Anchor) */}
          <div
            ref={cartPanelRef}
            className="pos-bill min-w-0 bg-[var(--color-surface)] border border-[var(--color-border-strong)] border-t-2 border-t-[var(--color-primary)] rounded-[3px] overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[var(--color-border)] bg-[var(--color-bg-subtle)]/60 flex items-center justify-between">
              <div>
                <span className="ledger-index-label">Counter Register Slip</span>
                <h2 className="font-display text-base font-bold text-[var(--color-text-primary)]">
                  Current Bill
                </h2>
                <p className="text-xs text-[var(--color-text-secondary)]">
                  {detailedCart.length} {detailedCart.length === 1 ? 'line item' : 'line items'} · Non-GST Retail Receipt
                </p>
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearCart}
                  className="text-xs font-semibold text-[var(--color-danger)] hover:underline"
                >
                  Clear Bill
                </button>
              )}
            </div>

            <form id="checkout" onSubmit={handleConfirmSale} className="p-5 space-y-4">
              {checkoutError && (
                <div
                  role="alert"
                  className="p-3 bg-red-50 border border-red-200 rounded-[2px] flex items-start gap-2 text-xs text-[var(--color-danger)] font-medium"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{checkoutError}</span>
                </div>
              )}

              {detailedCart.length === 0 ? (
                <div className="py-12 text-center border border-dashed border-[var(--color-border-strong)] rounded-[3px] bg-[var(--color-bg-main)]/60">
                  <ShoppingCart className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-[var(--color-text-primary)]">
                    Your cart is empty
                  </p>
                  <p className="text-xs text-[var(--color-text-secondary)] mt-1 px-4">
                    Select products from the catalog to build the customer bill.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[var(--color-border)] max-h-[340px] overflow-y-auto pr-1">
                  {detailedCart.map(
                    ({ draft, product, qtyValidation, exceedsStock, lineTotalPaise }) => {
                      const step = getUnitStep(product.unit);
                      const isFractional = allowsFractionalQuantity(product.unit);
                      const hasLineError = !qtyValidation.valid || exceedsStock;

                      return (
                        <div
                          key={product.id}
                          className={`py-3 space-y-2 ${
                            hasLineError ? 'bg-red-50/50 px-2 rounded-[2px]' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <ProductVisualBadge category={product.category} size="sm" />
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-[var(--color-text-primary)] truncate">
                                  {product.name}
                                </p>
                                <p className="text-[11px] font-mono text-[var(--color-text-secondary)] tabular-nums">
                                  ₹{paiseToRupees(product.pricePaise).toFixed(2)} / {product.unit}
                                </p>
                              </div>
                            </div>

                            {/* Quantity Stepper + Direct Input */}
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleStepCartQty(product, -step)}
                                aria-label={`Decrease quantity for ${product.name}`}
                                className="w-7 h-7 flex items-center justify-center border border-[var(--color-border-strong)] rounded-[2px] bg-[var(--color-bg-main)] hover:bg-slate-200 text-[var(--color-text-primary)]"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <input
                                type="number"
                                step={isFractional ? '0.001' : '1'}
                                min={isFractional ? '0.001' : '1'}
                                max={product.stock}
                                value={draft.rawInput}
                                onChange={(e) => handleDirectQtyChange(product, e.target.value)}
                                aria-label={`Quantity for ${product.name} in ${product.unit}`}
                                className={`w-16 h-7 px-1.5 text-center font-mono text-xs font-semibold border rounded-[2px] focus:outline-none tabular-nums ${
                                  hasLineError
                                    ? 'border-[var(--color-danger)] text-[var(--color-danger)] bg-white'
                                    : 'border-[var(--color-border-strong)] text-[var(--color-text-primary)] bg-white focus:border-[var(--color-primary)]'
                                }`}
                              />
                              <button
                                type="button"
                                onClick={() => handleStepCartQty(product, step)}
                                aria-label={`Increase quantity for ${product.name}`}
                                className="w-7 h-7 flex items-center justify-center border border-[var(--color-border-strong)] rounded-[2px] bg-[var(--color-bg-main)] hover:bg-slate-200 text-[var(--color-text-primary)]"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>

                            {/* Line Total + Delete */}
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="font-mono text-xs font-bold text-[var(--color-text-primary)] tabular-nums min-w-[62px] text-right">
                                {formatINR(lineTotalPaise, { showDecimalsIfZero: true })}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemoveCartItem(product.id)}
                                aria-label={`Remove ${product.name}`}
                                className="text-slate-400 hover:text-[var(--color-danger)] p-1 rounded-[2px]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {hasLineError && (
                            <p className="text-[11px] text-[var(--color-danger)] font-medium">
                              {exceedsStock
                                ? `Exceeds available stock (${formatQuantity(
                                    product.stock,
                                    product.unit
                                  )}).`
                                : qtyValidation.error}
                            </p>
                          )}
                        </div>
                      );
                    }
                  )}
                </div>
              )}

              {/* Focal Anchor: Payable Total Breakdown */}
              <div className="pt-3.5 border-t border-[var(--color-border)] space-y-1.5">
                {detailedCart.length > 0 && (
                  <div className="flex items-center justify-between text-xs text-[var(--color-text-secondary)]">
                    <span>Estimated Bill Margin</span>
                    <span className="font-mono font-semibold text-[var(--color-success)] tabular-nums">
                      +{formatINR(cartEstimatedProfitPaise)}
                    </span>
                  </div>
                )}
                <div className="flex items-baseline justify-between pt-1">
                  <span className="font-display text-sm font-bold text-[var(--color-text-primary)]">
                    Payable Total
                  </span>
                  <span className="metric-hero text-[var(--color-primary)]">
                    {formatINR(cartGrandTotalPaise, { showDecimalsIfZero: true })}
                  </span>
                </div>
              </div>

              {/* Payment Method Selector (Clean Architectural Segmented Control, Zero Fake Radio Dots) */}
              <div className="pt-2 border-t border-[var(--color-border)]">
                <FieldLabel>Payment Method</FieldLabel>
                <div className="grid grid-cols-3 border border-[var(--color-border-strong)] rounded-[2px] divide-x divide-[var(--color-border)] overflow-hidden">
                  {PAYMENT_METHODS.map((method) => {
                    const active = paymentMethod === method;
                    return (
                      <button
                        key={method}
                        type="button"
                        onClick={() => setPaymentMethod(method)}
                        className={`py-2 px-3 text-xs font-semibold flex items-center justify-center transition-colors ${
                          active
                            ? 'bg-[var(--color-primary)] text-white'
                            : 'bg-[var(--color-surface)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-[var(--color-bg-subtle)]'
                        }`}
                      >
                        <span>{method}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional Customer WhatsApp Number */}
              <div>
                <FieldLabel htmlFor="pos-customer-phone" hint="Auto-sends WhatsApp receipt">
                  Customer WhatsApp Mobile (Optional)
                </FieldLabel>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-xs font-mono text-[var(--color-text-secondary)] pointer-events-none">
                    +91
                  </span>
                  <Input
                    id="pos-customer-phone"
                    type="tel"
                    inputMode="numeric"
                    mono
                    subtleBg
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="10-digit mobile for WhatsApp receipt"
                    className="pl-11 text-xs"
                  />
                </div>
              </div>

              {/* Sole Dominant Primary CTA on POS Screen */}
              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                disabled={checkoutBlocked}
                className="font-bold tracking-tight"
              >
                {isSubmitting
                  ? 'Completing Sale...'
                  : detailedCart.length > 0
                  ? `Complete Sale · ${formatINR(cartGrandTotalPaise, { showDecimalsIfZero: true })}`
                  : 'Complete Sale'}
              </Button>
            </form>
          </div>

          {cart.length > 0 && (
            <div className="mini-bill no-print">
              <button type="button" className="min-w-0 text-left" aria-label="Review current bill"
                onClick={() => cartPanelRef.current?.scrollIntoView({ block: 'start' })}>
                <span className="block text-xs">{cart.length} {cart.length === 1 ? 'item' : 'items'} / {paymentMethod}</span>
                <strong className="block truncate tabular-nums">{formatINR(cartGrandTotalPaise)}</strong>
              </button>
              <button type="submit" form="checkout" disabled={checkoutBlocked}
                className="min-h-11 px-3 bg-white text-[var(--color-primary)] text-sm font-bold rounded-md disabled:opacity-70">
                {isSubmitting ? 'Saving...' : 'Complete Sale'}
              </button>
            </div>
          )}
        </div>
      ) : (
        /* Sales Transaction History & Safe Reversal Tab (Unified Ledger Sheet) */
        <SurfaceCard className="border-t-2 border-t-[var(--color-primary)] overflow-hidden">
          {/* Band 1: Unified 3-Cell Hairline-Divided History Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-12 divide-y sm:divide-y-0 sm:divide-x divide-[var(--color-border)] border-b border-[var(--color-border)]">
            <div className="lg:col-span-5 p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="ledger-index-label">01. Filtered Completed Revenue</span>
                <ReceiptIndianRupee className="w-4 h-4 text-[var(--color-primary)] shrink-0" />
              </div>
              <p className="metric-hero text-[var(--color-text-primary)] mt-2">
                {formatINR(historySummary.completedRevenuePaise)}
              </p>
            </div>

            <div className="lg:col-span-4 p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="ledger-index-label">02. Filtered Gross Profit</span>
                <Wallet className="w-4 h-4 text-[var(--color-success)] shrink-0" />
              </div>
              <p className="metric-value text-[var(--color-success)] mt-2">
                {formatINR(historySummary.completedGrossProfitPaise)}
              </p>
            </div>

            <div className="lg:col-span-3 p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="ledger-index-label">03. Filtered Bill Status</span>
                <CheckCircle2 className="w-4 h-4 text-[var(--color-primary)] shrink-0" />
              </div>
              <p className="metric-value text-[var(--color-text-primary)] mt-2">
                {historySummary.completedCount}{' '}
                <span className="font-sans text-xs font-medium text-[var(--color-text-secondary)]">
                  completed
                  {historySummary.reversedCount > 0
                    ? ` · ${historySummary.reversedCount} reversed`
                    : ''}
                </span>
              </p>
            </div>
          </div>

          {/* Band 2: Search & Mode/Status Filter Toolbar */}
          <div className="p-4 border-b border-[var(--color-border)] bg-[var(--color-bg-subtle)]/35 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="search"
                subtleBg
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search by Receipt ID (e.g. INV-...), item name, or customer mobile..."
                className="pl-9"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center border border-[var(--color-border-strong)] bg-[var(--color-surface)] rounded-[2px] divide-x divide-[var(--color-border)]">
                {(['ALL', 'UPI', 'Cash', 'Card'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setHistoryPaymentFilter(m)}
                    className={`px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      historyPaymentFilter === m
                        ? 'bg-[var(--color-primary)] text-white'
                        : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                    }`}
                  >
                    {m === 'ALL' ? 'All Modes' : m}
                  </button>
                ))}
              </div>

              <div className="inline-flex items-center border border-[var(--color-border-strong)] bg-[var(--color-surface)] rounded-[2px] divide-x divide-[var(--color-border)]">
                {(
                  [
                    { id: 'ALL', label: 'All Status' },
                    { id: 'COMPLETED', label: 'Completed' },
                    { id: 'REVERSED', label: 'Reversed' },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setHistoryStatusFilter(st.id)}
                    className={`px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      historyStatusFilter === st.id
                        ? 'bg-[var(--color-primary)] text-white'
                        : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Band 3: Sales Voucher Table */}
          {filteredSalesHistory.length === 0 ? (
            <EmptyState
              icon={<History className="w-8 h-8" />}
              title={data.sales.length === 0 ? 'No transactions yet.' : 'No matching sales records'}
              description={
                data.sales.length === 0
                  ? 'Completed and reversed sales bills will appear here once you ring your first sale at the POS counter.'
                  : 'Completed and reversed sales are preserved permanently in transaction history.'
              }
              action={
                data.sales.length === 0 ? (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => setActivePage('pos')}
                  >
                    <ShoppingCart className="w-3.5 h-3.5" />
                    <span>Open POS Counter</span>
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--color-border-strong)] bg-[var(--color-bg-subtle)]/75 font-mono text-[11px] font-semibold text-[var(--color-text-secondary)]">
                    <th className="py-3 px-4">Receipt ID</th>
                    <th className="py-3 px-4">Date &amp; Time</th>
                    <th className="py-3 px-4">Items Sold</th>
                    <th className="py-3 px-4">Payment</th>
                    <th className="py-3 px-4 text-right">Sale Total</th>
                    <th className="py-3 px-4 text-right">Historical COGS</th>
                    <th className="py-3 px-4 text-right">Gross Profit</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border)] text-sm">
                  {filteredSalesHistory.map((sale) => {
                    const isReversed = sale.status === 'REVERSED';
                    return (
                      <tr
                        key={sale.id}
                        className={`hover:bg-slate-50 transition-colors ${
                          isReversed ? 'bg-slate-50/50 opacity-65' : ''
                        }`}
                      >
                        <td className="py-3 px-4 font-mono text-xs font-bold text-[var(--color-primary)] whitespace-nowrap tabular-nums">
                          <button
                            type="button"
                            onClick={() => setActiveReceiptSale(sale)}
                            className="hover:underline"
                          >
                            {sale.id}
                          </button>
                          {isReversed && (
                            <span className="block font-sans text-[11px] font-semibold text-[var(--color-danger)]">
                              Reversed ({sale.reversalReason})
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-[var(--color-text-secondary)] whitespace-nowrap tabular-nums">
                          {formatDisplayDateTime(sale.createdAt)}
                        </td>
                        <td className="py-3 px-4 text-xs text-[var(--color-text-primary)] max-w-xs">
                          <div className="truncate">
                            {sale.items
                              .map((i) => `${i.productName} (${formatQuantity(i.quantity, i.unit)})`)
                              .join(', ')}
                          </div>
                          {(sale.customerPhone || receiptDeliveries[sale.id]) && (
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-[var(--color-text-secondary)] mt-0.5">
                              {sale.customerPhone && <span>Ph: +91 {sale.customerPhone}</span>}
                              {sale.customerPhone && receiptDeliveries[sale.id] && (
                                <span aria-hidden="true">·</span>
                              )}
                              {receiptDeliveries[sale.id] && (
                                <span
                                  className={`font-sans text-[11px] font-semibold ${
                                    receiptDeliveries[sale.id].status === 'delivered'
                                      ? 'text-[var(--color-success)]'
                                      : receiptDeliveries[sale.id].status === 'accepted'
                                      ? 'text-[var(--color-primary)]'
                                      : receiptDeliveries[sale.id].status === 'sending'
                                      ? 'text-sky-700'
                                      : 'text-[var(--color-danger)]'
                                  }`}
                                >
                                  {receiptDeliveries[sale.id].status === 'delivered'
                                    ? 'WhatsApp Delivered'
                                    : receiptDeliveries[sale.id].status === 'accepted'
                                    ? 'WhatsApp Sent'
                                    : receiptDeliveries[sale.id].status === 'sending'
                                    ? 'WhatsApp Sending...'
                                    : 'WhatsApp Failed'}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium text-[var(--color-text-secondary)] whitespace-nowrap">
                          {sale.paymentMethod}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs font-bold text-[var(--color-text-primary)] whitespace-nowrap tabular-nums">
                          {formatINR(sale.totalRevenuePaise)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs text-[var(--color-text-secondary)] whitespace-nowrap tabular-nums">
                          {formatINR(sale.totalCogsPaise)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-[var(--color-success)] whitespace-nowrap tabular-nums">
                          {isReversed ? '₹0' : formatINR(sale.grossProfitPaise)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="subtle"
                              size="xs"
                              onClick={() => setActiveReceiptSale(sale)}
                            >
                              Receipt / WhatsApp
                            </Button>
                            {!isReversed && (
                              <Button
                                type="button"
                                variant="danger"
                                size="xs"
                                onClick={() => {
                                  setReverseCandidate(sale);
                                  setReverseReason('Customer returned items / billing correction');
                                  setReverseError(null);
                                }}
                                title="Reverse Sale & Restore Stock"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Reverse</span>
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </SurfaceCard>
      )}

      {/* Safe Sale Reversal Modal */}
      {reverseCandidate && (
        <ConfirmDialog
          isOpen={true}
          title={`Reverse Sale ${reverseCandidate.id}?`}
          description={`Completed sales cannot be silently deleted. Reversing this bill marks ${reverseCandidate.id} as REVERSED, restores exact sold quantities back to inventory, and excludes its ${formatINR(reverseCandidate.totalRevenuePaise)} total from revenue and profit reports.`}
          confirmLabel="Confirm Sale Reversal"
          variant="danger"
          onCancel={() => setReverseCandidate(null)}
          onConfirm={async () => {
            if (!reverseReason.trim()) {
              setReverseError('Please enter a reason for reversing this sale.');
              return;
            }
            const res = await voidAndReverseSale(reverseCandidate.id, reverseReason);
            if (!res.success) {
              setReverseError(res.error || 'Could not reverse sale.');
              return;
            }
            setReverseCandidate(null);
          }}
        >
          <div className="space-y-2">
            {reverseError && (
              <p className="text-xs text-[var(--color-danger)] font-medium">{reverseError}</p>
            )}
            <FieldLabel required>Reversal Reason (Required for Audit Log)</FieldLabel>
            <Input
              type="text"
              required
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              placeholder="e.g., Customer returned items or wrong item billed"
            />
          </div>
        </ConfirmDialog>
      )}
    </div>
  );
};
