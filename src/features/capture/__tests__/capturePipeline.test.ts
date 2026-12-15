import type { SQLiteDatabase } from 'expo-sqlite';
import { createTestDb } from '@db/__tests__/testDbHarness';
import { getCaptureById } from '@db/repositories/captureRepository';
import { getMemoryById, searchMemoriesFts } from '@db/repositories/memoryRepository';
import { listOutboxItems } from '@db/repositories/outboxRepository';
import type { ManagedMediaFile, MediaFileStore } from '@services/storage/mediaFileStore';
import {
  getCaptureProcessingUiState,
  saveCaptureToLocalPipeline,
} from '../services/capturePipeline';

function createMockMediaStore(
  overrides?: Partial<ManagedMediaFile>,
): MediaFileStore & { persistMediaFile: jest.Mock } {
  const persistMediaFile = jest.fn(async () => ({
    uri: 'file:///documents/recall_media/deadbeef.jpg',
    fileName: 'deadbeef.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 2048,
    sha256Checksum: 'deadbeef',
    deduplicated: false,
    ...overrides,
  }));

  return {
    getMediaDirectory: jest.fn() as unknown as MediaFileStore['getMediaDirectory'],
    ensureMediaDirectory: jest.fn() as unknown as MediaFileStore['ensureMediaDirectory'],
    persistMediaFile,
    deleteMediaFile: jest.fn(async () => true),
  };
}

describe('capturePipeline (Test #7)', () => {
  let db: SQLiteDatabase;

  beforeEach(() => {
    db = createTestDb();
  });

  afterEach(async () => {
    await db.closeAsync();
  });

  it('writes captures, memories, and memories_fts atomically and enqueues only extract_capture when cloud consent is disabled', async () => {
    const mediaStore = createMockMediaStore();

    const result = await saveCaptureToLocalPipeline(
      db,
      {
        kind: 'text',
        rawText: 'Blue Bottle Coffee receipt $12.54 for client meeting',
        tags: ['coffee', 'receipt'],
        cloudSyncConsent: false,
        nowMs: 1_700_000_001_000,
      },
      { mediaStore },
    );

    expect(mediaStore.persistMediaFile).not.toHaveBeenCalled();
    expect(result.uiStatus).toBe('Captured');
    expect(result.persistedMedia).toBeNull();

    const savedCapture = getCaptureById(db, result.capture.id);
    expect(savedCapture).not.toBeNull();
    expect(savedCapture?.kind).toBe('text');
    expect(savedCapture?.processingStatus).toBe('pending');

    const savedMemory = getMemoryById(db, result.memory.id);
    expect(savedMemory).not.toBeNull();
    expect(savedMemory?.captureId).toBe(result.capture.id);

    // Verify FTS5 index was populated in the same transaction
    const ftsMatches = await searchMemoriesFts(db, 'Bottle');
    expect(ftsMatches).toHaveLength(1);
    expect(ftsMatches[0]?.memory.id).toBe(result.memory.id);

    // Verify only extract_capture is enqueued (no upload_aurx_doc without consent)
    expect(result.outboxItems).toHaveLength(1);
    expect(result.outboxItems[0]?.operationType).toBe('extract_capture');

    const outboxRows = listOutboxItems(db);
    expect(outboxRows).toHaveLength(1);
    expect(outboxRows[0]?.operationType).toBe('extract_capture');
    expect(outboxRows[0]?.entityId).toBe(result.capture.id);
  });

  it('persists media and enqueues upload_aurx_doc ONLY when cloudSyncConsent is true', async () => {
    const mediaStore = createMockMediaStore({
      uri: 'file:///documents/recall_media/abc123.pdf',
      fileName: 'abc123.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 4096,
      sha256Checksum: 'abc123',
    });

    const result = await saveCaptureToLocalPipeline(
      db,
      {
        kind: 'document',
        sourceUri: 'file:///cache/invoice.pdf',
        mimeType: 'application/pdf',
        originalFileName: 'invoice.pdf',
        cloudSyncConsent: true,
        nowMs: 1_700_000_002_000,
      },
      { mediaStore },
    );

    expect(mediaStore.persistMediaFile).toHaveBeenCalledTimes(1);
    expect(result.capture.localFileUri).toBe('file:///documents/recall_media/abc123.pdf');
    expect(result.capture.sha256Checksum).toBe('abc123');
    expect(result.capture.fileSizeBytes).toBe(4096);

    const ftsMatches = await searchMemoriesFts(db, 'invoice');
    expect(ftsMatches).toHaveLength(1);
    expect(ftsMatches[0]?.memory.id).toBe(result.memory.id);

    const outboxRows = listOutboxItems(db);
    expect(outboxRows).toHaveLength(2);
    const ops = outboxRows.map((row) => row.operationType).sort();
    expect(ops).toEqual(['extract_capture', 'upload_aurx_doc']);
    expect(outboxRows[0]?.idempotencyKey).not.toBe(outboxRows[1]?.idempotencyKey);
  });

  it('rolls back captures, memories, and outbox atomically if FTS5 insert fails', async () => {
    const originalRunAsync = db.runAsync.bind(db);
    const failingDb = Object.create(db) as SQLiteDatabase;
    failingDb.runAsync = async (source: string, ...params: unknown[]) => {
      if (source.includes('INSERT INTO memories_fts')) {
        throw new Error('Simulated FTS5 failure');
      }
      return originalRunAsync(source, ...(params as []));
    };

    await expect(
      saveCaptureToLocalPipeline(failingDb, {
        kind: 'text',
        rawText: 'Should roll back completely',
        cloudSyncConsent: true,
        nowMs: 1_700_000_003_000,
      }),
    ).rejects.toThrow('Simulated FTS5 failure');

    const capturesCount = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) as count FROM captures;',
    );
    const memoriesCount = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) as count FROM memories;',
    );
    const outboxCount = await db.getFirstAsync<{ count: number }>(
      'SELECT COUNT(*) as count FROM sync_outbox;',
    );

    expect(capturesCount?.count).toBe(0);
    expect(memoriesCount?.count).toBe(0);
    expect(outboxCount?.count).toBe(0);
  });

  it('rejects empty captures with neither text nor media URI', async () => {
    await expect(
      saveCaptureToLocalPipeline(db, {
        kind: 'text',
        rawText: '   ',
        sourceUri: null,
        cloudSyncConsent: false,
      }),
    ).rejects.toThrow('Capture requires either text content or a media file.');
  });

  it('maps capture processing status and HITL state to UI pills', () => {
    expect(getCaptureProcessingUiState('pending')).toBe('Captured');
    expect(getCaptureProcessingUiState('processing')).toBe('Processing');
    expect(getCaptureProcessingUiState('processed')).toBe('Organized');
    expect(getCaptureProcessingUiState('failed')).toBe('Action required');
    expect(getCaptureProcessingUiState('processed', true)).toBe('Action required');
  });
});
