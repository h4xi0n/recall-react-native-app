import type {
  CaptureExtractionResult,
  ChatStreamRequest,
  Citation,
  DocumentUploadInput,
  DocumentUploadResult,
  EpistemicTier,
  HealthStatus,
  HitlApprovalCard,
  SSEEvent,
} from './schemas';

export type {
  CaptureExtractionResult,
  ChatStreamRequest,
  Citation,
  DocumentUploadInput,
  DocumentUploadResult,
  EpistemicTier,
  HealthStatus,
  HitlApprovalCard,
  SSEEvent,
};

export type AiServiceMode = 'aurx' | 'mock';

export type CaptureKind = 'text' | 'audio' | 'image' | 'document' | 'share_intent';

export interface CaptureExtractionInput {
  readonly kind: CaptureKind;
  readonly rawText: string;
  readonly sourceLabel?: string | null;
  readonly referenceTimestampIso?: string;
  readonly userTimezone?: string;
}

/**
 * Unified AI service abstraction decoupling UI/hooks/outbox from aurx.ai vs MockAiAdapter.
 */
export interface IAiService {
  readonly mode: AiServiceMode;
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

export class AiServiceError extends Error {
  readonly code: string;
  readonly status?: number;
  readonly recoverable: boolean;

  constructor(
    message: string,
    options: { code: string; status?: number; recoverable?: boolean },
  ) {
    super(message);
    this.name = 'AiServiceError';
    this.code = options.code;
    this.status = options.status;
    this.recoverable = options.recoverable ?? true;
  }
}
