import type { SQLiteDatabase } from 'expo-sqlite';
import {
  getCaptureById,
  updateCaptureStatus,
  type CaptureKind,
} from '@db/repositories/captureRepository';
import {
  createEvent,
  createExpense,
  createReminder,
} from '@db/repositories/extractionRepository';
import {
  getMemoryById,
  updateMemory,
} from '@db/repositories/memoryRepository';
import {
  claimDueOutboxBatch,
  getOutboxCounts,
  markOutboxCompleted,
  markOutboxFailed,
  type OutboxCounts,
} from '@db/repositories/outboxRepository';
import type { SyncOutboxRow } from '@db/schema';
import type { IAiService } from '@services/ai/types';

export interface OutboxProcessorOptions {
  readonly db: SQLiteDatabase;
  readonly dispatchOperation: (item: SyncOutboxRow) => Promise<void>;
  readonly batchSize?: number;
  readonly nowMs?: () => number;
  readonly onCountsChanged?: (counts: OutboxCounts) => void;
  readonly onSyncStart?: () => void;
  readonly onSyncSuccess?: (timestampMs: number) => void;
  readonly onSyncError?: (errorMessage: string) => void;
}

export interface OutboxFlushResult {
  readonly skipped: boolean;
  readonly processed: number;
  readonly succeeded: number;
  readonly failed: number;
  readonly counts: OutboxCounts;
}

export interface OutboxProcessor {
  flush: () => Promise<OutboxFlushResult>;
  isFlushing: () => boolean;
}

export interface AiOutboxDispatcherDeps {
  readonly db: SQLiteDatabase;
  readonly getAiService: () => Promise<IAiService> | IAiService;
  readonly getCloudSyncConsent: () => Promise<boolean> | boolean;
  readonly nowMs?: () => number;
}

let activeOutboxProcessor: OutboxProcessor | null = null;

export function registerActiveOutboxProcessor(
  processor: OutboxProcessor | null,
): void {
  activeOutboxProcessor = processor;
}

export function getActiveOutboxProcessor(): OutboxProcessor | null {
  return activeOutboxProcessor;
}

function parseIsoToEpochMs(iso: string, fallbackMs: number): number {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : fallbackMs;
}

function parseOutboxPayload(payloadJson: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(payloadJson);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Invalid outbox payload JSON object.');
  }
  return parsed as Record<string, unknown>;
}

