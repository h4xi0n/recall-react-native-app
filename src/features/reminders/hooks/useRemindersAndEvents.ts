import { useCallback, useEffect, useRef, useState } from 'react';
import * as Notifications from 'expo-notifications';
import { useSQLiteContext } from 'expo-sqlite';
import {
  createReminder,
  deleteReminder,
  listEvents,
  listReminders,
  updateReminder,
  updateReminderStatus,
  type ReminderPriority,
  type ReminderStatus,
} from '@db/repositories/extractionRepository';
import { listMemories } from '@db/repositories/memoryRepository';
import type { EventRow, MemoryRow, ReminderRow } from '@db/schema';
import {
  type AsyncState,
  emptyState,
  errorState,
  loadingState,
  successState,
  toAppError,
} from '@core/utils/asyncState';

export type ReminderStatusFilter = 'all' | ReminderStatus;

export interface TaskSuggestion {
  readonly id: string;
  readonly memoryId: string;
  readonly title: string;
  readonly sourceLabel: string;
}

export interface RemindersAndEventsData {
  readonly reminders: readonly ReminderRow[];
  readonly allReminderCount: number;
  readonly upcomingEvents: readonly EventRow[];
  readonly suggestions: readonly TaskSuggestion[];
}

export interface NotificationScheduleOutcome {
  readonly status: 'scheduled' | 'denied' | 'invalid_date';
  readonly notificationId: string | null;
}

export interface UseRemindersAndEventsResult {
  readonly state: AsyncState<RemindersAndEventsData>;
  readonly statusFilter: ReminderStatusFilter;
  readonly setStatusFilter: (filter: ReminderStatusFilter) => void;
  readonly notificationFeedback: string | null;
  readonly clearNotificationFeedback: () => void;
  readonly refresh: () => Promise<void>;
  readonly toggleComplete: (reminder: ReminderRow) => Promise<ReminderRow | null>;
  readonly snoozeReminder: (
    reminder: ReminderRow,
    snoozeDurationMs?: number,
  ) => Promise<ReminderRow | null>;
  readonly scheduleReminderNotification: (
    reminderId: string,
    title: string,
    dueAt: number,
    existingNotificationId?: string | null,
  ) => Promise<NotificationScheduleOutcome>;
  readonly cancelReminderNotification: (
    reminderId: string,
    notificationId: string,
  ) => Promise<void>;
  readonly acceptSuggestion: (suggestion: TaskSuggestion) => Promise<ReminderRow>;
  readonly removeReminder: (reminder: ReminderRow) => Promise<boolean>;
}

const ACTION_CUE_REGEX =
  /\b(remind me|todo|follow up|submit|pay|renew|call|email|schedule|review|book)\b/i;

export function deriveTaskSuggestions(
  memories: readonly MemoryRow[],
  existingReminders: readonly ReminderRow[],
): TaskSuggestion[] {
  const linkedMemoryIds = new Set(existingReminders.map((r) => r.memoryId));
  const suggestions: TaskSuggestion[] = [];

  for (const memory of memories) {
    if (linkedMemoryIds.has(memory.id)) {
      continue;
    }
    const text = `${memory.title} ${memory.summary}`;
    if (memory.category === 'reminder' || ACTION_CUE_REGEX.test(text)) {
      suggestions.push({
        id: `suggest-${memory.id}`,
        memoryId: memory.id,
        title: memory.title,
        sourceLabel: memory.sourceLabel ?? 'Captured Memory',
      });
    }
    if (suggestions.length >= 3) {
      break;
    }
  }

  return suggestions;
}

export async function scheduleLocalReminderNotification(
  reminderId: string,
  title: string,
  dueAt: number,
  nowMs: number = Date.now(),
): Promise<NotificationScheduleOutcome> {
  if (!Number.isFinite(dueAt) || dueAt <= nowMs) {
    return { status: 'invalid_date', notificationId: null };
  }

  const currentPerms = await Notifications.getPermissionsAsync();
  let status = currentPerms.status;

  if (status !== 'granted') {
    const requested = await Notifications.requestPermissionsAsync();
    status = requested.status;
  }

  if (status !== 'granted') {
    return { status: 'denied', notificationId: null };
  }

  const notificationId = await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Recall AI Reminder',
      body: title,
      data: { reminderId },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DATE,
      date: new Date(dueAt),
    },
  });

  return { status: 'scheduled', notificationId };
}

export async function cancelLocalReminderNotification(
  notificationId: string | null | undefined,
): Promise<void> {
  if (!notificationId) {
    return;
  }
  await Notifications.cancelScheduledNotificationAsync(notificationId);
}

