import { useCallback, useEffect, useRef, useState } from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import {
  listEvents,
  listReminders,
} from '@db/repositories/extractionRepository';
import { listMemories } from '@db/repositories/memoryRepository';
import { getOutboxCounts } from '@db/repositories/outboxRepository';
import type { EventRow, MemoryRow, ReminderRow } from '@db/schema';
import {
  type AsyncState,
  emptyState,
  errorState,
  loadingState,
  successState,
  toAppError,
} from '@core/utils/asyncState';
import { useAppSelector } from '@store/index';
import type { AiMode, ConnectionStatus } from '@store/slices/authSlice';

export interface HomeSyncSummary {
  readonly mode: AiMode;
  readonly connectionStatus: ConnectionStatus;
  readonly isOnline: boolean;
  readonly isSyncing: boolean;
  readonly pendingCount: number;
  readonly deadLetterCount: number;
  readonly lastSyncAt: number | null;
  readonly lastSyncError: string | null;
}

export interface HomeDailySummary {
  readonly todayMemoryCount: number;
  readonly pendingReminderCount: number;
  readonly todayEventCount: number;
  readonly headline: string;
  readonly narrative: string;
}

export interface HomeDashboardData {
  readonly recentMemories: readonly MemoryRow[];
  readonly upcomingReminders: readonly ReminderRow[];
  readonly todayEvents: readonly EventRow[];
  readonly dailySummary: HomeDailySummary;
  readonly syncSummary: HomeSyncSummary;
}

export interface UseHomeDashboardResult {
  readonly state: AsyncState<HomeDashboardData>;
  readonly syncSummary: HomeSyncSummary;
  readonly refresh: () => Promise<void>;
}

function getStartAndEndOfDay(nowMs: number): { startOfDay: number; endOfDay: number } {
  const d = new Date(nowMs);
  const startOfDay = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const endOfDay = startOfDay + 24 * 60 * 60 * 1000;
  return { startOfDay, endOfDay };
}

function buildDailySummary(
  memories: readonly MemoryRow[],
  reminders: readonly ReminderRow[],
  events: readonly EventRow[],
  nowMs: number,
): HomeDailySummary {
  const { startOfDay, endOfDay } = getStartAndEndOfDay(nowMs);
  const todayMemoryCount = memories.filter(
    (m) => m.createdAt >= startOfDay && m.createdAt < endOfDay,
  ).length;
  const pendingReminderCount = reminders.length;
  const todayEventCount = events.length;

  const parts: string[] = [];
  if (todayMemoryCount > 0) {
    parts.push(`${todayMemoryCount} ${todayMemoryCount === 1 ? 'capture' : 'captures'} today`);
  }
  if (pendingReminderCount > 0) {
    parts.push(`${pendingReminderCount} pending ${pendingReminderCount === 1 ? 'reminder' : 'reminders'}`);
  }
  if (todayEventCount > 0) {
    parts.push(`${todayEventCount} upcoming ${todayEventCount === 1 ? 'event' : 'events'}`);
  }

  const headline =
    parts.length > 0 ? parts.join(' · ') : 'Your local memory workspace is ready';

  const latestTitle = memories[0]?.title;
  const narrative = latestTitle
    ? `Latest memory: "${latestTitle}". Everything is indexed locally for offline search.`
    : 'Capture notes, receipts, voice memos, or files — all indexed locally first.';

  return {
    todayMemoryCount,
    pendingReminderCount,
    todayEventCount,
    headline,
    narrative,
  };
}

export function useHomeDashboard(nowMsProvider: () => number = Date.now): UseHomeDashboardResult {
  const sqlite = useSQLiteContext();
  const auth = useAppSelector((s) => s.auth);
  const sync = useAppSelector((s) => s.sync);
  const nowMsProviderRef = useRef(nowMsProvider);
  nowMsProviderRef.current = nowMsProvider;
  const [state, setState] = useState<AsyncState<HomeDashboardData>>(loadingState());
  const [dbOutboxCounts, setDbOutboxCounts] = useState<{
    pending: number;
    deadLetter: number;
  }>({ pending: 0, deadLetter: 0 });

  const syncSummary: HomeSyncSummary = {
    mode: auth.mode,
    connectionStatus: auth.connectionStatus,
    isOnline: sync.isOnline,
    isSyncing: sync.isSyncing,
    pendingCount: Math.max(sync.pendingCount, dbOutboxCounts.pending),
    deadLetterCount: Math.max(sync.deadLetterCount, dbOutboxCounts.deadLetter),
    lastSyncAt: sync.lastSyncAt,
    lastSyncError: sync.lastSyncError ?? auth.lastError,
  };

  const loadDashboard = useCallback(async () => {
    setState((prev) => (prev.status === 'success' ? prev : loadingState()));
    try {
      const nowMs = nowMsProviderRef.current();
      const { startOfDay, endOfDay } = getStartAndEndOfDay(nowMs);

      const recentMemories = listMemories(sqlite, { limit: 6 });
      const upcomingReminders = listReminders(sqlite, { status: 'pending', limit: 4 });
      const todayEvents = listEvents(sqlite, {
        startAfter: startOfDay,
        startBefore: endOfDay,
        limit: 4,
      });
      const outbox = await getOutboxCounts(sqlite);
      setDbOutboxCounts({
        pending: outbox.actionableCount,
        deadLetter: outbox.deadLetter,
      });

      if (
        recentMemories.length === 0 &&
        upcomingReminders.length === 0 &&
        todayEvents.length === 0
      ) {
        setState(emptyState());
        return;
      }

      const dailySummary = buildDailySummary(
        recentMemories,
        upcomingReminders,
        todayEvents,
        nowMs,
      );

      setState(
        successState({
          recentMemories,
          upcomingReminders,
          todayEvents,
          dailySummary,
          syncSummary: {
            mode: auth.mode,
            connectionStatus: auth.connectionStatus,
            isOnline: sync.isOnline,
            isSyncing: sync.isSyncing,
            pendingCount: Math.max(sync.pendingCount, outbox.actionableCount),
            deadLetterCount: Math.max(sync.deadLetterCount, outbox.deadLetter),
            lastSyncAt: sync.lastSyncAt,
            lastSyncError: sync.lastSyncError ?? auth.lastError,
          },
        }),
      );
    } catch (err) {
      setState(errorState(toAppError(err, 'HOME_DASHBOARD_LOAD_ERROR')));
    }
  }, [
    sqlite,
    auth.mode,
    auth.connectionStatus,
    auth.lastError,
    sync.isOnline,
    sync.isSyncing,
    sync.pendingCount,
    sync.deadLetterCount,
    sync.lastSyncAt,
    sync.lastSyncError,
  ]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  return {
    state,
    syncSummary,
    refresh: loadDashboard,
  };
}
