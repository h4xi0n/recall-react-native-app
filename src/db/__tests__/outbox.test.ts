import type { SQLiteDatabase } from 'expo-sqlite';
import { UUID_V4_REGEX } from '@core/utils/uuid';
import {
  claimDueOutboxBatch,
  computeBackoffMs,
  enqueueOutbox,
  getOutboxCounts,
  getOutboxItemById,
  markOutboxCompleted,
  markOutboxFailed,
  MAX_OUTBOX_RETRIES,
} from '@db/repositories/outboxRepository';
import { createOutboxProcessor } from '@services/sync/outboxProcessor';
import { createTestDb } from './testDbHarness';

describe('outboxRepository & outboxProcessor (#5)', () => {
  let db: SQLiteDatabase;

  beforeEach(() => {
    jest.useFakeTimers();
    db = createTestDb();
  });

  afterEach(async () => {
    jest.useRealTimers();
    await db.closeAsync();
  });

  it('enqueues with UUIDv4 PK and deduplicates by idempotency_key', async () => {
    const now = 1_700_000_000_000;
    const first = await enqueueOutbox(db, {
      operationType: 'extract_capture',
      entityTable: 'captures',
      entityId: 'cap-1',
      payload: { captureId: 'cap-1' },
      nowMs: now,
    });

    expect(first.created).toBe(true);
    expect(first.item.id).toMatch(UUID_V4_REGEX);
    expect(first.item.status).toBe('pending');
    expect(first.item.retryCount).toBe(0);
    expect(first.item.maxRetries).toBe(MAX_OUTBOX_RETRIES);

    const duplicate = await enqueueOutbox(db, {
      operationType: 'extract_capture',
      entityTable: 'captures',
      entityId: 'cap-1',
      payload: { captureId: 'cap-1' },
      nowMs: now + 500,
    });

    expect(duplicate.created).toBe(false);
    expect(duplicate.item.id).toBe(first.item.id);
    expect(duplicate.item.idempotencyKey).toBe(first.item.idempotencyKey);
  });

  it('applies exponential backoff on failure and transitions to dead_letter at 5 retries', async () => {
    let clock = 1_700_000_000_000;
    const { item } = await enqueueOutbox(db, {
      operationType: 'upload_aurx_doc',
      entityTable: 'captures',
      entityId: 'cap-backoff',
      payload: { captureId: 'cap-backoff' },
      nowMs: clock,
    });

    expect(computeBackoffMs(1)).toBe(2_000);
    expect(computeBackoffMs(2)).toBe(4_000);
    expect(computeBackoffMs(3)).toBe(8_000);
    expect(computeBackoffMs(4)).toBe(16_000);

    // Failures 1..4 -> status = 'failed' with exponential next_retry_at
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const failed = markOutboxFailed(db, item.id, `err-${attempt}`, clock);
      expect(failed?.status).toBe('failed');
      expect(failed?.retryCount).toBe(attempt);
      expect(failed?.nextRetryAt).toBe(clock + computeBackoffMs(attempt));

      // Before backoff elapses, item must NOT be claimed
      const tooEarly = await claimDueOutboxBatch(db, {
        nowMs: clock + computeBackoffMs(attempt) - 1,
      });
      expect(tooEarly).toHaveLength(0);

      clock += computeBackoffMs(attempt);
    }

    // Failure 5 -> transitions to 'dead_letter'
    const dead = markOutboxFailed(db, item.id, 'err-5', clock);
    expect(dead?.status).toBe('dead_letter');
    expect(dead?.retryCount).toBe(5);

    // Dead-letter items are never claimed again
    const afterDead = await claimDueOutboxBatch(db, {
      nowMs: clock + 1_000_000,
    });
    expect(afterDead).toHaveLength(0);

    const counts = await getOutboxCounts(db);
    expect(counts.deadLetter).toBe(1);
    expect(counts.actionableCount).toBe(0);
  });

  it('outboxProcessor flushes sequentially, skips in_flight, and blocks concurrent flushes', async () => {
    let clock = 1_700_000_000_000;
    const { item: item1 } = await enqueueOutbox(db, {
      operationType: 'extract_capture',
      entityTable: 'captures',
      entityId: 'cap-a',
      payload: { captureId: 'cap-a' },
      nowMs: clock,
    });
    const { item: item2 } = await enqueueOutbox(db, {
      operationType: 'upload_aurx_doc',
      entityTable: 'captures',
      entityId: 'cap-b',
      payload: { captureId: 'cap-b' },
      nowMs: clock + 1,
    });
    clock += 1;

    const processedIds: string[] = [];
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const countsHistory: number[] = [];
    const processor = createOutboxProcessor({
      db,
      nowMs: () => clock,
      onCountsChanged: (counts) => {
        countsHistory.push(counts.actionableCount);
      },
      dispatchOperation: async (item) => {
        processedIds.push(item.id);
        if (item.id === item1.id) {
          await firstGate;
        }
      },
    });

    const firstFlushPromise = processor.flush();
    // Allow claimDueOutboxBatch transaction to mark items in_flight
    await Promise.resolve();
    await Promise.resolve();

    // Concurrent flush while first is still running must skip
    const concurrentResult = await processor.flush();
    expect(concurrentResult.skipped).toBe(true);

    // Claiming directly while in_flight must return 0 items
    const directClaim = await claimDueOutboxBatch(db, { nowMs: clock });
    expect(directClaim).toHaveLength(0);

    releaseFirst();
    const result = await firstFlushPromise;

    expect(result.skipped).toBe(false);
    expect(result.processed).toBe(2);
    expect(result.succeeded).toBe(2);
    expect(result.failed).toBe(0);
    expect(processedIds).toEqual([item1.id, item2.id]);
    expect(getOutboxItemById(db, item1.id)?.status).toBe('completed');
    expect(getOutboxItemById(db, item2.id)?.status).toBe('completed');
    expect(countsHistory).toEqual([0]);

    // Marking already completed stays completed
    const recompleted = markOutboxCompleted(db, item1.id, clock);
    expect(recompleted?.status).toBe('completed');
  });
});
