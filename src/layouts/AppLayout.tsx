import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  Cloud,
  Database,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Plus,
  Settings,
  ShoppingCart,
  Store,
  Wallet,
  X,
} from 'lucide-react';
import { Button } from '../components/ui/Primitives';
import { BrandLogo } from '../components/BrandLogo';
import { useAuth } from '../contexts/AuthContext';
import { useDukaanStore } from '../hooks/useDukaanStore';
import { getLowStockProducts } from '../services/businessEngine';
import { ActivePage } from '../types';

interface NavItem {
  id: ActivePage;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Dashboard', icon: LayoutDashboard },
  { id: 'pos', label: 'POS', shortLabel: 'POS', icon: ShoppingCart },
  { id: 'inventory', label: 'Inventory', shortLabel: 'Inventory', icon: Boxes },
  { id: 'expenses', label: 'Expenses', shortLabel: 'Expenses', icon: Wallet },
  { id: 'reports', label: 'Reports', shortLabel: 'Reports', icon: BarChart3 },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
];

const PAGE_METADATA: Record<ActivePage, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Dashboard',
    subtitle: "Today's sales, profit, and stock health",
  },
  pos: {
    title: 'POS & Sales',
    subtitle: 'Billing counter and sales history',
  },
  inventory: {
    title: 'Inventory',
    subtitle: 'Products, stock levels, and alerts',
  },
  expenses: {
    title: 'Expenses',
    subtitle: 'Daily shop operating costs',
  },
  reports: {
    title: 'Reports',
    subtitle: 'Profit analysis and sales history',
  },
  settings: {
    title: 'Settings',
    subtitle: 'Shop profile, receipts, and data',
  },
};

