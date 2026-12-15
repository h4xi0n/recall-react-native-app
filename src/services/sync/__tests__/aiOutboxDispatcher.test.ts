import type { SQLiteDatabase } from 'expo-sqlite';
import { createTestDb } from '@db/__tests__/testDbHarness';
import { getCaptureById } from '@db/repositories/captureRepository';
import {
  listEvents,
  listExpenses,
  listReminders,
} from '@db/repositories/extractionRepository';
import { getMemoryById } from '@db/repositories/memoryRepository';
import {
  enqueueOutbox,
  getOutboxCounts,
} from '@db/repositories/outboxRepository';
import { saveCaptureToLocalPipeline } from '@features/capture/services/capturePipeline';
import { createAiService } from '@services/ai/aiServiceFactory';
import type { IAiService } from '@services/ai/types';
import {
  createAiOutboxDispatcher,
  createOutboxProcessor,
} from '@services/sync/outboxProcessor';

describe('createAiOutboxDispatcher', () => {
  let db: SQLiteDatabase;

  beforeEach(() => {
    db = createTestDb();
  });

  afterEach(async () => {
    await db.closeAsync();
  });

  it('extract_capture runs IAiService.extractCaptureInsights and persists normalized memory + expenses/reminders', async () => {
    const saved = await saveCaptureToLocalPipeline(db, {
      kind: 'text',
      rawText:
        'Spent $12.54 at Blue Bottle Coffee and remind me to submit Q4 AWS invoice before Friday',
      cloudSyncConsent: false,
      nowMs: 1_700_000_000_000,
    });

    const processor = createOutboxProcessor({
      db,
      dispatchOperation: createAiOutboxDispatcher({
        db,
        getAiService: () => createAiService({ mode: 'mock', db }),
        getCloudSyncConsent: () => false,
        nowMs: () => 1_700_000_001_000,
      }),
    });

    const result = await processor.flush();
    expect(result.processed).toBe(1);
    expect(result.succeeded).toBe(1);
    expect(result.failed).toBe(0);

    const updatedCapture = getCaptureById(db, saved.capture.id);
    expect(updatedCapture?.processingStatus).toBe('processed');

    const updatedMemory = getMemoryById(db, saved.memory.id);
    expect(updatedMemory).not.toBeNull();
    expect(updatedMemory?.title).toBeTruthy();

    const expenses = listExpenses(db);
    expect(expenses.length).toBeGreaterThanOrEqual(1);
    expect(expenses[0]?.amountMinor).toBe(1254);

    const reminders = listReminders(db);
    expect(reminders.length).toBeGreaterThanOrEqual(1);

    const events = listEvents(db);
    expect(Array.isArray(events)).toBe(true);
  });

  it('upload_aurx_doc and delete_aurx_doc sync when consented and fail when consent is disabled', async () => {
    const saved = await saveCaptureToLocalPipeline(db, {
      kind: 'text',
      rawText: 'Quarterly planning doc notes',
      cloudSyncConsent: true,
      nowMs: 1_700_000_000_000,
    });

    const uploadDocument = jest.fn(async () => ({
      id: 'aurx-doc-999',
      filename: 'capture.txt',
      status: 'indexed',
    }));
    const deleteDocument = jest.fn(async () => undefined);

    const mockService: IAiService = {
      mode: 'aurx',
      checkHealth: jest.fn(),
      streamChat: jest.fn(),
      uploadDocument,
      deleteDocument,
      extractCaptureInsights: async (input) =>
        createAiService({ mode: 'mock', db }).extractCaptureInsights(input),
    };

    let consent = true;
    const processor = createOutboxProcessor({
      db,
      dispatchOperation: createAiOutboxDispatcher({
        db,
        getAiService: () => mockService,
        getCloudSyncConsent: () => consent,
      }),
    });

    const flush1 = await processor.flush();
    expect(flush1.succeeded).toBe(2);
    expect(uploadDocument).toHaveBeenCalledTimes(1);

    const syncedCapture = getCaptureById(db, saved.capture.id);
    const syncedMemory = getMemoryById(db, saved.memory.id);
    expect(syncedCapture?.aurxDocumentId).toBe('aurx-doc-999');
    expect(syncedMemory?.aurxDocumentId).toBe('aurx-doc-999');

    consent = false;
    await enqueueOutbox(db, {
      operationType: 'delete_aurx_doc',
      entityTable: 'memories',
      entityId: saved.memory.id,
      payload: { aurxDocumentId: 'aurx-doc-999' },
    });

    const flush2 = await processor.flush();
    expect(flush2.failed).toBe(1);
    expect(deleteDocument).not.toHaveBeenCalled();

    const counts = await getOutboxCounts(db);
    expect(counts.failed).toBe(1);
  });
});
