import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Edit3,
  FileText,
  Plus,
  Search,
  Trash2,
  TrendingDown,
  Wallet,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  Button,
  EmptyState,
  FieldLabel,
  Input,
  Select,
  SurfaceCard,
} from '../components/ui/Primitives';
import { useDukaanStore } from '../hooks/useDukaanStore';
import { Expense, EXPENSE_CATEGORIES, ExpenseCategory } from '../types';
import {
  formatDisplayDate,
  getStartOfMonthDateKey,
  getTodayDateKey,
} from '../utils/dateUtils';
import { formatINR, paiseToRupees, rupeesToPaise } from '../utils/moneyAndQuantity';

const CATEGORY_TEXT_COLORS: Record<ExpenseCategory, string> = {
  Rent: 'text-[var(--color-danger)] font-semibold',
  Utilities: 'text-sky-700 font-semibold',
  Transport: 'text-[var(--color-success)] font-semibold',
  Supplies: 'text-teal-700 font-semibold',
  Salary: 'text-amber-800 font-semibold',
  Other: 'text-[var(--color-text-secondary)] font-semibold',
};

export const ExpensesPage: React.FC = () => {
  const {
    data,
    quickActionIntent,
    clearQuickAction,
    createExpense,
    editExpense,
    removeExpense,
  } = useDukaanStore();

  const todayKey = getTodayDateKey();
  const monthStartKey = getStartOfMonthDateKey();

  // Search & Date / Category Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [startDateFilter, setStartDateFilter] = useState<string>('');
  const [endDateFilter, setEndDateFilter] = useState<string>('');

  // Add / Edit Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formCategory, setFormCategory] = useState<ExpenseCategory>('Utilities');
  const [formAmountRupees, setFormAmountRupees] = useState('');
  const [formDate, setFormDate] = useState(todayKey);
  const [formNotes, setFormNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Delete Confirmation State
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);

  const openAddExpenseModal = () => {
    setEditingExpense(null);
    setFormTitle('');
    setFormCategory('Utilities');
    setFormAmountRupees('');
    setFormDate(getTodayDateKey());
    setFormNotes('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditExpenseModal = (expense: Expense) => {
    setEditingExpense(expense);
    setFormTitle(expense.title);
    setFormCategory(expense.category);
    setFormAmountRupees(String(paiseToRupees(expense.amountPaise)));
    setFormDate(expense.expenseDate);
    setFormNotes(expense.notes || '');
    setFormError(null);
    setModalOpen(true);
  };

  useEffect(() => {
    if (quickActionIntent === 'add-expense') {
      openAddExpenseModal();
      clearQuickAction();
    }
  }, [quickActionIntent, clearQuickAction]);

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.expenses
      .filter((exp) => {
        if (categoryFilter !== 'ALL' && exp.category !== categoryFilter) return false;
        if (startDateFilter && exp.expenseDate < startDateFilter) return false;
        if (endDateFilter && exp.expenseDate > endDateFilter) return false;
        if (q) {
          const matchTitle = exp.title.toLowerCase().includes(q);
          const matchNotes = exp.notes?.toLowerCase().includes(q);
          const matchCat = exp.category.toLowerCase().includes(q);
          if (!matchTitle && !matchNotes && !matchCat) return false;
        }
        return true;
      })
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));
  }, [data.expenses, categoryFilter, startDateFilter, endDateFilter, searchQuery]);

  const filteredTotalPaise = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + e.amountPaise, 0),
    [filteredExpenses]
  );

  // Real-data Expenses Summary Metrics
  const expenseMetrics = useMemo(() => {
    let todayPaise = 0;
    let monthPaise = 0;
    let monthCount = 0;
    for (const exp of data.expenses) {
      if (exp.expenseDate === todayKey) {
        todayPaise += exp.amountPaise;
      }
      if (exp.expenseDate >= monthStartKey && exp.expenseDate <= todayKey) {
        monthPaise += exp.amountPaise;
        monthCount += 1;
      }
    }
    return { todayPaise, monthPaise, monthCount };
  }, [data.expenses, todayKey, monthStartKey]);

  const categoryTotals = useMemo(() => {
    const totals: Record<ExpenseCategory, number> = {
      Rent: 0,
      Utilities: 0,
      Transport: 0,
      Salary: 0,
      Supplies: 0,
      Other: 0,
    };
    filteredExpenses.forEach((e) => {
      totals[e.category] = (totals[e.category] || 0) + e.amountPaise;
    });
    return totals;
  }, [filteredExpenses]);

  const topCategory = useMemo(() => {
    let bestCat: ExpenseCategory | null = null;
    let bestPaise = 0;
    for (const cat of EXPENSE_CATEGORIES) {
      if (categoryTotals[cat] > bestPaise) {
        bestPaise = categoryTotals[cat];
        bestCat = cat;
      }
    }
    return { category: bestCat, amountPaise: bestPaise };
  }, [categoryTotals]);

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const amountConv = rupeesToPaise(formAmountRupees);
    if (!amountConv.valid || amountConv.paise <= 0) {
      setFormError(amountConv.error || 'Expense amount must be greater than zero.');
      return;
    }

    if (editingExpense) {
      const res = await editExpense(editingExpense, {
        title: formTitle,
        category: formCategory,
        amountPaise: amountConv.paise,
        expenseDate: formDate,
        notes: formNotes,
      });
      if (!res.success) {
        setFormError(res.error || 'Could not update expense.');
        return;
      }
      setModalOpen(false);
    } else {
      const res = await createExpense({
        title: formTitle,
        category: formCategory,
        amountPaise: amountConv.paise,
        expenseDate: formDate,
        notes: formNotes,
      });
      if (!res.success) {
        setFormError(res.error || 'Could not add expense.');
        return;
      }
      setModalOpen(false);
    }
  };

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    categoryFilter !== 'ALL' ||
    startDateFilter !== '' ||
    endDateFilter !== '';

  return (
    <div className="space-y-5">
      {/* Unified Operating Outflow Ledger Sheet */}
      <SurfaceCard className="border-t-2 border-t-[var(--color-primary)] overflow-hidden">
        {/* Band 1: 4-Cell Hairline-Divided Expense Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 divide-y sm:divide-y-0 sm:divide-x divide-[var(--color-border)] border-b border-[var(--color-border)]">
          <div className="lg:col-span-4 p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="ledger-index-label">01. Filtered Expenses Total</span>
                <Wallet className="w-4 h-4 text-[var(--color-primary)] shrink-0" />
              </div>
              <p className="metric-hero text-[var(--color-text-primary)] mt-2">
                {formatINR(filteredTotalPaise)}
              </p>
            </div>
            <p className="mt-3 pt-2.5 border-t border-[var(--color-border-subtle)] text-xs text-[var(--color-text-secondary)] tabular-nums">
              {filteredExpenses.length} {filteredExpenses.length === 1 ? 'entry' : 'entries'} matching current view
            </p>
          </div>

          <div className="lg:col-span-3 p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="ledger-index-label">02. This Month&apos;s Expenses</span>
                <Calendar className="w-4 h-4 text-[var(--color-text-secondary)] shrink-0" />
              </div>
              <p className="metric-value text-[var(--color-text-primary)] mt-2">
                {formatINR(expenseMetrics.monthPaise)}
              </p>
            </div>
            <p className="mt-3 pt-2.5 border-t border-[var(--color-border-subtle)] text-xs text-[var(--color-text-secondary)] tabular-nums">
              {expenseMetrics.monthCount} recorded this month
            </p>
          </div>

          <div className="lg:col-span-2 p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="ledger-index-label">03. Today&apos;s Outflow</span>
                <FileText className="w-4 h-4 text-[var(--color-warning)] shrink-0" />
              </div>
              <p className="metric-value text-[var(--color-text-primary)] mt-2">
                {formatINR(expenseMetrics.todayPaise)}
              </p>
            </div>
            <p className="mt-3 pt-2.5 border-t border-[var(--color-border-subtle)] text-xs text-[var(--color-text-secondary)]">
              Deducted today
            </p>
          </div>

          <div className="lg:col-span-3 p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="ledger-index-label">04. Top Expense Category</span>
                <TrendingDown className="w-4 h-4 text-[var(--color-danger)] shrink-0" />
              </div>
              <p className="font-display text-lg font-bold text-[var(--color-text-primary)] mt-2">
                {topCategory.category || 'None'}
              </p>
            </div>
            <p className="mt-3 pt-2.5 border-t border-[var(--color-border-subtle)] text-xs font-mono text-[var(--color-text-secondary)] tabular-nums">
              {topCategory.category ? formatINR(topCategory.amountPaise) : '₹0'}
            </p>
          </div>
        </div>

        {/* Band 2: Filter Toolbar & Interactive Category Filter Bar (No Duplicate Add Button) */}
        <div className="p-4 border-b border-[var(--color-border)] bg-[var(--color-bg-subtle)]/35 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            {/* Search Input */}
            <div className="md:col-span-5 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="search"
                subtleBg
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search expenses by title, category, or notes..."
                aria-label="Search expenses"
                className="pl-9"
              />
            </div>

            {/* All Categories Dropdown */}
            <div className="md:col-span-3">
              <Select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by expense category"
              >
                <option value="ALL">All Categories</option>
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>

            {/* Date Range Filter + Reset */}
            <div className="md:col-span-4 flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-[var(--color-text-secondary)] shrink-0 hidden sm:block" />
              <Input
                type="date"
                mono
                value={startDateFilter}
                onChange={(e) => setStartDateFilter(e.target.value)}
                aria-label="Filter from date"
                className="px-2 py-2 text-xs"
              />
              <span className="text-xs text-[var(--color-text-secondary)]">–</span>
              <Input
                type="date"
                mono
                value={endDateFilter}
                onChange={(e) => setEndDateFilter(e.target.value)}
                aria-label="Filter to date"
                className="px-2 py-2 text-xs"
              />
              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSearchQuery('');
                    setCategoryFilter('ALL');
                    setStartDateFilter('');
                    setEndDateFilter('');
                  }}
                >
                  Reset
                </Button>
              )}
            </div>
          </div>

          {/* Interactive Category Totals Summary Bar */}
          <div className="pt-2.5 border-t border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {EXPENSE_CATEGORIES.map((cat) => {
                const isSelected = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(isSelected ? 'ALL' : cat)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[2px] border transition-colors ${
                      isSelected
                        ? 'bg-[var(--color-primary-subtle)] border-[var(--color-primary)] text-[var(--color-text-primary)]'
                        : 'bg-[var(--color-surface)] border-[var(--color-border)] text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
                    }`}
                  >
                    <span className={CATEGORY_TEXT_COLORS[cat]}>{cat}:</span>
                    <span className="font-mono font-semibold text-[var(--color-text-primary)] tabular-nums">
                      {formatINR(categoryTotals[cat])}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
              <span className="text-[var(--color-text-secondary)]">Total Filtered:</span>
              <strong className="text-sm text-[var(--color-text-primary)]">
                {formatINR(filteredTotalPaise)}
              </strong>
            </div>
          </div>
        </div>

        {/* Band 3: Expenses Table */}
        {filteredExpenses.length === 0 ? (
          <EmptyState
            icon={<Wallet className="w-8 h-8" />}
            title={
              data.expenses.length === 0
                ? 'No expenses recorded yet.'
                : 'No expenses found for this filter'
            }
            description="Record operating expenses such as shop rent, electricity bills, transport, or helper salary."
            action={
              <Button type="button" variant="primary" size="md" onClick={openAddExpenseModal}>
                <Plus className="w-4 h-4" />
                <span>
                  {data.expenses.length === 0 ? 'Record your first expense' : 'Add Expense'}
                </span>
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[var(--color-border-strong)] bg-[var(--color-bg-subtle)]/75 font-mono text-[11px] font-semibold text-[var(--color-text-secondary)]">
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Title</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Amount (₹)</th>
                  <th className="py-3 px-4">Notes</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)] text-sm">
                {filteredExpenses.map((expense) => (
                  <tr key={expense.id} className="hover:bg-slate-50/90 transition-colors">
                    <td className="py-3 px-4 font-mono text-xs text-[var(--color-text-secondary)] whitespace-nowrap tabular-nums">
                      {formatDisplayDate(expense.expenseDate)}
                    </td>
                    <td className="py-3 px-4 font-semibold text-[var(--color-text-primary)] text-xs sm:text-sm">
                      {expense.title}
                    </td>
                    <td className="py-3 px-4 text-xs whitespace-nowrap">
                      <span className={CATEGORY_TEXT_COLORS[expense.category]}>
                        {expense.category}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-bold text-[var(--color-text-primary)] whitespace-nowrap tabular-nums">
                      {paiseToRupees(expense.amountPaise).toLocaleString('en-IN', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </td>
                    <td className="py-3 px-4 text-xs text-[var(--color-text-secondary)] max-w-xs truncate">
                      {expense.notes || '—'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditExpenseModal(expense)}
                          aria-label={`Edit ${expense.title}`}
                          className="p-1.5 text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] hover:bg-slate-100 rounded-[2px] transition-colors"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(expense)}
                          aria-label={`Delete ${expense.title}`}
                          className="p-1.5 text-[var(--color-danger)]/80 hover:text-[var(--color-danger)] hover:bg-red-50 rounded-[2px] transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SurfaceCard>

      {/* Add / Edit Expense Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="expense-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-[1px]"
        >
          <div className="bg-[var(--color-surface)] border border-[var(--color-border-strong)] border-t-2 border-t-[var(--color-primary)] rounded-[3px] max-w-md w-full p-6">
            <div className="flex items-center justify-between pb-3 border-b border-[var(--color-border)]">
              <h3
                id="expense-modal-title"
                className="font-display text-base font-bold text-[var(--color-text-primary)]"
              >
                {editingExpense ? 'Edit Operating Expense' : 'Add Operating Expense'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close expense modal"
                className="text-slate-400 hover:text-[var(--color-text-primary)] p-1 rounded-[2px] hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="mt-4 space-y-4">
              {formError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-[2px] text-xs text-[var(--color-danger)] font-medium">
                  {formError}
                </div>
              )}

              <div>
                <FieldLabel required>Expense Title / Description</FieldLabel>
                <Input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g., Monthly Electricity Bill or Tempo Freight"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <FieldLabel required>Category</FieldLabel>
                  <Select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as ExpenseCategory)}
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <FieldLabel required>Amount (₹)</FieldLabel>
                  <Input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    mono
                    value={formAmountRupees}
                    onChange={(e) => setFormAmountRupees(e.target.value)}
                    placeholder="0.00"
                  />
                </div>
              </div>

              <div>
                <FieldLabel required>Expense Date</FieldLabel>
                <Input
                  type="date"
                  required
                  mono
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                />
              </div>

              <div>
                <FieldLabel hint="Optional">Notes / Voucher Ref</FieldLabel>
                <Input
                  type="text"
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="e.g., Paid via UPI to landlord / Bill #402"
                />
              </div>

              <div className="pt-3 border-t border-[var(--color-border)] flex items-center justify-end gap-2.5">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setModalOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm">
                  {editingExpense ? 'Update Expense' : 'Save Expense'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Expense Confirmation */}
      {deleteTarget && (
        <ConfirmDialog
          isOpen={true}
          title={`Delete Expense "${deleteTarget.title}"?`}
          description={`This will permanently remove the ${formatINR(deleteTarget.amountPaise)} expense entry from ${formatDisplayDate(deleteTarget.expenseDate)} and recalculate net profit reports.`}
          confirmLabel="Delete Expense"
          variant="danger"
          onCancel={() => setDeleteTarget(null)}
          onConfirm={async () => {
            if (!(await removeExpense(deleteTarget)).success) return;
            setDeleteTarget(null);
          }}
        />
      )}
    </div>
  );
};