function readOptionalString(
  payload: Record<string, unknown>,
  key: string,
): string | null {
  const value = payload[key];
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

function normalizeCaptureKind(value: string | null): CaptureKind {
  switch (value) {
    case 'audio':
    case 'image':
    case 'document':
    case 'share_intent':
      return value;
    default:
      return 'text';
  }
}

function buildUploadFilename(
  payload: Record<string, unknown>,
  memoryTitle: string | null | undefined,
  fallbackId: string,
): string {
  const explicit = readOptionalString(payload, 'filename');
  if (explicit) {
    return explicit;
  }
  if (memoryTitle && memoryTitle.trim().length > 0) {
    const slug = memoryTitle
      .trim()
      .slice(0, 48)
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (slug.length > 0) {
      return `${slug}.txt`;
    }
  }
  return `capture-${fallbackId}.txt`;
}

export function createAiOutboxDispatcher(
  deps: AiOutboxDispatcherDeps,
): (item: SyncOutboxRow) => Promise<void> {
  const { db, getAiService, getCloudSyncConsent, nowMs = () => Date.now() } = deps;

  return async (item: SyncOutboxRow): Promise<void> => {
    const payload = parseOutboxPayload(item.payloadJson);
    const now = nowMs();

    switch (item.operationType) {
      case 'extract_capture': {
        const captureId = readOptionalString(payload, 'captureId') ?? item.entityId;
        const memoryId = readOptionalString(payload, 'memoryId');
        const kind = normalizeCaptureKind(readOptionalString(payload, 'kind'));

        const capture = getCaptureById(db, captureId);
        const memory = memoryId ? getMemoryById(db, memoryId) : null;
        const rawText =
          readOptionalString(payload, 'rawText') ??
          capture?.rawText ??
          memory?.body ??
          '';

        updateCaptureStatus(db, captureId, 'processing', { nowMs: now });

        try {
          const aiService = await getAiService();
          const insights = await aiService.extractCaptureInsights({
            kind,
            rawText,
            sourceLabel: memory?.sourceLabel ?? null,
            referenceTimestampIso: new Date(now).toISOString(),
          });

          if (memoryId && memory) {
            await updateMemory(db, memoryId, {
              title: insights.title,
              summary: insights.summary,
              category: insights.category,
              tags: insights.tags,
              nowMs: now,
            });

            for (const expense of insights.expenses) {
              createExpense(db, {
                memoryId,
                captureId,
                merchant: expense.merchant,
                amountMinor: expense.amount_minor,
                currency: expense.currency,
                taxMinor: expense.tax_minor,
                category: expense.category,
                paymentMethod: expense.payment_method,
                transactionAt: parseIsoToEpochMs(expense.transaction_at, now),
                confidence: expense.confidence,
                isVerified: false,
                nowMs: now,
              });
            }

            for (const reminder of insights.reminders) {
              createReminder(db, {
                memoryId,
                captureId,
                title: reminder.title,
                notes: reminder.notes,
                dueAt: reminder.due_at ? parseIsoToEpochMs(reminder.due_at, now) : null,
                recurrenceRule: reminder.recurrence_rule,
                priority: reminder.priority,
                status: 'pending',
                nowMs: now,
              });
            }

            for (const event of insights.events) {
              createEvent(db, {
                memoryId,
                captureId,
                title: event.title,
                location: event.location,
                startAt: parseIsoToEpochMs(event.start_at, now),
                endAt: event.end_at ? parseIsoToEpochMs(event.end_at, now) : null,
                isAllDay: event.is_all_day,
                attendees: event.attendees,
                nowMs: now,
              });
            }
          }

          updateCaptureStatus(db, captureId, 'processed', {
            errorMessage: null,
            nowMs: now,
          });
        } catch (error) {
          const message =
            error instanceof Error ? error.message : String(error);
          updateCaptureStatus(db, captureId, 'failed', {
            errorMessage: message,
            nowMs: now,
          });
          throw error;
        }
        return;
      }

      case 'upload_aurx_doc': {
        const consented = await getCloudSyncConsent();
        if (!consented) {
          throw new Error(
            'Cloud sync consent is disabled; skipping upload_aurx_doc.',
          );
        }

        const captureId = readOptionalString(payload, 'captureId') ?? item.entityId;
        const memoryId = readOptionalString(payload, 'memoryId');
        const capture = getCaptureById(db, captureId);
        const memory = memoryId ? getMemoryById(db, memoryId) : null;

        const content =
          readOptionalString(payload, 'content') ??
          memory?.body ??
          capture?.rawText ??
          '';

        if (content.trim().length === 0) {
          throw new Error('Cannot upload empty document content to aurx.ai.');
        }

        const filename = buildUploadFilename(payload, memory?.title, captureId);
        const aiService = await getAiService();
        const uploaded = await aiService.uploadDocument({
          filename,
          content,
          visibility: 'private',
          allowedRoles: ['owner'],
        });

        if (capture) {
          updateCaptureStatus(db, capture.id, capture.processingStatus as 'pending' | 'processing' | 'processed' | 'failed', {
            aurxDocumentId: uploaded.id,
            nowMs: now,
          });
        }
        if (memory) {
          await updateMemory(db, memory.id, {
            aurxDocumentId: uploaded.id,
            nowMs: now,
          });
        }
        return;
      }

      case 'delete_aurx_doc': {
        const consented = await getCloudSyncConsent();
        if (!consented) {
          throw new Error(
            'Cloud sync consent is disabled; skipping delete_aurx_doc.',
          );
        }

        const documentId =
          readOptionalString(payload, 'aurxDocumentId') ??
          readOptionalString(payload, 'documentId') ??
          item.entityId;

        const aiService = await getAiService();
        await aiService.deleteDocument(documentId);
        return;
      }

      case 'send_chat_message': {
        throw new Error(
          'Queued chat message dispatch is not yet supported in outbox.',
        );
      }
    }
  };
}

export function createOutboxProcessor(
  options: OutboxProcessorOptions,
): OutboxProcessor {
  const {
    db,
    dispatchOperation,
    batchSize = 10,
    nowMs = () => Date.now(),
    onCountsChanged,
    onSyncStart,
    onSyncSuccess,
    onSyncError,
  } = options;

  let flushing = false;

  return {
    isFlushing: () => flushing,
    flush: async (): Promise<OutboxFlushResult> => {
      if (flushing) {
        const counts = await getOutboxCounts(db);
        return {
          skipped: true,
          processed: 0,
          succeeded: 0,
          failed: 0,
          counts,
        };
      }

      flushing = true;
      onSyncStart?.();

      let processed = 0;
      let succeeded = 0;
      let failed = 0;
      let lastError: string | null = null;

      try {
        const batch = await claimDueOutboxBatch(db, {
          limit: batchSize,
          nowMs: nowMs(),
        });

        for (const item of batch) {
          processed += 1;
          try {
            await dispatchOperation(item);
            markOutboxCompleted(db, item.id, nowMs());
            succeeded += 1;
          } catch (error) {
            const message =
              error instanceof Error ? error.message : String(error);
            markOutboxFailed(db, item.id, message, nowMs());
            failed += 1;
            lastError = message;
          }
        }

        const counts = await getOutboxCounts(db);
        onCountsChanged?.(counts);

        if (failed > 0 && lastError !== null) {
          onSyncError?.(lastError);
        } else {
          onSyncSuccess?.(nowMs());
        }

        return {
          skipped: false,
          processed,
          succeeded,
          failed,
          counts,
        };
      } finally {
        flushing = false;
      }
    },
  };
}
