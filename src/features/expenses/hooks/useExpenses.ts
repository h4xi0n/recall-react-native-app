import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import {
  deleteExpense,
  getMonthlySpendByCurrency,
  listExpenses,
  verifyExpense,
  type ExpenseCategory,
  type MonthlyCurrencySpend,
  type VerifyExpenseUpdates,
} from '@db/repositories/extractionRepository';
import type { ExpenseRow } from '@db/schema';
import {
  type AsyncState,
  emptyState,
  errorState,
  loadingState,
  successState,
  toAppError,
} from '@core/utils/asyncState';

export type ExpenseCategoryFilter = 'all' | ExpenseCategory;

export interface CategorySpendItem {
  readonly category: ExpenseCategory;
  readonly currency: string;
  readonly totalMinor: number;
  readonly count: number;
  readonly percentage: number;
}

export interface ExpensesData {
  readonly expenses: readonly ExpenseRow[];
  readonly monthlyTotals: readonly MonthlyCurrencySpend[];
  readonly categoryBreakdown: readonly CategorySpendItem[];
  readonly activeCurrency: string;
  readonly totalExpenseCount: number;
  readonly year: number;
  readonly month: number;
}

export interface UseExpensesOptions {
  readonly initialYear?: number;
  readonly initialMonth?: number;
}

export interface UseExpensesResult {
  readonly state: AsyncState<ExpensesData>;
  readonly searchQuery: string;
  readonly setSearchQuery: (query: string) => void;
  readonly categoryFilter: ExpenseCategoryFilter;
  readonly setCategoryFilter: (category: ExpenseCategoryFilter) => void;
  readonly selectedYear: number;
  readonly selectedMonth: number;
  readonly setMonthYear: (year: number, month: number) => void;
  readonly refresh: () => Promise<void>;
  readonly verifyItem: (id: string, updates?: VerifyExpenseUpdates) => Promise<ExpenseRow | null>;
  readonly deleteItem: (id: string) => Promise<boolean>;
}

export function filterExpenses(
  rows: readonly ExpenseRow[],
  searchQuery: string,
  categoryFilter: ExpenseCategoryFilter,
): ExpenseRow[] {
  const trimmed = searchQuery.trim().toLowerCase();
  return rows.filter((row) => {
    if (categoryFilter !== 'all' && row.category !== categoryFilter) {
      return false;
    }
    if (trimmed.length === 0) {
      return true;
    }
    return (
      row.merchant.toLowerCase().includes(trimmed) ||
      row.category.toLowerCase().includes(trimmed) ||
      row.currency.toLowerCase().includes(trimmed)
    );
  });
}

export function computeCategoryBreakdown(
  rows: readonly ExpenseRow[],
  currency: string,
): CategorySpendItem[] {
  const upperCurrency = currency.toUpperCase();
  const matching = rows.filter((r) => r.currency.toUpperCase() === upperCurrency);
  if (matching.length === 0) {
    return [];
  }

  const byCategory = new Map<ExpenseCategory, { totalMinor: number; count: number }>();
  let grandTotalMinor = 0;

  for (const row of matching) {
    const cat = (row.category as ExpenseCategory) ?? 'uncategorized';
    const current = byCategory.get(cat) ?? { totalMinor: 0, count: 0 };
    byCategory.set(cat, {
      totalMinor: current.totalMinor + row.amountMinor,
      count: current.count + 1,
    });
    grandTotalMinor += row.amountMinor;
  }

  const items: CategorySpendItem[] = [];
  for (const [category, stats] of byCategory.entries()) {
    const percentage =
      grandTotalMinor > 0 ? Math.round((stats.totalMinor / grandTotalMinor) * 100) : 0;
    items.push({
      category,
      currency: upperCurrency,
      totalMinor: stats.totalMinor,
      count: stats.count,
      percentage,
    });
  }

  return items.sort((a, b) => b.totalMinor - a.totalMinor);
}

export function useExpenses(options?: UseExpensesOptions): UseExpensesResult {
  const sqlite = useSQLiteContext();
  const now = useMemo(() => new Date(), []);
  const [selectedYear, setSelectedYear] = useState(
    options?.initialYear ?? now.getUTCFullYear(),
  );
  const [selectedMonth, setSelectedMonth] = useState(
    options?.initialMonth ?? now.getUTCMonth() + 1,
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategoryFilter>('all');
  const [state, setState] = useState<AsyncState<ExpensesData>>(loadingState());
  const requestIdRef = useRef(0);

  const loadExpenses = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setState((prev) => (prev.status === 'success' ? prev : loadingState()));
    try {
      const startAt = Date.UTC(selectedYear, selectedMonth - 1, 1);
      const endAt = Date.UTC(selectedYear, selectedMonth, 1);

      const [monthRows, monthlyTotals] = await Promise.all([
        Promise.resolve(
          listExpenses(sqlite, {
            startAt,
            endAt,
            limit: 200,
          }),
        ),
        getMonthlySpendByCurrency(sqlite, selectedYear, selectedMonth),
      ]);

      if (requestId !== requestIdRef.current) return;

      const filtered = filterExpenses(monthRows, searchQuery, categoryFilter);

      if (monthRows.length === 0) {
        setState(emptyState());
        return;
      }

      const activeCurrency = monthlyTotals[0]?.currency ?? monthRows[0]?.currency ?? 'USD';
      const categoryBreakdown = computeCategoryBreakdown(monthRows, activeCurrency);

      setState(
        successState({
          expenses: filtered,
          monthlyTotals,
          categoryBreakdown,
          activeCurrency,
          totalExpenseCount: monthRows.length,
          year: selectedYear,
          month: selectedMonth,
        }),
      );
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setState(errorState(toAppError(err, 'EXPENSES_LOAD_ERROR')));
    }
  }, [categoryFilter, searchQuery, selectedMonth, selectedYear, sqlite]);

  useEffect(() => {
    void loadExpenses();
  }, [loadExpenses]);

  const setMonthYear = useCallback((year: number, month: number) => {
    setSelectedYear(year);
    setSelectedMonth(month);
  }, []);

  const verifyItem = useCallback(
    async (id: string, updates?: VerifyExpenseUpdates): Promise<ExpenseRow | null> => {
      const updated = verifyExpense(sqlite, id, updates);
      await loadExpenses();
      return updated;
    },
    [loadExpenses, sqlite],
  );

  const deleteItem = useCallback(
    async (id: string): Promise<boolean> => {
      const deleted = deleteExpense(sqlite, id);
      if (deleted) {
        await loadExpenses();
      }
      return deleted;
    },
    [loadExpenses, sqlite],
  );

  return {
    state,
    searchQuery,
    setSearchQuery,
    categoryFilter,
    setCategoryFilter,
    selectedYear,
    selectedMonth,
    setMonthYear,
    refresh: loadExpenses,
    verifyItem,
    deleteItem,
  };
}
