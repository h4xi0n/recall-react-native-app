import * as Notifications from 'expo-notifications';
import type { SQLiteDatabase } from 'expo-sqlite';
import { formatMinorCurrency, parseMajorToMinor } from '@core/utils/currency';
import { createTestDb, seedMemoryFixture } from '@db/__tests__/testDbHarness';
import {
  createExpense,
  createReminder,
  getReminderById,
  updateReminder,
  updateReminderStatus,
  verifyExpense,
} from '@db/repositories/extractionRepository';
import type { ExpenseRow, MemoryRow, ReminderRow } from '@db/schema';
import {
  computeCategoryBreakdown,
  filterExpenses,
} from '@features/expenses/hooks/useExpenses';
import {
  cancelLocalReminderNotification,
  deriveTaskSuggestions,
  scheduleLocalReminderNotification,
} from '@features/reminders/hooks/useRemindersAndEvents';

describe('M6 Expenses & Reminders formatting/state (Test #14)', () => {
  let db: SQLiteDatabase;

  beforeEach(() => {
    db = createTestDb();
    jest.clearAllMocks();
  });

  afterEach(async () => {
    await db.closeAsync();
  });

  describe('Minor-unit currency formatting & aggregation', () => {
    it('formats integer minor units accurately for USD, INR, EUR, and JPY', () => {
      expect(formatMinorCurrency(1254, 'USD')).toBe('$12.54');
      expect(formatMinorCurrency(49900, 'INR')).toBe('₹499.00');
      expect(formatMinorCurrency(0, 'USD')).toBe('$0.00');
      expect(formatMinorCurrency(1500, 'JPY')).toBe('¥1,500');
      expect(formatMinorCurrency(-500, 'EUR')).toBe('-€5.00');
    });

    it('parses major-unit user input into exact integer minor units', () => {
      expect(parseMajorToMinor('12.54', 'USD')).toBe(1254);
      expect(parseMajorToMinor('499.00', 'INR')).toBe(49900);
      expect(parseMajorToMinor('1500', 'JPY')).toBe(1500);
      expect(parseMajorToMinor('', 'USD')).toBeNull();
    });

    it('computes category breakdown and filters expenses in minor units', async () => {
      const memory = await seedMemoryFixture(db, { category: 'expense' });
      const e1 = createExpense(db, {
        memoryId: memory.id,
        merchant: 'Blue Bottle Coffee',
        amountMinor: 1254,
        currency: 'USD',
        category: 'food',
        transactionAt: Date.UTC(2026, 2, 10),
      });
      const e2 = createExpense(db, {
        memoryId: memory.id,
        merchant: 'Uber Trip',
        amountMinor: 3746,
        currency: 'USD',
        category: 'travel',
        transactionAt: Date.UTC(2026, 2, 11),
      });
      const e3 = createExpense(db, {
        memoryId: memory.id,
        merchant: 'Chai Point',
        amountMinor: 49900,
        currency: 'INR',
        category: 'food',
        transactionAt: Date.UTC(2026, 2, 12),
      });

      const rows: ExpenseRow[] = [e1, e2, e3];
      const usdBreakdown = computeCategoryBreakdown(rows, 'USD');
      expect(usdBreakdown).toEqual([
        {
          category: 'travel',
          currency: 'USD',
          totalMinor: 3746,
          count: 1,
          percentage: 75,
        },
        {
          category: 'food',
          currency: 'USD',
          totalMinor: 1254,
          count: 1,
          percentage: 25,
        },
      ]);

      expect(filterExpenses(rows, 'bottle', 'all')).toEqual([e1]);
      expect(filterExpenses(rows, '', 'food')).toEqual([e1, e3]);
      expect(filterExpenses(rows, 'chai', 'food')).toEqual([e3]);

      const verified = verifyExpense(db, e1.id, {
        merchant: 'Blue Bottle Roasters',
        amountMinor: 1300,
      });
      expect(verified?.isVerified).toBe(1);
      expect(verified?.amountMinor).toBe(1300);
      expect(verified?.merchant).toBe('Blue Bottle Roasters');
    });
  });

  describe('Reminder lifecycle & local notification state', () => {
    it('transitions reminder pending -> completed -> pending and snoozed', async () => {
      const memory = await seedMemoryFixture(db, { category: 'reminder' });
      const created = createReminder(db, {
        memoryId: memory.id,
        title: 'Submit Q4 AWS invoice',
        dueAt: Date.UTC(2026, 11, 20, 17, 0),
        priority: 'high',
        status: 'pending',
        localNotificationId: 'notif-existing-1',
        nowMs: 1_700_000_000_000,
      });

      const completed = updateReminderStatus(db, created.id, 'completed', {
        localNotificationId: null,
        nowMs: 1_700_000_100_000,
      });
      expect(completed?.status).toBe('completed');
      expect(completed?.completedAt).toBe(1_700_000_100_000);
      expect(completed?.localNotificationId).toBeNull();

      const snoozedDue = Date.UTC(2026, 11, 21, 9, 0);
      const snoozed = updateReminderStatus(db, created.id, 'snoozed', {
        dueAt: snoozedDue,
        nowMs: 1_700_000_200_000,
      });
      expect(snoozed?.status).toBe('snoozed');
      expect(snoozed?.completedAt).toBeNull();
      expect(snoozed?.dueAt).toBe(snoozedDue);

      const edited = updateReminder(db, created.id, {
        title: 'Submit Q4 AWS & GCP invoices',
        notes: 'Attach PDF receipt',
        priority: 'normal',
      });
      expect(edited?.title).toBe('Submit Q4 AWS & GCP invoices');
      expect(edited?.notes).toBe('Attach PDF receipt');
      expect(edited?.priority).toBe('normal');
    });

    it('schedules and cancels expo-notifications and updates local_notification_id', async () => {
      const memory = await seedMemoryFixture(db, { category: 'reminder' });
      const reminder = createReminder(db, {
        memoryId: memory.id,
        title: 'Renew domain',
        status: 'pending',
      });

      const nowMs = Date.UTC(2026, 11, 15, 10, 0);
      const futureDueAt = nowMs + 2 * 60 * 60 * 1000;

      const scheduled = await scheduleLocalReminderNotification(
        reminder.id,
        reminder.title,
        futureDueAt,
        nowMs,
      );
      expect(scheduled).toEqual({
        status: 'scheduled',
        notificationId: 'notif-mock-1',
      });
      expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          content: expect.objectContaining({
            body: 'Renew domain',
            data: { reminderId: reminder.id },
          }),
          trigger: expect.objectContaining({
            type: Notifications.SchedulableTriggerInputTypes.DATE,
          }),
        }),
      );

      updateReminder(db, reminder.id, {
        dueAt: futureDueAt,
        localNotificationId: scheduled.notificationId,
      });
      expect(getReminderById(db, reminder.id)?.localNotificationId).toBe('notif-mock-1');

      await cancelLocalReminderNotification('notif-mock-1');
      expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith(
        'notif-mock-1',
      );
      updateReminder(db, reminder.id, { localNotificationId: null });
      expect(getReminderById(db, reminder.id)?.localNotificationId).toBeNull();
    });

    it('handles denied notification permissions gracefully without throwing', async () => {
      (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValueOnce({
        status: 'denied',
      });
      (Notifications.requestPermissionsAsync as jest.Mock).mockResolvedValueOnce({
        status: 'denied',
      });

      const nowMs = Date.UTC(2026, 11, 15, 10, 0);
      const outcome = await scheduleLocalReminderNotification(
        'rem-1',
        'Call accountant',
        nowMs + 3_600_000,
        nowMs,
      );

      expect(outcome).toEqual({ status: 'denied', notificationId: null });
      expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
    });

    it('derives AI task suggestions from unlinked memories with action cues', () => {
      const memories: MemoryRow[] = [
        {
          id: 'm1',
          captureId: null,
          title: 'Follow up with Acme legal',
          summary: 'Need to send signed NDA by Friday',
          body: 'Need to send signed NDA by Friday',
          category: 'note',
          tagsJson: '[]',
          sourceLabel: 'Voice Memo',
          isPinned: 0,
          isArchived: 0,
          aurxDocumentId: null,
          createdAt: 1000,
          updatedAt: 1000,
        },
        {
          id: 'm2',
          captureId: null,
          title: 'Already linked reminder',
          summary: 'Pay rent',
          body: 'Pay rent',
          category: 'reminder',
          tagsJson: '[]',
          sourceLabel: 'Quick Note',
          isPinned: 0,
          isArchived: 0,
          aurxDocumentId: null,
          createdAt: 900,
          updatedAt: 900,
        },
      ];
      const existingReminders: ReminderRow[] = [
        {
          id: 'r1',
          memoryId: 'm2',
          captureId: null,
          title: 'Pay rent',
          notes: null,
          dueAt: null,
          recurrenceRule: null,
          priority: 'normal',
          status: 'pending',
          localNotificationId: null,
          completedAt: null,
          createdAt: 900,
          updatedAt: 900,
        },
      ];

      const suggestions = deriveTaskSuggestions(memories, existingReminders);
      expect(suggestions).toEqual([
        {
          id: 'suggest-m1',
          memoryId: 'm1',
          title: 'Follow up with Acme legal',
          sourceLabel: 'Voice Memo',
        },
      ]);
    });
  });
});