export function useRemindersAndEvents(): UseRemindersAndEventsResult {
  const sqlite = useSQLiteContext();
  const [statusFilter, setStatusFilter] = useState<ReminderStatusFilter>('pending');
  const [state, setState] = useState<AsyncState<RemindersAndEventsData>>(loadingState());
  const [notificationFeedback, setNotificationFeedback] = useState<string | null>(null);
  const requestIdRef = useRef(0);

  const clearNotificationFeedback = useCallback(() => {
    setNotificationFeedback(null);
  }, []);

  const loadData = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setState((prev) => (prev.status === 'success' ? prev : loadingState()));
    try {
      const allReminders = listReminders(sqlite, { limit: 200 });
      const upcomingEvents = listEvents(sqlite, {
        startAfter: Date.now() - 24 * 60 * 60 * 1000,
        limit: 50,
      });
      const recentMemories = listMemories(sqlite, { limit: 20 });

      if (requestId !== requestIdRef.current) return;

      const filteredReminders =
        statusFilter === 'all'
          ? allReminders
          : allReminders.filter((r) => r.status === statusFilter);
      const suggestions = deriveTaskSuggestions(recentMemories, allReminders);

      if (
        allReminders.length === 0 &&
        upcomingEvents.length === 0 &&
        suggestions.length === 0
      ) {
        setState(emptyState());
        return;
      }

      setState(
        successState({
          reminders: filteredReminders,
          allReminderCount: allReminders.length,
          upcomingEvents,
          suggestions,
        }),
      );
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setState(errorState(toAppError(err, 'REMINDERS_LOAD_ERROR')));
    }
  }, [sqlite, statusFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const toggleComplete = useCallback(
    async (reminder: ReminderRow): Promise<ReminderRow | null> => {
      const nextStatus: ReminderStatus =
        reminder.status === 'completed' ? 'pending' : 'completed';

      if (nextStatus === 'completed' && reminder.localNotificationId) {
        await cancelLocalReminderNotification(reminder.localNotificationId);
      }

      const updated = updateReminderStatus(sqlite, reminder.id, nextStatus, {
        localNotificationId:
          nextStatus === 'completed' ? null : reminder.localNotificationId,
      });
      await loadData();
      return updated;
    },
    [loadData, sqlite],
  );

  const snoozeReminder = useCallback(
    async (
      reminder: ReminderRow,
      snoozeDurationMs: number = 60 * 60 * 1000,
    ): Promise<ReminderRow | null> => {
      const baseMs = Math.max(Date.now(), reminder.dueAt ?? Date.now());
      const nextDueAt = baseMs + snoozeDurationMs;
      if (reminder.localNotificationId) {
        await cancelLocalReminderNotification(reminder.localNotificationId);
      }
      const updated = updateReminderStatus(sqlite, reminder.id, 'snoozed', {
        dueAt: nextDueAt,
        localNotificationId: null,
      });
      await loadData();
      return updated;
    },
    [loadData, sqlite],
  );

  const scheduleReminderNotification = useCallback(
    async (
      reminderId: string,
      title: string,
      dueAt: number,
      existingNotificationId?: string | null,
    ): Promise<NotificationScheduleOutcome> => {
      if (existingNotificationId) {
        await cancelLocalReminderNotification(existingNotificationId);
      }

      const outcome = await scheduleLocalReminderNotification(reminderId, title, dueAt);
      if (outcome.status === 'scheduled' && outcome.notificationId) {
        updateReminder(sqlite, reminderId, {
          dueAt,
          localNotificationId: outcome.notificationId,
        });
        setNotificationFeedback('Notification scheduled.');
        await loadData();
      } else if (outcome.status === 'denied') {
        setNotificationFeedback(
          'Notification permission denied. Enable notifications in system settings to get alerts.',
        );
      } else {
        setNotificationFeedback('Choose a future due date to schedule a notification.');
      }
      return outcome;
    },
    [loadData, sqlite],
  );

  const cancelReminderNotification = useCallback(
    async (reminderId: string, notificationId: string): Promise<void> => {
      await cancelLocalReminderNotification(notificationId);
      updateReminder(sqlite, reminderId, { localNotificationId: null });
      setNotificationFeedback('Scheduled notification cancelled.');
      await loadData();
    },
    [loadData, sqlite],
  );

  const acceptSuggestion = useCallback(
    async (suggestion: TaskSuggestion): Promise<ReminderRow> => {
      const created = createReminder(sqlite, {
        memoryId: suggestion.memoryId,
        title: suggestion.title,
        priority: 'normal' satisfies ReminderPriority,
        status: 'pending',
      });
      await loadData();
      return created;
    },
    [loadData, sqlite],
  );

  const removeReminder = useCallback(
    async (reminder: ReminderRow): Promise<boolean> => {
      if (reminder.localNotificationId) {
        await cancelLocalReminderNotification(reminder.localNotificationId);
      }
      const deleted = deleteReminder(sqlite, reminder.id);
      if (deleted) {
        await loadData();
      }
      return deleted;
    },
    [loadData, sqlite],
  );

  return {
    state,
    statusFilter,
    setStatusFilter,
    notificationFeedback,
    clearNotificationFeedback,
    refresh: loadData,
    toggleComplete,
    snoozeReminder,
    scheduleReminderNotification,
    cancelReminderNotification,
    acceptSuggestion,
    removeReminder,
  };
}
