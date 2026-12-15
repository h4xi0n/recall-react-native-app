import { and, asc, desc, eq, gte, lt } from 'drizzle-orm';
import type { SQLiteDatabase } from 'expo-sqlite';
import { generateUuidV4 } from '@core/utils/uuid';
import { getDrizzleDb } from '../client';
import {
  events,
  expenses,
  reminders,
  type EventRow,
  type ExpenseRow,
  type ReminderRow,
} from '../schema';

export type ExpenseCategory =
  | 'food'
  | 'travel'
  | 'software'
  | 'utilities'
  | 'shopping'
  | 'other'
  | 'uncategorized';

export type ReminderPriority = 'low' | 'normal' | 'high';
export type ReminderStatus = 'pending' | 'completed' | 'snoozed';

export interface CreateExpenseInput {
  readonly id?: string;
  readonly memoryId: string;
  readonly captureId?: string | null;
  readonly merchant: string;
  readonly amountMinor: number;
  readonly currency?: string;
  readonly taxMinor?: number | null;
  readonly category?: ExpenseCategory;
  readonly paymentMethod?: string | null;
  readonly transactionAt: number;
  readonly confidence?: number;
  readonly isVerified?: boolean;
  readonly nowMs?: number;
}

export interface VerifyExpenseUpdates {
  readonly merchant?: string;
  readonly amountMinor?: number;
  readonly taxMinor?: number | null;
  readonly currency?: string;
  readonly category?: ExpenseCategory;
  readonly paymentMethod?: string | null;
  readonly transactionAt?: number;
  readonly nowMs?: number;
}

export interface MonthlyCurrencySpend {
  readonly currency: string;
  readonly totalMinor: number;
  readonly taxTotalMinor: number;
  readonly count: number;
}

export interface CreateReminderInput {
  readonly id?: string;
  readonly memoryId: string;
  readonly captureId?: string | null;
  readonly title: string;
  readonly notes?: string | null;
  readonly dueAt?: number | null;
  readonly recurrenceRule?: string | null;
  readonly priority?: ReminderPriority;
  readonly status?: ReminderStatus;
  readonly localNotificationId?: string | null;
  readonly nowMs?: number;
}

export interface UpdateReminderInput {
  readonly title?: string;
  readonly notes?: string | null;
  readonly dueAt?: number | null;
  readonly priority?: ReminderPriority;
  readonly status?: ReminderStatus;
  readonly localNotificationId?: string | null;
  readonly completedAt?: number | null;
  readonly nowMs?: number;
}

export interface CreateEventInput {
  readonly id?: string;
  readonly memoryId: string;
  readonly captureId?: string | null;
  readonly title: string;
  readonly location?: string | null;
  readonly startAt: number;
  readonly endAt?: number | null;
  readonly isAllDay?: boolean;
  readonly attendees?: readonly string[];
  readonly nowMs?: number;
}

function assertMinorUnitInteger(value: number, fieldName: string): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(
      `${fieldName} must be a non-negative integer in minor units (received ${String(value)})`,
    );
  }
  return value;
}

export function createExpense(
  sqlite: SQLiteDatabase,
  input: CreateExpenseInput,
): ExpenseRow {
  const db = getDrizzleDb(sqlite);
  const now = input.nowMs ?? Date.now();
  const amountMinor = assertMinorUnitInteger(input.amountMinor, 'amountMinor');
  const taxMinor =
    input.taxMinor !== undefined && input.taxMinor !== null
      ? assertMinorUnitInteger(input.taxMinor, 'taxMinor')
      : null;

  const row: ExpenseRow = {
    id: input.id ?? generateUuidV4(),
    memoryId: input.memoryId,
    captureId: input.captureId ?? null,
    merchant: input.merchant,
    amountMinor,
    currency: (input.currency ?? 'USD').toUpperCase(),
    taxMinor,
    category: input.category ?? 'uncategorized',
    paymentMethod: input.paymentMethod ?? null,
    transactionAt: input.transactionAt,
    confidence: input.confidence ?? 0.0,
    isVerified: input.isVerified ? 1 : 0,
    createdAt: now,
    updatedAt: now,
  };

  db.insert(expenses).values(row).run();
  return row;
}

export function getExpenseById(
  sqlite: SQLiteDatabase,
  id: string,
): ExpenseRow | null {
  const db = getDrizzleDb(sqlite);
  return db.select().from(expenses).where(eq(expenses.id, id)).get() ?? null;
}

