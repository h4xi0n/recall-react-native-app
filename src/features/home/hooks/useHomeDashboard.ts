import { useCallback, useEffect, useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { formatMinorCurrency } from '@core/utils/currency';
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
  listReminders,
} from '@db/repositories/extractionRepository';
import { listMemories } from '@db/repositories/memoryRepository';
import type { MemoryRow, ReminderRow } from '@db/schema';
import { useAppSelector } from '@store/index';
import type { AiMode, ConnectionStatus } from '@store/slices/authSlice';

export interface TodaySummaryData {
  readonly memoryCount: number;
  readonly pendingReminderCount: number;
  readonly monthlySpendLabel: string;
  readonly highlightText: string;
}

export interface HomeDashboardData {
  readonly dailySummary: TodaySummaryData;
  readonly upcomingReminders: readonly ReminderRow[];
  readonly recentMemories: readonly MemoryRow[];
}

export interface HomeSyncSummary {
  readonly isOnline: boolean;
  readonly mode: AiMode;
  readonly connectionStatus: ConnectionStatus;
  readonly pendingCount: number;
}

/** Loads the Home dashboard summary (recent memories, pending reminders, monthly spend) and sync state. */
export function useHomeDashboard(): {
  readonly state: AsyncState<HomeDashboardData>;
  readonly syncSummary: HomeSyncSummary;
  readonly refresh: () => Promise<void>;
} {
  const db = useSQLiteContext();
  const auth = useAppSelector((s) => s.auth);
  const sync = useAppSelector((s) => s.sync);
  const [state, setState] = useState<AsyncState<HomeDashboardData>>(loadingState());

  const load = useCallback(async () => {
    try {
      const now = new Date();
      const [memories, pendingReminders, monthlySpend] = await Promise.all([
        Promise.resolve(listMemories(db, { limit: 6 })),
        Promise.resolve(listReminders(db, { status: 'pending', limit: 5 })),
        getMonthlySpendByCurrency(db, now.getFullYear(), now.getMonth() + 1),
      ]);

      if (memories.length === 0 && pendingReminders.length === 0 && monthlySpend.length === 0) {
        setState(emptyState());
        return;
      }

      const primarySpend = monthlySpend[0];
      const monthlySpendLabel = primarySpend
        ? formatMinorCurrency(primarySpend.totalMinor, primarySpend.currency)
        : formatMinorCurrency(0, 'USD');

      const highlightText =
        memories.length > 0
          ? `Latest: ${memories[0]!.title}`
          : `${pendingReminders.length} pending reminder${pendingReminders.length === 1 ? '' : 's'} today.`;

      setState(
        successState({
          dailySummary: {
            memoryCount: memories.length,
            pendingReminderCount: pendingReminders.length,
            monthlySpendLabel,
            highlightText,
          },
          upcomingReminders: pendingReminders,
          recentMemories: memories,
        }),
      );
    } catch (err) {
      setState(errorState(toAppError(err, 'HOME_LOAD_ERROR')));
    }
  }, [db]);

  useEffect(() => {
    void load();
  }, [load]);

  return {
    state,
    syncSummary: {
      isOnline: sync.isOnline,
      mode: auth.mode,
      connectionStatus: auth.connectionStatus,
      pendingCount: sync.pendingCount,
    },
    refresh: load,
  };
}
