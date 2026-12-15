import { useCallback, useEffect, useRef, useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import {
  listMemories,
  searchMemoriesFts,
  type MemoryCategory,
} from '@db/repositories/memoryRepository';
import type { MemoryRow } from '@db/schema';
import { useDebounce } from '@core/hooks/useDebounce';
import {
  type AsyncState,
  emptyState,
  errorState,
  loadingState,
  successState,
  toAppError,
} from '@core/utils/asyncState';

export type TimelineCategoryFilter =
  | 'all'
  | 'expenses'
  | 'reminders'
  | 'ideas'
  | 'events'
  | 'documents'
  | 'notes'
  | 'other';

export type TimelineDateRange = 'all' | 'today' | '7d' | '30d';

export interface UseMemoryTimelineOptions {
  readonly initialQuery?: string;
  readonly debounceMs?: number;
  readonly nowMsProvider?: () => number;
}

export interface UseMemoryTimelineResult {
  readonly state: AsyncState<readonly MemoryRow[]>;
  readonly searchQuery: string;
  readonly setSearchQuery: (query: string) => void;
  readonly categoryFilter: TimelineCategoryFilter;
  readonly setCategoryFilter: (category: TimelineCategoryFilter) => void;
  readonly dateRange: TimelineDateRange;
  readonly setDateRange: (range: TimelineDateRange) => void;
  readonly refresh: () => Promise<void>;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function mapFilterToSqlCategory(
  filter: TimelineCategoryFilter,
): MemoryCategory | undefined {
  switch (filter) {
    case 'expenses':
      return 'expense';
    case 'reminders':
      return 'reminder';
    case 'events':
      return 'event';
    case 'documents':
      return 'document';
    case 'notes':
      return 'note';
    case 'ideas':
    case 'other':
    case 'all':
      return undefined;
  }
}

function parseTagsSafe(tagsJson: string): string[] {
  try {
    const parsed: unknown = JSON.parse(tagsJson);
    if (Array.isArray(parsed)) {
      return parsed.filter((t): t is string => typeof t === 'string');
    }
    return [];
  } catch {
    return [];
  }
}

function matchesCategoryFilter(
  memory: MemoryRow,
  filter: TimelineCategoryFilter,
): boolean {
  if (filter === 'all') return true;
  if (filter === 'ideas') {
    const tags = parseTagsSafe(memory.tagsJson).map((t) => t.toLowerCase());
    return tags.includes('idea') || tags.includes('ideas') || memory.category === 'idea';
  }
  if (filter === 'other') {
    return (
      memory.category === 'voice' ||
      !['expense', 'reminder', 'event', 'document', 'note'].includes(memory.category)
    );
  }
  const sqlCat = mapFilterToSqlCategory(filter);
  return sqlCat ? memory.category === sqlCat : true;
}

function getDateRangeStart(range: TimelineDateRange, nowMs: number): number | null {
  if (range === 'all') return null;
  if (range === 'today') {
    const d = new Date(nowMs);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }
  if (range === '7d') {
    return nowMs - 7 * DAY_MS;
  }
  return nowMs - 30 * DAY_MS;
}

export function useMemoryTimeline(
  options?: UseMemoryTimelineOptions,
): UseMemoryTimelineResult {
  const sqlite = useSQLiteContext();
  const debounceMs = options?.debounceMs ?? 200;
  const nowMsProviderRef = useRef(options?.nowMsProvider ?? Date.now);
  nowMsProviderRef.current = options?.nowMsProvider ?? Date.now;
  const requestIdRef = useRef(0);

  const [searchQuery, setSearchQuery] = useState(options?.initialQuery ?? '');
  const [categoryFilter, setCategoryFilter] = useState<TimelineCategoryFilter>('all');
  const [dateRange, setDateRange] = useState<TimelineDateRange>('all');
  const [state, setState] = useState<AsyncState<readonly MemoryRow[]>>(loadingState());

  const debouncedQuery = useDebounce(searchQuery, debounceMs);

  useEffect(() => {
    if (options?.initialQuery !== undefined) {
      setSearchQuery(options.initialQuery);
    }
  }, [options?.initialQuery]);

  const loadTimeline = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setState((prev) => (prev.status === 'success' ? prev : loadingState()));
    try {
      const sqlCategory = mapFilterToSqlCategory(categoryFilter);
      const trimmed = debouncedQuery.trim();

      let rows: MemoryRow[];
      if (trimmed.length > 0) {
        const searchResults = await searchMemoriesFts(sqlite, trimmed, {
          category: sqlCategory,
          limit: 50,
        });
        rows = searchResults.map((r) => r.memory);
      } else {
        rows = listMemories(sqlite, {
          category: sqlCategory,
          limit: 100,
        });
      }

      if (requestId !== requestIdRef.current) {
        return;
      }

      const startAt = getDateRangeStart(dateRange, nowMsProviderRef.current());
      const filtered = rows.filter((memory) => {
        if (!matchesCategoryFilter(memory, categoryFilter)) {
          return false;
        }
        if (startAt !== null && memory.createdAt < startAt) {
          return false;
        }
        return true;
      });

      if (filtered.length === 0) {
        setState(emptyState());
        return;
      }

      setState(successState(filtered));
    } catch (err) {
      if (requestId !== requestIdRef.current) {
        return;
      }
      setState(errorState(toAppError(err, 'TIMELINE_LOAD_ERROR')));
    }
  }, [sqlite, debouncedQuery, categoryFilter, dateRange]);

  useEffect(() => {
    void loadTimeline();
  }, [loadTimeline]);

  return {
    state,
    searchQuery,
    setSearchQuery,
    categoryFilter,
    setCategoryFilter,
    dateRange,
    setDateRange,
    refresh: loadTimeline,
  };
}
