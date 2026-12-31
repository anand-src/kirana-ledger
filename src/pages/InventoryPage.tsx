import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowUpDown,
  Boxes,
  CheckCircle2,
  Edit3,
  History,
  IndianRupee,
  Plus,
  QrCode,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ProductVisualBadge } from '../components/ProductVisualBadge';
import {
  Button,
  EmptyState,
  FieldLabel,
  Input,
  Select,
  SurfaceCard,
} from '../components/ui/Primitives';
import { useDukaanStore } from '../hooks/useDukaanStore';
import { hasProductHistory } from '../services/businessEngine';
import {
  Product,
  PRODUCT_CATEGORIES,
  PRODUCT_UNITS,
  ProductCategory,
  ProductUnit,
  STOCK_ADJUSTMENT_REASONS,
  StockAdjustmentReason,
} from '../types';
import { formatDisplayDateTime } from '../utils/dateUtils';
import {
  addQuantities,
  allowsFractionalQuantity,
  calculateLineAmountPaise,
  formatINR,
  formatQuantity,
  paiseToRupees,
  rupeesToPaise,
  subtractQuantities,
  validateQuantity,
} from '../utils/moneyAndQuantity';

type StockFilter = 'all' | 'in-stock' | 'low-stock' | 'out-of-stock';
type ArchiveTab = 'active' | 'archived';
type SortField = 'name' | 'stock' | 'price' | 'margin' | 'updated';