export const AppLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    data,
    activePage,
    setActivePage,
    recoveryWarning,
    dismissRecoveryWarning,
    triggerQuickAction,
  } = useDukaanStore();
  const { syncLabel } = useDukaanStore();
  const { isCloudMode, firebaseUser, logout } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => setMobileMenuOpen(false), [activePage]);

  const lowStockCount = useMemo(() => getLowStockProducts(data).length, [data]);
  const outOfStockCount = useMemo(
    () => data.products.filter((p) => !p.isArchived && p.stock === 0).length,
    [data.products]
  );

  const todayDisplay = useMemo(() => {
    return new Intl.DateTimeFormat('en-IN', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date());
  }, []);

  const handleNavSelect = (page: ActivePage) => {
    setActivePage(page);
    setMobileMenuOpen(false);
  };

  const currentMeta = PAGE_METADATA[activePage];

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[var(--color-bg-main)] text-[var(--color-text-primary)]">
      {/* Desktop Left Sidebar */}
      <aside
        aria-label="Primary Sidebar Navigation"
        className="hidden lg:flex lg:flex-col lg:w-60 lg:fixed lg:inset-y-0 bg-[var(--color-sidebar)] z-30 select-none"
      >
        <div className="h-16 px-5 flex items-center border-b border-white/10">
          <BrandLogo variant="on-green" size="md" />
        </div>

        {/* Primary Quick CTA */}
        <div className="p-3.5 border-b border-white/10">
          <button
            type="button"
            onClick={() => handleNavSelect('pos')}
            className={`w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg font-semibold text-xs transition-all cursor-pointer ${
              activePage === 'pos'
                ? 'bg-white text-[var(--color-sidebar)] shadow-xs'
                : 'bg-white/15 text-white hover:bg-white/25'
            }`}
          >
            <ShoppingCart className="w-4 h-4" />
            <span>New Sale</span>
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 px-3 py-3 space-y-0.5 overflow-y-auto">
          <div className="px-2.5 pb-2 pt-1 text-[10px] font-semibold uppercase tracking-wider text-white/40">
            Management
          </div>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            const showStockAlert = item.id === 'inventory' && lowStockCount > 0;

            return (
              <button
                key={item.id}
                type="button"
                aria-current={activePage === item.id ? "page" : undefined}
                onClick={() => handleNavSelect(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-white/12 text-white shadow-[inset_3px_0_0_0_#B8E4CA]'
                    : 'text-white/65 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </span>
                {showStockAlert && (
                  <span
                    className={`text-[11px] font-bold tabular-nums ${
                      outOfStockCount > 0
                        ? 'text-red-400'
                        : 'text-yellow-400'
                    }`}
                    title={`${lowStockCount} items low or out of stock`}
                  >
                    {lowStockCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer: Account & Shop Info */}
        <div className="p-3.5 border-t border-white/10 space-y-2.5">
          {lowStockCount > 0 && data.settings.enableLowStockHighlight && (
            <button
              type="button"
              onClick={() => handleNavSelect('inventory')}
              className="w-full text-left p-2.5 rounded-lg bg-yellow-500/15 hover:bg-yellow-500/20 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-yellow-300">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {lowStockCount} {lowStockCount === 1 ? 'item' : 'items'} low
                </span>
              </div>
              <p className="text-[11px] text-white/50 mt-0.5">
                {outOfStockCount > 0
                  ? `${outOfStockCount} out of stock`
                  : 'Below threshold'}
              </p>
            </button>
          )}

          <div className="space-y-2">
            <div
              className="text-[11px] text-white/70 font-semibold truncate"
              title={firebaseUser?.email || ''}
            >
              {data.settings.shopName || firebaseUser?.email || 'My Shop'}
            </div>
            {firebaseUser?.email && (
              <div className="text-[11px] text-white/40 truncate">
                {firebaseUser.email}
              </div>
            )}
            <button
              type="button"
              onClick={() => void logout()}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white/70 hover:text-white transition-colors cursor-pointer"
            >
              <LogOut className="w-3 h-3" />
              Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0">
        {/* Top Header Bar */}
        <header className="sticky top-0 z-20 h-16 bg-[var(--color-surface)]/95 backdrop-blur-md border-b border-[var(--color-border)] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-[3px] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-subtle)]"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <h1 className="text-base sm:text-lg font-bold text-[var(--color-text-primary)] tracking-tight truncate">
                  {currentMeta.title}
                </h1>
              </div>
              <p className="text-xs text-[var(--color-text-secondary)] truncate hidden sm:block">
                {currentMeta.subtitle} · {data.settings.shopName}
              </p>
            </div>
          </div>

          {/* Right Quick Actions & Mode Indicator */}
          <div className="flex items-center gap-2 shrink-0">
            <div
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border ${
                isCloudMode
                  ? 'bg-[var(--color-primary-subtle)] text-[var(--color-primary)] border-[var(--color-primary-border)]'
                  : 'bg-[var(--color-bg-subtle)] text-[var(--color-text-secondary)] border-[var(--color-border)]'
              }`}
              title={syncLabel}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${isCloudMode ? 'bg-[var(--color-primary)]' : 'bg-[var(--color-text-muted)]'}`} />
              <span>{syncLabel}</span>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => triggerQuickAction('add-product')}
              className={activePage === 'inventory' ? '!inline-flex' : activePage === 'dashboard' ? '!hidden xl:!inline-flex' : '!hidden'}
            >
              <Plus className="w-3.5 h-3.5 text-[var(--color-primary)]" />
              <span>Add Product</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => triggerQuickAction('add-expense')}
              className={activePage === 'expenses' ? '!inline-flex' : activePage === 'dashboard' ? '!hidden xl:!inline-flex' : '!hidden'}
            >
              <Wallet className="w-3.5 h-3.5 text-[var(--color-text-secondary)]" />
              <span>Log Expense</span>
            </Button>
            {activePage !== 'pos' && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => handleNavSelect('pos')}
                className="!hidden sm:!inline-flex"
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                <span>Open POS</span>
              </Button>
            )}
          </div>
        </header>

        {/* Storage Recovery Warning Banner if triggered */}
        {recoveryWarning && !isCloudMode && (
          <div
            role="alert"
            className="mx-4 sm:mx-6 lg:mx-8 mt-4 p-3.5 rounded-[3px] bg-[var(--color-warning-subtle)] border border-[var(--color-warning-border)] flex items-start justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 text-xs text-[var(--color-text-primary)]">
              <AlertTriangle className="w-4 h-4 text-[var(--color-warning)] shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-[var(--color-warning)]">
                  Storage Recovery Notice:{' '}
                </span>
                <span>{recoveryWarning}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissRecoveryWarning}
              className="text-xs font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Page Container */}
        <main className="shop-main flex-1 px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[82vw] bg-[var(--color-sidebar)] h-full flex flex-col z-10">
            <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
              <BrandLogo variant="on-green" size="md" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-white/60 hover:bg-white/10 cursor-pointer"
                aria-label="Close navigation menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={activePage === item.id ? "page" : undefined}
                    onClick={() => handleNavSelect(item.id)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      isActive
                        ? 'bg-white/12 text-white shadow-[inset_3px_0_0_0_#B8E4CA]'
                        : 'text-white/65 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'inventory' && lowStockCount > 0 && (
                      <span className="text-[11px] font-bold tabular-nums text-yellow-400">
                        {lowStockCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="p-3 border-t border-white/10 space-y-2">
              <Button
                variant="secondary"
                size="sm"
                className="w-full !bg-white/15 !text-white !border-transparent hover:!bg-white/25"
                onClick={() => {
                  setMobileMenuOpen(false);
                  triggerQuickAction('add-product');
                }}
              >
                <Plus className="w-3.5 h-3.5" />
                Add Product
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="w-full !bg-white/10 !text-white/70 !border-transparent"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void logout();
                }}
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="shop-nav lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--color-surface)] border-t border-[var(--color-border)] grid grid-cols-6 h-16 px-1 select-none"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={activePage === item.id ? "page" : undefined}
              onClick={() => handleNavSelect(item.id)}
              className={`relative min-w-0 flex flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${
                isActive ? 'text-[var(--color-primary)]' : 'text-[var(--color-text-muted)]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-full px-0.5">{item.shortLabel}</span>
              {item.id === 'inventory' && lowStockCount > 0 && (
                <span className="absolute top-1.5 right-2.5 w-2 h-2 rounded-[1px] bg-[var(--color-warning)]" />
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
};

