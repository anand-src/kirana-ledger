/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Store } from 'lucide-react';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ReceiptModal } from './components/ReceiptModal';
import { ShopSetupModal } from './components/ShopSetupModal';
import { ToastContainer } from './components/ToastContainer';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { DukaanStoreProvider, useDukaanStore } from './hooks/useDukaanStore';
import { AppLayout } from './layouts/AppLayout';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { InventoryPage } from './pages/InventoryPage';
import { PosSalesPage } from './pages/PosSalesPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { Sale } from './types';
import { formatINR } from './utils/moneyAndQuantity';

const DukaanWorkspace: React.FC = () => {
  const {
    data,
    activePage,
    saving, offline, syncError, cloudLoading,
    toasts,
    dismissToast,
    showToast,
    activeReceiptSale,
    setActiveReceiptSale,
    voidAndReverseSale,
    whapiBackendStatus,
    receiptDeliveries,
    sendReceiptViaWhapi,
  } = useDukaanStore();

  const [receiptReverseTarget, setReceiptReverseTarget] = useState<Sale | null>(null);
  const [receiptReverseReason, setReceiptReverseReason] = useState(
    'Customer return / billing correction'
  );

  return (
    <>
    {saving && (
      <div role="status" className="fixed inset-0 z-[200] grid place-items-center bg-black/20">
        <div className="rounded-lg bg-white px-5 py-3 font-semibold text-slate-900 shadow-lg">
          {offline ? 'Connection interrupted. Waiting for confirmation…' : 'Saving…'}
        </div>
      </div>
    )}
    <div inert={saving} aria-busy={saving}>
    <AppLayout>
      {cloudLoading && <p role="status">Loading shop records…</p>}
      {syncError && <p role="alert" className="p-3 bg-red-50 text-red-900">Some records could not be confirmed. Check your connection and reload before retrying.</p>}
      {activePage === 'dashboard' && <DashboardPage />}
      {activePage === 'pos' && <PosSalesPage />}
      {activePage === 'inventory' && <InventoryPage />}
      {activePage === 'expenses' && <ExpensesPage />}
      {activePage === 'reports' && <ReportsPage />}
      {activePage === 'settings' && <SettingsPage />}

      <ReceiptModal
        sale={activeReceiptSale}
        settings={data.settings}
        whapiBackendStatus={whapiBackendStatus}
        deliveryRecord={activeReceiptSale ? receiptDeliveries[activeReceiptSale.id] : undefined}
        onSendWhapiReceipt={sendReceiptViaWhapi}
        onClose={() => setActiveReceiptSale(null)}
        onRequestReverse={(sale) => {
          setReceiptReverseTarget(sale);
          setReceiptReverseReason('Customer return / billing correction');
        }}
        onToast={showToast}
      />

      {receiptReverseTarget && (
        <ConfirmDialog
          isOpen={true}
          title={`Reverse Sale ${receiptReverseTarget.id}?`}
          description={`Reversing this sale restores its item quantities back into inventory and excludes ${formatINR(receiptReverseTarget.totalRevenuePaise)} from sales revenue and profit reports.`}
          confirmLabel="Confirm Reversal"
          variant="danger"
          onCancel={() => setReceiptReverseTarget(null)}
          onConfirm={async () => {
            if (!receiptReverseReason.trim()) return;
            const res = await voidAndReverseSale(receiptReverseTarget.id, receiptReverseReason);
            if (res.success) {
              setReceiptReverseTarget(null);
            }
          }}
        >
          <div className="space-y-1.5">
            <label
              htmlFor="app-reverse-reason"
              className="block text-xs font-semibold text-[var(--color-text-primary)]"
            >
              Reason for Reversal <span className="text-[var(--color-danger)]">*</span>
            </label>
            <input
              id="app-reverse-reason"
              type="text"
              required
              value={receiptReverseReason}
              onChange={(e) => setReceiptReverseReason(e.target.value)}
              className="w-full px-3.5 py-2 text-xs border border-[var(--color-border)] rounded-[3px] focus:outline-none focus:border-[var(--color-primary)]"
            />
          </div>
        </ConfirmDialog>
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </AppLayout>
    </div>
    </>
  );
};

const AuthGate: React.FC = () => {
  const { mode, activeShopId, firebaseUser } = useAuth();

  if (mode === 'loading') {
    return (
      <div className="min-h-screen bg-[var(--color-bg-main)] flex items-center justify-center p-6">
        <div className="bg-[var(--color-surface)] rounded-2xl border border-[var(--color-border)] p-8 max-w-sm w-full text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-[var(--color-sidebar)] text-white flex items-center justify-center mx-auto">
            <Store className="w-6 h-6" />
          </div>
          <div>
            <div className="text-base font-bold text-[var(--color-text-primary)]">
              Kirana Ledger
            </div>
            <p className="text-sm text-[var(--color-text-secondary)] mt-1">
              Loading your shop...
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'unauthenticated') {
    return <AuthPage />;
  }

  if (mode === 'cloud-setup') {
    return <ShopSetupModal />;
  }

  return (
    <DukaanStoreProvider key={[mode, firebaseUser?.uid, activeShopId].join(":")}>
      <DukaanWorkspace />
    </DukaanStoreProvider>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <AuthGate />
    </AuthProvider>
  );
}
