import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  LogOut,
  Store,
  UploadCloud,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  importLocalBrowserDataToCloud,
  inspectLocalBrowserData,
} from '../services/migrationService';
import { buildShopIdForUser } from '../services/shopService';
import { Button } from './ui/Primitives';

export const ShopSetupModal: React.FC = () => {
  const { firebaseUser, completeShopOnboarding, logout } = useAuth();
  const localSummary = inspectLocalBrowserData();

  const [shopName, setShopName] = useState(
    localSummary.shopName && localSummary.shopName !== 'Sharma Kirana & Provision Store'
      ? localSummary.shopName
      : 'Kirana Ledger Store'
  );
  const [ownerName, setOwnerName] = useState(firebaseUser?.displayName || '');
  const [shopPhone, setShopPhone] = useState('');
  const [shopAddress, setShopAddress] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [receiptFooterNote, setReceiptFooterNote] = useState(
    'Thank you for shopping with us! Goods once sold will be exchanged within 3 days with receipt.'
  );
  const [importLocalOnSetup, setImportLocalOnSetup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!shopName.trim()) {
      setErrorMsg('Shop Name is required.');
      return;
    }

    setBusy(true);
    try {
      const res = await completeShopOnboarding({
        shopName: shopName.trim(),
        ownerName: ownerName.trim() || firebaseUser?.displayName || 'Shopkeeper',
        shopPhone: shopPhone.trim(),
        shopAddress: shopAddress.trim(),
        gstNumber: gstNumber.trim(),
        receiptFooterNote: receiptFooterNote.trim(),
      });

      if (!res.success) {
        setErrorMsg(res.error || 'Could not create shop profile.');
        setBusy(false);
        return;
      }

      if (importLocalOnSetup && localSummary.hasLocalData && firebaseUser) {
        const shopId = buildShopIdForUser(firebaseUser.uid);
        await importLocalBrowserDataToCloud(shopId, firebaseUser.uid);
      }
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Shop setup failed.');
      setBusy(false);
    }
  };

  return (
    <div className="account-screen min-h-screen bg-[var(--color-bg)] text-[var(--color-text-primary)] flex flex-col justify-between">
      <header className="border-b border-[var(--color-border)] bg-[var(--color-surface)] px-4 sm:px-8 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[var(--color-primary)] text-white flex items-center justify-center font-bold">
            <Store className="w-4 h-4" />
          </div>
          <div>
            <span className="text-sm font-bold tracking-tight">Kirana Ledger</span>
            <span className="ml-2.5 text-xs text-[var(--color-text-secondary)] font-medium">
              Shop Onboarding
            </span>
          </div>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void logout()} disabled={busy}>
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </Button>
      </header>

      <main className="flex-1 max-w-2xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <div className="border border-[var(--color-border)] bg-[var(--color-surface)] rounded-xl overflow-hidden shadow-xs">
          <div className="p-6 border-b border-[var(--color-border)] bg-[var(--color-bg-subtle)] space-y-1">
            <h1 className="text-lg font-bold text-[var(--color-text-primary)]">
              Configure Your Retail Shop Profile
            </h1>
            <p className="text-xs text-[var(--color-text-secondary)]">
              Signed in as <strong className="font-mono">{firebaseUser?.email}</strong>. Set your
              store details below—these appear on thermal receipts, WhatsApp invoices, and cloud
              reports.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {errorMsg && (
              <div
                role="alert"
                className="p-3 rounded-[2px] border border-[var(--color-danger-border)] bg-[var(--color-danger-subtle)] text-xs text-[var(--color-danger)] flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="setup-shop-name"
                  className="block text-xs font-semibold text-[var(--color-text-primary)] mb-1"
                >
                  Shop Name <span className="text-[var(--color-danger)]">*</span>
                </label>
                <input
                  id="setup-shop-name"
                  type="text"
                  required
                  maxLength={80}
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[3px] focus:outline-none focus:border-[var(--color-primary)]"
                />
              </div>

              <div>
                <label
                  htmlFor="setup-owner-name"
                  className="block text-xs font-semibold text-[var(--color-text-primary)] mb-1"
                >
                  Owner / Proprietor Name
                </label>
                <input
                  id="setup-owner-name"
                  type="text"
                  maxLength={120}
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="e.g. Rajesh Sharma"
                  className="w-full px-3 py-2 text-xs bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[3px] focus:outline-none focus:border-[var(--color-primary)]"
                />
              </div>

              <div>
                <label
                  htmlFor="setup-shop-phone"
                  className="block text-xs font-semibold text-[var(--color-text-primary)] mb-1"
                >
                  Shop Contact Phone
                </label>
                <input
                  id="setup-shop-phone"
                  type="text"
                  maxLength={25}
                  value={shopPhone}
                  onChange={(e) => setShopPhone(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[3px] focus:outline-none focus:border-[var(--color-primary)]"
                />
              </div>

              <div>
                <label
                  htmlFor="setup-gst"
                  className="block text-xs font-semibold text-[var(--color-text-primary)] mb-1"
                >
                  GSTIN (Optional)
                </label>
                <input
                  id="setup-gst"
                  type="text"
                  maxLength={30}
                  value={gstNumber}
                  onChange={(e) => setGstNumber(e.target.value)}
                  placeholder="e.g. 27AABCU9603R1ZM"
                  className="w-full px-3 py-2 text-xs font-mono uppercase bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[3px] focus:outline-none focus:border-[var(--color-primary)]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="setup-address"
                className="block text-xs font-semibold text-[var(--color-text-primary)] mb-1"
              >
                Shop Address
              </label>
              <input
                id="setup-address"
                type="text"
                maxLength={140}
                value={shopAddress}
                onChange={(e) => setShopAddress(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[3px] focus:outline-none focus:border-[var(--color-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor="setup-footer"
                className="block text-xs font-semibold text-[var(--color-text-primary)] mb-1"
              >
                Receipt Footer Note
              </label>
              <input
                id="setup-footer"
                type="text"
                maxLength={140}
                value={receiptFooterNote}
                onChange={(e) => setReceiptFooterNote(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[3px] focus:outline-none focus:border-[var(--color-primary)]"
              />
            </div>

            {localSummary.hasLocalData && (
              <div className="p-4 rounded-[3px] border border-[var(--color-border)] bg-[var(--color-bg-subtle)] space-y-2">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={importLocalOnSetup}
                    onChange={(e) => setImportLocalOnSetup(e.target.checked)}
                    className="mt-0.5 rounded-[2px] border-[var(--color-border)] text-[var(--color-primary)] focus:ring-[var(--color-primary)]"
                  />
                  <div className="text-xs space-y-1">
                    <div className="font-bold text-[var(--color-text-primary)] flex items-center gap-1.5">
                      <Database className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                      Import Existing Local Browser Data into Cloud Shop
                    </div>
                    <p className="text-[var(--color-text-secondary)]">
                      Migrate <strong className="font-mono">{localSummary.productCount}</strong>{' '}
                      products, <strong className="font-mono">{localSummary.saleCount}</strong>{' '}
                      sales, and <strong className="font-mono">{localSummary.expenseCount}</strong>{' '}
                      expenses currently stored in this browser into your new Cloud Firestore shop.
                    </p>
                  </div>
                </label>
              </div>
            )}

            <div className="pt-3 border-t border-[var(--color-border)] flex items-center justify-end gap-3">
              <Button type="submit" variant="primary" size="lg" disabled={busy}>
                {busy ? (
                  <>
                    <UploadCloud className="w-4 h-4 animate-pulse" />
                    Creating Cloud Shop...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    Complete Shop Setup &amp; Open Ledger
                  </>
                )}
              </Button>
            </div>
          </form>
        </div>
      </main>
    </div>
  );
};
