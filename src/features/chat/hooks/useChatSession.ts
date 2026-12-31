import { useCallback, useEffect, useRef, useState } from 'react';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import {
  errorState,
  loadingState,
  successState,
  toAppError,
  type AsyncState,
} from '@core/utils/asyncState';
import { generateUuidV4 } from '@core/utils/uuid';
import {
  createMessage,
  createSession,
  listCitationsByMessage,
  listMessagesBySession,
  listSessions,
  saveAgentSteps,
  saveCitations,
  updateMessageContentAndStatus,
  type AgentStepType,
  type EpistemicTier,
} from '@db/repositories/chatRepository';
import {
  createEvent,
  getReminderById,
  updateReminder,
  verifyExpense,
} from '@db/repositories/extractionRepository';
import { searchMemoriesFts } from '@db/repositories/memoryRepository';
import { enqueueOutbox } from '@db/repositories/outboxRepository';
import type {
  ChatCitationRow,
  ChatMessageRow,
  ChatSessionRow,
} from '@db/schema';
import { createAiService } from '@services/ai/aiServiceFactory';
import type {
  HitlActionType,
  HitlApprovalCard,
  IAiService,
  SseCitationItem,
} from '@services/ai/types';
import {
  scheduleLocalReminderNotification,
  type NotificationScheduleOutcome,
} from '@features/reminders/hooks/useRemindersAndEvents';
import { getCredentials } from '@services/storage/secureCredentials';
import { useAppDispatch, useAppSelector } from '@store/index';
import {
  addAgentStep,
  appendTokenDelta,
  completeStreaming,
  failStreaming,
  markRetrievalEmpty,
  resetStreamBuffer,
  setActiveSession,
  startStreaming,
  type AgentStepPreview,
  type StreamStatus,
} from '@store/slices/chatSlice';

export interface ChatMessageWithMeta {
  readonly message: ChatMessageRow;
  readonly citations: readonly ChatCitationRow[];
  readonly isOfflineFallback: boolean;
}

export interface HitlCardStateItem {
  readonly card: HitlApprovalCard;
  readonly status: 'pending' | 'approved' | 'dismissed' | 'error';
  readonly errorMessage?: string | null;
}

export interface ChatSessionData {
  readonly sessions: readonly ChatSessionRow[];
  readonly messages: readonly ChatMessageWithMeta[];
  readonly hitlCards: readonly HitlCardStateItem[];
  readonly suggestedFollowUps: readonly string[];
}

export interface UseChatSessionOptions {
  readonly initialSessionId?: string;
}

const DEFAULT_SUGGESTIONS: readonly string[] = [
  'Summarize my recent expenses',
  'What reminders are pending?',
  'Find notes from this week',
];

/** Returns `true` when an action requires explicit HITL confirmation (all destructive/cloud/notification ops, or expense verification below 0.75 confidence). */
export function shouldRequireExplicitHitl(
  actionType: HitlActionType,
  confidence?: number,
): boolean {
  if (
    actionType === 'upload_aurx_doc' ||
    actionType === 'delete_aurx_doc' ||
    actionType === 'schedule_reminder_notification' ||
    actionType === 'create_calendar_event'
  ) {
    return true;
  }
  if (actionType === 'verify_expense') {
    return typeof confidence === 'number' ? confidence < 0.75 : true;
  }
  return false;
}

/** Builds a structured `HitlApprovalCard` with risk level and explicit-confirmation gating. */
export function createHitlApprovalCard(params: {
  readonly actionType: HitlActionType;
  readonly title: string;
  readonly summary: string;
  readonly targetEntityId: string;
  readonly fields: readonly { readonly key: string; readonly value: string }[];
  readonly confidence?: number;
}): HitlApprovalCard {
  const riskLevel =
    params.actionType === 'delete_aurx_doc'
      ? 'high'
      : params.actionType === 'upload_aurx_doc' ||
          params.actionType === 'schedule_reminder_notification' ||
          params.actionType === 'create_calendar_event'
        ? 'medium'
        : 'low';

  return {
    approval_id: generateUuidV4(),
    action_type: params.actionType,
    title: params.title,
    summary: params.summary,
    risk_level: riskLevel,
    target_entity_id: params.targetEntityId,
    payload_preview: {
      label: 'Action Details',
      fields: [...params.fields],
    },
    requires_explicit_confirm: shouldRequireExplicitHitl(
      params.actionType,
      params.confidence,
    ),
  };
}

