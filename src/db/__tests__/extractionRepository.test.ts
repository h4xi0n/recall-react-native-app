import type { SQLiteDatabase } from 'expo-sqlite';
import {
  createEvent,
  createExpense,
  createReminder,
  getExpenseById,
  getMonthlySpendByCurrency,
  listEvents,
  listExpenses,
  listReminders,
  updateReminderStatus,
  verifyExpense,
} from '@db/repositories/extractionRepository';
import { deleteMemory } from '@db/repositories/memoryRepository';
import { createTestDb, seedMemoryFixture } from './testDbHarness';

describe('extractionRepository (#4)', () => {
  let db: SQLiteDatabase;

  beforeEach(() => {
    db = createTestDb();
  });

  afterEach(async () => {
    await db.closeAsync();
  });

  it('stores amount_minor and tax_minor as exact integers and rejects float drift', async () => {
    const memory = await seedMemoryFixture(db, {
      title: 'Blue Bottle Coffee',
      category: 'expense',
    });

    const expense = createExpense(db, {
      memoryId: memory.id,
      merchant: 'Blue Bottle Coffee',
      amountMinor: 1254,
      taxMinor: 104,
      currency: 'usd',
      category: 'food',
      transactionAt: Date.UTC(2026, 2, 15, 10, 30),
      confidence: 0.72,
    });

    expect(expense.amountMinor).toBe(1254);
    expect(expense.taxMinor).toBe(104);
    expect(expense.currency).toBe('USD');
    expect(expense.isVerified).toBe(0);

    expect(() =>
      createExpense(db, {
        memoryId: memory.id,
        merchant: 'Float Shop',
        amountMinor: 12.54,
        transactionAt: Date.now(),
      }),
    ).toThrow(/minor units/i);
  });

  it('aggregates monthly spend by currency in exact integer minor units', async () => {
    const memory = await seedMemoryFixture(db, { category: 'expense' });

    // March 2026 expenses
    createExpense(db, {
      memoryId: memory.id,
      merchant: 'Coffee A',
      amountMinor: 1254,
      taxMinor: 104,
      currency: 'USD',
      transactionAt: Date.UTC(2026, 2, 1, 0, 0, 0),
    });
    createExpense(db, {
      memoryId: memory.id,
      merchant: 'Uber B',
      amountMinor: 4200,
      taxMinor: 0,
      currency: 'USD',
      transactionAt: Date.UTC(2026, 2, 20, 18, 0, 0),
    });
    createExpense(db, {
      memoryId: memory.id,
      merchant: 'UPI Chai',
      amountMinor: 49900,
      taxMinor: 2500,
      currency: 'INR',
      transactionAt: Date.UTC(2026, 2, 25, 9, 0, 0),
    });
    // April 2026 expense (must be excluded from March 2026)
    createExpense(db, {
      memoryId: memory.id,
      merchant: 'April Spend',
      amountMinor: 9999,
      currency: 'USD',
      transactionAt: Date.UTC(2026, 3, 1, 0, 0, 0),
    });

    const marchTotals = await getMonthlySpendByCurrency(db, 2026, 3);
    expect(marchTotals).toEqual([
      {
        currency: 'INR',
        totalMinor: 49900,
        taxTotalMinor: 2500,
        count: 1,
      },
      {
        currency: 'USD',
        totalMinor: 5454,
        taxTotalMinor: 104,
        count: 2,
      },
    ]);
  });

  it('verifyExpense sets is_verified = 1 and persists corrected fields', async () => {
    const memory = await seedMemoryFixture(db, { category: 'expense' });
    const created = createExpense(db, {
      memoryId: memory.id,
      merchant: 'Blu Bottl',
      amountMinor: 1200,
      currency: 'USD',
      transactionAt: Date.UTC(2026, 2, 10),
      confidence: 0.61,
      isVerified: false,
    });

    const verified = verifyExpense(db, created.id, {
      merchant: 'Blue Bottle Coffee',
      amountMinor: 1254,
      taxMinor: 104,
      category: 'food',
      nowMs: 1_700_000_500_000,
    });

    expect(verified?.isVerified).toBe(1);
    expect(verified?.merchant).toBe('Blue Bottle Coffee');
    expect(verified?.amountMinor).toBe(1254);
    expect(verified?.taxMinor).toBe(104);
    expect(getExpenseById(db, created.id)?.isVerified).toBe(1);
  });

  it('manages reminders/events and cascades delete when parent memory is deleted', async () => {
    const memory = await seedMemoryFixture(db, { category: 'reminder' });
    const reminder = createReminder(db, {
      memoryId: memory.id,
      title: 'Submit Q4 AWS invoice',
      dueAt: Date.UTC(2026, 2, 20, 17, 0),
      priority: 'high',
    });
    const event = createEvent(db, {
      memoryId: memory.id,
      title: 'Architecture Review',
      startAt: Date.UTC(2026, 2, 21, 10, 0),
      endAt: null,
      attendees: ['alex@recall.ai'],
    });

    const completed = updateReminderStatus(db, reminder.id, 'completed', {
      nowMs: 1_700_000_999_000,
    });
    expect(completed?.status).toBe('completed');
    expect(completed?.completedAt).toBe(1_700_000_999_000);

    expect(listExpenses(db)).toHaveLength(0);
    expect(listReminders(db)).toHaveLength(1);
    expect(listEvents(db)).toHaveLength(1);
    expect(event.endAt).toBeNull();

    await deleteMemory(db, memory.id);
    expect(listReminders(db)).toHaveLength(0);
    expect(listEvents(db)).toHaveLength(0);
  });
});
