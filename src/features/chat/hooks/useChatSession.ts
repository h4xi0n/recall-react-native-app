import { useCallback, useEffect, useRef, useState } from 'react';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import {
  type AsyncState,
  errorState,
  loadingState,
  successState,
  toAppError,
} from '@core/utils/asyncState';
import { generateUuidV4 } from '@core/utils/uuid';
import {
  createMessage,
  createSession,
  deleteSession as deleteSessionRow,
  getSessionById,
  listAgentStepsByMessage,
  listCitationsByMessage,
  listMessagesBySession,
  listSessions,
  saveAgentSteps,
  saveCitations,
  updateMessageContentAndStatus,
  type AgentStepType,
  type EpistemicTier,
  type SaveAgentStepInput,
  type SaveCitationInput,
} from '@db/repositories/chatRepository';
import {
  createEvent,
  getExpenseById,
  getReminderById,
  listExpensesByMemoryId,
  listReminders,
  updateReminderStatus,
  verifyExpense,
  type ExpenseCategory,
} from '@db/repositories/extractionRepository';
import {
  listMemories,
  searchMemoriesFts,
} from '@db/repositories/memoryRepository';
import { enqueueOutbox } from '@db/repositories/outboxRepository';
import type {
  ChatAgentStepRow,
  ChatCitationRow,
  ChatMessageRow,
  ChatSessionRow,
} from '@db/schema';
import { createAiService } from '@services/ai/aiServiceFactory';
import {
  HitlApprovalCardSchema,
  type Citation,
  type HitlApprovalCard,
} from '@services/ai/schemas';
import type { AiServiceMode, IAiService } from '@services/ai/types';
import { getCredentials } from '@services/storage/secureCredentials';
import { useAppDispatch, useAppSelector, type AppDispatch } from '@store/index';
import {
  addAgentStep,
  appendTokenDelta,
  completeStreaming,
  failStreaming,
  markRetrievalEmpty,
  resetStreamBuffer,
  startStreaming,
} from '@store/slices/chatSlice';

export interface ChatMessageWithMeta {
  readonly message: ChatMessageRow;
  readonly citations: readonly ChatCitationRow[];
  readonly steps: readonly ChatAgentStepRow[];
  readonly isOfflineFallback: boolean;
}

export type HitlCardResolutionStatus = 'pending' | 'approved' | 'dismissed';

export interface HitlPayloadField {
  readonly key: string;
  readonly value: string;
}

export interface HitlCardState {
  readonly card: HitlApprovalCard;
  readonly status: HitlCardResolutionStatus;
  readonly editedFields?: readonly HitlPayloadField[];
  readonly errorMessage?: string | null;
}

export interface ChatSessionData {
  readonly sessions: readonly ChatSessionRow[];
  readonly activeSession: ChatSessionRow | null;
  readonly messages: readonly ChatMessageWithMeta[];
  readonly hitlCards: readonly HitlCardState[];
  readonly suggestedFollowUps: readonly string[];
}

export interface UseChatSessionOptions {
  readonly initialSessionId?: string;
  readonly dbOverride?: SQLiteDatabase;
  readonly aiServiceOverride?: IAiService;
  readonly nowMsProvider?: () => number;
}

export interface UseChatSessionResult {
  readonly state: AsyncState<ChatSessionData>;
  readonly activeSessionId: string | null;
  readonly streamStatus: 'idle' | 'streaming' | 'complete' | 'error';
  readonly streamingContent: string;
  readonly activeSteps: readonly {
    readonly id: string;
    readonly stepType: AgentStepType;
    readonly label: string;
  }[];
  readonly retrievalEmpty: boolean;
  readonly streamError: string | null;
  readonly sendMessage: (text: string) => Promise<void>;
  readonly stopStreaming: () => void;
  readonly selectSession: (sessionId: string) => Promise<void>;
  readonly startNewSession: (title?: string) => Promise<ChatSessionRow>;
  readonly removeSession: (sessionId: string) => Promise<void>;
  readonly approveHitlCard: (
    approvalId: string,
    editedFields?: readonly HitlPayloadField[],
  ) => Promise<void>;
  readonly dismissHitlCard: (approvalId: string) => void;
  readonly refresh: () => Promise<void>;
}

