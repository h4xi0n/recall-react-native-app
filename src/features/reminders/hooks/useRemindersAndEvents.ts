import { useCallback, useEffect, useState } from 'react';
import * as Notifications from 'expo-notifications';
import { useSQLiteContext } from 'expo-sqlite';
import {
  emptyState,
  errorState,
  loadingState,
  successState,
  toAppError,
  type AsyncState,
} from '@core/utils/asyncState';
import {
  createReminder,
  listEvents,
  listReminders,
  updateReminder,
  updateReminderStatus,
  type ReminderStatus,
} from '@db/repositories/extractionRepository';
import { listMemories } from '@db/repositories/memoryRepository';
import type { EventRow, ReminderRow } from '@db/schema';

export type ReminderStatusFilter = ReminderStatus | 'all';

export interface TaskSuggestion {
  readonly id: string;
  readonly memoryId: string;
  readonly title: string;
  readonly sourceLabel: string;
}

export interface RemindersDashboardData {
  readonly reminders: readonly ReminderRow[];
  readonly upcomingEvents: readonly EventRow[];
  readonly suggestions: readonly TaskSuggestion[];
}

export interface NotificationScheduleOutcome {
  readonly status: 'scheduled' | 'denied';
  readonly notificationId?: string;
}

/** Requests notification permission if needed and schedules a one-shot local notification for a reminder. */
export async function scheduleLocalReminderNotification(
  reminderId: string,
  title: string,
  dueAtMs: number,
): Promise<NotificationScheduleOutcome> {
  const existing = await Notifications.getPermissionsAsync();
  let finalStatus = existing.status;

  if (finalStatus !== 'granted') {
    const requested = await Notifications.requestPermissionsAsync();
    finalStatus = requested.status;
  }

  if (finalStatus !== 'granted') {
    return { status: 'denied' };
  }

  const notificationId = await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Recall AI Reminder',
      body: title,
      data: { reminderId },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(dueAtMs),
    },
  });

  return { status: 'scheduled', notificationId };
}

/** Cancels a previously scheduled local reminder notification by its Expo notification ID. */
export async function cancelLocalReminderNotification(
  notificationId: string,
): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(notificationId);
}

/** Loads reminders, upcoming calendar events, and reminder suggestions extracted from memories. */
export function useRemindersAndEvents(): {
  readonly state: AsyncState<RemindersDashboardData>;
  readonly statusFilter: ReminderStatusFilter;
  readonly setStatusFilter: (status: ReminderStatusFilter) => void;
  readonly refresh: () => Promise<void>;
  readonly toggleComplete: (reminder: ReminderRow) => Promise<void>;
  readonly acceptSuggestion: (suggestion: TaskSuggestion) => Promise<void>;
} {
  const db = useSQLiteContext();
  const [statusFilter, setStatusFilter] =
    useState<ReminderStatusFilter>('pending');
  const [state, setState] = useState<AsyncState<RemindersDashboardData>>(
    loadingState(),
  );

  const load = useCallback(async () => {
    try {
      const reminders = listReminders(db, {
        status: statusFilter === 'all' ? undefined : statusFilter,
        limit: 100,
      });
      const upcomingEvents = listEvents(db, { limit: 20 });

      const existingMemoryIds = new Set(reminders.map((r) => r.memoryId));
      const candidateMemories = listMemories(db, {
        category: 'reminder',
        limit: 10,
      });
      const suggestions: TaskSuggestion[] = candidateMemories
        .filter((m) => !existingMemoryIds.has(m.id))
        .slice(0, 3)
        .map((m) => ({
          id: `suggestion-${m.id}`,
          memoryId: m.id,
          title: m.title,
          sourceLabel: m.sourceLabel ?? 'Captured Note',
        }));

      if (
        reminders.length === 0 &&
        upcomingEvents.length === 0 &&
        suggestions.length === 0 &&
        statusFilter === 'pending'
      ) {
        setState(emptyState());
        return;
      }

      setState(
        successState({
          reminders,
          upcomingEvents,
          suggestions,
        }),
      );
    } catch (err) {
      setState(errorState(toAppError(err, 'REMINDERS_LOAD_ERROR')));
    }
  }, [db, statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleComplete = useCallback(
    async (reminder: ReminderRow) => {
      const nextStatus: ReminderStatus =
        reminder.status === 'completed' ? 'pending' : 'completed';

      if (nextStatus === 'completed' && reminder.localNotificationId) {
        await cancelLocalReminderNotification(reminder.localNotificationId);
        updateReminder(db, reminder.id, { localNotificationId: null });
      }

      updateReminderStatus(db, reminder.id, nextStatus);
      await load();
    },
    [db, load],
  );

  const acceptSuggestion = useCallback(
    async (suggestion: TaskSuggestion) => {
      createReminder(db, {
        memoryId: suggestion.memoryId,
        title: suggestion.title,
        priority: 'normal',
        status: 'pending',
      });
      await load();
    },
    [db, load],
  );

  return {
    state,
    statusFilter,
    setStatusFilter,
    refresh: load,
    toggleComplete,
    acceptSuggestion,
  };
}
