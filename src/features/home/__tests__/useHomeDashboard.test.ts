import React from 'react';
import { Provider } from 'react-redux';
import { renderHook, waitFor } from '@testing-library/react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import { createTestDb } from '@db/__tests__/testDbHarness';
import { createEvent, createReminder } from '@db/repositories/extractionRepository';
import { createMemory } from '@db/repositories/memoryRepository';
import { enqueueOutbox } from '@db/repositories/outboxRepository';
import { useHomeDashboard } from '@features/home/hooks/useHomeDashboard';
import { createAppStore } from '@store/index';

let mockDb: SQLiteDatabase;

jest.mock('expo-sqlite', () => ({
  useSQLiteContext: () => mockDb,
}));

function createWrapper() {
  const store = createAppStore();
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return React.createElement(Provider, { store, children });
  };
}

describe('useHomeDashboard', () => {
  beforeEach(() => {
    mockDb = createTestDb();
  });

  afterEach(async () => {
    try {
      await mockDb.closeAsync();
    } catch {
      // Already closed in error-path test.
    }
  });

  it('transitions to empty when there are no memories, reminders, or events', async () => {
    const { result } = await renderHook(() => useHomeDashboard(), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.state.status).toBe('empty');
    });
  });

  it('transitions to success with recent memories, upcoming reminders, daily summary, and outbox count', async () => {
    const fixedNow = Date.UTC(2026, 11, 15, 10, 0, 0);
    const memory = await createMemory(mockDb, {
      title: 'Team Standup Notes',
      summary: 'Discussed M4 timeline and offline search',
      body: 'Discussed M4 timeline and offline search',
      category: 'note',
      nowMs: fixedNow,
    });
    createReminder(mockDb, {
      memoryId: memory.id,
      title: 'Review PR #42',
      dueAt: fixedNow + 3_600_000,
      priority: 'high',
      nowMs: fixedNow,
    });
    createEvent(mockDb, {
      memoryId: memory.id,
      title: 'Design Sync',
      startAt: fixedNow + 1_800_000,
      nowMs: fixedNow,
    });
    await enqueueOutbox(mockDb, {
      operationType: 'extract_capture',
      entityTable: 'captures',
      entityId: 'cap-home-1',
      payload: { captureId: 'cap-home-1' },
      nowMs: fixedNow,
    });

    const { result } = await renderHook(() => useHomeDashboard(() => fixedNow), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.state.status).toBe('success');
    });

    if (result.current.state.status !== 'success') {
      throw new Error('Expected success state');
    }

    expect(result.current.state.data.recentMemories).toHaveLength(1);
    expect(result.current.state.data.upcomingReminders).toHaveLength(1);
    expect(result.current.state.data.todayEvents).toHaveLength(1);
    expect(result.current.state.data.dailySummary.pendingReminderCount).toBe(1);
    expect(result.current.syncSummary.pendingCount).toBe(1);
  });

  it('transitions to error when SQLite query throws', async () => {
    await mockDb.closeAsync();

    const { result } = await renderHook(() => useHomeDashboard(), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.state.status).toBe('error');
    });

    if (result.current.state.status === 'error') {
      expect(result.current.state.error.code).toBe('HOME_DASHBOARD_LOAD_ERROR');
    }
  });
});