const MAX_HISTORY_TURNS = 20;
const EXPENSE_VERIFY_CONFIDENCE_THRESHOLD = 0.75;

function isAbortError(error: unknown): boolean {
  if (error instanceof Error && error.name === 'AbortError') {
    return true;
  }
  return false;
}

export async function buildOfflineLocalFallback(
  sqlite: SQLiteDatabase,
  query: string,
): Promise<{
  content: string;
  citations: SaveCitationInput[];
  steps: SaveAgentStepInput[];
}> {
  const matches = await searchMemoriesFts(sqlite, query, { limit: 6 });

  const steps: SaveAgentStepInput[] = [
    {
      stepType: 'retrieval',
      label: 'Offline Local Match (memories_fts)',
      detailJson: JSON.stringify({ matchCount: matches.length }),
    },
  ];

  if (matches.length === 0) {
    return {
      content: `Offline Local Match: No local memories matched "${query}". Try different keywords or capture a new note.`,
      citations: [],
      steps,
    };
  }

  const citations: SaveCitationInput[] = matches.map((item, idx) => ({
    aurxDocumentId: item.memory.aurxDocumentId,
    memoryId: item.memory.id,
    epistemicTier: 'unknown',
    score: null,
    filePath: item.memory.sourceLabel ?? item.memory.title,
    startLine: null,
    endLine: null,
    excerpt: item.memory.summary || item.memory.body.slice(0, 180),
    sortOrder: idx,
  }));

  const bullets = matches
    .slice(0, 4)
    .map(
      (item, idx) =>
        `- [${idx + 1}] **${item.memory.title}** — ${item.memory.summary || item.memory.body.slice(0, 140)}`,
    )
    .join('\n');

  return {
    content: `Offline Local Match (${matches.length} local ${matches.length === 1 ? 'memory' : 'memories'}):\n\n${bullets}`,
    citations,
    steps,
  };
}

function buildValidatedHitlCard(raw: HitlApprovalCard): HitlApprovalCard {
  return HitlApprovalCardSchema.parse(raw);
}

