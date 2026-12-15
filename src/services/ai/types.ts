import type { CaptureKind } from '@db/repositories/captureRepository';
import type {
  AurxDocumentItem,
  CaptureExtractionResult,
  ChatHistoryItem,
  ChatStreamRequest,
  DocumentUploadInput,
  DocumentUploadResult,
  EpistemicTier,
  ExtractedEvent,
  ExtractedExpense,
  ExtractedReminder,
  HealthStatus,
  HitlActionType,
  HitlApprovalCard,
  SseCitationItem,
  SseErrorPayload,
  SseRetrievalEmptyPayload,
  SseStepPayload,
  SseTokenPayload,
} from './schemas';

export type {
  AurxDocumentItem,
  CaptureExtractionResult,
  ChatHistoryItem,
  ChatStreamRequest,
  DocumentUploadInput,
  DocumentUploadResult,
  EpistemicTier,
  ExtractedEvent,
  ExtractedExpense,
  ExtractedReminder,
  HealthStatus,
  HitlActionType,
  HitlApprovalCard,
  SseCitationItem,
  SseErrorPayload,
  SseRetrievalEmptyPayload,
  SseStepPayload,
  SseTokenPayload,
};

/** Discriminated union of Server-Sent Events emitted by `aurx.ai` or `MockAiAdapter`. */
export type SSEEvent =
  | { readonly type: 'step'; readonly data: SseStepPayload }
  | { readonly type: 'token'; readonly data: SseTokenPayload }
  | { readonly type: 'citations'; readonly data: readonly SseCitationItem[] }
  | { readonly type: 'retrieval_empty'; readonly data: SseRetrievalEmptyPayload }
  | { readonly type: 'error'; readonly data: SseErrorPayload }
  | { readonly type: 'done'; readonly data: Record<string, unknown> };

/** Input payload for local or remote structured insight extraction from a capture. */
export interface CaptureExtractionInput {
  readonly kind: CaptureKind;
  readonly rawText: string;
  readonly sourceLabel?: string | null;
  readonly referenceTimestampIso?: string;
}

/** Transport adapter boundary implemented by live `AurxAiAdapter` and offline `MockAiAdapter`. */
export interface IAiService {
  readonly mode: 'aurx' | 'mock';
  checkHealth(signal?: AbortSignal): Promise<HealthStatus>;
  streamChat(req: ChatStreamRequest, signal?: AbortSignal): AsyncIterable<SSEEvent>;
  uploadDocument(
    doc: DocumentUploadInput,
    signal?: AbortSignal,
  ): Promise<DocumentUploadResult>;
  deleteDocument(documentId: string, signal?: AbortSignal): Promise<void>;
  extractCaptureInsights(
    input: CaptureExtractionInput,
    signal?: AbortSignal,
  ): Promise<CaptureExtractionResult>;
}
