import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import { createTestDb } from '@db/__tests__/testDbHarness';
import { createMemory } from '@db/repositories/memoryRepository';
import { useMemoryTimeline } from '@features/timeline/hooks/useMemoryTimeline';

let mockDb: SQLiteDatabase;

jest.mock('expo-sqlite', () => ({
  useSQLiteContext: () => mockDb,
}));

describe('useMemoryTimeline', () => {
  const fixedNow = Date.UTC(2026, 11, 15, 12, 0, 0);

  beforeEach(() => {
    mockDb = createTestDb();
  });

  afterEach(async () => {
    await mockDb.closeAsync();
  });

  it('returns empty state when no memories exist', async () => {
    const { result } = await renderHook(() =>
      useMemoryTimeline({ debounceMs: 0, nowMsProvider: () => fixedNow }),
    );

    await waitFor(() => {
      expect(result.current.state.status).toBe('empty');
    });
  });

  it('supports FTS5 BM25 search, category filters, and date range filters', async () => {
    await createMemory(mockDb, {
      title: 'Blue Bottle Espresso',
      summary: 'Coffee receipt $12.54',
      body: 'Ordered double espresso and croissant',
      category: 'expense',
      tags: ['coffee'],
      nowMs: fixedNow - 1_000,
    });
    await createMemory(mockDb, {
      title: 'App Architecture Idea',
      summary: 'Offline knowledge graph',
      body: 'Use memory_links for graph edges',
      category: 'note',
      tags: ['idea'],
      nowMs: fixedNow - 5 * 86_400_000,
    });
    await createMemory(mockDb, {
      title: 'Old Voice Memo',
      summary: 'Archived thoughts from last month',
      body: 'Voice transcript',
      category: 'voice',
      nowMs: fixedNow - 45 * 86_400_000,
    });

    const { result } = await renderHook(() =>
      useMemoryTimeline({ debounceMs: 0, nowMsProvider: () => fixedNow }),
    );

    await waitFor(() => {
      expect(result.current.state.status).toBe('success');
    });
    if (result.current.state.status === 'success') {
      expect(result.current.state.data).toHaveLength(3);
    }

    await act(async () => {
      result.current.setSearchQuery('espresso');
    });
    await waitFor(() => {
      expect(result.current.state.status).toBe('success');
      if (result.current.state.status === 'success') {
        expect(result.current.state.data).toHaveLength(1);
        expect(result.current.state.data[0]?.title).toBe('Blue Bottle Espresso');
      }
    });

    await act(async () => {
      result.current.setSearchQuery('');
      result.current.setCategoryFilter('ideas');
    });
    await waitFor(() => {
      expect(result.current.state.status).toBe('success');
      if (result.current.state.status === 'success') {
        expect(result.current.state.data).toHaveLength(1);
        expect(result.current.state.data[0]?.title).toBe('App Architecture Idea');
      }
    });

    await act(async () => {
      result.current.setCategoryFilter('other');
    });
    await waitFor(() => {
      expect(result.current.state.status).toBe('success');
      if (result.current.state.status === 'success') {
        expect(result.current.state.data[0]?.title).toBe('Old Voice Memo');
      }
    });

    await act(async () => {
      result.current.setCategoryFilter('all');
      result.current.setDateRange('7d');
    });
    await waitFor(() => {
      expect(result.current.state.status).toBe('success');
      if (result.current.state.status === 'success') {
        expect(result.current.state.data).toHaveLength(2);
      }
    });
  });
});