export function listExpenses(
  sqlite: SQLiteDatabase,
  options?: {
    startAt?: number;
    endAt?: number;
    category?: ExpenseCategory;
    limit?: number;
  },
): ExpenseRow[] {
  const db = getDrizzleDb(sqlite);
  const limit = options?.limit ?? 100;
  const conditions = [];

  if (options?.startAt !== undefined) {
    conditions.push(gte(expenses.transactionAt, options.startAt));
  }
  if (options?.endAt !== undefined) {
    conditions.push(lt(expenses.transactionAt, options.endAt));
  }
  if (options?.category) {
    conditions.push(eq(expenses.category, options.category));
  }

  const base = db.select().from(expenses);
  const filtered = conditions.length > 0 ? base.where(and(...conditions)) : base;
  return filtered.orderBy(desc(expenses.transactionAt)).limit(limit).all();
}

export function listExpensesByMemoryId(
  sqlite: SQLiteDatabase,
  memoryId: string,
): ExpenseRow[] {
  const db = getDrizzleDb(sqlite);
  return db
    .select()
    .from(expenses)
    .where(eq(expenses.memoryId, memoryId))
    .orderBy(desc(expenses.transactionAt))
    .all();
}

export function verifyExpense(
  sqlite: SQLiteDatabase,
  id: string,
  updates?: VerifyExpenseUpdates,
): ExpenseRow | null {
  const existing = getExpenseById(sqlite, id);
  if (!existing) {
    return null;
  }

  const now = updates?.nowMs ?? Date.now();
  const amountMinor =
    updates?.amountMinor !== undefined
      ? assertMinorUnitInteger(updates.amountMinor, 'amountMinor')
      : existing.amountMinor;
  const taxMinor =
    updates?.taxMinor !== undefined
      ? updates.taxMinor === null
        ? null
        : assertMinorUnitInteger(updates.taxMinor, 'taxMinor')
      : existing.taxMinor;

  const updated: ExpenseRow = {
    ...existing,
    merchant: updates?.merchant ?? existing.merchant,
    amountMinor,
    taxMinor,
    currency: updates?.currency
      ? updates.currency.toUpperCase()
      : existing.currency,
    category: updates?.category ?? existing.category,
    paymentMethod:
      updates?.paymentMethod !== undefined
        ? updates.paymentMethod
        : existing.paymentMethod,
    transactionAt: updates?.transactionAt ?? existing.transactionAt,
    isVerified: 1,
    updatedAt: now,
  };

  const db = getDrizzleDb(sqlite);
  db.update(expenses).set(updated).where(eq(expenses.id, id)).run();
  return updated;
}

export async function getMonthlySpendByCurrency(
  sqlite: SQLiteDatabase,
  year: number,
  month: number,
): Promise<MonthlyCurrencySpend[]> {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error(`month must be 1-12 (received ${String(month)})`);
  }
  const startAt = Date.UTC(year, month - 1, 1);
  const endAt = Date.UTC(year, month, 1);

  const rows = await sqlite.getAllAsync<{
    currency: string;
    total_minor: number;
    tax_total_minor: number;
    count: number;
  }>(
    `SELECT
       currency,
       CAST(SUM(amount_minor) AS INTEGER) AS total_minor,
       CAST(COALESCE(SUM(tax_minor), 0) AS INTEGER) AS tax_total_minor,
       COUNT(*) AS count
     FROM expenses
     WHERE transaction_at >= ? AND transaction_at < ?
     GROUP BY currency
     ORDER BY currency ASC;`,
    [startAt, endAt],
  );

  return rows.map((row) => ({
    currency: row.currency,
    totalMinor: row.total_minor,
    taxTotalMinor: row.tax_total_minor,
    count: row.count,
  }));
}

export function deleteExpense(sqlite: SQLiteDatabase, id: string): boolean {
  const db = getDrizzleDb(sqlite);
  const result = db.delete(expenses).where(eq(expenses.id, id)).run();
  return result.changes > 0;
}

export function createReminder(
  sqlite: SQLiteDatabase,
  input: CreateReminderInput,
): ReminderRow {
  const db = getDrizzleDb(sqlite);
  const now = input.nowMs ?? Date.now();
  const row: ReminderRow = {
    id: input.id ?? generateUuidV4(),
    memoryId: input.memoryId,
    captureId: input.captureId ?? null,
    title: input.title,
    notes: input.notes ?? null,
    dueAt: input.dueAt ?? null,
    recurrenceRule: input.recurrenceRule ?? null,
    priority: input.priority ?? 'normal',
    status: input.status ?? 'pending',
    localNotificationId: input.localNotificationId ?? null,
    completedAt: input.status === 'completed' ? now : null,
    createdAt: now,
    updatedAt: now,
  };

  db.insert(reminders).values(row).run();
  return row;
}

export function getReminderById(
  sqlite: SQLiteDatabase,
  id: string,
): ReminderRow | null {
  const db = getDrizzleDb(sqlite);
  return db.select().from(reminders).where(eq(reminders.id, id)).get() ?? null;
}

