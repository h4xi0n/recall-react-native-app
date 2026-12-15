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
  listMemories,
  searchMemoriesFts,
  type MemoryCategory,
} from '@db/repositories/memoryRepository';
import type { MemoryRow } from '@db/schema';

export type TimelineCategoryFilter = 'all' | MemoryCategory;
export type TimelineDateRange = 'all' | '7d' | '30d';

export interface UseMemoryTimelineOptions {
  readonly initialQuery?: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function filterByDateRange(
  rows: readonly MemoryRow[],
  dateRange: TimelineDateRange,
  nowMs: number = Date.now(),
): MemoryRow[] {
  if (dateRange === 'all') {
    return [...rows];
  }
  const days = dateRange === '7d' ? 7 : 30;
  const cutoff = nowMs - days * DAY_MS;
  return rows.filter((row) => row.createdAt >= cutoff);
}

/** Queries local memories via SQLite FTS5 or chronological list with category and date-range filters. */
export function useMemoryTimeline(options: UseMemoryTimelineOptions = {}): {
  readonly state: AsyncState<MemoryRow[]>;
  readonly searchQuery: string;
  readonly setSearchQuery: (query: string) => void;
  readonly categoryFilter: TimelineCategoryFilter;
  readonly setCategoryFilter: (category: TimelineCategoryFilter) => void;
  readonly dateRange: TimelineDateRange;
  readonly setDateRange: (range: TimelineDateRange) => void;
  readonly refresh: () => Promise<void>;
} {
  const db = useSQLiteContext();
  const [searchQuery, setSearchQuery] = useState(options.initialQuery ?? '');
  const [categoryFilter, setCategoryFilter] =
    useState<TimelineCategoryFilter>('all');
  const [dateRange, setDateRange] = useState<TimelineDateRange>('all');
  const [state, setState] = useState<AsyncState<MemoryRow[]>>(loadingState());

  const debouncedQuery = useDebounce(searchQuery.trim(), 200);

  const load = useCallback(async () => {
    try {
      const category = categoryFilter === 'all' ? undefined : categoryFilter;
      let rows: MemoryRow[];

      if (debouncedQuery.length > 0) {
        const ftsResults = await searchMemoriesFts(db, debouncedQuery, {
          category,
          limit: 50,
        });
        rows = ftsResults.map((item) => item.memory);
      } else {
        rows = listMemories(db, {
          category,
          limit: 50,
        });
      }

      const filtered = filterByDateRange(rows, dateRange);
      if (filtered.length === 0) {
        setState(emptyState());
      } else {
        setState(successState(filtered));
      }
    } catch (err) {
      setState(errorState(toAppError(err, 'TIMELINE_LOAD_ERROR')));
    }
  }, [categoryFilter, dateRange, db, debouncedQuery]);

  useEffect(() => {
    void load();
  }, [load]);

  return {
    state,
    searchQuery,
    setSearchQuery,
    categoryFilter,
    setCategoryFilter,
    dateRange,
    setDateRange,
    refresh: load,
  };
}
