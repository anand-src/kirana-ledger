import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Boxes,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Package,
  Plus,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { Button, SurfaceCard } from '../components/ui/Primitives';
import { useDukaanStore } from '../hooks/useDukaanStore';
import { calculateFinancialReport, getLowStockProducts } from '../services/businessEngine';
import {
  formatDisplayDateTime,
  getDaysAgoDateKey,
  getTodayDateKey,
} from '../utils/dateUtils';
import { formatINR, formatQuantity } from '../utils/moneyAndQuantity';

export const DashboardPage: React.FC = () => {
  const {
    data,
    setActivePage,
    setActiveReceiptSale,
    triggerQuickAction,
  } = useDukaanStore();

  const todayKey = getTodayDateKey();
  const yesterdayKey = getDaysAgoDateKey(1);
  const sevenDaysAgoKey = getDaysAgoDateKey(6);
  const thirtyDaysAgoKey = getDaysAgoDateKey(29);

  const [chartWindow, setChartWindow] = useState<'7d' | '30d'>('7d');
  const [selectedDayIndex, setSelectedDayIndex] = useState<number | null>(null);

  const todaySummary = useMemo(
    () => calculateFinancialReport(data, todayKey, todayKey),
    [data, todayKey]
  );

  const yesterdaySummary = useMemo(
    () => calculateFinancialReport(data, yesterdayKey, yesterdayKey),
    [data, yesterdayKey]
  );

  const chartSummary = useMemo(
    () =>
      calculateFinancialReport(
        data,
        chartWindow === '7d' ? sevenDaysAgoKey : thirtyDaysAgoKey,
        todayKey
      ),
    [data, chartWindow, sevenDaysAgoKey, thirtyDaysAgoKey, todayKey]
  );

  const lowStockProducts = useMemo(() => getLowStockProducts(data), [data]);
  const recentSales = useMemo(() => data.sales.slice(0, 5), [data.sales]);

  // Comparison texts
  const salesComparisonText = useMemo(() => {
    const prev = yesterdaySummary.salesRevenuePaise;
    const curr = todaySummary.salesRevenuePaise;
    if (prev > 0) {
      const diffPct = Math.round(((curr - prev) / prev) * 100);
      const sign = diffPct >= 0 ? '+' : '';
      return {
        text: sign + diffPct + '% vs yesterday',
        positive: diffPct >= 0,
      };
    }
    if (curr > 0) {
      return { text: 'First sales today', positive: true };
    }
    return null;
  }, [todaySummary.salesRevenuePaise, yesterdaySummary.salesRevenuePaise]);

  const profitComparisonText = useMemo(() => {
    const prev = yesterdaySummary.grossProfitPaise;
    const curr = todaySummary.grossProfitPaise;
    if (prev > 0) {
      const diffPct = Math.round(((curr - prev) / prev) * 100);
      const sign = diffPct >= 0 ? '+' : '';
      return {
        text: sign + diffPct + '% vs yesterday',
        positive: diffPct >= 0,
      };
    }
    if (curr > 0) {
      return {
        text: 'Net: ' + formatINR(todaySummary.estimatedNetProfitPaise),
        positive: todaySummary.estimatedNetProfitPaise >= 0,
      };
    }
    return null;
  }, [todaySummary, yesterdaySummary.grossProfitPaise]);

  const txComparisonText = useMemo(() => {
    if (yesterdaySummary.completedSaleCount > 0) {
      const diff = todaySummary.completedSaleCount - yesterdaySummary.completedSaleCount;
      const sign = diff >= 0 ? '+' : '';
      return { text: sign + diff + ' vs yesterday', positive: diff >= 0 };
    }
    return null;
  }, [todaySummary, yesterdaySummary.completedSaleCount]);

  const trendPoints = chartSummary.dailyTrend;
  const activeDayIdx =
    selectedDayIndex !== null && selectedDayIndex < trendPoints.length
      ? selectedDayIndex
      : Math.max(0, trendPoints.length - 1);
  const activeDay = trendPoints[activeDayIdx];

  const chartGeometry = useMemo(() => {
    const width = 640;
    const height = 195;
    const padLeft = 52;
    const padRight = 24;
    const padTop = 20;
    const padBottom = 28;
    const innerW = width - padLeft - padRight;
    const innerH = height - padTop - padBottom;
    const baselineY = padTop + innerH;

    const maxRev = Math.max(...trendPoints.map((d) => d.revenuePaise), 10000);
    const niceMax = Math.ceil(maxRev / 20000) * 20000;

    const coords = trendPoints.map((pt, idx) => {
      const x =
        trendPoints.length > 1
          ? padLeft + (idx / (trendPoints.length - 1)) * innerW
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
  }, [trendPoints]);

  const todayDisplay = useMemo(() => {
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date());
  }, []);

  // Enhanced KPI card data
  const kpiData = useMemo(() => [
    {
      id: 'sales',
      label: 'Sales Today',
      icon: TrendingUp,
      value: formatINR(todaySummary.salesRevenuePaise),
      comparison: salesComparisonText,
      subtitle: 'Revenue from completed sales',
      color: 'primary',
    },
    {
      id: 'profit',
      label: 'Gross Profit',
      icon: Wallet,
      value: formatINR(todaySummary.grossProfitPaise),
      comparison: profitComparisonText,
      subtitle: 'Profit after COGS',
      color: 'success',
    },
    {
      id: 'bills',
      label: 'Bills Today',
      icon: Receipt,
      value: todaySummary.completedSaleCount.toString(),
      comparison: txComparisonText,
      subtitle: 'Number of transactions',
      color: 'primary',
    },
    {
      id: 'low-stock',
      label: 'Low Stock',
      icon: AlertTriangle,
      value: lowStockProducts.length.toString(),
      comparison: null,
      subtitle: 'Items needing replenishment',
      color: 'warning',
    },
  ], [todaySummary, salesComparisonText, profitComparisonText, txComparisonText, lowStockProducts]);

  return (
    <div className='space-y-6'>
      {/* Date context badge */}
      <div className='flex justify-end'>
        <div className='inline-flex items-center gap-2.5 px-3.5 py-2 rounded-lg bg-[var(--color-surface)] border border-[var(--color-border)] select-none'>
          <Calendar className='w-4 h-4 text-[var(--color-text-muted)]' />
          <div className='text-left leading-tight'>
            <div className='text-[10px] font-semibold text-[var(--color-text-muted)] uppercase tracking-wider'>
              Today
            </div>
            <div className='text-xs font-bold text-[var(--color-text-primary)]'>
              {todayDisplay}
            </div>
          </div>
        </div>
      </div>

      {/* 1. Enhanced KPI Cards - Modern Design */}
      <div className='grid grid-cols-2 lg:grid-cols-4 gap-4'>
        {kpiData.map((kpi) => (
          <SurfaceCard
            key={kpi.id}
            className={`p-4 sm:p-5 relative overflow-hidden ${kpi.color === 'warning' ? 'border-l-4 border-[var(--color-warning-border)]' : ''}`}
          >
            <div className='flex items-start justify-between gap-2'>
              <div className='w-8 h-8 rounded-lg flex items-center justify-center shrink-0'>
                <kpi.icon className={`w-4 h-4 text-[var(--color-${kpi.color})]`} />
              </div>
              {kpi.color !== 'warning' && (
                <div className='w-6 h-6 rounded-md flex items-center justify-center'>
                  <ArrowUpRight className={`w-3.5 h-3.5 text-[var(--color-${kpi.color})]`} />
                </div>
              )}
            </div>
            <div className='mt-3'>
              <p className='text-xs font-semibold text-[var(--color-text-secondary)] uppercase tracking-wider'>
                {kpi.label}
              </p>
              <p className='text-2xl font-bold text-[var(--color-text-primary)] mt-1 tabular-nums'>
                {kpi.value}
              </p>
              {kpi.comparison ? (
                <p
                  className={
                    'text-xs font-semibold mt-1.5 ' + (kpi.comparison.positive ? 'text-[var(--color-success)]' : 'text-[var(--color-warning)]')
                  }
                >
                  {kpi.comparison.text}
                </p>
              ) : (
                <p className='text-xs text-[var(--color-text-muted)] mt-1.5'>
                  {kpi.id === 'low-stock' && !data.products.some((p) => !p.isArchived)
                    ? 'No products yet'
                    : kpi.subtitle}
                </p>
              )}
            </div>
          </SurfaceCard>
        ))}
      </div>

      {/* 2. Balanced Two-Column Layout: Chart + Low Stock */}
      <div className='grid grid-cols-1 lg:grid-cols-12 gap-5 items-start'>

        {/* Left Column: Sales & Profit Chart */}
        <SurfaceCard className='lg:col-span-7 flex flex-col overflow-hidden'>
          <div className='p-5 border-b border-[var(--color-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3'>
            <div>
              <h2 className='text-sm font-semibold text-[var(--color-text-primary)]'>
                Sales & Gross Profit
              </h2>
              <p className='text-xs text-[var(--color-text-secondary)] mt-0.5'>
                {chartWindow === '7d' ? '7-Day' : '30-Day'} Total
              </p>
              <p className='flex items-center gap-1'>
                <span className='font-mono font-semibold text-[var(--color-text-primary)] tabular-nums'>
                  {formatINR(chartSummary.salesRevenuePaise)}
                </span>
                <span className='mx-1'>-</span>
                Profit
                <span className='font-mono font-semibold text-[var(--color-success)] tabular-nums'>
                  {formatINR(chartSummary.grossProfitPaise)}
                </span>
              </p>
            </div>
            <div className='inline-flex items-center bg-[var(--color-bg)] border border-[var(--color-border)] rounded-md p-0.5 self-start sm:self-auto'>
              {(['7d', '30d'] as const).map((period) => (
                <button
                  key={period}
                  type='button'
                  onClick={() => {
                    setChartWindow(period);
                    setSelectedDayIndex(null);
                  }}
                  className={
                    'px-3 py-1 text-xs font-semibold rounded transition-colors whitespace-nowrap cursor-pointer ' +
                    (chartWindow === period
                      ? 'bg-[var(--color-primary)] text-white shadow-xs'
                      : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]')
                  }
                >
                  {period === '7d' ? '7 Days' : '30 Days'}
                </button>
              ))}
            </div>
          </div>

          <div className='p-5'>
            {chartSummary.completedSaleCount === 0 ? (
              <div className='py-12 text-center'>
                <TrendingUp className='w-8 h-8 text-[var(--color-border-strong)] mx-auto mb-2.5 opacity-60' />
                <p className='text-sm font-semibold text-[var(--color-text-primary)]'>
                  No sales recorded yet
                </p>
                <p className='text-xs text-[var(--color-text-secondary)] mt-1 max-w-sm mx-auto'>
                  Your sales and profit trend chart will appear here once you start ringing up bills in the POS counter.
                </p>
                <div className='mt-4'>
                  <Button
                    type='button'
                    variant='primary'
                    size='sm'
                    onClick={() => setActivePage('pos')}
                  >
                    <ShoppingCart className='w-3.5 h-3.5' />
                    <span>Open POS Counter</span>
                  </Button>
                </div>
              </div>
            ) : (
              <div className='space-y-4'>
                {/* Active Day Detail Hover Strip */}
                {activeDay && (
                  <div className='flex items-center justify-between text-xs bg-[var(--color-bg)] px-3.5 py-2 rounded border border-[var(--color-border)]'>
                    <span className='font-medium text-[var(--color-text-primary)]'>
                      {activeDay.label} ({activeDay.date})
                    </span>
                    <div className='flex items-center gap-4'>
                      <span>Sales: </span>
                      <strong className='font-mono text-[var(--color-text-primary)] tabular-nums'>
                        {formatINR(activeDay.revenuePaise)}
                      </strong>
                      <span>Profit: </span>
                      <strong className='font-mono text-[var(--color-success)] tabular-nums'>
                        {formatINR(activeDay.grossProfitPaise)}
                      </strong>
                      <span>Bills: </span>
                      <strong className='font-mono text-[var(--color-text-primary)] tabular-nums'>
                        {activeDay.saleCount}
                      </strong>
                    </div>
                  </div>
                )}

                {/* SVG Visual Bar Chart with improved styling */}
                <div className='w-full overflow-x-auto'>
                  <svg
                    viewBox={`0 0 ${chartGeometry.width} ${chartGeometry.height}`}
                    className='w-full h-48 select-none'
                  >
                    {/* Y-axis gridlines */}
                    {chartGeometry.yTicks.map((tick) => (
                      <g key={tick.valuePaise}>
                        <line
                          x1={chartGeometry.padLeft}
                          y1={tick.y}
                          x2={chartGeometry.width - chartGeometry.padRight}
                          y2={tick.y}
                          stroke='#E5E8E3'
                          strokeDasharray='2 2'
                          strokeWidth='1'
                        />
                        <text
                          x={chartGeometry.padLeft - 8}
                          y={tick.y + 4}
                          textAnchor='end'
                          className='text-[10px] fill-[#8A928D] font-mono'
                        >
                          {tick.valuePaise === 0
                            ? '0'
                            : tick.valuePaise >= 100000
                            ? ((tick.valuePaise / 100000).toFixed(1) + 'k')
                            : (Math.round(tick.valuePaise / 100)).toString()
                          }
                        </text>
                      </g>
                    ))}

                    {/* Chart Bars with smooth hover states */}
                    {chartGeometry.coords.map(({ x, revY, profitY, pt, idx }) => {
                      const isSelected = idx === activeDayIdx;
                      const showLabel =
                        trendPoints.length <= 7 || idx % 4 === 0 || idx === trendPoints.length - 1;
                      const revHeight = Math.max(2, chartGeometry.baselineY - revY);
                      const profitHeight = Math.max(0, chartGeometry.baselineY - profitY);
                      const barWidth = trendPoints.length <= 7 ? 22 : 9;

      return (
        <g
          key={pt.date}
          className='cursor-pointer'
          onClick={() => setSelectedDayIndex(idx)}
          onMouseEnter={() => setSelectedDayIndex(idx)}
        >
          {isSelected && (
            <line
              x1={x}
              y1={chartGeometry.padTop}
              x2={x}
              y2={chartGeometry.baselineY}
              stroke='#176B45'
              strokeDasharray='2 2'
              strokeWidth='1'
            />
          )}

          <rect
            x={x - barWidth / 2}
            y={revY}
            width={barWidth}
            height={revHeight}
            fill='#176B45'
            fillOpacity={isSelected ? '0.35' : '0.18'}
            stroke={isSelected ? '#176B45' : '#CBD1C8'}
            strokeWidth={isSelected ? '1.25' : '0.75'}
            rx='1.5'
            ry='1.5'
          />

          {profitHeight > 1 && (
            <rect
              x={x - barWidth / 4}
              y={profitY}
              width={barWidth / 2}
              height={profitHeight}
              fill='#176B45'
              fillOpacity={isSelected ? '1' : '0.8'}
              rx='1'
            />
          )}

          <rect
            x={x - barWidth / 2 - 1}
            y={revY - 1.5}
            width={barWidth + 2}
            height={3}
            fill='#176B45'
            opacity={0.3}
            rx='1'
          />

          {showLabel && (
            <text
              x={x}
              y={chartGeometry.height - 6}
              textAnchor='middle'
              className={
                'text-[9px] ' + (isSelected ? 'fill-[#202520] font-bold' : 'fill-[#69716B] font-medium')
              }
            >
              {pt.label}
            </text>
          )}
        </g>
      );
    })}

    {/* Trend indicator dots */}
    {chartGeometry.coords.map(({ x, pt, idx }) => (
      <circle
        key={pt.date}
        cx={x}
        cy={chartGeometry.baselineY - 4}
        r='3'
        fill={idx === activeDayIdx ? '#176B45' : 'transparent'}
        stroke={idx === activeDayIdx ? '#176B45' : '#CBD1C8'}
        strokeWidth={1}
        className='transition-all duration-150'
      />
    ))}
  </svg>
  </div>
  </div>
)}
</div>
</SurfaceCard>

        {/* Right Column: Compact Low-Stock List */}
        <SurfaceCard className='lg:col-span-5 flex flex-col overflow-hidden'>
          <div className='px-5 py-4 border-b border-[var(--color-border)] flex items-center justify-between'>
            <div className='flex items-center gap-2'>
              <h2 className='text-sm font-semibold text-[var(--color-text-primary)]'>
                Low Stock Alert
              </h2>
              {lowStockProducts.length > 0 && (
                <span className='px-1.5 py-0.5 rounded text-[11px] font-bold bg-red-100 text-red-700 tabular-nums'>
                  {lowStockProducts.length}
                </span>
              )}
            </div>
            <button
              type='button'
              onClick={() => setActivePage('inventory')}
              className='text-xs font-semibold text-[var(--color-primary)] hover:underline whitespace-nowrap cursor-pointer'
            >
              All Inventory
            </button>
          </div>

          <div className='p-0 flex-1'>
            {lowStockProducts.length === 0 ? (
              <div className='p-10 sm:p-12 text-center'>
                {data.products.length === 0 ? (
                  <>
                    <Package className='w-8 h-8 text-[var(--color-border-strong)] mx-auto mb-2 opacity-60' />
                    <p className='text-sm font-semibold text-[var(--color-text-primary)]'>
                      No products added yet
                    </p>
                    <p className='text-xs text-[var(--color-text-secondary)] mt-1 max-w-xs mx-auto'>
                      Add products to your inventory to track stock levels and receive automatic low-stock alerts.
                    </p>
                    <div className='mt-4'>
                      <Button
                        type='button'
                        variant='secondary'
                        size='sm'
                        onClick={() => triggerQuickAction('add-product')}
                      >
                        <Plus className='w-3.5 h-3.5' />
                        <span>Add First Product</span>
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className='w-8 h-8 text-[var(--color-success)] mx-auto mb-2 opacity-80' />
                    <p className='text-sm font-semibold text-[var(--color-text-primary)]'>
                      All products well stocked
                    </p>
                    <p className='text-xs text-[var(--color-text-secondary)] mt-1'>
                      No items are currently below their reorder threshold.
                    </p>
                  </>
                )}
              </div>
            ) : (
              <div className='divide-y divide-[var(--color-border)] max-h-80 overflow-y-auto'>
                {lowStockProducts.slice(0, 6).map((product) => {
                  const isOut = product.stock <= 0;
                  return (
                    <div
                      key={product.id}
                      className='p-3.5 flex items-center justify-between gap-3 hover:bg-[var(--color-bg)] transition-colors cursor-pointer'
                    >
                      <div className='min-w-0 flex-1'>
                        <span className='font-semibold text-xs text-[var(--color-text-primary)] truncate block'>
                          {product.name}
                        </span>
                        <div className='flex items-center gap-2 mt-0.5 text-[11px] text-[var(--color-text-secondary)]'>
                          <span>{product.category}</span>
                          <span>·</span>
                          <span
                            className={
                              'font-semibold tabular-nums ' + (isOut ? 'text-[var(--color-danger)]' : 'text-amber-700')
                            }
                          >
                            {formatQuantity(product.stock, product.unit)} in stock
                          </span>
                          <span className='text-[var(--color-text-muted)]'>
                            (Min: {formatQuantity(product.lowStockThreshold, product.unit)})
                          </span>
                        </div>
                      </div>
                      <Button
                        type='button'
                        variant='secondary'
                        size='sm'
                        onClick={() => triggerQuickAction('adjust-stock', product.id)}
                        className='shrink-0 text-xs py-1 px-2.5'
                      >
                        Restock
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </SurfaceCard>
      </div>

      {/* 3. Recent Sales Section */}
      <SurfaceCard className='overflow-hidden'>
        <div className='px-5 py-4 border-b border-[var(--color-border)] flex items-center justify-between'>
          <div>
            <h2 className='text-sm font-semibold text-[var(--color-text-primary)]'>
              Recent Bills
            </h2>
            <p className='text-xs text-[var(--color-text-secondary)] mt-0.5'>
              Latest transactions recorded at the counter
            </p>
          </div>
          <button
            type='button'
            onClick={() => setActivePage('pos')}
            className='text-xs font-semibold text-[var(--color-primary)] hover:underline inline-flex items-center gap-1 cursor-pointer'
          >
            <span>View POS History</span>
            <ArrowUpRight className='w-3.5 h-3.5' />
          </button>
        </div>

        {recentSales.length === 0 ? (
          <div className='p-10 sm:p-12 text-center'>
            <ShoppingBag className='w-8 h-8 text-[var(--color-border-strong)] mx-auto mb-2 opacity-60' />
            <p className='text-sm font-semibold text-[var(--color-text-primary)]'>
              No sales recorded yet
            </p>
            <p className='text-xs text-[var(--color-text-secondary)] mt-1 max-w-sm mx-auto'>
              Ring up counter sales in POS to generate itemized receipts and populate your sales ledger.
            </p>
            <div className='mt-4'>
              <Button
                type='button'
                variant='primary'
                size='sm'
                onClick={() => setActivePage('pos')}
              >
                <ShoppingCart className='w-3.5 h-3.5' />
                <span>Open POS Counter</span>
              </Button>
            </div>
          </div>
        ) : (
          <div className='overflow-x-auto'>
            <table className='w-full text-left border-collapse'>
              <thead>
                <tr className='border-b border-[var(--color-border)] bg-[var(--color-bg)] text-xs font-medium text-[var(--color-text-muted)] uppercase tracking-wide'>
                  <th className='py-2.5 px-5'>Invoice</th>
                  <th className='py-2.5 px-4'>Date & Time</th>
                  <th className='py-2.5 px-4 text-right'>Items</th>
                  <th className='py-2.5 px-4'>Payment</th>
                  <th className='py-2.5 px-4 text-right'>Amount</th>
                  <th className='py-2.5 px-5 text-right'>Action</th>
                </tr>
              </thead>
              <tbody className='divide-y divide-[var(--color-border)] text-xs'>
                {recentSales.map((sale) => {
                  const isReversed = sale.status === 'REVERSED';
                  return (
                    <tr
                      key={sale.id}
                      className={
                        'hover:bg-[var(--color-bg)] transition-colors ' + (isReversed ? 'opacity-50' : '')
                      }
                    >
                      <td className='py-3 px-5 whitespace-nowrap'>
                        <button
                          type='button'
                          onClick={() => setActiveReceiptSale(sale)}
                          className='font-mono font-semibold text-[var(--color-primary)] hover:underline tabular-nums cursor-pointer'
                        >
                          {sale.id}
                        </button>
                        {isReversed && (
                          <span className='block font-mono text-[10px] font-bold text-[var(--color-danger)]'>
                            Reversed
                          </span>
                        )}
                      </td>
                      <td className='py-3 px-4 text-[var(--color-text-secondary)] whitespace-nowrap tabular-nums'>
                        {formatDisplayDateTime(sale.createdAt)}
                      </td>
                      <td className='py-3 px-4 text-right font-mono text-[var(--color-text-primary)] whitespace-nowrap tabular-nums'>
                        {sale.items.length}
                      </td>
                      <td className='py-3 px-4 text-[var(--color-text-secondary)] font-medium whitespace-nowrap'>
                        {sale.paymentMethod}
                      </td>
                      <td className='py-3 px-4 text-right font-mono font-bold text-[var(--color-text-primary)] whitespace-nowrap tabular-nums'>
                        {formatINR(sale.totalRevenuePaise)}
                      </td>
                      <td className='py-3 px-5 text-right whitespace-nowrap'>
                        <button
                          type='button'
                          onClick={() => setActiveReceiptSale(sale)}
                          className='text-xs font-semibold text-[var(--color-primary)] hover:underline cursor-pointer'
                        >
                          Receipt
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SurfaceCard>
    </div>
  );
};
