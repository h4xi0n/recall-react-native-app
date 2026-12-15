import { useCallback, useEffect, useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { useDebounce } from '@core/hooks/useDebounce';
import {
  emptyState,
  errorState,
  loadingState,
  successState,
  toAppError,
  type AsyncState,
} from '@core/utils/asyncState';
import {
  getMonthlySpendByCurrency,
  listExpenses,
  type ExpenseCategory,
  type MonthlyCurrencySpend,
} from '@db/repositories/extractionRepository';
import type { ExpenseRow } from '@db/schema';

export type ExpenseCategoryFilter = 'all' | ExpenseCategory;

export interface CategorySpendItem {
  readonly category: string;
  readonly currency: string;
  readonly totalMinor: number;
  readonly percentage: number;
}

export interface ExpensesDashboardData {
  readonly expenses: readonly ExpenseRow[];
  readonly monthlyTotals: readonly MonthlyCurrencySpend[];
  readonly categoryBreakdown: readonly CategorySpendItem[];
  readonly year: number;
  readonly month: number;
}

function buildCategoryBreakdown(
  expenses: readonly ExpenseRow[],
): CategorySpendItem[] {
  if (expenses.length === 0) {
    return [];
  }

  const byCategory = new Map<string, { currency: string; totalMinor: number }>();
  let grandTotal = 0;

  for (const exp of expenses) {
    grandTotal += exp.amountMinor;
    const existing = byCategory.get(exp.category);
    if (existing) {
      existing.totalMinor += exp.amountMinor;
    } else {
      byCategory.set(exp.category, {
        currency: exp.currency,
        totalMinor: exp.amountMinor,
      });
    }
  }

  return Array.from(byCategory.entries())
    .map(([category, info]) => ({
      category,
      currency: info.currency,
      totalMinor: info.totalMinor,
      percentage:
        grandTotal > 0 ? Math.round((info.totalMinor / grandTotal) * 100) : 0,
    }))
    .sort((a, b) => b.totalMinor - a.totalMinor);
}

/** Loads extracted expenses, current-month totals by currency, and category spend breakdown with filters. */
export function useExpenses(): {
  readonly state: AsyncState<ExpensesDashboardData>;
  readonly searchQuery: string;
  readonly setSearchQuery: (query: string) => void;
  readonly categoryFilter: ExpenseCategoryFilter;
  readonly setCategoryFilter: (category: ExpenseCategoryFilter) => void;
  readonly refresh: () => Promise<void>;
} {
  const db = useSQLiteContext();
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] =
    useState<ExpenseCategoryFilter>('all');
  const [state, setState] = useState<AsyncState<ExpensesDashboardData>>(
    loadingState(),
  );

  const debouncedSearch = useDebounce(searchQuery.trim().toLowerCase(), 150);

  const load = useCallback(async () => {
    try {
      const now = new Date();
      const year = now.getFullYear();
      const month = now.getMonth() + 1;

      const allExpenses = listExpenses(db, { limit: 200 });
      const monthlyTotals = await getMonthlySpendByCurrency(db, year, month);

      if (
        allExpenses.length === 0 &&
        debouncedSearch.length === 0 &&
        categoryFilter === 'all'
      ) {
        setState(emptyState());
        return;
      }

      const filtered = allExpenses.filter((exp) => {
        if (categoryFilter !== 'all' && exp.category !== categoryFilter) {
          return false;
        }
        if (debouncedSearch.length > 0) {
          const matchesMerchant = exp.merchant
            .toLowerCase()
            .includes(debouncedSearch);
          const matchesCategory = exp.category
            .toLowerCase()
            .includes(debouncedSearch);
          return matchesMerchant || matchesCategory;
        }
        return true;
      });

      setState(
        successState({
          expenses: filtered,
          monthlyTotals,
          categoryBreakdown: buildCategoryBreakdown(filtered),
          year,
          month,
        }),
      );
    } catch (err) {
      setState(errorState(toAppError(err, 'EXPENSES_LOAD_ERROR')));
    }
  }, [categoryFilter, db, debouncedSearch]);

  useEffect(() => {
    void load();
  }, [load]);

  return {
    state,
    searchQuery,
    setSearchQuery,
    categoryFilter,
    setCategoryFilter,
    refresh: load,
  };
}
