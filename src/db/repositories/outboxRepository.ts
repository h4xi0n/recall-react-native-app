import { and, asc, eq, inArray, lte } from 'drizzle-orm';
import type { SQLiteDatabase } from 'expo-sqlite';
import { buildIdempotencyKey } from '@core/utils/hash';
import { generateUuidV4 } from '@core/utils/uuid';
import { getDrizzleDb } from '../client';
import { syncOutbox, type SyncOutboxRow } from '../schema';

export type OutboxOperationType =
  | 'extract_capture'
  | 'upload_aurx_doc'
  | 'delete_aurx_doc'
  | 'send_chat_message';

export type OutboxEntityTable = 'captures' | 'memories' | 'chat_messages';

export type OutboxStatus =
  | 'pending'
  | 'in_flight'
  | 'failed'
  | 'dead_letter'
  | 'completed';

export const MAX_OUTBOX_RETRIES = 5;
export const DEFAULT_BACKOFF_BASE_MS = 2_000;
export const DEFAULT_BACKOFF_MAX_MS = 300_000;

export interface EnqueueOutboxInput {
  readonly id?: string;
  readonly idempotencyKey?: string;
  readonly version?: string | number;
  readonly operationType: OutboxOperationType;
  readonly entityTable: OutboxEntityTable;
  readonly entityId: string;
  readonly payload: Record<string, unknown>;
  readonly maxRetries?: number;
  readonly nowMs?: number;
}

export interface EnqueueOutboxResult {
  readonly item: SyncOutboxRow;
  readonly created: boolean;
}

export interface OutboxCounts {
  readonly pending: number;
  readonly inFlight: number;
  readonly failed: number;
  readonly deadLetter: number;
  readonly completed: number;
  readonly actionableCount: number;
}

export function computeBackoffMs(
  retryCount: number,
  baseDelayMs = DEFAULT_BACKOFF_BASE_MS,
  maxDelayMs = DEFAULT_BACKOFF_MAX_MS,
): number {
  if (retryCount <= 0) {
    return 0;
  }
  const exponential = baseDelayMs * Math.pow(2, retryCount - 1);
  return Math.min(exponential, maxDelayMs);
}

export async function enqueueOutbox(
  sqlite: SQLiteDatabase,
  input: EnqueueOutboxInput,
): Promise<EnqueueOutboxResult> {
  const now = input.nowMs ?? Date.now();
  const idempotencyKey =
    input.idempotencyKey ??
    (await buildIdempotencyKey(
      input.operationType,
      input.entityId,
      input.version ?? 1,
    ));

  const db = getDrizzleDb(sqlite);
  const existing = db
    .select()
    .from(syncOutbox)
    .where(eq(syncOutbox.idempotencyKey, idempotencyKey))
    .get();

  if (existing) {
    return { item: existing, created: false };
  }

  const row: SyncOutboxRow = {
    id: input.id ?? generateUuidV4(),
    idempotencyKey,
    operationType: input.operationType,
    entityTable: input.entityTable,
    entityId: input.entityId,
    payloadJson: JSON.stringify(input.payload),
    status: 'pending',
    retryCount: 0,
    maxRetries: input.maxRetries ?? MAX_OUTBOX_RETRIES,
    nextRetryAt: now,
    lastError: null,
    createdAt: now,
    updatedAt: now,
  };

  db.insert(syncOutbox)
    .values(row)
    .onConflictDoNothing({ target: syncOutbox.idempotencyKey })
    .run();

  const stored = db
    .select()
    .from(syncOutbox)
    .where(eq(syncOutbox.idempotencyKey, idempotencyKey))
    .get();

  return {
    item: stored ?? row,
    created: stored?.id === row.id,
  };
}

export function getOutboxItemById(
  sqlite: SQLiteDatabase,
  id: string,
): SyncOutboxRow | null {
  const db = getDrizzleDb(sqlite);
  return db.select().from(syncOutbox).where(eq(syncOutbox.id, id)).get() ?? null;
}