/** Queries local SQLite `memories_fts` to produce an `Offline Local Match` response with citations. */
export async function runOfflineFtsFallback(
  db: SQLiteDatabase,
  query: string,
): Promise<{
  readonly content: string;
  readonly citations: readonly SseCitationItem[];
}> {
  const matches = await searchMemoriesFts(db, query, { limit: 6 });
  if (matches.length === 0) {
    return {
      content:
        'Offline Local Match: No matching memories were found in local SQLite storage.',
      citations: [],
    };
  }

  const lines = matches.slice(0, 4).map(
    (m, i) => `• ${m.memory.title}: ${m.memory.summary} [${i + 1}]`,
  );

  const citations: SseCitationItem[] = matches.map((m) => ({
    memoryId: m.memory.id,
    aurxDocumentId: m.memory.aurxDocumentId,
    epistemicTier: 'unknown',
    score: null,
    filePath: `memory://${m.memory.id}`,
    startLine: 1,
    endLine: 1,
    excerpt: m.memory.summary,
  }));

  return {
    content: `Offline Local Match (from device SQLite):\n\n${lines.join('\n')}`,
    citations,
  };
}

/**
 * Executes a single chat turn using 3-tier routing: `AurxAiAdapter` SSE stream when online,
 * falling back to `runOfflineFtsFallback` when offline, on stream error, or on `retrieval_empty`.
 */
export async function executeChatTurnWithRouting(params: {
  readonly db: SQLiteDatabase;
  readonly aiService: IAiService;
  readonly isOnline: boolean;
  readonly sessionId: string;
  readonly message: string;
  readonly history: readonly { readonly role: 'user' | 'assistant'; readonly content: string }[];
  readonly signal?: AbortSignal;
  readonly onStep?: (step: AgentStepPreview) => void;
  readonly onToken?: (delta: string) => void;
  readonly onRetrievalEmpty?: () => void;
}): Promise<{
  readonly content: string;
  readonly citations: readonly SseCitationItem[];
  readonly steps: readonly { stepType: AgentStepType; label: string }[];
  readonly isOfflineFallback: boolean;
}> {
  const {
    db,
    aiService,
    isOnline,
    sessionId,
    message,
    history,
    signal,
    onStep,
    onToken,
    onRetrievalEmpty,
  } = params;

  if (aiService.mode === 'aurx' && !isOnline) {
    onRetrievalEmpty?.();
    const fallback = await runOfflineFtsFallback(db, message);
    onToken?.(fallback.content);
    return {
      ...fallback,
      steps: [{ stepType: 'retrieval', label: 'Offline SQLite FTS5 fallback' }],
      isOfflineFallback: true,
    };
  }

  let accumulated = '';
  let citations: SseCitationItem[] = [];
  const steps: { stepType: AgentStepType; label: string }[] = [];
  let sawRetrievalEmpty = false;

  try {
    for await (const event of aiService.streamChat(
      {
        sessionId,
        message,
        history: history.slice(-20),
        topK: 8,
        minScore: 0.65,
      },
      signal,
    )) {
      if (event.type === 'step') {
        steps.push({ stepType: event.data.stepType, label: event.data.label });
        onStep?.({
          id: generateUuidV4(),
          stepType: event.data.stepType,
          label: event.data.label,
        });
      } else if (event.type === 'token') {
        accumulated += event.data.delta;
        onToken?.(event.data.delta);
      } else if (event.type === 'citations') {
        citations = [...event.data];
      } else if (event.type === 'retrieval_empty') {
        sawRetrievalEmpty = true;
        onRetrievalEmpty?.();
      } else if (event.type === 'error') {
        throw new Error(event.data.message);
      }
    }

    if (sawRetrievalEmpty && aiService.mode === 'aurx' && citations.length === 0) {
      const fallback = await runOfflineFtsFallback(db, message);
      if (fallback.citations.length > 0) {
        onToken?.(fallback.content);
        return {
          content: fallback.content,
          citations: fallback.citations,
          steps,
          isOfflineFallback: true,
        };
      }
    }

    return {
      content: accumulated,
      citations,
      steps,
      isOfflineFallback: false,
    };
  } catch (err) {
    if (signal?.aborted) {
      return {
        content: accumulated,
        citations,
        steps,
        isOfflineFallback: false,
      };
    }

    if (aiService.mode === 'aurx') {
      onRetrievalEmpty?.();
      const fallback = await runOfflineFtsFallback(db, message);
      onToken?.(fallback.content);
      return {
        ...fallback,
        steps: [...steps, { stepType: 'retrieval', label: 'Offline SQLite FTS5 fallback' }],
        isOfflineFallback: true,
      };
    }

    throw err;
  }
}