export function listReminders(
  sqlite: SQLiteDatabase,
  options?: { status?: ReminderStatus; limit?: number },
): ReminderRow[] {
  const db = getDrizzleDb(sqlite);
  const limit = options?.limit ?? 100;

  if (options?.status) {
    return db
      .select()
      .from(reminders)
      .where(eq(reminders.status, options.status))
      .orderBy(asc(reminders.dueAt), desc(reminders.createdAt))
      .limit(limit)
      .all();
  }

  return db
    .select()
    .from(reminders)
    .orderBy(asc(reminders.dueAt), desc(reminders.createdAt))
    .limit(limit)
    .all();
}

export function updateReminderStatus(
  sqlite: SQLiteDatabase,
  id: string,
  status: ReminderStatus,
  options?: {
    completedAt?: number | null;
    dueAt?: number | null;
    localNotificationId?: string | null;
    nowMs?: number;
  },
): ReminderRow | null {
  const existing = getReminderById(sqlite, id);
  if (!existing) {
    return null;
  }

  const now = options?.nowMs ?? Date.now();
  const completedAt =
    status === 'completed'
      ? (options?.completedAt ?? existing.completedAt ?? now)
      : null;

  const updated: ReminderRow = {
    ...existing,
    status,
    completedAt,
    dueAt: options?.dueAt !== undefined ? options.dueAt : existing.dueAt,
    localNotificationId:
      options?.localNotificationId !== undefined
        ? options.localNotificationId
        : existing.localNotificationId,
    updatedAt: now,
  };

  const db = getDrizzleDb(sqlite);
  db.update(reminders).set(updated).where(eq(reminders.id, id)).run();
  return updated;
}

export function updateReminder(
  sqlite: SQLiteDatabase,
  id: string,
  updates: UpdateReminderInput,
): ReminderRow | null {
  const existing = getReminderById(sqlite, id);
  if (!existing) {
    return null;
  }

  const now = updates.nowMs ?? Date.now();
  const nextStatus = updates.status ?? existing.status;
  const completedAt =
    updates.completedAt !== undefined
      ? updates.completedAt
      : nextStatus === 'completed'
        ? (existing.completedAt ?? now)
        : null;

  const updated: ReminderRow = {
    ...existing,
    title: updates.title !== undefined ? updates.title : existing.title,
    notes: updates.notes !== undefined ? updates.notes : existing.notes,
    dueAt: updates.dueAt !== undefined ? updates.dueAt : existing.dueAt,
    priority: updates.priority ?? existing.priority,
    status: nextStatus,
    localNotificationId:
      updates.localNotificationId !== undefined
        ? updates.localNotificationId
        : existing.localNotificationId,
    completedAt,
    updatedAt: now,
  };

  const db = getDrizzleDb(sqlite);
  db.update(reminders).set(updated).where(eq(reminders.id, id)).run();
  return updated;
}

export function deleteReminder(sqlite: SQLiteDatabase, id: string): boolean {
  const db = getDrizzleDb(sqlite);
  const result = db.delete(reminders).where(eq(reminders.id, id)).run();
  return result.changes > 0;
}

export function createEvent(
  sqlite: SQLiteDatabase,
  input: CreateEventInput,
): EventRow {
  const db = getDrizzleDb(sqlite);
  const now = input.nowMs ?? Date.now();
  const row: EventRow = {
    id: input.id ?? generateUuidV4(),
    memoryId: input.memoryId,
    captureId: input.captureId ?? null,
    title: input.title,
    location: input.location ?? null,
    startAt: input.startAt,
    endAt: input.endAt ?? null,
    isAllDay: input.isAllDay ? 1 : 0,
    attendeesJson: JSON.stringify(input.attendees ?? []),
    createdAt: now,
    updatedAt: now,
  };

  db.insert(events).values(row).run();
  return row;
}

export function getEventById(
  sqlite: SQLiteDatabase,
  id: string,
): EventRow | null {
  const db = getDrizzleDb(sqlite);
  return db.select().from(events).where(eq(events.id, id)).get() ?? null;
}

export function listEvents(
  sqlite: SQLiteDatabase,
  options?: { startAfter?: number; startBefore?: number; limit?: number },
): EventRow[] {
  const db = getDrizzleDb(sqlite);
  const limit = options?.limit ?? 100;
  const conditions = [];

  if (options?.startAfter !== undefined) {
    conditions.push(gte(events.startAt, options.startAfter));
  }
  if (options?.startBefore !== undefined) {
    conditions.push(lt(events.startAt, options.startBefore));
  }

  const base = db.select().from(events);
  const filtered = conditions.length > 0 ? base.where(and(...conditions)) : base;
  return filtered.orderBy(asc(events.startAt)).limit(limit).all();
}

export function deleteEvent(sqlite: SQLiteDatabase, id: string): boolean {
  const db = getDrizzleDb(sqlite);
  const result = db.delete(events).where(eq(events.id, id)).run();
  return result.changes > 0;
}