export function evaluateHitlCardsForContext(
  sqlite: SQLiteDatabase,
  query: string,
  citations: readonly { readonly memoryId?: string | null }[],
): HitlApprovalCard[] {
  const cards: HitlApprovalCard[] = [];
  const seenTargets = new Set<string>();
  const lowerQuery = query.toLowerCase();

  for (const citation of citations) {
    if (!citation.memoryId) {
      continue;
    }
    const expenses = listExpensesByMemoryId(sqlite, citation.memoryId);
    for (const expense of expenses) {
      if (
        expense.isVerified === 0 &&
        expense.confidence < EXPENSE_VERIFY_CONFIDENCE_THRESHOLD &&
        !seenTargets.has(`verify:${expense.id}`)
      ) {
        seenTargets.add(`verify:${expense.id}`);
        const formattedAmount = (expense.amountMinor / 100).toFixed(2);
        cards.push(
          buildValidatedHitlCard({
            approval_id: generateUuidV4(),
            action_type: 'verify_expense',
            title: 'Verify Low-Confidence Expense',
            summary: `Confirm ${expense.merchant} (${expense.currency} ${formattedAmount}) extracted at ${Math.round(expense.confidence * 100)}% confidence.`,
            risk_level: 'low',
            target_entity_id: expense.id,
            payload_preview: {
              label: 'Expense Details',
              fields: [
                { key: 'merchant', value: expense.merchant },
                { key: 'amount_minor', value: String(expense.amountMinor) },
                { key: 'currency', value: expense.currency },
                { key: 'category', value: expense.category },
              ],
            },
            requires_explicit_confirm: true,
          }),
        );
      }
    }
  }

  const primaryMemoryId =
    citations.find((c) => Boolean(c.memoryId))?.memoryId ??
    listMemories(sqlite, { limit: 1 })[0]?.id ??
    null;

  if (
    primaryMemoryId &&
    /\b(upload|sync)\b.*\b(cloud|aurx|doc|document|memory)\b/i.test(lowerQuery)
  ) {
    cards.push(
      buildValidatedHitlCard({
        approval_id: generateUuidV4(),
        action_type: 'upload_aurx_doc',
        title: 'Upload Memory to aurx.ai',
        summary: 'Queue this memory for PII-redacted cloud indexing on aurx.ai.',
        risk_level: 'medium',
        target_entity_id: primaryMemoryId,
        payload_preview: {
          label: 'Cloud Upload Payload',
          fields: [
            { key: 'memory_id', value: primaryMemoryId },
            { key: 'visibility', value: 'private' },
          ],
        },
        requires_explicit_confirm: true,
      }),
    );
  }

  if (
    primaryMemoryId &&
    /\b(delete|remove)\b.*\b(cloud|aurx|doc|document)\b/i.test(lowerQuery)
  ) {
    cards.push(
      buildValidatedHitlCard({
        approval_id: generateUuidV4(),
        action_type: 'delete_aurx_doc',
        title: 'Delete Cloud Document',
        summary: 'Permanently remove the synced document from aurx.ai.',
        risk_level: 'high',
        target_entity_id: primaryMemoryId,
        payload_preview: {
          label: 'Remote Deletion Target',
          fields: [{ key: 'memory_id', value: primaryMemoryId }],
        },
        requires_explicit_confirm: true,
      }),
    );
  }

  if (/\b(schedule|notify|notification|alarm)\b.*\b(reminder|task)\b/i.test(lowerQuery)) {
    const pendingReminders = listReminders(sqlite, { status: 'pending', limit: 1 });
    const targetReminder = pendingReminders[0];
    if (targetReminder) {
      cards.push(
        buildValidatedHitlCard({
          approval_id: generateUuidV4(),
          action_type: 'schedule_reminder_notification',
          title: 'Schedule Reminder Notification',
          summary: `Schedule a local device notification for "${targetReminder.title}".`,
          risk_level: 'medium',
          target_entity_id: targetReminder.id,
          payload_preview: {
            label: 'Notification Schedule',
            fields: [
              { key: 'title', value: targetReminder.title },
              { key: 'priority', value: targetReminder.priority },
            ],
          },
          requires_explicit_confirm: true,
        }),
      );
    }
  }

  if (
    primaryMemoryId &&
    /\b(create|add|schedule)\b.*\b(calendar|event|meeting)\b/i.test(lowerQuery)
  ) {
    cards.push(
      buildValidatedHitlCard({
        approval_id: generateUuidV4(),
        action_type: 'create_calendar_event',
        title: 'Create Calendar Event',
        summary: 'Save an extracted calendar event to your local timeline.',
        risk_level: 'medium',
        target_entity_id: primaryMemoryId,
        payload_preview: {
          label: 'Calendar Event',
          fields: [
            { key: 'title', value: query.slice(0, 60) },
            { key: 'is_all_day', value: 'false' },
          ],
        },
        requires_explicit_confirm: false,
      }),
    );
  }

  return cards;
}