/** Executes the concrete local or outbox side effect for an approved `HitlApprovalCard`. */
export async function executeHitlApproval(params: {
  readonly db: SQLiteDatabase;
  readonly card: HitlApprovalCard;
  readonly editedFields?: Record<string, string>;
  readonly scheduleNotification?: (
    reminderId: string,
    title: string,
    dueAtMs: number,
  ) => Promise<NotificationScheduleOutcome>;
}): Promise<void> {
  const {
    db,
    card,
    editedFields,
    scheduleNotification = scheduleLocalReminderNotification,
  } = params;

  const getFieldValue = (key: string): string | undefined => {
    const edited = editedFields?.[key];
    if (typeof edited === 'string' && edited.trim().length > 0) {
      return edited.trim();
    }
    const previewField = card.payload_preview.fields.find((f) => f.key === key);
    const previewValue = previewField?.value.trim();
    return previewValue && previewValue.length > 0 ? previewValue : undefined;
  };

  if (card.action_type === 'verify_expense') {
    verifyExpense(db, card.target_entity_id, {
      merchant: editedFields?.merchant,
    });
    return;
  }

  if (card.action_type === 'upload_aurx_doc') {
    await enqueueOutbox(db, {
      operationType: 'upload_aurx_doc',
      entityTable: 'memories',
      entityId: card.target_entity_id,
      payload: { memoryId: card.target_entity_id },
    });
    return;
  }

  if (card.action_type === 'delete_aurx_doc') {
    await enqueueOutbox(db, {
      operationType: 'delete_aurx_doc',
      entityTable: 'memories',
      entityId: card.target_entity_id,
      payload: { aurxDocumentId: card.target_entity_id },
    });
    return;
  }

  if (card.action_type === 'schedule_reminder_notification') {
    const existingReminder = getReminderById(db, card.target_entity_id);
    const title = getFieldValue('title') ?? existingReminder?.title ?? card.title;
    const rawDueAt = getFieldValue('dueAt');
    const parsedDueAt = rawDueAt ? Date.parse(rawDueAt) : Number.NaN;
    const dueAtMs = Number.isFinite(parsedDueAt)
      ? parsedDueAt
      : (existingReminder?.dueAt ?? Date.now() + 60 * 60 * 1000);

    const outcome = await scheduleNotification(
      card.target_entity_id,
      title,
      dueAtMs,
    );
    if (outcome.status === 'denied') {
      throw new Error('Notification permission denied by the operating system.');
    }

    if (existingReminder && outcome.notificationId) {
      updateReminder(db, existingReminder.id, {
        title,
        dueAt: dueAtMs,
        localNotificationId: outcome.notificationId,
      });
    }
    return;
  }

  if (card.action_type === 'create_calendar_event') {
    const title = getFieldValue('title') ?? card.title;
    const rawStartAt = getFieldValue('startAt');
    const parsedStartAt = rawStartAt ? Date.parse(rawStartAt) : Number.NaN;
    if (!Number.isFinite(parsedStartAt)) {
      throw new Error('A valid event start date/time is required.');
    }

    const rawEndAt = getFieldValue('endAt');
    const parsedEndAt = rawEndAt ? Date.parse(rawEndAt) : Number.NaN;
    const endAt = Number.isFinite(parsedEndAt) ? parsedEndAt : null;
    const location = getFieldValue('location') ?? null;

    createEvent(db, {
      memoryId: card.target_entity_id,
      title,
      location,
      startAt: parsedStartAt,
      endAt,
    });
  }
}

