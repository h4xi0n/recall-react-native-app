import React from 'react';
import { Provider } from 'react-redux';
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { SQLiteDatabase } from 'expo-sqlite';
import { ThemeProvider } from '@core/theme/ThemeContext';
import { createTestDb } from '@db/__tests__/testDbHarness';
import {
  listAgentStepsByMessage,
  listCitationsByMessage,
  listMessagesBySession,
} from '@db/repositories/chatRepository';
import {
  createExpense,
  createReminder,
  getExpenseById,
  getReminderById,
  listEvents,
} from '@db/repositories/extractionRepository';
import { createMemory } from '@db/repositories/memoryRepository';
import { listOutboxItems } from '@db/repositories/outboxRepository';
import { HitlApprovalCard } from '@features/chat/components/HitlApprovalCard';
import { parseInlineMarkdown } from '@features/chat/components/ChatBubble';
import {
  evaluateHitlCardsForContext,
  executeHitlCardAction,
  useChatSession,
} from '@features/chat/hooks/useChatSession';
import { HitlApprovalCardSchema, type SSEEvent } from '@services/ai/schemas';
import { AiServiceError, type IAiService } from '@services/ai/types';
import { createAppStore } from '@store/index';

let mockDb: SQLiteDatabase;

jest.mock('expo-sqlite', () => ({
  useSQLiteContext: () => mockDb,
}));

function createWrapper(preloaded?: {
  mode?: 'mock' | 'aurx';
  isOnline?: boolean;
}) {
  const store = createAppStore({
    auth: {
      mode: preloaded?.mode ?? 'mock',
      connectionStatus: 'connected',
      baseUrl: preloaded?.mode === 'aurx' ? 'https://aurx.example.com' : null,
      orgId: null,
      projectId: null,
      cloudSyncConsent: true,
      lastError: null,
    },
    sync: {
      isOnline: preloaded?.isOnline ?? true,
      pendingCount: 0,
      deadLetterCount: 0,
      isSyncing: false,
      lastSyncAt: null,
      lastSyncError: null,
    },
  });

  return {
    store,
    Wrapper: function Wrapper({ children }: { children: React.ReactNode }) {
      return React.createElement(Provider, { store, children });
    },
  };
}

async function renderWithUiProviders(ui: React.ReactElement) {
  return render(
    React.createElement(
      SafeAreaProvider,
      {
        initialMetrics: {
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 44, left: 0, right: 0, bottom: 34 },
        },
      },
      React.createElement(ThemeProvider, null, ui),
    ),
  );
}