export async function executeHitlCardAction(
  sqlite: SQLiteDatabase,
  card: HitlApprovalCard,
  editedFields?: readonly HitlPayloadField[],
  nowMs?: number,
): Promise<void> {
  const fieldMap = new Map<string, string>(
    (editedFields ?? card.payload_preview.fields).map((f) => [f.key, f.value]),
  );

  switch (card.action_type) {
    case 'verify_expense': {
      const existing = getExpenseById(sqlite, card.target_entity_id);
      if (!existing) {
        throw new Error('Expense record no longer exists.');
      }
      const rawAmountMinor = fieldMap.get('amount_minor');
      const parsedAmount =
        rawAmountMinor !== undefined ? Number.parseInt(rawAmountMinor, 10) : undefined;
      const categoryVal = fieldMap.get('category') as ExpenseCategory | undefined;
      verifyExpense(sqlite, card.target_entity_id, {
        merchant: fieldMap.get('merchant') ?? existing.merchant,
        amountMinor:
          parsedAmount !== undefined && !Number.isNaN(parsedAmount) && parsedAmount >= 0
            ? parsedAmount
            : existing.amountMinor,
        currency: fieldMap.get('currency') ?? existing.currency,
        category: categoryVal ?? (existing.category as ExpenseCategory),
        nowMs,
      });
      return;
    }
    case 'upload_aurx_doc': {
      await enqueueOutbox(sqlite, {
        operationType: 'upload_aurx_doc',
        entityTable: 'memories',
        entityId: card.target_entity_id,
        payload: {
          memoryId: card.target_entity_id,
          visibility: fieldMap.get('visibility') ?? 'private',
          approvedAt: nowMs ?? Date.now(),
        },
        nowMs,
      });
      return;
    }
    case 'delete_aurx_doc': {
      await enqueueOutbox(sqlite, {
        operationType: 'delete_aurx_doc',
        entityTable: 'memories',
        entityId: card.target_entity_id,
        payload: {
          memoryId: card.target_entity_id,
          approvedAt: nowMs ?? Date.now(),
        },
        nowMs,
      });
      return;
    }
    case 'schedule_reminder_notification': {
      const reminder = getReminderById(sqlite, card.target_entity_id);
      if (!reminder) {
        throw new Error('Reminder record no longer exists.');
      }
      const notificationId = `local-notif-${generateUuidV4()}`;
      updateReminderStatus(sqlite, reminder.id, reminder.status as 'pending' | 'completed' | 'snoozed', {
        localNotificationId: notificationId,
        nowMs,
      });
      return;
    }
    case 'create_calendar_event': {
      const title = fieldMap.get('title') ?? card.title;
      const startAt = nowMs ?? Date.now();
      createEvent(sqlite, {
        memoryId: card.target_entity_id,
        title,
        startAt,
        isAllDay: fieldMap.get('is_all_day') === 'true',
        nowMs,
      });
      return;
    }
  }
}

export function buildSuggestedFollowUps(
  query: string,
  citations: readonly { readonly filePath?: string | null }[],
  retrievalEmpty: boolean,
): string[] {
  if (retrievalEmpty || citations.length === 0) {
    return [
      'Show my recent expenses',
      'What reminders are pending?',
      'Summarize my captured notes',
    ];
  }

  const firstSource = citations[0]?.filePath;
  const suggestions = [
    firstSource
      ? `Tell me more about ${firstSource}`
      : 'Summarize the key takeaways',
    'Are there any related expenses or reminders?',
  ];
  if (query.toLowerCase().includes('expense')) {
    suggestions.push('Verify any low-confidence receipts');
  } else {
    suggestions.push('What action items came from this?');
  }
  return suggestions.slice(0, 3);
}

function mapAurxCitationsToLocal(
  sqlite: SQLiteDatabase,
  citations: readonly Citation[],
): SaveCitationInput[] {
  const allMemories = listMemories(sqlite, { includeArchived: false, limit: 200 });
  const byAurxId = new Map<string, string>();
  const byMemoryId = new Set<string>();
  for (const m of allMemories) {
    byMemoryId.add(m.id);
    if (m.aurxDocumentId) {
      byAurxId.set(m.aurxDocumentId, m.id);
    }
  }

  return citations.map((c, idx) => {
    const resolvedMemoryId =
      c.memoryId ??
      (c.aurxDocumentId
        ? (byAurxId.get(c.aurxDocumentId) ??
          (byMemoryId.has(c.aurxDocumentId) ? c.aurxDocumentId : null))
        : null);
    return {
      aurxDocumentId: c.aurxDocumentId ?? null,
      memoryId: resolvedMemoryId,
      epistemicTier: c.epistemicTier as EpistemicTier,
      score: c.score ?? null,
      filePath: c.filePath ?? null,
      startLine: c.startLine ?? null,
      endLine: c.endLine ?? null,
      excerpt: c.excerpt,
      sortOrder: idx,
    };
  });
}

