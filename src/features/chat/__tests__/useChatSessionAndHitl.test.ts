import { createTestDb, seedMemoryFixture } from '@db/__tests__/testDbHarness';
import {
  createReminder,
  getReminderById,
  listEvents,
} from '@db/repositories/extractionRepository';
import { saveCaptureToLocalPipeline } from '@features/capture/services/capturePipeline';
import type { IAiService, SSEEvent } from '@services/ai/types';
import {
  createHitlApprovalCard,
  executeChatTurnWithRouting,
  executeHitlApproval,
  shouldRequireExplicitHitl,
} from '../hooks/useChatSession';

describe('useChatSession routing & HITL gating', () => {
  let db: ReturnType<typeof createTestDb>;

  beforeEach(() => {
    db = createTestDb();
  });

  afterEach(() => {
    db.closeSync();
  });

  it('enforces explicit HITL confirmation for high-risk actions and low-confidence expenses', () => {
    expect(shouldRequireExplicitHitl('verify_expense', 0.749)).toBe(true);
    expect(shouldRequireExplicitHitl('verify_expense', 0.75)).toBe(false);
    expect(shouldRequireExplicitHitl('upload_aurx_doc')).toBe(true);
    expect(shouldRequireExplicitHitl('delete_aurx_doc')).toBe(true);
    expect(shouldRequireExplicitHitl('schedule_reminder_notification')).toBe(true);
    expect(shouldRequireExplicitHitl('create_calendar_event')).toBe(true);

    const card = createHitlApprovalCard({
      actionType: 'delete_aurx_doc',
      title: 'Delete Cloud Document',
      summary: 'Remove synced document from aurx.ai',
      targetEntityId: 'doc-123',
      fields: [{ key: 'Document ID', value: 'doc-123' }],
    });
    expect(card.risk_level).toBe('high');
    expect(card.requires_explicit_confirm).toBe(true);
  });

  it('falls back to local SQLite FTS5 when aurx mode is offline or retrieval_empty', async () => {
    await seedMemoryFixture(db, {
      title: 'Blue Bottle Coffee Receipt',
      summary: 'Spent $12.54 on latte and croissant',
      body: 'Blue Bottle Coffee latte croissant $12.54',
      category: 'expense',
    });

    const failingAurxService: IAiService = {
      mode: 'aurx',
      checkHealth: async () => ({ ok: true }),
      async *streamChat(): AsyncIterable<SSEEvent> {
        yield { type: 'retrieval_empty', data: { reason: 'no_chunks' } };
        yield { type: 'done', data: {} };
      },
      uploadDocument: async () => ({ id: '1', filename: 'a.txt' }),
      deleteDocument: async () => undefined,
      extractCaptureInsights: async () => {
        throw new Error('unused');
      },
    };

    const offlineResult = await executeChatTurnWithRouting({
      db,
      aiService: failingAurxService,
      isOnline: false,
      sessionId: 'sess-1',
      message: 'Blue Bottle',
      history: [],
    });

    expect(offlineResult.isOfflineFallback).toBe(true);
    expect(offlineResult.content).toContain('Offline Local Match');
    expect(offlineResult.citations.length).toBeGreaterThanOrEqual(1);

    const streamedFallbackTokens: string[] = [];
    const emptyFallbackResult = await executeChatTurnWithRouting({
      db,
      aiService: failingAurxService,
      isOnline: true,
      sessionId: 'sess-1',
      message: 'Blue Bottle',
      history: [],
      onToken: (delta) => streamedFallbackTokens.push(delta),
    });

    expect(emptyFallbackResult.isOfflineFallback).toBe(true);
    expect(emptyFallbackResult.citations[0]?.epistemicTier).toBe('unknown');
    expect(streamedFallbackTokens.join('')).toContain('Offline Local Match');
  });

  it('executes HITL approvals for schedule_reminder_notification and create_calendar_event', async () => {
    const memory = await seedMemoryFixture(db, {
      title: 'Team Sync',
      summary: 'Follow up with design team',
      body: 'Schedule reminder and calendar event for Team Sync',
      category: 'reminder',
    });

    const reminder = createReminder(db, {
      memoryId: memory.id,
      title: 'Ping design team',
      dueAt: Date.UTC(2026, 11, 20, 14, 0, 0),
    });

    const reminderCard = createHitlApprovalCard({
      actionType: 'schedule_reminder_notification',
      title: 'Schedule Reminder',
      summary: 'Schedule local notification for Team Sync',
      targetEntityId: reminder.id,
      fields: [
        { key: 'title', value: 'Ping design team' },
        { key: 'dueAt', value: '2026-12-20T15:00:00.000Z' },
      ],
    });

    const mockSchedule = jest.fn(async () => ({
      status: 'scheduled' as const,
      notificationId: 'notif-123',
    }));

    await executeHitlApproval({
      db,
      card: reminderCard,
      scheduleNotification: mockSchedule,
    });

    expect(mockSchedule).toHaveBeenCalledTimes(1);
    expect(getReminderById(db, reminder.id)?.localNotificationId).toBe('notif-123');

    await expect(
      executeHitlApproval({
        db,
        card: reminderCard,
        scheduleNotification: async () => ({ status: 'denied' }),
      }),
    ).rejects.toThrow(/permission denied/i);

    const eventCard = createHitlApprovalCard({
      actionType: 'create_calendar_event',
      title: 'Add Calendar Event',
      summary: 'Create Team Sync event',
      targetEntityId: memory.id,
      fields: [
        { key: 'title', value: 'Team Sync' },
        { key: 'startAt', value: '2026-12-21T10:00:00.000Z' },
        { key: 'location', value: 'Conference Room A' },
      ],
    });

    await executeHitlApproval({ db, card: eventCard });
    const events = listEvents(db);
    expect(events).toHaveLength(1);
    expect(events[0]?.title).toBe('Team Sync');
    expect(events[0]?.location).toBe('Conference Room A');

    const badEventCard = createHitlApprovalCard({
      actionType: 'create_calendar_event',
      title: 'Bad Event',
      summary: 'Missing valid date',
      targetEntityId: memory.id,
      fields: [{ key: 'startAt', value: 'not-a-date' }],
    });
    await expect(executeHitlApproval({ db, card: badEventCard })).rejects.toThrow(
      /valid event start date/i,
    );
  });

  it('computes sha256Checksum for text-only captures in capturePipeline', async () => {
    const result = await saveCaptureToLocalPipeline(db, {
      kind: 'text',
      rawText: 'Deterministic text capture checksum check',
      cloudSyncConsent: false,
    });

    expect(result.capture.sha256Checksum).toBeTruthy();
    expect(result.capture.sha256Checksum?.length).toBeGreaterThanOrEqual(32);
  });
});