describe('useChatSession & HitlApprovalCard (Test #12)', () => {
  beforeEach(() => {
    mockDb = createTestDb();
  });

  afterEach(async () => {
    try {
      await mockDb.closeAsync();
    } catch {
      // Already closed
    }
  });

  it('Tier 3 (MockAiAdapter): creates session, streams tokens, and persists messages/steps/citations', async () => {
    const fixedNow = Date.UTC(2026, 11, 15, 10, 0, 0);
    await createMemory(mockDb, {
      title: 'Blue Bottle Coffee Receipt',
      summary: 'Coffee and pastry for $12.54',
      body: 'Blue Bottle Coffee latte and croissant $12.54',
      category: 'expense',
      tags: ['coffee'],
      nowMs: fixedNow,
    });

    const { Wrapper } = createWrapper({ mode: 'mock', isOnline: true });

    const { result } = await renderHook(
      () => useChatSession({ nowMsProvider: () => fixedNow }),
      { wrapper: Wrapper },
    );

    await waitFor(() => {
      expect(result.current.state.status).toBe('success');
    });

    const sessionId = result.current.activeSessionId;
    expect(sessionId).toBeTruthy();

    await act(async () => {
      await result.current.sendMessage('coffee');
    });

    await waitFor(() => {
      expect(result.current.streamStatus).toBe('complete');
    });

    const messages = listMessagesBySession(mockDb, sessionId!);
    expect(messages).toHaveLength(2);
    expect(messages[0]?.role).toBe('user');
    expect(messages[0]?.content).toBe('coffee');
    expect(messages[1]?.role).toBe('assistant');
    expect(messages[1]?.status).toBe('complete');
    expect(messages[1]?.content.length).toBeGreaterThan(0);

    const steps = listAgentStepsByMessage(mockDb, messages[1]!.id);
    expect(steps.length).toBeGreaterThan(0);

    const citations = listCitationsByMessage(mockDb, messages[1]!.id);
    expect(citations.length).toBeGreaterThan(0);
    expect(citations[0]?.memoryId).toBeTruthy();
  });

  it('Tier 1 -> Tier 2: routes to memories_fts Offline Local Match when aurx mode is offline', async () => {
    const fixedNow = Date.UTC(2026, 11, 15, 11, 0, 0);
    const memory = await createMemory(mockDb, {
      title: 'AWS Q4 Invoice',
      summary: 'Submit AWS Q4 invoice before Friday',
      body: 'Submit AWS Q4 invoice before Friday 5pm',
      category: 'reminder',
      nowMs: fixedNow,
    });

    const streamSpy = jest.fn();
    const fakeAurxService: IAiService = {
      mode: 'aurx',
      checkHealth: jest.fn(),
      streamChat: streamSpy,
      uploadDocument: jest.fn(),
      deleteDocument: jest.fn(),
      extractCaptureInsights: jest.fn(),
    };

    const { Wrapper } = createWrapper({ mode: 'aurx', isOnline: false });

    const { result } = await renderHook(
      () =>
        useChatSession({
          aiServiceOverride: fakeAurxService,
          nowMsProvider: () => fixedNow,
        }),
      { wrapper: Wrapper },
    );

    await waitFor(() => {
      expect(result.current.state.status).toBe('success');
    });

    await act(async () => {
      await result.current.sendMessage('AWS invoice');
    });

    expect(streamSpy).not.toHaveBeenCalled();

    if (result.current.state.status !== 'success') {
      throw new Error('Expected success state');
    }
    const assistantEntry = result.current.state.data.messages.find(
      (m) => m.message.role === 'assistant',
    );
    expect(assistantEntry?.isOfflineFallback).toBe(true);
    expect(assistantEntry?.message.content).toContain('Offline Local Match');
    expect(assistantEntry?.citations[0]?.memoryId).toBe(memory.id);
    expect(assistantEntry?.citations[0]?.epistemicTier).toBe('unknown');
  });

  it('Tier 1 -> Tier 2: cascades to memories_fts when AurxAiAdapter emits retrieval_empty or times out', async () => {
    const fixedNow = Date.UTC(2026, 11, 15, 12, 0, 0);
    const memory = await createMemory(mockDb, {
      title: 'Passport Renewal',
      summary: 'Renew passport next month',
      body: 'Renew passport before travel',
      category: 'note',
      nowMs: fixedNow,
    });

    const emptyRetrievalService: IAiService = {
      mode: 'aurx',
      checkHealth: jest.fn(),
      async *streamChat(): AsyncIterable<SSEEvent> {
        yield {
          type: 'step',
          data: { stepType: 'retrieval', label: 'Searching aurx.ai' },
        };
        yield {
          type: 'retrieval_empty',
          data: { reason: 'no_chunks_above_min_score' },
        };
        yield { type: 'done', data: {} };
      },
      uploadDocument: jest.fn(),
      deleteDocument: jest.fn(),
      extractCaptureInsights: jest.fn(),
    };

    const { Wrapper } = createWrapper({ mode: 'aurx', isOnline: true });

    const { result } = await renderHook(
      () =>
        useChatSession({
          aiServiceOverride: emptyRetrievalService,
          nowMsProvider: () => fixedNow,
        }),
      { wrapper: Wrapper },
    );

    await waitFor(() => {
      expect(result.current.state.status).toBe('success');
    });

    await act(async () => {
      await result.current.sendMessage('passport');
    });

    if (result.current.state.status !== 'success') {
      throw new Error('Expected success state');
    }
    const assistantEntry = result.current.state.data.messages.find(
      (m) => m.message.role === 'assistant',
    );
    expect(assistantEntry?.message.retrievalEmpty).toBe(1);
    expect(assistantEntry?.isOfflineFallback).toBe(true);
    expect(assistantEntry?.citations[0]?.memoryId).toBe(memory.id);

    const timeoutService: IAiService = {
      mode: 'aurx',
      checkHealth: jest.fn(),
      // eslint-disable-next-line require-yield
      async *streamChat(): AsyncIterable<SSEEvent> {
        throw new AiServiceError('Request timed out', {
          code: 'TIMEOUT',
          recoverable: true,
        });
      },
      uploadDocument: jest.fn(),
      deleteDocument: jest.fn(),
      extractCaptureInsights: jest.fn(),
    };

    const { result: timeoutResult } = await renderHook(
      () =>
        useChatSession({
          aiServiceOverride: timeoutService,
          nowMsProvider: () => fixedNow,
        }),
      { wrapper: Wrapper },
    );

    await waitFor(() => {
      expect(timeoutResult.current.state.status).toBe('success');
    });

    await act(async () => {
      await timeoutResult.current.sendMessage('passport');
    });

    if (timeoutResult.current.state.status !== 'success') {
      throw new Error('Expected success state');
    }
    const timeoutMsg = timeoutResult.current.state.data.messages.find(
      (m) => m.message.role === 'assistant',
    );
    expect(timeoutMsg?.isOfflineFallback).toBe(true);
    expect(timeoutMsg?.message.content).toContain('Offline Local Match');
  });

  it('cancels active SSE stream via AbortController on stopStreaming', async () => {
    let observedAborted = false;
    const slowService: IAiService = {
      mode: 'mock',
      checkHealth: jest.fn(),
      async *streamChat(_req, signal): AsyncIterable<SSEEvent> {
        yield { type: 'token', data: { delta: 'Partial ' } };
        await new Promise<void>((resolve) => {
          signal?.addEventListener('abort', () => {
            observedAborted = true;
            resolve();
          });
        });
        yield { type: 'token', data: { delta: 'ShouldNotAppear' } };
        yield { type: 'done', data: {} };
      },
      uploadDocument: jest.fn(),
      deleteDocument: jest.fn(),
      extractCaptureInsights: jest.fn(),
    };

    const { Wrapper } = createWrapper({ mode: 'mock', isOnline: true });
    const { result } = await renderHook(
      () => useChatSession({ aiServiceOverride: slowService }),
      { wrapper: Wrapper },
    );

    await waitFor(() => {
      expect(result.current.state.status).toBe('success');
    });

    const sendPromise = result.current.sendMessage('test cancel');

    await waitFor(() => {
      expect(result.current.streamingContent).toContain('Partial');
    });

    await act(async () => {
      result.current.stopStreaming();
      await sendPromise;
    });

    expect(observedAborted).toBe(true);
    const dbMessages = listMessagesBySession(
      mockDb,
      result.current.activeSessionId!,
    );
    const dbAssistant = dbMessages.find((m) => m.role === 'assistant');
    expect(dbAssistant?.content).toContain('Partial');
    expect(dbAssistant?.content).not.toContain('ShouldNotAppear');
  });

  it('gates verify_expense (< 0.75 confidence), upload_aurx_doc, delete_aurx_doc, schedule_reminder_notification, and create_calendar_event via HitlApprovalCardSchema', async () => {
    const fixedNow = Date.UTC(2026, 11, 15, 13, 0, 0);
    const memory = await createMemory(mockDb, {
      title: 'Blurry Taxi Receipt',
      summary: 'Taxi $24.00',
      body: 'Taxi $24.00',
      category: 'expense',
      nowMs: fixedNow,
    });

    const lowConfExpense = createExpense(mockDb, {
      memoryId: memory.id,
      merchant: 'City Cab',
      amountMinor: 2400,
      currency: 'USD',
      category: 'travel',
      transactionAt: fixedNow,
      confidence: 0.749,
      isVerified: false,
      nowMs: fixedNow,
    });

    const highConfExpense = createExpense(mockDb, {
      memoryId: memory.id,
      merchant: 'Verified Cafe',
      amountMinor: 500,
      currency: 'USD',
      category: 'food',
      transactionAt: fixedNow,
      confidence: 0.75,
      isVerified: false,
      nowMs: fixedNow,
    });

    const reminder = createReminder(mockDb, {
      memoryId: memory.id,
      title: 'Pay cab receipt',
      dueAt: fixedNow + 3600_000,
      priority: 'high',
      nowMs: fixedNow,
    });

    const expenseCards = evaluateHitlCardsForContext(
      mockDb,
      'check taxi expense',
      [{ memoryId: memory.id }],
    );
    expect(expenseCards).toHaveLength(1);
    expect(expenseCards[0]?.action_type).toBe('verify_expense');
    expect(expenseCards[0]?.target_entity_id).toBe(lowConfExpense.id);
    expect(expenseCards[0]?.requires_explicit_confirm).toBe(true);
    expect(HitlApprovalCardSchema.safeParse(expenseCards[0]).success).toBe(true);
    expect(
      expenseCards.some((c) => c.target_entity_id === highConfExpense.id),
    ).toBe(false);

    const uploadCards = evaluateHitlCardsForContext(
      mockDb,
      'upload this memory to aurx cloud',
      [{ memoryId: memory.id }],
    );
    expect(uploadCards.some((c) => c.action_type === 'upload_aurx_doc')).toBe(
      true,
    );

    const deleteCards = evaluateHitlCardsForContext(
      mockDb,
      'delete this doc from aurx cloud',
      [{ memoryId: memory.id }],
    );
    const deleteCard = deleteCards.find((c) => c.action_type === 'delete_aurx_doc');
    expect(deleteCard?.risk_level).toBe('high');
    expect(deleteCard?.requires_explicit_confirm).toBe(true);

    const notifCards = evaluateHitlCardsForContext(
      mockDb,
      'schedule notification for my reminder',
      [{ memoryId: memory.id }],
    );
    expect(
      notifCards.some(
        (c) =>
          c.action_type === 'schedule_reminder_notification' &&
          c.target_entity_id === reminder.id,
      ),
    ).toBe(true);

    const eventCards = evaluateHitlCardsForContext(
      mockDb,
      'create calendar event for team sync',
      [{ memoryId: memory.id }],
    );
    expect(
      eventCards.some((c) => c.action_type === 'create_calendar_event'),
    ).toBe(true);

    // Execute actions and verify SQLite state mutations
    await executeHitlCardAction(mockDb, expenseCards[0]!, [
      { key: 'merchant', value: 'Yellow Cab Co' },
      { key: 'amount_minor', value: '2500' },
      { key: 'currency', value: 'USD' },
      { key: 'category', value: 'travel' },
    ]);
    const verified = getExpenseById(mockDb, lowConfExpense.id);
    expect(verified?.isVerified).toBe(1);
    expect(verified?.merchant).toBe('Yellow Cab Co');
    expect(verified?.amountMinor).toBe(2500);

    const uploadCard = uploadCards.find((c) => c.action_type === 'upload_aurx_doc')!;
    await executeHitlCardAction(mockDb, uploadCard);
    const outbox = listOutboxItems(mockDb);
    expect(outbox.some((item) => item.operationType === 'upload_aurx_doc')).toBe(
      true,
    );

    const notifCard = notifCards.find(
      (c) => c.action_type === 'schedule_reminder_notification',
    )!;
    await executeHitlCardAction(mockDb, notifCard);
    const updatedReminder = getReminderById(mockDb, reminder.id);
    expect(updatedReminder?.localNotificationId).toBeTruthy();

    const eventCard = eventCards.find(
      (c) => c.action_type === 'create_calendar_event',
    )!;
    await executeHitlCardAction(mockDb, eventCard);
    expect(listEvents(mockDb)).toHaveLength(1);
  });

  it('HitlApprovalCard renders Approve, Edit, and Dismiss controls', async () => {
    const onApprove = jest.fn();
    const onDismiss = jest.fn();
    const card = HitlApprovalCardSchema.parse({
      approval_id: '11111111-1111-4111-8111-111111111111',
      action_type: 'verify_expense',
      title: 'Verify Low-Confidence Expense',
      summary: 'Confirm City Cab ($24.00)',
      risk_level: 'low',
      target_entity_id: '22222222-2222-4222-8222-222222222222',
      payload_preview: {
        label: 'Expense Details',
        fields: [{ key: 'merchant', value: 'City Cab' }],
      },
      requires_explicit_confirm: true,
    });

    await renderWithUiProviders(
      React.createElement(HitlApprovalCard, {
        card,
        status: 'pending',
        onApprove,
        onDismiss,
      }),
    );

    expect(screen.getByText('Verify Low-Confidence Expense')).toBeTruthy();

    await fireEvent.press(screen.getByTestId(`hitl-edit-${card.approval_id}`));
    const input = await screen.findByTestId('hitl-edit-input-merchant');
    await fireEvent.changeText(input, 'Yellow Cab');
    await fireEvent.press(screen.getByTestId(`hitl-approve-${card.approval_id}`));

    expect(onApprove).toHaveBeenCalledWith(card.approval_id, [
      { key: 'merchant', value: 'Yellow Cab' },
    ]);

    await fireEvent.press(screen.getByTestId(`hitl-dismiss-${card.approval_id}`));
    expect(onDismiss).toHaveBeenCalledWith(card.approval_id);
  });

  it('HitlApprovalCard transitions from an invalid card to a valid card without throwing a Rules of Hooks error', async () => {
    const onApprove = jest.fn();
    const onDismiss = jest.fn();
    const invalidCard = {
      approval_id: 'not-a-uuid',
      action_type: 'verify_expense',
      title: 'Invalid Card',
      summary: 'Invalid',
      risk_level: 'low',
      target_entity_id: 'not-a-uuid',
      payload_preview: {
        label: 'Expense Details',
        fields: [{ key: 'merchant', value: 'City Cab' }],
      },
      requires_explicit_confirm: true,
    } as unknown as Parameters<typeof HitlApprovalCard>[0]['card'];

    const validCard = HitlApprovalCardSchema.parse({
      approval_id: '11111111-1111-4111-8111-111111111111',
      action_type: 'verify_expense',
      title: 'Valid Card After Transition',
      summary: 'Confirm City Cab ($24.00)',
      risk_level: 'medium',
      target_entity_id: '22222222-2222-4222-8222-222222222222',
      payload_preview: {
        label: 'Expense Details',
        fields: [{ key: 'merchant', value: 'City Cab' }],
      },
      requires_explicit_confirm: true,
    });

    const view = await renderWithUiProviders(
      React.createElement(HitlApprovalCard, {
        card: invalidCard,
        status: 'pending',
        onApprove,
        onDismiss,
      }),
    );

    expect(screen.queryByText('Invalid Card')).toBeNull();

    view.rerender(
      React.createElement(
        SafeAreaProvider,
        {
          initialMetrics: {
            frame: { x: 0, y: 0, width: 390, height: 844 },
            insets: { top: 44, left: 0, right: 0, bottom: 34 },
          },
        },
        React.createElement(
          ThemeProvider,
          null,
          React.createElement(HitlApprovalCard, {
            card: validCard,
            status: 'pending',
            onApprove,
            onDismiss,
          }),
        ),
      ),
    );

    expect(await screen.findByText('Valid Card After Transition')).toBeTruthy();
  });

  it('parseInlineMarkdown parses bold, italic, inline code, and links', () => {
    const segments = parseInlineMarkdown(
      '**Bold** *italic* `code` [link](https://example.com)',
    );
    expect(segments.map((s) => s.type)).toEqual([
      'bold',
      'text',
      'italic',
      'text',
      'code',
      'text',
      'link',
    ]);
  });
});