export interface ExecuteChatTurnInput {
  readonly sqlite: SQLiteDatabase;
  readonly aiService: IAiService;
  readonly mode: AiServiceMode;
  readonly isOnline: boolean;
  readonly sessionId: string;
  readonly userText: string;
  readonly history: readonly { role: 'user' | 'assistant'; content: string }[];
  readonly dispatch: AppDispatch;
  readonly signal: AbortSignal;
  readonly projectId?: string | null;
  readonly orgId?: string | null;
  readonly nowMs?: () => number;
}

export interface ExecuteChatTurnResult {
  readonly assistantMessageId: string;
  readonly usedOfflineFallback: boolean;
  readonly retrievalEmpty: boolean;
  readonly hitlCards: HitlApprovalCard[];
  readonly suggestedFollowUps: string[];
}

export async function executeChatTurn(
  input: ExecuteChatTurnInput,
): Promise<ExecuteChatTurnResult> {
  const now = input.nowMs ?? Date.now;

  await createMessage(input.sqlite, {
    sessionId: input.sessionId,
    role: 'user',
    content: input.userText,
    status: 'complete',
    nowMs: now(),
  });

  const assistantMsg = await createMessage(input.sqlite, {
    sessionId: input.sessionId,
    role: 'assistant',
    content: '',
    status: 'streaming',
    nowMs: now(),
  });

  input.dispatch(
    startStreaming({ sessionId: input.sessionId, messageId: assistantMsg.id }),
  );

  let accumulatedContent = '';
  let collectedCitations: SaveCitationInput[] = [];
  const collectedSteps: SaveAgentStepInput[] = [];
  let retrievalEmpty = false;
  let usedOfflineFallback = false;
  let streamErrorCode: string | null = null;
  let streamErrorMessage: string | null = null;

  const shouldUseTier2Offline = input.mode === 'aurx' && !input.isOnline;

  if (shouldUseTier2Offline) {
    usedOfflineFallback = true;
    retrievalEmpty = true;
    input.dispatch(markRetrievalEmpty());
    const fallback = await buildOfflineLocalFallback(input.sqlite, input.userText);
    accumulatedContent = fallback.content;
    collectedCitations = fallback.citations;
    collectedSteps.push(...fallback.steps);
    for (const s of fallback.steps) {
      input.dispatch(
        addAgentStep({
          id: generateUuidV4(),
          stepType: s.stepType,
          label: s.label,
        }),
      );
    }
    input.dispatch(appendTokenDelta(fallback.content));
  } else {
    try {
      const cappedHistory = input.history.slice(-MAX_HISTORY_TURNS);
      const stream = input.aiService.streamChat(
        {
          sessionId: input.sessionId,
          message: input.userText,
          history: cappedHistory,
          topK: 8,
          minScore: 0.65,
          organizationId: input.orgId ?? undefined,
          projectId: input.projectId ?? undefined,
        },
        input.signal,
      );

      for await (const event of stream) {
        if (input.signal.aborted) {
          break;
        }
        switch (event.type) {
          case 'step': {
            const stepId = generateUuidV4();
            collectedSteps.push({
              id: stepId,
              stepType: event.data.stepType,
              label: event.data.label,
              detailJson: event.data.detail ? JSON.stringify(event.data.detail) : null,
              sortOrder: collectedSteps.length,
              nowMs: now(),
            });
            input.dispatch(
              addAgentStep({
                id: stepId,
                stepType: event.data.stepType,
                label: event.data.label,
              }),
            );
            break;
          }
          case 'token': {
            accumulatedContent += event.data.delta;
            input.dispatch(appendTokenDelta(event.data.delta));
            break;
          }
          case 'citations': {
            collectedCitations = mapAurxCitationsToLocal(input.sqlite, event.data);
            break;
          }
          case 'retrieval_empty': {
            retrievalEmpty = true;
            input.dispatch(markRetrievalEmpty());
            break;
          }
          case 'error': {
            streamErrorCode = event.data.code;
            streamErrorMessage = event.data.message;
            break;
          }
          case 'done': {
            break;
          }
        }
      }

      if (
        input.mode === 'aurx' &&
        (retrievalEmpty || streamErrorMessage !== null) &&
        !input.signal.aborted
      ) {
        usedOfflineFallback = true;
        const fallback = await buildOfflineLocalFallback(input.sqlite, input.userText);
        if (accumulatedContent.trim().length === 0) {
          accumulatedContent = fallback.content;
          input.dispatch(appendTokenDelta(fallback.content));
        } else {
          const suffix = `\n\n${fallback.content}`;
          accumulatedContent += suffix;
          input.dispatch(appendTokenDelta(suffix));
        }
        if (collectedCitations.length === 0) {
          collectedCitations = fallback.citations;
        }
        collectedSteps.push(...fallback.steps);
        streamErrorCode = null;
        streamErrorMessage = null;
      }
    } catch (error) {
      if (isAbortError(error) || input.signal.aborted) {
        // User stopped stream or component unmounted; preserve partial tokens
      } else if (input.mode === 'aurx') {
        usedOfflineFallback = true;
        retrievalEmpty = true;
        input.dispatch(markRetrievalEmpty());
        const fallback = await buildOfflineLocalFallback(input.sqlite, input.userText);
        accumulatedContent =
          accumulatedContent.trim().length > 0
            ? `${accumulatedContent}\n\n${fallback.content}`
            : fallback.content;
        collectedCitations = fallback.citations;
        collectedSteps.push(...fallback.steps);
        input.dispatch(appendTokenDelta(accumulatedContent));
      } else {
        streamErrorCode = 'STREAM_ERROR';
        streamErrorMessage =
          error instanceof Error ? error.message : 'Failed to stream response.';
      }
    }
  }

  const finalStatus =
    streamErrorMessage && !usedOfflineFallback ? 'error' : 'complete';

  updateMessageContentAndStatus(input.sqlite, assistantMsg.id, {
    content: accumulatedContent,
    status: finalStatus,
    retrievalEmpty,
    errorCode: streamErrorCode,
    errorMessage: streamErrorMessage,
    nowMs: now(),
  });

  if (collectedCitations.length > 0) {
    await saveCitations(input.sqlite, assistantMsg.id, collectedCitations);
  }
  if (collectedSteps.length > 0) {
    await saveAgentSteps(input.sqlite, assistantMsg.id, collectedSteps);
  }

  if (finalStatus === 'error' && streamErrorMessage) {
    input.dispatch(failStreaming(streamErrorMessage));
  } else {
    input.dispatch(completeStreaming());
  }

  const hitlCards = evaluateHitlCardsForContext(
    input.sqlite,
    input.userText,
    collectedCitations,
  );
  const suggestedFollowUps = buildSuggestedFollowUps(
    input.userText,
    collectedCitations,
    retrievalEmpty,
  );

  return {
    assistantMessageId: assistantMsg.id,
    usedOfflineFallback,
    retrievalEmpty,
    hitlCards,
    suggestedFollowUps,
  };
}