export async function claimDueOutboxBatch(
  sqlite: SQLiteDatabase,
  options?: { readonly limit?: number; readonly nowMs?: number },
): Promise<SyncOutboxRow[]> {
  const now = options?.nowMs ?? Date.now();
  const limit = options?.limit ?? 10;
  let claimed: SyncOutboxRow[] = [];

  await sqlite.withTransactionAsync(async () => {
    const db = getDrizzleDb(sqlite);
    const due = db
      .select()
      .from(syncOutbox)
      .where(
        and(
          inArray(syncOutbox.status, ['pending', 'failed']),
          lte(syncOutbox.nextRetryAt, now),
        ),
      )
      .orderBy(asc(syncOutbox.nextRetryAt), asc(syncOutbox.createdAt))
      .limit(limit)
      .all();

    if (due.length === 0) {
      return;
    }

    const ids = due.map((row) => row.id);
    db.update(syncOutbox)
      .set({ status: 'in_flight', updatedAt: now })
      .where(inArray(syncOutbox.id, ids))
      .run();

    claimed = due.map((row) => ({
      ...row,
      status: 'in_flight',
      updatedAt: now,
    }));
  });

  return claimed;
}

export function markOutboxCompleted(
  sqlite: SQLiteDatabase,
  id: string,
  nowMs?: number,
): SyncOutboxRow | null {
  const db = getDrizzleDb(sqlite);
  const now = nowMs ?? Date.now();
  db.update(syncOutbox)
    .set({
      status: 'completed',
      lastError: null,
      updatedAt: now,
    })
    .where(eq(syncOutbox.id, id))
    .run();

  return getOutboxItemById(sqlite, id);
}

export function markOutboxFailed(
  sqlite: SQLiteDatabase,
  id: string,
  errorMessage: string,
  nowMs?: number,
  options?: { readonly baseDelayMs?: number; readonly maxDelayMs?: number },
): SyncOutboxRow | null {
  const existing = getOutboxItemById(sqlite, id);
  if (!existing) {
    return null;
  }

  const now = nowMs ?? Date.now();
  const nextRetryCount = existing.retryCount + 1;
  const reachedDeadLetter = nextRetryCount >= existing.maxRetries;
  const nextStatus: OutboxStatus = reachedDeadLetter ? 'dead_letter' : 'failed';
  const nextRetryAt = reachedDeadLetter
    ? existing.nextRetryAt
    : now +
      computeBackoffMs(
        nextRetryCount,
        options?.baseDelayMs,
        options?.maxDelayMs,
      );

  const db = getDrizzleDb(sqlite);
  db.update(syncOutbox)
    .set({
      status: nextStatus,
      retryCount: nextRetryCount,
      nextRetryAt,
      lastError: errorMessage,
      updatedAt: now,
    })
    .where(eq(syncOutbox.id, id))
    .run();

  return getOutboxItemById(sqlite, id);
}

export function retryDeadLetterItem(
  sqlite: SQLiteDatabase,
  id: string,
  nowMs?: number,
): SyncOutboxRow | null {
  const existing = getOutboxItemById(sqlite, id);
  if (!existing) {
    return null;
  }

  const now = nowMs ?? Date.now();
  const db = getDrizzleDb(sqlite);
  db.update(syncOutbox)
    .set({
      status: 'pending',
      retryCount: 0,
      nextRetryAt: now,
      lastError: null,
      updatedAt: now,
    })
    .where(eq(syncOutbox.id, id))
    .run();

  return getOutboxItemById(sqlite, id);
}

export function listOutboxItems(
  sqlite: SQLiteDatabase,
  status?: OutboxStatus,
  limit = 100,
): SyncOutboxRow[] {
  const db = getDrizzleDb(sqlite);
  if (status) {
    return db
      .select()
      .from(syncOutbox)
      .where(eq(syncOutbox.status, status))
      .orderBy(asc(syncOutbox.nextRetryAt), asc(syncOutbox.createdAt))
      .limit(limit)
      .all();
  }

  return db
    .select()
    .from(syncOutbox)
    .orderBy(asc(syncOutbox.createdAt))
    .limit(limit)
    .all();
}

export async function getOutboxCounts(
  sqlite: SQLiteDatabase,
): Promise<OutboxCounts> {
  const rows = await sqlite.getAllAsync<{ status: string; count: number }>(
    'SELECT status, COUNT(*) AS count FROM sync_outbox GROUP BY status;',
  );

  let pending = 0;
  let inFlight = 0;
  let failed = 0;
  let deadLetter = 0;
  let completed = 0;

  for (const row of rows) {
    switch (row.status) {
      case 'pending':
        pending = row.count;
        break;
      case 'in_flight':
        inFlight = row.count;
        break;
      case 'failed':
        failed = row.count;
        break;
      case 'dead_letter':
        deadLetter = row.count;
        break;
      case 'completed':
        completed = row.count;
        break;
      default:
        break;
    }
  }

  return {
    pending,
    inFlight,
    failed,
    deadLetter,
    completed,
    actionableCount: pending + failed + inFlight,
  };
}