export const InventoryPage: React.FC = () => {
  const {
    data,
    quickActionIntent,
    quickActionProductId,
    clearQuickAction,
    createProduct,
    editProduct,
    archiveOrRestoreProduct,
    removeProductPermanently,
    recordStockAdjustment,
  } = useDukaanStore();

  // Filters & sorting
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [stockFilter, setStockFilter] = useState<StockFilter>('all');
  const [archiveTab, setArchiveTab] = useState<ArchiveTab>('active');
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortAsc, setSortAsc] = useState<boolean>(true);

  // Add / Edit Product Slide-Over / Modal State
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [formName, setFormName] = useState('');
  const [formSku, setFormSku] = useState('');
  const [formCategory, setFormCategory] = useState<ProductCategory>('Grains & Pulses');
  const [formUnit, setFormUnit] = useState<ProductUnit>('packet');
  const [formCostRupees, setFormCostRupees] = useState('');
  const [formPriceRupees, setFormPriceRupees] = useState('');
  const [formStock, setFormStock] = useState('');
  const [formThreshold, setFormThreshold] = useState(
    String(data.settings.defaultLowStockThreshold)
  );
  const [formError, setFormError] = useState<string | null>(null);

  // Stock Adjustment Modal State
  const [adjustProduct, setAdjustProduct] = useState<Product | null>(null);
  const [adjustMode, setAdjustMode] = useState<'add' | 'reduce' | 'set'>('add');
  const [adjustQtyInput, setAdjustQtyInput] = useState('');
  const [adjustReason, setAdjustReason] = useState<StockAdjustmentReason>('Supplier Delivery');
  const [adjustNotes, setAdjustNotes] = useState('');
  const [adjustError, setAdjustError] = useState<string | null>(null);

  // Product History & Details Modal State
  const [historyProductId, setHistoryProductId] = useState<string | null>(null);

  // Delete / Archive Confirmation State
  const [deleteCandidate, setDeleteCandidate] = useState<Product | null>(null);

  const openAddProductModal = () => {
    setEditingProduct(null);
    setFormName('');
    setFormSku('');
    setFormCategory('Grains & Pulses');
    setFormUnit('packet');
    setFormCostRupees('');
    setFormPriceRupees('');
    setFormStock('0');
    setFormThreshold(String(data.settings.defaultLowStockThreshold));
    setFormError(null);
    setProductModalOpen(true);
  };

  const openEditProductModal = (product: Product) => {
    setEditingProduct(product);
    setFormName(product.name);
    setFormSku(product.sku || '');
    setFormCategory(product.category);
    setFormUnit(product.unit);
    setFormCostRupees(String(paiseToRupees(product.costPaise)));
    setFormPriceRupees(String(paiseToRupees(product.pricePaise)));
    setFormStock(String(product.stock));
    setFormThreshold(String(product.lowStockThreshold));
    setFormError(null);
    setProductModalOpen(true);
  };

  const openAdjustModal = (product: Product) => {
    setAdjustProduct(product);
    setAdjustMode('add');
    setAdjustQtyInput('');
    setAdjustReason('Supplier Delivery');
    setAdjustNotes('');
    setAdjustError(null);
  };

  useEffect(() => {
    if (quickActionIntent === 'add-product') {
      openAddProductModal();
      clearQuickAction();
    } else if (quickActionIntent === 'adjust-stock' && quickActionProductId) {
      const target = data.products.find((p) => p.id === quickActionProductId);
      if (target) {
        openAdjustModal(target);
      }
      clearQuickAction();
    }
  }, [quickActionIntent, quickActionProductId, data.products, clearQuickAction]);

  // Real-data Inventory Summary Metrics
  const inventoryStats = useMemo(() => {
    const activeProducts = data.products.filter((p) => !p.isArchived);
    const archivedProducts = data.products.filter((p) => p.isArchived);
    let costValuationPaise = 0;
    let retailValuationPaise = 0;
    let lowStockOnlyCount = 0;
    let outOfStockCount = 0;

    for (const p of activeProducts) {
      if (p.stock > 0) {
        costValuationPaise += calculateLineAmountPaise(p.costPaise, p.stock);
        retailValuationPaise += calculateLineAmountPaise(p.pricePaise, p.stock);
      }
      if (p.stock <= 0) {
        outOfStockCount += 1;
      } else if (p.stock <= p.lowStockThreshold) {
        lowStockOnlyCount += 1;
      }
    }

    return {
      activeCount: activeProducts.length,
      archivedCount: archivedProducts.length,
      costValuationPaise,
      retailValuationPaise,
      lowStockOnlyCount,
      outOfStockCount,
    };
  }, [data.products]);

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return data.products
      .filter((product) => {
        if (archiveTab === 'active' && product.isArchived) return false;
        if (archiveTab === 'archived' && !product.isArchived) return false;

        if (categoryFilter !== 'ALL' && product.category !== categoryFilter) {
          return false;
        }

        if (stockFilter === 'out-of-stock' && product.stock > 0) return false;
        if (
          stockFilter === 'low-stock' &&
          (product.stock <= 0 || product.stock > product.lowStockThreshold)
        ) {
          return false;
        }
        if (stockFilter === 'in-stock' && product.stock <= product.lowStockThreshold) {
          return false;
        }

        if (query) {
          const matchesName = product.name.toLowerCase().includes(query);
          const matchesSku = product.sku?.toLowerCase().includes(query);
          const matchesCategory = product.category.toLowerCase().includes(query);
          if (!matchesName && !matchesSku && !matchesCategory) return false;
        }

        return true;
      })
      .sort((a, b) => {
        const dir = sortAsc ? 1 : -1;
        switch (sortField) {
          case 'name':
            return a.name.localeCompare(b.name) * dir;
          case 'stock':
            return (a.stock - b.stock) * dir;
          case 'price':
            return (a.pricePaise - b.pricePaise) * dir;
          case 'margin':
            return (a.pricePaise - a.costPaise - (b.pricePaise - b.costPaise)) * dir;
          case 'updated':
            return a.updatedAt.localeCompare(b.updatedAt) * dir;
          default:
            return 0;
        }
      });
  }, [data.products, archiveTab, categoryFilter, stockFilter, searchQuery, sortField, sortAsc]);

  const handleSortClick = (field: SortField) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(field === 'name');
    }
  };

  // Live Unit Margin Preview for Product Drawer
  const formMarginPreview = useMemo(() => {
    const costConv = rupeesToPaise(formCostRupees);
    const priceConv = rupeesToPaise(formPriceRupees);
    if (!costConv.valid || !priceConv.valid || formPriceRupees.trim() === '') return null;
    const unitProfitPaise = priceConv.paise - costConv.paise;
    const marginPct =
      priceConv.paise > 0 ? Math.round((unitProfitPaise / priceConv.paise) * 100) : 0;
    return {
      unitProfitPaise,
      marginPct,
    };
  }, [formCostRupees, formPriceRupees]);

  // Live Resulting Stock Preview for Stock Adjustment Modal
  const adjustStockPreview = useMemo(() => {
    if (!adjustProduct || adjustQtyInput.trim() === '') return null;
    const num = Number(adjustQtyInput);
    const check = validateQuantity(num, adjustProduct.unit, {
      allowZero: adjustMode === 'set',
      fieldName: 'Quantity',
    });
    if (!check.valid) return { valid: false, error: check.error };

    let nextStock = adjustProduct.stock;
    if (adjustMode === 'add') {
      nextStock = addQuantities(adjustProduct.stock, check.normalized, adjustProduct.unit);
    } else if (adjustMode === 'reduce') {
      nextStock = subtractQuantities(adjustProduct.stock, check.normalized, adjustProduct.unit);
      if (nextStock < 0) {
        return { valid: false, error: 'Resulting stock cannot be negative.' };
      }
    } else {
      nextStock = check.normalized;
    }

    return {
      valid: true,
      nextStock,
      delta: subtractQuantities(nextStock, adjustProduct.stock, adjustProduct.unit),
    };
  }, [adjustProduct, adjustQtyInput, adjustMode]);

  const handleProductFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const costConv = rupeesToPaise(formCostRupees);
    if (!costConv.valid) {
      setFormError(`Purchase Price: ${costConv.error}`);
      return;
    }

    const priceConv = rupeesToPaise(formPriceRupees);
    if (!priceConv.valid) {
      setFormError(`Selling Price: ${priceConv.error}`);
      return;
    }

    const thresholdVal = Number(formThreshold);
    const thresholdCheck = validateQuantity(thresholdVal, formUnit, {
      allowZero: true,
      fieldName: 'Low-stock threshold',
    });
    if (!thresholdCheck.valid) {
      setFormError(thresholdCheck.error || 'Invalid low-stock threshold.');
      return;
    }

    if (editingProduct) {
      const res = await editProduct(editingProduct, {
        name: formName,
        sku: formSku,
        category: formCategory,
        unit: formUnit,
        costPaise: costConv.paise,
        pricePaise: priceConv.paise,
        lowStockThreshold: thresholdCheck.normalized,
      });
      if (!res.success) {
        setFormError(res.error || 'Could not update product.');
        return;
      }
      setProductModalOpen(false);
    } else {
      const stockVal = Number(formStock);
      const stockCheck = validateQuantity(stockVal, formUnit, {
        allowZero: true,
        fieldName: 'Opening stock',
      });
      if (!stockCheck.valid) {
        setFormError(stockCheck.error || 'Invalid opening stock.');
        return;
      }

      const res = await createProduct({
        name: formName,
        sku: formSku,
        category: formCategory,
        unit: formUnit,
        costPaise: costConv.paise,
        pricePaise: priceConv.paise,
        stock: stockCheck.normalized,
        lowStockThreshold: thresholdCheck.normalized,
      });
      if (!res.success) {
        setFormError(res.error || 'Could not add product.');
        return;
      }
      setProductModalOpen(false);
    }
  };

  const handleStockAdjustmentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustProduct) return;
    setAdjustError(null);

    if (adjustQtyInput.trim() === '') {
      setAdjustError('Please enter a quantity.');
      return;
    }

    const enteredNum = Number(adjustQtyInput);
    const qtyValidation = validateQuantity(enteredNum, adjustProduct.unit, {
      allowZero: adjustMode === 'set',
      fieldName: 'Adjustment quantity',
    });
    if (!qtyValidation.valid) {
      setAdjustError(qtyValidation.error || 'Invalid quantity.');
      return;
    }

    let computedNewStock = adjustProduct.stock;
    if (adjustMode === 'add') {
      computedNewStock = addQuantities(
        adjustProduct.stock,
        qtyValidation.normalized,
        adjustProduct.unit
      );
    } else if (adjustMode === 'reduce') {
      computedNewStock = subtractQuantities(
        adjustProduct.stock,
        qtyValidation.normalized,
        adjustProduct.unit
      );
      if (computedNewStock < 0) {
        setAdjustError(
          `Cannot reduce stock below zero (Current stock: ${formatQuantity(
            adjustProduct.stock,
            adjustProduct.unit
          )}).`
        );
        return;
      }
    } else {
      computedNewStock = qtyValidation.normalized;
    }

    const res = await recordStockAdjustment(adjustProduct, {
      productId: adjustProduct.id,
      newStock: computedNewStock,
      reason: adjustReason,
      notes: adjustNotes,
    });

    if (!res.success) {
      setAdjustError(res.error || 'Failed to update stock.');
      return;
    }

    setAdjustProduct(null);
  };

  const candidateHistory = useMemo(() => {
    if (!deleteCandidate) return null;
    const history = hasProductHistory(data, deleteCandidate.id);
    const hasManualAdjustments = data.stockAdjustments.some(
      (a) => a.productId === deleteCandidate.id && a.reason !== 'Initial Stock'
    );
    return {
      ...history,
      mustArchiveInsteadOfDelete: history.saleCount > 0 || hasManualAdjustments,
    };
  }, [data, deleteCandidate]);

  const historyProduct = useMemo(
    () => (historyProductId ? data.products.find((p) => p.id === historyProductId) || null : null),
    [data.products, historyProductId]
  );

  const productHistoryLogs = useMemo(() => {
    if (!historyProduct) return [];
    return data.stockAdjustments.filter((a) => a.productId === historyProduct.id);
  }, [data.stockAdjustments, historyProduct]);

  const productSalesLogs = useMemo(() => {
    if (!historyProduct) return [];
    return data.sales.filter((s) => s.items.some((i) => i.productId === historyProduct.id));
  }, [data.sales, historyProduct]);

  const hasActiveFilters =
    searchQuery.trim() !== '' || categoryFilter !== 'ALL' || stockFilter !== 'all';

  return (
    <div className="space-y-5">
      {/* Unified Inventory Ledger Sheet (Summary Strip + Filter Bar + Product Table) */}
      <SurfaceCard className="border-t-2 border-t-[var(--color-primary)] overflow-hidden">
        {/* Band 1: 4-Cell Hairline-Divided Stock Valuation & Alert Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 divide-y sm:divide-y-0 sm:divide-x divide-[var(--color-border)] border-b border-[var(--color-border)]">
          <div className="lg:col-span-4 p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="ledger-index-label">01. Total Stock Value (At Cost)</span>
                <IndianRupee className="w-4 h-4 text-[var(--color-primary)] shrink-0" />
              </div>
              <p className="metric-hero text-[var(--color-text-primary)] mt-2">
                {formatINR(inventoryStats.costValuationPaise)}
              </p>
            </div>
            <div className="mt-3 pt-2.5 border-t border-[var(--color-border-subtle)] flex items-center justify-between text-xs text-[var(--color-text-secondary)] font-mono tabular-nums">
              <span>Retail Value</span>
              <strong className="text-[var(--color-text-primary)]">
                {formatINR(inventoryStats.retailValuationPaise)}
              </strong>
            </div>
          </div>

          <div className="lg:col-span-3 p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="ledger-index-label">02. Active Products</span>
                <Boxes className="w-4 h-4 text-[var(--color-text-secondary)] shrink-0" />
              </div>
              <p className="metric-value text-[var(--color-text-primary)] mt-2">
                {inventoryStats.activeCount}
              </p>
            </div>
            <p className="mt-3 pt-2.5 border-t border-[var(--color-border-subtle)] text-xs text-[var(--color-text-secondary)] tabular-nums">
              {inventoryStats.archivedCount} archived · {PRODUCT_CATEGORIES.length} categories
            </p>
          </div>

          <div className="lg:col-span-3 p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="ledger-index-label">03. Low Stock Alert</span>
                <AlertTriangle className="w-4 h-4 text-[var(--color-warning)] shrink-0" />
              </div>
              <p className="metric-value text-[var(--color-warning)] mt-2">
                {inventoryStats.lowStockOnlyCount}
              </p>
            </div>
            <div className="mt-3 pt-2.5 border-t border-[var(--color-border-subtle)] flex items-center justify-between text-xs">
              <span className="text-[var(--color-text-secondary)]">At or below min</span>
              <button
                type="button"
                onClick={() => {
                  setArchiveTab('active');
                  setStockFilter(stockFilter === 'low-stock' ? 'all' : 'low-stock');
                }}
                className="font-semibold text-[var(--color-primary)] hover:underline shrink-0"
              >
                {stockFilter === 'low-stock' ? 'Show All' : 'Filter'}
              </button>
            </div>
          </div>

          <div className="lg:col-span-2 p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="ledger-index-label">04. Out of Stock</span>
                <AlertTriangle className="w-4 h-4 text-[var(--color-danger)] shrink-0" />
              </div>
              <p
                className={`metric-value mt-2 ${
                  inventoryStats.outOfStockCount > 0
                    ? 'text-[var(--color-danger)]'
                    : 'text-[var(--color-text-primary)]'
                }`}
              >
                {inventoryStats.outOfStockCount}
              </p>
            </div>
            <div className="mt-3 pt-2.5 border-t border-[var(--color-border-subtle)] flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => {
                  setArchiveTab('active');
                  setStockFilter(stockFilter === 'out-of-stock' ? 'all' : 'out-of-stock');
                }}
                className="font-semibold text-[var(--color-primary)] hover:underline shrink-0"
              >
                {stockFilter === 'out-of-stock' ? 'Show All' : 'Filter Out'}
              </button>
            </div>
          </div>
        </div>

        {/* Band 2: Search, Dropdown Filters & Active/Archived Toolbar (No Duplicate Add Button) */}
        <div className="p-4 border-b border-[var(--color-border)] bg-[var(--color-bg-subtle)]/35 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            {/* Search Input */}
            <div className="md:col-span-6 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="search"
                subtleBg
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search products by name, SKU, or category..."
                aria-label="Search products by name or SKU"
                className="pl-9"
              />
            </div>

            {/* All Categories Dropdown */}
            <div className="md:col-span-3">
              <Select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by product category"
              >
                <option value="ALL">All Categories</option>
                {PRODUCT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Select>
            </div>

            {/* All Stock Status Dropdown */}
            <div className="md:col-span-3 flex items-center gap-2">
              <Select
                value={stockFilter}
                onChange={(e) => setStockFilter(e.target.value as StockFilter)}
                aria-label="Filter by stock status"
              >
                <option value="all">All Stock Status</option>
                <option value="in-stock">In Stock</option>
                <option value="low-stock">Low Stock</option>
                <option value="out-of-stock">Out of Stock</option>
              </Select>
              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSearchQuery('');
                    setCategoryFilter('ALL');
                    setStockFilter('all');
                  }}
                >
                  Reset
                </Button>
              )}
            </div>
          </div>

          {/* Active vs Archived Filter Bar + Quick Status Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-[var(--color-border)] text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center border border-[var(--color-border-strong)] bg-[var(--color-surface)] rounded-[2px] divide-x divide-[var(--color-border)]">
                <button
                  type="button"
                  onClick={() => setArchiveTab('active')}
                  className={`px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    archiveTab === 'active'
                      ? 'bg-[var(--color-primary)] text-white'
                      : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                  }`}
                >
                  Active Catalog ({inventoryStats.activeCount})
                </button>
                <button
                  type="button"
                  onClick={() => setArchiveTab('archived')}
                  className={`px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                    archiveTab === 'archived'
                      ? 'bg-[var(--color-primary)] text-white'
                      : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                  }`}
                >
                  Archived ({inventoryStats.archivedCount})
                </button>
              </div>

              {archiveTab === 'active' && (
                <div className="hidden sm:flex items-center gap-1">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'in-stock', label: 'In Stock' },
                      { id: 'low-stock', label: `Low (${inventoryStats.lowStockOnlyCount})` },
                      { id: 'out-of-stock', label: `Out (${inventoryStats.outOfStockCount})` },
                    ] as { id: StockFilter; label: string }[]
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setStockFilter(s.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-[2px] transition-colors ${
                        stockFilter === s.id
                          ? 'bg-[var(--color-primary-subtle)] text-[var(--color-primary)] font-semibold border border-[var(--color-primary-border)]'
                          : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <span className="text-[var(--color-text-secondary)]">
              Showing <strong className="text-[var(--color-text-primary)]">{filteredProducts.length}</strong>{' '}
              {filteredProducts.length === 1 ? 'product' : 'products'} · Fixed-precision{' '}
              <code className="font-mono text-[11px]">kg</code> &amp;{' '}
              <code className="font-mono text-[11px]">litre</code> enabled
            </span>
          </div>
        </div>

        {/* Band 3: Inventory Table */}
        {filteredProducts.length === 0 ? (
          <EmptyState
            icon={<Boxes className="w-9 h-9" />}
            title={
              data.products.length === 0 && archiveTab === 'active'
                ? 'No products added yet.'
                : `No matching ${archiveTab === 'archived' ? 'archived ' : ''}products found`
            }
            description={
              archiveTab === 'archived'
                ? 'Archived products are hidden from new POS sales while keeping historical receipts and profit reports intact.'
                : data.products.length === 0
                  ? 'Your shop inventory is empty. Add your first product with its purchase cost, selling price, and opening stock to start billing.'
                  : 'Try clearing your search or category filter, or add a new product to your shop catalog.'
            }
            action={
              archiveTab === 'active' ? (
                <Button type="button" variant="primary" size="md" onClick={openAddProductModal}>
                  <Plus className="w-4 h-4" />
                  <span>
                    {data.products.length === 0 ? 'Add your first product' : 'Add Product'}
                  </span>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--color-border-strong)] bg-[var(--color-bg-subtle)]/75 font-mono text-[11px] font-semibold text-[var(--color-text-secondary)]">
                  <th className="py-3 px-4">
                    <button
                      type="button"
                      onClick={() => handleSortClick('name')}
                      className="inline-flex items-center gap-1 hover:text-[var(--color-text-primary)]"
                    >
                      <span>Product</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Purchase Cost (₹)</th>
                  <th className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => handleSortClick('price')}
                      className="inline-flex items-center gap-1 hover:text-[var(--color-text-primary)] ml-auto"
                    >
                      <span>Selling Price (₹)</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => handleSortClick('margin')}
                      className="inline-flex items-center gap-1 hover:text-[var(--color-text-primary)] ml-auto"
                    >
                      <span>Unit Margin</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => handleSortClick('stock')}
                      className="inline-flex items-center gap-1 hover:text-[var(--color-text-primary)] ml-auto"
                    >
                      <span>Stock</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)] text-sm">
                {filteredProducts.map((product) => {
                  const isOut = product.stock <= 0;
                  const isLow = !isOut && product.stock <= product.lowStockThreshold;
                  const highlight = data.settings.enableLowStockHighlight;
                  const unitMarginPaise = product.pricePaise - product.costPaise;

                  return (
                    <tr key={product.id} className="hover:bg-slate-50/90 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <ProductVisualBadge category={product.category} size="md" />
                          <div className="min-w-0">
                            <p className="font-semibold text-[var(--color-text-primary)] text-sm truncate">
                              {product.name}
                            </p>
                            <div className="flex items-center gap-1.5 text-xs text-[var(--color-text-secondary)] mt-0.5">
                              <span>Unit: {product.unit}</span>
                              {product.sku && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono text-[11px]">{product.sku}</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-4 text-xs text-[var(--color-text-secondary)] whitespace-nowrap">
                        {product.category}
                      </td>

                      <td className="py-3 px-4 text-right font-mono text-xs text-[var(--color-text-secondary)] whitespace-nowrap tabular-nums">
                        {paiseToRupees(product.costPaise).toFixed(2)}
                      </td>

                      <td className="py-3 px-4 text-right font-mono text-xs font-bold text-[var(--color-text-primary)] whitespace-nowrap tabular-nums">
                        {paiseToRupees(product.pricePaise).toFixed(2)}
                      </td>

                      <td
                        className={`py-3 px-4 text-right font-mono text-xs font-semibold whitespace-nowrap tabular-nums ${
                          unitMarginPaise >= 0
                            ? 'text-[var(--color-success)]'
                            : 'text-[var(--color-danger)]'
                        }`}
                      >
                        {unitMarginPaise >= 0 ? '+' : ''}
                        {paiseToRupees(unitMarginPaise).toFixed(2)}
                      </td>

                      <td className="py-3 px-4 text-right font-mono text-xs whitespace-nowrap tabular-nums">
                        <span
                          className={`font-bold ${
                            isOut && highlight
                              ? 'text-[var(--color-danger)]'
                              : isLow && highlight
                              ? 'text-[var(--color-warning)]'
                              : 'text-[var(--color-text-primary)]'
                          }`}
                        >
                          {formatQuantity(product.stock, product.unit)}
                        </span>
                        <span className="block text-[10px] text-[var(--color-text-secondary)]">
                          Min: {formatQuantity(product.lowStockThreshold, product.unit)}
                        </span>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap text-xs">
                        {product.isArchived ? (
                          <span className="inline-flex items-center gap-1 text-[var(--color-text-secondary)] font-medium">
                            <Archive className="w-3.5 h-3.5" />
                            <span>Archived</span>
                          </span>
                        ) : isOut ? (
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              highlight
                                ? 'text-[var(--color-danger)]'
                                : 'text-[var(--color-text-secondary)]'
                            }`}
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>Out of Stock</span>
                          </span>
                        ) : isLow ? (
                          <span
                            className={`inline-flex items-center gap-1 font-semibold ${
                              highlight
                                ? 'text-[var(--color-warning)]'
                                : 'text-[var(--color-text-secondary)]'
                            }`}
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>Low Stock</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[var(--color-success)] font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>In Stock</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant="subtle"
                            size="xs"
                            onClick={() => openAdjustModal(product)}
                          >
                            Adjust Stock
                          </Button>
                          <button
                            type="button"
                            onClick={() => openEditProductModal(product)}
                            title="Edit Product"
                            aria-label={`Edit ${product.name}`}
                            className="p-1.5 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-slate-100 rounded-[2px] transition-colors"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setHistoryProductId(product.id)}
                            title="Stock History & Details"
                            aria-label={`View stock history for ${product.name}`}
                            className="p-1.5 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-slate-100 rounded-[2px] transition-colors"
                          >
                            <History className="w-4 h-4" />
                          </button>
                          {product.isArchived && (
                            <button
                              type="button"
                              onClick={() => archiveOrRestoreProduct(product, false)}
                              title="Restore Product to Active Catalog"
                              aria-label={`Restore ${product.name}`}
                              className="p-1.5 text-[var(--color-primary)] hover:bg-emerald-50 rounded-[2px] transition-colors"
                            >
                              <ArchiveRestore className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleteCandidate(product)}
                            title="Archive or Delete Product"
                            aria-label={`Archive or delete ${product.name}`}
                            className="p-1.5 text-slate-400 hover:text-[var(--color-danger)] hover:bg-red-50 rounded-[2px] transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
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

      {/* Add / Edit Product Slide-Over Drawer */}
      {productModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="product-modal-title"
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/55 backdrop-blur-[1px]"
        >
          <div className="bg-[var(--color-surface)] border-l border-[var(--color-border-strong)] w-full max-w-md h-full flex flex-col justify-between shadow-2xl overflow-y-auto">
            <div>
              <div className="px-6 py-5 border-b border-[var(--color-border)] flex items-center justify-between">
                <div>
                  <h3
                    id="product-modal-title"
                    className="font-display text-base font-bold text-[var(--color-text-primary)]"
                  >
                    {editingProduct ? 'Edit Product' : 'Add New Product'}
                  </h3>
                  <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                    {editingProduct
                      ? 'Update pricing, SKU, unit, or low-stock alert threshold'
                      : 'Create a catalog item with unit pricing and opening stock'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  aria-label="Close product form"
                  className="text-slate-400 hover:text-[var(--color-text-primary)] p-1.5 rounded-[2px] hover:bg-slate-100"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form
                id="product-drawer-form"
                onSubmit={handleProductFormSubmit}
                className="p-6 space-y-4"
              >
                {formError && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-[2px] text-xs text-[var(--color-danger)] font-medium">
                    {formError}
                  </div>
                )}

                <div>
                  <FieldLabel required>Product Name</FieldLabel>
                  <Input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g., Amul Milk (500ml) or Loose Sugar"
                  />
                </div>

                <div>
                  <FieldLabel hint="Optional unique code">SKU / Barcode</FieldLabel>
                  <div className="relative">
                    <Input
                      type="text"
                      mono
                      value={formSku}
                      onChange={(e) => setFormSku(e.target.value)}
                      placeholder="e.g., KIR-MILK-500 or 8901262001234"
                      className="pr-9"
                    />
                    <QrCode className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <FieldLabel required>Category</FieldLabel>
                    <Select
                      value={formCategory}
                      onChange={(e) => setFormCategory(e.target.value as ProductCategory)}
                    >
                      {PRODUCT_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div>
                    <FieldLabel required>Unit</FieldLabel>
                    <Select
                      value={formUnit}
                      onChange={(e) => setFormUnit(e.target.value as ProductUnit)}
                    >
                      {PRODUCT_UNITS.map((u) => (
                        <option key={u.value} value={u.value}>
                          {u.label}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <FieldLabel required>Purchase Price (₹)</FieldLabel>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      mono
                      value={formCostRupees}
                      onChange={(e) => setFormCostRupees(e.target.value)}
                      placeholder="0.00"
                    />
                  </div>

                  <div>
                    <FieldLabel required>Selling Price (₹)</FieldLabel>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      required
                      mono
                      value={formPriceRupees}
                      onChange={(e) => setFormPriceRupees(e.target.value)}
                      placeholder="0.00"
                    />
                  </div>
                </div>

                {formMarginPreview && (
                  <div className="p-3 bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-[2px] flex items-center justify-between text-xs">
                    <span className="text-[var(--color-text-secondary)]">
                      Estimated Margin per {formUnit}:
                    </span>
                    <span
                      className={`font-mono font-bold tabular-nums ${
                        formMarginPreview.unitProfitPaise >= 0
                          ? 'text-[var(--color-success)]'
                          : 'text-[var(--color-danger)]'
                      }`}
                    >
                      {formMarginPreview.unitProfitPaise >= 0 ? '+' : ''}
                      {formatINR(formMarginPreview.unitProfitPaise, { showDecimalsIfZero: true })} (
                      {formMarginPreview.marginPct}%)
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3.5">
                  {!editingProduct ? (
                    <div>
                      <FieldLabel required>{`Current Stock (${formUnit})`}</FieldLabel>
                      <Input
                        type="number"
                        step={allowsFractionalQuantity(formUnit) ? '0.001' : '1'}
                        min="0"
                        required
                        mono
                        value={formStock}
                        onChange={(e) => setFormStock(e.target.value)}
                      />
                    </div>
                  ) : (
                    <div>
                      <FieldLabel hint="Use Adjust Stock">Current Stock</FieldLabel>
                      <Input
                        type="text"
                        disabled
                        mono
                        value={formatQuantity(editingProduct.stock, editingProduct.unit)}
                      />
                    </div>
                  )}

                  <div>
                    <FieldLabel required>Low Stock Threshold</FieldLabel>
                    <Input
                      type="number"
                      step={allowsFractionalQuantity(formUnit) ? '0.001' : '1'}
                      min="0"
                      required
                      mono
                      value={formThreshold}
                      onChange={(e) => setFormThreshold(e.target.value)}
                    />
                  </div>
                </div>

                <p className="text-[11px] text-[var(--color-text-secondary)] leading-relaxed">
                  {allowsFractionalQuantity(formUnit)
                    ? `Unit "${formUnit}" supports fractional quantities up to 3 decimal places (e.g. 0.250 ${formUnit}).`
                    : `Unit "${formUnit}" requires whole-number quantities.`}
                </p>
              </form>
            </div>

            <div className="p-6 border-t border-[var(--color-border)] bg-[var(--color-bg-main)]/60 grid grid-cols-2 gap-3">
              <Button
                type="button"
                variant="secondary"
                size="md"
                onClick={() => setProductModalOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" form="product-drawer-form" variant="primary" size="md">
                Save Product
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {adjustProduct && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="adjust-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-[1px]"
        >
          <div className="bg-[var(--color-surface)] border border-[var(--color-border-strong)] border-t-2 border-t-[var(--color-primary)] rounded-[3px] max-w-md w-full p-6">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--color-border)]">
              <div className="flex items-center gap-2.5">
                <ProductVisualBadge category={adjustProduct.category} size="sm" />
                <div>
                  <h3
                    id="adjust-modal-title"
                    className="font-display text-base font-bold text-[var(--color-text-primary)]"
                  >
                    Adjust Stock Level
                  </h3>
                  <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                    {adjustProduct.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAdjustProduct(null)}
                className="text-slate-400 hover:text-[var(--color-text-primary)] p-1 rounded-[2px] hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleStockAdjustmentSubmit} className="mt-4 space-y-4">
              <div className="p-3 bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-[2px] flex items-center justify-between text-xs">
                <span className="text-[var(--color-text-secondary)]">Current Stock in Hand:</span>
                <span className="font-mono font-bold text-[var(--color-text-primary)] tabular-nums">
                  {formatQuantity(adjustProduct.stock, adjustProduct.unit)}
                </span>
              </div>

              {adjustError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-[2px] text-xs text-[var(--color-danger)] font-medium">
                  {adjustError}
                </div>
              )}

              <div>
                <FieldLabel>Adjustment Type</FieldLabel>
                <div className="grid grid-cols-3 border border-[var(--color-border-strong)] rounded-[2px] divide-x divide-[var(--color-border)] overflow-hidden">
                  {(
                    [
                      { id: 'add', label: '+ Add Stock' },
                      { id: 'reduce', label: '− Reduce Stock' },
                      { id: 'set', label: '= Set Exact' },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setAdjustMode(mode.id)}
                      className={`py-2 px-2.5 text-xs font-semibold transition-colors ${
                        adjustMode === mode.id
                          ? 'bg-[var(--color-primary)] text-white'
                          : 'bg-[var(--color-surface)] text-[var(--color-text-primary)] hover:bg-[var(--color-bg-subtle)]'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <FieldLabel required>
                    {adjustMode === 'add'
                      ? `Qty to Add (${adjustProduct.unit})`
                      : adjustMode === 'reduce'
                      ? `Qty to Reduce (${adjustProduct.unit})`
                      : `Exact Stock (${adjustProduct.unit})`}
                  </FieldLabel>
                  <Input
                    type="number"
                    step={allowsFractionalQuantity(adjustProduct.unit) ? '0.001' : '1'}
                    min="0"
                    required
                    mono
                    value={adjustQtyInput}
                    onChange={(e) => setAdjustQtyInput(e.target.value)}
                    placeholder={allowsFractionalQuantity(adjustProduct.unit) ? 'e.g. 2.5' : 'e.g. 10'}
                  />
                </div>

                <div>
                  <FieldLabel required>Reason</FieldLabel>
                  <Select
                    value={adjustReason}
                    onChange={(e) => setAdjustReason(e.target.value as StockAdjustmentReason)}
                  >
                    {STOCK_ADJUSTMENT_REASONS.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              {adjustStockPreview && adjustStockPreview.valid && (
                <div className="p-2.5 bg-[var(--color-primary-subtle)] border border-[var(--color-primary-border)] rounded-[2px] flex items-center justify-between text-xs">
                  <span className="text-[var(--color-text-secondary)]">Resulting Stock:</span>
                  <span className="font-mono font-bold text-[var(--color-primary)] tabular-nums">
                    {formatQuantity(adjustProduct.stock, adjustProduct.unit)} →{' '}
                    {formatQuantity(adjustStockPreview.nextStock!, adjustProduct.unit)}
                  </span>
                </div>
              )}

              <div>
                <FieldLabel hint="Optional">Reference / Notes</FieldLabel>
                <Input
                  type="text"
                  value={adjustNotes}
                  onChange={(e) => setAdjustNotes(e.target.value)}
                  placeholder="e.g., Wholesale delivery from Gupta Traders"
                />
              </div>

              <div className="pt-3 border-t border-[var(--color-border)] flex items-center justify-end gap-2.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setAdjustProduct(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm">
                  Save Adjustment
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Product Details & Stock History Modal */}
      {historyProduct && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="history-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-[1px] overflow-y-auto"
        >
          <div className="bg-[var(--color-surface)] border border-[var(--color-border-strong)] border-t-2 border-t-[var(--color-primary)] rounded-[3px] max-w-2xl w-full p-6 my-8 max-h-[85vh] flex flex-col">
            <div className="flex items-start justify-between pb-4 border-b border-[var(--color-border)]">
              <div className="flex items-center gap-3">
                <ProductVisualBadge category={historyProduct.category} size="md" />
                <div>
                  <h3
                    id="history-modal-title"
                    className="font-display text-base font-bold text-[var(--color-text-primary)]"
                  >
                    {historyProduct.name}
                  </h3>
                  <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                    {historyProduct.category} · Unit: {historyProduct.unit}
                    {historyProduct.sku ? ` · SKU: ${historyProduct.sku}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHistoryProductId(null)}
                className="text-slate-400 hover:text-[var(--color-text-primary)] p-1 rounded-[2px] hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--color-border)] border-b border-[var(--color-border)] bg-[var(--color-bg-main)]/50 text-xs">
              <div className="p-3">
                <span className="text-[var(--color-text-secondary)]">Current Stock</span>
                <p className="font-mono text-sm font-bold text-[var(--color-text-primary)] mt-0.5 tabular-nums">
                  {formatQuantity(historyProduct.stock, historyProduct.unit)}
                </p>
              </div>
              <div className="p-3">
                <span className="text-[var(--color-text-secondary)]">Purchase Cost</span>
                <p className="font-mono text-sm font-bold text-[var(--color-text-primary)] mt-0.5 tabular-nums">
                  {formatINR(historyProduct.costPaise)}
                </p>
              </div>
              <div className="p-3">
                <span className="text-[var(--color-text-secondary)]">Selling Price</span>
                <p className="font-mono text-sm font-bold text-[var(--color-text-primary)] mt-0.5 tabular-nums">
                  {formatINR(historyProduct.pricePaise)}
                </p>
              </div>
              <div className="p-3">
                <span className="text-[var(--color-text-secondary)]">Sales Recorded</span>
                <p className="font-mono text-sm font-bold text-[var(--color-text-primary)] mt-0.5 tabular-nums">
                  {productSalesLogs.length} bills
                </p>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto pt-4 space-y-4">
              <div>
                <h4 className="font-display text-xs font-bold text-[var(--color-text-primary)] mb-2">
                  Stock Adjustment &amp; Reversal History ({productHistoryLogs.length})
                </h4>
                {productHistoryLogs.length === 0 ? (
                  <p className="text-xs text-[var(--color-text-secondary)] py-4">
                    No manual stock adjustments recorded for this product yet.
                  </p>
                ) : (
                  <div className="border border-[var(--color-border)] rounded-[2px] divide-y divide-[var(--color-border)]">
                    {productHistoryLogs.map((log) => (
                      <div key={log.id} className="p-3 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-semibold text-[var(--color-text-primary)]">
                            {log.reason}
                          </span>
                          {log.notes && (
                            <span className="text-[var(--color-text-secondary)] block mt-0.5">
                              {log.notes}
                            </span>
                          )}
                          <span className="text-[11px] text-slate-400 block mt-0.5 tabular-nums">
                            {formatDisplayDateTime(log.timestamp)}
                          </span>
                        </div>
                        <div className="text-right font-mono tabular-nums">
                          <span
                            className={`font-bold ${
                              log.delta >= 0
                                ? 'text-[var(--color-success)]'
                                : 'text-[var(--color-danger)]'
                            }`}
                          >
                            {log.delta >= 0 ? `+${log.delta}` : log.delta} {log.unit}
                          </span>
                          <span className="block text-[11px] text-[var(--color-text-secondary)]">
                            {log.previousStock} → {log.newStock} {log.unit}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="pt-4 mt-4 border-t border-[var(--color-border)] flex items-center justify-between">
              <Button
                type="button"
                variant="subtle"
                size="sm"
                onClick={() => {
                  const prod = historyProduct;
                  setHistoryProductId(null);
                  openAdjustModal(prod);
                }}
              >
                Adjust Stock Now
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setHistoryProductId(null)}
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Safe Product Archive vs Permanent Delete Confirmation Modal */}
      {deleteCandidate && candidateHistory && (
        <ConfirmDialog
          isOpen={true}
          title={
            candidateHistory.mustArchiveInsteadOfDelete
              ? `Archive "${deleteCandidate.name}"?`
              : `Delete or Archive "${deleteCandidate.name}"?`
          }
          description={
            candidateHistory.mustArchiveInsteadOfDelete
              ? `This product is referenced in ${candidateHistory.saleCount} sale(s) and ${candidateHistory.adjustmentCount} stock log(s). To protect historical profit reports and receipts, permanent deletion is disabled. Archiving hides it from new POS sales while keeping all past records intact.`
              : `This product has no historical sales or stock adjustments. You can either Archive it (hide from POS) or Permanently Delete it.`
          }
          confirmLabel={
            candidateHistory.mustArchiveInsteadOfDelete
              ? deleteCandidate.isArchived
                ? 'Keep Archived'
                : 'Archive Product'
              : 'Permanently Delete'
          }
          variant={candidateHistory.mustArchiveInsteadOfDelete ? 'warning' : 'danger'}
          onCancel={() => setDeleteCandidate(null)}
          onConfirm={async () => {
            if (candidateHistory.mustArchiveInsteadOfDelete) {
              if (!(await archiveOrRestoreProduct(deleteCandidate, true)).success) return;
              setDeleteCandidate(null);
            } else {
              if (!(await removeProductPermanently(deleteCandidate)).success) return;
              setDeleteCandidate(null);
            }
          }}
        >
          {!candidateHistory.mustArchiveInsteadOfDelete && !deleteCandidate.isArchived && (
            <div className="p-3 bg-[var(--color-bg-main)] border border-[var(--color-border)] rounded-[2px] flex items-center justify-between text-xs">
              <span className="text-[var(--color-text-secondary)]">
                Prefer to hide without deleting?
              </span>
              <button
                type="button"
                onClick={async () => {
                  if (!(await archiveOrRestoreProduct(deleteCandidate, true)).success) return;
                  setDeleteCandidate(null);
                }}
                className="inline-flex items-center gap-1 font-semibold text-[var(--color-primary)] hover:underline"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>Archive Instead</span>
              </button>
            </div>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
};