export function useChatSession(
  options?: UseChatSessionOptions,
): UseChatSessionResult {
  const contextDb = useSQLiteContext();
  const db = options?.dbOverride ?? contextDb;
  const dispatch = useAppDispatch();

  const authMode = useAppSelector((s) => s.auth.mode);
  const authBaseUrl = useAppSelector((s) => s.auth.baseUrl);
  const authOrgId = useAppSelector((s) => s.auth.orgId);
  const authProjectId = useAppSelector((s) => s.auth.projectId);
  const isOnline = useAppSelector((s) => s.sync.isOnline);
  const streamStatus = useAppSelector((s) => s.chat.streamStatus);
  const streamingContent = useAppSelector((s) => s.chat.streamingContent);
  const activeSteps = useAppSelector((s) => s.chat.activeSteps);
  const retrievalEmpty = useAppSelector((s) => s.chat.retrievalEmpty);
  const streamError = useAppSelector((s) => s.chat.streamError);

  const [state, setState] = useState<AsyncState<ChatSessionData>>(() =>
    loadingState(),
  );
  const [activeSessionId, setActiveSessionId] = useState<string | null>(
    options?.initialSessionId ?? null,
  );
  const [hitlCards, setHitlCards] = useState<HitlCardState[]>([]);
  const [suggestedFollowUps, setSuggestedFollowUps] = useState<string[]>([
    'Summarize my recent memories',
    'Show my unverified expenses',
    'What reminders are due soon?',
  ]);

  const abortControllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const nowMsProviderRef = useRef(options?.nowMsProvider);
  nowMsProviderRef.current = options?.nowMsProvider;
  const hitlCardsRef = useRef(hitlCards);
  hitlCardsRef.current = hitlCards;
  const suggestedFollowUpsRef = useRef(suggestedFollowUps);
  suggestedFollowUpsRef.current = suggestedFollowUps;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortControllerRef.current?.abort();
      dispatch(resetStreamBuffer());
    };
  }, [dispatch]);

  const loadSessionState = useCallback(
    async (targetSessionId: string | null) => {
      try {
        const sessions = listSessions(db);
        let activeSession: ChatSessionRow | null = targetSessionId
          ? getSessionById(db, targetSessionId)
          : (sessions[0] ?? null);

        if (!activeSession && sessions.length === 0) {
          activeSession = createSession(db, {
            title: 'New Chat',
            projectId: authProjectId,
            nowMs: nowMsProviderRef.current?.(),
          });
        }

        const resolvedSessionId = activeSession?.id ?? null;
        const allSessions = listSessions(db);

        const rawMessages = resolvedSessionId
          ? listMessagesBySession(db, resolvedSessionId)
          : [];

        const messages: ChatMessageWithMeta[] = rawMessages.map((msg) => {
          const citations = listCitationsByMessage(db, msg.id);
          const steps = listAgentStepsByMessage(db, msg.id);
          const isOfflineFallback =
            msg.retrievalEmpty === 1 ||
            steps.some((s) => s.label.includes('Offline Local Match'));
          return {
            message: msg,
            citations,
            steps,
            isOfflineFallback,
          };
        });

        if (!mountedRef.current) return;
        setActiveSessionId(resolvedSessionId);
        setState(
          successState({
            sessions: allSessions,
            activeSession,
            messages,
            hitlCards: hitlCardsRef.current,
            suggestedFollowUps: suggestedFollowUpsRef.current,
          }),
        );
      } catch (error) {
        if (!mountedRef.current) return;
        setState(errorState(toAppError(error, 'CHAT_LOAD_FAILED')));
      }
    },
    [authProjectId, db],
  );

  useEffect(() => {
    void loadSessionState(activeSessionId);
  }, [activeSessionId, loadSessionState]);

  const stopStreaming = useCallback(() => {
    abortControllerRef.current?.abort();
  }, []);

  const selectSession = useCallback(
    async (sessionId: string) => {
      abortControllerRef.current?.abort();
      dispatch(resetStreamBuffer());
      setHitlCards([]);
      setActiveSessionId(sessionId);
      await loadSessionState(sessionId);
    },
    [dispatch, loadSessionState],
  );

  const startNewSession = useCallback(
    async (title = 'New Chat'): Promise<ChatSessionRow> => {
      abortControllerRef.current?.abort();
      dispatch(resetStreamBuffer());
      const created = createSession(db, {
        title,
        projectId: authProjectId,
        nowMs: options?.nowMsProvider?.(),
      });
      setHitlCards([]);
      setActiveSessionId(created.id);
      await loadSessionState(created.id);
      return created;
    },
    [authProjectId, db, dispatch, loadSessionState, options?.nowMsProvider],
  );

  const removeSession = useCallback(
    async (sessionId: string) => {
      deleteSessionRow(db, sessionId);
      const nextId = activeSessionId === sessionId ? null : activeSessionId;
      setActiveSessionId(nextId);
      await loadSessionState(nextId);
    },
    [activeSessionId, db, loadSessionState],
  );

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      let targetSessionId = activeSessionId;
      if (!targetSessionId) {
        const created = createSession(db, {
          title: trimmed.slice(0, 48),
          projectId: authProjectId,
          nowMs: options?.nowMsProvider?.(),
        });
        targetSessionId = created.id;
        setActiveSessionId(targetSessionId);
      }

      const priorMessages = listMessagesBySession(db, targetSessionId).map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      }));

      let aiService = options?.aiServiceOverride;
      if (!aiService) {
        const creds = await getCredentials();
        aiService = createAiService({
          mode: authMode,
          baseUrl: authBaseUrl ?? creds.baseUrl,
          authToken: creds.authToken,
          orgId: authOrgId ?? creds.orgId,
          projectId: authProjectId ?? creds.projectId,
          db,
          nowMs: options?.nowMsProvider,
        });
      }

      const result = await executeChatTurn({
        sqlite: db,
        aiService,
        mode: authMode,
        isOnline,
        sessionId: targetSessionId,
        userText: trimmed,
        history: priorMessages,
        dispatch,
        signal: controller.signal,
        projectId: authProjectId,
        orgId: authOrgId,
        nowMs: options?.nowMsProvider,
      });

      if (!mountedRef.current) return;

      if (result.hitlCards.length > 0) {
        const nextHitl: HitlCardState[] = [
          ...hitlCardsRef.current,
          ...result.hitlCards.map((card) => ({
            card,
            status: 'pending' as const,
          })),
        ];
        hitlCardsRef.current = nextHitl;
        setHitlCards(nextHitl);
      }
      suggestedFollowUpsRef.current = result.suggestedFollowUps;
      setSuggestedFollowUps(result.suggestedFollowUps);
      await loadSessionState(targetSessionId);
    },
    [
      activeSessionId,
      authBaseUrl,
      authMode,
      authOrgId,
      authProjectId,
      db,
      dispatch,
      isOnline,
      loadSessionState,
      options?.aiServiceOverride,
      options?.nowMsProvider,
    ],
  );

  const approveHitlCard = useCallback(
    async (approvalId: string, editedFields?: readonly HitlPayloadField[]) => {
      const target = hitlCardsRef.current.find(
        (c) => c.card.approval_id === approvalId,
      );
      if (!target) return;

      try {
        await executeHitlCardAction(
          db,
          target.card,
          editedFields,
          nowMsProviderRef.current?.(),
        );
        if (!mountedRef.current) return;
        const nextHitl = hitlCardsRef.current.map((item) =>
          item.card.approval_id === approvalId
            ? {
                ...item,
                status: 'approved' as const,
                editedFields,
                errorMessage: null,
              }
            : item,
        );
        hitlCardsRef.current = nextHitl;
        setHitlCards(nextHitl);
        setState((prev) =>
          prev.status === 'success'
            ? successState({ ...prev.data, hitlCards: nextHitl })
            : prev,
        );
      } catch (error) {
        if (!mountedRef.current) return;
        const errMsg =
          error instanceof Error ? error.message : 'Approval action failed.';
        const nextHitl = hitlCardsRef.current.map((item) =>
          item.card.approval_id === approvalId
            ? { ...item, errorMessage: errMsg }
            : item,
        );
        hitlCardsRef.current = nextHitl;
        setHitlCards(nextHitl);
        setState((prev) =>
          prev.status === 'success'
            ? successState({ ...prev.data, hitlCards: nextHitl })
            : prev,
        );
      }
    },
    [db],
  );

  const dismissHitlCard = useCallback((approvalId: string) => {
    const nextHitl = hitlCardsRef.current.map((item) =>
      item.card.approval_id === approvalId
        ? { ...item, status: 'dismissed' as const }
        : item,
    );
    hitlCardsRef.current = nextHitl;
    setHitlCards(nextHitl);
    setState((prev) =>
      prev.status === 'success'
        ? successState({ ...prev.data, hitlCards: nextHitl })
        : prev,
    );
  }, []);

  const refresh = useCallback(async () => {
    await loadSessionState(activeSessionId);
  }, [activeSessionId, loadSessionState]);

  return {
    state,
    activeSessionId,
    streamStatus,
    streamingContent,
    activeSteps,
    retrievalEmpty,
    streamError,
    sendMessage,
    stopStreaming,
    selectSession,
    startNewSession,
    removeSession,
    approveHitlCard,
    dismissHitlCard,
    refresh,
  };
}
