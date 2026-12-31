import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  Calendar,
  Download,
  Info,
  ShoppingBag,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { ProductVisualBadge } from '../components/ProductVisualBadge';
import {
  Button,
  EmptyState,
  Input,
  SurfaceCard,
} from '../components/ui/Primitives';
import { useDukaanStore } from '../hooks/useDukaanStore';
import { calculateFinancialReport, getLowStockProducts } from '../services/businessEngine';
import {
  EXPENSE_CATEGORIES,
  ExpenseCategory,
  PAYMENT_METHODS,
  ProductCategory,
} from '../types';
import {
  formatDisplayDate,
  getDaysAgoDateKey,
  getStartOfMonthDateKey,
  getTodayDateKey,
  isDateKeyInRange,
  toLocalDateKey,
} from '../utils/dateUtils';
import { formatINR, formatQuantity } from '../utils/moneyAndQuantity';
import {
  generateExpensesCsv,
  generateInventoryCsv,
  generateSalesReportCsv,
  triggerCsvDownload,
} from '../utils/receiptAndExport';

type PeriodPreset = 'daily' | 'weekly' | 'monthly' | 'last30' | 'custom';
type ReportViewTab = 'overview' | 'trend' | 'payments' | 'bestsellers' | 'lowstock';

export const ReportsPage: React.FC = () => {
  const { data, showToast, triggerQuickAction, setActivePage } = useDukaanStore();

  const todayKey = getTodayDateKey();
  const [preset, setPreset] = useState<PeriodPreset>('last30');
  const [viewTab, setViewTab] = useState<ReportViewTab>('overview');
  const [customStart, setCustomStart] = useState<string>(getDaysAgoDateKey(6));
  const [customEnd, setCustomEnd] = useState<string>(todayKey);
  const [selectedTrendDate, setSelectedTrendDate] = useState<string | null>(null);

  const { activeStart, activeEnd } = useMemo(() => {
    if (preset === 'daily') {
      return { activeStart: todayKey, activeEnd: todayKey };
    }
    if (preset === 'weekly') {
      return { activeStart: getDaysAgoDateKey(6), activeEnd: todayKey };
    }
    if (preset === 'monthly') {
      return { activeStart: getStartOfMonthDateKey(), activeEnd: todayKey };
    }
    if (preset === 'last30') {
      return { activeStart: getDaysAgoDateKey(29), activeEnd: todayKey };
    }
    const start = customStart <= customEnd ? customStart : customEnd;
    const end = customStart <= customEnd ? customEnd : customStart;
    return { activeStart: start || todayKey, activeEnd: end || todayKey };
  }, [preset, customStart, customEnd, todayKey]);

  const report = useMemo(
    () => calculateFinancialReport(data, activeStart, activeEnd),
    [data, activeStart, activeEnd]
  );

  const lowStockProducts = useMemo(() => getLowStockProducts(data), [data]);

  const productCategoryMap = useMemo(() => {
    const map = new Map<string, ProductCategory>();
    data.products.forEach((p) => map.set(p.id, p.category));
    return map;
  }, [data.products]);

  const salesInRange = useMemo(
    () =>
      data.sales.filter((s) =>
        isDateKeyInRange(toLocalDateKey(s.createdAt), activeStart, activeEnd)
      ),
    [data.sales, activeStart, activeEnd]
  );

  const expensesInRange = useMemo(
    () =>
      data.expenses.filter((e) =>
        isDateKeyInRange(e.expenseDate, activeStart, activeEnd)
      ),
    [data.expenses, activeStart, activeEnd]
  );

  const expenseCategoryBreakdown = useMemo(() => {
    const totals: Record<ExpenseCategory, { count: number; totalPaise: number }> = {
      Rent: { count: 0, totalPaise: 0 },
      Utilities: { count: 0, totalPaise: 0 },
      Transport: { count: 0, totalPaise: 0 },
      Salary: { count: 0, totalPaise: 0 },
      Supplies: { count: 0, totalPaise: 0 },
      Other: { count: 0, totalPaise: 0 },
    };
    for (const exp of expensesInRange) {
      totals[exp.category].count += 1;
      totals[exp.category].totalPaise += exp.amountPaise;
    }
    return totals;
  }, [expensesInRange]);

  const grossMarginPct = useMemo(() => {
    if (report.salesRevenuePaise <= 0) return 0;
    return Math.round((report.grossProfitPaise / report.salesRevenuePaise) * 100);
  }, [report.grossProfitPaise, report.salesRevenuePaise]);

  const netMarginPct = useMemo(() => {
    if (report.salesRevenuePaise <= 0) return 0;
    return Math.round((report.estimatedNetProfitPaise / report.salesRevenuePaise) * 100);
  }, [report.estimatedNetProfitPaise, report.salesRevenuePaise]);

  const visibleTrendPoints = useMemo(() => report.dailyTrend.slice(-30), [report.dailyTrend]);

  const activeTrendDay = useMemo(() => {
    if (visibleTrendPoints.length === 0) return null;
    if (selectedTrendDate) {
      const found = visibleTrendPoints.find((d) => d.date === selectedTrendDate);
      if (found) return found;
    }
    return visibleTrendPoints[visibleTrendPoints.length - 1];
  }, [visibleTrendPoints, selectedTrendDate]);

  // SVG Impulse Stem Chart Geometry for Period Sales Trend
  const trendChartGeometry = useMemo(() => {
    const width = 760;
    const height = 200;
    const padLeft = 54;
    const padRight = 20;
    const padTop = 18;
    const padBottom = 28;
    const innerW = width - padLeft - padRight;
    const innerH = height - padTop - padBottom;
    const baselineY = padTop + innerH;

    const maxRev = Math.max(...visibleTrendPoints.map((d) => d.revenuePaise), 10000);
    const niceMax = Math.ceil(maxRev / 20000) * 20000;

    const coords = visibleTrendPoints.map((pt, idx) => {
      const x =
        visibleTrendPoints.length > 1
          ? padLeft + (idx / (visibleTrendPoints.length - 1)) * innerW
          : padLeft + innerW / 2;
      const revY = baselineY - (pt.revenuePaise / niceMax) * innerH;
      const profitY = baselineY - (Math.max(0, pt.grossProfitPaise) / niceMax) * innerH;
      return { x, revY, profitY, pt, idx };
    });

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
      valuePaise: Math.round(niceMax * t),
      y: baselineY - t * innerH,
    }));

    return { width, height, padLeft, padRight, padTop, padBottom, baselineY, coords, yTicks };
  }, [visibleTrendPoints]);

  const handleExportSalesCsv = () => {
    const csv = generateSalesReportCsv(salesInRange, report);
    triggerCsvDownload(`kirana-ledger-sales-${activeStart}-to-${activeEnd}.csv`, csv);
    showToast(
      'success',
      'Sales CSV Exported',
      `Downloaded sales & P&L report for ${activeStart} to ${activeEnd}.`
    );
  };

  const handleExportInventoryCsv = () => {
    const csv = generateInventoryCsv(data.products);
    triggerCsvDownload(`kirana-ledger-inventory-${todayKey}.csv`, csv);
    showToast('success', 'Inventory CSV Exported', 'Downloaded complete product & stock catalog.');
  };

  const handleExportExpensesCsv = () => {
    const csv = generateExpensesCsv(expensesInRange);
    triggerCsvDownload(`kirana-ledger-expenses-${activeStart}-to-${activeEnd}.csv`, csv);
    showToast(
      'success',
      'Expenses CSV Exported',
      `Downloaded expenses ledger for ${activeStart} to ${activeEnd}.`
    );
  };

  const hasInsufficientData = salesInRange.length === 0 && expensesInRange.length === 0;

  return (
    <div className="space-y-6">
      {hasInsufficientData && (
        <SurfaceCard className="p-5 border-l-4 border-l-[var(--color-primary)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-[var(--color-text-primary)]">
              Insufficient data for this period ({formatDisplayDate(activeStart)} –{' '}
              {formatDisplayDate(activeEnd)})
            </h2>
            <p className="text-xs text-[var(--color-text-secondary)]">
              No sales or operating expenses have been recorded in this date range yet. Record your
              first sale in POS or log a shop expense to populate profit and margin reports.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button type="button" variant="primary" size="sm" onClick={() => setActivePage('pos')}>
              Open POS Counter
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => triggerQuickAction('add-expense')}
            >
              Record Expense
            </Button>
          </div>
        </SurfaceCard>
      )}
      {/* Statement Period Header Bar matching Image 5 */}
      <SurfaceCard className="p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-semibold text-[var(--color-text-secondary)]">Statement Period:</span>
          <div className="inline-flex items-center bg-[var(--color-bg-subtle)] border border-[var(--color-border)] rounded-lg p-0.5 overflow-x-auto">
            {(
              [
                { id: 'daily', label: 'Daily (Today)' },
                { id: 'weekly', label: 'Weekly (7d)' },
                { id: 'monthly', label: 'This Month' },
                { id: 'last30', label: 'Last 30 Days' },
                { id: 'custom', label: 'Custom Range' },
              ] as { id: PeriodPreset; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setPreset(tab.id);
                  setSelectedTrendDate(null);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  preset === tab.id
                    ? 'bg-[var(--color-primary)] text-white shadow-xs'
                    : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {preset === 'custom' && (
            <div className="flex items-center gap-2 text-xs font-mono">
              <Calendar className="w-3.5 h-3.5 text-[var(--color-text-secondary)] shrink-0" />
              <Input
                type="date"
                mono
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                aria-label="Custom report start date"
                className="px-2.5 py-1 text-xs"
              />
              <span className="text-[var(--color-text-secondary)]">to</span>
              <Input
                type="date"
                mono
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                aria-label="Custom report end date"
                className="px-2.5 py-1 text-xs"
              />
            </div>
          )}
        </div>

        {/* Date Range Badge */}
        <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-[var(--color-bg-subtle)] border border-[var(--color-border)] text-xs text-[var(--color-text-secondary)] select-none self-start lg:self-auto">
          <Calendar className="w-3.5 h-3.5 text-[var(--color-text-muted)]" />
          <div className="text-left leading-tight">
            <span className="text-[10px] uppercase font-bold text-[var(--color-text-muted)] block">Date Range</span>
            <span className="font-semibold text-[var(--color-text-primary)]">
              {formatDisplayDate(activeStart)} – {formatDisplayDate(activeEnd)}
            </span>
          </div>
        </div>
      </SurfaceCard>

      {/* 5 Distinct KPI Summary Cards matching Image 5 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* 1. Estimated Net Profit */}
        <SurfaceCard
          className={`p-4 flex flex-col justify-between ${
            report.estimatedNetProfitPaise >= 0
              ? 'border-[var(--color-primary-border)] bg-[var(--color-surface)]'
              : 'border-[var(--color-danger-border)] bg-[var(--color-danger-bg)]/40'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p
                className={`text-xs font-semibold ${
                  report.estimatedNetProfitPaise >= 0
                    ? 'text-[var(--color-primary)]'
                    : 'text-[var(--color-danger)]'
                }`}
              >
                Estimated Net Profit
              </p>
              <p
                className={`text-xl sm:text-2xl font-bold mt-1 tabular-nums ${
                  report.estimatedNetProfitPaise >= 0
                    ? 'text-[var(--color-primary)]'
                    : 'text-[var(--color-danger)]'
                }`}
              >
                {formatINR(report.estimatedNetProfitPaise)}
              </p>
            </div>
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                report.estimatedNetProfitPaise >= 0
                  ? 'bg-[var(--color-primary-subtle)] text-[var(--color-primary)]'
                  : 'bg-red-100 text-[var(--color-danger)]'
              }`}
            >
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <p className="text-[11px] text-[var(--color-text-secondary)] mt-2 pt-2 border-t border-[var(--color-border-subtle)] truncate">
            Gross Profit − Expenses ({netMarginPct}% net)
          </p>
        </SurfaceCard>

        {/* 2. Sales Revenue */}
        <SurfaceCard className="p-4 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[var(--color-text-secondary)]">Sales Revenue</p>
              <p className="text-xl sm:text-2xl font-bold text-[var(--color-text-primary)] mt-1 tabular-nums">
                {formatINR(report.salesRevenuePaise)}
              </p>
            </div>
            <div className="w-8 h-8 rounded-lg bg-[var(--color-primary-subtle)] text-[var(--color-primary)] flex items-center justify-center shrink-0">
              <ShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <p className="text-[11px] text-[var(--color-text-secondary)] mt-2 pt-2 border-t border-[var(--color-border-subtle)]">
            {report.completedSaleCount} completed bills
          </p>
        </SurfaceCard>

        {/* 3. Cost of Goods (COGS) */}
        <SurfaceCard className="p-4 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[var(--color-text-secondary)]">Cost of Goods (COGS)</p>
              <p className="text-xl sm:text-2xl font-bold text-[var(--color-text-primary)] mt-1 tabular-nums">
                {formatINR(report.costOfGoodsSoldPaise)}
              </p>
            </div>
            <div className="w-8 h-8 rounded-lg bg-[var(--color-primary-subtle)] text-[var(--color-primary)] flex items-center justify-center shrink-0">
              <Boxes className="w-4 h-4" />
            </div>
          </div>
          <p className="text-[11px] text-[var(--color-text-secondary)] mt-2 pt-2 border-t border-[var(--color-border-subtle)]">
            Historical cost
          </p>
        </SurfaceCard>

        {/* 4. Gross Profit */}
        <SurfaceCard className="p-4 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[var(--color-text-secondary)]">Gross Profit</p>
              <p
                className={`text-xl sm:text-2xl font-bold mt-1 tabular-nums ${
                  report.grossProfitPaise >= 0 ? 'text-[var(--color-success)]' : 'text-[var(--color-danger)]'
                }`}
              >
                {formatINR(report.grossProfitPaise)}
              </p>
            </div>
            <div className="w-8 h-8 rounded-lg bg-[var(--color-primary-subtle)] text-[var(--color-primary)] flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <p className="text-[11px] text-[var(--color-text-secondary)] mt-2 pt-2 border-t border-[var(--color-border-subtle)]">
            {grossMarginPct}% gross margin
          </p>
        </SurfaceCard>

        {/* 5. Total Expenses */}
        <SurfaceCard className="p-4 flex flex-col justify-between">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[var(--color-text-secondary)]">Total Expenses</p>
              <p className="text-xl sm:text-2xl font-bold text-[var(--color-text-primary)] mt-1 tabular-nums">
                {formatINR(report.recordedExpensesPaise)}
              </p>
            </div>
            <div className="w-8 h-8 rounded-lg bg-red-50 text-[var(--color-danger)] flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <p className="text-[11px] text-[var(--color-text-secondary)] mt-2 pt-2 border-t border-[var(--color-border-subtle)]">
            {expensesInRange.length} expense {expensesInRange.length === 1 ? 'entry' : 'entries'}
          </p>
        </SurfaceCard>
      </div>

      {/* Tabs and CSV Export Toolbar */}
      <SurfaceCard className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-6 overflow-x-auto">
          {(
            [
              { id: 'overview', label: 'Overview' },
              { id: 'trend', label: 'Sales Trend' },
              { id: 'payments', label: 'Payment & Expenses' },
              { id: 'bestsellers', label: 'Best Selling Products' },
              { id: 'lowstock', label: `Low Stock Report (${lowStockProducts.length})` },
            ] as { id: ReportViewTab; label: string }[]
          ).map((tab) => {
            const active = viewTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setViewTab(tab.id)}
                className={`pb-1 text-xs sm:text-sm font-semibold transition-colors border-b-2 whitespace-nowrap cursor-pointer ${
                  active
                    ? 'border-[var(--color-primary)] text-[var(--color-primary)] font-bold'
                    : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* CSV Export Buttons */}
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <Button type="button" variant="secondary" size="sm" onClick={handleExportSalesCsv}>
            <Download className="w-3.5 h-3.5 text-[var(--color-primary)]" />
            <span>Export Sales CSV</span>
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={handleExportInventoryCsv}>
            <Download className="w-3.5 h-3.5 text-[var(--color-text-secondary)]" />
            <span>Export Stock CSV</span>
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={handleExportExpensesCsv}>
            <Download className="w-3.5 h-3.5 text-[var(--color-text-secondary)]" />
            <span>Export Expenses CSV</span>
          </Button>
        </div>
      </SurfaceCard>

      {/* Report Detailed Panes */}
      <SurfaceCard className="overflow-hidden">
        {(viewTab === 'overview' || viewTab === 'trend') && (
          <div className="p-5 border-b border-[var(--color-border)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--color-border-subtle)]">
              <div>
                <span className="ledger-index-label">Daily Revenue &amp; Profit Trajectory</span>
                <h3 className="font-display text-sm font-bold text-[var(--color-text-primary)] mt-0.5">
                  Sales Trend ({formatDisplayDate(activeStart)} – {formatDisplayDate(activeEnd)})
                </h3>
              </div>
              <Button type="button" variant="subtle" size="xs" onClick={handleExportSalesCsv}>
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </Button>
            </div>

            {activeTrendDay && (
              <div className="mt-3 px-3 py-2 bg-[var(--color-bg-subtle)]/70 border border-[var(--color-border)] rounded-[2px] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-[var(--color-text-primary)]">
                    {formatDisplayDate(activeTrendDay.date)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-bold text-[var(--color-primary)] tabular-nums">
                    Revenue: {formatINR(activeTrendDay.revenuePaise)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[var(--color-text-secondary)] font-mono tabular-nums">
                  <span className="text-[var(--color-success)] font-semibold">
                    Gross Profit: {formatINR(activeTrendDay.grossProfitPaise)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Expenses: {formatINR(activeTrendDay.expensePaise)}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeTrendDay.saleCount} bills</span>
                </div>
              </div>
            )}

            <div className="overflow-x-auto pt-4">
              <svg
                viewBox={`0 0 ${trendChartGeometry.width} ${trendChartGeometry.height}`}
                className="w-full h-48 min-w-[480px] overflow-visible"
                role="img"
                aria-label="Period sales revenue and gross profit impulse stem chart"
              >
                {trendChartGeometry.yTicks.map((tick, i) => (
                  <g key={i}>
                    <line
                      x1={trendChartGeometry.padLeft}
                      y1={tick.y}
                      x2={trendChartGeometry.width - trendChartGeometry.padRight}
                      y2={tick.y}
                      stroke={i === 0 ? '#CBD5E1' : '#E2E4DF'}
                      strokeDasharray={i === 0 ? undefined : '2 3'}
                      strokeWidth="1"
                    />
                    <text
                      x={trendChartGeometry.padLeft - 8}
                      y={tick.y + 4}
                      textAnchor="end"
                      className="text-[10px] fill-[#475569] font-mono"
                    >
                      {tick.valuePaise === 0
                        ? '₹0'
                        : tick.valuePaise >= 100000
                        ? `₹${(tick.valuePaise / 100000).toFixed(1)}k`
                        : `₹${Math.round(tick.valuePaise / 100)}`}
                    </text>
                  </g>
                ))}

                {trendChartGeometry.coords.map(({ x, revY, profitY, pt, idx }) => {
                  const isSelected = activeTrendDay?.date === pt.date;
                  const labelStep =
                    visibleTrendPoints.length <= 8
                      ? 1
                      : visibleTrendPoints.length <= 16
                      ? 2
                      : 4;
                  const showLabel =
                    idx % labelStep === 0 || idx === visibleTrendPoints.length - 1;
                  const revHeight = Math.max(2, trendChartGeometry.baselineY - revY);
                  const profitHeight = Math.max(0, trendChartGeometry.baselineY - profitY);
                  const barWidth =
                    visibleTrendPoints.length <= 7
                      ? 22
                      : visibleTrendPoints.length <= 14
                      ? 14
                      : 10;

                  return (
                    <g
                      key={pt.date}
                      className="cursor-pointer"
                      onClick={() => setSelectedTrendDate(pt.date)}
                      onMouseEnter={() => setSelectedTrendDate(pt.date)}
                    >
                      {isSelected && (
                        <line
                          x1={x}
                          y1={trendChartGeometry.padTop}
                          x2={x}
                          y2={trendChartGeometry.baselineY}
                          stroke="#14532D"
                          strokeDasharray="2 2"
                          strokeWidth="1"
                        />
                      )}

                      <rect
                        x={x - barWidth / 2}
                        y={revY}
                        width={barWidth}
                        height={revHeight}
                        fill="#14532D"
                        fillOpacity={isSelected ? '0.24' : '0.12'}
                        stroke={isSelected ? '#14532D' : '#94A3B8'}
                        strokeWidth={isSelected ? '1.25' : '0.75'}
                      />

                      {profitHeight > 1 && (
                        <rect
                          x={x - barWidth / 4}
                          y={profitY}
                          width={barWidth / 2}
                          height={profitHeight}
                          fill="#15803D"
                          fillOpacity={isSelected ? '0.85' : '0.55'}
                        />
                      )}

                      <rect
                        x={x - barWidth / 2 - 1}
                        y={revY - 1.5}
                        width={barWidth + 2}
                        height={3}
                        fill="#14532D"
                      />

                      {showLabel && (
                        <text
                          x={x}
                          y={trendChartGeometry.height - 6}
                          textAnchor="middle"
                          className={`text-[10px] font-mono ${
                            isSelected
                              ? 'fill-[#0F172A] font-bold'
                              : 'fill-[#475569] font-medium'
                          }`}
                        >
                          {pt.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="pt-3 text-xs text-[var(--color-text-secondary)] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 bg-[var(--color-primary)] inline-block" />
                  Sales Revenue
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 bg-[var(--color-success)] inline-block" />
                  Gross Profit
                </span>
              </div>
              <span className="font-mono tabular-nums">
                Completed Transactions:{' '}
                <strong className="text-[var(--color-text-primary)]">
                  {report.completedSaleCount}
                </strong>
                {report.reversedSaleCount > 0 ? ` · Reversed: ${report.reversedSaleCount}` : ''}
              </span>
            </div>
          </div>
        )}

        {/* Band 4B: Payment Methods + Operating Expenses Split (Hairline Divided, SVG Proportion Rules) */}
        {(viewTab === 'overview' || viewTab === 'payments') && (
          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[var(--color-border)] border-b border-[var(--color-border)]">
            {/* Payment Method Breakdown */}
            <div className="lg:col-span-6 p-5 flex flex-col justify-between">
              <div>
                <div className="pb-3 border-b border-[var(--color-border-subtle)]">
                  <h3 className="font-display text-sm font-bold text-[var(--color-text-primary)]">
                    Sales by Payment Method
                  </h3>
                  <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                    Completed sales split across Cash, UPI, and Card
                  </p>
                </div>

                <div className="mt-4 space-y-4">
                  {PAYMENT_METHODS.map((method) => {
                    const stats = report.paymentMethodBreakdown[method];
                    const sharePct =
                      report.salesRevenuePaise > 0
                        ? Math.round((stats.totalPaise / report.salesRevenuePaise) * 100)
                        : 0;
                    return (
                      <div key={method} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[var(--color-text-primary)]">
                            {method}{' '}
                            <span className="font-mono text-[var(--color-text-secondary)] font-normal">
                              ({stats.count} {stats.count === 1 ? 'bill' : 'bills'})
                            </span>
                          </span>
                          <span className="font-mono font-bold text-[var(--color-text-primary)] tabular-nums">
                            {formatINR(stats.totalPaise)} ({sharePct}%)
                          </span>
                        </div>
                        <svg
                          viewBox="0 0 100 4"
                          preserveAspectRatio="none"
                          className="w-full h-2 border border-[var(--color-border)] bg-[var(--color-bg-main)]"
                        >
                          <rect x="0" y="0" width={sharePct} height="4" fill="#14532D" />
                        </svg>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pt-4 mt-4 border-t border-[var(--color-border-subtle)] flex items-center justify-between text-xs">
                <span className="text-[var(--color-text-secondary)]">Total Collected</span>
                <span className="font-mono font-bold text-[var(--color-text-primary)] tabular-nums">
                  {formatINR(report.salesRevenuePaise)}
                </span>
              </div>
            </div>

            {/* Operating Expenses Breakdown in Period */}
            <div className="lg:col-span-6 p-5 flex flex-col justify-between">
              <div>
                <div className="pb-3 border-b border-[var(--color-border-subtle)] flex items-center justify-between">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[var(--color-text-primary)]">
                      Expenses by Category
                    </h3>
                    <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                      Operating expenses recorded during the selected period
                    </p>
                  </div>
                  <Button type="button" variant="subtle" size="xs" onClick={handleExportExpensesCsv}>
                    <Download className="w-3.5 h-3.5" />
                    <span>Expenses CSV</span>
                  </Button>
                </div>

                <div className="mt-4 space-y-3">
                  {EXPENSE_CATEGORIES.map((cat) => {
                    const catStat = expenseCategoryBreakdown[cat];
                    const sharePct =
                      report.recordedExpensesPaise > 0
                        ? Math.round((catStat.totalPaise / report.recordedExpensesPaise) * 100)
                        : 0;
                    return (
                      <div key={cat} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[var(--color-text-primary)]">
                            {cat}{' '}
                            <span className="font-mono font-normal text-[var(--color-text-secondary)]">
                              ({catStat.count})
                            </span>
                          </span>
                          <span className="font-mono font-semibold text-[var(--color-text-primary)] tabular-nums">
                            {formatINR(catStat.totalPaise)} ({sharePct}%)
                          </span>
                        </div>
                        <svg
                          viewBox="0 0 100 4"
                          preserveAspectRatio="none"
                          className="w-full h-2 border border-[var(--color-border)] bg-[var(--color-bg-main)]"
                        >
                          <rect x="0" y="0" width={sharePct} height="4" fill="#D97706" />
                        </svg>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pt-4 mt-4 border-t border-[var(--color-border-subtle)] flex items-center justify-between text-xs">
                <span className="text-[var(--color-text-secondary)]">Total Period Expenses</span>
                <span className="font-mono font-bold text-[var(--color-text-primary)] tabular-nums">
                  {formatINR(report.recordedExpensesPaise)}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Band 4C: Best-Selling Products by Quantity */}
        {(viewTab === 'overview' || viewTab === 'bestsellers') && (
          <div className="border-b border-[var(--color-border)]">
            <div className="px-5 py-3.5 bg-[var(--color-bg-main)]/50 border-b border-[var(--color-border)]">
              <h3 className="font-display text-sm font-bold text-[var(--color-text-primary)]">
                Best-Selling Products by Quantity
              </h3>
              <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                Ranked by quantity sold during {formatDisplayDate(activeStart)} –{' '}
                {formatDisplayDate(activeEnd)}
              </p>
            </div>

            {report.bestSellingProducts.length === 0 ? (
              <EmptyState
                icon={<ShoppingBag className="w-8 h-8" />}
                title="No completed product sales in this date range"
                description="Try selecting a wider period preset such as Last 30 Days or This Month."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--color-border-strong)] bg-[var(--color-bg-subtle)]/75 font-mono text-[11px] font-semibold text-[var(--color-text-secondary)]">
                      <th className="py-3 px-4">Rank &amp; Product</th>
                      <th className="py-3 px-4 text-right">Qty Sold</th>
                      <th className="py-3 px-4 text-right">Sales Revenue</th>
                      <th className="py-3 px-4 text-right">Revenue Share</th>
                      <th className="py-3 px-4 text-right">Gross Profit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border)] text-sm">
                    {report.bestSellingProducts.map((item, idx) => {
                      const cat = productCategoryMap.get(item.productId) || 'Grains & Pulses';
                      const revSharePct =
                        report.salesRevenuePaise > 0
                          ? Math.round((item.revenuePaise / report.salesRevenuePaise) * 100)
                          : 0;
                      return (
                        <tr
                          key={item.productId}
                          className="hover:bg-[var(--color-bg-main)]/70 transition-colors"
                        >
                          <td className="py-3 px-4 text-xs font-semibold text-[var(--color-text-primary)]">
                            <div className="flex items-center gap-2.5">
                              <span className="font-mono text-[var(--color-text-secondary)] w-5 tabular-nums">
                                {String(idx + 1).padStart(2, '0')}.
                              </span>
                              <ProductVisualBadge category={cat} size="sm" />
                              <span>{item.productName}</span>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs font-bold text-[var(--color-text-primary)] whitespace-nowrap tabular-nums">
                            {formatQuantity(item.quantitySold, item.unit)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs text-[var(--color-text-secondary)] whitespace-nowrap tabular-nums">
                            {formatINR(item.revenuePaise)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs text-[var(--color-text-secondary)] whitespace-nowrap tabular-nums">
                            {revSharePct}%
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-[var(--color-success)] whitespace-nowrap tabular-nums">
                            {formatINR(item.grossProfitPaise)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Band 4D: Low-Stock & Reorder Report */}
        {(viewTab === 'overview' || viewTab === 'lowstock') && (
          <div>
            <div className="px-5 py-3.5 bg-[var(--color-bg-main)]/50 border-b border-[var(--color-border)] flex items-center justify-between">
              <div>
                <h3 className="font-display text-sm font-bold text-[var(--color-text-primary)]">
                  Low-Stock &amp; Reorder Report
                </h3>
                <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">
                  Active catalog items currently at or below their low-stock threshold
                </p>
              </div>
              <AlertTriangle className="w-4 h-4 text-[var(--color-warning)]" />
            </div>

            {lowStockProducts.length === 0 ? (
              <EmptyState
                icon={<Boxes className="w-8 h-8" />}
                title="All active products are well stocked"
                description="No active products are currently at or below their low-stock alert threshold."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--color-border-strong)] bg-[var(--color-bg-subtle)]/75 font-mono text-[11px] font-semibold text-[var(--color-text-secondary)]">
                      <th className="py-3 px-4">Product</th>
                      <th className="py-3 px-4">Category</th>
                      <th className="py-3 px-4 text-right">Current Stock</th>
                      <th className="py-3 px-4 text-right">Low-Stock Threshold</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border)] text-xs">
                    {lowStockProducts.map((p) => {
                      const isOut = p.stock <= 0;
                      return (
                        <tr
                          key={p.id}
                          className="hover:bg-[var(--color-bg-main)]/70 transition-colors"
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2.5">
                              <ProductVisualBadge category={p.category} size="sm" />
                              <span className="font-semibold text-[var(--color-text-primary)]">
                                {p.name}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-[var(--color-text-secondary)]">
                            {p.category}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono font-bold tabular-nums ${
                              isOut ? 'text-[var(--color-danger)]' : 'text-[var(--color-warning)]'
                            }`}
                          >
                            {isOut ? 'Out of Stock (0)' : formatQuantity(p.stock, p.unit)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-[var(--color-text-secondary)] tabular-nums">
                            {formatQuantity(p.lowStockThreshold, p.unit)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <Button
                              type="button"
                              variant="subtle"
                              size="xs"
                              onClick={() => triggerQuickAction('adjust-stock', p.id)}
                            >
                              Restock
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </SurfaceCard>
    </div>
  );
};
