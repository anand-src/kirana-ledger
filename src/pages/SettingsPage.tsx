import React, { useEffect, useMemo, useState } from 'react';
import {
  Cloud,
  Database,
  LogOut,
  Printer,
  Save,
  Store,
  UploadCloud,
} from 'lucide-react';
import {
  Button,
  FieldLabel,
  Input,
  Select,
  SurfaceCard,
} from '../components/ui/Primitives';
import { useAuth } from '../contexts/AuthContext';
import { useDukaanStore } from '../hooks/useDukaanStore';
import { inspectLocalBrowserData } from '../services/migrationService';
import { PAYMENT_METHODS, PaymentMethod } from '../types';

export const SettingsPage: React.FC = () => {
  const { data, syncLabel, saveSettings, migrateLocalDataToCloud } = useDukaanStore();
  const { isCloudMode, firebaseUser, logout } = useAuth();
  const { settings } = data;

  const [shopName, setShopName] = useState(settings.shopName);
  const [ownerName, setOwnerName] = useState(settings.ownerName || '');
  const [shopPhone, setShopPhone] = useState(settings.shopPhone);
  const [shopAddress, setShopAddress] = useState(settings.shopAddress);
  const [gstNumber, setGstNumber] = useState(settings.gstNumber || '');
  const [defaultLowStockThreshold, setDefaultLowStockThreshold] = useState(
    String(settings.defaultLowStockThreshold)
  );
  const [defaultPaymentMethod, setDefaultPaymentMethod] = useState<PaymentMethod>(
    settings.defaultPaymentMethod
  );
  const [receiptFooterNote, setReceiptFooterNote] = useState(settings.receiptFooterNote);
  const [enableLowStockHighlight, setEnableLowStockHighlight] = useState(
    settings.enableLowStockHighlight
  );

  const [formError, setFormError] = useState<string | null>(null);
  const [migrating, setMigrating] = useState(false);

  const localSummary = useMemo(() => inspectLocalBrowserData(), [data]);

  useEffect(() => {
    setShopName(settings.shopName);
    setOwnerName(settings.ownerName || '');
    setShopPhone(settings.shopPhone);
    setShopAddress(settings.shopAddress);
    setGstNumber(settings.gstNumber || '');
    setDefaultLowStockThreshold(String(settings.defaultLowStockThreshold));
    setDefaultPaymentMethod(settings.defaultPaymentMethod);
    setReceiptFooterNote(settings.receiptFooterNote);
    setEnableLowStockHighlight(settings.enableLowStockHighlight);
  }, [settings.shopName, settings.ownerName, settings.shopPhone, settings.shopAddress,
    settings.gstNumber, settings.defaultLowStockThreshold, settings.defaultPaymentMethod,
    settings.receiptFooterNote, settings.enableLowStockHighlight]);

  const isDirty = useMemo(() => {
    return (
      shopName.trim() !== settings.shopName ||
      ownerName.trim() !== (settings.ownerName || '') ||
      shopPhone.trim() !== settings.shopPhone ||
      shopAddress.trim() !== settings.shopAddress ||
      gstNumber.trim() !== (settings.gstNumber || '') ||
      Number(defaultLowStockThreshold) !== settings.defaultLowStockThreshold ||
      defaultPaymentMethod !== settings.defaultPaymentMethod ||
      receiptFooterNote.trim() !== settings.receiptFooterNote ||
      enableLowStockHighlight !== settings.enableLowStockHighlight
    );
  }, [
    shopName,
    ownerName,
    shopPhone,
    shopAddress,
    gstNumber,
    defaultLowStockThreshold,
    defaultPaymentMethod,
    receiptFooterNote,
    enableLowStockHighlight,
    settings,
  ]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const parsedThreshold = Number(defaultLowStockThreshold);
    if (!Number.isFinite(parsedThreshold) || parsedThreshold < 0) {
      setFormError('Default low-stock threshold must be zero or greater.');
      return;
    }

    const res = await saveSettings({
      shopName,
      ownerName,
      shopPhone,
      shopAddress,
      gstNumber,
      defaultLowStockThreshold: Math.round(parsedThreshold),
      defaultPaymentMethod,
      receiptFooterNote: receiptFooterNote.trim(),
      enableLowStockHighlight,
    });

    if (!res.success) {
      setFormError(res.error || 'Could not save settings.');
    }
  };

  const handleMigrateLocalToCloud = async () => {
    setMigrating(true);
    try {
      await migrateLocalDataToCloud();
    } finally {
      setMigrating(false);
    }
  };

  const activeProductsCount = useMemo(
    () => data.products.filter((p) => !p.isArchived).length,
    [data.products]
  );
  const archivedProductsCount = useMemo(
    () => data.products.filter((p) => p.isArchived).length,
    [data.products]
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Shop & POS Preferences Form */}
      <SurfaceCard className="lg:col-span-7 overflow-hidden">
        <div className="p-5 border-b border-[var(--color-border)] bg-[var(--color-bg-subtle)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-[3px] bg-[var(--color-primary-subtle)] text-[var(--color-primary)] flex items-center justify-center border border-[var(--color-primary-border)]">
              <Store className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase tracking-widest text-[var(--color-text-muted)]">
                01 · STORE CONFIGURATION
              </div>
              <h2 className="text-sm font-extrabold text-[var(--color-text-primary)]">
                Shop Identity &amp; Receipt Defaults
              </h2>
            </div>
          </div>

          <span
            className={`text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded-[2px] border ${
              isCloudMode
                ? 'bg-[var(--color-success-subtle)] text-[var(--color-success)] border-[var(--color-success-border)]'
                : 'bg-[var(--color-warning-subtle)] text-[var(--color-warning)] border-[var(--color-warning-border)]'
            }`}
          >
            {isCloudMode ? syncLabel : 'LOCAL DEMO STORAGE'}
          </span>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-5">
          {formError && (
            <div
              role="alert"
              className="p-3 rounded-[2px] bg-[var(--color-danger-subtle)] border border-[var(--color-danger-border)] text-xs font-semibold text-[var(--color-danger)]"
            >
              {formError}
            </div>
          )}

          {/* Section 1: Store Details */}
          <div className="space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--color-text-muted)] border-b border-[var(--color-border-subtle)] pb-1.5">
              Store Details (Printed on Receipts)
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <FieldLabel htmlFor="settings-shop-name" required>
                  Shop Name
                </FieldLabel>
                <Input
                  id="settings-shop-name"
                  type="text"
                  required
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder="e.g. Sharma Kirana & General Store"
                />
              </div>

              <div>
                <FieldLabel htmlFor="settings-owner-name">Owner / Proprietor Name</FieldLabel>
                <Input
                  id="settings-owner-name"
                  type="text"
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="e.g. Rajesh Sharma"
                />
              </div>

              <div>
                <FieldLabel htmlFor="settings-shop-phone">Contact Phone Number</FieldLabel>
                <Input
                  id="settings-shop-phone"
                  type="text"
                  value={shopPhone}
                  onChange={(e) => setShopPhone(e.target.value)}
                  placeholder="e.g. +91 98201 54321"
                />
              </div>

              <div>
                <FieldLabel htmlFor="settings-gst">GSTIN (Optional)</FieldLabel>
                <Input
                  id="settings-gst"
                  type="text"
                  value={gstNumber}
                  onChange={(e) => setGstNumber(e.target.value)}
                  placeholder="e.g. 27AABCU9603R1ZM"
                />
              </div>

              <div>
                <FieldLabel htmlFor="settings-currency">Store Currency</FieldLabel>
                <Input
                  id="settings-currency"
                  type="text"
                  value="INR (₹) — Indian Rupee"
                  disabled
                  className="bg-[var(--color-bg-subtle)] text-[var(--color-text-muted)] cursor-not-allowed font-mono"
                />
              </div>
            </div>

            <div>
              <FieldLabel htmlFor="settings-shop-address">Shop Address / Landmark</FieldLabel>
              <Input
                id="settings-shop-address"
                type="text"
                value={shopAddress}
                onChange={(e) => setShopAddress(e.target.value)}
                placeholder="Shop No. 4, Tilak Nagar Market..."
              />
            </div>
          </div>

          {/* Section 2: POS & Inventory Defaults */}
          <div className="space-y-4 pt-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--color-text-muted)] border-b border-[var(--color-border-subtle)] pb-1.5 flex items-center gap-1.5">
              <Printer className="w-3.5 h-3.5" />
              POS Billing &amp; Stock Alert Defaults
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <FieldLabel htmlFor="settings-default-payment">Default POS Payment Mode</FieldLabel>
                <Select
                  id="settings-default-payment"
                  value={defaultPaymentMethod}
                  onChange={(e) => setDefaultPaymentMethod(e.target.value as PaymentMethod)}
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <FieldLabel htmlFor="settings-low-stock">
                  Default Low-Stock Alert Threshold
                </FieldLabel>
                <Input
                  id="settings-low-stock"
                  type="number"
                  min="0"
                  step="1"
                  value={defaultLowStockThreshold}
                  onChange={(e) => setDefaultLowStockThreshold(e.target.value)}
                  className="font-mono"
                />
                <p className="text-[11px] text-[var(--color-text-muted)] mt-1">
                  Pre-filled when adding a new product to inventory.
                </p>
              </div>
            </div>

            <div>
              <FieldLabel htmlFor="settings-receipt-footer">
                Customer Receipt Footer Message
              </FieldLabel>
              <textarea
                id="settings-receipt-footer"
                rows={2}
                value={receiptFooterNote}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                  setReceiptFooterNote(e.target.value)
                }
                placeholder="Thank you for shopping with us!"
                className="w-full px-3.5 py-2 text-sm rounded-[3px] border border-[var(--color-border-strong)] bg-[var(--color-surface)] text-[var(--color-text-primary)] focus:outline-none focus:border-[var(--color-primary)]"
              />
            </div>

            <div className="p-3.5 rounded-[3px] bg-[var(--color-bg-subtle)] border border-[var(--color-border)] flex items-center justify-between gap-4">
              <div>
                <label
                  htmlFor="settings-highlight-toggle"
                  className="text-xs font-bold text-[var(--color-text-primary)] cursor-pointer"
                >
                  Highlight Low-Stock Items in Navigation &amp; Tables
                </label>
                <p className="text-[11px] text-[var(--color-text-secondary)] mt-0.5">
                  Shows warning indicators when active products drop at or below their threshold.
                </p>
              </div>
              <input
                id="settings-highlight-toggle"
                type="checkbox"
                checked={enableLowStockHighlight}
                onChange={(e) => setEnableLowStockHighlight(e.target.checked)}
                className="w-4 h-4 accent-[var(--color-primary)] rounded-[2px] cursor-pointer"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--color-border)] flex items-center justify-between gap-3">
            <span className="text-xs text-[var(--color-text-muted)]">
              {isDirty ? 'You have unsaved changes' : 'All settings are up to date'}
            </span>
            <Button type="submit" variant="primary" size="md" disabled={!isDirty}>
              <Save className="w-3.5 h-3.5" />
              {isCloudMode ? 'Save to Cloud Shop' : 'Save Settings'}
            </Button>
          </div>
        </form>
      </SurfaceCard>

      {/* Right Column: Cloud Sync, Local Migration & Demo Controls */}
      <div className="lg:col-span-5 space-y-5">
        {/* Cloud Account & Migration Card */}
        <SurfaceCard className="p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[var(--color-primary-subtle)] text-[var(--color-primary)] flex items-center justify-center border border-[var(--color-primary-border)]">
              <Cloud className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase tracking-widest text-[var(--color-text-muted)]">
                02 · CLOUD ACCOUNT &amp; SYNC
              </div>
              <h2 className="text-sm font-bold text-[var(--color-text-primary)]">
                Cloud account
              </h2>
            </div>
          </div>

          <div className="space-y-3">
            <div className="p-3.5 rounded-xl bg-[var(--color-bg-subtle)] border border-[var(--color-border)] text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[var(--color-text-secondary)]">Shopkeeper Account:</span>
                <span className="font-mono font-bold text-[var(--color-text-primary)]">
                  {firebaseUser?.email || 'Authenticated Shopkeeper'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--color-text-secondary)]">Cloud Synchronization:</span>
                <span className="inline-flex items-center gap-1.5 text-[var(--color-primary)] font-bold text-[11px]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-primary)]" />
                  {syncLabel}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[var(--color-text-secondary)]">Security &amp; Isolation:</span>
                <span className="font-mono text-[11px] text-[var(--color-text-secondary)]">
                  Shop-Scoped Rules
                </span>
              </div>
            </div>

            {localSummary.hasLocalData && (
              <div className="p-3.5 rounded-xl bg-[var(--color-primary-subtle)] border border-[var(--color-primary-border)] space-y-2.5">
                <div className="text-xs font-bold text-[var(--color-primary)] flex items-center gap-1.5">
                  <UploadCloud className="w-4 h-4" />
                  Import Local Browser Data to Cloud
                </div>
                <p className="text-xs text-[var(--color-text-secondary)] leading-relaxed">
                  Found <strong className="font-mono">{localSummary.productCount}</strong>{' '}
                  products, <strong className="font-mono">{localSummary.saleCount}</strong>{' '}
                  sales, and <strong className="font-mono">{localSummary.expenseCount}</strong>{' '}
                  expenses in local browser storage. Safely copy any missing records into your
                  Cloud Firestore shop without creating duplicates.
                </p>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={() => void handleMigrateLocalToCloud()}
                  disabled={migrating}
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  {migrating ? 'Importing to Cloud...' : 'Import Local Records to Cloud'}
                </Button>
              </div>
            )}

            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-full justify-center"
              onClick={() => void logout()}
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out of Cloud Shop
            </Button>
          </div>
        </SurfaceCard>

        {/* Storage Footprint Card */}
        <SurfaceCard className="p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[var(--color-bg-subtle)] text-[var(--color-text-secondary)] flex items-center justify-center border border-[var(--color-border)]">
              <Database className="w-4 h-4" />
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase tracking-widest text-[var(--color-text-muted)]">
                03 · LEDGER RECORD FOOTPRINT
              </div>
              <h2 className="text-sm font-bold text-[var(--color-text-primary)]">
                Current Shop Data Summary
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-px bg-[var(--color-border)] border border-[var(--color-border)] rounded-xl overflow-hidden">
            <div className="p-3.5 bg-[var(--color-surface)]">
              <div className="text-[11px] font-semibold text-[var(--color-text-secondary)]">
                Active Products
              </div>
              <div className="text-xl font-bold font-mono text-[var(--color-text-primary)] mt-1">
                {activeProductsCount}
              </div>
              {archivedProductsCount > 0 && (
                <div className="text-[10px] text-[var(--color-text-muted)] mt-0.5">
                  + {archivedProductsCount} archived
                </div>
              )}
            </div>
            <div className="p-3.5 bg-[var(--color-surface)]">
              <div className="text-[11px] font-semibold text-[var(--color-text-secondary)]">
                Recorded Sales
              </div>
              <div className="text-xl font-bold font-mono text-[var(--color-text-primary)] mt-1">
                {data.sales.length}
              </div>
            </div>
            <div className="p-3.5 bg-[var(--color-surface)]">
              <div className="text-[11px] font-semibold text-[var(--color-text-secondary)]">
                Expense Entries
              </div>
              <div className="text-xl font-bold font-mono text-[var(--color-text-primary)] mt-1">
                {data.expenses.length}
              </div>
            </div>
            <div className="p-3.5 bg-[var(--color-surface)]">
              <div className="text-[11px] font-semibold text-[var(--color-text-secondary)]">
                Stock Audit Logs
              </div>
              <div className="text-xl font-bold font-mono text-[var(--color-text-primary)] mt-1">
                {data.stockAdjustments.length}
              </div>
            </div>
          </div>
        </SurfaceCard>
      </div>
    </div>
  );
};
