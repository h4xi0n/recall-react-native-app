import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import { createTestDb } from '@db/__tests__/testDbHarness';
import { createCapture } from '@db/repositories/captureRepository';
import { createExpense, createReminder } from '@db/repositories/extractionRepository';
import { createMemory, getMemoryById } from '@db/repositories/memoryRepository';
import { listOutboxItems } from '@db/repositories/outboxRepository';
import { useMemoryDetail } from '@features/timeline/hooks/useMemoryDetail';

let mockDb: SQLiteDatabase;

jest.mock('expo-sqlite', () => ({
  useSQLiteContext: () => mockDb,
}));

describe('useMemoryDetail', () => {
  beforeEach(() => {
    mockDb = createTestDb();
  });

  afterEach(async () => {
    await mockDb.closeAsync();
  });

  it('loads memory with capture, extractions, and supports edit, link/unlink, and synced delete outbox enqueue', async () => {
    const capture = createCapture(mockDb, {
      kind: 'image',
      rawText: 'Receipt $12.54',
      mimeType: 'image/jpeg',
    });
    const memory = await createMemory(mockDb, {
      captureId: capture.id,
      title: 'Coffee Receipt',
      summary: 'Blue Bottle Coffee',
      body: 'Receipt $12.54',
      category: 'expense',
      tags: ['coffee'],
      aurxDocumentId: 'aurx-doc-123',
    });
    const otherMemory = await createMemory(mockDb, {
      title: 'Morning Walk',
      summary: 'Walked to cafe',
      body: 'Walked to cafe',
      category: 'note',
    });
    createExpense(mockDb, {
      memoryId: memory.id,
      merchant: 'Blue Bottle',
      amountMinor: 1254,
      currency: 'USD',
      transactionAt: Date.now(),
    });
    createReminder(mockDb, {
      memoryId: memory.id,
      title: 'Expense report',
    });

    const { result } = await renderHook(() => useMemoryDetail(memory.id));

    await waitFor(() => {
      expect(result.current.state.status).toBe('success');
    });

    if (result.current.state.status !== 'success') {
      throw new Error('Expected success');
    }

    expect(result.current.state.data.capture?.id).toBe(capture.id);
    expect(result.current.state.data.expenses).toHaveLength(1);
    expect(result.current.state.data.reminders).toHaveLength(1);
    expect(result.current.state.data.linkCandidates).toHaveLength(1);

    await act(async () => {
      await result.current.editMemory({
        title: 'Blue Bottle Espresso',
        tags: ['coffee', 'work'],
      });
    });
    expect(getMemoryById(mockDb, memory.id)?.title).toBe('Blue Bottle Espresso');

    await act(async () => {
      await result.current.linkRelatedMemory(otherMemory.id, 'related_to');
    });
    if (result.current.state.status === 'success') {
      expect(result.current.state.data.relatedMemories).toHaveLength(1);
    }

    await act(async () => {
      await result.current.unlinkRelatedMemory(otherMemory.id, 'related_to', 'outgoing');
    });
    if (result.current.state.status === 'success') {
      expect(result.current.state.data.relatedMemories).toHaveLength(0);
    }

    await act(async () => {
      const deleted = await result.current.deleteCurrentMemory();
      expect(deleted).toBe(true);
    });

    expect(getMemoryById(mockDb, memory.id)).toBeNull();
    const outbox = listOutboxItems(mockDb);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]?.operationType).toBe('delete_aurx_doc');
    expect(outbox[0]?.entityId).toBe(memory.id);
  });
});
