import { createTestDb, seedMemoryFixture } from '@db/__tests__/testDbHarness';
import type { IAiService, SSEEvent } from '@services/ai/types';
import {
  createHitlApprovalCard,
  executeChatTurnWithRouting,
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

    const emptyFallbackResult = await executeChatTurnWithRouting({
      db,
      aiService: failingAurxService,
      isOnline: true,
      sessionId: 'sess-1',
      message: 'Blue Bottle',
      history: [],
    });

    expect(emptyFallbackResult.isOfflineFallback).toBe(true);
    expect(emptyFallbackResult.citations[0]?.epistemicTier).toBe('unknown');
  });
});