/** Manages grounded AI chat sessions, SSE streaming, SQLite persistence, and HITL card approvals. */
export function useChatSession(options: UseChatSessionOptions = {}): {
  readonly state: AsyncState<ChatSessionData>;
  readonly activeSessionId: string | null;
  readonly streamStatus: StreamStatus;
  readonly streamingContent: string;
  readonly activeSteps: readonly AgentStepPreview[];
  readonly sendMessage: (text: string) => Promise<void>;
  readonly stopStreaming: () => void;
  readonly selectSession: (sessionId: string) => Promise<void>;
  readonly startNewSession: () => Promise<void>;
  readonly enqueueHitlCard: (card: HitlApprovalCard) => void;
  readonly approveHitlCard: (
    approvalId: string,
    editedFields?: Record<string, string>,
  ) => Promise<void>;
  readonly dismissHitlCard: (approvalId: string) => void;
  readonly refresh: () => Promise<void>;
} {
  const db = useSQLiteContext();
  const dispatch = useAppDispatch();
  const auth = useAppSelector((s) => s.auth);
  const sync = useAppSelector((s) => s.sync);
  const chat = useAppSelector((s) => s.chat);

  const [state, setState] = useState<AsyncState<ChatSessionData>>(loadingState());
  const [hitlCards, setHitlCards] = useState<HitlCardStateItem[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  const loadSessionData = useCallback(
    async (targetSessionId?: string | null) => {
      try {
        let sessions = listSessions(db, 30);
        let sessionId =
          targetSessionId ?? options.initialSessionId ?? chat.activeSessionId;

        if (sessions.length === 0) {
          const created = createSession(db, {
            title: 'New Chat',
            projectId: auth.projectId,
          });
          sessions = [created];
          sessionId = created.id;
        } else if (!sessionId || !sessions.some((s) => s.id === sessionId)) {
          sessionId = sessions[0]!.id;
        }

        dispatch(setActiveSession(sessionId));
        const rawMessages = listMessagesBySession(db, sessionId);
        const messages: ChatMessageWithMeta[] = rawMessages.map((msg) => ({
          message: msg,
          citations: listCitationsByMessage(db, msg.id),
          isOfflineFallback: msg.retrievalEmpty === 1,
        }));

        setState(
          successState({
            sessions,
            messages,
            hitlCards,
            suggestedFollowUps: DEFAULT_SUGGESTIONS,
          }),
        );
      } catch (err) {
        setState(errorState(toAppError(err, 'CHAT_LOAD_ERROR')));
      }
    },
    [auth.projectId, chat.activeSessionId, db, dispatch, hitlCards, options.initialSessionId],
  );

  useEffect(() => {
    void loadSessionData();
  }, [loadSessionData]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const stopStreaming = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    dispatch(completeStreaming());
  }, [dispatch]);

  const selectSession = useCallback(
    async (sessionId: string) => {
      stopStreaming();
      dispatch(resetStreamBuffer());
      await loadSessionData(sessionId);
    },
    [dispatch, loadSessionData, stopStreaming],
  );

  const startNewSession = useCallback(async () => {
    stopStreaming();
    dispatch(resetStreamBuffer());
    const created = createSession(db, {
      title: 'New Chat',
      projectId: auth.projectId,
    });
    await loadSessionData(created.id);
  }, [auth.projectId, db, dispatch, loadSessionData, stopStreaming]);

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      const sessionId = chat.activeSessionId;
      if (!sessionId) return;

      const priorMessages = listMessagesBySession(db, sessionId);
      const history = priorMessages.slice(-20).map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      }));

      await createMessage(db, {
        sessionId,
        role: 'user',
        content: trimmed,
        status: 'complete',
      });

      const assistantMsg = await createMessage(db, {
        sessionId,
        role: 'assistant',
        content: '',
        status: 'streaming',
      });

      dispatch(startStreaming({ sessionId, messageId: assistantMsg.id }));
      await loadSessionData(sessionId);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const creds = await getCredentials();
        const aiService = createAiService({
          mode: auth.mode,
          baseUrl: creds.baseUrl,
          authToken: creds.authToken,
          orgId: creds.orgId,
          projectId: creds.projectId,
          db,
        });

        const result = await executeChatTurnWithRouting({
          db,
          aiService,
          isOnline: sync.isOnline,
          sessionId,
          message: trimmed,
          history,
          signal: controller.signal,
          onStep: (step) => {
            dispatch(addAgentStep(step));
          },
          onToken: (delta) => {
            dispatch(appendTokenDelta(delta));
          },
          onRetrievalEmpty: () => {
            dispatch(markRetrievalEmpty());
          },
        });

        updateMessageContentAndStatus(db, assistantMsg.id, {
          content: result.content,
          status: 'complete',
          retrievalEmpty: result.isOfflineFallback,
        });

        if (result.citations.length > 0) {
          await saveCitations(
            db,
            assistantMsg.id,
            result.citations.map((cit, index) => ({
              aurxDocumentId: cit.aurxDocumentId ?? null,
              memoryId: cit.memoryId ?? null,
              epistemicTier: cit.epistemicTier as EpistemicTier,
              score: cit.score ?? null,
              filePath: cit.filePath ?? null,
              startLine: cit.startLine ?? null,
              endLine: cit.endLine ?? null,
              excerpt: cit.excerpt,
              sortOrder: index,
            })),
          );
        }

        if (result.steps.length > 0) {
          await saveAgentSteps(
            db,
            assistantMsg.id,
            result.steps.map((s, index) => ({
              stepType: s.stepType,
              label: s.label,
              sortOrder: index,
            })),
          );
        }

        dispatch(completeStreaming());
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to stream response';
        updateMessageContentAndStatus(db, assistantMsg.id, {
          status: 'error',
          errorMessage: message,
        });
        dispatch(failStreaming(message));
      } finally {
        abortRef.current = null;
        await loadSessionData(sessionId);
      }
    },
    [auth.mode, chat.activeSessionId, db, dispatch, loadSessionData, sync.isOnline],
  );

  const enqueueHitlCard = useCallback((card: HitlApprovalCard) => {
    if (
      !card.requires_explicit_confirm &&
      !shouldRequireExplicitHitl(card.action_type)
    ) {
      return;
    }

    setHitlCards((prev) => {
      if (prev.some((item) => item.card.approval_id === card.approval_id)) {
        return prev;
      }
      return [...prev, { card, status: 'pending', errorMessage: null }];
    });
  }, []);

  const approveHitlCard = useCallback(
    async (approvalId: string, editedFields?: Record<string, string>) => {
      const target = hitlCards.find((item) => item.card.approval_id === approvalId);
      if (!target) return;

      try {
        await executeHitlApproval({
          db,
          card: target.card,
          editedFields,
        });

        setHitlCards((prev) =>
          prev.map((item) =>
            item.card.approval_id === approvalId
              ? { ...item, status: 'approved', errorMessage: null }
              : item,
          ),
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Approval failed';
        setHitlCards((prev) =>
          prev.map((item) =>
            item.card.approval_id === approvalId
              ? { ...item, status: 'error', errorMessage: message }
              : item,
          ),
        );
      }
    },
    [db, hitlCards],
  );

  const dismissHitlCard = useCallback((approvalId: string) => {
    setHitlCards((prev) =>
      prev.map((item) =>
        item.card.approval_id === approvalId
          ? { ...item, status: 'dismissed' }
          : item,
      ),
    );
  }, []);

  return {
    state,
    activeSessionId: chat.activeSessionId,
    streamStatus: chat.streamStatus,
    streamingContent: chat.streamingContent,
    activeSteps: chat.activeSteps,
    sendMessage,
    stopStreaming,
    selectSession,
    startNewSession,
    enqueueHitlCard,
    approveHitlCard,
    dismissHitlCard,
    refresh: () => loadSessionData(chat.activeSessionId),
  };
}
